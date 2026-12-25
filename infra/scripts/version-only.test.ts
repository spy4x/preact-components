import { assertRejects } from "@std/assert"
import { assertVersionOnly } from "./version-only.ts"

const config = (version: string, rest = "") =>
  `{\n  "name": "@spy4x/preact-ui",\n  "version": "${version}"${rest}\n}\n`
/** Checks one pull request, whose `ui/deno.json` is `mine` where main has `theirs`. */
const check = (changed: string[], mine = config("2.0.0"), theirs = config("1.9.0")) =>
  assertVersionOnly(changed, () => Promise.resolve(mine), () => Promise.resolve(theirs))

Deno.test("accepts new versions, with the doc examples a major release rewrites", async () => {
  await check(["ui/deno.json", "crud/deno.json", "docs/usage.md"])
})

Deno.test("refuses a config that differs from main in more than its version", async () => {
  const exported = config("2.0.0", `,\n  "exports": "./+index.ts"`)
  await assertRejects(() => check(["ui/deno.json"], exported), Error, "more than its version")
})

Deno.test("refuses a config without exactly one version line", async () => {
  const twice = config("2.0.0", `,\n  "version": "2.0.0"`)
  await assertRejects(() => check(["ui/deno.json"], twice, twice), Error, "no single version line")
  await assertRejects(() => check(["pages/deno.json"], "{}", "{}"), Error, "no single version line")
})

Deno.test("refuses any other changed file", async () => {
  for (const path of ["ui/button.tsx", "deno.jsonc", "deno.lock", "a/b/deno.json"]) {
    await assertRejects(() => check(["ui/deno.json", path]), Error, `${path} changed`)
  }
})

Deno.test("refuses when main's copy cannot be read", async () => {
  await assertRejects(() =>
    assertVersionOnly(
      ["new/deno.json"],
      () => Promise.resolve(config("2.0.0")),
      () => Promise.reject(new Error("git show failed")),
    ), Error)
})
