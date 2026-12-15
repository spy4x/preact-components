/**
 * Holds published source free of issue references such as `(#861)`. JSDoc and package READMEs ship
 * to JSR, `deno doc` and `llms.txt`, where an issue number is history no consumer can use.
 *
 * It reads every file of every published package, test files excepted.
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { guardFiles } from "../../theme/spacing-runner.ts"
import { PUBLISHED_PACKAGES } from "./private-names.ts"
import { ROOT } from "./workspace.ts"

/** Packages not cleaned yet. Later steps of the clean-up remove each entry; never add one. */
const PENDING: readonly string[] = [
  "cn",
  "icons",
  "signals",
  "theme",
  "charts",
  "system",
  "crud",
  "map",
  "ui-guide",
]

/** One issue reference: a `#` and digits in parentheses. */
const ISSUE_REF = /\(#[0-9]+\)/

/** The 1-based numbers of the lines in `text` that carry an issue reference, each once. */
export function issueRefLines(text: string): number[] {
  return text.split("\n").flatMap((line, index) => ISSUE_REF.test(line) ? [index + 1] : [])
}

/** Every `path:line` with an issue reference in `pkg`, paths relative to the repository root. */
async function issueRefsIn(pkg: string): Promise<string[]> {
  // An empty suffix matches every file name, so the walk reads every file but tests.
  const files = await guardFiles({ root: ROOT, directories: [pkg], extensions: [""] })
  const found: string[] = []
  for (const file of files) {
    const text = await Deno.readTextFile(new URL(file, ROOT))
    for (const line of issueRefLines(text)) found.push(`${file}:${line}`)
  }
  return found
}

describe("issueRefLines", () => {
  it("matches a number in parentheses", () => {
    expect(issueRefLines("Fixed (#861).")).toEqual([1])
  })

  it("ignores a number without parentheses", () => {
    expect(issueRefLines("See #861.")).toEqual([])
  })

  it("ignores letters or nothing after the hash", () => {
    expect(issueRefLines("(#abc) and (#)")).toEqual([])
  })

  it("ignores a hex colour", () => {
    expect(issueRefLines("color: var(--x, (#fff))")).toEqual([])
  })

  it("counts two references on one line once", () => {
    expect(issueRefLines("first\n(#1) and (#2)\nlast")).toEqual([2])
  })

  it("returns no line for text without a reference", () => {
    expect(issueRefLines("plain\ntext")).toEqual([])
  })
})

describe("published source", () => {
  it("holds no issue reference in a package not pending", async () => {
    const found: string[] = []
    for (const pkg of PUBLISHED_PACKAGES.filter((name) => !PENDING.includes(name))) {
      found.push(...await issueRefsIn(pkg))
    }
    expect(found, `Issue references in published source:\n${found.join("\n")}`).toEqual([])
  })

  it("lists only pending packages that still hold an issue reference", async () => {
    const clean: string[] = []
    for (const pkg of PENDING) {
      if ((await issueRefsIn(pkg)).length === 0) clean.push(pkg)
    }
    expect(clean, `Clean packages still in PENDING; remove them: ${clean.join(", ")}`).toEqual([])
  })
})
