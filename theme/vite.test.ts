/**
 * Drives each Vite plugin's hook with the arguments Vite would pass, faked in memory, so no Vite
 * install is needed. The linked checkout test reads this workspace's package manifest.
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { stub } from "@std/testing/mock"
import { runtimeFileSystem } from "@spy4x/platform/server/runtime-fs"
import { memoryFileSystem } from "@spy4x/platform/server/testing"
import { COMPONENT_CLASSES, INK_CSS, PRESET_CSS, THEME_PREVIEW_CSS, TOKENS_CSS } from "./+index.ts"
import {
  denoModuleIds,
  npmSpecifiers,
  type NpmSpecifiersOptions,
  NpmVersionMismatchError,
  preactThemeCss,
  requireComponentCss,
  type ViteEnvironment,
  type VitePartialResolvedId,
  type VitePluginContext,
  type ViteResolveContext,
  type ViteResolveIdOptions,
} from "./vite.ts"

/** A plugin context whose `error` throws, the way Rollup's does. */
const pluginContext: VitePluginContext = {
  error(message: string): never {
    throw new Error(message)
  },
}

/** Runs the theme plugin's transform on `code` as the module `id`. */
function transform(code: string, id: string, stylesheet?: string): string | undefined {
  const plugin = preactThemeCss(stylesheet === undefined ? {} : { stylesheet })
  return plugin.transform!.call(pluginContext, code, id)
}

const THEME_IMPORTS = `@import "tailwindcss";
@import "@spy4x/preact-theme/tokens.css";
@import "@spy4x/preact-theme/preset.css";
.app { color: red; }`

/** The line the plugin appends. */
const SOURCE_LINE = `\n@source inline("${COMPONENT_CLASSES}");\n`

describe("preactThemeCss", () => {
  it("runs before other plugins, so Tailwind never sees the theme's @import lines", () => {
    expect(preactThemeCss().enforce).toBe("pre")
  })

  it("replaces the tokens and preset imports with the stylesheets' text", () => {
    const css = transform(THEME_IMPORTS, "/work/app/src/app.css")!
    expect(css).toBe(
      `@import "tailwindcss";\n${TOKENS_CSS}\n${PRESET_CSS}\n.app { color: red; }` + SOURCE_LINE,
    )
  })

  it("replaces the ink import when the stylesheet has one", () => {
    const code = THEME_IMPORTS.replace(
      `@import "@spy4x/preact-theme/preset.css";`,
      `@import "@spy4x/preact-theme/ink.css";\n@import "@spy4x/preact-theme/preset.css";`,
    )
    const css = transform(code, "/work/app/src/app.css")!
    expect(css).toBe(
      `@import "tailwindcss";\n${TOKENS_CSS}\n${INK_CSS}\n${PRESET_CSS}\n.app { color: red; }` +
        SOURCE_LINE,
    )
  })

  it("replaces the theme-preview import when the stylesheet has one", () => {
    const code = THEME_IMPORTS.replace(
      `@import "@spy4x/preact-theme/preset.css";`,
      `@import "@spy4x/preact-theme/theme-preview.css";\n@import "@spy4x/preact-theme/preset.css";`,
    )
    const css = transform(code, "/work/app/src/app.css")!
    expect(css).toBe(
      `@import "tailwindcss";\n${TOKENS_CSS}\n${THEME_PREVIEW_CSS}\n${PRESET_CSS}\n` +
        `.app { color: red; }` + SOURCE_LINE,
    )
  })

  it("appends @source inline with the components' class names", () => {
    const css = transform(THEME_IMPORTS, "/work/app/src/app.css")!
    expect(css.endsWith(SOURCE_LINE)).toBe(true)
  })

  it("rewrites the stylesheet the dev server requests with a query", () => {
    expect(transform(THEME_IMPORTS, "/work/app/src/app.css?direct")).toContain(TOKENS_CSS)
  })

  it("leaves every other module alone", () => {
    expect(transform(THEME_IMPORTS, "/work/app/src/other.css")).toBeUndefined()
    expect(transform(THEME_IMPORTS, "/work/app/src/app.css.ts")).toBeUndefined()
  })

  it("rewrites the stylesheet the option names instead of src/app.css", () => {
    expect(transform(THEME_IMPORTS, "/work/app/styles/main.css", "/styles/main.css"))
      .toContain(TOKENS_CSS)
    expect(transform(THEME_IMPORTS, "/work/app/src/app.css", "/styles/main.css"))
      .toBeUndefined()
  })

  it("throws when the stylesheet lacks the tokens or preset import", () => {
    const noTokens = THEME_IMPORTS.replace(`@import "@spy4x/preact-theme/tokens.css";`, ``)
    const noPreset = THEME_IMPORTS.replace(`@import "@spy4x/preact-theme/preset.css";`, ``)
    expect(() => transform(noTokens, "/work/app/src/app.css")).toThrow(
      `/src/app.css must contain @import "@spy4x/preact-theme/tokens.css";`,
    )
    expect(() => transform(noPreset, "/work/app/src/app.css")).toThrow(
      `/src/app.css must contain @import "@spy4x/preact-theme/preset.css";`,
    )
  })
})

