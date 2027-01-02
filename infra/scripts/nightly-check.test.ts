import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { parse } from "@std/yaml"
import {
  DEFAULT_MAX_AGE_SECONDS,
  DEFAULT_REQUEST_TIMEOUT_MS,
  evaluateBrowserRuns,
  evaluateNightlyPipelines,
  parseMaxAgeSeconds,
  parseWoodpeckerTarget,
  runChecks,
  runNightlyCheck,
  runNightlyCheckCli,
  sendNtfyAlert,
  type WoodpeckerPipeline,
} from "./nightly-check.ts"

const BASE_URL = "https://ci.example.test"
const REPO_ID = "9"
const NOW = 1_700_200_000

const envFrom = (values: Record<string, string | undefined>) => (name: string) => values[name]

function pipeline(overrides: Partial<WoodpeckerPipeline> = {}): WoodpeckerPipeline {
  return {
    number: 100,
    status: "success",
    event: "cron",
    cron: "nightly",
    created: NOW - 3600,
    started: NOW - 3500,
    finished: NOW - 1800,
    ...overrides,
  }
}

describe("parseWoodpeckerTarget", () => {
  it("extracts origin and repo id from CI_PIPELINE_URL", () => {
    const target = parseWoodpeckerTarget(envFrom({
      CI_PIPELINE_URL: "https://ci.example.test/repos/9/pipeline/5500/1",
    }))
    expect(target).toEqual({ baseUrl: "https://ci.example.test", repoId: "9" })
  })

  it("extracts origin and repo id from CI_PIPELINE_URL without a step suffix", () => {
    const target = parseWoodpeckerTarget(envFrom({
      CI_PIPELINE_URL: "https://ci.example.test:8443/repos/42/pipeline/17",
    }))
    expect(target).toEqual({ baseUrl: "https://ci.example.test:8443", repoId: "42" })
  })

  it("uses explicit WOODPECKER_URL and WOODPECKER_REPO_ID and trims trailing slashes", () => {
    const target = parseWoodpeckerTarget(envFrom({
      WOODPECKER_URL: "https://ci.example.test/woodpecker///",
      WOODPECKER_REPO_ID: "123",
      CI_PIPELINE_URL: "https://ignored.example.test/repos/1/pipeline/2",
    }))
    expect(target).toEqual({ baseUrl: "https://ci.example.test/woodpecker", repoId: "123" })
  })

  it("rejects partial explicit overrides", () => {
    expect(() =>
      parseWoodpeckerTarget(envFrom({
        WOODPECKER_URL: "https://ci.example.test",
        CI_PIPELINE_URL: "https://ci.example.test/repos/9/pipeline/1",
      }))
    ).toThrow("WOODPECKER_REPO_ID")

    expect(() =>
      parseWoodpeckerTarget(envFrom({
        WOODPECKER_REPO_ID: "9",
        CI_PIPELINE_URL: "https://ci.example.test/repos/9/pipeline/1",
      }))
    ).toThrow("WOODPECKER_URL")
  })

  it("rejects invalid WOODPECKER_URL protocol or non-numeric WOODPECKER_REPO_ID", () => {
    expect(() =>
      parseWoodpeckerTarget(envFrom({
        WOODPECKER_URL: "ftp://ci.example.test",
        WOODPECKER_REPO_ID: "9",
      }))
    ).toThrow("http or https")

    expect(() =>
      parseWoodpeckerTarget(envFrom({
        WOODPECKER_URL: "https://ci.example.test",
        WOODPECKER_REPO_ID: "9/extra",
      }))
    ).toThrow("numeric")
  })

  it("throws when neither explicit overrides nor CI_PIPELINE_URL is set", () => {
    expect(() => parseWoodpeckerTarget(envFrom({}))).toThrow("CI_PIPELINE_URL")
  })

  it("rejects malformed CI_PIPELINE_URL values", () => {
    expect(() => parseWoodpeckerTarget(envFrom({ CI_PIPELINE_URL: "not-a-url" }))).toThrow(
      "CI_PIPELINE_URL",
    )
    expect(() => parseWoodpeckerTarget(envFrom({ CI_PIPELINE_URL: "file:///repos/9/pipeline/1" })))
      .toThrow("http or https")
    expect(() =>
      parseWoodpeckerTarget(envFrom({ CI_PIPELINE_URL: "https://ci.example.test/other/9" }))
    ).toThrow("/repos/<id>/")
  })
})

