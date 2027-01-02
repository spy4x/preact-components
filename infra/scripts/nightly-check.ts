/**
 * Checks the latest `nightly` Woodpecker cron pipeline from outside that pipeline and sends an
 * ntfy alert when it is missing, not `success`, or older than the freshness limit (26 hours by
 * default).
 *
 * Woodpecker runs this from `.woodpecker/nightly-check.yml` on a separate `nightly-check` cron so a
 * killed or cancelled `nightly` pipeline cannot silence its own alert. It also alerts when the
 * scheduled browser runs of `main` on GitHub are red, missing or overdue.
 *
 * @module
 */

import { type BrowserRun, fetchScheduledRuns, results } from "./main-browser-runs.ts"

/** Default maximum age of the newest `nightly` run before alerting (26 hours). */
export const DEFAULT_MAX_AGE_SECONDS = 26 * 3600

/** Default timeout applied to each Woodpecker and ntfy HTTP request (15 seconds). */
export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000

/** Subset of a Woodpecker pipeline JSON object used to evaluate nightly health. */
export interface WoodpeckerPipeline {
  number: number
  status: string
  event?: string
  cron?: string
  created?: number
  started?: number
  finished?: number
}

/** Resolved Woodpecker API base URL and numeric repository id. */
export interface WoodpeckerTarget {
  baseUrl: string
  repoId: string
}

/** Settings passed to {@link evaluateNightlyPipelines}. */
export interface EvaluateNightlyOptions {
  baseUrl: string
  repoId: string
  cronName?: string
  maxAgeSeconds?: number
  nowSeconds?: number
}

/** Result of evaluating a list of Woodpecker cron pipelines for nightly health. */
export type NightlyEvaluation =
  | { ok: true; pipelineNumber: number; ageSeconds: number }
  | { ok: false; reason: "missing" | "status" | "stale"; title: string; message: string }

/** Connection credentials for posting an alert to ntfy. */
export interface NtfyConfig {
  url: string
  topic: string
  token: string
}

/** Dependencies for {@link runNightlyCheck}. */
export interface NightlyCheckDeps {
  baseUrl: string
  repoId: string
  woodpeckerToken?: string
  ntfy: NtfyConfig
  cronName?: string
  maxAgeSeconds?: number
  nowSeconds?: number
  fetchImpl?: typeof fetch
  log?: (line: string) => void
  errorLog?: (line: string) => void
  timeoutMs?: number
}

/** Optional runtime overrides for {@link runNightlyCheckCli}. */
export interface NightlyCheckCliOptions {
  fetchImpl?: typeof fetch
  log?: (line: string) => void
  errorLog?: (line: string) => void
  timeoutMs?: number
  nowSeconds?: number
}

const REPO_ID_PATTERN = /^\d+$/
const PIPELINE_PATH_PATTERN = /^\/repos\/(\d+)\//
const DEFAULT_CRON_NAME = "nightly"
const STEP_NAME = "check-nightly"

class RequestTimeoutError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "RequestTimeoutError"
  }
}

function validateTimeoutMs(timeoutMs: number): number {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`Request timeout must be a positive finite number, got "${timeoutMs}".`)
  }
  return timeoutMs
}

function formatSafeError(error: unknown, secret?: string): string {
  const raw = error instanceof Error && error.message ? error.message : String(error)
  return secret && raw.includes(secret) ? raw.replaceAll(secret, "<redacted>") : raw
}

function formatFailureAlert(reason: string): { title: string; body: string } {
  return {
    title: `preact-components: ${STEP_NAME} failed`,
    body: `Nightly check step "${STEP_NAME}" failed: ${reason}`,
  }
}

function readOptionalNtfyConfig(
  getEnv: (name: string) => string | undefined,
): NtfyConfig | undefined {
  const url = getEnv("NTFY_URL")?.trim()
  const topic = getEnv("NTFY_TOPIC")?.trim()
  const token = getEnv("NTFY_TOKEN")?.trim()
  if (!url || !topic || !token) return undefined
  return { url, topic, token }
}