/** The classes the plugin's `@source inline` line carries when the app names its `imports`. */
function inlinedClasses(imports: readonly string[]): string[] {
  const css = preactThemeCss({ imports }).transform!
    .call(pluginContext, THEME_IMPORTS, "/work/app/src/app.css")!
  return css.match(/@source inline\("(.*)"\);\n$/)![1].split(" ")
}

describe("preactThemeCss imports", () => {
  it("inlines a subpath's classes and those of its imports, not another component's", () => {
    const classes = inlinedClasses(["@spy4x/preact-ui/button"])
    // `button.tsx` has no class of its own; this one is in the `button-classes.ts` it imports.
    expect(classes).toContain("bg-primary-fill")
    expect(classes).not.toContain("pc-card")
    expect(classes).not.toContain("lg:w-64")
  })

  it("inlines what a package root re-exports, and no other package's component", () => {
    const classes = inlinedClasses(["@spy4x/preact-ui"])
    expect(classes).toContain("pc-card")
    expect(classes).toContain("bg-primary-fill")
    expect(classes).not.toContain("lg:w-64")
  })

  it("inlines the classes a component takes from another package", () => {
    expect(inlinedClasses(["@spy4x/preact-system/auth-form"])).toContain("bg-primary-fill")
  })

  it("follows a dynamic import, and ends where two modules import each other", () => {
    // `site-search.tsx` loads `site-search-palette.tsx` with `import()`, which imports it back.
    const classes = inlinedClasses(["@spy4x/preact-ui/site-search"])
    expect(classes).toContain("backdrop:bg-scrim")
    expect(classes).not.toContain("pc-card")
  })

  it("inlines the same for a specifier named twice as for one named once", () => {
    const once = inlinedClasses(["@spy4x/preact-ui/button"])
    expect(inlinedClasses(["@spy4x/preact-ui/button", "@spy4x/preact-ui/button"])).toEqual(once)
    expect(once.length).toBeLessThan(COMPONENT_CLASSES.split(" ").length)
  })

  it("inlines no class for an empty list or for the theme, which renders no component", () => {
    expect(inlinedClasses([])).toEqual([""])
    expect(inlinedClasses(["@spy4x/preact-theme", "@spy4x/preact-theme/vite"])).toEqual([""])
  })

  it("throws naming a specifier no library package publishes", () => {
    for (
      const specifier of [
        "@spy4x/preact-ui/buton",
        "@spy4x/preact-nope",
        "@spy4x/preact-themes",
        "@spy4x/platform/tokens",
        "preact",
      ]
    ) {
      expect(() => preactThemeCss({ imports: ["@spy4x/preact-ui/button", specifier] }))
        .toThrow(`no @spy4x/preact-* package publishes "${specifier}"`)
    }
  })
})

/** Runs the theme plugin's generateBundle over a build of the modules `ids`. */
async function checkCoverage(ids: string[], imports?: readonly string[]): Promise<void> {
  const context = { ...pluginContext, getModuleIds: () => ids }
  await preactThemeCss({ imports }).generateBundle!.call(context, {}, {})
}

/** The id `@deno/vite-plugin` and `denoModuleIds` give the library file `path`. */
function libraryId(path: string): string {
  const url = `https://jsr.io/@spy4x/${path}`
  return `\0deno::TSX::${url}::${url}#deno`
}

