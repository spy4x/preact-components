import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { memoryFileSystem } from "@spy4x/platform/server/testing"
import type { ViteMiddleware, VitePlugin } from "./vite.ts"
import { buildWebManifest, webManifest, type WebManifestInput } from "./web-manifest.ts"

const icons: WebManifestInput["icons"] = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
  { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
]

describe("buildWebManifest", () => {
  it("fills in what an installable app needs", () => {
    const manifest = buildWebManifest({ name: "Tasks", icons })

    expect(manifest).toEqual({
      name: "Tasks",
      short_name: "Tasks",
      id: "/",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#ffffff",
      icons,
    })
  })

  it("starts and scopes the app at Vite's base", () => {
    const manifest = buildWebManifest({ name: "Tasks", icons }, "/app/")

    expect([manifest.start_url, manifest.scope, manifest.id]).toEqual(["/app/", "/app/", "/app/"])
  })

  it("keeps the caller's own values over the defaults", () => {
    const manifest = buildWebManifest({
      name: "Tasks",
      short_name: "T",
      display: "minimal-ui",
      start_url: "/today",
      icons,
    })

    expect([manifest.short_name, manifest.display, manifest.id]).toEqual([
      "T",
      "minimal-ui",
      "/today",
    ])
  })

  it("refuses icons a browser would not offer to install, naming each one missing", () => {
    expect(() => buildWebManifest({ name: "Tasks", icons: [icons[1]] })).toThrow(
      `needs a 192x192 icon, an icon with purpose "maskable"`,
    )
    expect(() => buildWebManifest({ name: "Tasks", icons: [icons[0]] })).toThrow(
      `needs a 512x512 icon, an icon with purpose "maskable"`,
    )
  })

  it("matches an icon size as a whole word of `sizes`, never as part of one", () => {
    const maskable = { src: "/m.png", sizes: "48x48", purpose: "maskable" as const }
    expect(() =>
      buildWebManifest({
        name: "Tasks",
        icons: [{ src: "/a.png", sizes: "1192x1192" }, icons[1], maskable],
      })
    ).toThrow("needs a 192x192 icon")
    expect(() =>
      buildWebManifest({
        name: "Tasks",
        icons: [icons[0], { src: "/b.png", sizes: "512x5120" }, maskable],
      })
    ).toThrow("needs a 512x512 icon")
    expect(() =>
      buildWebManifest({
        name: "Tasks",
        icons: [{ src: "/c.png", sizes: "192x192 512x512", purpose: "maskable" }],
      })
    ).not.toThrow()
  })

  it("refuses an empty name", () => {
    expect(() => buildWebManifest({ name: " ", icons })).toThrow("`name` is required")
  })
})

/** A plugin whose `writeTextFile` records the paths it writes. */
function recording() {
  const written: string[] = []
  const plugin = webManifest({
    manifest: { name: "Tasks", icons },
    writeTextFile: (path) => Promise.resolve(void written.push(path)),
  })
  return { written, plugin }
}

/** Calls the plugin's `writeBundle`, as the environment with `outDir` when one is given. */
function writeBundle(plugin: VitePlugin, outDir?: string) {
  const hook = plugin.writeBundle!
  const handler = typeof hook === "function" ? hook : hook.handler
  return handler.call(outDir ? { environment: { config: { build: { outDir } } } } : {})
}

