import { cn } from "@spy4x/preact-cn"
import type { ComponentChildren, JSX } from "preact"
import { useCallback, useLayoutEffect, useRef } from "preact/hooks"
import { inlineStep, isRightToLeft } from "./direction.ts"
import { KeyTooltip } from "./key-tooltip.tsx"
import { revealInRow } from "./reveal-in-row.ts"
import { SCROLL_FADE, useScrollFade } from "./scroll-fade.ts"
import {
  ariaKeyShortcuts,
  type HotkeyBinding,
  hotkeyClickBinding,
  useApplePlatform,
  useHotkeys,
} from "./hotkeys.ts"
import type { KbdLabels } from "./kbd-keys.tsx"

/** One tab and the panel it controls. */
export interface TabItem {
  /**
   * Stable identity of the tab, unique in the document.
   *
   * Every ARIA id in the markup is derived from it — `${id}-tab` on the button, `${id}-panel`
   * on the panel — so the pairing is deterministic without the component generating an id.
   */
  id: string
  /** Tab label. */
  label: ComponentChildren
  /** Panel content. Whether it is in the DOM depends on {@link TabsProps.lazy}. */
  content?: ComponentChildren
  /** Disabled tabs are not clickable, not focusable and skipped by arrow navigation. */
  disabled?: boolean
  /**
   * A combination such as `"1"` or `"alt+2"`, written the way `useHotkeys` takes it. Pressing it
   * selects the tab, as a click does, while the tab list is shown and the tab is enabled. A plain key
   * typed in a text field does nothing, but a combination holding Control, Command or `mod` fires
   * there too, except the field's own editing chords (`mod+a`, `mod+c`, `mod+v`, `mod+x`, `mod+z`,
   * `mod+y`). It also sets `aria-keyshortcuts` on the tab.
   */
  hotkey?: string
}

export interface TabsProps {
  /** Tabs in render order. Ids must be unique in the document. */
  tabs: readonly TabItem[]
  /** `id` of the selected tab. The component renders it and never changes it. */
  active: string
  /** Called with the `id` of the tab the user asked for; persistence and routing belong to the caller. */
  onChange: (id: string) => void
  /**
   * `true` renders only the active panel and drops `aria-controls` from the inactive tabs;
   * `false` (default) renders every panel, `hidden`, so each `aria-controls` resolves.
   */
  lazy?: boolean
  /** Accessible name for the tablist, applied as `aria-label`. */
  label?: string
  /** Extra utilities for the root container. */
  class?: string
  /**
   * `true` keeps the tabs on one line that scrolls sideways inside itself, for a narrow screen
   * where wrapping would push the panel down. The row keeps room for the focus ring of the first
   * and last tab and fades out the edge that hides tabs. `false` (default) wraps the tabs onto a
   * second line instead.
   */
  scroll?: boolean
  /**
   * Extra utilities for the tablist. A row that scrolls sideways (`scroll`, or a caller's own
   * `flex-nowrap overflow-x-auto`) centres the selected tab on the first render, whenever
   * `active` changes and when the row resizes, unless it already shows clear of the row's edges.
   */
  listClass?: string
  /** Extra utilities for every tab button. */
  tabClass?: string
  /** Extra utilities for every panel. */
  panelClass?: string
  /** Sets `data-e2e` on every tab button, for end-to-end selectors. */
  tabDataE2E?: string
  /**
   * Show a tab's `hotkey` in a tooltip on hover or keyboard focus. Defaults to `true`.
   * The tooltip stays hidden where the main pointer is coarse, such as a phone.
   */
  hotkeyHint?: boolean
  /** The words the hints show for a key; see `KBD_LABELS`. */
  kbdLabels?: Partial<KbdLabels>
}

const listBase = "flex gap-1"
/**
 * `flex-wrap`: by default a row of tabs wider than its container, on a phone, wraps onto a second
 * row rather than running past the page edge, so every tab stays in view.
 */
