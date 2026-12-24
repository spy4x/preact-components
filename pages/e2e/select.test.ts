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

/** A spec file's specs: `count` of them, all on one guide page. */
const specsOf = (name: string, count: number, pageId = "ui") =>
  Array.from({ length: count }, (_, index) => ({ name: `${name} ${index + 1}`, pageId }))

/** An invented repository: `Menu` uses `Button`, and the demo section draws both. */
const files = new Map([
  ["pages/e2e/charts.spec.ts", specsOf("charts", 2, "charts")],
  ["pages/e2e/pages.spec.ts", specsOf("pages", 2, "overview")],
  ["pages/e2e/system-push.spec.ts", specsOf("system-push", 2, "system")],
  ["pages/e2e/theme.spec.ts", specsOf("theme", 2, "theme")],
  ["pages/e2e/ui-guide.spec.ts", specsOf("ui-guide", 2, "overview")],
  ["pages/e2e/ui/button.spec.ts", specsOf("button", 2)],
  ["pages/e2e/ui/fixes.spec.ts", specsOf("fixes", 2)],
  ["pages/e2e/ui/menu.spec.ts", specsOf("menu", 2)],
  ["pages/e2e/ui/tag.spec.ts", specsOf("tag", 2)],
])
const all = [...files.values()].flat()
const smoke = ["charts 1", "pages 1", "pages 2", "system-push 1", "theme 1", "button 1"]

const sources = new Map([
  ["ui/+index.ts", `export { Button } from "./button.tsx"\nexport { Tag } from "./tag.tsx"\n`],
  ["ui/button.tsx", `export function Button() {}\n`],
  ["ui/menu.tsx", `import { Button } from "./button.tsx"\nexport function Menu() {}\n`],
  ["ui/tag.tsx", `export function Tag() {}\n`],
  ["ui/unproven.tsx", `export function Unproven() {}\n`],
  ["ui/i18n/ar.ts", `export const catalog = {}\n`],
  ["charts/bars.tsx", `export function Bars() {}\n`],
  [
    "system/shell.tsx",
    `import { Menu } from "@spy4x/preact-ui/menu"\nexport function Shell() {}\n`,
  ],
  ["theme/preset.ts", `export const preset = {}\n`],
  [
    "ui-guide/sections/tags.tsx",
    `import { Tag } from "@spy4x/preact-ui"\nexport const TAGS = []\nexport const tagDemos = {\n  Tag: {},\n}\n`,
  ],
  [
    "ui-guide/sections/lists.tsx",
    `import { Menu } from "@spy4x/preact-ui/menu"\nimport { tagDemos } from "./tags.tsx"\n`,
  ],
  [
    "ui-guide/sections/shared.tsx",
    `import { Bars } from "@spy4x/preact-charts"\nimport { TAGS } from "./tags.tsx"\n`,
  ],
  ["ui-guide/registry.ts", `import { listDemos } from "./sections/lists.tsx"\n`],
  ...[...files.keys()].map((path): [string, string] => [path, ""]),
  ["pages/e2e/ui/fixes.spec.ts", `const card = page.locator("#demo-Button")\n`],
])
const packages = new Map([
  ["@spy4x/preact-ui", "ui/+index.ts"],
  ["@spy4x/preact-ui/menu", "ui/menu.tsx"],
  ["@spy4x/preact-charts", "charts/bars.tsx"],
])

const select = (
  paths: string[] | string | undefined,
  { count = 2, event = "pull_request", text = sources }: {
    count?: number
    event?: string
    text?: Map<string, string>
  } = {},
) =>
  prSpecs(
    files,
    count,
    event,
    Array.isArray(paths) ? JSON.stringify(paths) : paths,
    () => Promise.resolve({ sources: text, packages }),
  )

/** The chosen specs the smoke set does not explain. */
const beyondSmoke = async (...paths: string[]) =>
  (await select(paths)).specs.map((spec) => spec.name).filter((name) => !smoke.includes(name))

Deno.test("a changed spec file runs only its own specs without smoke, on both pull request events", async () => {
  for (const event of ["pull_request", "pull_request_metadata"]) {
    const { specs, reason } = await select(["pages/e2e/ui/tag.spec.ts"], { event })
    assertEquals(
      specs.map((spec) => spec.name),
      ["tag 1", "tag 2"],
    )
    assertEquals(reason, "2 of 18: pages/e2e/ui/tag.spec.ts")
  }
})