async function runWithTimeout<T>(
  timeoutMessage: string,
  timeoutMs: number,
  operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let onAbort: (() => void) | undefined

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new RequestTimeoutError(timeoutMessage))
    controller.signal.addEventListener("abort", onAbort, { once: true })
    timer = setTimeout(() => controller.abort(), timeoutMs)
  })

  try {
    const operationPromise = operation(controller.signal)
    // Prevent unhandled rejections if the timeout wins before the operation settles.
    operationPromise.catch(() => {})
    return await Promise.race([operationPromise, timeoutPromise])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    if (onAbort) controller.signal.removeEventListener("abort", onAbort)
  }
}

function parseHttpUrl(raw: string, envName: string): URL {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error(`${envName} must be a valid URL.`)
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${envName} must use http or https.`)
  }
  return parsed
}

function getRequiredEnv(getEnv: (name: string) => string | undefined, name: string): string {
  const value = getEnv(name)?.trim()
  if (!value) {
    throw new Error(`Missing required environment variable ${name}.`)
  }
  return value
}

function formatHours(seconds: number): string {
  return (Math.max(0, seconds) / 3600).toFixed(1)
}

/**
 * Resolves the Woodpecker base URL and repository id from `WOODPECKER_URL` + `WOODPECKER_REPO_ID`
 * or, when neither is set, from `CI_PIPELINE_URL`.
 */
export function parseWoodpeckerTarget(
  getEnv: (name: string) => string | undefined,
): WoodpeckerTarget {
  const explicitUrl = getEnv("WOODPECKER_URL")?.trim()
  const explicitRepoId = getEnv("WOODPECKER_REPO_ID")?.trim()

  if (explicitUrl || explicitRepoId) {
    if (!explicitUrl) {
      throw new Error("WOODPECKER_URL is required when WOODPECKER_REPO_ID is set.")
    }
    if (!explicitRepoId) {
      throw new Error("WOODPECKER_REPO_ID is required when WOODPECKER_URL is set.")
    }
    parseHttpUrl(explicitUrl, "WOODPECKER_URL")
    if (!REPO_ID_PATTERN.test(explicitRepoId)) {
      throw new Error(`WOODPECKER_REPO_ID must be numeric, got "${explicitRepoId}".`)
    }
    return { baseUrl: explicitUrl.replace(/\/+$/, ""), repoId: explicitRepoId }
  }

  const pipelineUrl = getEnv("CI_PIPELINE_URL")?.trim()
  if (!pipelineUrl) {
    throw new Error("Missing CI_PIPELINE_URL (or WOODPECKER_URL and WOODPECKER_REPO_ID).")
  }
  const parsed = parseHttpUrl(pipelineUrl, "CI_PIPELINE_URL")
  const match = PIPELINE_PATH_PATTERN.exec(parsed.pathname)
  if (!match) {
    throw new Error(
      `CI_PIPELINE_URL pathname must start with /repos/<id>/, got "${parsed.pathname}".`,
    )
  }
  return { baseUrl: parsed.origin, repoId: match[1] }
}

/**
 * Parses `NIGHTLY_MAX_AGE_HOURS` into seconds, defaulting to {@link DEFAULT_MAX_AGE_SECONDS} when
 * unset or blank.
 */
export function parseMaxAgeSeconds(raw: string | undefined): number {
  const trimmed = raw?.trim()
  if (!trimmed) return DEFAULT_MAX_AGE_SECONDS
  const hours = Number(trimmed)
  if (!Number.isFinite(hours) || hours <= 0) {
    throw new Error(`NIGHTLY_MAX_AGE_HOURS must be a positive finite number, got "${raw}".`)
  }
  return hours * 3600
}

/**
 * Picks the newest pipeline matching the target cron and reports whether it succeeded within
 * `maxAgeSeconds`.
 */
export function evaluateNightlyPipelines(
  pipelines: readonly WoodpeckerPipeline[],
  options: EvaluateNightlyOptions,
): NightlyEvaluation {
  const baseUrl = options.baseUrl.replace(/\/+$/, "")
  const cronName = options.cronName ?? DEFAULT_CRON_NAME
  const maxAgeSeconds = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000)

  const matching = pipelines.filter((p) =>
    p.cron === cronName && (p.event === undefined || p.event === "cron")
  )
  if (matching.length === 0) {
    return {
      ok: false,
      reason: "missing",
      title: "preact-components: nightly CI missing",
      message:
        `No "${cronName}" cron pipeline found at ${baseUrl}/repos/${options.repoId}/pipelines.`,
    }
  }

  let latest = matching[0]
  for (let i = 1; i < matching.length; i++) {
    const candidate = matching[i]
    const candidateCreated = typeof candidate.created === "number" &&
        Number.isFinite(candidate.created)
      ? candidate.created
      : -Infinity
    const latestCreated = typeof latest.created === "number" && Number.isFinite(latest.created)
      ? latest.created
      : -Infinity
    if (
      candidateCreated > latestCreated ||
      (candidateCreated === latestCreated && candidate.number > latest.number)
    ) {
      latest = candidate
    }
  }

  const pipelineUrl = `${baseUrl}/repos/${options.repoId}/pipeline/${latest.number}`
  const timestamp = typeof latest.finished === "number" &&
      Number.isFinite(latest.finished) &&
      latest.finished > 0
    ? latest.finished
    : latest.created
  const hasValidTime = typeof timestamp === "number" &&
    Number.isFinite(timestamp) &&
    timestamp > 0
  const ageSeconds = hasValidTime ? nowSeconds - timestamp : Infinity

  if (latest.status !== "success") {
    const ageSuffix = hasValidTime ? ` (${formatHours(ageSeconds)}h ago)` : ""
    return {
      ok: false,
      reason: "status",
      title: `preact-components: nightly CI ${latest.status}`,
      message:
        `Nightly pipeline #${latest.number} ended with status "${latest.status}"${ageSuffix}. ${pipelineUrl}`,
    }
  }

  if (!hasValidTime || ageSeconds > maxAgeSeconds) {
    return {
      ok: false,
      reason: "stale",
      title: "preact-components: nightly CI overdue",
      message: hasValidTime
        ? `Latest nightly pipeline #${latest.number} succeeded ${
          formatHours(ageSeconds)
        }h ago (limit ${formatHours(maxAgeSeconds)}h). ${pipelineUrl}`
        : `Latest nightly pipeline #${latest.number} has no valid completion timestamp. ${pipelineUrl}`,
    }
  }

  return {
    ok: true,
    pipelineNumber: latest.number,
    ageSeconds: Math.max(0, ageSeconds),
  }
}