describe("parseMaxAgeSeconds", () => {
  it("defaults to 26 hours when unset or blank", () => {
    expect(parseMaxAgeSeconds(undefined)).toBe(26 * 3600)
    expect(parseMaxAgeSeconds("  ")).toBe(DEFAULT_MAX_AGE_SECONDS)
  })

  it("converts valid positive hours to seconds", () => {
    expect(parseMaxAgeSeconds("12.5")).toBe(12.5 * 3600)
  })

  it("rejects zero, negative, NaN, and infinite values", () => {
    for (const raw of ["0", "-2", "abc", "Infinity"]) {
      expect(() => parseMaxAgeSeconds(raw)).toThrow("NIGHTLY_MAX_AGE_HOURS")
    }
  })
})

describe("evaluateNightlyPipelines", () => {
  const options = { baseUrl: BASE_URL, repoId: REPO_ID, nowSeconds: NOW }

  it("accepts a recent successful nightly run", () => {
    const result = evaluateNightlyPipelines([pipeline()], options)
    expect(result).toEqual({ ok: true, pipelineNumber: 100, ageSeconds: 1800 })
  })

  it("accepts a successful nightly run right at the 26-hour boundary", () => {
    const result = evaluateNightlyPipelines(
      [pipeline({ finished: NOW - DEFAULT_MAX_AGE_SECONDS })],
      options,
    )
    expect(result).toEqual({
      ok: true,
      pipelineNumber: 100,
      ageSeconds: DEFAULT_MAX_AGE_SECONDS,
    })
  })

  it("clamps small negative clock skew to 0 seconds on success", () => {
    const result = evaluateNightlyPipelines([pipeline({ finished: NOW + 30 })], options)
    expect(result).toEqual({ ok: true, pipelineNumber: 100, ageSeconds: 0 })
  })

  it("alerts when the latest successful nightly run is older than 26 hours", () => {
    const result = evaluateNightlyPipelines(
      [pipeline({ number: 101, finished: NOW - DEFAULT_MAX_AGE_SECONDS - 1 })],
      options,
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toBe("stale")
      expect(result.title).toBe("preact-components: nightly CI overdue")
      expect(result.message).toContain("#101")
      expect(result.message).toContain("26.0h")
      expect(result.message).toContain(`${BASE_URL}/repos/${REPO_ID}/pipeline/101`)
    }
  })

  it("alerts for killed, declined, failure, running, and pending statuses", () => {
    for (const status of ["killed", "declined", "failure", "running", "pending"]) {
      const result = evaluateNightlyPipelines([pipeline({ number: 5362, status })], options)
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toBe("status")
        expect(result.title).toBe(`preact-components: nightly CI ${status}`)
        expect(result.message).toContain(status)
        expect(result.message).toContain("#5362")
        expect(result.message).toContain("0.5h ago")
        expect(result.message).toContain(`${BASE_URL}/repos/${REPO_ID}/pipeline/5362`)
      }
    }
  })

  it("alerts when no nightly cron pipeline is present", () => {
    const empty = evaluateNightlyPipelines([], options)
    expect(empty.ok).toBe(false)
    if (!empty.ok) {
      expect(empty.reason).toBe("missing")
      expect(empty.title).toBe("preact-components: nightly CI missing")
      expect(empty.message).toContain(`${BASE_URL}/repos/${REPO_ID}/pipelines`)
    }
  })

  it("ignores nightly-check cron runs and non-cron events", () => {
    const result = evaluateNightlyPipelines(
      [
        pipeline({ number: 200, cron: "nightly-check", created: NOW - 10 }),
        pipeline({ number: 201, cron: "nightly", event: "push", created: NOW - 5 }),
      ],
      options,
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toBe("missing")
    }
  })

  it("accepts a matching cron entry when event is omitted", () => {
    const result = evaluateNightlyPipelines(
      [pipeline({ number: 105, event: undefined, cron: "nightly" })],
      options,
    )
    expect(result).toEqual({ ok: true, pipelineNumber: 105, ageSeconds: 1800 })
  })

  it("picks the newest nightly run by created timestamp, breaking ties by number", () => {
    const result = evaluateNightlyPipelines(
      [
        pipeline({ number: 90, created: NOW - 7200, status: "killed" }),
        pipeline({ number: 95, created: NOW - 3600, status: "failure" }),
        pipeline({ number: 96, created: NOW - 3600, status: "success" }),
        pipeline({ number: 200, created: NOW - 60, cron: "nightly-check", status: "failure" }),
      ],
      options,
    )
    expect(result).toEqual({ ok: true, pipelineNumber: 96, ageSeconds: 1800 })
  })

  it("falls back to created when finished is 0 or missing", () => {
    const fresh = evaluateNightlyPipelines(
      [pipeline({ finished: 0, created: NOW - 600 })],
      options,
    )
    expect(fresh).toEqual({ ok: true, pipelineNumber: 100, ageSeconds: 600 })

    const missing = evaluateNightlyPipelines(
      [pipeline({ finished: undefined, created: NOW - DEFAULT_MAX_AGE_SECONDS - 10 })],
      options,
    )
    expect(missing.ok).toBe(false)
    if (!missing.ok) {
      expect(missing.reason).toBe("stale")
    }
  })

  it("alerts as stale when both finished and created are missing or 0", () => {
    const result = evaluateNightlyPipelines(
      [pipeline({ number: 77, finished: 0, created: 0 })],
      options,
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toBe("stale")
      expect(result.message).toContain("no valid completion timestamp")
      expect(result.message).toContain("#77")
    }
  })

  it("supports a custom cronName and maxAgeSeconds", () => {
    const result = evaluateNightlyPipelines(
      [pipeline({ number: 12, cron: "nightly-alt", finished: NOW - 4000 })],
      { ...options, cronName: "nightly-alt", maxAgeSeconds: 3600 },
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toBe("stale")
      expect(result.message).toContain("limit 1.0h")
    }
  })
})

