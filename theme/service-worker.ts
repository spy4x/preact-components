/**
 * `serviceWorker` — builds a service worker after the app build, with the build's own hash baked
 * in, so a deploy changes the worker's bytes (browsers see an update) and can name its cache after
 * the build (the old cache is dropped).
 *
 * A browser cannot load a worker that imports a `jsr:` or `npm:` specifier, so the worker's source
 * is bundled into one classic script. This module takes no `vite` dependency and calls no
 * Deno-only API: the app passes Vite's `build` and the plugins that worker build needs, and the
 * output folder is read through a `FileSystemPort`, by default the runtime's disk.
 *
 * @module
 */

import type { VitePlugin } from "./vite.ts"
import type { FileSystemPort } from "@spy4x/platform/server/ports"
import { runtimeFileSystem } from "@spy4x/platform/server/runtime-fs"

/**
 * A short hash of files, by path and content, so a change to any one of them, or a rename, changes
 * it. The order of the map does not matter.
 *
 * @param files Content by path.
 * @returns Twelve hex digits.
 */
export async function buildIdOf(files: ReadonlyMap<string, Uint8Array>): Promise<string> {
  const encoder = new TextEncoder()
  const parts: Uint8Array[] = []
  for (const path of [...files.keys()].sort()) {
    parts.push(encoder.encode(`${path}\0`), files.get(path)!, encoder.encode("\0"))
  }
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) {
    joined.set(part, offset)
    offset += part.length
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", joined))
  return [...digest.slice(0, 6)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

/** The part of a directory entry {@link ServiceWorkerOptions.readDir} yields. */
export interface ServiceWorkerDirEntry {
  /** The entry's name. */
  name: string
  /** Whether the entry is a directory. */
  isDirectory: boolean
}

/** Options for {@link serviceWorker}. */
export interface ServiceWorkerOptions {
  /** Absolute path of the worker's source file. */
  entry: string
  /** Vite's `build`, imported by the app: `import { build } from "vite"`. */
  build: (config: Record<string, unknown>) => Promise<unknown>
  /** Plugins the worker build needs to resolve its imports, such as `[deno()]`. */
  plugins?: unknown[]
  /**
   * Lists and reads the output folder to hash it: a `FileSystemPort` from
   * `@spy4x/platform/server/ports`, or any object with its `readDir` and `readBytes`. Default
   * `runtimeFileSystem` from `@spy4x/platform/server/runtime-fs`, the disk on Deno, Node and Bun.
   * `readBytes` is optional on the port, but this one needs it: without it (and without the
   * deprecated `readFile`) the plugin throws when it is created. A file that `readBytes` finds
   * gone after `readDir` listed it fails the build.
   */
  fs?: Pick<FileSystemPort, "readDir" | "readBytes">
  /**
   * Lists a directory: `Deno.readDir`. When both are given, this one lists and `fs` does not.
   *
   * @deprecated Use `fs`.
   */
  readDir?: (path: string) => AsyncIterable<ServiceWorkerDirEntry>
  /**
   * Reads a file: `Deno.readFile`. When both are given, this one reads and `fs` does not.
   *
   * @deprecated Use `fs`.
   */
  readFile?: (path: string) => Promise<Uint8Array>
  /** The worker's file name in the output folder. Default `sw.js`. */
  fileName?: string
  /** The global the build id is defined as in the worker. Default `__BUILD_ID__`. */
  buildIdName?: string
  /**
   * Whether the dev server serves the worker at `/<fileName>` (under Vite's `base`). Default
   * `true`.
   */
  dev?: boolean
}

/** The build id the worker gets from the dev server, where there is no build to hash. */
const DEV_BUILD_ID = "dev"

/** How the plugin lists and reads the output folder. */
interface FolderAccess {
  /** The entries of one directory. */
  list(
    path: string,
  ): AsyncIterable<ServiceWorkerDirEntry> | Promise<Iterable<ServiceWorkerDirEntry>>
  /** A file's bytes; rejects when the file is gone. */
  read(path: string): Promise<Uint8Array>
}

/**
 * The folder access from the options: each deprecated reader when it is given, else `fs`, else the
 * runtime's disk. Throws when the chosen `fs` has no `readBytes` and no `readFile` replaces it.
 */
function folderAccess(options: ServiceWorkerOptions): FolderAccess {
  const fs = options.fs ?? runtimeFileSystem
  const { readDir, readFile } = options
  const readBytes = fs.readBytes?.bind(fs)
  if (!readFile && !readBytes) {
    throw new Error(
      "serviceWorker: the `fs` given has no readBytes, which it needs to hash the output folder",
    )
  }
  return {
    list: readDir ?? ((path) => fs.readDir(path)),
    read: readFile ?? (async (path) => {
      const bytes = await readBytes!(path)
      if (bytes === null) throw new Error(`serviceWorker: ${path} was gone when it was read`)
      return bytes
    }),
  }
}

/** Every file below `dir` except `skip`, keyed by its path relative to `base`. */
async function readFiles(
  access: FolderAccess,
  dir: string,
  base: string,
  skip: string,
  into = new Map<string, Uint8Array>(),
): Promise<Map<string, Uint8Array>> {
  for await (const entry of await access.list(dir)) {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory) await readFiles(access, path, base, skip, into)
    else if (path !== skip) into.set(path.slice(base.length), await access.read(path))
  }
  return into
}

/**
 * Builds the worker at `entry` into the output folder once the app build is written, as one
 * classic script (`iife`). The build id, a hash of every other file in that folder, is defined in
 * the worker as `__BUILD_ID__` (see `buildIdName`); the worker uses it in its cache name. The work
 * runs in a `writeBundle` hook with `order: "post"`, after every plain `writeBundle` (such as
 * `webManifest`'s) whatever the plugin order, and after every other `post` one listed before it, so
 * their files are in the hash. A plugin that Vite orders after this one (listed later, or with
 * `enforce: "post"`) and whose `writeBundle` is also `post` writes after the hash: list it before
 * this one, without `enforce: "post"`. A failed app build never reaches `writeBundle`,
 * so it builds no worker and the app build's own error is the one reported. With several
 * environments, the worker goes into the output folder of the environment whose bundle was written
 * (Vite 6+). A build with `build.write: false` writes nothing, so it calls no `writeBundle`; the
 * plugin throws for it rather than build no worker.
 *
 * The dev server serves the same worker from memory at `/<fileName>` (under Vite's `base`), built
 * with the same settings, with `__BUILD_ID__` set to `"dev"` and `Cache-Control:
 * no-cache`. It rebuilds the worker on every request, so an edit shows on the next fetch; a failed
 * build answers 500 with the error's message. `dev: false` turns this off.
 *
 * @param options See {@link ServiceWorkerOptions}.
 * @throws When the `fs` given has no `readBytes` and no deprecated `readFile` replaces it.
 */
export function serviceWorker(options: ServiceWorkerOptions): VitePlugin {
  const fileName = options.fileName ?? "sw.js"
  const buildIdName = options.buildIdName ?? "__BUILD_ID__"
  const access = folderAccess(options)
  let base = "/"
  let root = ""
  let outDir = ""
  /** The worker build's config: `out` adds output settings to the shared ones. */
  const config = (buildId: string, out: Record<string, unknown>) => ({
    configFile: false,
    publicDir: false,
    logLevel: "warn",
    plugins: options.plugins ?? [],
    define: { [buildIdName]: JSON.stringify(buildId) },
    build: {
      ...out,
      lib: { entry: options.entry, formats: ["iife"], name: "sw", fileName: () => fileName },
    },
  })
  /** Builds the worker in memory and returns its code. */
  const bundle = async () => {
    const result = await options.build(config(DEV_BUILD_ID, { write: false }))
    const outputs = (Array.isArray(result) ? result : [result]) as Array<{
      output?: Array<{ type: string; code?: string }>
    }>
    const chunk = outputs[0]?.output?.find((file) => file.type === "chunk")
    if (!chunk?.code) throw new Error("The worker build produced no script")
    return chunk.code
  }
  return {
    name: "service-worker",
    configResolved: (resolved) => {
      // `build.write: false` keeps the app build in memory, so Rollup never calls `writeBundle`
      // and the worker would silently not be built.
      if (resolved.command === "build" && (resolved.build as { write?: boolean }).write === false) {
        throw new Error(
          "serviceWorker builds the worker once Vite writes the app build, and build.write is " +
            "false, so nothing is written and no worker would be built. Remove build.write: " +
            "false, or leave serviceWorker out of this build.",
        )
      }
      base = resolved.base ?? "/"
      root = resolved.root
      outDir = resolved.build.outDir
    },
    configureServer(server) {
      if (options.dev === false) return
      const path = `${base.endsWith("/") ? base : `${base}/`}${fileName}`
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?")[0] !== path) return next()
        bundle().then((code) => {
          response.statusCode = 200
          response.setHeader("Content-Type", "text/javascript")
          response.setHeader("Cache-Control", "no-cache")
          response.end(code)
        }, (error: unknown) => {
          response.statusCode = 500
          response.setHeader("Content-Type", "text/plain")
          response.setHeader("Cache-Control", "no-cache")
          response.end(error instanceof Error ? error.message : String(error))
        })
      })
    },
    // `post` and `sequential`: Rollup runs `writeBundle` hooks in parallel, so this one waits for
    // every plain one, and every `post` one listed before it, to finish writing before it hashes
    // the folder. A `post` one listed after it runs later.
    writeBundle: {
      order: "post",
      sequential: true,
      async handler() {
        // With several environments (client and server, as in Fresh), `configResolved` runs once
        // per environment, so its last output folder may not be this one's. Vite 6+ names this one.
        const dir = this?.environment?.config.build.outDir ?? outDir
        const out = dir.startsWith("/") ? dir : `${root}/${dir.replace(/^\.\//, "")}`
        const files = await readFiles(access, out, out, `${out}/${fileName}`)
        await options.build(config(await buildIdOf(files), { outDir: out, emptyOutDir: false }))
      },
    },
  }
}
