/**
 * Holds this repository's own packages to the spacing scale and to logical sides.
 *
 * Spacing: every padding, margin, gap, `space-x/y` and scroll margin/padding class in them uses a
 * step from `SPACING_STEPS`, never an arbitrary value. It has no allow-list: a component that needs
 * an off-scale value takes the nearest step. `docs/spacing.md` has the rule.
 *
 * Logical sides: no class names a physical side, except in the files {@link PHYSICAL_SIDES_LEFT}
 * lists and the classes {@link PHYSICAL_SIDE_EXCEPTIONS} lists. `theme/README.md`, "Logical sides",
 * has the rule. `@spy4x/preact-theme/spacing` has both checkers.
 *
 * It reads every `.ts`, `.tsx` and `.css` file of every workspace member, test files excepted: a
 * test asserts on classes, and the checker's own test has to spell out the classes it must
 * report. What a test asserts still has to match the component, so a test file cannot keep an
 * off-scale class the component no longer renders.
 */

import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { findOffScaleSpacing, findPhysicalDirection } from "../../theme/spacing.ts"
import { guardFiles } from "../../theme/spacing-runner.ts"
import { ROOT, workspaceMembers } from "./workspace.ts"

/**
 * Files `deno task --cwd theme generate` writes from other files: the CSS mirrors carry the text of
 * the `.css` files this test reads anyway, and `component-classes.ts` with the lists under
 * `theme/classes/` holds the classes of every published package, which this test reads in their own
 * sources.
 */
const GENERATED = [
  "theme/tokens-css.ts",
  "theme/preset-css.ts",
  "theme/ink-css.ts",
  "theme/component-classes.ts",
]

/** The directory of generated per-package class lists, skipped like {@link GENERATED}. */
const GENERATED_DIRECTORY = "theme/classes/"

/** Whether `path` is a file `deno task --cwd theme generate` writes. */
function isGenerated(path: string): boolean {
  return GENERATED.includes(path) || path.startsWith(GENERATED_DIRECTORY)
}

/**
 * Every checked file of every workspace member, `pages/` included, as a path relative to the
 * repository root, sorted. The package list is the workspace itself, so a new package is walked
 * from the change that adds it, and `workspaceMembers` throws for a package directory the
 * workspace does not list. `guardFiles` skips test files and build output (`pages/dist`), and
 * throws for a member that holds no file to check.
 */
async function sourceFiles(): Promise<string[]> {
  const files = await guardFiles({
    root: ROOT,
    directories: await workspaceMembers(),
    extensions: [".ts", ".tsx", ".css"],
  })
  return files.filter((path) => !isGenerated(path))
}

/** Reads a file by its path relative to the repository root. */
function readSource(path: string): Promise<string> {
  return Deno.readTextFile(new URL(path, ROOT))
}

/** One line per off-scale class in `files`: `path:line:column class — reason`. */
async function offScale(
  files: string[],
  read: (path: string) => Promise<string> = readSource,
): Promise<string[]> {
  const found: string[] = []
  for (const path of files) {
    const text = await read(path)
    for (const { line, column, className, reason } of findOffScaleSpacing(text)) {
      found.push(`${path}:${line}:${column} ${className} — ${reason}`)
    }
  }
  return found
}

describe("spacing scale", () => {
  it("finds no spacing class off the scale in any workspace member", async () => {
    expect(await offScale(await sourceFiles())).toEqual([])
  })

  it("reads every package, the preset and the demo, but no test or generated file", async () => {
    const files = await sourceFiles()
    for (
      const path of [
        "theme/preset.css",
        "theme/spacing.ts",
        "ui/button.tsx",
        "system/rail-shell.tsx",
        "crud/crud-list.tsx",
        "charts/line-chart.tsx",
        "map/map.tsx",
        "ui-guide/shell.tsx",
        "ui-guide/card.tsx",
        "pages/src/app.tsx",
        "cn/cn.ts",
        "icons/+index.tsx",
        "signals/+index.ts",
      ]
    ) {
      expect(files).toContain(path)
    }
    expect(files.filter((path) => path.includes(".test."))).toEqual([])
    expect(files.filter(isGenerated)).toEqual([])
    expect(files.filter((path) => path.startsWith("pages/dist/"))).toEqual([])
  })

  it("names the file, line, column, class and reason of each off-scale value", async () => {
    const sources: Record<string, string> = {
      "ui/a.tsx": `export const A = <div class="p-4" />`,
      "ui/b.tsx": `export const B = <div class="gap-2" />\nexport const C = <p class="sm:mt-5" />`,
    }
    expect(await offScale(Object.keys(sources), (path) => Promise.resolve(sources[path])))
      .toEqual([
        "ui/b.tsx:2:28 sm:mt-5 — step 5 is not on the scale (0 px 1 2 3 4 6 8 12 16)",
      ])
  })
})