describe("sendNtfyAlert", () => {
  it("normalizes trailing slashes and sends Title, Bearer auth, and body", async () => {
    let seenUrl = ""
    let seenInit: RequestInit | undefined
    const fakeFetch: typeof fetch = (input, init) => {
      seenUrl = String(input)
      seenInit = init
      return Promise.resolve(new Response("ok", { status: 200 }))
    }

    await sendNtfyAlert(
      { url: "https://ntfy.example.test///", topic: "ci-alerts", token: "tk_secret" },
      "preact-components: nightly CI killed",
      "body text",
      fakeFetch,
    )

    expect(seenUrl).toBe("https://ntfy.example.test/ci-alerts")
    expect(seenInit?.method).toBe("POST")
    expect(seenInit?.body).toBe("body text")
    const headers = new Headers(seenInit?.headers)
    expect(headers.get("Title")).toBe("preact-components: nightly CI killed")
    expect(headers.get("Authorization")).toBe("Bearer tk_secret")
  })

  it("throws without leaking the token when ntfy returns an error status", async () => {
    const fakeFetch: typeof fetch = () =>
      Promise.resolve(new Response("forbidden", { status: 403, statusText: "Forbidden" }))

    let message = ""
    try {
      await sendNtfyAlert(
        { url: "https://ntfy.example.test", topic: "ci-alerts", token: "tk_do_not_leak" },
        "title",
        "body",
        fakeFetch,
      )
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    expect(message).toContain("403 Forbidden")
    expect(message).not.toContain("tk_do_not_leak")
  })

  it("throws when url, topic, or token is missing or url has a bad protocol", async () => {
    await expect(
      sendNtfyAlert({ url: "", topic: "t", token: "k" }, "title", "body"),
    ).rejects.toThrow("NTFY_URL")
    await expect(
      sendNtfyAlert({ url: "ftp://ntfy.example.test", topic: "t", token: "k" }, "title", "body"),
    ).rejects.toThrow("http or https")
    await expect(
      sendNtfyAlert({ url: "https://ntfy.example.test", topic: " ", token: "k" }, "title", "body"),
    ).rejects.toThrow("NTFY_TOPIC")
    await expect(
      sendNtfyAlert({ url: "https://ntfy.example.test", topic: "t", token: "" }, "title", "body"),
    ).rejects.toThrow("NTFY_TOKEN")
  })

  it("omits raw NTFY_URL and NTFY_TOPIC when NTFY_URL is invalid or fetch rejects", async () => {
    let invalidMsg = ""
    try {
      await sendNtfyAlert(
        { url: "not-a-secret-ntfy-url", topic: "secret-topic", token: "tk_secret" },
        "title",
        "body",
      )
    } catch (error) {
      invalidMsg = error instanceof Error ? error.message : String(error)
    }
    expect(invalidMsg).toContain("NTFY_URL")
    expect(invalidMsg).not.toContain("not-a-secret-ntfy-url")

    const failingFetch: typeof fetch = (input) =>
      Promise.reject(new TypeError(`error sending request for url (${String(input)})`))
    let networkMsg = ""
    try {
      await sendNtfyAlert(
        { url: "https://ntfy.example.test", topic: "secret-topic", token: "tk_secret" },
        "title",
        "body",
        failingFetch,
      )
    } catch (error) {
      networkMsg = error instanceof Error ? error.message : String(error)
    }
    expect(networkMsg).toContain("ntfy alert request failed")
    expect(networkMsg).not.toContain("ntfy.example.test")
    expect(networkMsg).not.toContain("secret-topic")
    expect(networkMsg).not.toContain("tk_secret")
  })

  it("aborts and times out without leaking ntfy config when a request never answers", async () => {
    expect(DEFAULT_REQUEST_TIMEOUT_MS).toBe(15_000)

    let aborted = false
    const hangingFetch: typeof fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true
          reject(new DOMException("aborted", "AbortError"))
        }, { once: true })
      })

    let message = ""
    try {
      await sendNtfyAlert(
        { url: "https://ntfy.example.test", topic: "secret-topic", token: "tk_secret" },
        "title",
        "body",
        hangingFetch,
        25,
      )
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    expect(aborted).toBe(true)
    expect(message).toBe("ntfy alert request timed out after 25ms.")
    expect(message).not.toContain("ntfy.example.test")
    expect(message).not.toContain("secret-topic")
    expect(message).not.toContain("tk_secret")
  })

  it("rejects invalid timeoutMs values", async () => {
    for (const bad of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(
        sendNtfyAlert(
          { url: "https://ntfy.example.test", topic: "t", token: "k" },
          "title",
          "body",
          () => Promise.resolve(new Response("ok", { status: 200 })),
          bad,
        ),
      ).rejects.toThrow("positive finite number")
    }
  })
})