describe("preactThemeCss imports coverage", () => {
  it("names an unknown JSR module once across raw and wrapped ids", async () => {
    const path = "preact-ui/21.0.0/future.tsx"
    const raw = `https://jsr.io/@spy4x/${path}?v=1`
    for (const ids of [[raw], [libraryId(path)], [raw, libraryId(path)]]) {
      await expect(checkCoverage(ids, [])).rejects.toThrow(
        "stylesheet lacks: @spy4x/preact-ui/future.tsx.",
      )
    }
  })

  it("checks a separately linked package by its manifest for plain and Deno ids", async () => {
    const fs = memoryFileSystem({ "/other/ui/deno.json": '{"name":"@spy4x/preact-ui"}' })
    using _read = stub(runtimeFileSystem, "readText", fs.readText)
    const wrapped = "\0deno::TSX::./card.tsx::file:///other/ui/card.tsx#deno"
    for (const id of ["/other/ui/card.tsx?x", wrapped]) {
      await expect(checkCoverage([id], [])).rejects.toThrow("@spy4x/preact-ui/card.tsx")
    }
    await expect(checkCoverage(["/other/ui/sub/new.ts"], [])).rejects.toThrow(
      "@spy4x/preact-ui/sub/new.ts",
    )
  })

  it("fails when reading a linked manifest fails", async () => {
    using _read = stub(
      runtimeFileSystem,
      "readText",
      () => Promise.reject(new Error("read denied")),
    )
    await expect(checkCoverage(["/other/ui/card.tsx"], [])).rejects.toThrow("read denied")
  })

  it("fails a build naming every library module with classes that no import reaches", async () => {
    const ids = [
      libraryId("preact-ui/20.11.0/button-classes.ts"),
      libraryId("preact-ui/20.11.0/card.tsx"),
      libraryId("preact-system/20.11.0/shell.tsx"),
    ]
    await expect(checkCoverage(ids, ["@spy4x/preact-ui/button"])).rejects.toThrow(
      "library modules whose classes the stylesheet lacks: @spy4x/preact-system/shell.tsx, " +
        "@spy4x/preact-ui/card.tsx. Add the specifier",
    )
    await expect(checkCoverage(ids, [])).rejects.toThrow("@spy4x/preact-ui/button-classes.ts")
  })

  it("knows a module of a linked checkout by its path", async () => {
    const card = new URL("../ui/card.tsx", import.meta.url)
    for (const id of [card.pathname, `\0deno::TSX::${card.href}::${card.href}#deno`]) {
      await expect(checkCoverage([id], [])).rejects.toThrow("@spy4x/preact-ui/card.tsx")
    }
  })

  it("applies to every environment, the client build and the server build", () => {
    const plugin = preactThemeCss({ imports: [] })
    expect(plugin).not.toHaveProperty("applyToEnvironment")
    expect(plugin.apply).toBeUndefined()
  })

  it("passes a build whose library modules are all reached or render no class", async () => {
    await checkCoverage([
      libraryId("preact-ui/20.11.0/button.tsx"),
      libraryId("preact-ui/20.11.0/button-classes.ts"),
      libraryId("preact-signals/20.11.0/i18n/de.ts"),
      libraryId("preact-signals/20.11.0/online.ts"),
    ], ["@spy4x/preact-ui/button"])
  })

  it("ignores theme, unrelated packages, malformed ids, virtual ids and npm mirrors", async () => {
    const fs = memoryFileSystem({
      "/work/ui/deno.json": '{"name":"@example/ui"}',
      "/work/theme/deno.json": '{"name":"@spy4x/preact-theme"}',
      "/work/node_modules/@jsr/spy4x__preact-ui/deno.json": '{"name":"@spy4x/preact-ui"}',
    })
    using _read = stub(runtimeFileSystem, "readText", fs.readText)
    await checkCoverage([
      libraryId("preact-theme/20.11.0/vite.ts"),
      "/work/theme/vite.ts",
      "/work/ui/card.tsx",
      "/work/ui/shell.tsx",
      "/work/app/libs/ui/card.tsx",
      "\0vite/preload-helper.js",
      "\0deno::TSX::file:///work/ui/card.tsx",
      "https://jsr.io/@spy4x/preact-ui/20.11.0/",
      "/work/node_modules/@jsr/spy4x__preact-ui/card.tsx",
    ], [])
    expect(fs.calls.filter((call) => call.path === "/work/ui/deno.json")).toHaveLength(1)
  })

  it("checks nothing without imports", async () => {
    await checkCoverage([libraryId("preact-ui/20.11.0/card.tsx")])
  })
})

