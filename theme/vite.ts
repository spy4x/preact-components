/**
 * `@spy4x/preact-theme/vite` — the Vite plugins a Deno app needs to use the `@spy4x/preact-*`
 * packages.
 *
 * Six plugins, each a factory an app lists in its `vite.config.ts`:
 *
 * - {@link preactThemeCss} answers the theme's `@import` lines in the app's stylesheet with the
 *   text this package exports, and appends `@source inline(...)` with {@link COMPONENT_CLASSES}, or
 *   with only the classes the app's `imports` reach.
 * - {@link requireComponentCss} fails a build whose CSS lacks the components' classes.
 * - {@link npmSpecifiers} resolves the `npm:` specifiers inside the library's modules to the app's
 *   own copy, and fails when the versions differ.
 * - {@link denoModuleIds} gives each module `@deno/vite-plugin` loads one id, so it runs once.
 * - {@link serviceWorker} bundles a service worker after the app build, with a hash of the build
 *   defined in it.
 * - {@link webManifest} writes `manifest.webmanifest` from a typed object with install defaults.
 *
 * The plugins are typed structurally ({@link VitePlugin}): this package takes no `vite`
 * dependency, and an object of this shape is accepted wherever Vite takes a plugin. Nothing here
 * calls a Deno-only API: a plugin that reads or writes files does it through the `FileSystemPort`
 * (`@spy4x/platform/server/ports`), by default `runtimeFileSystem`, which
 * runs on Deno, Node and Bun.
 *
 * @module
 */

import { COMPONENT_CLASSES } from "./component-classes.ts"
import { INK_CSS } from "./ink-css.ts"
import { classesOf, reachedModules, uncoveredModules } from "./library-modules.ts"
import { THEME_PREVIEW_CSS } from "./theme-preview-css.ts"
import { PRESET_CSS } from "./preset-css.ts"
import { TOKENS_CSS } from "./tokens-css.ts"
import { canParse, satisfies, tryParse, tryParseRange } from "@std/semver"
import type { FileSystemPort } from "@spy4x/platform/server/ports"
import { runtimeFileSystem } from "@spy4x/platform/server/runtime-fs"

/** The part of Rollup's plugin context the hooks below call. */
export interface VitePluginContext {
  /** Fails the build with `message`. */
  error(message: string): never
  /** The ids of every module in the build. Always there in a build; optional for a test's fake. */
  getModuleIds?(): Iterable<string>
}

/** What {@link ViteResolveContext.resolve} answers: the id another plugin resolved a module to. */
export interface VitePartialResolvedId {
  /** The resolved module id, usually an absolute file path, possibly with a query. */
  id: string
}

/** The dependency optimizer's record of one pre-bundled import. */
export interface ViteOptimizedDep {
  /** The original file Vite bundled from. */
  src?: string
}

/** The part of a Vite environment {@link npmSpecifiers} reads: the dev server's optimizer. */
export interface ViteEnvironment {
  /** The environment's name, such as `client` or `ssr`. */
  name: string
  /** Present in the dev server; a build environment has none. */
  depsOptimizer?: {
    metadata: {
      optimized: Record<string, ViteOptimizedDep>
      discovered: Record<string, ViteOptimizedDep>
    }
  }
}

/**
 * The options Vite passes as the third argument of `resolveId`. A plugin that resolves through
 * `this.resolve` forwards them, because they carry how the module was imported: a CommonJS
 * `require()` sets `custom['node-resolve'].isRequire`, which picks a dual package's `require` file.
 */
export interface ViteResolveIdOptions {
  /** Data other plugins attach to the import, such as `node-resolve`'s `isRequire`. */
  custom?: Record<string, unknown>
  /** Whether the module is an entry point of the build. */
  isEntry?: boolean
  /** Any other option Vite or Rollup adds. */
  [key: string]: unknown
}

