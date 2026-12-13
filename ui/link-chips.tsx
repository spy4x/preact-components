import { cn } from "@spy4x/preact-cn"
import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { badgeClasses } from "./badge.tsx"
import { enhanceLinkChips } from "./link-chips-scroll.tsx"
import { CHIP, CHIP_UNPRESSED } from "./plain-classes.ts"

/** One chip of a {@link LinkChips} row: a link, with an optional count after its label. */
export interface LinkChipOption {
  /** Where the chip leads, such as a topic's own page or a `?topic=` URL. Rendered as given. */
  href: string
  /** The chip's visible text, in the caller's case. */
  label: string
  /** Shown after the label, muted, with tabular figures. `0` is shown; left out, no number. */
  count?: number
  /** The page this chip leads to is the one shown. */
  current?: boolean
}

/** Props of {@link LinkChips}. */
export interface LinkChipsProps {
  options: LinkChipOption[]
  /** Accessible name of the `<nav>`, such as `"Topics"`. Required: only the caller knows it. */
  ariaLabel: string
  /**
   * Visually hidden text after a count, chosen from the number, such as
   * `(n) => n === 1 ? " post" : " posts"`, so a screen reader says "AI and MCP 9 posts".
   */
  countUnit?: (count: number) => string
  class?: string
}

/**
 * The row: one line below 640 px that scrolls sideways inside itself, its inline-end edge faded by
 * a mask that flips under right-to-left, with `pe-12` / `scroll-pe-12` (3 rem) past the 2 rem fade
 * so the last chip and every focused chip's 4 px focus ring sit wholly clear of the fade even when
 * a browser floors fractional RTL `scrollLeft`; from 640 px it wraps, unfaded. The vertical padding
 * and the start padding (pulled back by a negative margin, so the chips stay aligned) keep the
 * focus ring clear of the scroller's clip. `relative` keeps the hidden units (`sr-only`, absolutely
 * positioned) inside the scroller, so they never widen the page.
 */
const row =
  "relative flex flex-nowrap gap-2 overflow-x-auto -my-1 py-1 -ms-1 ps-1 pe-12 scroll-ps-1 scroll-pe-12 max-sm:ltr:[mask-image:linear-gradient(to_left,transparent,#000_2rem)] max-sm:rtl:[mask-image:linear-gradient(to_right,transparent,#000_2rem)] sm:flex-wrap sm:overflow-visible sm:pe-0"

/**
 * A row of chips that are links, for a filter a server renders, such as a blog index's topics: it
 * works as plain links without JavaScript, and progressively enhances scrolling once scripts run.
 *
 * The row is a `<nav>` named by `ariaLabel`, each chip an `<a>` in a list. The current chip carries
 * `aria-current="page"`, `ToggleChips`' pressed fill and the semibold weight, so it is marked by
 * more than colour; every other chip carries `aria-current="false"`, so a renderer that marks a
 * link to the current URL on its own cannot mark it too, and looks like an unpressed `ToggleChips`
 * chip. A count follows the label in tabular figures, then the hidden `countUnit` text. Chips are
 * 44 px tall on a phone, where the row scrolls sideways inside itself instead of the page. When
 * hydrated (or paired with `LinkChipsScroll` / `enhanceLinkChips` from
 * `@spy4x/preact-ui/link-chips-scroll` on a server-rendered page), keyboard Tab onto a partly
 * hidden chip scrolls it clear of the fade and focus-ring padding, and an off-screen current chip
 * scrolls into view on load.
 */
export function LinkChips(props: LinkChipsProps): JSX.Element {
  const { options, ariaLabel, countUnit, class: className } = props
  const navRef = useRef<HTMLElement>(null)
  const currentHref = options.find((option) => option.current === true)?.href
  useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    return enhanceLinkChips(nav)
  }, [currentHref])
  return (
    <nav ref={navRef} aria-label={ariaLabel} class={cn("min-w-0", className)}>
      <ul data-link-chips="" class={row}>
        {options.map((option) => {
          const current = option.current === true
          const { count } = option
          const hasCount = typeof count === "number"
          return (
            <li key={option.href} class="flex shrink-0">
              <a
                href={option.href}
                aria-current={current ? "page" : "false"}
                class={badgeClasses(
                  current ? "primary" : "neutral",
                  current ? "filled" : "outline",
                  cn(CHIP, current ? "font-semibold" : CHIP_UNPRESSED),
                )}
              >
                {option.label}
                {hasCount && " "}
                {hasCount && (
                  <span class={cn("tabular-nums", !current && "text-muted")}>{count}</span>
                )}
                {hasCount && countUnit && <span class="sr-only">{countUnit(count)}</span>}
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
