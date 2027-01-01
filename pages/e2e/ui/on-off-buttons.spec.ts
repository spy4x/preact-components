import type { Spec } from "../runner.ts"

export const specs: readonly Spec[] = [
  {
    name: "OnOffButtons: a click and a key press move aria-pressed, inside a named group",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-OnOffButtons")
      const group = card.getByRole("group", { name: "ON / OFF", exact: true })
      const half = (name: string, pressed: boolean) =>
        group.getByRole("button", { name, exact: true, pressed })

      await half("ON", false).waitFor()
      await half("OFF", false).waitFor()
      await half("ON", false).click()
      await half("ON", true).waitFor()
      await half("OFF", false).waitFor()
      await half("OFF", false).press("Enter")
      await half("OFF", true).waitFor()
      if (!await half("OFF", true).evaluate((button) => button === document.activeElement)) {
        throw new Error("OFF lost focus after Enter")
      }
      await half("ON", false).waitFor()
      await half("ON", false).press("Space")
      await half("ON", true).waitFor()
      if (!await half("ON", true).evaluate((button) => button === document.activeElement)) {
        throw new Error("ON lost focus after Space")
      }
      await half("OFF", false).waitFor()
      // The second pair shows the same value under the caller's own group name and labels.
      const named = card.getByRole("group", { name: "Rows to show", exact: true })
      await named.getByRole("button", { name: /^Active/, pressed: true }).waitFor()
      await named.getByRole("button", { name: /^Archived/, pressed: false }).waitFor()
    },
  },
  {
    name:
      "OnOffButtons: with forced colours only the chosen half uses Highlight fill both unfocused and when Tab-focused",
    pageId: "ui",
    run: async (page) => {
      await page.emulateMedia({ forcedColors: "active" })
      const card = page.locator("#demo-OnOffButtons")
      const colors = await card.evaluate((element) => {
        const probe = (color: string) => {
          const span = document.createElement("span")
          span.style.color = color
          element.append(span)
          const resolved = getComputedStyle(span).color
          span.remove()
          return resolved
        }
        return {
          highlight: probe("Highlight"),
          highlightText: probe("HighlightText"),
          buttonFace: probe("ButtonFace"),
          buttonText: probe("ButtonText"),
          canvasText: probe("CanvasText"),
        }
      })
      const read = (locator: ReturnType<typeof card.getByRole>) =>
        locator.evaluate(async (element) => {
          // Tab can leave the outline colour mid-transition.
          await Promise.allSettled(element.getAnimations().map((animation) => animation.finished))
          const style = getComputedStyle(element)
          return {
            bg: style.backgroundColor,
            fg: style.color,
            outlineStyle: style.outlineStyle,
            outlineWidth: style.outlineWidth,
            outlineColor: style.outlineColor,
          }
        })
      const isTransparent = (value: string) =>
        value === "transparent" || value === "rgba(0, 0, 0, 0)"

      const unset = card.getByRole("group", { name: "ON / OFF", exact: true })
      const onButton = unset.getByRole("button", { name: "ON", exact: true })
      const offButton = unset.getByRole("button", { name: "OFF", exact: true })
      await onButton.waitFor()
      await offButton.waitFor()
      const onUnset = await read(onButton)
      const offUnset = await read(offButton)
      if (
        onUnset.bg !== colors.buttonFace ||
        offUnset.bg !== colors.buttonFace ||
        onUnset.outlineStyle !== "none" ||
        offUnset.outlineStyle !== "none"
      ) {
        throw new Error(
          `unset pair is ${JSON.stringify({ onUnset, offUnset, colors })}`,
        )
      }

      await onButton.click()
      const named = card.getByRole("group", { name: "Rows to show", exact: true })
      const active = named.getByRole("button", { name: /^Active/, pressed: true })
      const archived = named.getByRole("button", { name: /^Archived/, pressed: false })
      await active.waitFor()
      await archived.waitFor()

      const expectDistinct = (
        chosen: Awaited<ReturnType<typeof read>>,
        idle: Awaited<ReturnType<typeof read>>,
        when: string,
      ) => {
        if (chosen.bg !== colors.highlight || chosen.fg !== colors.highlightText) {
          throw new Error(
            `${when}: chosen half is ${chosen.bg}/${chosen.fg}, expected ${colors.highlight}/${colors.highlightText}`,
          )
        }
        if (idle.bg !== colors.buttonFace || idle.fg !== colors.buttonText) {
          throw new Error(
            `${when}: unchosen half is ${idle.bg}/${idle.fg}, expected ${colors.buttonFace}/${colors.buttonText}`,
          )
        }
        if (chosen.bg === idle.bg) {
          throw new Error(`${when}: chosen and unchosen halves share bg ${chosen.bg}`)
        }
      }

      const chosenRest = await read(active)
      const idleRest = await read(archived)
      expectDistinct(chosenRest, idleRest, "unfocused")

      // A clipped outline still has the right computed style. Compare the strip above the label.
      const expectPainted = async (button: typeof active, half: string) => {
        const box = await button.boundingBox()
        if (!box) throw new Error(`${half} half has no box`)
        const strip = (style?: string) =>
          page.screenshot({
            animations: "disabled",
            clip: { x: box.x + box.width / 2 - 4, y: box.y - 6, width: 8, height: 6 },
            style,
          })
        const visible = await strip()
        if (visible.equals(await strip(":focus { outline: none !important }"))) {
          throw new Error(`${half} half has no painted focus outline`)
        }
      }

      // Tab from the first pair's OFF button onto the chosen half of the second pair.
      await offButton.focus()
      await page.keyboard.press("Tab")
      await active.and(page.locator(":focus")).waitFor()
      const chosenFocused = await read(active)
      const idleAfterFocus = await read(archived)
      expectDistinct(chosenFocused, idleAfterFocus, "chosen focused")
      if (
        chosenFocused.outlineStyle !== "solid" ||
        chosenFocused.outlineWidth !== "2px" ||
        isTransparent(chosenFocused.outlineColor) ||
        chosenFocused.outlineColor !== colors.canvasText
      ) {
        throw new Error(
          `chosen focused outline is ${chosenFocused.outlineStyle} ${chosenFocused.outlineWidth} ${chosenFocused.outlineColor} (expected ${colors.canvasText})`,
        )
      }
      await expectPainted(active, "chosen")

      await page.keyboard.press("Tab")
      await archived.and(page.locator(":focus")).waitFor()
      const chosenBlurred = await read(active)
      const idleFocused = await read(archived)
      expectDistinct(chosenBlurred, idleFocused, "unchosen focused")
      if (
        idleFocused.outlineStyle !== "solid" ||
        idleFocused.outlineWidth !== "2px" ||
        isTransparent(idleFocused.outlineColor)
      ) {
        throw new Error(
          `unchosen focused outline is ${idleFocused.outlineStyle} ${idleFocused.outlineWidth} ${idleFocused.outlineColor}`,
        )
      }
      await expectPainted(archived, "unchosen")
      return `chosen ${chosenRest.bg}/${chosenRest.fg}, idle ${idleRest.bg}/${idleRest.fg}, focus ${chosenFocused.outlineWidth} ${chosenFocused.outlineStyle} ${chosenFocused.outlineColor}`
    },
  },
]