/** What the scheduled browser runs say about `main`. */
export type BrowserEvaluation =
  | { ok: true; run: string }
  | { ok: false; title: string; message: string }

/**
 * Fails when no scheduled run started within `maxAgeSeconds`, when the newest tested commit is red
 * or there is none, or when commits after it have waited that long for a result.
 */
export function evaluateBrowserRuns(
  runs: readonly BrowserRun[],
  nowSeconds: number,
  maxAgeSeconds: number,
): BrowserEvaluation {
  const fail = (kind: string, message: string) => ({
    ok: false as const,
    title: `preact-components: main browser run ${kind}`,
    message,
  })
  const age = (run: BrowserRun) => nowSeconds - Date.parse(run.created_at) / 1000
  const newest = [...runs].sort((a, b) => b.run_number - a.run_number)[0]
  if (!newest) return fail("missing", "No scheduled run of browser.yml on main.")
  if (age(newest) > maxAgeSeconds) {
    return fail(
      "overdue",
      `The newest scheduled run started ${formatHours(age(newest))}h ago. ${newest.html_url}`,
    )
  }
  const done = [...results(runs).values()].filter((run) => run.status === "completed")
    .sort((a, b) => b.run_number - a.run_number)
  const tested = done[0]
  if (!tested) return fail("missing", `No scheduled run has a result yet. ${newest.html_url}`)
  if (tested.conclusion !== "success") {
    return fail("failure", `${tested.head_sha} ended ${tested.conclusion}. ${tested.html_url}`)
  }
  const covered = new Set(done.map((run) => run.head_sha))
  const waiting = runs.find((run) =>
    run.run_number > tested.run_number && !covered.has(run.head_sha) && age(run) > maxAgeSeconds
  )
  if (waiting) {
    return fail(
      "overdue",
      `${waiting.head_sha} has waited ${formatHours(age(waiting))}h for a result. ` +
        waiting.html_url,
    )
  }
  return { ok: true, run: tested.html_url }
}

