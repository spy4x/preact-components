import { expectNotCovered } from "@spy4x/preact-playwright"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { beforeAndAfterHydration } from "./shared.ts"

export const specs: readonly Spec[] = [
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name: `TagInput: focus in a scrolling cell (${colorScheme})`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      const input = page.locator("#guide-tag-input")
      const field = input.locator("..")
      const remove = field.getByRole("button")
      const disabled = page.locator("#guide-tag-input-disabled")
      if (!await disabled.isDisabled()) throw new Error("the disabled input is enabled")
      await input.focus()
      const ring = await field.evaluate((node) => getComputedStyle(node).outline)
      await input.press("Shift+Tab")
      const chip = await remove.evaluate((button) => {
        const { width, height } = button.getBoundingClientRect()
        return button.matches(":focus-visible") && width === 44 && height === 44 &&
          getComputedStyle(button).boxShadow !== "none"
      })
      if (!chip) throw new Error("the 44px remove button lost its keyboard focus cue")

      // A cell flush with its scrollport clips every pixel outside the field.
      const height = await field.evaluate((node) => {
        const scroll = document.createElement("div")
        scroll.style.cssText = "overflow:auto;width:290px"
        const table = document.createElement("table")
        table.style.cssText = "table-layout:fixed;width:100%;border-spacing:0"
        const cell = table.insertRow().insertCell()
        cell.style.padding = "0"
        node.before(scroll)
        scroll.append(table)
        cell.append(node)
        return node.getBoundingClientRect().height
      })
      await remove.focus()
      await page.keyboard.press("Tab")
      await page.keyboard.press("h")
      if (await input.inputValue() !== "h") throw new Error("Tab missed the input")
      await field.evaluate((node, { ring, height }) => {
        const style = getComputedStyle(node)
        if (
          style.outlineStyle !== "solid" || style.outlineWidth !== "2px" ||
          style.outlineOffset !== "-3px" || style.outline !== ring ||
          style.outlineColor === style.backgroundColor
        ) {
          throw new Error(
            `expected focus inside the border, got ${style.outline} at ${style.outlineOffset}`,
          )
        }
        if (node.getBoundingClientRect().height !== height) {
          throw new Error("focus changed the field height")
        }
      }, { ring, height })
      // Keep the same content: committing another chip on blur can wrap it to a new row.
      await input.press("Backspace")
      await input.press("Tab")
      await field.evaluate((node, height) => {
        if (getComputedStyle(node).outlineStyle !== "none") {
          throw new Error("focus remained after Tab")
        }
        if (node.getBoundingClientRect().height !== height) {
          throw new Error("blur changed the field height")
        }
      }, height)
      await axeCleanIn(page, "#demo-TagInput")
    },
  })),
  ...[390, 1440].flatMap((width) =>
    ["ltr", "rtl"].map((dir): Spec => ({
      name: `TagInput in a scrolling cell at ${width}px ${dir} keeps suggestions reachable`,
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 820 })
        const input = page.locator("#guide-tag-input")
        const list = page.locator("#guide-tag-input-listbox")
        const tags = page.locator('#demo-TagInput [data-e2e="controlled-value"]')
        const height = await input.evaluate(async (node, { dir, width }) => {
          await document.fonts.ready
          const root = node.closest(".relative")!
          const scroller = document.createElement("div")
          scroller.style.cssText =
            "position:fixed;left:32px;width:290px;height:60px;overflow:auto;z-index:99"
          scroller.style.top = width === 390 ? "350px" : "760px"
          root.before(scroller)
          const table = document.createElement("table")
          table.dir = dir
          table.style.cssText = "table-layout:fixed;width:100%;margin-bottom:100px"
          scroller.append(table)
          const cell = table.insertRow().insertCell()
          cell.style.overflow = "auto"
          cell.append(root)
          return cell.offsetHeight
        }, { dir, width })
        await input.fill("h")
        const layout = await list.evaluate((node) => {
          const cell = node.closest("td")!
          const field = cell.querySelector("input")!.parentElement!.getBoundingClientRect()
          const box = node.getBoundingClientRect()
          return {
            height: cell.offsetHeight,
            layered: node.matches(":popover-open"),
            aligned: Math.abs(field.left - box.left) < 1 && Math.abs(field.right - box.right) < 1,
            gap: innerWidth === 390 ? box.top - field.bottom : field.top - box.bottom,
          }
        })
        if (
          layout.height !== height || !layout.layered || !layout.aligned ||
          Math.abs(layout.gap - 4) >= 1
        ) throw new Error(`Clipped or misplaced suggestions: ${JSON.stringify(layout)}`)
        await expectNotCovered(list)
        const home = list.getByRole("option", { name: "home" })
        const reachable = await home.evaluate((option) => {
          const box = option.getBoundingClientRect()
          return option.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          )
        })
        if (!reachable) throw new Error("The center of the home suggestion is covered")
        await axeCleanIn(page, "#guide-tag-input-listbox")
        await page.keyboard.press("Escape")
        await list.waitFor({ state: "hidden" })
        await tags.getByText("tags: work", { exact: true }).waitFor()
        await input.click()
        await list.evaluate((node) => {
          node.style.maxHeight = "100px"
          node.scrollTop = 20
        })
        await page.waitForFunction(() =>
          document.querySelector("#guide-tag-input-listbox:popover-open")!.scrollTop > 0
        )
        await home.click()
        await tags.getByText("tags: work, home", { exact: true }).waitFor()
        await input.and(page.locator(":focus")).waitFor()
        await input.fill("err")
        await page.keyboard.press("ArrowDown")
        await page.keyboard.press("Enter")
        await tags.getByText("tags: work, home, errand", { exact: true }).waitFor()
        await input.press("ArrowDown")
        await list.waitFor()
        await input.evaluate((node) => node.closest("table")!.parentElement!.scrollBy(0, 20))
        await list.waitFor({ state: "hidden" })
        await input.press("ArrowDown")
        await list.waitFor()
        await input.evaluate((node) => node.closest("tr")!.remove())
        await page.locator(":popover-open").waitFor({ state: "hidden" })
      },
    }))
  ),
  {
    name:
      "TagInput: a held Backspace clears the typed text and removes no tag, and the next fresh press removes the last tag",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-TagInput")
      const input = card.locator("#guide-tag-input")
      const tags = card.locator(`[data-e2e="controlled-value"]`)
      await tags.getByText("tags: work", { exact: true }).waitFor()
      await input.pressSequentially("ab")

      // A second `down` of a key that is already down is the keyboard's repeat: two of the six
      // clear the text, and the other four arrive in the empty field.
      for (let press = 0; press < 6; press++) await page.keyboard.down("Backspace")
      await page.keyboard.up("Backspace")
      const text = await input.inputValue()
      if (text !== "") throw new Error(`the field holds "${text}" after a held Backspace`)
      const kept = await tags.innerText()
      if (kept !== "tags: work") throw new Error(`a held Backspace left "${kept}"`)

      await page.keyboard.press("Backspace")
      await tags.getByText("tags: (none)", { exact: true }).waitFor()
    },
  },
  {
    name: "TagInput: Tab from the field skips a suggestion list that scrolls",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-TagInput")
      const input = card.locator("#guide-tag-input")
      const listbox = card.getByRole("listbox")
      await input.click()
      await listbox.waitFor()
      // The demo's few suggestions fit the list's height, so the check shortens the list until it
      // scrolls: a box that scrolls is what Chrome makes a Tab stop.
      const scrolls = await listbox.evaluate((list) => {
        list.style.maxHeight = "2.5rem"
        return list.scrollHeight > list.clientHeight
      })
      if (!scrolls) throw new Error("the shortened suggestion list does not scroll")
      await input.press("Tab")
      await card.locator('#guide-tag-input[aria-expanded="false"]').waitFor()
      const landed = await page.evaluate(() => {
        const focused = document.activeElement
        if (focused === null || focused === document.body) return "the page body"
        if (focused.getAttribute("role") === "listbox") return "the suggestion list"
        return ""
      })
      if (landed !== "") throw new Error(`Tab from the field moved focus to ${landed}`)
    },
  },
  {
    name:
      "TagInput: required field refuses blank draft, commits draft on requestSubmit and Save click without Enter (#2136)",
    pageId: "ui",
    run: async (page) => {
      const form = page.locator(`[data-e2e="required-form"]`)
      const input = form.locator("#guide-required-tags")
      const submits = form.locator(`[data-e2e="required-submits"]`)
      const submit = form.locator(`[data-e2e="required-submit"]`)
      await form.locator(`[data-e2e="required-reset"]`).click()
      const base = Number(((await submits.textContent()) ?? "").replace("submits:", "").trim())
      await form.locator("#guide-required-price").fill("12")
      await form.locator("#guide-required-city").click()
      await form.getByRole("option", { name: "Lisbon", exact: true }).click()
      await form.getByRole("radio", { name: "Express", exact: true }).check()

      // Whitespace-only draft is cleared on blur and still refused when no tags exist.
      await input.click()
      await input.pressSequentially("   ")
      await submit.click()
      await input.and(form.locator(":invalid:focus")).waitFor()
      const afterBlank = await input.inputValue()
      if (afterBlank !== "") throw new Error(`blank draft left "${afterBlank}" in the field`)
      const refused = (await submits.textContent())?.trim()
      if (refused !== `submits: ${base}`) throw new Error(`blank submit left "${refused}"`)

      // Calling requestSubmit() while focused commits the draft before the bubble submit handler.
      await input.pressSequentially("next")
      const valueAtSubmit = await form.evaluate((node) => {
        const formEl = node as HTMLFormElement
        const field = formEl.querySelector("#guide-required-tags") as HTMLInputElement | null
        let seen: string | null = null
        formEl.addEventListener("submit", () => {
          seen = field?.value ?? null
        }, { once: true })
        formEl.requestSubmit()
        return seen
      })
      if (valueAtSubmit !== "") {
        throw new Error(`bubble submit saw "${valueAtSubmit}" in the field instead of ""`)
      }
      const removeNext = form.getByRole("button", { name: "Remove tag next", exact: true })
      await removeNext.waitFor()
      await submits.getByText(`submits: ${base + 1}`, { exact: true }).waitFor()

      // Remove the tag so the required field is empty again, then click Save with only a draft.
      await removeNext.click()
      await removeNext.waitFor({ state: "detached" })
      await input.pressSequentially("urgent")
      await submit.click()
      await form.getByRole("button", { name: "Remove tag urgent", exact: true }).waitFor()
      await submits.getByText(`submits: ${base + 2}`, { exact: true }).waitFor()
      const afterSave = await input.inputValue()
      if (afterSave !== "") throw new Error(`Save click left "${afterSave}" in the field`)

      await form.locator(`[data-e2e="required-reset"]`).click()
    },
  },
  {
    name:
      "TagInput: blurring outside commits the draft, while Shift+Tab to a chip remove button leaves it (#2136)",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-TagInput")
      const input = card.locator("#guide-tag-input")
      const tags = card.locator(`[data-e2e="controlled-value"]`)
      await tags.getByText("tags: work", { exact: true }).waitFor()

      await input.click()
      await input.pressSequentially("draft")
      await page.keyboard.press("Shift+Tab")
      await card.locator('#guide-tag-input[aria-expanded="false"]').waitFor()
      const draftKept = await input.inputValue()
      if (draftKept !== "draft") {
        throw new Error(`Shift+Tab to remove button left "${draftKept}" instead of "draft"`)
      }
      const tagsUnchanged = (await tags.innerText()).trim()
      if (tagsUnchanged !== "tags: work") {
        throw new Error(`Shift+Tab to remove button changed tags to "${tagsUnchanged}"`)
      }

      await input.click()
      await tags.click()
      await tags.getByText("tags: work, draft", { exact: true }).waitFor()
      const left = await input.inputValue()
      if (left !== "") throw new Error(`blur outside left "${left}" in the field`)

      await card.getByRole("button", { name: "Remove tag draft", exact: true }).click()
      await tags.getByText("tags: work", { exact: true }).waitFor()
    },
  },
  {
    name:
      "TagInput: Enter during IME composition commits no tag and leaves the draft intact (#2136)",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-TagInput")
      const input = card.locator("#guide-tag-input")
      const tags = card.locator(`[data-e2e="controlled-value"]`)
      await tags.getByText("tags: work", { exact: true }).waitFor()

      const frames = () =>
        page.evaluate(() =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
        )
      const press = (key: string, init: KeyboardEventInit) =>
        input.evaluate((el, [k, options]) => {
          el.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: k as string,
              ...options as KeyboardEventInit,
              bubbles: true,
              cancelable: true,
            }),
          )
        }, [key, init])

      await input.click()
      await input.pressSequentially("draft")
      for (
        const [key, init] of [
          ["Enter", { isComposing: true }],
          ["Enter", { isComposing: false, keyCode: 229 }],
        ] as const
      ) {
        await press(key, init)
        await frames()
        const left = await input.inputValue()
        if (left !== "draft") throw new Error(`composing ${key} left "${left}" in the field`)
        const current = (await tags.innerText()).trim()
        if (current !== "tags: work") {
          throw new Error(`composing ${key} changed tags to "${current}"`)
        }
      }

      await input.press("Enter")
      await tags.getByText("tags: work, draft", { exact: true }).waitFor()
      const left = await input.inputValue()
      if (left !== "") throw new Error(`plain Enter left "${left}" in the field`)

      await card.getByRole("button", { name: "Remove tag draft", exact: true }).click()
      await tags.getByText("tags: work", { exact: true }).waitFor()
    },
  },
  {
    name:
      "TagInput: clicking Save once submits when committing the draft wraps the field taller (#2136)",
    pageId: "ui",
    run: async (page) => {
      const previous = page.viewportSize()
      const form = page.locator(`[data-e2e="required-form"]`)
      const input = form.locator("#guide-required-tags")
      const field = input.locator("..")
      const submits = form.locator(`[data-e2e="required-submits"]`)
      const submit = form.locator(`[data-e2e="required-submit"]`)
      try {
        await page.setViewportSize({ width: 375, height: 812 })
        await form.locator(`[data-e2e="required-reset"]`).click()
        const base = Number(((await submits.textContent()) ?? "").replace("submits:", "").trim())
        await form.locator("#guide-required-price").fill("12")
        await form.locator("#guide-required-city").click()
        await form.getByRole("option", { name: "Lisbon", exact: true }).click()
        await form.getByRole("radio", { name: "Express", exact: true }).check()

        const tag = "wrapping-tag-name-forces-second-row"
        await input.click()
        await input.pressSequentially(tag)
        const before = await field.boundingBox()
        if (before === null) throw new Error("TagInput field has no bounding box")

        await submit.click()
        await form.getByRole("button", { name: `Remove tag ${tag}`, exact: true }).waitFor()
        await submits.getByText(`submits: ${base + 1}`, { exact: true }).waitFor()
        const after = await field.boundingBox()
        if (after === null) throw new Error("TagInput field has no bounding box after submit")
        if (after.height <= before.height) {
          throw new Error(
            `expected field to wrap taller (${before.height} -> ${after.height})`,
          )
        }
        const left = await input.inputValue()
        if (left !== "") throw new Error(`Save click left "${left}" in the field`)
      } finally {
        await form.locator(`[data-e2e="required-reset"]`).click()
        if (previous !== null) await page.setViewportSize(previous)
      }
    },
  },
  {
    name:
      "TagInput: tapping Save once on a touchscreen submits when committing the draft wraps the field taller (#2136)",
    pageId: "ui",
    run: async (page) => {
      const browser = page.context().browser()
      if (browser === null) throw new Error("the spec's page has no browser to open a context in")
      const context = await browser.newContext({
        hasTouch: true,
        viewport: { width: 375, height: 812 },
      })
      try {
        const touch = await context.newPage()
        await touch.goto(page.url())
        const form = touch.locator(`[data-e2e="required-form"]`)
        const input = form.locator("#guide-required-tags")
        const field = input.locator("..")
        const submits = form.locator(`[data-e2e="required-submits"]`)
        const submit = form.locator(`[data-e2e="required-submit"]`)
        await form.locator(`[data-e2e="required-reset"]`).tap()
        const base = Number(((await submits.textContent()) ?? "").replace("submits:", "").trim())
        await form.locator("#guide-required-price").fill("12")
        await form.locator("#guide-required-city").tap()
        await form.getByRole("option", { name: "Lisbon", exact: true }).tap()
        await form.getByRole("radio", { name: "Express", exact: true }).tap()

        const tag = "wrapping-tag-name-forces-second-row"
        await input.tap()
        await input.pressSequentially(tag)
        const before = await field.boundingBox()
        if (before === null) throw new Error("TagInput field has no bounding box")

        await submit.tap({ position: { x: 16, y: 4 } })
        await form.getByRole("button", { name: `Remove tag ${tag}`, exact: true }).waitFor()
        await submits.getByText(`submits: ${base + 1}`, { exact: true }).waitFor()
        const after = await field.boundingBox()
        if (after === null) throw new Error("TagInput field has no bounding box after tap")
        if (after.height <= before.height) {
          throw new Error(
            `expected field to wrap taller (${before.height} -> ${after.height})`,
          )
        }
        const left = await input.inputValue()
        if (left !== "") throw new Error(`Save tap left "${left}" in the field`)
      } finally {
        await context.close()
      }
    },
  },
  {
    name: "TagInput: window blur keeps the draft uncommitted while input stays active (#2136)",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-TagInput")
      const input = card.locator("#guide-tag-input")
      const tags = card.locator(`[data-e2e="controlled-value"]`)
      await tags.getByText("tags: work", { exact: true }).waitFor()

      await input.click()
      await input.pressSequentially("draft")
      const stayedActive = await input.evaluate((el) => {
        const activeBefore = document.activeElement === el
        el.dispatchEvent(new FocusEvent("blur", { relatedTarget: null }))
        return activeBefore && document.activeElement === el
      })
      if (!stayedActive) throw new Error("input was not activeElement during simulated window blur")
      await page.evaluate(() =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        )
      )
      const kept = await input.inputValue()
      if (kept !== "draft") throw new Error(`window blur left "${kept}" instead of "draft"`)
      const tagsUnchanged = (await tags.innerText()).trim()
      if (tagsUnchanged !== "tags: work") {
        throw new Error(`window blur changed tags to "${tagsUnchanged}"`)
      }

      await input.fill("")
      await input.blur()
    },
  },
  {
    name:
      "TagInput: focus alone keeps suggestions closed, while clicks, typing, and ArrowDown open them (#1664)",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-TagInput")
      const input = card.locator("#guide-tag-input")
      const wrapper = input.locator("..")
      const listbox = card.locator("#guide-tag-input-listbox")
      const tags = card.locator(`[data-e2e="controlled-value"]`)
      const removeWork = wrapper.getByRole("button", { name: "Remove tag work", exact: true })
      const twoFrames = () =>
        page.evaluate(() =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
        )
      const expectClosed = async (when: string) => {
        await twoFrames()
        const expanded = await input.getAttribute("aria-expanded")
        if (expanded !== "false") {
          throw new Error(`${when}: expected aria-expanded="false", got "${expanded}"`)
        }
        if (await listbox.isVisible()) {
          throw new Error(`${when}: expected suggestion list to stay hidden`)
        }
      }
      const expectOpen = async (when: string) => {
        await input.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        if (!await listbox.isVisible()) {
          throw new Error(`${when}: expected suggestion list to be visible`)
        }
      }

      try {
        await tags.getByText("tags: work", { exact: true }).waitFor()
        await input.blur()

        // Programmatic focus leaves suggestions closed.
        await input.focus()
        await expectClosed("programmatic focus")

        // Tabbing into the field leaves suggestions closed.
        await removeWork.focus()
        await page.keyboard.press("Tab")
        const focusedId = await page.evaluate(() => document.activeElement?.id ?? "")
        if (focusedId !== "guide-tag-input") {
          throw new Error(`Tab from chip remove button focused "${focusedId}"`)
        }
        await expectClosed("Tab focus")

        // Clicking the input opens suggestions; Escape closes them.
        await input.click()
        await expectOpen("input click")
        await input.press("Escape")
        await expectClosed("Escape after input click")

        // Clicking wrapper empty space (outside input and button) opens suggestions.
        await wrapper.scrollIntoViewIfNeeded()
        const box = await wrapper.boundingBox()
        if (box === null) throw new Error("TagInput wrapper has no bounding box")
        const clickX = box.x + box.width / 2
        const clickY = box.y + 3
        const hitWrapper = await page.evaluate(
          ([x, y]) => {
            const inputEl = document.querySelector("#guide-tag-input")
            return document.elementFromPoint(x, y) === inputEl?.parentElement
          },
          [clickX, clickY] as const,
        )
        if (!hitWrapper) {
          throw new Error(`point (${clickX}, ${clickY}) did not hit the TagInput wrapper directly`)
        }
        await page.mouse.click(clickX, clickY)
        await expectOpen("wrapper empty-space click")
        await input.press("Escape")
        await expectClosed("Escape after wrapper click")

        // Clicking a chip's text opens suggestions.
        await wrapper.locator("li > span", { hasText: "work" }).click()
        await expectOpen("chip text click")
        await input.press("Escape")
        await expectClosed("Escape after chip text click")

        // Clicking a chip's remove button while unfocused returns focus without opening suggestions.
        await input.blur()
        await removeWork.click()
        await tags.getByText("tags: (none)", { exact: true }).waitFor()
        const afterRemoveFocus = await page.evaluate(() => document.activeElement?.id ?? "")
        if (afterRemoveFocus !== "guide-tag-input") {
          throw new Error(`removing a tag left focus on "${afterRemoveFocus}"`)
        }
        await expectClosed("after chip removal")

        // Typing into the focused, closed field opens suggestions.
        await input.pressSequentially("h")
        await expectOpen("typing while closed")
        await input.press("Escape")
        await expectClosed("Escape after typing")
        const afterEscape = await input.inputValue()
        if (afterEscape !== "") {
          throw new Error(`Escape with list open left "${afterEscape}" in the field`)
        }

        // ArrowDown while closed opens suggestions.
        await input.press("ArrowDown")
        await expectOpen("ArrowDown while closed")
        await input.press("Escape")
        await expectClosed("Escape after ArrowDown")

        // Disabled wrapper click keeps suggestions closed.
        const disabledInput = card.locator("#guide-tag-input-disabled")
        const disabledWrapper = disabledInput.locator("..")
        await disabledWrapper.scrollIntoViewIfNeeded()
        const disabledBox = await disabledWrapper.boundingBox()
        if (disabledBox === null) throw new Error("disabled TagInput wrapper has no bounding box")
        await page.mouse.click(disabledBox.x + disabledBox.width / 2, disabledBox.y + 3)
        await twoFrames()
        const disabledExpanded = await disabledInput.getAttribute("aria-expanded")
        if (disabledExpanded !== "false") {
          throw new Error(
            `disabled wrapper click set aria-expanded="${disabledExpanded}" instead of "false"`,
          )
        }
        if (await disabledWrapper.locator("xpath=..").getByRole("listbox").isVisible()) {
          throw new Error("disabled wrapper click showed the suggestion list")
        }

        return await axeCleanIn(page, "#demo-TagInput")
      } finally {
        if (await input.inputValue() !== "") {
          await input.fill("")
        }
        if (await removeWork.count() === 0) {
          await input.fill("work")
          await input.press("Enter")
        }
        if (await input.getAttribute("aria-expanded") === "true") {
          await input.press("Escape")
        }
        await input.blur()
      }
    },
  },
  {
    name:
      "TagInput: with forced colours only the focused input shows a 2 px outline, and normal mode shows none",
    pageId: "ui",
    run: async (page) => {
      const input = page.locator("#demo-TagInput #guide-tag-input")
      await input.waitFor()
      const readOutline = () =>
        input.evaluate((element) => {
          const style = getComputedStyle(element)
          return {
            style: style.outlineStyle,
            width: style.outlineWidth,
            color: style.outlineColor,
          }
        })
      await page.emulateMedia({ forcedColors: "active" })
      await input.blur()
      const unfocused = await readOutline()
      if (unfocused.style !== "none") {
        throw new Error(
          `unfocused forced-colors outline is ${unfocused.style} ${unfocused.width}`,
        )
      }
      await input.focus()
      const focused = await readOutline()
      if (
        focused.style !== "solid" ||
        focused.width !== "2px" ||
        focused.color === "transparent" ||
        focused.color === "rgba(0, 0, 0, 0)"
      ) {
        throw new Error(
          `focused forced-colors outline is ${focused.style} ${focused.width} ${focused.color}`,
        )
      }
      await page.emulateMedia({ forcedColors: "none" })
      const stillFocused = await input.evaluate((element) => document.activeElement === element)
      if (!stillFocused) throw new Error("input lost focus after turning forced colours off")
      const normal = await readOutline()
      if (normal.style !== "none") {
        throw new Error(`focused normal-mode outline is ${normal.style} ${normal.width}`)
      }
      return `unfocused ${unfocused.style}, focused ${focused.width} ${focused.style} ${focused.color}, normal ${normal.style}`
    },
  },
  {
    name:
      "TagInput at 390×844: flips upward directly above the field box near the bottom and reopens downward with room",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const card = page.locator("#demo-TagInput")
      const input = card.locator("#guide-tag-input")
      const field = input.locator("..")
      const listbox = card.locator("#guide-tag-input-listbox")
      await page.evaluate(async () => {
        document.documentElement.style.scrollBehavior = "auto"
        await document.fonts.ready
      })

      const placeAt = async (up: boolean) => {
        await field.scrollIntoViewIfNeeded()
        await field.evaluate(async (el, up) => {
          const viewport = document.documentElement.clientHeight
          const rect = el.getBoundingClientRect()
          globalThis.scrollBy({
            top: up ? rect.bottom - viewport + 16 : rect.top - 120,
            behavior: "instant",
          })
          await new Promise((resolve) => requestAnimationFrame(resolve))
        }, up)
      }

      const assertPlaced = async (up: boolean, label: string) => {
        await listbox.waitFor()
        const result = await listbox.evaluate((el, fieldEl) => {
          if (!fieldEl) throw new Error("missing TagInput field wrapper")
          const p = el.getBoundingClientRect()
          const t = fieldEl.getBoundingClientRect()
          return {
            hasAttr: el.hasAttribute("data-opens-up"),
            panelTop: p.top,
            panelBottom: p.bottom,
            panelHeight: p.height,
            triggerTop: t.top,
            triggerBottom: t.bottom,
            viewport: document.documentElement.clientHeight,
          }
        }, await field.elementHandle())
        const needed = result.panelHeight + 8
        const below = result.viewport - result.triggerBottom
        const precondition = up ? below < needed && result.triggerTop >= needed : below >= needed
        const gapAbove = result.triggerTop - result.panelBottom
        const placed = up
          ? result.hasAttr && gapAbove >= 0 && gapAbove <= 12
          : !result.hasAttr && result.panelTop >= result.triggerBottom
        const onScreen = result.panelTop >= 0 && result.panelBottom <= result.viewport
        if (!precondition || !placed || !onScreen) {
          throw new Error(
            `${label}: expected ${up ? "up" : "down"} on screen, got ${JSON.stringify(result)}`,
          )
        }
      }

      await placeAt(true)
      await input.click()
      await assertPlaced(true, "near bottom")
      // Scan the popup itself: flipped up, it overlaps the label and card header behind it.
      await axeCleanIn(page, "#guide-tag-input-listbox")
      await input.press("Escape")
      await listbox.waitFor({ state: "hidden" })

      await placeAt(false)
      await input.click()
      await assertPlaced(false, "with room below")
      await input.press("Escape")
      await listbox.waitFor({ state: "hidden" })
    },
  },
  {
    name: "TagInput: Shift+Home and Shift+End select text instead of moving the highlight (#2457)",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-TagInput")
      const input = card.locator("#guide-tag-input")
      try {
        await input.click()
        await input.fill("w")
        await input.and(page.locator(`[aria-expanded="true"]`)).waitFor()
        const options = card.locator("#guide-tag-input-listbox [role='option']")
        if (await options.count() < 2) throw new Error("expected at least two tag matches for w")

        await input.press("ArrowDown")
        await input.press("ArrowDown")
        const afterDown = await input.getAttribute("aria-activedescendant")
        const firstId = await options.first().getAttribute("id")
        if (!afterDown || afterDown === firstId) {
          throw new Error(`expected second tag highlighted, got ${afterDown} (first: ${firstId})`)
        }
        await input.evaluate((el: HTMLInputElement) => el.setSelectionRange(1, 1))
        await input.press("Shift+Home")
        const home = await input.evaluate((el: HTMLInputElement) => ({
          start: el.selectionStart,
          end: el.selectionEnd,
          active: el.getAttribute("aria-activedescendant"),
        }))
        if (home.start !== 0 || home.end !== 1 || home.active !== afterDown) {
          throw new Error(`Shift+Home failed: ${JSON.stringify({ home, afterDown })}`)
        }

        await input.press("ArrowUp")
        const afterUp = await input.getAttribute("aria-activedescendant")
        await input.evaluate((el: HTMLInputElement) => el.setSelectionRange(0, 0))
        await input.press("Shift+End")
        const end = await input.evaluate((el: HTMLInputElement) => ({
          start: el.selectionStart,
          end: el.selectionEnd,
          active: el.getAttribute("aria-activedescendant"),
        }))
        if (end.start !== 0 || end.end !== 1 || end.active !== afterUp) {
          throw new Error(`Shift+End failed: ${JSON.stringify({ end, afterUp })}`)
        }
      } finally {
        await input.fill("")
        await input.press("Escape")
        await input.blur()
      }
    },
  },
  {
    name:
      "TagInput: text typed before hydration satisfies the required field and submits once (#2906)",
    pageId: "ui",
    run: async (page) => {
      const form = page.locator(`[data-e2e="required-form"]`)
      const input = form.locator("#guide-required-tags")
      const chips = form.getByRole("button", { name: /^Remove tag / })
      let typed = false
      const { before, after } = await beforeAndAfterHydration(page, async () => {
        if (!typed) {
          typed = true
          await input.fill("early")
          // Focus left here would turn the draft into a tag when the next field takes it.
          await input.blur()
        }
        return await input.inputValue()
      })
      if (before !== "early") throw new Error(`the field held "${before}" before hydration`)
      if (after !== "early") throw new Error(`hydration left "${after}" in the field`)

      // Picking a city needs the hydrated form, so the field has read its text by the check below.
      await form.locator("#guide-required-price").fill("12")
      await form.locator("#guide-required-city").click()
      await form.getByRole("option", { name: "Lisbon", exact: true }).click()
      await form.getByRole("radio", { name: "Express", exact: true }).check()
      const value = await input.inputValue()
      const valid = await input.evaluate((node) => (node as HTMLInputElement).checkValidity())
      const early = await chips.count()
      if (value !== "early" || !valid || early !== 0) {
        throw new Error(`before submit: field "${value}", valid ${valid}, ${early} tags`)
      }

      await form.locator(`[data-e2e="required-submit"]`).click()
      await form.getByRole("button", { name: "Remove tag early", exact: true }).waitFor()
      // The reload started the count at 0.
      await form.getByText("submits: 1", { exact: true }).waitFor()
      const count = await chips.count()
      const left = await input.inputValue()
      if (count !== 1 || left !== "") throw new Error(`submit left ${count} tags and "${left}"`)

      await form.locator(`[data-e2e="required-reset"]`).click()
    },
  },
]