/** The plugin context inside `resolveId`. */
export interface ViteResolveContext {
  /** Resolves `source` through every other plugin. */
  resolve(
    source: string,
    importer: string | undefined,
    options: ViteResolveIdOptions & { skipSelf: boolean },
  ): Promise<VitePartialResolvedId | null>
  /** The environment the module is resolved for. */
  environment: ViteEnvironment
}

/** One file of the bundle `generateBundle` receives: a CSS or other asset, or a JS chunk. */
export interface ViteOutputFile {
  /** `asset` or `chunk`. */
  type: string
  /** The file's name in the output directory. */
  fileName: string
  /** An asset's contents; a chunk has none. */
  source?: string | Uint8Array
}

/** The part of Vite's resolved config the plugins here read. */
export interface ViteResolvedConfig {
  /** `build` for `vite build`, `serve` for the dev server. */
  command: "build" | "serve"
  /** The project root. */
  root: string
  /** The public base path, such as `/` or `/app/`. */
  base?: string
  /** Build options. */
  build: { outDir: string }
}

/** The plugin context inside `writeBundle` and `closeBundle`: the environment, in Vite 6+. */
export interface ViteBuildContext {
  /** The environment whose bundle was written or closed, with its own resolved config. */
  environment?: { config: { build: { outDir: string } } }
}

/** The part of a Node HTTP response a dev-server middleware writes. */
export interface ViteServerResponse {
  /** The status code to send. */
  statusCode: number
  /** Sets one response header. */
  setHeader(name: string, value: string): unknown
  /** Sends `body` and ends the response. */
  end(body: string): unknown
}

/**
 * The part of a dev-server request a middleware reads.
 *
 * `originalUrl` is the one field Vite's own `Connect.IncomingMessage` declares, so Vite's request
 * shares it even when Node's `http` types resolve without `url` (as in a Deno app whose
 * `compilerOptions` set `lib`). With `url` alone, TypeScript refuses the request as having "no
 * properties in common", and with it every plugin here.
 */
export interface ViteRequest {
  /** The request's path and query, which Vite strips of the base path. */
  url?: string
  /** The path and query as the browser sent them. */
  originalUrl?: string
}

/** A Connect middleware: answers the request, or passes it on with `next()`. */
export type ViteMiddleware = (
  request: ViteRequest,
  response: ViteServerResponse,
  next: (error?: unknown) => void,
) => void

/** The part of Vite's dev server {@link VitePlugin.configureServer} uses. */
export interface ViteDevServer {
  /** The server's Connect app. */
  middlewares: { use(middleware: ViteMiddleware): unknown }
}

/**
 * The shape of a Vite plugin, cut down to the hooks the plugins here implement.
 *
 * Each field is a subset of the one Vite declares, so a value of this type goes into Vite's
 * `plugins` array as it is, with no cast. `vite-plugin-types.test.ts` holds every plugin here to
 * `vite@7.3.8`'s own `Plugin` type; the package itself still takes no `vite` dependency.
 */
export interface VitePlugin {
  /** The plugin's name, shown in Vite's errors and warnings. */
  name: string
  /** `pre` runs the plugin before Vite's own plugins and before those without it. */
  enforce?: "pre" | "post"
  /** Limits the plugin to `vite build` or to the dev server. */
  apply?: "build" | "serve"
  /** Rewrites a module's source. */
  transform?: (
    this: VitePluginContext,
    code: string,
    id: string,
  ) => string | undefined
  /** Resolves an import to a module id. */
  resolveId?: (
    this: ViteResolveContext,
    source: string,
    importer: string | undefined,
    options?: ViteResolveIdOptions,
  ) => Promise<VitePartialResolvedId | null | undefined>
  /**
   * Receives the resolved config: the command (`build` or `serve`), the project root, the public
   * base path and the output folder.
   */
  configResolved?: (config: ViteResolvedConfig) => void
  /** Adds middleware to the dev server. */
  configureServer?: (server: ViteDevServer) => void
  /** Runs once the bundle is complete, with the error that ended it when it failed. */
  buildEnd?: (error?: Error) => void
  /** Runs once the build has written its files, and also after a failed build. */
  closeBundle?: (this: ViteBuildContext) => Promise<void>
  /**
   * Runs once the build has written its files, never after a failed build. As an object, `order:
   * "post"` runs it after the others and `sequential` waits for the ones before it to finish.
   */
  writeBundle?: ((this: ViteBuildContext) => Promise<void>) | {
    order?: "pre" | "post"
    sequential?: boolean
    handler: (this: ViteBuildContext) => Promise<void>
  }
  /** Runs once the bundle is written in memory, before it reaches disk. */
  generateBundle?: (
    this: VitePluginContext,
    options: unknown,
    bundle: Record<string, ViteOutputFile>,
  ) => void | Promise<void>
}

