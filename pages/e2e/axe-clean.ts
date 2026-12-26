/** An axe check shared by the specs of components drawn on a guide page's demo stage. */
import { AxeBuilder } from "@axe-core/playwright"
import type { ElementHandle, JSHandle, Page } from "playwright-core"

interface SavedAncestor {
  el: HTMLElement
  overflowX: string
  overflowXPriority: string
  overflowY: string
  overflowYPriority: string
  scrollTop: number
  scrollLeft: number
}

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
  const passes = await axeCleanPassesIn(page, selector, extraRules)
  const unmeasured = extraRules.filter((rule) => !passes.some((pass) => pass.id === rule))
  if (unmeasured.length > 0) {
    throw new Error(`axe did not pass ${unmeasured.join(", ")} in ${[selector].flat().join(", ")}`)
  }
  return `${passes.length} rules`
}

/** Parses a CSS alpha token (`0.5`, `.5`, `50%`, `none`) to a number in `[0, ∞)`, defaulting to `0`. */
function parseAlpha(value: string): number {
  if (value.endsWith("%")) {
    const percent = Number(value.slice(0, -1))
    return Number.isFinite(percent) ? percent / 100 : 0
  }
  const ratio = Number(value)
  return Number.isFinite(ratio) ? ratio : 0
}

/**
 * Returns whether a computed `backgroundColor` and `opacity` pair paints a fully opaque surface.
 *
 * Rejects non-numeric or `< 1` `opacity`, empty or `transparent` colors, and colors carrying an
 * alpha below `1` in either legacy comma syntax (`rgba()` / `hsla()`) or CSS Color 4 `/` syntax.
 */
export function isOpaqueSurface(backgroundColor: string, opacity: string): boolean {
  const opacityText = opacity.trim()
  if (opacityText === "") return false
  const elementOpacity = Number(opacityText)
  if (!Number.isFinite(elementOpacity) || elementOpacity < 1) return false
  const color = backgroundColor.trim().toLowerCase()
  if (color === "" || color === "transparent") return false
  const slash = color.match(/\/\s*([^)\s]+)\s*\)$/)
  if (slash) return parseAlpha(slash[1]) >= 1
  const legacy = color.match(/^(?:rgba|hsla)\([^,]+,[^,]+,[^,]+,\s*([^)\s]+)\s*\)$/)
  if (legacy) return parseAlpha(legacy[1]) >= 1
  return true
}

/** Structural view of an axe-core check result used to inspect its message key. */
export interface AxeCheckLike {
  readonly data?: unknown
}

/** Structural view of an axe-core node result across `any`, `all`, and `none` checks. */
export interface AxeNodeLike {
  readonly any: readonly AxeCheckLike[]
  readonly all: readonly AxeCheckLike[]
  readonly none: readonly AxeCheckLike[]
}

/**
 * Returns whether an incomplete `color-contrast` node's string `messageKey` entries are non-empty
 * and exclusively `"elmPartiallyObscured"`.
 */
export function isPartiallyObscuredContrastNode(node: AxeNodeLike): boolean {
  const keys: string[] = []
  for (const check of [...node.any, ...node.all, ...node.none]) {
    const data = check.data
    if (data !== null && typeof data === "object" && "messageKey" in data) {
      if (typeof data.messageKey === "string") keys.push(data.messageKey)
    }
  }
  return keys.length > 0 && keys.every((key) => key === "elmPartiallyObscured")
}

/** Structural view of an axe-core `incomplete` rule entry used for rule-specific checks. */
export interface AxeIncompleteRuleLike {
  readonly id: string
  readonly nodes: readonly { readonly target: readonly unknown[] }[]
}

/**
 * Throws when axe leaves `aria-allowed-role` undecided in `incomplete`, naming each affected
 * target.
 */
export function assertNoIncompleteAllowedRole(
  name: string,
  incomplete: readonly AxeIncompleteRuleLike[],
): void {
  const unsure = incomplete.filter((rule) => rule.id === "aria-allowed-role")
  if (unsure.length === 0) return
  const targets = unsure.flatMap((rule) =>
    rule.nodes.map((node) => node.target.map(String).join(" "))
  )
  throw new Error(
    targets.length > 0
      ? `${name}: axe could not decide aria-allowed-role on ${targets.join(", ")}`
      : `${name}: axe could not decide aria-allowed-role`,
  )
}