/**
 * Files that still name a physical side (`ml-`, `left-`, `text-right`, `border-l` and the rest),
 * which do not flip on a right-to-left page. #2294 converts them to logical classes and deletes
 * them from this list, which only shrinks. Every other file is held to logical sides now.
 */
const PHYSICAL_SIDES_LEFT = [
  "ui-guide/instructions.tsx",
  "ui-guide/mini-app.tsx",
  "ui-guide/overview.tsx",
  "ui-guide/shell.tsx",
]

/**
 * Files whose remaining physical-side classes are intentional and must not flip in RTL. Each entry
 * lists the exact classes allowed and why; any other physical class in the file still fails.
 */
const PHYSICAL_SIDE_EXCEPTIONS: Readonly<
  Record<string, { classes: readonly string[]; reason: string }>
> = {
  "charts/line-chart.tsx": {
    classes: ["left-[attr(data-left_type(<percentage>))]"],
    reason:
      "aligns HTML dots, crosshair and X-axis labels with the left-to-right SVG plot coordinates",
  },
}

/**
 * One line per unexcepted class in `files` that names a physical side:
 * `path:line:column class → logical`.
 */
async function physicalSides(
  files: string[],
  read: (path: string) => Promise<string> = readSource,
  exceptions: Readonly<Record<string, { classes: readonly string[] }>> = PHYSICAL_SIDE_EXCEPTIONS,
): Promise<string[]> {
  const found: string[] = []
  for (const path of files) {
    const allowed = new Set(exceptions[path]?.classes ?? [])
    for (
      const { line, column, className, logical } of findPhysicalDirection(await read(path))
    ) {
      if (allowed.has(className)) continue
      found.push(`${path}:${line}:${column} ${className} → ${logical}`)
    }
  }
  return found
}

describe("logical sides", () => {
  it("finds no class naming a physical side outside the listed files", async () => {
    const files = await sourceFiles()
    expect(await physicalSides(files.filter((path) => !PHYSICAL_SIDES_LEFT.includes(path))))
      .toEqual([])
    const left = await physicalSides(PHYSICAL_SIDES_LEFT)
    console.log(
      `${left.length} physical side(s) left in ${PHYSICAL_SIDES_LEFT.length} file(s), #2294`,
    )
  })

  it("still reports unexcepted physical classes in an excepted file", async () => {
    const sources: Record<string, string> = {
      "charts/line-chart.tsx":
        `const OK = "left-[attr(data-left_type(<percentage>))]"\nconst BAD = "right-1"`,
    }
    expect(
      await physicalSides(Object.keys(sources), (path) => Promise.resolve(sources[path])),
    ).toEqual(["charts/line-chart.tsx:2:14 right-1 → end-1"])
  })

  it("lists only files and exceptions that exist and still name a physical side", async () => {
    const files = await sourceFiles()
    const stale: string[] = []
    for (const path of PHYSICAL_SIDES_LEFT) {
      if (!files.includes(path) || (await physicalSides([path])).length === 0) stale.push(path)
    }
    for (const [path, { classes }] of Object.entries(PHYSICAL_SIDE_EXCEPTIONS)) {
      if (!files.includes(path)) {
        stale.push(path)
        continue
      }
      const present = new Set(
        findPhysicalDirection(await readSource(path)).map((hit) => hit.className),
      )
      for (const className of classes) {
        if (!present.has(className)) stale.push(`${path} ${className}`)
      }
    }
    expect(stale).toEqual([])
  })
})