/**
 * Reads the scheduled runs from GitHub's public API, without a token, and alerts when they fail
 * {@link evaluateBrowserRuns} or cannot be read. Returns `0` when healthy, else `1`.
 */
async function runBrowserCheck(
  getEnv: (name: string) => string | undefined,
  options: NightlyCheckCliOptions,
): Promise<number> {
  const errorLog = options.errorLog ?? console.error
  const fetchImpl = options.fetchImpl ?? fetch
  let evaluation: BrowserEvaluation
  try {
    evaluation = evaluateBrowserRuns(
      await fetchScheduledRuns(fetchImpl),
      options.nowSeconds ?? Math.floor(Date.now() / 1000),
      parseMaxAgeSeconds(getEnv("NIGHTLY_MAX_AGE_HOURS")),
    )
  } catch (error) {
    evaluation = {
      ok: false,
      title: "preact-components: main browser runs unknown",
      message: formatSafeError(error),
    }
  }
  if (evaluation.ok) {
    const log = options.log ?? console.log
    log(`Main's browser run passed: ${evaluation.run}`)
    return 0
  }
  errorLog(evaluation.message)
  const ntfy = readOptionalNtfyConfig(getEnv)
  if (ntfy) {
    try {
      await sendNtfyAlert(ntfy, evaluation.title, evaluation.message, fetchImpl, options.timeoutMs)
    } catch (error) {
      errorLog(`Failed to send ${STEP_NAME} error alert: ${formatSafeError(error)}`)
    }
  }
  return 1
}

/** Runs the nightly pipeline's check, then the browser runs' check, whatever the first says. */
export async function runChecks(
  getEnv: (name: string) => string | undefined,
  options: NightlyCheckCliOptions = {},
): Promise<number> {
  const nightly = await runNightlyCheckCli(getEnv, options)
  return Math.max(nightly, await runBrowserCheck(getEnv, options))
}

/** Sends a Bearer-authenticated notification to an ntfy topic without leaking the token. */
export async function sendNtfyAlert(
  config: NtfyConfig,
  title: string,
  body: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = DEFAULT_REQUEST_TIMEOUT_MS,
): Promise<void> {
  const validTimeoutMs = validateTimeoutMs(timeoutMs)
  const url = config.url.trim()
  const topic = config.topic.trim()
  const token = config.token.trim()
  if (!url) throw new Error("Missing required NTFY_URL.")
  if (!topic) throw new Error("Missing required NTFY_TOPIC.")
  if (!token) throw new Error("Missing required NTFY_TOKEN.")
  parseHttpUrl(url, "NTFY_URL")

  const endpoint = `${url.replace(/\/+$/, "")}/${topic}`
  let res: Response
  try {
    res = await runWithTimeout(
      `ntfy alert request timed out after ${validTimeoutMs}ms.`,
      validTimeoutMs,
      (signal) =>
        fetchImpl(endpoint, {
          method: "POST",
          headers: {
            Title: title,
            Authorization: `Bearer ${token}`,
          },
          body,
          signal,
        }),
    )
  } catch (error) {
    if (error instanceof RequestTimeoutError) {
      throw new Error(error.message)
    }
    throw new Error("ntfy alert request failed.")
  }
  if (!res.ok) {
    throw new Error(`ntfy alert failed: ${res.status} ${res.statusText}`)
  }
}

/**
 * Fetches recent cron pipelines from Woodpecker, alerts via ntfy on failure or staleness, and
 * returns `0` when healthy or `1` after sending an alert.
 */
