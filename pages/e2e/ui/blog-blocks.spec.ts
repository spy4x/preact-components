import type { Page } from "playwright-core"
import { zonedDateTime } from "@spy4x/time/tz"
import type { Spec } from "../runner.ts"
import { axePasses } from "./shared.ts"

/**
 * `Prose`, `TldrBox`, `PostList`, `FactList`, `ListField` and `DateTimeField`: the blocks of a blog
 * and of a record's detail page, and the two fields its editor needs.
 */
function blogBlockSpecs(): Spec[] {
  const cards = [
    "#demo-Prose",
    "#demo-TldrBox",
    "#demo-PostList",
    "#demo-FactList",
    "#demo-ListField",
    "#demo-DateTimeField",
  ] as const
  const line = (page: Page, n: number) =>
    page.locator("#demo-ListField").getByRole("textbox", { name: `Key point ${n}`, exact: true })
  const value = (page: Page) => page.locator(`[data-e2e="list-field-value"]`)
  return [
    {
      name:
        "ListField: Enter adds a line after the focused one, and text typed at once lands there unsubmitted",
      pageId: "ui",
      run: async (page) => {
        await line(page, 1).click()
        // No wait between the two: a key typed straight after Enter must reach the new line.
        await page.keyboard.press("Enter")
        await page.keyboard.type("Typed in the new line.")
        await line(page, 2).and(page.locator(":focus")).waitFor()
        const typed = await line(page, 2).inputValue()
        if (typed !== "Typed in the new line.") throw new Error(`line 2 holds "${typed}"`)
        await value(page).filter({
          hasText:
            `["Jobs are written down first.","Typed in the new line.","A failed run retries on its own."]; submitted 0 times`,
        }).waitFor()
      },
    },
    {
      name:
        "ListField: Backspace in an empty line removes it and returns to the end of the line before",
      pageId: "ui",
      run: async (page) => {
        await line(page, 2).click()
        await page.keyboard.press("Enter")
        await line(page, 3).and(page.locator(":focus")).waitFor()
        await page.keyboard.press("Backspace")
        await line(page, 3).waitFor({ state: "detached" })
        await line(page, 2).and(page.locator(":focus")).waitFor()
        await value(page).filter({
          hasText:
            `["Jobs are written down first.","A failed run retries on its own."]; submitted 0 times`,
        }).waitFor()
        const caret = await line(page, 2).evaluate((input: HTMLInputElement) =>
          input.selectionStart === input.value.length
        )
        if (!caret) throw new Error("the caret is not at the end of the line before")
      },
    },
    {
      name:
        "ListField: removing a line moves focus to the line that took its place, and the last to Add",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-ListField")
        await card.getByRole("button", { name: "Remove key point 1" }).click()
        await line(page, 1).and(page.locator(":focus")).waitFor()
        await value(page).filter({ hasText: `["A failed run retries on its own."]` }).waitFor()
        await card.getByRole("button", { name: "Remove key point 1" }).click()
        await card.getByRole("button", { name: "Add point" }).and(page.locator(":focus")).waitFor()
        await value(page).filter({ hasText: "[]; submitted 0 times" }).waitFor()
      },
    },
    {
      name: "ListField: at five lines the Add button goes away and Enter adds nothing",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-ListField")
        const add = card.getByRole("button", { name: "Add point" })
        for (let n = 3; n <= 5; n++) {
          await add.click()
          await line(page, n).and(page.locator(":focus")).waitFor()
        }
        await add.waitFor({ state: "detached" })
        await card.getByText("5 of 5").waitFor()
        await page.keyboard.press("Enter")
        await line(page, 6).waitFor({ state: "detached" })
        await line(page, 5).and(page.locator(":focus")).waitFor()
        await value(page).filter({ hasText: "submitted 0 times" }).waitFor()
      },
    },
    {
      name:
        "DateTimeField: a change from the keyboard is stored as the instant the Berlin wall clock names",
      pageId: "ui",
      run: async (page) => {
        const input = page.locator("#guide-publish-at")
        const stored = page.locator(`[data-e2e="date-time-field-value"]`)
        await stored.filter({ hasText: "Stored: 2026-10-25T08:30:00.000Z" }).waitFor()
        await input.focus()
        await page.keyboard.press("ArrowUp")
        await stored.filter({ hasNotText: "2026-10-25T08:30:00.000Z" }).waitFor()
        // ArrowUp steps the first segment, a date part in every locale, so the time stays 09:30.
        // Read back after the store re-renders: a field that stored the wrong instant shows
        // another wall clock than the one typed.
        const date = (await input.inputValue()).split("T")[0]
        const expected = zonedDateTime(date, "09:30", "Europe/Berlin").toISOString()
        await stored.filter({ hasText: `Stored: ${expected}` }).waitFor()
        const wall = await input.inputValue()
        if (wall !== `${date}T09:30`) throw new Error(`the input shows ${wall}, not ${date}T09:30`)
        await page.locator("#guide-publish-at-zone").filter({ hasText: "Berlin, Europe" }).waitFor()
        return `${wall} in Berlin is ${expected}`
      },
    },
    ...([390, 1280] as const).map((width): Spec => ({
      name: `PostList: a 1000×420 cover shows whole in its own shape, uncropped, at ${width} px` +
        (width >= 640 ? ", 224 px wide beside the text" : ", full width above the text"),
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 900 })
        const cover = page.locator(`#demo-PostList img[width="1000"][height="420"]`)
        await cover.scrollIntoViewIfNeeded()
        const shown = await cover.evaluate(async (img: HTMLImageElement) => {
          await img.decode()
          const box = img.getBoundingClientRect()
          return {
            width: box.width,
            height: box.height,
            natural: img.naturalWidth / img.naturalHeight,
            fit: getComputedStyle(img).objectFit,
          }
        })
        const ratio = shown.width / shown.height
        const said = `${shown.width}×${shown.height}, object-fit ${shown.fit}`
        if (shown.fit === "cover") throw new Error(`the cover is cropped: ${said}`)
        if (Math.abs(ratio / (1000 / 420) - 1) > 0.02) {
          throw new Error(`the cover's box is not 1000:420: ${said}`)
        }
        if (Math.abs(ratio / shown.natural - 1) > 0.02) {
          throw new Error(`the cover's box does not match the image's own shape: ${said}`)
        }
        if (width >= 640 && Math.abs(shown.width - 224) > 1) {
          throw new Error(`the cover is not 224 px wide beside the text: ${said}`)
        }
        return said
      },
    })),
    ...([360, 390] as const).flatMap((width) =>
      (["ltr", "rtl"] as const).map((dir): Spec => ({
        name: `PostList: at ${width} px, ${dir === "rtl" ? "right-to-left" : "left-to-right"}, ` +
          `the muted line wraps only between entries and no line ends on a dot`,
        pageId: "ui",
        run: async (page) => {
          await page.setViewportSize({ width, height: 900 })
          const card = page.locator("#demo-PostList")
          if (dir === "rtl") await card.evaluate((element) => element.setAttribute("dir", "rtl"))
          const line = card.locator("p:has(> time)").filter({ hasText: "With video" })
          await line.scrollIntoViewIfNeeded()
          const shown = await line.evaluate((p) => ({
            lines: Math.round(
              p.getBoundingClientRect().height /
                parseFloat(getComputedStyle(p).lineHeight),
            ),
            parts: [...p.children].map((part) => ({
              tag: part.tagName.toLowerCase(),
              text: part.textContent ?? "",
              // Chromium gives a box per text node, so the lines a part spans are its boxes' tops.
              lines: new Set([...part.getClientRects()].map((box) => Math.round(box.top))).size,
            })),
          }))
          const said = shown.parts.map((part) => `"${part.text}" on ${part.lines} line(s)`)
            .join(", ")
          // A line that never wraps proves nothing; the guide's line wraps at both widths.
          if (shown.lines < 2) {
            throw new Error(`the line does not wrap at ${width} px: nothing to prove; ${said}`)
          }
          const [date, ...entries] = shown.parts
          if (date?.tag !== "time" || entries.length !== 3) {
            throw new Error(`the line is not a date and three entries: ${said}`)
          }
          if (shown.parts.some((part) => part.lines !== 1)) {
            throw new Error(`an entry breaks across lines: ${said}`)
          }
          if (entries.some((entry) => !entry.text.startsWith("· "))) {
            throw new Error(`an entry does not start with its dot: ${said}`)
          }
          return `${shown.lines} lines: ${said}`
        },
      }))
    ),
    ...(["light", "dark"] as const).map((palette): Spec => ({
      name: `Prose, TldrBox, PostList, FactList, ListField and DateTimeField: axe finds no ` +
        `violation, their text's contrast included, ${palette}`,
      pageId: "ui",
      colorScheme: palette,
      run: async (page) => {
        await page.locator(cards[0]).waitFor()
        await page.addStyleTag({ content: `[data-card-part="demo"] { background-image: none; }` })
        return await axePasses(page, cards)
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...blogBlockSpecs(),
]