/** Runs the guard's generateBundle over `files`, each a file name and its contents. */
function generateBundle(
  files: Array<{ fileName: string; type: string; source?: string | Uint8Array }>,
  selectors?: readonly string[],
): void {
  const plugin = requireComponentCss(selectors === undefined ? {} : { selectors })
  const bundle = Object.fromEntries(files.map((file) => [file.fileName, file]))
  plugin.generateBundle!.call(pluginContext, {}, bundle)
}

const STYLED = `.lg\\:w-64{width:16rem}.focus\\:not-sr-only:focus{position:static}`

describe("requireComponentCss", () => {
  it("runs only in a build", () => {
    expect(requireComponentCss().apply).toBe("build")
  })

  it("passes a build whose CSS has the library's selectors", () => {
    generateBundle([{ fileName: "assets/app.css", type: "asset", source: STYLED }])
  })

  it("reads a CSS asset given as bytes", () => {
    generateBundle([
      { fileName: "assets/app.css", type: "asset", source: new TextEncoder().encode(STYLED) },
    ])
  })

  it("passes when the selectors are split across CSS files", () => {
    generateBundle([
      { fileName: "assets/a.css", type: "asset", source: `.lg\\:w-64{width:16rem}` },
      { fileName: "assets/b.css", type: "asset", source: `.focus\\:not-sr-only:focus{}` },
    ])
  })

  it("fails the build naming each selector the CSS lacks", () => {
    expect(() => generateBundle([{ fileName: "assets/app.css", type: "asset", source: `.btn{}` }]))
      .toThrow(`The built CSS lacks the library's classes: .lg\\:w-64, .focus\\:not-sr-only`)
  })

  it("fails the build when the CSS has one required selector but lacks the other", () => {
    expect(() =>
      generateBundle([{ fileName: "assets/app.css", type: "asset", source: `.lg\\:w-64{}` }])
    ).toThrow(`The built CSS lacks the library's classes: .focus\\:not-sr-only`)
  })

  it("does not count the selectors when only a script or a non-CSS asset holds them", () => {
    expect(() =>
      generateBundle([
        { fileName: "assets/app.css", type: "asset", source: `.btn{}` },
        { fileName: "assets/app.js", type: "chunk" },
        { fileName: "assets/notes.txt", type: "asset", source: STYLED },
        { fileName: "assets/fake.css", type: "chunk", source: STYLED },
      ])
    ).toThrow(`The built CSS lacks the library's classes`)
  })

  it("checks the selectors the option names instead of the defaults", () => {
    generateBundle([{ fileName: "a.css", type: "asset", source: `.x{}` }], [".x"])
    expect(() => generateBundle([{ fileName: "a.css", type: "asset", source: STYLED }], [".x"]))
      .toThrow(`lacks the library's classes: .x`)
  })
})

/** An error shaped like the one Deno's `readTextFile` rejects with for a missing file. */
function denoNotFound(): Error {
  const error = new Error(`No such file or directory`)
  error.name = "NotFound"
  return error
}

/** A file reader over `files`, rejecting a missing path the way `notFound` builds the error. */
function readerOf(
  files: Record<string, string>,
  notFound: () => unknown = denoNotFound,
): (path: string) => Promise<string> {
  return (path) => path in files ? Promise.resolve(files[path]) : Promise.reject(notFound())
}

interface ResolveSetup {
  /** What `this.resolve` answers for each bare specifier; absent means unresolved. */
  resolves: Record<string, string>
  /** The files the injected reader can read. */
  files: Record<string, string>
  /** How the reader rejects a missing file. */
  notFound?: () => unknown
  /** The environment `this.environment` returns. */
  environment?: ViteEnvironment
  /** The plugin's options, instead of a `readTextFile` over `files`. */
  options?: NpmSpecifiersOptions
}