describe("runNightlyCheck", () => {
  const ntfy = { url: "https://ntfy.example.test", topic: "ci-alerts", token: "tk_test" }

  it("returns 0 and sends no alert when the latest nightly pipeline succeeded recently", async () => {
    const calls: string[] = []
    const logs: string[] = []
    const fakeFetch: typeof fetch = (input) => {
      calls.push(String(input))
      return Promise.resolve(new Response(JSON.stringify([pipeline()]), { status: 200 }))
    }

    const code = await runNightlyCheck({
      baseUrl: BASE_URL,
      repoId: REPO_ID,
      ntfy,
      nowSeconds: NOW,
      fetchImpl: fakeFetch,
      log: (line) => logs.push(line),
    })

    expect(code).toBe(0)
    expect(calls).toEqual([`${BASE_URL}/api/repos/${REPO_ID}/pipelines?event=cron&perPage=20`])
    expect(logs[0]).toContain("#100")
  })

  it("passes Authorization header when woodpeckerToken is set", async () => {
    let authHeader: string | null = null
    const fakeFetch: typeof fetch = (_input, init) => {
      authHeader = new Headers(init?.headers).get("Authorization")
      return Promise.resolve(new Response(JSON.stringify([pipeline()]), { status: 200 }))
    }

    const code = await runNightlyCheck({
      baseUrl: `${BASE_URL}/`,
      repoId: REPO_ID,
      woodpeckerToken: "wp_token",
      ntfy,
      nowSeconds: NOW,
      fetchImpl: fakeFetch,
      log: () => {},
    })

    expect(code).toBe(0)
    expect(authHeader).toBe("Bearer wp_token")
  })

  it("sends an ntfy alert and returns 1 when the latest nightly run was killed", async () => {
    const calls: { url: string; title: string | null; body: string }[] = []
    const fakeFetch: typeof fetch = (input, init) => {
      const url = String(input)
      if (url.startsWith(BASE_URL)) {
        return Promise.resolve(
          new Response(JSON.stringify([pipeline({ number: 5362, status: "killed" })]), {
            status: 200,
          }),
        )
      }
      calls.push({
        url,
        title: new Headers(init?.headers).get("Title"),
        body: String(init?.body ?? ""),
      })
      return Promise.resolve(new Response("ok", { status: 200 }))
    }

    const code = await runNightlyCheck({
      baseUrl: BASE_URL,
      repoId: REPO_ID,
      ntfy,
      nowSeconds: NOW,
      fetchImpl: fakeFetch,
      log: () => {},
    })

    expect(code).toBe(1)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe("https://ntfy.example.test/ci-alerts")
    expect(calls[0].title).toBe("preact-components: nightly CI killed")
    expect(calls[0].body).toContain("#5362")
  })

  it("sends an ntfy alert and returns 1 for missing and stale runs", async () => {
    const scenarios = [
      { pipelines: [], expectedTitle: "preact-components: nightly CI missing" },
      {
        pipelines: [pipeline({ number: 88, finished: NOW - DEFAULT_MAX_AGE_SECONDS - 60 })],
        expectedTitle: "preact-components: nightly CI overdue",
      },
    ]

    for (const scenario of scenarios) {
      const titles: (string | null)[] = []
      const fakeFetch: typeof fetch = (input, init) => {
        if (String(input).startsWith(BASE_URL)) {
          return Promise.resolve(new Response(JSON.stringify(scenario.pipelines), { status: 200 }))
        }
        titles.push(new Headers(init?.headers).get("Title"))
        return Promise.resolve(new Response("ok", { status: 200 }))
      }

      const code = await runNightlyCheck({
        baseUrl: BASE_URL,
        repoId: REPO_ID,
        ntfy,
        nowSeconds: NOW,
        fetchImpl: fakeFetch,
        log: () => {},
      })

      expect(code).toBe(1)
      expect(titles).toEqual([scenario.expectedTitle])
    }
  })

  it("throws without leaking the Woodpecker token when the API fails or returns non-array JSON", async () => {
    const failingFetch: typeof fetch = () =>
      Promise.resolve(new Response("nope", { status: 500, statusText: "Internal Server Error" }))

    let errorMessage = ""
    try {
      await runNightlyCheck({
        baseUrl: BASE_URL,
        repoId: REPO_ID,
        woodpeckerToken: "wp_secret",
        ntfy,
        nowSeconds: NOW,
        fetchImpl: failingFetch,
        log: () => {},
      })
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error)
    }
    expect(errorMessage).toContain("500 Internal Server Error")
    expect(errorMessage).not.toContain("wp_secret")

    const objectFetch: typeof fetch = () =>
      Promise.resolve(new Response(JSON.stringify({ pipelines: [] }), { status: 200 }))

    await expect(
      runNightlyCheck({
        baseUrl: BASE_URL,
        repoId: REPO_ID,
        ntfy,
        nowSeconds: NOW,
        fetchImpl: objectFetch,
        log: () => {},
      }),
    ).rejects.toThrow("JSON array")
  })

  it("alerts naming check-nightly when the Woodpecker request is refused", async () => {
    const alerts: { url: string; title: string | null; body: string }[] = []
    const fakeFetch: typeof fetch = (input, init) => {
      const url = String(input)
      if (url.startsWith(BASE_URL)) {
        return Promise.reject(new TypeError("Connection refused for wp_secret_refused"))
      }
      alerts.push({
        url,
        title: new Headers(init?.headers).get("Title"),
        body: String(init?.body ?? ""),
      })
      return Promise.resolve(new Response("ok", { status: 200 }))
    }

    let message = ""
    try {
      await runNightlyCheck({
        baseUrl: BASE_URL,
        repoId: REPO_ID,
        woodpeckerToken: "wp_secret_refused",
        ntfy,
        nowSeconds: NOW,
        fetchImpl: fakeFetch,
        log: () => {},
      })
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }

    expect(message).toContain("Woodpecker API request failed")
    expect(message).toContain("Connection refused")
    expect(message).not.toContain("wp_secret_refused")
    expect(alerts).toHaveLength(1)
    expect(alerts[0].url).toBe("https://ntfy.example.test/ci-alerts")
    expect(alerts[0].title).toBe("preact-components: check-nightly failed")
    expect(alerts[0].body).toContain("check-nightly")
    expect(alerts[0].body).toContain("Connection refused")
    expect(alerts[0].body).not.toContain("wp_secret_refused")
  })

  it("alerts naming check-nightly on HTTP error, invalid JSON, and non-array JSON", async () => {
    const scenarios = [
      {
        response: () => new Response("nope", { status: 502, statusText: "Bad Gateway" }),
        expectedError: "502 Bad Gateway",
      },
      {
        response: () => new Response("{not-json", { status: 200 }),
        expectedError: "invalid JSON",
      },
      {
        response: () => new Response(JSON.stringify({ pipelines: [] }), { status: 200 }),
        expectedError: "JSON array",
      },
    ]

    for (const scenario of scenarios) {
      const alerts: { title: string | null; body: string }[] = []
      const fakeFetch: typeof fetch = (input, init) => {
        if (String(input).startsWith(BASE_URL)) {
          return Promise.resolve(scenario.response())
        }
        alerts.push({
          title: new Headers(init?.headers).get("Title"),
          body: String(init?.body ?? ""),
        })
        return Promise.resolve(new Response("ok", { status: 200 }))
      }

      let message = ""
      try {
        await runNightlyCheck({
          baseUrl: BASE_URL,
          repoId: REPO_ID,
          ntfy,
          nowSeconds: NOW,
          fetchImpl: fakeFetch,
          log: () => {},
        })
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }

      expect(message).toContain(scenario.expectedError)
      expect(alerts).toHaveLength(1)
      expect(alerts[0].title).toBe("preact-components: check-nightly failed")
      expect(alerts[0].body).toContain("check-nightly")
    }
  })

  it("aborts and alerts when a Woodpecker request hangs with or without signal support", async () => {
    let signalAborted = false
    const scenarios = [
      {
        name: "respects signal",
        woodpeckerFetch: (init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              signalAborted = true
              reject(new DOMException("aborted", "AbortError"))
            }, { once: true })
          }),
      },
      {
        name: "ignores signal",
        woodpeckerFetch: () => new Promise<Response>(() => {}),
      },
    ]

    for (const scenario of scenarios) {
      const alerts: { title: string | null; body: string }[] = []
      const fakeFetch: typeof fetch = (input, init) => {
        if (String(input).startsWith(BASE_URL)) {
          return scenario.woodpeckerFetch(init)
        }
        alerts.push({
          title: new Headers(init?.headers).get("Title"),
          body: String(init?.body ?? ""),
        })
        return Promise.resolve(new Response("ok", { status: 200 }))
      }

      await expect(
        runNightlyCheck({
          baseUrl: BASE_URL,
          repoId: REPO_ID,
          ntfy,
          nowSeconds: NOW,
          fetchImpl: fakeFetch,
          log: () => {},
          timeoutMs: 25,
        }),
      ).rejects.toThrow("Woodpecker API request timed out after 25ms.")

      expect(alerts).toHaveLength(1)
      expect(alerts[0].title).toBe("preact-components: check-nightly failed")
      expect(alerts[0].body).toContain("check-nightly")
      expect(alerts[0].body).toContain("timed out after 25ms")
    }
    expect(signalAborted).toBe(true)
  })

  it("times out and alerts when the Woodpecker JSON body read never finishes", async () => {
    const alerts: { title: string | null; body: string }[] = []
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined
    const hangingBody = new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller
      },
    })
    const fakeFetch: typeof fetch = (input, init) => {
      if (String(input).startsWith(BASE_URL)) {
        return Promise.resolve(new Response(hangingBody, { status: 200 }))
      }
      alerts.push({
        title: new Headers(init?.headers).get("Title"),
        body: String(init?.body ?? ""),
      })
      return Promise.resolve(new Response("ok", { status: 200 }))
    }

    try {
      await expect(
        runNightlyCheck({
          baseUrl: BASE_URL,
          repoId: REPO_ID,
          ntfy,
          nowSeconds: NOW,
          fetchImpl: fakeFetch,
          log: () => {},
          timeoutMs: 25,
        }),
      ).rejects.toThrow("Woodpecker API request timed out after 25ms.")
    } finally {
      streamController?.close()
    }

    expect(alerts).toHaveLength(1)
    expect(alerts[0].title).toBe("preact-components: check-nightly failed")
    expect(alerts[0].body).toContain("timed out after 25ms")
  })

  it("logs the alert failure without leaking secrets and rethrows the original error", async () => {
    const errors: string[] = []
    const fakeFetch: typeof fetch = (input) => {
      if (String(input).startsWith(BASE_URL)) {
        return Promise.reject(new TypeError("Connection refused"))
      }
      return Promise.reject(new TypeError(`failed sending to ${String(input)}`))
    }

    await expect(
      runNightlyCheck({
        baseUrl: BASE_URL,
        repoId: REPO_ID,
        woodpeckerToken: "wp_secret",
        ntfy: { url: "https://ntfy.example.test", topic: "secret-topic", token: "tk_secret" },
        nowSeconds: NOW,
        fetchImpl: fakeFetch,
        log: () => {},
        errorLog: (line) => errors.push(line),
      }),
    ).rejects.toThrow("Connection refused")

    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain("check-nightly")
    expect(errors[0]).toContain("ntfy alert request failed")
    expect(errors[0]).not.toContain("secret-topic")
    expect(errors[0]).not.toContain("tk_secret")
  })

  it("rejects invalid timeoutMs before making requests", async () => {
    let called = false
    await expect(
      runNightlyCheck({
        baseUrl: BASE_URL,
        repoId: REPO_ID,
        ntfy,
        fetchImpl: () => {
          called = true
          return Promise.resolve(new Response("[]", { status: 200 }))
        },
        timeoutMs: 0,
      }),
    ).rejects.toThrow("positive finite number")
    expect(called).toBe(false)
  })
})

