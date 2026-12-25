/**
 * The built site's static files (`static/` and the client build), with Fresh 2's cache rules, so
 * caches and CDNs see the same headers as they did from Fresh:
 *
 * - `ETag: W/"<sha-256>"`, and `304` for a matching `If-None-Match`;
 * - a year, `immutable`, for an address that carries this build's id (`asset()` in `render.tsx`)
 *   and for the client build's hashed files under `/assets/`; no caching for any other, unless
 *   `StaticFilesOptions.unversionedCacheControl` says otherwise;
 * - an address with another build's id answers `307` to the same address without it;
 * - a `Range` request answers `206` with the requested byte range, or `416` when unsatisfiable,
 *   and `200`, `206`, `304` and `416` responses advertise `Accept-Ranges: bytes`;
 * - a method other than `GET` and `HEAD` answers `405`.
 *
 * The server entry hands it the build's list (`setStaticFiles`); without one, as in development,
 * where Vite serves the files, and in tests, it passes every request on.
 *
 * @module
 */
import { parseRange } from "@spy4x/server/http/range"
import { HttpError, type Middleware } from "./app.ts"
import { BUILD_ID_KEY, buildId } from "./render.tsx"

/** One file of the build, as the build lists it (the `website()` Vite plugin). */
export interface StaticFile {
  /** Path relative to the build's folder, such as `client/favicon.svg`. */
  filePath: string
  /** Hex SHA-256 of the contents. */
  hash: string
  /** The `Content-Type` it is sent with. */
  contentType: string
  /** True for a file whose name holds its hash. */
  immutable?: boolean
}

/**
 * A file opened for streaming; the shape of `StaticFileHandle` in `@spy4x/server/static`, so its
 * `denoStaticFs` fits {@link StaticBuild.fs} as it is.
 */
export interface StaticFileHandle {
  /** Size in bytes, sent as `Content-Length`. */
  size: number
  /** The contents, read as the response body is consumed. */
  body: ReadableStream<Uint8Array>
  /** Releases the file; called for a `HEAD` request, whose body is never read. */
  close: () => void
}

/** What the server entry hands {@link setStaticFiles}: the build's list and how to open a file. */
export interface StaticBuild {
  /** The build's files, keyed by their address, such as `/favicon.svg`. */
  files: Readonly<Record<string, StaticFile>>
  /** The build's folder, which `StaticFile.filePath` is relative to. */
  root: string
  /** Opens a file, or resolves to `null` when there is none at `path`. */
  fs: {
    open: (path: string) => Promise<StaticFileHandle | null>
    /**
     * Opens a file with its body starting at byte `start`, so a range request deep into a file
     * reads nothing before it. Optional: without it, {@link staticFiles} opens the file and skips
     * the bytes before `start`.
     */
    openAt?: (path: string, start: number) => Promise<StaticFileHandle | null>
  }
}

let BUILD: StaticBuild | null = null

/** The build's files; the server entry calls it once. */
export function setStaticFiles(build: StaticBuild | null): void {
  BUILD = build
}

/** How {@link staticFiles} caches. */
export interface StaticFilesOptions {
  /**
   * The `Cache-Control` for a file whose address has no build id and whose name holds no hash:
   * `"no-cache"` to revalidate with the ETag, or `"public, max-age=3600"`. Default:
   * `"no-cache, no-store, max-age=0, must-revalidate"`.
   */
  unversionedCacheControl?: string
}