/** Runs the npm plugin's resolveId, and records what it asked `this.resolve` for. */
async function resolveId(
  source: string,
  setup: ResolveSetup,
  importer: string | undefined = "/cache/jsr/preact-ui/button.tsx",
  options?: ViteResolveIdOptions,
): Promise<{ result: VitePartialResolvedId | null | undefined; asked: unknown[][] }> {
  const asked: unknown[][] = []
  const context: ViteResolveContext = {
    resolve(bare, from, options) {
      asked.push([bare, from, options])
      const id = setup.resolves[bare]
      return Promise.resolve(id === undefined ? null : { id })
    },
    environment: setup.environment ?? { name: "client" },
  }
  const plugin = npmSpecifiers(
    setup.options ?? { readTextFile: readerOf(setup.files, setup.notFound) },
  )
  const result = await plugin.resolveId!.call(context, source, importer, options)
  return { result, asked }
}

/** The options Vite passes for a CommonJS `require()`, which pick a dual package's require file. */
const REQUIRE_OPTIONS: ViteResolveIdOptions = {
  custom: { "node-resolve": { isRequire: true } },
  isEntry: false,
}

const SIGNALS_FILE = "/app/node_modules/@preact/signals/dist/signals.mjs"
const SIGNALS_MANIFEST = JSON.stringify({ name: "@preact/signals", version: "2.5.1" })