/**
 * Checks violations and contrast and returns the passes for per-node assertions.
 * Enabled rules run even when experimental. Only axeCleanIn requires each to have a pass.
 */
export async function axeCleanPassesIn(
  page: Page,
  selector: string | readonly string[],
  enabledRules: readonly string[] = [],
) {
  const selectors = typeof selector === `string` ? [selector] : selector
  if (selectors.length === 0) throw new Error(`axeCleanIn needs at least one selector`)
  const name = selectors.join(`, `)
  // The guide's demo stage draws dots with a gradient, under which axe can read no colour; the
  // guide's own axe spec takes them off the same way.
  await page.addStyleTag({
    content: `[class*="bg-[radial-gradient(var(--color-border-subtle)_1px"] ` +
      `{ background-image: none !important; }`,
  })
  // When every selected element sits inside an opaque modal `<dialog>`, hide `body` during the
  // scan so neither unrelated page cards nor the dialog's own overlapping ancestors trigger
  // axe-core's `elmPartiallyObscuring` across split text nodes. Temporarily clear `overflow` on
  // hidden scrolling ancestors so axe-core does not attach the modal to a hidden container's
  // unbuilt subgrid (which fails in `getRectStack` on `undefined.getCellFromPoint`), then restore
  // their `overflow` and scroll offsets afterward.
  const modalSurfaces = await page.evaluate((list) => {
    const matched = list.flatMap((sel) => [...document.querySelectorAll(sel)])
    if (matched.length === 0) return null
    const dialogs = new Set<Element>()
    for (const el of matched) {
      const dialog = el.closest("dialog:modal")
      if (!dialog) return null
      dialogs.add(dialog)
    }
    return [...dialogs].map((dialog) => {
      const style = getComputedStyle(dialog)
      return { backgroundColor: style.backgroundColor, opacity: style.opacity }
    })
  }, [...selectors])
  const isolateModal = modalSurfaces !== null &&
    modalSurfaces.every(({ backgroundColor, opacity }) => isOpaqueSurface(backgroundColor, opacity))
  let modalStyle: ElementHandle<Node> | null = null
  let modalState: JSHandle<SavedAncestor[]> | null = null
  let builder = new AxeBuilder({ page }).options({
    rules: Object.fromEntries(enabledRules.map((rule) => [rule, { enabled: true }])),
  })
  for (const one of selectors) builder = builder.include(one)
  let result
  try {
    if (isolateModal) {
      // Collect and record every scrolling ancestor before mutating any element's `overflow`, so
      // changing a child's `overflow` cannot clamp an outer ancestor's saved scroll offset.
      modalState = await page.evaluateHandle((list): SavedAncestor[] => {
        const saved: SavedAncestor[] = []
        const seen = new Set<Element>()
        for (const sel of list) {
          for (const el of document.querySelectorAll(sel)) {
            let cur = el.closest("dialog:modal")?.parentElement ?? null
            while (cur && cur !== document.documentElement) {
              if (cur instanceof HTMLElement && !seen.has(cur) && !cur.closest("dialog:modal")) {
                seen.add(cur)
                const style = getComputedStyle(cur)
                const overflowsX = cur.scrollWidth > cur.clientWidth &&
                  (style.overflowX === "auto" || style.overflowX === "scroll")
                const overflowsY = cur.scrollHeight > cur.clientHeight &&
                  (style.overflowY === "auto" || style.overflowY === "scroll")
                if (overflowsX || overflowsY) {
                  saved.push({
                    el: cur,
                    overflowX: cur.style.getPropertyValue("overflow-x"),
                    overflowXPriority: cur.style.getPropertyPriority("overflow-x"),
                    overflowY: cur.style.getPropertyValue("overflow-y"),
                    overflowYPriority: cur.style.getPropertyPriority("overflow-y"),
                    scrollTop: cur.scrollTop,
                    scrollLeft: cur.scrollLeft,
                  })
                }
              }
              cur = cur.parentElement
            }
          }
        }
        for (const item of saved) {
          item.el.style.setProperty("overflow", "visible", "important")
        }
        return saved
      }, [...selectors])
      modalStyle = await page.addStyleTag({
        content: "body { visibility: hidden !important; } " +
          "dialog:modal { visibility: visible !important; }",
      })
    }
    result = await builder.analyze()
  } finally {
    await modalStyle?.evaluate((el) => el.parentNode?.removeChild(el))
    if (modalState) {
      try {
        await modalState.evaluate((saved) => {
          // Restore `overflow` everywhere before restoring scroll offsets, so scroll positions are
          // applied against the original scroll containers.
          for (const item of saved) {
            if (item.overflowX === "") item.el.style.removeProperty("overflow-x")
            else item.el.style.setProperty("overflow-x", item.overflowX, item.overflowXPriority)
            if (item.overflowY === "") item.el.style.removeProperty("overflow-y")
            else item.el.style.setProperty("overflow-y", item.overflowY, item.overflowYPriority)
          }
          for (const item of saved) {
            if (item.scrollTop !== 0 || item.scrollLeft !== 0) {
              item.el.scrollTo({
                top: item.scrollTop,
                left: item.scrollLeft,
                behavior: "instant",
              })
            }
          }
        })
      } finally {
        await modalState.dispose()
      }
    }
  }
  const { violations, passes, incomplete } = result
  if (violations.length > 0) {
    throw new Error(
      `${name}: ` +
        violations.map(({ id, help, nodes }) =>
          `${id}: ${help} (${nodes.length}): ` +
          nodes.map(({ target, any }) =>
            `${target.join(" ")} ${any[0]?.data?.contrastRatio ?? ""}`.trim()
          ).join(", ")
        ).join("; "),
    )
  }
  assertNoIncompleteAllowedRole(name, incomplete)
  const unsure = incomplete.filter((rule) => rule.id === "color-contrast")
  if (unsure.length > 0) {
    // Nodes clipped across an overflowing `overflow: auto|scroll` container's edge are reported as
    // `incomplete` by axe-core (`elmPartiallyObscured` against a sibling footer or the scroll
    // box edge); keep throwing for every other message key and every unclipped node.
    const unsureNodes = unsure.flatMap((rule) => rule.nodes)
    const nonObscured = unsureNodes
      .filter((node) => !isPartiallyObscuredContrastNode(node))
      .map((node) => node.target.map(String))
    if (nonObscured.length > 0) {
      throw new Error(
        `${name}: axe could not decide colour contrast on ` +
          `${nonObscured.map((target) => target.join(" ")).join(", ")}`,
      )
    }
    const targets = unsureNodes.map((node) => node.target.map(String))
    const unclipped = await page.evaluate((list) => {
      const isScroll = (value: string) => value === "auto" || value === "scroll"
      const isClippedByScroller = (el: Element): boolean => {
        const elPos = getComputedStyle(el).position
        if (elPos === "fixed") return false
        let needsPositionedAncestor = elPos === "absolute"
        const rect = el.getBoundingClientRect()
        for (let p = el.parentElement; p; p = p.parentElement) {
          const style = getComputedStyle(p)
          const pos = style.position
          if (needsPositionedAncestor) {
            if (pos === "static") continue
            needsPositionedAncestor = false
          }
          const scrollsY = isScroll(style.overflowY) && p.scrollHeight > p.clientHeight
          const scrollsX = isScroll(style.overflowX) && p.scrollWidth > p.clientWidth
          if (scrollsY || scrollsX) {
            const box = p.getBoundingClientRect()
            if (scrollsY && (rect.bottom > box.bottom || rect.top < box.top)) return true
            if (scrollsX && (rect.right > box.right || rect.left < box.left)) return true
          }
          if (pos === "fixed") return false
          if (pos === "absolute") needsPositionedAncestor = true
        }
        return false
      }
      return list.filter((sel) => {
        if (sel.length !== 1) return true
        const el = document.querySelector(sel[0])
        return !el || !isClippedByScroller(el)
      })
    }, targets)
    if (unclipped.length > 0) {
      throw new Error(
        `${name}: axe could not decide colour contrast on ` +
          `${unclipped.map((target) => target.join(" ")).join(", ")}`,
      )
    }
  }
  if (!passes.some((rule) => rule.id === "color-contrast")) {
    throw new Error(`axe did not measure colour contrast in ${name}`)
  }
  return passes
}
