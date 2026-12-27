import type { Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { contrast, paintedRgb, RING_PALETTES } from "./shared.ts"

/** How the long label of the guide's `UsageMeter` card lays out. */
interface LabelBox {
  lines: number
  /** The label's text runs wider than its box, as a one-line cut does. */
  cutSideways: boolean
  width: number
}

/** Where a `UsageMeter`'s figure sits against its label and the meter's own box. */
interface FigureBox {
  figure: { left: number; right: number; top: number; bottom: number; lines: number }
  /**
   * Where the figure's last line of text starts and ends. The figure's own box spans the row once
   * it wraps, so only the text shows which edge a wrapped line is aligned to.
   */
  lastLine: { left: number; right: number }
  label: { top: number; bottom: number }
  meter: { left: number; right: number }
  /** The figure's text runs wider than its box. */
  cutSideways: boolean
}

/**
 * Measures the figure of the guide card's meter named `label`, at `width` px and in `dir`.
 *
 * @returns The boxes, rounded to a tenth of a pixel, and a line of evidence.
 */
async function measureFigure(
  page: Page,
  width: number,
  dir: "ltr" | "rtl",
  label: string,
): Promise<{ box: FigureBox; evidence: string }> {
  await page.setViewportSize({ width, height: 900 })
  const card = page.locator(`[data-e2e="guide-usage-meter"]`)
  if (dir === "rtl") await card.evaluate((element) => element.setAttribute("dir", "rtl"))
  const meter = card.locator(`[role="meter"]`).filter({
    has: page.locator("span[id]", { hasText: new RegExp(`^${label}$`) }),
  })
  await meter.scrollIntoViewIfNeeded()
  const box = await meter.evaluate((element): FigureBox => {
    const name = element.querySelector("span[id]")
    const figure = name?.nextElementSibling
    if (!name || !(figure instanceof HTMLElement)) throw new Error("the meter has no figure")
    const round = (n: number) => Math.round(n * 10) / 10
    const f = figure.getBoundingClientRect()
    const n = name.getBoundingClientRect()
    const m = element.getBoundingClientRect()
    const text = document.createRange()
    text.selectNodeContents(figure)
    const rects = [...text.getClientRects()].filter((rect) => rect.width > 0)
    if (rects.length === 0) throw new Error("the figure has no text")
    const lastBottom = Math.max(...rects.map((rect) => rect.bottom))
    const last = rects.filter((rect) => rect.bottom > lastBottom - 1)
    return {
      figure: {
        left: round(f.left),
        right: round(f.right),
        top: round(f.top),
        bottom: round(f.bottom),
        lines: Math.round(f.height / parseFloat(getComputedStyle(figure).lineHeight)),
      },
      lastLine: {
        left: round(Math.min(...last.map((rect) => rect.left))),
        right: round(Math.max(...last.map((rect) => rect.right))),
      },
      label: { top: round(n.top), bottom: round(n.bottom) },
      meter: { left: round(m.left), right: round(m.right) },
      cutSideways: figure.scrollWidth > figure.clientWidth,
    }
  })
  const evidence = `figure ${box.figure.left}..${box.figure.right} on ${box.figure.lines} ` +
    `line(s), its last line ${box.lastLine.left}..${box.lastLine.right}, ` +
    `meter ${box.meter.left}..${box.meter.right}`
  return { box, evidence }
}

/** Where the marker tick of a guide meter sits against its bar, all measured from the bar's start. */
interface TickBox {
  bar: { width: number; height: number }
  fill: number
  tick: { start: number; end: number; above: number; below: number }
  /** The point just above the bar, over the tick, hits the tick: nothing clips it. */
  standsOut: boolean
}

/** Measures the marker tick of the guide card's meter named `label`, in `dir`. */
async function measureTick(page: Page, dir: "ltr" | "rtl", label: string): Promise<TickBox> {
  const card = page.locator(`[data-e2e="guide-usage-meter"]`)
  await card.evaluate((element, dir) => element.setAttribute("dir", dir), dir)
  const meter = card.locator(`[role="meter"]`).filter({
    has: page.locator("span[id]", { hasText: new RegExp(`^${label}$`) }),
  })
  await meter.scrollIntoViewIfNeeded()
  return await meter.evaluate((element, rtl): TickBox => {
    const tick = element.querySelector("[data-marker-tick]")
    const track = tick?.previousElementSibling
    if (!tick || !track) throw new Error("the meter has no marker tick beside its track")
    const t = tick.getBoundingClientRect()
    const b = track.getBoundingClientRect()
    const fill = track.firstElementChild?.getBoundingClientRect().width ?? 0
    const round = (n: number) => Math.round(n * 10) / 10
    const start = rtl ? b.right - t.right : t.left - b.left
    return {
      bar: { width: round(b.width), height: round(b.height) },
      fill: round(fill),
      tick: {
        start: round(start),
        end: round(start + t.width),
        above: round(b.top - t.top),
        below: round(t.bottom - b.bottom),
      },
      standsOut: document.elementFromPoint(t.left + t.width / 2, t.top + 0.5) === tick,
    }
  }, dir === "rtl")
}

/** The marker tick's specs: where it sits, that it is whole and clear, and what it stands on. */
const markerSpecs: readonly Spec[] = [
  ...(["ltr", "rtl"] as const).map((dir): Spec => ({
    name:
      `UsageMeter marker: ${dir}, the tick sits on the empty part or on the fill, from the start`,
    pageId: "ui",
    run: async (page) => {
      const said: string[] = []
      for (
        const [label, share, onFill] of [
          ["Requests this week", 0.57, false],
          ["Builds this week", 0.4, true],
        ] as const
      ) {
        const box = await measureTick(page, dir, label)
        const centre = (box.tick.start + box.tick.end) / 2
        const evidence = `${label}: ${JSON.stringify(box)}`
        if (Math.abs(centre - box.bar.width * share) > 1) {
          throw new Error(`the tick is not at ${share * 100}% from the start: ${evidence}`)
        }
        if (onFill ? box.tick.end >= box.fill : box.tick.start <= box.fill) {
          throw new Error(`the tick is not on the ${onFill ? "fill" : "empty part"}: ${evidence}`)
        }
        if (box.tick.above !== 2 || box.tick.below !== 2 || box.bar.height !== 8) {
          throw new Error(`the tick does not stand 2 px above and below an 8 px bar: ${evidence}`)
        }
        if (!box.standsOut) throw new Error(`the tick is clipped above the bar: ${evidence}`)
        said.push(evidence)
      }
      return said.join("; ")
    },
  })),
  ...(["ltr", "rtl"] as const).map((dir): Spec => ({
    name:
      `UsageMeter marker: ${dir}, the tick is whole inside the bar's ends at 0 and at the limit`,
    pageId: "ui",
    run: async (page) => {
      const first = await measureTick(page, dir, "Week just started")
      const last = await measureTick(page, dir, "Week ending")
      const evidence = `at 0 ${first.tick.start}..${first.tick.end}, at the limit ` +
        `${last.tick.start}..${last.tick.end} of ${last.bar.width}`
      if (Math.abs(first.tick.start) > 0.5 || Math.abs(last.tick.end - last.bar.width) > 0.5) {
        throw new Error(`a tick does not sit flush inside the bar's end: ${evidence}`)
      }
      if (first.tick.end - first.tick.start !== 6 || last.tick.end - last.tick.start !== 6) {
        throw new Error(`a tick is not 6 px wide with its gaps: ${evidence}`)
      }
      return evidence
    },
  })),
  ...RING_PALETTES.map((palette): Spec => ({
    name: `UsageMeter marker: in ${palette} the tick and its gap stand 3:1 off the track and fill`,
    pageId: "ui",
    colorScheme: palette === "light" ? "light" : "dark",
    run: async (page) => {
      if (palette === "ink") {
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
        await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      }
      const meter = page.locator(`#demo-UsageMeter [role="meter"]`).filter({
        has: page.locator("span[id]", { hasText: /^Builds this week$/ }),
      })
      await meter.scrollIntoViewIfNeeded()
      const drawn = await meter.evaluate((element) => {
        const tick = element.querySelector("[data-marker-tick]")
        const track = tick?.previousElementSibling
        const card = element.closest(".pc-card")
        if (!tick || !track?.firstElementChild || !card) throw new Error("the demo meter is gone")
        const background = (node: Element) => getComputedStyle(node).backgroundColor
        return {
          card: background(card),
          track: background(track),
          fill: background(track.firstElementChild),
          tick: background(tick),
          gap: getComputedStyle(tick).borderInlineStartColor,
          gapEnd: getComputedStyle(tick).borderInlineEndColor,
          gapWidths: getComputedStyle(tick).borderInlineStartWidth + " " +
            getComputedStyle(tick).borderInlineEndWidth,
        }
      })
      const [card, track, fill, tick, gap, gapEnd] = await paintedRgb(page, [
        [drawn.card],
        [drawn.card, drawn.track],
        [drawn.card, drawn.track, drawn.fill],
        [drawn.tick],
        // The gap over the fill, so a see-through gap shows the fill it fails to separate from.
        [drawn.card, drawn.track, drawn.fill, drawn.gap],
        [drawn.card, drawn.track, drawn.fill, drawn.gapEnd],
      ])
      const ratios = {
        "tick on its gap": contrast(tick, gap),
        "tick on its end gap": contrast(tick, gapEnd),
        "tick on the track": contrast(tick, track),
        "gap on the fill": contrast(gap, fill),
        "end gap on the fill": contrast(gapEnd, fill),
      }
      const evidence = Object.entries(ratios).map(([k, v]) => `${k} ${v.toFixed(2)}:1`).join(", ") +
        `, tick on fill without the gap ${contrast(tick, fill).toFixed(2)}:1`
      if (Object.values(ratios).some((ratio) => ratio < 3)) {
        throw new Error(`${evidence}; wanted >= 3:1`)
      }
      if (drawn.gapWidths !== "2px 2px") {
        throw new Error(`the gap is not 2 px on each side: ${drawn.gapWidths}`)
      }
      if (gap.join() !== card.join()) {
        throw new Error(`the gap is not the card's colour: ${evidence}`)
      }
      return `${evidence}; axe ${await axeCleanIn(page, "#demo-UsageMeter")}`
    },
  })),
  {
    name: "UsageMeter: a neutral meter near its limit keeps the under-limit colours",
    pageId: "ui",
    run: async (page) => {
      const colours = async (label: string) => {
        const meter = page.locator(`#demo-UsageMeter [role="meter"]`).filter({
          has: page.locator("span[id]", { hasText: new RegExp(`^${label}$`) }),
        })
        await meter.scrollIntoViewIfNeeded()
        return await meter.evaluate((element) => {
          const track = element.querySelector("[data-marker-tick]")?.previousElementSibling ??
            element.children[1]
          const fill = track?.firstElementChild
          const line = element.querySelector(":scope > p")
          if (!fill || !line) throw new Error("the meter has no fill or state line")
          return {
            fill: getComputedStyle(fill).backgroundColor,
            line: getComputedStyle(line).color,
          }
        })
      }
      const near = await colours("Builds this week")
      const under = await colours("Requests this week")
      const warning = await colours("Restaurants")
      const evidence = `neutral near ${near.fill} / ${near.line}, neutral under ` +
        `${under.fill} / ${under.line}, status near ${warning.fill} / ${warning.line}`
      if (near.fill !== under.fill || near.line !== under.line) {
        throw new Error(`a neutral meter near its limit changed colour: ${evidence}`)
      }
      if (
        [near, under].some((meter) => meter.fill === warning.fill || meter.line === warning.line)
      ) {
        throw new Error(`a neutral meter has the warning colour: ${evidence}`)
      }
      return evidence
    },
  },
  {
    name: "UsageMeter marker: at 390 px the card does not scroll sideways",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 900 })
      const card = page.locator("#demo-UsageMeter")
      await card.scrollIntoViewIfNeeded()
      const sizes = await card.evaluate((element) => ({
        card: element.scrollWidth - element.clientWidth,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }))
      const evidence = `card overflows by ${sizes.card} px, the page by ${sizes.page} px`
      if (sizes.card > 0 || sizes.page > 0) throw new Error(evidence)
      return evidence
    },
  },
]