describe("npmSpecifiers", () => {
  it("runs before other plugins", () => {
    expect(npmSpecifiers({ readTextFile: readerOf({}) }).enforce).toBe("pre")
  })

  it("leaves a specifier without the npm: scheme to the other plugins", async () => {
    const { result, asked } = await resolveId("preact/hooks", { resolves: {}, files: {} })
    expect(result).toBeUndefined()
    expect(asked).toEqual([])
  })

  it("resolves a scoped versioned specifier to the app's copy of the bare package", async () => {
    const { result, asked } = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": SIGNALS_FILE },
      files: { "/app/node_modules/@preact/signals/package.json": SIGNALS_MANIFEST },
    })
    expect(result).toEqual({ id: SIGNALS_FILE })
    expect(asked).toEqual([
      ["@preact/signals", "/cache/jsr/preact-ui/button.tsx", { skipSelf: true }],
    ])
  })

  it("forwards the resolve options, so a require() still gets the require file", async () => {
    const { asked } = await resolveId(
      "npm:@preact/signals@2.5.1",
      {
        resolves: { "@preact/signals": SIGNALS_FILE },
        files: { "/app/node_modules/@preact/signals/package.json": SIGNALS_MANIFEST },
      },
      "/app/node_modules/cjs-dep/index.js",
      REQUIRE_OPTIONS,
    )
    expect(asked).toEqual([
      ["@preact/signals", "/app/node_modules/cjs-dep/index.js", {
        ...REQUIRE_OPTIONS,
        skipSelf: true,
      }],
    ])
  })

  it("keeps the subpath of a specifier written with a leading slash", async () => {
    const file = "/app/node_modules/preact/hooks/dist/hooks.mjs"
    const { result, asked } = await resolveId("npm:/preact@10.29.8/hooks", {
      resolves: { "preact/hooks": file },
      files: {
        "/app/node_modules/preact/hooks/package.json": JSON.stringify({ name: "preact-hooks" }),
        "/app/node_modules/preact/package.json": JSON.stringify({
          name: "preact",
          version: "10.29.8",
        }),
      },
    })
    expect(result).toEqual({ id: file })
    expect(asked[0][0]).toBe("preact/hooks")
  })

  it("skips a package.json that names another package, and a directory with none", async () => {
    // Walking up from dist/esm: a bundled package's manifest, then no manifest, then the right one.
    const { result } = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": "/app/node_modules/@preact/signals/dist/esm/signals.mjs" },
      files: {
        "/app/node_modules/@preact/signals/dist/esm/package.json": JSON.stringify({
          name: "bundled-helper",
          version: "9.9.9",
        }),
        "/app/node_modules/@preact/signals/package.json": SIGNALS_MANIFEST,
      },
    })
    expect(result).toEqual({ id: "/app/node_modules/@preact/signals/dist/esm/signals.mjs" })
  })

  it("throws NpmVersionMismatchError when the app's copy is another version", async () => {
    const attempt = resolveId("npm:@preact/signals@2.4.0", {
      resolves: { "@preact/signals": SIGNALS_FILE },
      files: { "/app/node_modules/@preact/signals/package.json": SIGNALS_MANIFEST },
    })
    const error = await attempt.then(() => undefined, (error: unknown) => error)
    expect(error).toBeInstanceOf(NpmVersionMismatchError)
    expect((error as Error).message).toBe(
      "npm:@preact/signals@2.4.0 (imported by /cache/jsr/preact-ui/button.tsx) resolved to " +
        "version 2.5.1. Pin the same version in the app's deno.json, or use a library release " +
        "pinned to the app's.",
    )
  })

  it("refuses an exact version that differs only in build metadata", async () => {
    const error = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": SIGNALS_FILE },
      files: {
        "/app/node_modules/@preact/signals/package.json": JSON.stringify({
          name: "@preact/signals",
          version: "2.5.1+local",
        }),
      },
    }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(NpmVersionMismatchError)
    expect((error as Error).message).toContain("resolved to version 2.5.1+local. Pin the same")
  })

  it("skips the version check for a specifier that names no version", async () => {
    const { result } = await resolveId("npm:@preact/signals", {
      resolves: { "@preact/signals": SIGNALS_FILE },
      files: {},
    })
    expect(result).toEqual({ id: SIGNALS_FILE })
  })

  it("answers null when the app has no copy of the package", async () => {
    const { result } = await resolveId("npm:@preact/signals@2.5.1", { resolves: {}, files: {} })
    expect(result).toBeNull()
  })

  it("reads a pre-bundled copy's version from the optimizer's source file", async () => {
    const environment: ViteEnvironment = {
      name: "client",
      depsOptimizer: {
        metadata: {
          optimized: { "preact/hooks": { src: "/app/node_modules/preact/hooks/dist/hooks.mjs" } },
          discovered: {},
        },
      },
    }
    const setup = {
      resolves: { "preact/hooks": "/app/node_modules/.vite/deps/preact_hooks.js?v=1a2b" },
      files: {
        "/app/node_modules/preact/package.json": JSON.stringify({
          name: "preact",
          version: "10.29.8",
        }),
      },
      environment,
    }
    const { result } = await resolveId("npm:/preact@10.29.8/hooks", setup)
    expect(result).toEqual({ id: "/app/node_modules/.vite/deps/preact_hooks.js?v=1a2b" })
    const mismatch = await resolveId("npm:/preact@10.0.0/hooks", setup).catch((e: unknown) => e)
    expect(mismatch).toBeInstanceOf(NpmVersionMismatchError)
  })

  it("falls back to the optimizer's discovered record for a pre-bundled copy", async () => {
    const { result } = await resolveId("npm:preact@10.29.8", {
      resolves: { "preact": "/app/node_modules/.vite/deps/preact.js" },
      files: {
        "/app/node_modules/preact/package.json": JSON.stringify({
          name: "preact",
          version: "10.29.8",
        }),
      },
      environment: {
        name: "client",
        depsOptimizer: {
          metadata: {
            optimized: {},
            discovered: { "preact": { src: "/app/node_modules/preact/dist/preact.mjs" } },
          },
        },
      },
    })
    expect(result).toEqual({ id: "/app/node_modules/.vite/deps/preact.js" })
  })

  it("throws when the optimizer has no record of a pre-bundled copy", async () => {
    const error = await resolveId("npm:preact@10.29.8", {
      resolves: { "preact": "/app/node_modules/.vite/deps/preact.js" },
      files: {},
    }).catch((e: unknown) => e)
    expect((error as Error).message).toBe("Cannot find the source of Vite's pre-bundled preact")
  })

  it("treats Node's ENOENT like Deno's NotFound while walking up", async () => {
    const enoent = () => Object.assign(new Error("ENOENT: no such file"), { code: "ENOENT" })
    const { result } = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": "/app/node_modules/@preact/signals/dist/signals.mjs" },
      files: { "/app/node_modules/@preact/signals/package.json": SIGNALS_MANIFEST },
      notFound: enoent,
    })
    expect(result).toEqual({ id: "/app/node_modules/@preact/signals/dist/signals.mjs" })
  })

  it("fails on a read error other than a missing file", async () => {
    const denied = () => Object.assign(new Error("permission denied"), { code: "EACCES" })
    const error = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": SIGNALS_FILE },
      files: {},
      notFound: denied,
    }).catch((e: unknown) => e)
    expect((error as Error).message).toBe("permission denied")
  })

  it("throws when no package.json above the file names the package", async () => {
    const error = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": SIGNALS_FILE },
      files: {},
    }).catch((e: unknown) => e)
    expect((error as Error).message).toBe(
      `Cannot find the package.json of @preact/signals above ${SIGNALS_FILE}`,
    )
  })
})