export async function runNightlyCheck(deps: NightlyCheckDeps): Promise<number> {
  const validTimeoutMs = validateTimeoutMs(deps.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS)
  const fetchImpl = deps.fetchImpl ?? fetch
  const log = deps.log ?? console.log
  const errorLog = deps.errorLog ?? console.error
  const baseUrl = deps.baseUrl.replace(/\/+$/, "")
  const endpoint = `${baseUrl}/api/repos/${deps.repoId}/pipelines?event=cron&perPage=20`
  const token = deps.woodpeckerToken?.trim()
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined

  let evaluation: NightlyEvaluation
  try {
    const payload = await runWithTimeout(
      `Woodpecker API request timed out after ${validTimeoutMs}ms.`,
      validTimeoutMs,
      async (signal) => {
        let res: Response
        try {
          res = await fetchImpl(endpoint, headers ? { headers, signal } : { signal })
        } catch (error) {
          throw new Error(`Woodpecker API request failed: ${formatSafeError(error, token)}`)
        }
        if (!res.ok) {
          throw new Error(`Woodpecker API request failed: ${res.status} ${res.statusText}`)
        }
        try {
          return await res.json()
        } catch {
          throw new Error("Woodpecker API returned invalid JSON.")
        }
      },
    )
    if (!Array.isArray(payload)) {
      throw new Error("Woodpecker API response must be a JSON array.")
    }

    evaluation = evaluateNightlyPipelines(payload as WoodpeckerPipeline[], {
      baseUrl,
      repoId: deps.repoId,
      cronName: deps.cronName,
      maxAgeSeconds: deps.maxAgeSeconds,
      nowSeconds: deps.nowSeconds,
    })
  } catch (error) {
    const reason = formatSafeError(error, token)
    const alert = formatFailureAlert(reason)
    try {
      await sendNtfyAlert(deps.ntfy, alert.title, alert.body, fetchImpl, validTimeoutMs)
    } catch (alertError) {
      errorLog(
        `Failed to send ${STEP_NAME} error alert: ${formatSafeError(alertError, token)}`,
      )
    }
    if (error instanceof RequestTimeoutError) {
      throw new Error(error.message)
    }
    if (error instanceof Error && (!token || !error.message.includes(token))) {
      throw error
    }
    throw new Error(reason)
  }

  if (evaluation.ok) {
    log(
      `Nightly pipeline #${evaluation.pipelineNumber} succeeded ${
        formatHours(evaluation.ageSeconds)
      }h ago.`,
    )
    return 0
  }

  await sendNtfyAlert(deps.ntfy, evaluation.title, evaluation.message, fetchImpl, validTimeoutMs)
  log(evaluation.message)
  return 1
}

/**
 * Runs the nightly check from environment variables, sends a failure alert for setup errors when
 * ntfy settings are present, logs failures, and returns a process exit code.
 */
export async function runNightlyCheckCli(
  getEnv: (name: string) => string | undefined,
  options: NightlyCheckCliOptions = {},
): Promise<number> {
  const validTimeoutMs = validateTimeoutMs(options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS)
  const fetchImpl = options.fetchImpl ?? fetch
  const errorLog = options.errorLog ?? console.error
  const optionalNtfy = readOptionalNtfyConfig(getEnv)
  let enteredRunNightlyCheck = false

  try {
    const { baseUrl, repoId } = parseWoodpeckerTarget(getEnv)
    const maxAgeSeconds = parseMaxAgeSeconds(getEnv("NIGHTLY_MAX_AGE_HOURS"))
    const ntfy: NtfyConfig = {
      url: getRequiredEnv(getEnv, "NTFY_URL"),
      topic: getRequiredEnv(getEnv, "NTFY_TOPIC"),
      token: getRequiredEnv(getEnv, "NTFY_TOKEN"),
    }
    enteredRunNightlyCheck = true
    return await runNightlyCheck({
      baseUrl,
      repoId,
      woodpeckerToken: getEnv("WOODPECKER_TOKEN"),
      ntfy,
      cronName: getEnv("NIGHTLY_CRON_NAME")?.trim() || undefined,
      maxAgeSeconds,
      nowSeconds: options.nowSeconds,
      fetchImpl,
      log: options.log,
      errorLog,
      timeoutMs: validTimeoutMs,
    })
  } catch (error) {
    const reason = formatSafeError(error, getEnv("WOODPECKER_TOKEN")?.trim())
    if (!enteredRunNightlyCheck && optionalNtfy) {
      const alert = formatFailureAlert(reason)
      try {
        await sendNtfyAlert(optionalNtfy, alert.title, alert.body, fetchImpl, validTimeoutMs)
      } catch (alertError) {
        errorLog(
          `Failed to send ${STEP_NAME} error alert: ${formatSafeError(alertError)}`,
        )
      }
    }
    errorLog(reason)
    return 1
  }
}

if (import.meta.main) {
  Deno.exit(await runChecks((name) => Deno.env.get(name)))
}
