import { h } from "preact"
import { render } from "preact-render-to-string"
import { expectFitsInLanguages, expectNotCovered } from "@spy4x/preact-playwright"
import { OnThisPage } from "@spy4x/preact-ui/on-this-page"
import { settledScroll } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

export const specs: Spec[] = []

for (const openFrom of ["lg", "xl"] as const) {
  const threshold = openFrom === "lg" ? 1024 : 1280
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
        await expectNotCovered(list.getByRole("link"))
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
