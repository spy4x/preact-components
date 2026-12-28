import { h } from "preact"
import { render } from "preact-render-to-string"
import { expectFitsInLanguages, expectNotCovered } from "@spy4x/preact-playwright"
import { OnThisPage } from "@spy4x/preact-ui/on-this-page"
import { settledScroll } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

export const specs: Spec[] = []

function fillsRow(anchor: Element, minimum: number) {
  const row = anchor.getBoundingClientRect()
  return row.height >= minimum && row.width >= anchor.parentElement!.getBoundingClientRect().width
}

for (const openFrom of ["lg", "xl"] as const) {
  const threshold = openFrom === "lg" ? 1024 : 1280
  specs.push({
    name: `OnThisPage from ${openFrom}: Tab keeps every section in view after a resize`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: threshold, height: 800 })
      const links = Array.from({ length: 25 }, (_, i) => ({
        label: `Section ${i + 1}`,
        href: `#section-${i + 1}`,
      }))
      const nav = render(h(OnThisPage, { openFrom, links }))
      await page.evaluate(({ nav, links }) => {
        const headings = links.map(({ label, href }) =>
          `<h2 id="${href.slice(1)}" style="height:160px">${label}</h2>`
        ).join("")
        document.body.innerHTML = `<main style="display:grid;grid-template-columns:1fr 300px">
          <article>${headings}</article><aside>${nav}</aside></main>`
        scrollTo({ top: 1600, behavior: "instant" })
      }, { nav, links })
      if (!await settledScroll(page, { target: 1600 })) throw new Error("Article did not scroll")
      await page.setViewportSize({ width: threshold, height: 400 })
      for (const { href } of links) {
        await page.keyboard.press("Tab")
        const link = page.locator("a:focus-visible")
        const error = await link.evaluate((anchor, href) => {
          const title = document.querySelector("nav p")!.getBoundingClientRect()
          const list = anchor.closest("ul")!.getBoundingClientRect()
          const row = anchor.getBoundingClientRect()
          if (anchor.getAttribute("href") !== href) return "Tab skipped a section"
          if (scrollY !== 1600 || title.top !== 96) return "The article or heading moved"
          if (list.bottom > innerHeight || list.top < title.bottom) {
            return "List exceeds the viewport"
          }
          if (
            row.top - 2 < list.top || row.bottom + 2 > list.bottom ||
            row.left - 2 < list.left || row.right + 2 > list.right
          ) return "Focus ring clipped"
        }, href)
        if (error) throw new Error(`${href}: ${error}`)
      }
      // This check scrolls the link into view, so run it only after testing native Tab scrolling.
      await expectNotCovered(page.locator("a:focus-visible"))
      await axeCleanIn(page, "nav")
    },
  })
  for (const wrapped of [false, true]) {
    specs.push({
      name: `OnThisPage from ${openFrom}: stays in view ${
        wrapped ? "in a sticky wrapper" : "beside a long article"
      }`,
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: threshold, height: 800 })
        const nav = render(h(OnThisPage, { openFrom, links: [{ label: "Start", href: "#start" }] }))
        const contents = wrapped ? `<div style="position:sticky;top:60px">${nav}</div>` : nav
        await page.evaluate((contents) => {
          document.body.innerHTML = `<main style="display:grid;grid-template-columns:1fr 300px">
            <article id="start" style="height:3000px"></article><aside>${contents}</aside></main>`
          scrollTo({ top: 600, behavior: "instant" })
        }, contents)
        if (!await settledScroll(page, { target: 600 })) throw new Error("Article did not scroll")
        const list = page.locator("nav > div")
        const top = (await list.boundingBox())?.y
        const expected = wrapped ? 60 : 96
        if (top !== expected) throw new Error(`Expected list at ${expected}, got ${top}`)
        const desktop = list.getByRole("link")
        await expectNotCovered(desktop)
        if (!await desktop.evaluate(fillsRow, 36)) {
          throw new Error("Desktop link does not fill a 36px row")
        }
        if ((await list.boundingBox())!.height > 120) throw new Error("Short list fills column")
        await page.setViewportSize({ width: threshold - 1, height: 800 })
        if (await list.isVisible() || !await page.locator("summary").isVisible()) {
          throw new Error(`Expected a disclosure below ${threshold}px`)
        }
        if (!wrapped && (await page.locator("summary").boundingBox())!.y >= 0) {
          throw new Error("Folded navigation stuck to the viewport")
        }
      },
    })
  }
}

specs.push({
  name: "OnThisPage: folded links fill the row on tablets and phones",
  pageId: "ui",
  run: async (page) => {
    const nav = render(h(OnThisPage, { links: [{ label: "Start", href: "#start" }] }))
    await page.evaluate((nav) => document.body.innerHTML = nav, nav)
    await page.setViewportSize({ width: 768, height: 400 })
    await page.locator("summary").click()
    const link = page.locator("details a")
    for (const [width, minimum] of [[768, 36], [390, 44]]) {
      await page.setViewportSize({ width, height: 400 })
      await expectNotCovered(link)
      if (!await link.evaluate(fillsRow, minimum)) {
        throw new Error(`Folded link does not fill a ${minimum}px row`)
      }
    }
  },
})

specs.push({
  name: "OnThisPage on phones: long section names fit in the open disclosure",
  pageId: "ui",
  run: async (page) => {
    await page.setViewportSize({ width: 390, height: 800 })
    for (const width of [360, 390]) {
      await expectFitsInLanguages(page, {
        width,
        // Leave the English disclosure open for axe, which skips contrast on Arabic text.
        languages: ["ar", "en"],
        target: () => page.locator("details a"),
        open: async (language) => {
          const arabic = language === "ar"
          const nav = render(h(OnThisPage, {
            label: arabic ? "في هذه الصفحة" : "On this page",
            links: [{
              label: arabic
                ? "كيفية اختيار إعدادات الخصوصية المناسبة لجميع أفراد العائلة"
                : "How to choose the right privacy settings for everyone in your family",
              href: "#privacy",
            }],
          }))
          await page.evaluate(({ language, nav }) => {
            document.documentElement.lang = language
            document.documentElement.dir = language === "ar" ? "rtl" : "ltr"
            document.body.innerHTML = nav
          }, { language, nav })
          const summary = page.locator("summary")
          await expectNotCovered(summary)
          await summary.click()
          await expectNotCovered(page.locator("details a"))
        },
      })
    }
    await axeCleanIn(page, "nav")
  },
})