Deno.test("a changed component runs the specs of every module that uses it, in any package", async () => {
  assertEquals(await beyondSmoke("ui/menu.tsx"), [
    "system-push 2",
    "ui-guide 1",
    "ui-guide 2",
    "menu 1",
    "menu 2",
  ])
})

Deno.test("a changed component runs specs of guide sections that render it", async () => {
  const text = new Map([
    ...sources,
    [
      "ui-guide/sections/display.tsx",
      `import { Button, Tag } from "@spy4x/preact-ui"\nexport const displayDemos = {\n  Tag: () => [Button, Tag],\n}\n`,
    ],
  ])
  const chosen = (await select(["ui/button.tsx"], { text })).specs.map((spec) => spec.name)
  assertEquals(chosen.includes("tag 1"), true)
  assertEquals(chosen.includes("tag 2"), true)
})

Deno.test("a changed component runs a spec that only names it", async () => {
  assertEquals((await beyondSmoke("ui/button.tsx")).filter((name) => name.startsWith("fixes")), [
    "fixes 1",
    "fixes 2",
  ])
  assertEquals((await beyondSmoke("ui/tag.tsx")).filter((name) => name.startsWith("fixes")), [])
})

Deno.test("a changed guide section runs the specs of its components and of sections that draw its parts", async () => {
  // `shared.tsx` draws `TAGS`, so its charts count. `lists.tsx` only lists the cards.
  assertEquals(await beyondSmoke("ui-guide/sections/tags.tsx"), [
    "charts 2",
    "theme 2",
    "ui-guide 1",
    "ui-guide 2",
    "tag 1",
    "tag 2",
  ])
})

Deno.test("a changed guide section runs a spec that opens one of its cards", async () => {
  const text = new Map(sources).set("ui-guide/sections/lists.tsx", `  Button: {},\n`)
  const { specs } = await select(["ui-guide/sections/lists.tsx"], { text })
  assertEquals(specs.some((spec) => spec.name === "fixes 2"), true)
})

Deno.test("documentation, server, llms and unit tests add nothing to another file's specs", async () => {
  const harmless = [
    "ui/README.md",
    "server/mod.ts",
    "llms/ui.txt",
    "ui/button.test.tsx",
    "ui/gone.test.ts",
  ]
  assertEquals(
    await beyondSmoke("ui/tag.tsx", ...harmless),
    await beyondSmoke("ui/tag.tsx"),
  )
  assertEquals((await select(harmless)).reason, "all: no changed file reaches a browser")
})

Deno.test("every spec runs for a change whose reach is not certain", async () => {
  for (
    const path of [
      "theme/preset.ts",
      "ui/i18n/ar.ts",
      "ui/+index.ts",
      "ui/deno.json",
      "ui/gone.tsx",
      "ui-guide/registry.ts",
      "ui-guide/sections/gone.tsx",
      "pages/e2e/gone.spec.ts",
      "pages/e2e/runner.ts",
      "deno.lock",
      ".woodpecker/woodpecker.yml",
      "infra/scripts/llms-join.ts",
    ]
  ) {
    assertEquals(await select(["ui/tag.tsx", path]), { specs: all, reason: `all: ${path} changed` })
  }
})

Deno.test("every spec runs when no spec covers a changed component", async () => {
  assertEquals(await select(["ui/tag.tsx", "ui/unproven.tsx"]), {
    specs: all,
    reason: "all: no spec covers ui/unproven.tsx",
  })
})

Deno.test("every spec runs when an import cannot be read", async () => {
  const text = new Map(sources).set("ui/menu.tsx", "import Button from './button.tsx'\n")
  assertEquals((await select(["ui/tag.tsx"], { text })).specs, all)
})

Deno.test("every spec runs nightly, unsharded and without a readable file list", async () => {
  const spec = ["pages/e2e/ui/tag.spec.ts"]
  assertEquals((await select(spec, { event: "cron" })).specs, all)
  assertEquals((await select(spec, { count: 0 })).specs, all)
  for (const paths of [undefined, "[]", "[", "null", "[42]"]) {
    assertEquals((await select(paths)).specs, all, paths)
  }
})

Deno.test("unchanged specs fill a selection smaller than the shard count", async () => {
  const { specs } = await select(["pages/e2e/ui/tag.spec.ts"], { count: 10 })
  assertEquals(specs.length, 10)
})