/** The theme's `@import` lines, each with the text it stands for and whether it is required. */
const THEME_STYLESHEETS: ReadonlyArray<{ specifier: string; text: string; required: boolean }> = [
  { specifier: "@spy4x/preact-theme/tokens.css", text: TOKENS_CSS, required: true },
  { specifier: "@spy4x/preact-theme/ink.css", text: INK_CSS, required: false },
  { specifier: "@spy4x/preact-theme/preset.css", text: PRESET_CSS, required: true },
  {
    specifier: "@spy4x/preact-theme/theme-preview.css",
    text: THEME_PREVIEW_CSS,
    required: false,
  },
]

/** Options for {@link preactThemeCss}. */
export interface PreactThemeCssOptions {
  /**
   * The end of the stylesheet's module id, from a `/`: the one file the plugin rewrites.
   * Default `/src/app.css`.
   */
  stylesheet?: string
  /**
   * The `@spy4x/preact-*` specifiers the app imports, such as `@spy4x/preact-ui/button`. The
   * stylesheet then carries only the classes of those modules and of the library modules they
   * import, and a build fails when it contains a library module with classes that none of them
   * reaches or a module absent from this theme's data. Omitted, it carries every component's
   * classes and nothing is checked.
   */
  imports?: readonly string[]
}

/**
 * Gives the app's stylesheet the `@spy4x/preact-*` design system before Tailwind compiles it.
 *
 * JSR cannot publish a CSS file as an importable module, so this package exports each
 * stylesheet's text instead. The plugin replaces each theme `@import` line in the stylesheet with
 * that text — `tokens.css` and `preset.css` are required, `ink.css` and `theme-preview.css` are optional — and appends one
 * `@source inline(...)` line with {@link COMPONENT_CLASSES}, so Tailwind emits the components'
 * classes without scanning the library's files. Deno keeps those files in its cache, and inside
 * the Alpine image Tailwind's scanner reads none of them (spy4x/preact-components#323).
 *
 * List it before `@tailwindcss/vite`.
 *
 * @throws When `imports` names a specifier no `@spy4x/preact-*` package publishes.
 * @throws From the transform, when the stylesheet lacks the `tokens.css` or `preset.css` import.
 */
export function preactThemeCss(options: PreactThemeCssOptions = {}): VitePlugin {
  const stylesheet = options.stylesheet ?? "/src/app.css"
  const reached = options.imports && reachedModules(options.imports)
  const classes = reached ? classesOf(reached) : COMPONENT_CLASSES
  return {
    name: "preact-theme-css",
    enforce: "pre",
    transform(code, id) {
      // The dev server asks for a linked stylesheet as `app.css?direct`, so drop the query first.
      if (!id.split("?")[0].endsWith(stylesheet)) return
      let css = code
      for (const { specifier, text, required } of THEME_STYLESHEETS) {
        const line = `@import "${specifier}";`
        if (!css.includes(line)) {
          if (required) throw new Error(`${stylesheet} must contain ${line}`)
          continue
        }
        // A function, so a `$` in the stylesheet is not read as a replacement pattern.
        css = css.replace(line, () => text)
      }
      return `${css}\n@source inline("${classes}");\n`
    },
    async generateBundle() {
      if (!reached) return
      const uncovered = await uncoveredModules(this.getModuleIds!(), reached)
      if (uncovered.length > 0) {
        this.error(
          `The build contains library modules whose classes the stylesheet lacks: ` +
            `${uncovered.map((module) => `@spy4x/preact-${module}`).join(", ")}. Add the ` +
            `specifier the app imports each one through, such as @spy4x/preact-ui/button, to ` +
            `\`imports\` in preactThemeCss(). If a module is unknown, align the package versions.`,
        )
      }
    },
  }
}

