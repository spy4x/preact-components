/**
 * The frame `WindowFrame` draws, without its figure and caption: a plain frame, a browser window, a
 * terminal or a phone around the content. Kept apart from `window-frame.tsx` because that module merges its
 * `class` with `cn`, and `ScreenTour` draws the same device in an island that must not carry
 * `tailwind-merge`. Internal: not one of the package's entry points.
 *
 * @module
 */

import type { ComponentChildren, JSX } from "preact"
import { translate, useT } from "./i18n.tsx"
import { SCROLL_FADE, useScrollFade } from "./scroll-fade.ts"

/**
 * Which frame a `WindowFrame` or a `ScreenTour` draws around its content. `plain` is the rounded
 * border and surface alone, the default for product media; `browser` adds a window bar with an
 * address, for when the URL itself matters.
 */
export type WindowFrameVariant = "plain" | "browser" | "terminal" | "phone"

/** Props of {@link FrameChrome}. */
export interface FrameChromeProps {
  /** A plain frame, a browser window, a terminal window or a phone. */
  variant: WindowFrameVariant
  /** The address in the browser's bar, or the terminal's title. The plain frame and the phone show none. */
  title?: string
  children?: ComponentChildren
}

/** The three window buttons, drawn in neutral dots. */
function Dots(): JSX.Element {
  return (
    <span class="flex shrink-0 gap-2">
      <span class="size-3 rounded-full bg-track" />
      <span class="size-3 rounded-full bg-track" />
      <span class="size-3 rounded-full bg-track" />
    </span>
  )
}

/**
 * The browser's and the plain frame's box. Light: a large soft shadow. Dark: a 1 px border with a
 * faint highlight along the top edge. The border is the `--color-border-frame` token, not a `dark:`
 * class, so an app that maps its palette through tokens without the `dark` variant still gets the
 * edge.
 */
const browserFrame = "overflow-hidden rounded-xl border border-frame bg-surface shadow-2xl " +
  "dark:shadow-[inset_0_1px_0_var(--color-border-strong)]"

/*
 * The terminal is dark in both themes: its frame carries the `dark` class, which repaints the theme
 * tokens for its subtree, so it reads the default dark palette's canvas and foreground (about 16:1)
 * whatever the page's theme. Under ink it draws the default dark palette, not ink's.
 */
const terminalFrame =
  "dark overflow-hidden rounded-xl border border-subtle bg-canvas text-foreground shadow-2xl"

/**
 * The phone: a near-black body in both themes, as a real one is, so it never turns into a pale slab
 * on a dark page. Its edge is the frame border, which shows on a dark page only. The bezel is thin;
 * the top one is a little deeper and holds the speaker, so nothing covers the top of the screenshot,
 * where an app keeps its own bar. The screen's corners are the card radius, small enough that a
 * heading or a tab bar at the screenshot's edge stays whole even at 160 px wide; a phone-sized
 * radius cut the first letter off. The screen is at least 9:19: one grid cell holds an invisible 9:19
 * box and the content, so taller content, such as a long screenshot at its own shape, makes the
 * phone taller instead of being cut off. An aspect ratio on the phone itself would not: its
 * `max-w-xs` caps its height through the ratio.
 */
const phoneFrame = "relative mx-auto w-full max-w-xs rounded-2xl border " +
  "border-frame bg-scrim-strong p-1 pt-4 shadow-2xl"

/**
 * The terminal variant of {@link FrameChrome}: dark in every theme, with a named, focusable
 * sideways scroller whose overflowing edges fade out once hydrated (`useScrollFade`). The focus
 * ring sits on a wrapper outside the scroll mask so an active edge fade never erases it.
 */
function TerminalChrome(
  { title, children }: { title?: string; children?: ComponentChildren },
): JSX.Element {
  const translator = useT()
  const fadeRef = useScrollFade()
  return (
    <div class={terminalFrame}>
      <div aria-hidden="true" class="flex items-center gap-4 border-b border-subtle px-4 py-3">
        <Dots />
        <span class="min-w-0 flex-1 truncate text-center text-xs text-muted">{title}</span>
      </div>
      <div class="rounded-b-xl has-[>[role=group]:focus-visible]:ring-2 has-[>[role=group]:focus-visible]:ring-inset has-[>[role=group]:focus-visible]:ring-focus">
        {/* It may overflow sideways, so it is focusable and named for keyboard scrolling. */}
        <div
          ref={fadeRef}
          role="group"
          aria-label={title ?? translate(translator, "FrameChrome.terminal", "Terminal")}
          tabIndex={0}
          class={`overflow-x-auto p-4 font-mono text-sm whitespace-pre focus-visible:outline-hidden ${SCROLL_FADE}`}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

/**
 * Draws the device around `children`. The chrome (the window buttons, the address bar, the speaker)
 * is decorative and hidden from assistive tech; the terminal's output is a named, focusable group
 * because it may scroll sideways, fading whichever edge hides content once hydrated.
 *
 * @param props The variant, the title and the content, see {@link FrameChromeProps}.
 * @returns The device's outer `<div>`.
 */
export function FrameChrome({ variant, title, children }: FrameChromeProps): JSX.Element {
  if (variant === "terminal") return <TerminalChrome title={title}>{children}</TerminalChrome>
  if (variant === "phone") {
    return (
      <div class={phoneFrame}>
        <span
          aria-hidden="true"
          class="absolute start-1/2 top-2 h-1 w-10 -translate-x-1/2 [&:dir(rtl)]:translate-x-1/2 rounded-full bg-track"
        />
        <div class="relative grid grid-cols-1 overflow-hidden rounded-xl bg-surface">
          <div aria-hidden="true" class="invisible aspect-[9/19] [grid-area:1/1]" />
          <div class="[grid-area:1/1]">{children}</div>
        </div>
      </div>
    )
  }
  if (variant === "plain") return <div class={browserFrame}>{children}</div>
  return (
    <div class={browserFrame}>
      <div
        aria-hidden="true"
        class="flex items-center gap-4 border-b border-subtle bg-canvas px-4 py-3"
      >
        <Dots />
        <span class="min-w-0 flex-1 truncate rounded-md bg-surface px-3 py-1 text-center text-xs text-muted">
          {title}
        </span>
      </div>
      <div>{children}</div>
    </div>
  )
}