const listEdge = "flex-wrap border-b border-subtle"

/**
 * The tablist with `scroll`: one line that scrolls sideways. A scroll container clips at its
 * padding box, so `p-1` leaves the 4px of the focus ring (2px ring, 2px offset) around every tab.
 * `pe-2` doubles it at the inline end: a right-to-left row's furthest scroll is rounded to a whole
 * pixel, which in Chromium cut up to a pixel off the last tab's ring. `pb-2` adds the pixel the
 * tab's underline hangs below the row (`-mb-px`), and `-mb-2` gives that bottom padding back, so
 * the rule on {@link scrollRule} meets the underline as in a wrapping row. `scroll-px-8` makes
 * keyboard focus scroll a tab clear of the 2 rem edge fade. The scrollbar is hidden: a classic
 * desktop one would sit between the underline and the rule, and the edge fades already show that
 * the row scrolls; keys, a trackpad and Shift with the wheel still scroll it. Lift the mask while
 * a shortcut is visible, or it clips the hint above the row.
 */
const listScroll =
  "flex-nowrap overflow-x-auto [scrollbar-width:none] p-1 pe-2 pb-2 -mb-2 scroll-px-8 pointer-fine:has-[[role=tooltip]:not([hidden])]:data-[fade]:[mask-image:none]"

/** The rule under a scrolling tab row, on a wrapper outside the box that clips. */
const scrollRule = "border-b border-subtle"

const tabBase =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap px-3 py-2 text-sm font-medium transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50"

const tabEdge = "border-b-2 -mb-px"

const tabSelected = "border-selected text-selected"

const tabIdle = "border-transparent text-muted hover:border-control hover:text-foreground"

/**
 * A panel is a Tab stop (`tabindex="0"`), as the ARIA tabs pattern asks when a panel may start with
 * no focusable element of its own, so it draws a 2px inset focus ring of `--color-ring`
 * (`ring-focus`) when a keyboard lands on it. Inset keeps the ring inside the panel's box, `mt-2`
 * clears the tab row's border and active underline, and `p-2` keeps space around the panel content
 * inside the ring while preserving the 16px vertical rhythm below the tab row. The browser's own
 * outline is hidden because the ring replaces it.
 */
const panelBase =
  "mt-2 rounded-md p-2 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"

/** `id` of the tab button controlling panel `tabId`. */
function tabElementId(tabId: string): string {
  return `${tabId}-tab`
}

/** `id` of the panel controlled by tab button `tabId`. */
function panelElementId(tabId: string): string {
  return `${tabId}-panel`
}

/** Scrolls `list` sideways so its selected tab shows clear of the edge fades. */
function revealSelected(list: HTMLElement): void {
  const tab = list.querySelector<HTMLElement>(`[role="tab"][aria-selected="true"]`)
  if (tab) revealInRow(list, tab)
}

/**
 * Resolve the tab index that gets `tabindex="0"`, the rest being `-1`.
 *
 * The active tab owns the single tab stop. When `active` matches no tab — a stale value the
 * caller handed over — the first enabled tab takes it instead, so the tablist never drops out
 * of the focus order with every tab at `-1`.
 *
 * @param flags One entry per tab: `true` when that tab is disabled.
 * @param activeIndex Index of the tab matching `active`, or `-1`.
 * @returns Index of the tab that carries `tabindex="0"`.
 */
function rovingIndex(flags: readonly boolean[], activeIndex: number): number {
  if (activeIndex >= 0 && !flags[activeIndex]) return activeIndex
  const firstEnabled = flags.indexOf(false)
  return firstEnabled === -1 ? 0 : firstEnabled
}