describe("runNightlyCheckCli", () => {
  const ntfyEnv = {
    NTFY_URL: "https://ntfy.example.test",
    NTFY_TOPIC: "ci-alerts",
    NTFY_TOKEN: "tk_secret",
  }

  it("alerts naming check-nightly and returns 1 on config errors when ntfy env exists", async () => {
    const scenarios = [
      { ...ntfyEnv, CI_PIPELINE_URL: "https://ci.example.test/invalid/path" },
      {
        ...ntfyEnv,
        CI_PIPELINE_URL: "https://ci.example.test/repos/9/pipeline/1",
        NIGHTLY_MAX_AGE_HOURS: "0",
      },
    ]

    for (const env of scenarios) {
      const alerts: { title: string | null; body: string }[] = []
      const errors: string[] = []
      const code = await runNightlyCheckCli(envFrom(env), {
        fetchImpl: (_input, init) => {
          alerts.push({
            title: new Headers(init?.headers).get("Title"),
            body: String(init?.body ?? ""),
          })
          return Promise.resolve(new Response("ok", { status: 200 }))
        },
        errorLog: (line) => errors.push(line),
      })

      expect(code).toBe(1)
      expect(alerts).toHaveLength(1)
      expect(alerts[0].title).toBe("preact-components: check-nightly failed")
      expect(alerts[0].body).toContain("check-nightly")
      expect(errors).toHaveLength(1)
    }
  })

  it("logs and returns 1 without sending an alert when ntfy env is incomplete", async () => {
    let called = false
    const errors: string[] = []
    const code = await runNightlyCheckCli(
      envFrom({ CI_PIPELINE_URL: "https://ci.example.test/invalid/path" }),
      {
        fetchImpl: () => {
          called = true
          return Promise.resolve(new Response("ok", { status: 200 }))
        },
        errorLog: (line) => errors.push(line),
      },
    )

    expect(code).toBe(1)
    expect(called).toBe(false)
    expect(errors).toHaveLength(1)
  })

  it("sends only one alert when Woodpecker fails through the CLI", async () => {
    let ntfyCalls = 0
    const errors: string[] = []
    const code = await runNightlyCheckCli(
      envFrom({
        ...ntfyEnv,
        CI_PIPELINE_URL: `${BASE_URL}/repos/${REPO_ID}/pipeline/1`,
      }),
      {
        fetchImpl: (input) => {
          if (String(input).startsWith(BASE_URL)) {
            return Promise.reject(new TypeError("Connection refused"))
          }
          ntfyCalls++
          return Promise.resolve(new Response("ok", { status: 200 }))
        },
        errorLog: (line) => errors.push(line),
      },
    )

    expect(code).toBe(1)
    expect(ntfyCalls).toBe(1)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain("Connection refused")
  })

  it("does not retry ntfy when sending an unhealthy-pipeline alert fails", async () => {
    let ntfyCalls = 0
    const errors: string[] = []
    const code = await runNightlyCheckCli(
      envFrom({
        ...ntfyEnv,
        CI_PIPELINE_URL: `${BASE_URL}/repos/${REPO_ID}/pipeline/1`,
      }),
      {
        nowSeconds: NOW,
        fetchImpl: (input) => {
          if (String(input).startsWith(BASE_URL)) {
            return Promise.resolve(
              new Response(JSON.stringify([pipeline({ status: "failure" })]), { status: 200 }),
            )
          }
          ntfyCalls++
          return Promise.resolve(new Response("bad", { status: 503, statusText: "Unavailable" }))
        },
        errorLog: (line) => errors.push(line),
      },
    )

    expect(code).toBe(1)
    expect(ntfyCalls).toBe(1)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain("503 Unavailable")
  })
})