/** Answer with the file at the request's path, when the build has one; else the next step. */
export function staticFiles<S>(
  { unversionedCacheControl = "no-cache, no-store, max-age=0, must-revalidate" }:
    StaticFilesOptions = {},
): Middleware<S> {
  return async (ctx) => {
    if (BUILD === null) return ctx.next()
    const { files, root, fs } = BUILD
    let pathname: string
    try {
      pathname = `/${
        decodeURIComponent(ctx.url.pathname).split("/").filter(Boolean).map(encodeURIComponent)
          .join("/")
      }`
    } catch (error) {
      if (!(error instanceof URIError)) throw error
      return ctx.next()
    }
    const file = Object.hasOwn(files, pathname) ? files[pathname] : undefined
    if (pathname === "/" || !file) {
      if (pathname === "/favicon.ico") return new Response(null, { status: 404 })
      return ctx.next()
    }
    const method = ctx.req.method
    if (method !== "GET" && method !== "HEAD") {
      return new Response("Method Not Allowed", { status: 405 })
    }
    const key = ctx.url.searchParams.get(BUILD_ID_KEY)
    if (key !== null && key !== buildId()) {
      const url = new URL(ctx.url)
      url.searchParams.delete(BUILD_ID_KEY)
      return new Response(null, { status: 307, headers: { location: url.pathname + url.search } })
    }
    const headers = new Headers({
      "Content-Type": file.contentType,
      "Accept-Ranges": "bytes",
      vary: "If-None-Match",
    })
    headers.set("Etag", `W/"${file.hash}"`)
    headers.append(
      "Cache-Control",
      key !== null || file.immutable
        ? "public, max-age=31536000, immutable"
        : unversionedCacheControl,
    )
    // The 304 carries the same validators as the 200, so the browser keeps revalidating with them.
    const ifNoneMatch = ctx.req.headers.get("If-None-Match")
    if (ifNoneMatch === file.hash || ifNoneMatch === `W/"${file.hash}"`) {
      return new Response(null, { status: 304, headers })
    }
    const fullPath = `${root}/${file.filePath}`
    const handle = await fs.open(fullPath)
    if (!handle) throw new HttpError(404)
    if (method === "HEAD") {
      headers.set("Content-Length", String(handle.size))
      handle.close()
      return new Response(null, { headers })
    }
    // Weak ETags never match If-Range (RFC 9110 §13.1.5), and no Last-Modified is sent.
    const range = ctx.req.headers.get("If-Range") !== null
      ? undefined
      : parseRange(ctx.req.headers.get("Range"), handle.size)
    if (range === "unsatisfiable") {
      handle.close()
      headers.set("Content-Range", `bytes */${handle.size}`)
      return new Response(null, { status: 416, headers })
    }
    if (range === undefined) {
      headers.set("Content-Length", String(handle.size))
      return new Response(handle.body, { headers })
    }
    const length = range.end - range.start + 1
    headers.set("Content-Length", String(length))
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${handle.size}`)
    let source = handle
    let skip = range.start
    if (range.start > 0 && fs.openAt) {
      handle.close()
      const moved = await fs.openAt(fullPath, range.start).catch(() => null)
      if (moved && moved.size === handle.size) {
        source = moved
        skip = 0
      } else {
        moved?.close()
        const fresh = await fs.open(fullPath)
        if (!fresh) throw new HttpError(404)
        headers.delete("Content-Range")
        headers.set("Content-Length", String(fresh.size))
        return new Response(fresh.body, { headers })
      }
    }
    return new Response(windowStream(source, skip, length), { status: 206, headers })
  }
}

/**
 * Emits `length` bytes after skipping `skip` bytes from `handle.body`, closing `handle` once on
 * completion, cancel, or read error.
 */
function windowStream(
  handle: StaticFileHandle,
  skip: number,
  length: number,
): ReadableStream<Uint8Array> {
  const reader = handle.body.getReader()
  let toSkip = skip
  let left = length
  let closed = false
  const closeOnce = () => {
    if (closed) return
    closed = true
    handle.close()
  }
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (left > 0) {
          const { done, value } = await reader.read()
          if (done) break
          let chunk = value
          if (toSkip > 0) {
            const dropped = Math.min(toSkip, chunk.byteLength)
            toSkip -= dropped
            chunk = chunk.subarray(dropped)
          }
          if (chunk.byteLength === 0) continue
          if (chunk.byteLength > left) chunk = chunk.subarray(0, left)
          left -= chunk.byteLength
          controller.enqueue(chunk)
          if (left > 0) return
        }
        closeOnce()
        controller.close()
        await reader.cancel().catch(() => {})
      } catch (error) {
        closeOnce()
        controller.error(error)
      }
    },
    cancel(reason) {
      closeOnce()
      return reader.cancel(reason)
    },
  })
}