/** Options for {@link requireComponentCss}. */
export interface RequireComponentCssOptions {
  /**
   * Selectors, escaped as they appear in the built CSS, that the build must contain. Default: two
   * that only the library's components render, `.lg\:w-64` and `.focus\:not-sr-only`. Do not
   * pass a plain class such as `.sr-only`: Tailwind scans the app's `vite.config.ts` too, finds
   * the class written there, and emits it, so the guard could never fail.
   */
  selectors?: readonly string[]
}

/**
 * Fails `vite build` when the CSS it wrote lacks the library's classes.
 *
 * Without them the app renders unstyled, yet Tailwind still exits 0: that is how an Alpine image
 * once shipped without them. A few selectors only the library's components produce are enough to
 * catch a build where the class names never reached Tailwind.
 */
export function requireComponentCss(options: RequireComponentCssOptions = {}): VitePlugin {
  const selectors = options.selectors ?? [".lg\\:w-64", ".focus\\:not-sr-only"]
  return {
    name: "require-component-css",
    apply: "build",
    generateBundle(_options, bundle) {
      const css = Object.values(bundle)
        .filter((file) => file.type === "asset" && file.fileName.endsWith(".css"))
        .map((file) =>
          typeof file.source === "string" ? file.source : new TextDecoder().decode(file.source)
        )
        .join("\n")
      const missing = selectors.filter((selector) => !css.includes(selector))
      if (missing.length > 0) {
        this.error(`The built CSS lacks the library's classes: ${missing.join(", ")}`)
      }
    },
  }
}

/** Thrown when a library module asks for an npm package version the app does not have. */
export class NpmVersionMismatchError extends Error {
  override name = "NpmVersionMismatchError"
  /**
   * @param specifier The `npm:` specifier as the library's module wrote it.
   * @param resolvedVersion The version the app's copy of the package carries.
   * @param importer The module that imported it, when Vite knows.
   * @param range The range the specifier asks for, such as `^2.5.1`, when it is not one exact
   *   version; the message then names it.
   */
  constructor(
    specifier: string,
    resolvedVersion: string,
    importer: string | undefined,
    range?: string,
  ) {
    super(
      range === undefined
        ? `${specifier} (imported by ${importer ?? "unknown"}) resolved to version ` +
          `${resolvedVersion}. Pin the same version in the app's deno.json, or use a library ` +
          `release pinned to the app's.`
        : `${specifier} (imported by ${importer ?? "unknown"}) resolved to version ` +
          `${resolvedVersion}, outside the range ${range}. Pin a version in that range in the ` +
          `app's deno.json, or use a library release whose range includes the app's.`,
    )
  }
}

/**
 * Whether the app's `actual` version answers the `wanted` part of a specifier. One exact version
 * must match as written; anything else `@std/semver` parses as a range, such as `^2.5.1`, must
 * contain `actual`. A `wanted` that is neither never matches.
 */
function versionMatches(actual: string, wanted: string): boolean {
  if (actual === wanted) return true
  if (canParse(wanted)) return false
  const range = tryParseRange(wanted)
  const version = tryParse(actual)
  return range !== undefined && version !== undefined && satisfies(version, range)
}

