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
  const postList = (page: Page) => page.locator(`#demo-PostList ul[data-e2e="post-list"]`)
  /**
   * The demo list's width, where its 1000×420 cover sits against that row's title, the cover's
   * shape, and how many lines each title of the list takes.
   */
  const postListLayout = async (page: Page) => {
    await postList(page).locator(`img[width="1000"][height="420"]`).scrollIntoViewIfNeeded()
    return postList(page).evaluate(async (list) => {
      const img = list.querySelector<HTMLImageElement>(`img[width="1000"][height="420"]`)
      const title = img?.closest("li")?.querySelector("h2, h3, h4, h5, h6")
      if (!img || !title) throw new Error("the demo list has no 1000×420 cover with a title")
      await img.decode()
      const box = (element: Element) => {
        const { top, left, right, width, height } = element.getBoundingClientRect()
        return { top, left, right, width, height }
      }
      return {
        list: list.getBoundingClientRect().width,
        cover: box(img),
        title: box(title),
        natural: img.naturalWidth / img.naturalHeight,
        fit: getComputedStyle(img).objectFit,
        titleLines: [...list.querySelectorAll("h2, h3, h4, h5, h6")].map((heading) =>
          Math.round(
            heading.getBoundingClientRect().height /
              parseFloat(getComputedStyle(heading).lineHeight),
          )
        ),
      }
    })
  }
  type PostListLayout = Awaited<ReturnType<typeof postListLayout>>
  const describe = (shown: PostListLayout) =>
    `list ${shown.list} px wide; cover ${shown.cover.width}×${shown.cover.height} at ` +
    `(${shown.cover.left}, ${shown.cover.top}), object-fit ${shown.fit}; title at ` +
    `(${shown.title.left}, ${shown.title.top}) to ${shown.title.right}; title lines ` +
    shown.titleLines.join(", ")
  /** Fails unless the list is under 576 px and the cover spans it, wholly above the title. */
  const expectStacked = (shown: PostListLayout, width: string) => {
    const said = describe(shown)
    if (shown.list >= 576) throw new Error(`the list is not ${width} wide: ${said}`)
    if (Math.abs(shown.cover.width - shown.list) > 1) {
      throw new Error(`the cover is not the list's full width: ${said}`)
    }
    // The cover's bottom, not its top: a full-width cover in a row also starts above the title.
    if (shown.cover.top + shown.cover.height > shown.title.top + 1) {
      throw new Error(`the cover does not end above the title: ${said}`)
    }
  }
  /** Fails unless the list is at least 576 px and the cover is 224 px wide, after the title. */
  const expectBeside = (shown: PostListLayout) => {
    const said = describe(shown)
    if (shown.list < 576) throw new Error(`the list is under 576 px: nothing to prove; ${said}`)
    if (Math.abs(shown.cover.width - 224) > 1) {
      throw new Error(`the cover is not 224 px wide: ${said}`)
    }
    if (shown.cover.left < shown.title.right - 1) {
      throw new Error(`the cover is not beside the title, after it: ${said}`)
    }
  }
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
        (width === 390 ? ", full width above the text" : ", 224 px wide beside the text"),
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 900 })
        const shown = await postListLayout(page)
        const ratio = shown.cover.width / shown.cover.height
        const said = describe(shown)
        if (shown.fit === "cover") throw new Error(`the cover is cropped: ${said}`)
        if (Math.abs(ratio / (1000 / 420) - 1) > 0.02) {
          throw new Error(`the cover's box is not 1000:420: ${said}`)
        }
        if (Math.abs(ratio / shown.natural - 1) > 0.02) {
          throw new Error(`the cover's box does not match the image's own shape: ${said}`)
        }
        // The layout follows the list's width, so the spec checks that the width it names is on
        // the side of 576 px it expects before it checks the layout.
        if (width === 390) expectStacked(shown, "below 576 px")
        else expectBeside(shown)
        return said
      },
    })),
    {
      name:
        "PostList: in a 32rem list on a 1440 px screen, the cover is full width above the text and each title takes at most two lines",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await postList(page).evaluate((list) => (list.style.width = "32rem"))
        const shown = await postListLayout(page)
        expectStacked(shown, "512 px")
        if (shown.titleLines.some((lines) => lines > 2)) {
          throw new Error(`a title takes more than two lines: ${describe(shown)}`)
        }
        return describe(shown)
      },
    },
    {
      name:
        "PostList: in the guide's card on a 1440 px screen, the cover is 224 px wide beside the text",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        const shown = await postListLayout(page)
        expectBeside(shown)
        return describe(shown)
      },
    },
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
