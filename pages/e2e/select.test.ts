import { assertEquals } from "@std/assert"
import { byName, parseRepeat, prSpecs, repeated } from "./select.ts"

const specs = [
  { name: `Shell: a plain click on a user-menu link goes through navigate` },
  { name: `Shell: the user menu closes on Escape` },
  { name: `TagInput: Backspace removes the last tag` },
]

Deno.test("keeps only the specs whose name contains the text, ignoring case", () => {
  assertEquals(byName(specs, `USER-MENU LINK`), [specs[0]])
  assertEquals(byName(specs, ` shell: `), [specs[0], specs[1]])
  assertEquals(byName(specs, `nosuchspec`), [])
})

Deno.test("reads a repeat count of at least 1", () => {
  assertEquals(parseRepeat(`20`), 20)
  assertEquals(parseRepeat(` 1 `), 1)
})

Deno.test("refuses a repeat count that is not a whole number of at least 1", () => {
  for (const text of [`0`, `-1`, `1.5`, `2x`, `x`, ``, ` `]) {
    assertEquals(parseRepeat(text), undefined, text)
  }
})

Deno.test("repeats the whole list in order, once per time", () => {
  assertEquals(repeated([`a`, `b`], 3), [`a`, `b`, `a`, `b`, `a`, `b`])
  assertEquals(repeated([`a`, `b`], 1), [`a`, `b`])
})

const files = new Map([["pages/e2e/a.spec.ts", [1, 2, 3]], ["pages/e2e/b.spec.ts", [4, 5]], [
  "pages/e2e/c.spec.ts",
  [6],
]])
Deno.test("spec-only PR shards keep every changed spec and fill small shards", () => {
  for (const event of ["pull_request", "pull_request_metadata"]) {
    assertEquals(prSpecs(files, 2, event, '["pages/e2e/b.spec.ts","pages/e2e/c.spec.ts"]'), [
      4,
      5,
      6,
    ])
    assertEquals(prSpecs(files, 2, event, '["pages/e2e/c.spec.ts"]'), [6, 1])
  }
})

Deno.test("unsharded spec-only PRs keep every spec", () => {
  const paths = '["pages/e2e/b.spec.ts"]'
  assertEquals(prSpecs(files, undefined, "pull_request", paths), [1, 2, 3, 4, 5, 6])
})

Deno.test("nightly, mixed, missing, deleted and malformed inputs keep every spec", () => {
  const all = [1, 2, 3, 4, 5, 6]
  const file = "pages/e2e/b.spec.ts"
  assertEquals(prSpecs(files, 2, "cron", JSON.stringify([file])), all)
  for (
    const paths of [
      undefined,
      "[]",
      "[",
      "null",
      "[42]",
      '["pages/e2e/gone.spec.ts"]',
      JSON.stringify([file, "ui/button.tsx"]),
    ]
  ) {
    assertEquals(prSpecs(files, 2, "pull_request", paths), all)
  }
})
