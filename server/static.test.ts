import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import { App } from "./app.ts"
import { asset, setAssets } from "./render.tsx"
import {
  setStaticFiles,
  type StaticFileHandle,
  staticFiles,
  type StaticFilesOptions,
} from "./static.ts"

const HASH = "ab12"

/** Opened paths, and the handles closed, so a test sees what the middleware touched. */
const opened: string[] = []
let closed = 0

/** A file system holding `body` at every path it is asked for. */
const fs = {
  open(path: string): Promise<StaticFileHandle | null> {
    opened.push(path)
    if (path.endsWith("/missing.txt")) return Promise.resolve(null)
    const bytes = new TextEncoder().encode("body")
    return Promise.resolve({
      size: bytes.length,
      body: new Blob([bytes]).stream(),
      close: () => closed++,
    })
  },
}

/** An app with the build's files in front of a route that answers `next`. */
function staticApp(options?: StaticFilesOptions) {
  setAssets({ buildId: "b1", css: [], script: null, preload: null, devScripts: [] })
  setStaticFiles({
    root: "/srv/dist",
    fs,
    files: {
      "/logo.svg": { filePath: "client/logo.svg", hash: HASH, contentType: "image/svg+xml" },
      "/assets/client-x1.js": {
        filePath: "client/assets/client-x1.js",
        hash: HASH,
        contentType: "text/javascript",
        immutable: true,
      },
      "/missing.txt": { filePath: "client/missing.txt", hash: HASH, contentType: "text/plain" },
    },
  })
  const handler = new App().use(staticFiles(options)).get("*", (ctx) => ctx.text("next")).handler()
  return (path: string, init?: RequestInit) =>
    handler(new Request(`https://example.test${path}`, init))
}

afterEach(() => {
  setStaticFiles(null)
  opened.length = 0
  closed = 0
})

