import { assertEquals } from "@std/assert"

Deno.test("pages/checks/pages.ts reads aria-current only inside the guide nav", async () => {
  const source = await Deno.readTextFile(new URL("./pages.ts", import.meta.url))
  const lines = source.split("\n")
  const unscoped: string[] = []
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim()
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue
    const code = line.split("//")[0]
    if (!code.includes("aria-current")) continue
    if (!/nav\[aria-label=\\?"Guide\\?"\][^'"`]*aria-current/.test(code)) {
      unscoped.push(`pages/checks/pages.ts:${index + 1}: ${trimmed}`)
    }
  }
  assertEquals(
    unscoped,
    [],
    'pages/checks/pages.ts must scope every aria-current query inside nav[aria-label="Guide"] ' +
      "so a demo link with aria-current cannot shadow the guide nav",
  )
})