const sha = (digit: string) => digit.repeat(40)
/** A run of `browser.yml` for a push to `main` on GitHub. */
const browserRun = (
  run_number: number,
  commit: string,
  conclusion: string | null = "success",
  status = conclusion ? "completed" : "in_progress",
) => ({
  run_number,
  head_sha: commit,
  head_branch: "main",
  event: "push",
  status,
  conclusion,
  created_at: "2027-01-01T00:00:00Z",
  path: ".github/workflows/browser.yml",
  html_url: `https://github.example.test/runs/${run_number}`,
})
/** `main`'s tip, committed `hours` before now. */
const tip = (commit: string, hours: number) => ({
  sha: commit,
  committedAt: new Date((NOW - hours * 3600) * 1000).toISOString(),
})

describe("evaluateBrowserRuns", () => {
  const evaluate = (commit: string, hours: number, ...runs: ReturnType<typeof browserRun>[]) =>
    evaluateBrowserRuns(runs, tip(commit, hours), NOW)
  const failure = { ok: false, title: "preact-components: main browser run failure" }
  const missing = { ok: false, title: "preact-components: main browser run missing" }

  it("passes a green tip, however long ago it was pushed", () => {
    expect(evaluate(sha("a"), 200, browserRun(1, sha("a")))).toEqual({ ok: true })
  })

  it("does not call a running or waiting run of the tip missing", () => {
    for (const status of ["in_progress", "queued", "pending"]) {
      const runs = [browserRun(1, sha("a")), browserRun(2, sha("b"), null, status)]
      expect(evaluate(sha("b"), 20, ...runs)).toEqual({ ok: true })
    }
  })

  it("reports the newest finished run when it is red, whatever runs or waits after it", () => {
    const result = evaluate(
      sha("c"),
      2,
      browserRun(3, sha("c"), null),
      browserRun(2, sha("b"), "cancelled"),
      browserRun(1, sha("a"), "failure"),
    )
    expect(result).toMatchObject(failure)
    expect(!result.ok && result.message).toContain("https://github.example.test/runs/1")
    expect(evaluate(sha("b"), 2, browserRun(1, sha("a"), "failure"), browserRun(2, sha("b"))))
      .toEqual({ ok: true })
  })

  it("reports a tip with no finished run after an hour, and not before", () => {
    const green = browserRun(1, sha("a"))
    const cancelled = browserRun(2, sha("b"), "cancelled")
    expect(evaluate(sha("b"), 2, green)).toMatchObject(missing)
    expect(evaluate(sha("b"), 2, green, cancelled)).toMatchObject(missing)
    expect(evaluate(sha("b"), 2)).toMatchObject(missing)
    expect(evaluate(sha("b"), 0.5, green)).toEqual({ ok: true })
  })
})