describe("staticFiles", () => {
  it("sends a file with its type, a weak ETag, its length and no caching without a build id", async () => {
    const response = await staticApp()("/logo.svg")
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("image/svg+xml")
    expect(response.headers.get("etag")).toBe(`W/"${HASH}"`)
    expect(response.headers.get("content-length")).toBe("4")
    expect(response.headers.get("cache-control")).toBe(
      "no-cache, no-store, max-age=0, must-revalidate",
    )
    expect(await response.text()).toBe("body")
    expect(opened).toEqual(["/srv/dist/client/logo.svg"])
  })

  it("sends a file whose address carries this build's id as immutable for a year", async () => {
    const response = await staticApp()(asset("/logo.svg"))
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable")
  })

  it("sends the client build's hashed files as immutable for a year", async () => {
    const response = await staticApp()("/assets/client-x1.js")
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable")
  })

  it("answers a matching If-None-Match with 304 and no body, weak or strong", async () => {
    for (const tag of [`W/"${HASH}"`, HASH]) {
      const response = await staticApp()("/logo.svg", { headers: { "If-None-Match": tag } })
      expect(response.status).toBe(304)
      expect(response.body).toBeNull()
    }
    expect(opened).toEqual([])
  })

  it("sends a file without a build id with the unversionedCacheControl option's value", async () => {
    const response = await staticApp({ unversionedCacheControl: "no-cache" })("/logo.svg")
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-cache")
  })

  it("answers a matching If-None-Match with 304 when unversionedCacheControl is set", async () => {
    const response = await staticApp({ unversionedCacheControl: "no-cache" })("/logo.svg", {
      headers: { "If-None-Match": `W/"${HASH}"` },
    })
    expect(response.status).toBe(304)
    expect(response.body).toBeNull()
    expect(response.headers.get("cache-control")).toBe("no-cache")
  })

  it("keeps a year and immutable for build-id and hashed files when unversionedCacheControl is set", async () => {
    const app = staticApp({ unversionedCacheControl: "no-cache" })
    for (const path of ["/assets/client-x1.js", asset("/logo.svg")]) {
      const response = await app(path)
      expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable")
    }
  })

  it("sends the ETag and the cache rule with a 304, as with the file", async () => {
    const response = await staticApp()("/logo.svg", { headers: { "If-None-Match": HASH } })
    expect(response.status).toBe(304)
    expect(response.headers.get("etag")).toBe(`W/"${HASH}"`)
    expect(response.headers.get("cache-control")).toBe(
      "no-cache, no-store, max-age=0, must-revalidate",
    )
  })

  it("redirects an address with another build's id to the same address without it", async () => {
    const response = await staticApp()("/logo.svg?v=2&__v=old")
    expect(response.status).toBe(307)
    expect(response.headers.get("location")).toBe("/logo.svg?v=2")
  })

  it("answers a method other than GET and HEAD with 405", async () => {
    const response = await staticApp()("/logo.svg", { method: "POST" })
    expect(response.status).toBe(405)
  })

  it("answers HEAD with the headers, no body, and closes the file", async () => {
    const response = await staticApp()("/logo.svg", { method: "HEAD" })
    expect(response.status).toBe(200)
    expect(response.headers.get("content-length")).toBe("4")
    expect(response.body).toBeNull()
    expect(closed).toBe(1)
  })

  it("passes an address the build has no file for to the next step", async () => {
    expect(await (await staticApp()("/pricing")).text()).toBe("next")
    expect(await (await staticApp()("/")).text()).toBe("next")
  })

  it("serves a file whose address has an encoded slash", async () => {
    expect(await (await staticApp()("/assets%2Fclient-x1.js")).text()).toBe("body")
    expect(opened).toEqual(["/srv/dist/client/assets/client-x1.js"])
  })

  it("serves a file whose address has doubled slashes, typed or encoded", async () => {
    // The app collapses typed ones first; encoded ones appear only once this middleware decodes.
    for (
      const path of [
        "//logo.svg",
        "/assets//client-x1.js",
        "/%2Flogo.svg",
        "/assets%2F%2Fclient-x1.js",
      ]
    ) {
      expect(await (await staticApp()(path)).text(), path).toBe("body")
    }
    expect(opened).toEqual([
      "/srv/dist/client/logo.svg",
      "/srv/dist/client/assets/client-x1.js",
      "/srv/dist/client/logo.svg",
      "/srv/dist/client/assets/client-x1.js",
    ])
  })

  it("serves the file a .. segment resolves to, as the URL parser resolves it first", async () => {
    for (const path of ["/../logo.svg", "/assets/../logo.svg", "/%2e%2e/logo.svg"]) {
      expect(await (await staticApp()(path)).text(), path).toBe("body")
    }
    expect(opened).toEqual(Array(3).fill("/srv/dist/client/logo.svg"))
  })

  it("passes a .. segment hidden behind encoded slashes on, without opening a file", async () => {
    expect(await (await staticApp()("/assets%2F..%2Flogo.svg")).text()).toBe("next")
    expect(opened).toEqual([])
  })

  it("passes an address with a malformed escape on, without opening a file", async () => {
    expect(await (await staticApp()("/%E0%A4%A")).text()).toBe("next")
    expect(opened).toEqual([])
  })

  it("lets an error other than a malformed escape reach the app, which answers 500", async () => {
    const scope = globalThis as { decodeURIComponent: (text: string) => string }
    const decode = scope.decodeURIComponent
    const logError = console.error
    const errors: unknown[] = []
    const failure = new TypeError("decode broke")
    scope.decodeURIComponent = () => {
      throw failure
    }
    console.error = (error: unknown) => errors.push(error)
    try {
      const response = await staticApp()("/logo.svg")
      expect(response.status).toBe(500)
    } finally {
      scope.decodeURIComponent = decode
      console.error = logError
    }
    expect(errors).toEqual([failure])
    expect(opened).toEqual([])
  })

  it("answers a missing /favicon.ico with 404 instead of a page", async () => {
    expect((await staticApp()("/favicon.ico")).status).toBe(404)
  })

  it("answers 404 when a listed file is gone from disk", async () => {
    expect((await staticApp()("/missing.txt")).status).toBe(404)
  })

  it("passes every request on when no build is set, as in development", async () => {
    const app = new App().use(staticFiles()).get("*", (ctx) => ctx.text("next"))
    const response = await app.handler()(new Request("https://example.test/logo.svg"))
    expect(await response.text()).toBe("next")
  })

  describe("byte ranges", () => {
    it("advertises Accept-Ranges: bytes on 200, 304, HEAD, 206 and 416 responses", async () => {
      const app = staticApp()
      expect((await app("/logo.svg")).headers.get("accept-ranges")).toBe("bytes")
      expect(
        (await app("/logo.svg", { headers: { "If-None-Match": HASH } })).headers.get(
          "accept-ranges",
        ),
      ).toBe("bytes")
      expect((await app("/logo.svg", { method: "HEAD" })).headers.get("accept-ranges")).toBe(
        "bytes",
      )
      expect(
        (await app("/logo.svg", { headers: { Range: "bytes=0-1" } })).headers.get("accept-ranges"),
      ).toBe("bytes")
      expect(
        (await app("/logo.svg", { headers: { Range: "bytes=10-20" } })).headers.get(
          "accept-ranges",
        ),
      ).toBe("bytes")
    })

    it("serves partial byte ranges with 206 and Content-Range", async () => {
      const cases = [
        ["bytes=0-0", "bytes 0-0/4", "1", "b"],
        ["bytes=1-1", "bytes 1-1/4", "1", "o"],
        ["bytes=0-1", "bytes 0-1/4", "2", "bo"],
        ["bytes=2-3", "bytes 2-3/4", "2", "dy"],
        ["bytes=2-", "bytes 2-3/4", "2", "dy"],
        ["bytes=-2", "bytes 2-3/4", "2", "dy"],
        ["bytes=0-999", "bytes 0-3/4", "4", "body"],
      ] as const
      for (const [range, contentRange, length, expected] of cases) {
        const response = await staticApp()("/logo.svg", { headers: { Range: range } })
        expect(response.status, range).toBe(206)
        expect(response.headers.get("content-range"), range).toBe(contentRange)
        expect(response.headers.get("content-length"), range).toBe(length)
        expect(await response.text(), range).toBe(expected)
      }
      expect(closed).toBe(cases.length)
    })

    it("answers an unsatisfiable range with 416 and closes the handle", async () => {
      const response = await staticApp()("/logo.svg", { headers: { Range: "bytes=10-20" } })
      expect(response.status).toBe(416)
      expect(response.headers.get("content-range")).toBe("bytes */4")
      expect(response.body).toBeNull()
      expect(closed).toBe(1)
    })

    it("answers a range on an empty file with 416 bytes */0 and closes the handle", async () => {
      setAssets({ buildId: "b1", css: [], script: null, preload: null, devScripts: [] })
      setStaticFiles({
        root: "/srv/dist",
        fs: {
          open: () =>
            Promise.resolve({
              size: 0,
              body: new ReadableStream<Uint8Array>({ start: (c) => c.close() }),
              close: () => closed++,
            }),
        },
        files: {
          "/empty.bin": {
            filePath: "client/empty.bin",
            hash: HASH,
            contentType: "application/octet-stream",
          },
        },
      })
      const handler = new App().use(staticFiles()).get("*", (ctx) => ctx.text("next")).handler()
      const response = await handler(
        new Request("https://example.test/empty.bin", { headers: { Range: "bytes=0-0" } }),
      )
      expect(response.status).toBe(416)
      expect(response.headers.get("content-range")).toBe("bytes */0")
      expect(response.body).toBeNull()
      expect(closed).toBe(1)
    })

    it("ignores malformed, multi-range and If-Range headers and serves the full 200 body", async () => {
      const app = staticApp()
      const cases: HeadersInit[] = [
        { Range: "bytes=abc" },
        { Range: "bytes=0-1, 2-3" },
        { Range: "bytes=0-1", "If-Range": `W/"${HASH}"` },
        { Range: "bytes=0-1", "If-Range": "Wed, 21 Oct 2015 07:28:00 GMT" },
      ]
      for (const headers of cases) {
        const response = await app("/logo.svg", { headers })
        expect(response.status, JSON.stringify(headers)).toBe(200)
        expect(response.headers.get("content-range")).toBeNull()
        expect(response.headers.get("content-length")).toBe("4")
        expect(await response.text()).toBe("body")
      }
    })

    it("ignores Range on HEAD and closes the handle", async () => {
      const response = await staticApp()("/logo.svg", {
        method: "HEAD",
        headers: { Range: "bytes=0-1" },
      })
      expect(response.status).toBe(200)
      expect(response.headers.get("content-range")).toBeNull()
      expect(response.headers.get("content-length")).toBe("4")
      expect(response.body).toBeNull()
      expect(closed).toBe(1)
    })

    it("answers 304 without opening the file when If-None-Match matches alongside Range", async () => {
      const response = await staticApp()("/logo.svg", {
        headers: { "If-None-Match": `W/"${HASH}"`, Range: "bytes=0-1" },
      })
      expect(response.status).toBe(304)
      expect(response.body).toBeNull()
      expect(opened).toEqual([])
    })

    it("uses openAt when start > 0 and closes the first handle", async () => {
      const openAtCalls: [string, number][] = []
      let closedCount = 0
      const fullBytes = new TextEncoder().encode("body")
      setAssets({ buildId: "b1", css: [], script: null, preload: null, devScripts: [] })
      setStaticFiles({
        root: "/srv/dist",
        fs: {
          open: () =>
            Promise.resolve({
              size: fullBytes.length,
              body: new Blob([fullBytes]).stream(),
              close: () => closedCount++,
            }),
          openAt: (path, start) => {
            openAtCalls.push([path, start])
            const slice = fullBytes.subarray(start)
            return Promise.resolve({
              size: fullBytes.length,
              body: new Blob([slice]).stream(),
              close: () => closedCount++,
            })
          },
        },
        files: {
          "/logo.svg": { filePath: "client/logo.svg", hash: HASH, contentType: "image/svg+xml" },
        },
      })
      const handler = new App().use(staticFiles()).get("*", (ctx) => ctx.text("next")).handler()
      const response = await handler(
        new Request("https://example.test/logo.svg", { headers: { Range: "bytes=2-3" } }),
      )
      expect(response.status).toBe(206)
      expect(response.headers.get("content-range")).toBe("bytes 2-3/4")
      expect(await response.text()).toBe("dy")
      expect(openAtCalls).toEqual([["/srv/dist/client/logo.svg", 2]])
      expect(closedCount).toBe(2)
    })

    it("falls back to 200 with the whole file when openAt returns null or a different size", async () => {
      for (const mode of ["null", "mismatch"] as const) {
        let closedCount = 0
        let openCalls = 0
        const oldBytes = new TextEncoder().encode("body")
        const newBytes = new TextEncoder().encode("updated")
        setAssets({ buildId: "b1", css: [], script: null, preload: null, devScripts: [] })
        setStaticFiles({
          root: "/srv/dist",
          fs: {
            open: () => {
              openCalls++
              const bytes = openCalls === 1 ? oldBytes : newBytes
              return Promise.resolve({
                size: bytes.length,
                body: new Blob([bytes]).stream(),
                close: () => closedCount++,
              })
            },
            openAt: () => {
              if (mode === "null") return Promise.resolve(null)
              return Promise.resolve({
                size: newBytes.length,
                body: new Blob([newBytes.subarray(2)]).stream(),
                close: () => closedCount++,
              })
            },
          },
          files: {
            "/logo.svg": {
              filePath: "client/logo.svg",
              hash: HASH,
              contentType: "image/svg+xml",
            },
          },
        })
        const handler = new App().use(staticFiles()).get("*", (ctx) => ctx.text("next")).handler()
        const response = await handler(
          new Request("https://example.test/logo.svg", { headers: { Range: "bytes=2-3" } }),
        )
        expect(response.status, mode).toBe(200)
        expect(response.headers.get("content-range"), mode).toBeNull()
        expect(response.headers.get("content-length"), mode).toBe(String(newBytes.length))
        expect(await response.text(), mode).toBe("updated")
        expect(openCalls, mode).toBe(2)
        expect(closedCount, mode).toBe(mode === "null" ? 1 : 2)
      }
    })

    it("closes the handle once when a 206 stream is cancelled", async () => {
      const response = await staticApp()("/logo.svg", { headers: { Range: "bytes=0-3" } })
      expect(response.status).toBe(206)
      await response.body!.cancel()
      expect(closed).toBe(1)
    })
  })
})