/**
 * Specs proving a long `UsageMeter` label wraps to two lines on a phone instead of being cut to
 * one, as the house list rule asks of titles, and that the figure stays inside the meter's box: a
 * long one wraps on a phone in either direction with its last line at the meter's end edge, a short
 * one keeps the label's line.
 */
export const specs: readonly Spec[] = [
  ...markerSpecs,
  ...(["ltr", "rtl"] as const).map((dir): Spec => ({
    name: `UsageMeter: at 360 px, ${dir === "rtl" ? "right-to-left" : "left-to-right"}, a ` +
      `figure wider than the row wraps, ends inside the meter, and its last line ends at the ` +
      `meter's end edge`,
    pageId: "ui",
    run: async (page) => {
      const { box, evidence } = await measureFigure(page, 360, dir, "New car")
      const outside = dir === "rtl"
        ? box.figure.left < box.meter.left - 0.5
        : box.figure.right > box.meter.right + 0.5
      if (outside) throw new Error(`the figure runs past the meter: ${evidence}`)
      if (box.figure.lines < 2) throw new Error(`the figure did not wrap: ${evidence}`)
      if (box.cutSideways) throw new Error(`the figure scrolls sideways: ${evidence}`)
      // A wrapped figure stays aligned to the meter's end edge, the side a short one sits on.
      const gap = dir === "rtl"
        ? box.lastLine.left - box.meter.left
        : box.meter.right - box.lastLine.right
      if (Math.abs(gap) > 1) {
        throw new Error(`the figure's last line does not end at the meter's end: ${evidence}`)
      }
      return evidence
    },
  })),
  ...([360, 390] as const).map((width): Spec => ({
    name: `UsageMeter: at ${width} px, a wrapped figure's last line is no lone word`,
    pageId: "ui",
    run: async (page) => {
      await measureFigure(page, width, "ltr", "New car")
      const meter = page.locator(`[data-e2e="guide-usage-meter"] [role="meter"]`).filter({
        has: page.locator("span[id]", { hasText: /^New car$/ }),
      })
      const widths = await meter.evaluate((element) => {
        const figure = element.querySelector("span[id]")?.nextElementSibling
        if (!figure) throw new Error("the meter has no figure")
        const range = document.createRange()
        range.selectNodeContents(figure)
        const lines = new Map<number, number>()
        for (const rect of range.getClientRects()) {
          const top = Math.round(rect.top)
          lines.set(top, (lines.get(top) ?? 0) + rect.width)
        }
        return [...lines.entries()].sort(([a], [b]) => a - b).map(([, w]) => Math.round(w))
      })
      const evidence = `line widths ${widths.join(", ")} px`
      if (widths.length < 2) throw new Error(`the figure did not wrap: ${evidence}`)
      const last = widths[widths.length - 1]
      if (last < Math.max(...widths) * 0.4) {
        throw new Error(`the last line is far shorter than the others: ${evidence}`)
      }
      return evidence
    },
  })),
  {
    name: "UsageMeter: at 360 px, a short figure sits on the label's line at the meter's end",
    pageId: "ui",
    run: async (page) => {
      const { box, evidence } = await measureFigure(page, 360, "ltr", "Groceries")
      const said = `${evidence}, figure ${box.figure.top}..${box.figure.bottom}, ` +
        `label ${box.label.top}..${box.label.bottom}`
      if (box.figure.top < box.label.top - 0.5 || box.figure.bottom > box.label.bottom + 0.5) {
        throw new Error(`the figure left the label's line: ${said}`)
      }
      if (Math.abs(box.figure.right - box.meter.right) > 0.5) {
        throw new Error(`the figure does not end at the meter's end: ${said}`)
      }
      return said
    },
  },
  {
    name: "UsageMeter: a long label wraps to two lines at 390 px, not cut to one",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 900 })
      const card = page.locator(`[data-e2e="guide-usage-meter"]`)
      await card.scrollIntoViewIfNeeded()
      const label = card.locator(`[role="meter"] span[id]`).filter({
        hasText: "Home improvement, garden supplies and workshop tools",
      })
      const box = await label.evaluate((element): LabelBox => {
        const lineHeight = parseFloat(getComputedStyle(element).lineHeight)
        return {
          lines: Math.round(element.getBoundingClientRect().height / lineHeight),
          cutSideways: element.scrollWidth > element.clientWidth,
          width: Math.round(element.getBoundingClientRect().width),
        }
      })
      const evidence = `${box.lines} lines in ${box.width} px`
      if (box.lines !== 2 || box.cutSideways) {
        throw new Error(`${evidence}${box.cutSideways ? ", cut sideways" : ""}; wanted 2 lines`)
      }
      return evidence
    },
  },
  {
    name: "UsageMeter: under ink the track stands at least 1.5:1 off its card",
    pageId: "ui",
    colorScheme: "dark",
    run: async (page) => {
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "ink"))
      await page.locator(`html.dark[data-theme="ink"]`).waitFor({ state: "attached" })
      const drawn = await page.locator(`#demo-UsageMeter [role="meter"] > div[aria-hidden]`).first()
        .evaluate((track) => {
          const card = track.closest("article")
          if (!card) throw new Error("the UsageMeter demo card is missing")
          return {
            card: getComputedStyle(card).backgroundColor,
            track: getComputedStyle(track).backgroundColor,
          }
        })
      const [cardRgb, trackRgb] = await paintedRgb(page, [[drawn.card], [drawn.track]])
      const ratio = contrast(trackRgb, cardRgb)
      const evidence = `track ${drawn.track} on card ${drawn.card} ${ratio.toFixed(2)}:1`
      if (ratio < 1.5) throw new Error(`${evidence}; wanted >= 1.5:1`)
      return evidence
    },
  },
]
