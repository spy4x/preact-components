/** An axe check shared by the specs of components drawn on a guide page's demo stage. */
import { AxeBuilder } from "@axe-core/playwright"
import type { Page } from "playwright-core"

/**
 * Throws when axe finds a violation in the selected areas, or could not or did not measure their
 * contrast.
 *
 * @param page The page.
 * @param selector One CSS selector, or several scanned in one run.
 * @param extraRules Rules axe leaves off by default, such as `target-size`, to run and see pass.
 */
export async function axeCleanIn(
  page: Page,
  selector: string | readonly string[],
  extraRules: readonly string[] = [],
): Promise<string> {
  const selectors = typeof selector === `string` ? [selector] : selector
  if (selectors.length === 0) throw new Error(`axeCleanIn needs at least one selector`)
  const name = selectors.join(`, `)
  // The guide's demo stage draws dots with a gradient, under which axe can read no colour; the
  // guide's own axe spec takes them off the same way.
  await page.addStyleTag({
    content: `[class*="bg-[radial-gradient(var(--color-border-subtle)_1px"] ` +
      `{ background-image: none !important; }`,
  })
  let builder = new AxeBuilder({ page }).options({
    rules: Object.fromEntries(extraRules.map((rule) => [rule, { enabled: true }])),
  })
  for (const one of selectors) builder = builder.include(one)
  const { violations, passes, incomplete } = await builder.analyze()
  if (violations.length > 0) {
    throw new Error(
      `${name}: ` +
        violations.map((rule) => `${rule.id}: ${rule.help} (${rule.nodes.length})`).join("; "),
    )
  }
  const unsure = incomplete.filter((rule) => rule.id === "color-contrast")
  if (unsure.length > 0) {
    throw new Error(
      `${name}: axe could not decide colour contrast on ` +
        `${unsure[0].nodes.map((node) => node.target.join(" ")).join(", ")}`,
    )
  }
  if (!passes.some((rule) => rule.id === "color-contrast")) {
    throw new Error(`axe did not measure colour contrast in ${name}`)
  }
  const unmeasured = extraRules.filter((rule) => !passes.some((pass) => pass.id === rule))
  if (unmeasured.length > 0) throw new Error(`axe did not pass ${unmeasured.join(`, `)} in ${name}`)
  return `${passes.length} rules`
}
