import { check, CONTRAST_HELPERS, type Devtools, openGuidePage } from "../harness.ts"

/** One palette's contrast readings off the `ComparisonTable` card. */
interface ComparisonTableContrast {
  /** Whether every reading found its element. */
  found: boolean
  /** The lowest contrast of a value label, by value and column (`yes`, `ours yes`, …). */
  labels: Record<string, number>
  /** The lowest contrast of a value icon, by value and column. */
  icons: Record<string, number>
  /** The lowest contrast of the highlighted header's text (the name and "Ours"). */
  oursHeader: number
  /** Whether the highlighted column's ground differs from a plain column's. */
  highlightShows: boolean
}

/** Check value labels, icons and the highlighted column in both palettes. */
export async function comparisonTableChecks(devtools: Devtools): Promise<void> {
  await openGuidePage(devtools, "ui")

  const reading = await devtools.evaluate<
    { light: ComparisonTableContrast; dark: ComparisonTableContrast }
  >(`(async () => {
    ${CONTRAST_HELPERS}
    const root = document.documentElement
    const wasDark = root.classList.contains("dark")
    const frame = () => new Promise((done) => requestAnimationFrame(() => done()))
    const measure = () => {
      const table = document.querySelector("#demo-ComparisonTable table")
      const empty = { found: false, labels: {}, icons: {}, oursHeader: 0, highlightShows: false }
      if (!table) return empty
      const labels = {}
      const icons = {}
      const lowest = (record, key, value) => {
        record[key] = Math.min(record[key] ?? Infinity, value)
      }
      for (const mark of table.querySelectorAll("tbody td [data-value]")) {
        const cell = mark.closest("td")
        const key = (cell.previousElementSibling?.tagName === "TH" ? "ours " : "") + mark.dataset.value
        lowest(labels, key, seenRatio(mark.querySelector("span")))
        lowest(icons, key, seenRatio(mark.querySelector("svg")))
      }
      const header = table.querySelector("thead [data-ours]")
      const plain = table.querySelector("tbody tr > td:nth-child(3)")
      const ours = table.querySelector("tbody tr > td:nth-child(2)")
      if (!header || !plain || !ours) return empty
      const same = (a, b) => a.every((channel, index) => channel === b[index])
      return {
        found: Object.keys(labels).length === 6,
        labels,
        icons,
        oursHeader: Math.min(...textHolders(header).map((holder) => seenRatio(holder))),
        highlightShows: !same(seen(plain).ground, seen(ours).ground),
      }
    }
    try {
      root.classList.remove("dark")
      await frame()
      await frame()
      const light = measure()
      root.classList.add("dark")
      await frame()
      await frame()
      const dark = measure()
      return { light, dark }
    } finally {
      root.classList.toggle("dark", wasDark)
    }
  })()`)

  for (const palette of ["light", "dark"] as const) {
    const contrast = reading[palette]
    const lowest = (record: Record<string, number>) => Math.min(...Object.values(record))
    const list = (record: Record<string, number>) =>
      Object.entries(record).map(([key, value]) => `${key} ${value.toFixed(2)}:1`).join(", ")
    check(
      `in the ${palette} palette every ComparisonTable value label reads 4.5:1 and its icon 3:1, ` +
        "in a plain column and in the highlighted one",
      contrast.found && lowest(contrast.labels) >= 4.5 && lowest(contrast.icons) >= 3,
      contrast.found
        ? `labels: ${list(contrast.labels)}; icons: ${list(contrast.icons)}`
        : "the ComparisonTable card is missing a value in a plain or the highlighted column",
    )
    check(
      `in the ${palette} palette the ComparisonTable's highlighted column shows, and its header ` +
        "reads 4.5:1",
      contrast.found && contrast.highlightShows && contrast.oursHeader >= 4.5,
      `header ${contrast.oursHeader.toFixed(2)}:1, highlight differs from a plain column ` +
        `${contrast.highlightShows}`,
    )
  }
}