describe("npmSpecifiers file access", () => {
  const DIST = "/app/node_modules/@preact/signals/dist/esm/signals.mjs"

  it("reads each package.json through fs, walking past a folder that has none", async () => {
    const fs = memoryFileSystem({
      "/app/node_modules/@preact/signals/package.json": SIGNALS_MANIFEST,
    })
    const { result } = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": DIST },
      files: {},
      options: { fs },
    })
    expect(result).toEqual({ id: DIST })
    expect(fs.calls.map((call) => call.path)).toEqual([
      "/app/node_modules/@preact/signals/dist/esm/package.json",
      "/app/node_modules/@preact/signals/dist/package.json",
      "/app/node_modules/@preact/signals/package.json",
    ])
  })

  it("throws when fs finds no package.json above the file that names the package", async () => {
    const error = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": SIGNALS_FILE },
      files: {},
      options: { fs: memoryFileSystem() },
    }).catch((e: unknown) => e)
    expect((error as Error).message).toBe(
      `Cannot find the package.json of @preact/signals above ${SIGNALS_FILE}`,
    )
  })

  it("fails on an fs read error rather than treat the file as absent", async () => {
    const fs = { readText: () => Promise.reject(new Error("permission denied")) }
    const error = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": SIGNALS_FILE },
      files: {},
      options: { fs },
    }).catch((e: unknown) => e)
    expect((error as Error).message).toBe("permission denied")
  })

  it("uses the deprecated readTextFile over fs when both are given", async () => {
    const { result } = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": SIGNALS_FILE },
      files: {},
      options: {
        readTextFile: readerOf({
          "/app/node_modules/@preact/signals/package.json": SIGNALS_MANIFEST,
        }),
        fs: memoryFileSystem(),
      },
    })
    expect(result).toEqual({ id: SIGNALS_FILE })
  })

  it("reads the real disk when given neither, finding an absent file absent", async () => {
    const file = "/no-such-folder-npm-specifiers/node_modules/@preact/signals/signals.mjs"
    const error = await resolveId("npm:@preact/signals@2.5.1", {
      resolves: { "@preact/signals": file },
      files: {},
      options: {},
    }).catch((e: unknown) => e)
    expect((error as Error).message).toBe(
      `Cannot find the package.json of @preact/signals above ${file}`,
    )
  })
})

/** One caret specifier the published packages write, and the app's copy it resolves to. */
interface CaretForm {
  specifier: string
  bare: string
  name: string
  range: string
  inRange: string
  outOfRange: string
}

const CARET_FORMS: CaretForm[] = [
  {
    specifier: "npm:preact@^10.29.8",
    bare: "preact",
    name: "preact",
    range: "^10.29.8",
    inRange: "10.30.1",
    outOfRange: "11.0.0",
  },
  {
    specifier: "npm:/preact@^10.29.8/hooks",
    bare: "preact/hooks",
    name: "preact",
    range: "^10.29.8",
    inRange: "10.29.9",
    outOfRange: "10.29.7",
  },
  {
    specifier: "npm:@preact/signals@^2.5.1",
    bare: "@preact/signals",
    name: "@preact/signals",
    range: "^2.5.1",
    inRange: "2.6.0",
    outOfRange: "3.0.0",
  },
  {
    specifier: "npm:@preact/signals-core@^1.12.1",
    bare: "@preact/signals-core",
    name: "@preact/signals-core",
    range: "^1.12.1",
    inRange: "1.12.1",
    outOfRange: "1.11.9",
  },
]