/**
 * Index the tablist should move focus to for `key`, given the tab currently focused.
 *
 * Pure and exported so the keyboard map is unit-testable: the DOM wiring that calls it can only
 * be checked in a real browser, this decision table cannot. Focus wraps around both ends, and a
 * disabled tab is skipped rather than landed on. `Home`/`End` answer the first/last *enabled* tab;
 * only Left/Right step, so Up/Down stay with the page and its panels. In a right-to-left tablist,
 * where the first tab is on the right, Left steps to the next tab and Right to the previous one.
 *
 * @param key Value of `KeyboardEvent.key`.
 * @param current Index of the tab that has focus; out-of-range values wrap.
 * @param count Number of tabs in the tablist.
 * @param disabled One entry per tab: `true` when that tab is disabled.
 * @param rtl Whether the tablist lays out right to left. Defaults to `false`.
 * @returns Index to focus, or `undefined` when the key is not one this tablist owns — which
 * includes "the tablist has no tabs" and "every tab is disabled".
 */
export function nextTabIndex(
  key: string,
  current: number,
  count: number,
  disabled: readonly boolean[] = [],
  rtl = false,
): number | undefined {
  if (count <= 0) return undefined

  const flags = Array.from({ length: count }, (_, index) => disabled[index] ?? false)

  if (key === "Home") {
    const firstEnabled = flags.indexOf(false)
    return firstEnabled === -1 ? undefined : firstEnabled
  }
  if (key === "End") {
    const lastEnabled = flags.lastIndexOf(false)
    return lastEnabled === -1 ? undefined : lastEnabled
  }

  const step = inlineStep(key, rtl)
  if (step === 0) return undefined

  // Walk one tab at a time, wrapping past both ends, until an enabled tab comes back around.
  for (let offset = 1; offset <= count; offset++) {
    const index = (((current + step * offset) % count) + count) % count
    if (!flags[index]) return index
  }
  return undefined
}

/**
 * Controlled tabbed interface: a tablist plus one panel per tab.
 *
 * The caller owns the selected tab — `active` in, `onChange` out — so the component holds no
 * active state and is a pure function of its props. It is not a router and not URL-aware: wire
 * `active`/`onChange` to whatever state the app uses.
 *
 * Every panel is rendered and the inactive ones carry `hidden` by default, because a tab that
 * points at a panel which is not in the document is a broken `aria-controls`, and the panels of
 * a hidden tab also disappear from the accessibility tree and from a crawler's view of the page.
 * `lazy` trades that for payload: only the active panel is rendered, and the inactive tabs drop
 * `aria-controls` instead of pointing at an element that does not exist.
 *
 * Ids are never generated. Each `TabItem.id` yields `${id}-tab` and `${id}-panel`, so the
 * `aria-controls`/`aria-labelledby` pairing is deterministic and the caller keeps ownership of
 * document-wide uniqueness.
 *
 * Details the markup follows: the active tab carries `tabindex="0"` and the rest `-1` (roving),
 * selection follows focus on arrow keys, panels are `tabindex="0"` so a long panel is reachable
 * by keyboard, and `hidden` is set as both an attribute and a utility so a `display` utility in
 * `panelClass` cannot resurrect a hidden panel.
 *
 * A tab with a `hotkey` is selected by its key through `clickByHotkey`, so the press does what a
 * click on the tab does, and nothing while the tab list is hidden or the tab is disabled.
 */