describe("webManifest file access", () => {
  it("writes the manifest through fs", async () => {
    const fs = memoryFileSystem({ "/app/dist/index.html": "<p>" })
    const plugin = webManifest({ manifest: { name: "Tasks", icons }, fs })
    plugin.configResolved!({ command: "build", root: "/app", build: { outDir: "dist" } })
    await writeBundle(plugin)
    expect(JSON.parse(fs.files.get("/app/dist/manifest.webmanifest")!).name).toBe("Tasks")
  })

  it("uses the deprecated writeTextFile over fs when both are given", async () => {
    const written: string[] = []
    const fs = memoryFileSystem({ "/app/dist/index.html": "<p>" })
    const plugin = webManifest({
      manifest: { name: "Tasks", icons },
      writeTextFile: (path) => Promise.resolve(void written.push(path)),
      fs,
    })
    plugin.configResolved!({ command: "build", root: "/app", build: { outDir: "dist" } })
    await writeBundle(plugin)
    expect(written).toEqual(["/app/dist/manifest.webmanifest"])
    expect(fs.files.has("/app/dist/manifest.webmanifest")).toBe(false)
  })
})

describe("webManifest", () => {
  it("writes the manifest into the output folder after a build", async () => {
    const written: Array<[string, string]> = []
    const plugin = webManifest({
      manifest: { name: "Tasks", icons },
      writeTextFile: (path, text) => Promise.resolve(void written.push([path, text])),
    })
    plugin.configResolved!({ command: "build", root: "/app", build: { outDir: "dist" } })
    const write = plugin.writeBundle!
    await (typeof write === "function" ? write : write.handler).call({})

    expect(written.map(([path]) => path)).toEqual(["/app/dist/manifest.webmanifest"])
    expect(JSON.parse(written[0][1]).display).toBe("standalone")
  })

  it("writes no file from the dev server, through to its shutdown", async () => {
    const { written, plugin } = recording()
    plugin.configResolved!({ command: "serve", root: "/app", build: { outDir: "dist" } })
    plugin.configureServer!({ middlewares: { use: () => {} } })
    // The hooks the dev server calls on shutdown; `writeBundle` it never calls.
    plugin.buildEnd?.()
    await plugin.closeBundle?.call({})

    expect(written).toEqual([])
  })

  it("fails when the config resolves with a manifest that has no icons", () => {
    const plugin = webManifest({
      manifest: { name: "Tasks", icons: [] },
      writeTextFile: () => Promise.resolve(),
    })

    expect(() =>
      plugin.configResolved!({ command: "build", root: "/app", build: { outDir: "dist" } })
    ).toThrow("needs a 192x192 icon")
  })

  it("writes into the output folder of the environment whose bundle was written", async () => {
    const { written, plugin } = recording()
    plugin.configResolved!({ command: "build", root: "/app", build: { outDir: "dist" } })
    await writeBundle(plugin, "server-dist")
    await writeBundle(plugin, "/srv/out")

    expect(written).toEqual([
      "/app/server-dist/manifest.webmanifest",
      "/srv/out/manifest.webmanifest",
    ])
  })

  it("writes into an absolute output folder as it is, not below the root", async () => {
    const { written, plugin } = recording()
    plugin.configResolved!({ command: "build", root: "/app", build: { outDir: "/abs/out" } })
    await writeBundle(plugin)

    expect(written).toEqual(["/abs/out/manifest.webmanifest"])
  })

  it("serves the manifest from the dev server under the base", () => {
    const plugin = webManifest({
      manifest: { name: "Tasks", icons },
      writeTextFile: () => Promise.resolve(),
    })
    const middlewares: ViteMiddleware[] = []
    plugin.configResolved!({
      command: "serve",
      root: "/app",
      base: "/app/",
      build: { outDir: "d" },
    })
    plugin.configureServer!({ middlewares: { use: (middleware) => middlewares.push(middleware) } })
    const headers: Record<string, string> = {}
    let body = ""
    let passed = false
    const response = {
      statusCode: 0,
      setHeader: (name: string, value: string) => (headers[name] = value),
      end: (text: string) => (body = text),
    }

    middlewares[0]({ url: "/other.js" }, response, () => (passed = true))
    middlewares[0]({ url: "/app/manifest.webmanifest?v=1" }, response, () => {})

    expect(passed).toBe(true)
    expect(headers["Content-Type"]).toBe("application/manifest+json")
    expect(JSON.parse(body).start_url).toBe("/app/")
  })
})