/** Resolves `form` against an app whose copy of the package carries `version`. */
function resolveCaret(form: CaretForm, version: string) {
  const file = `/app/node_modules/${form.bare}/index.mjs`
  return resolveId(form.specifier, {
    resolves: { [form.bare]: file },
    files: {
      [`/app/node_modules/${form.name}/package.json`]: JSON.stringify({ name: form.name, version }),
    },
  })
}

describe("npmSpecifiers with a caret range", () => {
  for (const form of CARET_FORMS) {
    it(`accepts ${form.inRange} for ${form.specifier}`, async () => {
      const { result, asked } = await resolveCaret(form, form.inRange)
      expect(result).toEqual({ id: `/app/node_modules/${form.bare}/index.mjs` })
      expect(asked[0][0]).toBe(form.bare)
    })

    it(`refuses ${form.outOfRange} for ${form.specifier}, naming the range`, async () => {
      const error = await resolveCaret(form, form.outOfRange).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(NpmVersionMismatchError)
      expect((error as Error).message).toBe(
        `${form.specifier} (imported by /cache/jsr/preact-ui/button.tsx) resolved to version ` +
          `${form.outOfRange}, outside the range ${form.range}. Pin a version in that range in ` +
          `the app's deno.json, or use a library release whose range includes the app's.`,
      )
    })
  }
})

/** A JSR module as `@deno/vite-plugin` 2.0.4 names it after `specifier`: its id holds both. */
function denoId(specifier: string): string {
  return `\0deno::TSX::${specifier}::https://jsr.io/@spy4x/preact-ui/6.1.1/format.tsx#deno`
}

/** The three specifiers the template's build reached `format.tsx` by, as the Deno plugin got them. */
const FORMAT_SPECIFIERS = [
  "jsr:@spy4x/preact-ui@^6.1.1/format",
  "jsr:/@spy4x/preact-ui@6.1.1/format",
  "https://jsr.io/@spy4x/preact-ui/6.1.1/format.tsx",
]

/** Runs the module-id plugin's resolveId, and records what it asked `this.resolve` for. */
async function resolveDenoId(
  source: string,
  resolves: Record<string, string>,
  options?: ViteResolveIdOptions,
): Promise<{ result: VitePartialResolvedId | null | undefined; asked: unknown[][] }> {
  const asked: unknown[][] = []
  const context: ViteResolveContext = {
    resolve(specifier, from, options) {
      asked.push([specifier, from, options])
      const id = resolves[specifier]
      return Promise.resolve(id === undefined ? null : { id })
    },
    environment: { name: "client" },
  }
  const result = await denoModuleIds().resolveId!.call(
    context,
    source,
    "/app/src/main.tsx",
    options,
  )
  return { result, asked }
}

describe("denoModuleIds", () => {
  it("runs before other plugins", () => {
    expect(denoModuleIds().enforce).toBe("pre")
  })

  it("gives a module the Deno plugin reached by three specifiers one id", async () => {
    const resolves = Object.fromEntries(FORMAT_SPECIFIERS.map((s) => [s, denoId(s)]))
    const ids = new Set<string | undefined>()
    for (const specifier of FORMAT_SPECIFIERS) {
      const { result, asked } = await resolveDenoId(specifier, resolves)
      expect(asked).toEqual([[specifier, "/app/src/main.tsx", { skipSelf: true }]])
      ids.add(result?.id)
    }
    // The id the Deno plugin itself gives the module when it is imported by its URL.
    expect([...ids]).toEqual([denoId("https://jsr.io/@spy4x/preact-ui/6.1.1/format.tsx")])
  })

  it("forwards the resolve options, so a require() still gets the require file", async () => {
    const specifier = FORMAT_SPECIFIERS[0]
    const { asked } = await resolveDenoId(
      specifier,
      { [specifier]: denoId(specifier) },
      REQUIRE_OPTIONS,
    )
    expect(asked).toEqual([[specifier, "/app/src/main.tsx", {
      ...REQUIRE_OPTIONS,
      skipSelf: true,
    }]])
  })

  it("leaves an id that is already resolved to Vite without asking the other plugins", async () => {
    const { result, asked } = await resolveDenoId(denoId(FORMAT_SPECIFIERS[0]), {})
    expect(result).toBeUndefined()
    expect(asked).toEqual([])
  })
})