describe("runChecks", () => {
  const env = envFrom({
    WOODPECKER_URL: BASE_URL,
    WOODPECKER_REPO_ID: REPO_ID,
    NTFY_URL: "https://ntfy.example.test",
    NTFY_TOPIC: "ci-alerts",
    NTFY_TOKEN: "tk_test",
  })
  const check = async (woodpecker: () => Response, github: () => Response) => {
    const alerts: (string | null)[] = []
    const code = await runChecks(env, {
      nowSeconds: NOW,
      log: () => {},
      errorLog: () => {},
      fetchImpl: (input, init) => {
        const url = String(input)
        if (url.startsWith(BASE_URL)) return Promise.resolve(woodpecker())
        if (url.startsWith("https://api.github.com/")) {
          // The step has no GitHub token.
          expect(new Headers(init?.headers).get("authorization")).toBeNull()
          const answer = github()
          if (!url.endsWith("/commits/main") || !answer.ok) return Promise.resolve(answer)
          const { sha: head, committedAt: date } = tip(sha("a"), 2)
          return Promise.resolve(Response.json({ sha: head, commit: { committer: { date } } }))
        }
        alerts.push(new Headers(init?.headers).get("Title"))
        return Promise.resolve(new Response("ok"))
      },
    })
    return { code, alerts }
  }
  const nightly = () => Response.json([pipeline()])
  const runs = (conclusion: string) => () =>
    Response.json({ workflow_runs: [browserRun(1, sha("a"), conclusion)] })

  it("is quiet when both the nightly and main's browser run passed", async () => {
    expect(await check(nightly, runs("success"))).toEqual({ code: 0, alerts: [] })
  })

  it("alerts on a red browser run while the nightly is green", async () => {
    expect(await check(nightly, runs("failure"))).toEqual({
      code: 1,
      alerts: ["preact-components: main browser run failure"],
    })
  })

  it("checks the browser runs even when Woodpecker cannot be read", async () => {
    const { code, alerts } = await check(
      () => new Response(null, { status: 500 }),
      runs("failure"),
    )
    expect(code).toBe(1)
    expect(alerts).toContain("preact-components: main browser run failure")
  })

  it("alerts when GitHub cannot be read", async () => {
    expect(await check(nightly, () => new Response(null, { status: 403 }))).toEqual({
      code: 1,
      alerts: ["preact-components: main browser runs unknown"],
    })
  })
})

