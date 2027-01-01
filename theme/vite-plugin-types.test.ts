/**
 * Type-level test: every plugin this package exports goes into Vite's `plugins` array as it is,
 * with no cast. `deno test` and `deno task ts:check` type-check this file; a plugin whose type
 * stops being assignable to Vite's `Plugin` fails both before any test runs.
 *
 * It holds only under the conditions an app like mig has, which this repository has too: the root
 * `compilerOptions` set `lib`, and `deno.lock` resolves `vite` without the `@types/node` peer. Then
 * Vite's `Connect.IncomingMessage` declares `originalUrl` and nothing else, and a request type
 * sharing no field with it is refused. Without `lib`, the request is `any` and the check proves
 * nothing; with `@types/node` beside Vite in the lock, the request has `url` and a narrower type
 * passes.
 */

import type { Plugin, UserConfig } from "vite"
import { denoModuleIds, npmSpecifiers, preactThemeCss, requireComponentCss } from "./vite.ts"
import { serviceWorker } from "./service-worker.ts"
import { webManifest } from "./web-manifest.ts"
import { expect } from "@std/expect"

const read = () => Promise.resolve("")

/** One value per exported factory, each typed as Vite's own `Plugin`. */
const plugins: Plugin[] = [
  preactThemeCss({ stylesheet: "/static/styles.css", imports: ["@spy4x/preact-ui/button"] }),
  requireComponentCss(),
  npmSpecifiers({ readTextFile: read }),
  denoModuleIds(),
  serviceWorker({
    entry: "sw.ts",
    build: () => Promise.resolve(),
    readDir: async function* () {},
    readFile: () => Promise.resolve(new Uint8Array()),
  }),
  webManifest({ manifest: { name: "App", icons: [] }, writeTextFile: () => Promise.resolve() }),
]

/** An app's config, including mig's form: a plugin spread with Vite's `applyToEnvironment`. */
const config: UserConfig = {
  plugins: [
    ...plugins,
    {
      ...requireComponentCss(),
      applyToEnvironment: (environment: { name: string }) => environment.name === "client",
    },
  ],
}

Deno.test("every exported Vite plugin type-checks as Vite's Plugin", () => {
  expect(config.plugins).toHaveLength(7)
})
