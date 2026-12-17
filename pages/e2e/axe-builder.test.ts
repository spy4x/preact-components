/**
 * Fails when a spec under `pages/e2e` scans with axe directly instead of through `axeCleanIn`
 * (`axe-clean.ts`), which also fails when axe could not or did not measure colour contrast.
 */
import { assertEquals } from "@std/assert"
import { join, relative } from "@std/path"

/** Files that may build their own axe scan: the helper itself and the whole-page guide scan. */
const ALLOWED = new Set([`axe-clean.ts`, `ui-guide.spec.ts`])

/**
 * Direct scans written before this guard, per file, until later steps of #1924 move them onto
 * `axeCleanIn`. A file's count must match exactly, so a move lowers it and the list only shrinks.
 */
const LEGACY: Readonly<Record<string, number>> = {
  // Zoom-out span: axe cannot decide its contrast, the minus sign is "only non-text characters".
  "map.spec.ts": 1,
  // Two stay for a reason: the whole-page scan that needs the `region` rule, which runs only over
  // a whole page, and the one-rule `target-size` scan of a half-covered link. The third is the
  // UnsentChangesDialog scan while sending, where axe cannot decide the text's contrast.
  "system.spec.ts": 3,
  "ui/command-palette.spec.ts": 8,
  "ui/confirm-dialog.spec.ts": 2,
  "ui/dashboard.spec.ts": 1,
  "ui/dropdown.spec.ts": 1,
  "ui/error-summary.spec.ts": 1,
  "ui/feedback.spec.ts": 1,
  "ui/field.spec.ts": 1,
  "ui/help-popover.spec.ts": 1,
  "ui/image-gallery.spec.ts": 1,
  "ui/keyshortcuts.spec.ts": 1,
  "ui/language-picker.spec.ts": 1,
  "ui/lightbox.spec.ts": 1,
  "ui/marketing-blocks.spec.ts": 1,
  "ui/notice.spec.ts": 1,
  "ui/page-header.spec.ts": 1,
  "ui/password-input.spec.ts": 1,
  "ui/plan-card.spec.ts": 1,
  "ui/pricing-table.spec.ts": 1,
  "ui/quick-add.spec.ts": 1,
  "ui/removal.spec.ts": 1,
  "ui/resend-button.spec.ts": 1,
  "ui/shared.ts": 2,
  "ui/site-search.spec.ts": 1,
  "ui/tabs-and-table.spec.ts": 1,
  "ui/tabs.spec.ts": 1,
  "ui/turnstile.spec.ts": 1,
  "ui/unsaved-guard.spec.ts": 1,
  "ui/video.spec.ts": 3,
}

/**
 * Lists each file whose count of direct axe scans breaks the rule: any in a file neither allowed
 * nor legacy, or a legacy file whose count moved.
 *
 * @param counts Direct scans per file, by path relative to `pages/e2e`.
 * @param allowed Files that may scan directly.
 * @param legacy The known count per legacy file.
 */
function directScanProblems(
  counts: Readonly<Record<string, number>>,
  allowed: ReadonlySet<string>,
  legacy: Readonly<Record<string, number>>,
): string[] {
  const problems: string[] = []
  const files = new Set([...Object.keys(counts), ...Object.keys(legacy)])
  for (const file of [...files].sort()) {
    if (allowed.has(file)) continue
    const found = counts[file] ?? 0
    const known = legacy[file] ?? 0
    if (found > known) {
      problems.push(
        `${file}: ${found} direct \`new AxeBuilder\` call(s), ${known} allowed; ` +
          `scan with \`axeCleanIn\` from \`axe-clean.ts\` instead`,
      )
    } else if (found < known) {
      problems.push(`${file}: ${found} direct call(s), LEGACY says ${known}; lower it there`)
    }
  }
  return problems
}

/** Counts `new AxeBuilder` per non-test `.ts` file under `root`, by path relative to it. */
async function countDirectScans(root: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  const walk = async (dir: string) => {
    for await (const entry of Deno.readDir(dir)) {
      const path = join(dir, entry.name)
      if (entry.isDirectory) await walk(path)
      else if (entry.name.endsWith(`.ts`) && !entry.name.endsWith(`.test.ts`)) {
        const found = (await Deno.readTextFile(path)).match(/new AxeBuilder\b/g)?.length ?? 0
        if (found > 0) counts[relative(root, path).replaceAll(`\\`, `/`)] = found
      }
    }
  }
  await walk(root)
  return counts
}

Deno.test(`no spec under pages/e2e scans with axe outside axeCleanIn`, async () => {
  const counts = await countDirectScans(import.meta.dirname!)
  assertEquals(directScanProblems(counts, ALLOWED, LEGACY), [])
})

Deno.test(`a new direct scan in a component spec fails`, () => {
  assertEquals(directScanProblems({ "ui/button.spec.ts": 1 }, ALLOWED, {}), [
    "ui/button.spec.ts: 1 direct `new AxeBuilder` call(s), 0 allowed; " +
    "scan with `axeCleanIn` from `axe-clean.ts` instead",
  ])
})

Deno.test(`one more direct scan in a legacy file fails`, () => {
  assertEquals(directScanProblems({ "ui/tabs.spec.ts": 2 }, ALLOWED, { "ui/tabs.spec.ts": 1 }), [
    "ui/tabs.spec.ts: 2 direct `new AxeBuilder` call(s), 1 allowed; " +
    "scan with `axeCleanIn` from `axe-clean.ts` instead",
  ])
})

Deno.test(`a legacy file that lost its direct scans asks to lower its count`, () => {
  assertEquals(directScanProblems({}, ALLOWED, { "ui/tabs.spec.ts": 1 }), [
    "ui/tabs.spec.ts: 0 direct call(s), LEGACY says 1; lower it there",
  ])
})

Deno.test(`the helper and the guide's page scan may scan directly`, () => {
  assertEquals(
    directScanProblems({ "axe-clean.ts": 1, "ui-guide.spec.ts": 4 }, ALLOWED, {}),
    [],
  )
})