describe(".woodpecker/nightly-check.yml", () => {
  interface Workflow {
    when: { event: string; cron: string }[]
    labels: { lane: string }
    steps: Record<
      string,
      {
        image: string
        environment?: Record<string, unknown>
        commands?: string[]
      }
    >
  }

  it("runs only on the nightly-check cron with lane routing, ntfy secrets, and check command", async () => {
    const raw = await Deno.readTextFile(
      new URL("../../.woodpecker/nightly-check.yml", import.meta.url),
    )
    const workflow = parse(raw) as Workflow
    expect(workflow.when).toEqual([{ event: "cron", cron: "nightly-check" }])
    expect(workflow.labels).toEqual({ lane: "${CI_COMMIT_SOURCE_BRANCH:0:4}" })
    expect(Object.keys(workflow.steps)).toEqual(["check-nightly"])

    const step = workflow.steps["check-nightly"]
    expect(step.environment).toMatchObject({
      NTFY_URL: { from_secret: "ntfy_url" },
      NTFY_TOPIC: { from_secret: "ntfy_topic" },
      NTFY_TOKEN: { from_secret: "ntfy_token" },
    })
    expect(step.commands).toEqual([
      "deno run --no-prompt --allow-env=CI_PIPELINE_URL,WOODPECKER_URL,WOODPECKER_REPO_ID,WOODPECKER_TOKEN,NTFY_URL,NTFY_TOPIC,NTFY_TOKEN,NIGHTLY_CRON_NAME,NIGHTLY_MAX_AGE_HOURS --allow-net infra/scripts/nightly-check.ts",
    ])
  })
})