/** Options for {@link npmSpecifiers}. */
export interface NpmSpecifiersOptions {
  /**
   * Reads each `package.json`: a `FileSystemPort` from `@spy4x/platform/server/ports`, or any
   * object with its `readText`. `null` means the file is absent; a rejection fails the build.
   * Default `runtimeFileSystem` from `@spy4x/platform/server/runtime-fs`, the disk on Deno, Node
   * and Bun.
   */
  fs?: Pick<FileSystemPort, "readText">
  /**
   * Reads a text file, and rejects when it does not exist: `Deno.readTextFile`, or Node's
   * `(path) => readFile(path, "utf8")`. A rejection whose `name` is `NotFound` (Deno) or whose
   * `code` is `ENOENT` (Node) means the file is absent; any other rejection fails the build. When
   * both are given, this one is used and `fs` is ignored.
   *
   * @deprecated Use `fs`.
   */
  readTextFile?: (path: string) => Promise<string>
}

/** Whether `error` says a file does not exist, in Deno's words or Node's. */
function isNotFound(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false
  const { name, code } = error as { name?: unknown; code?: unknown }
  return name === "NotFound" || code === "ENOENT"
}

/**
 * The text of a file, or `null` when it is absent, from the deprecated `readTextFile` when it is
 * given, else from `fs`, else from the runtime's disk.
 */
function textReader(options: NpmSpecifiersOptions): (path: string) => Promise<string | null> {
  const { readTextFile } = options
  if (!readTextFile) {
    const fs = options.fs ?? runtimeFileSystem
    return (path) => fs.readText(path)
  }
  return (path) =>
    readTextFile(path).catch((error: unknown) => {
      if (isNotFound(error)) return null
      throw error
    })
}

/** The directory part of a `/`-separated path; the path itself at its root. */
function parentOf(path: string): string {
  const slash = path.lastIndexOf("/")
  if (slash < 0) return path
  if (slash === 0) return "/"
  return path.slice(0, slash)
}

/**
 * The version of npm package `name` that Vite resolved as `resolvedId`, read from the nearest
 * `package.json` above it that names that package. In the dev server `resolvedId` is Vite's
 * pre-bundled copy under `.vite/deps/`, which carries no version, so the original file comes from
 * the dependency optimizer's record of it (`key` is the import it was bundled for, such as
 * `preact/hooks`).
 */
async function resolvedVersion(
  readText: (path: string) => Promise<string | null>,
  environment: ViteEnvironment,
  name: string,
  key: string,
  resolvedId: string,
): Promise<string> {
  let file = resolvedId.split("?")[0]
  if (file.includes("/.vite/deps/")) {
    const metadata = environment.depsOptimizer?.metadata
    const source = metadata?.optimized[key]?.src ?? metadata?.discovered[key]?.src
    if (!source) throw new Error(`Cannot find the source of Vite's pre-bundled ${key}`)
    file = source
  }
  for (let dir = parentOf(file); dir !== parentOf(dir); dir = parentOf(dir)) {
    const text = await readText(`${dir}/package.json`)
    if (text === null) continue
    const manifest = JSON.parse(text) as { name?: string; version?: string }
    if (manifest.name === name && manifest.version) return manifest.version
  }
  throw new Error(`Cannot find the package.json of ${name} above ${file}`)
}

/**
 * Resolves the `npm:` specifiers inside `@spy4x/preact-*` modules to the app's own copy of that
 * package, and refuses one whose version or range the app's copy does not satisfy.
 *
 * `@deno/vite-plugin` 1.0.6 turns `npm:@preact/signals@2.5.1` into an empty module id (it cuts a
 * scoped name at its first `@`) and drops the subpath of `npm:/preact@10.29.8/hooks`, so the build
 * fails. A page must load exactly one preact anyway, so each specifier resolves to the bare package
 * plus its subpath, and the build fails with {@link NpmVersionMismatchError} when the app's copy is
 * not the version the specifier names. A specifier may name one exact version
 * (`npm:@preact/signals@2.5.1`), which the app's copy must equal, or a range
 * (`npm:@preact/signals@^2.5.1`, `npm:/preact@^10.29.8/hooks`), which it must fall inside.
 *
 * List it before `deno()` from `@deno/vite-plugin`, so it runs first.
 *
 * Delete it once denoland/deno-vite-plugin#74 is fixed
 * (https://github.com/denoland/deno-vite-plugin/issues/74): that bug is its only reason to exist.
 *
 * @param options See {@link NpmSpecifiersOptions}; with none it reads the disk.
 */
