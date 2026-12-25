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
      await half("ON", false).waitFor()
      await half("ON", false).press("Space")
      await half("ON", true).waitFor()
      await half("OFF", false).waitFor()
      // The second pair shows the same value under the caller's own group name and labels.
      const named = card.getByRole("group", { name: "Rows to show", exact: true })
      await named.getByRole("button", { name: /^Active/, pressed: true }).waitFor()
      await named.getByRole("button", { name: /^Archived/, pressed: false }).waitFor()
    },
  },
  {
    name: "OnOffButtons: with forced colours only the chosen half has a solid 2 px outline",
    pageId: "ui",
    run: async (page) => {
      await page.emulateMedia({ forcedColors: "active" })
      const card = page.locator("#demo-OnOffButtons")
      const unset = card.getByRole("group", { name: "ON / OFF", exact: true })
      const onButton = unset.getByRole("button", { name: "ON", exact: true })
      const offButton = unset.getByRole("button", { name: "OFF", exact: true })
      const outline = (locator: typeof onButton) =>
        locator.evaluate((element) => {
          const style = getComputedStyle(element)
          return { style: style.outlineStyle, width: style.outlineWidth }
        })
      await onButton.waitFor()
      await offButton.waitFor()
      const onUnset = await outline(onButton)
      const offUnset = await outline(offButton)
      if (onUnset.style !== "none" || offUnset.style !== "none") {
        throw new Error(`unset pair outlines are ${onUnset.style}/${offUnset.style}`)
      }
      await onButton.click()
      const named = card.getByRole("group", { name: "Rows to show", exact: true })
      const active = named.getByRole("button", { name: /^Active/, pressed: true })
      const archived = named.getByRole("button", { name: /^Archived/, pressed: false })
      await active.waitFor()
      await archived.waitFor()
      const chosen = await outline(active)
      const idle = await outline(archived)
      if (chosen.style !== "solid" || chosen.width !== "2px") {
        throw new Error(`chosen half outline is ${chosen.style} ${chosen.width}`)
      }
      if (idle.style !== "none") {
        throw new Error(`unselected half outline is ${idle.style} ${idle.width}`)
      }
      return `chosen ${chosen.width} ${chosen.style}, idle ${idle.style}`
    },
  },
]
