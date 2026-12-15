import { AxeBuilder } from "@axe-core/playwright"
import type { Spec } from "../runner.ts"

const SWITCH = `#demo-PricingTable fieldset:has([data-pricing-interval])`

/** Spec proving `PricingTable`'s billing switch nests its inner option radius inside its outer box (#1800). */
export const specs: readonly Spec[] = [
  {
    name: "PricingTable: the billing switch's outer radius equals its inner option radius plus " +
      "padding, and it passes axe",
    pageId: "ui",
    run: async (page) => {
      const fieldset = page.locator(SWITCH)
      await fieldset.scrollIntoViewIfNeeded()
      const geometry = await fieldset.evaluate((element) => {
        const frame = element.querySelector<HTMLElement>(":scope > div")
        const labels = [...element.querySelectorAll<HTMLElement>("label")]
        if (!frame || labels.length < 2) {
          throw new Error("the PricingTable billing switch is missing its frame or options")
        }
        const frameStyle = getComputedStyle(frame)
        const outerRadius = parseFloat(frameStyle.borderTopLeftRadius)
        const padding = parseFloat(frameStyle.paddingTop)
        const innerRadii = labels.map((label) =>
          parseFloat(getComputedStyle(label).borderTopLeftRadius)
        )
        return { outerRadius, padding, innerRadii }
      })
      const evidence = `outer ${geometry.outerRadius} px, padding ${geometry.padding} px, ` +
        `inner [${geometry.innerRadii.join(", ")}] px`
      if (geometry.innerRadii.some((radius) => radius <= 0)) {
        throw new Error(`inner options must be rounded: ${evidence}`)
      }
      if (
        geometry.innerRadii.some(
          (radius) => Math.abs(geometry.outerRadius - (radius + geometry.padding)) > 0.5,
        )
      ) {
        throw new Error(`outer radius does not equal inner radius + padding: ${evidence}`)
      }
      const { violations } = await new AxeBuilder({ page }).include(SWITCH).analyze()
      if (violations.length > 0) {
        throw new Error(violations.map((v) => `${v.id}: ${v.help}`).join("; "))
      }
      return evidence
    },
  },
]
