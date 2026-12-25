import { AxeBuilder } from "@axe-core/playwright"
import type { Spec } from "../runner.ts"

export const specs: readonly Spec[] = [
  {
    name: "ErrorSummary with selectTextareaLine: a row's button selects its line in the textarea " +
      "and scrolls it into view, the panel passes axe, and the status line says the count, then " +
      '"No problems left." once the last problem is fixed',
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-ErrorSummary")
      const draft = card.locator(`[data-e2e="error-summary-draft"]`)
      const panel = card.locator(`[data-e2e="error-summary"]`)
      const status = card.locator(`[data-e2e="error-summary-status"]`)
      await card.getByRole("region", { name: "2 problems in this post" }).waitFor()
      await status.filter({ hasText: /^2 problems$/ }).waitFor()
      const { violations } = await new AxeBuilder({ page })
        .include(`[data-e2e="error-summary"]`).analyze()
      if (violations.length > 0) {
        throw new Error(violations.map((v) => `${v.id}: ${v.help}`).join("; "))
      }
      await panel.getByRole("button", { name: "Line 5", exact: true }).click()
      await draft.and(page.locator(":focus")).waitFor()
      const first = await draft.evaluate((el: HTMLTextAreaElement) =>
        el.value.slice(el.selectionStart, el.selectionEnd)
      )
      if (first !== "<CostCalc users={500} />") {
        throw new Error(`Line 5 selected ${JSON.stringify(first)}`)
      }
      // Two words cannot fit together, but break-all can fill the remaining space.
      await draft.fill(`${"abcdefg ".repeat(60)}\n<Bad />\n${"x\n".repeat(100)}`)
      for (const mode of ["normal", "off", "break-all"]) {
        await draft.evaluate((el: HTMLTextAreaElement, mode) => {
          el.wrap = mode === "off" ? "off" : "soft"
          el.style.cssText = "font:16px/20px monospace;width:12ch;box-sizing:content-box;" +
            "padding:0;word-break:" + (mode === "break-all" ? mode : "normal")
        }, mode)
        await panel.getByRole("button", { name: "Line 2", exact: true }).click()
        await draft.and(page.locator(":focus")).waitFor()
        const row = await draft.evaluate((el: HTMLTextAreaElement) => ({
          text: el.value.slice(el.selectionStart, el.selectionEnd),
          // The textarea itself measures every wrap. After the target come 100 short
          // rows and the empty row after the last newline.
          expected: Math.max(0, el.scrollHeight - 101 * 20 - el.clientHeight / 2),
          actual: el.scrollTop,
        }))
        if (row.text !== "<Bad />" || Math.abs(row.actual - row.expected) > 1) {
          throw new Error(`Line 2 with ${mode} wrapping: ${JSON.stringify(row)}`)
        }
      }
      await draft.fill("# Pricing, explained\n\n<Chart year={2026} />\n")
      await panel.waitFor({ state: "detached" })
      await status.filter({ hasText: /^No problems left\.$/ }).waitFor()
    },
  },
  ...([390, 1280] as const).map((width): Spec => ({
    name: `ErrorSummary at ${width} px: the messages after "Line 5" and "Line 11" start on one ` +
      `edge, beside their buttons`,
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width, height: 900 })
      const panel = page.locator(`#demo-ErrorSummary [data-e2e="error-summary"]`)
      const rows = panel.getByRole("listitem")
      await rows.filter({ hasText: "Line 11" }).waitFor()
      const edges = await rows.evaluateAll((items) =>
        items.map((item) => ({
          button: item.querySelector("button")!.getBoundingClientRect().right,
          message: item.lastElementChild!.getBoundingClientRect().left,
        }))
      )
      if (edges.length !== 2) throw new Error(`expected 2 rows, found ${edges.length}`)
      const starts = edges.map(({ message }) => message)
      if (starts[0] !== starts[1]) throw new Error(`the messages start at ${starts.join(" and ")}`)
      const beside = edges.every(({ button, message }) => message > button)
      if (!beside) throw new Error(`a message is not beside its button: ${JSON.stringify(edges)}`)
      return `both messages start at x = ${starts[0]}`
    },
  })),
]
