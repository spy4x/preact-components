/**
 * Keeps every published package from importing a constant through the whole `@spy4x/preact-ui`
 * barrel: a constant has its own subpath, so the app that uses it does not pull the `ui` entry
 * module into its graph (#1930).
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { fromFileUrl, relative } from "@std/path"
import { packageDirectories } from "./workspace.ts"

const ROOT = new URL(`../../`, import.meta.url)

/** A named import, `{ ... } from "<bare ui barrel>"`, with or without `jsr:` and a version. */
const BARREL_IMPORT =
  /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["'](?:jsr:)?@spy4x\/preact-ui(?:@[^"'/]*)?["']/g

/** The `SCREAMING_CASE` names `source` imports from the bare `@spy4x/preact-ui` barrel. */
export function barrelConstants(source: string): string[] {
  const names: string[] = []
  for (const [, list] of source.matchAll(BARREL_IMPORT)) {
    for (const item of list.split(`,`)) {
      const name = item.trim().replace(/^type\s+/, ``).split(/\s+as\s+/)[0]
      if (/^[A-Z][A-Z0-9_]+$/.test(name)) names.push(name)
    }
  }
  return names
}

/** Every non-test `.ts` and `.tsx` file under `dir`, `node_modules` left out. */
async function sources(dir: string): Promise<string[]> {
  const files: string[] = []
  for await (const entry of Deno.readDir(dir)) {
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory && entry.name !== `node_modules`) files.push(...await sources(path))
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) files.push(path)
  }
  return files
}

describe(`barrelConstants`, () => {
  it(`finds a constant among components, aliased or not, with a scheme and a version`, () => {
    const source = `
      import { Button, TOUCH_TARGET } from "@spy4x/preact-ui"
      import {
        PAGE_HERO_LABELS as HERO,
      } from "jsr:@spy4x/preact-ui@18.0.0"
    `
    expect(barrelConstants(source)).toEqual([`TOUCH_TARGET`, `PAGE_HERO_LABELS`])
  })

  it(`leaves components, types and subpath imports alone`, () => {
    const source = `
      import { Button, type ButtonProps } from "@spy4x/preact-ui"
      import { TOUCH_TARGET } from "@spy4x/preact-ui/touch-target"
      import { HELLO } from "@spy4x/preact-ui-guide"
    `
    expect(barrelConstants(source)).toEqual([])
  })
})

describe(`published packages`, () => {
  it(`import no constant from the bare @spy4x/preact-ui barrel`, async () => {
    // `ui` owns the barrel and imports its own files; `pages` is the demo site, not published.
    const packages = (await packageDirectories()).filter((name) => ![`ui`, `pages`].includes(name))
    expect(packages).toContain(`system`)
    expect(packages).toContain(`ui-guide`)
    const root = fromFileUrl(ROOT)
    const found: string[] = []
    for (const name of packages) {
      for (const path of await sources(`${root}${name}`)) {
        const file = relative(root, path)
        for (const constant of barrelConstants(await Deno.readTextFile(path))) {
          found.push(`${file}: ${constant}`)
        }
      }
    }
    expect(found).toEqual([])
  })
})
