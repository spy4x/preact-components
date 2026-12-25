import type { Spec } from "../runner.ts"

export const specs: readonly Spec[] = [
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
]