export function Tabs(
  {
    tabs,
    active,
    onChange,
    lazy = false,
    scroll = false,
    label,
    class: className,
    listClass,
    tabClass,
    panelClass,
    tabDataE2E,
    hotkeyHint = true,
    kbdLabels,
  }: TabsProps,
): JSX.Element {
  const listRef = useRef<HTMLDivElement | null>(null)
  const fadeRef = useScrollFade()
  const setList = useCallback((list: HTMLDivElement | null) => {
    listRef.current = list
    fadeRef(scroll ? list : null)
  }, [scroll, fadeRef])
  const apple = useApplePlatform()
  useHotkeys(
    tabs.flatMap((tab): HotkeyBinding[] =>
      tab.hotkey === undefined || tab.disabled === true ? [] : [
        hotkeyClickBinding(tab.hotkey, () => document.getElementById(tabElementId(tab.id))),
      ]
    ),
  )
  const activeIndex = tabs.findIndex((tab) => tab.id === active)
  const flags = tabs.map((tab) => tab.disabled === true)
  const focusIndex = rovingIndex(flags, activeIndex)

  // A link or a reload can open the page on a tab far along a row that scrolls sideways; without
  // this the row starts at its first tab and the selected one sits out of sight.
  useLayoutEffect(() => {
    if (listRef.current) revealSelected(listRef.current)
  }, [active, scroll])

  // Narrowing the viewport or rotating a phone can hide the selected tab while `active` stays the
  // same, so re-reveal it whenever the row's width changes without moving focus or the page.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list || typeof ResizeObserver === "undefined") return
    let lastWidth = list.clientWidth
    const observer = new ResizeObserver(() => {
      if (list.clientWidth === lastWidth) return
      lastWidth = list.clientWidth
      revealSelected(list)
    })
    observer.observe(list)
    return () => observer.disconnect()
  }, [scroll])

  /**
   * Focus the tab at `index` and report it as selected.
   *
   * `querySelectorAll` on the tablist rather than `document`, so nothing outside this component
   * is touched; this runs from an event handler, never during render.
   */
  const moveTo = (index: number | undefined) => {
    if (index === undefined) return
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')?.[index]?.focus()
    if (index !== activeIndex) onChange(tabs[index].id)
  }

  /**
   * Route a key press on a tab through {@link nextTabIndex} and act on its answer.
   *
   * `preventDefault` fires only for keys the tablist owns, so page scrolling and normal tab
   * traversal keep working.
   */
  const handleKeyDown = (event: KeyboardEvent, index: number) => {
    // Alt, Ctrl or Meta with an arrow is the browser's (Back, Forward) or the system's, not ours.
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const rtl = isRightToLeft(event.currentTarget as Element)
    const next = nextTabIndex(event.key, index, tabs.length, flags, rtl)
    if (next === undefined) return
    event.preventDefault()
    moveTo(next)
  }

  const list = (
    <div
      role="tablist"
      aria-label={label}
      ref={setList}
      class={cn(listBase, scroll ? cn(listScroll, SCROLL_FADE) : listEdge, listClass)}
    >
      {tabs.map((tab, index) => {
        const isActive = tab.id === active
        const button = (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={tabElementId(tab.id)}
            aria-selected={isActive}
            aria-controls={lazy && !isActive ? undefined : panelElementId(tab.id)}
            tabindex={index === focusIndex ? 0 : -1}
            disabled={tab.disabled}
            aria-keyshortcuts={tab.hotkey === undefined
              ? undefined
              : ariaKeyShortcuts(tab.hotkey, apple)}
            data-e2e={tabDataE2E}
            class={cn(
              tabBase,
              tabEdge,
              scroll && "shrink-0",
              isActive ? tabSelected : tabIdle,
              tabClass,
            )}
            onClick={() => {
              if (!isActive) onChange(tab.id)
            }}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {tab.label}
          </button>
        )
        if (tab.hotkey === undefined || !hotkeyHint) return button
        return (
          <KeyTooltip key={tab.id} keys={tab.hotkey} apple={apple} labels={kbdLabels} visualOnly>
            {button}
          </KeyTooltip>
        )
      })}
    </div>
  )

  return (
    <div class={className}>
      {scroll ? <div class={scrollRule}>{list}</div> : list}
      {tabs.map((tab) => {
        const isActive = tab.id === active
        if (lazy && !isActive) return null
        return (
          <div
            key={tab.id}
            role="tabpanel"
            id={panelElementId(tab.id)}
            aria-labelledby={tabElementId(tab.id)}
            tabindex={0}
            hidden={!isActive}
            class={cn(panelBase, !isActive && "hidden", panelClass)}
          >
            {tab.content}
          </div>
        )
      })}
    </div>
  )
}