export function npmSpecifiers(options: NpmSpecifiersOptions = {}): VitePlugin {
  const readText = textReader(options)
  return {
    name: "npm-specifiers",
    enforce: "pre",
    async resolveId(source, importer, resolveOptions) {
      const match = /^npm:\/?((?:@[^/@]+\/)?[^/@]+)(?:@([^/]+))?(\/.*)?$/.exec(source)
      if (!match) return
      const [, name, version, subpath = ""] = match
      const bare = `${name}${subpath}`
      const resolved = await this.resolve(bare, importer, { ...resolveOptions, skipSelf: true })
      if (!resolved || version === undefined) return resolved
      const actual = await resolvedVersion(
        readText,
        this.environment,
        name,
        bare,
        resolved.id,
      )
      if (!versionMatches(actual, version)) {
        const range = canParse(version) ? undefined : version
        throw new NpmVersionMismatchError(source, actual, importer, range)
      }
      return resolved
    },
  }
}

/** The start of the module ids `@deno/vite-plugin` gives the modules it loads itself. */
const DENO_ID_PREFIX = "\0deno::"

/**
 * The one id of a module `@deno/vite-plugin` loads, whatever specifier reached it.
 *
 * The Deno plugin's ids read `\0deno::<media type>::<specifier>::<resolved URL>#deno`. Its load
 * hook reads only the media type and the resolved URL, so the specifier in between is replaced by
 * the resolved URL. Any other id comes back unchanged.
 */
function denoModuleId(id: string): string {
  if (!id.startsWith(DENO_ID_PREFIX)) return id
  const [mediaType, _specifier, ...rest] = id.slice(DENO_ID_PREFIX.length).split("::")
  if (rest.length === 0) return id
  const resolved = rest.join("::")
  const url = resolved.endsWith("#deno") ? resolved.slice(0, -"#deno".length) : resolved
  return `${DENO_ID_PREFIX}${mediaType}::${url}::${resolved}`
}

/**
 * Gives each module `@deno/vite-plugin` loads one id, so a page runs one copy of it.
 *
 * `@deno/vite-plugin` 2.0.4 puts the specifier it was asked for into a module's id. The same JSR
 * module arrives as `jsr:@spy4x/preact-ui@^6.1.1/format` from the app,
 * `jsr:/@spy4x/preact-ui@6.1.1/format` from a module that loaded before its package did, and
 * `https://jsr.io/@spy4x/preact-ui/6.1.1/format.tsx` afterwards. Vite runs a module once per id,
 * so each name got a copy of its own, and a context such as `FormatContext` split in two: the
 * app's provider filled one copy and the screens read the other. This plugin rewrites every such
 * id so it names the module by its resolved URL alone.
 *
 * List it before `deno()` from `@deno/vite-plugin`, so it sees every id the Deno plugin gives.
 */
export function denoModuleIds(): VitePlugin {
  return {
    name: "deno-module-ids",
    enforce: "pre",
    async resolveId(source, importer, resolveOptions) {
      if (source.startsWith("\0")) return
      const resolved = await this.resolve(source, importer, { ...resolveOptions, skipSelf: true })
      if (!resolved || !resolved.id.startsWith(DENO_ID_PREFIX)) return resolved
      return { ...resolved, id: denoModuleId(resolved.id) }
    },
  }
}

export { buildIdOf, serviceWorker } from "./service-worker.ts"
export type { ServiceWorkerDirEntry, ServiceWorkerOptions } from "./service-worker.ts"
export { buildWebManifest, webManifest } from "./web-manifest.ts"
export type {
  WebManifest,
  WebManifestIcon,
  WebManifestInput,
  WebManifestOptions,
} from "./web-manifest.ts"
