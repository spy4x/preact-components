/**
 * A real `vite build` with `serviceWorker` listed before `webManifest`, the order `spy4x/template`
 * and the README use. Rollup starts `writeBundle` hooks in plugin order and runs them in parallel,
 * so this proves the worker hashes the folder only after the manifest is in it. Neither plugin is
 * given an `fs`, so both reach the real disk through their default, `runtimeFileSystem`.
 *
 * It writes to a temporary folder and Vite starts esbuild, so it runs on its own with
 * `--allow-write` and `--allow-run` (the root `test` task).
 */

import { build } from "vite"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { serviceWorker } from "./service-worker.ts"
import { webManifest, type WebManifestInput } from "./web-manifest.ts"

const icons: WebManifestInput["icons"] = [
  { src: `/icon-192.png`, sizes: `192x192`, type: `image/png` },
  { src: `/icon-512.png`, sizes: `512x512`, type: `image/png`, purpose: `any maskable` },
]

/** Builds a one-page app with `manifest` and returns the build id baked into its `sw.js`. */
async function buildIdWith(manifest: WebManifestInput): Promise<string> {
  const root = await Deno.makeTempDir()
  try {
    await Deno.writeTextFile(`${root}/index.html`, `<!doctype html><title>t</title>`)
    await Deno.writeTextFile(
      `${root}/sw.js`,
      `self.addEventListener("install", () => console.log(__BUILD_ID__))\n`,
    )
    await build({
      configFile: false,
      root,
      logLevel: `silent`,
      plugins: [
        serviceWorker({
          entry: `${root}/sw.js`,
          build: (config) => build(config),
        }),
        webManifest({ manifest }),
      ],
    })
    const worker = await Deno.readTextFile(`${root}/dist/sw.js`)
    const id = worker.match(/console\.log\("([0-9a-f]{12})"\)/)?.[1]
    if (!id) throw new Error(`No build id in sw.js:\n${worker}`)
    return id
  } finally {
    await Deno.remove(root, { recursive: true })
  }
}

describe(`serviceWorker in a real vite build`, () => {
  it(`changes its build id when only the manifest changes, listed before webManifest`, async () => {
    const before = await buildIdWith({ name: `Tasks`, icons })
    const after = await buildIdWith({ name: `Tasks`, icons, theme_color: `#000000` })
    expect(before).not.toBe(after)
  })
})
