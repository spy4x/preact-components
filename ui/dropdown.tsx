import { cn } from "@spy4x/preact-cn"
import { IconCheck, IconExternalLink, IconSpinner } from "@spy4x/preact-icons"
import { useSignal } from "@preact/signals"
import { type ComponentChildren, createContext, type JSX, type RefObject } from "preact"
import { useContext, useEffect, useLayoutEffect, useRef } from "preact/hooks"
import { readFallback } from "./dropdown-fallback.ts"
import { dropdownOpensUp, scrollPaddingBottom, viewportBottom } from "./dropdown-flip.ts"
import { dropdownKeyAction } from "./dropdown-internals.ts"
export { dropdownOpensUp } from "./dropdown-flip.ts"
export { focusLeavesMenu, MENU_GROUP } from "./menu-group.ts"
import { buttonClasses } from "./button.tsx"
import { HotkeyHint } from "./hotkey-hint.tsx"
import {
  ariaKeyShortcutList,
  hotkeyClickBinding,
  type HotkeyProps,
  useApplePlatform,
  useHotkeys,
} from "./hotkeys.ts"
import { useLabels } from "./i18n.tsx"
import { followLinkClick } from "./link.tsx"
import { MENU_GROUP } from "./menu-group.ts"
import { useDismiss } from "./use-dismiss.ts"

/**
 * How the trigger button gets its accessible name. One of the two is required, which is what makes
 * an unnamed trigger a type error rather than something a screen-reader user discovers at runtime.
 *
 * The two shapes exist because one `aria-label` cannot serve both triggers this component has. An
 * icon trigger renders no text, so a name has to be supplied: that is `triggerLabel`. A trigger
 * that renders its own text already has one, and an `aria-label` there would *replace* the words
 * on screen rather than add to them — the accessible name has to contain the visible label (WCAG
 * 2.5.3, Label in Name), so such a caller declares `triggerNamedByContent` and no `aria-label` is
 * written. `DateRangePicker` names its trigger the same way and says so.
 */
export type DropdownTriggerName =
  | {
    /** Accessible name for a trigger that renders no text, applied as `aria-label`. */
    triggerLabel: string
    triggerNamedByContent?: never
  }
  | {
    /**
     * The trigger's own visible text is its name, so no `aria-label` is written over it.
     *
     * Passing this is a promise that `trigger` renders text. No type can check it — a component
     * cannot know what a caller's children will render — so the promise is the caller's to keep.
     * Break it, by passing this on a trigger that renders only an icon, and the button has no
     * accessible name at all: a screen reader announces "button" and nothing else, which is the
     * defect `triggerLabel` exists to prevent. `pages/checks/ui.ts` asks the browser for the
     * computed name of every dropdown trigger the catalogue renders, so a broken promise inside
     * this repository fails the browser phase.
     */
    triggerNamedByContent: true
    triggerLabel?: never
  }

/** Everything about a dropdown except how its trigger is named. */
export interface DropdownBaseProps {
  /** Content of the trigger button. */
  trigger: ComponentChildren
  /** Utilities for the trigger button; defaults to the library's icon button. */
  triggerClasses?: string
  /** Sets `data-e2e` on the trigger button. */
  triggerDataE2E?: string
  /** Utilities for the root container; defaults to `relative inline-flex text-start`. */
  containerClasses?: string
  /** Extra utilities for the panel. */
  panelClasses?: string
  /**
   * Utilities for a scrim element drawn behind the open panel, such as a phone sheet's backdrop
   * (`"fixed inset-0 z-50 bg-scrim sm:hidden"`). A press on it closes the menu without reaching
   * the page behind it; left out, no scrim is drawn and an outside press still reaches its target.
   */
  scrimClasses?: string
  /** Menu content. Items are {@link DropdownItem}s; anything else the keyboard cannot reach. */
  children: ComponentChildren
  /**
   * Which way the menu opens. `"auto"`, the default, prefers down: it flips up only when the menu
   * does not fit below the trigger but fits above it; otherwise a menu that runs past the bottom of
   * the viewport scrolls the page to show itself (see {@link dropdownOpensUp}). A top-layer menu
   * in a scrolling cell instead scrolls internally on the roomier side. Both subtract
   * `scroll-padding-bottom` so menus clear fixed bottom bars. An upward panel carries
   * `data-opens-up`, so `panelClasses` that place the panel themselves can follow the flip.
   */
  vertical?: "auto" | "up" | "down"
  /**
   * Which edge of the trigger the menu lines up with: `"end"`, the default, or `"start"`, the ends
   * of a line in the page's reading direction, so the menu mirrors in a right-to-left page.
   * `"left"` and `"right"` are the old names of `"start"` and `"end"`, and mirror the same way.
   * A menu that would run past a side of the screen moves back onto it once hydrated (see
   * {@link dropdownShiftX}); without JavaScript it cannot move, and is only capped at the screen's
   * width less 32 px.
   */
  horizontal?: DropdownAlign
  /** Accessible name for the menu, applied as `aria-label` on the panel. */
  menuLabel?: string
  /**
   * Drawn at the top of the open panel, above the menu and outside it, such as a field that
   * narrows the items: a menu may hold only items. It is mounted only while the menu is open, so its
   * state starts afresh on every open. Opening focuses its first field instead of an item; Arrow
   * Down from there reaches the first item, Home and End stay in the field, and Escape still closes
   * the menu. The fallback without JavaScript leaves it out.
   */
  panelHeader?: ComponentChildren
}

export type DropdownProps = DropdownBaseProps & DropdownTriggerName

/** The edge of the trigger a {@link Dropdown} menu lines up with; `left` and `right` are aliases. */
export type DropdownAlign = "start" | "end" | "left" | "right"

/**
 * Index the open menu moves focus to for `key`, or `undefined` for a key the menu does not own.
 *
 * Pure and exported so the keyboard map is unit-testable on its own: the DOM wiring that calls it
 * only runs in a browser, this decision table does not need one. Focus wraps at both ends, the
 * same rule `Tabs` and `Combobox` follow — a menu is short by construction, and a dead end reads
 * as a broken key. `current` of `-1` means nothing in the menu has focus yet, and both arrows
 * answer it: Arrow Down lands on the first item, Arrow Up on the last.
 *
 * @param key Value of `KeyboardEvent.key`.
 * @param current Index of the item that has focus, or `-1` when none does.
 * @param count Number of focusable items in the menu.
 * @returns The index to focus, or `undefined` when this menu does not act on `key` — which
 * includes every key press in an empty menu.
 */
export function nextMenuIndex(key: string, current: number, count: number): number | undefined {
  if (count === 0) return undefined
  const last = count - 1

  switch (key) {
    case "ArrowDown":
      return current >= last ? 0 : current + 1
    case "ArrowUp":
      return current <= 0 ? last : current - 1
    case "Home":
      return 0
    case "End":
      return last
    default:
      return undefined
  }
}

/** The space a shifted panel keeps from the viewport's edges, in pixels. */
const PANEL_GUTTER = 16

/**
 * How far an open panel moves sideways to stay on screen, in pixels; negative moves it left. A
 * panel that lies within the viewport stays where it is. One that runs past an edge moves back to
 * 16 px inside it; one wider than the viewport less both gutters keeps its left edge 16 px in.
 *
 * Pure and exported so the decision is unit-testable without a layout: the component measures,
 * this decides. Physical coordinates, so a right-to-left page needs nothing of its own.
 *
 * @param panel The open panel's `left` and `right`, in viewport pixels, before any shift.
 * @param viewportWidth The viewport's width, in pixels.
 * @returns The horizontal shift to apply, `0` when the panel fits.
 */
export function dropdownShiftX(
  panel: { left: number; right: number },
  viewportWidth: number,
): number {
  if (panel.left >= 0 && panel.right <= viewportWidth) return 0
  const dx = panel.right > viewportWidth ? viewportWidth - PANEL_GUTTER - panel.right : 0
  return panel.left + dx < PANEL_GUTTER ? PANEL_GUTTER - panel.left : dx
}

/**
 * Scrolls a downward menu's nearest scroller, or the page, just enough to show the menu's bottom
 * edge. Unlike `scrollIntoView`, it never scrolls a box that clips its content
 * (`overflow: hidden`), which would slide that box's content out from under its own frame.
 *
 * @param panel The open menu panel.
 */
function revealBelow(panel: HTMLElement): void {
  const page = document.documentElement
  let scroller: Element = document.scrollingElement ?? page
  for (let box = panel.parentElement; box && box !== page; box = box.parentElement) {
    if (
      /auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight
    ) {
      scroller = box
      break
    }
  }
  const pageBottom = viewportBottom(page)
  const visibleBottom = scroller === document.scrollingElement || scroller === page
    ? pageBottom
    : Math.min(scroller.getBoundingClientRect().bottom - scrollPaddingBottom(scroller), pageBottom)
  const overshoot = panel.getBoundingClientRect().bottom - visibleBottom
  if (overshoot > 0) scroller.scrollBy({ top: overshoot })
}

/**
 * Whether the {@link Dropdown} around an item has taken over from its no-JavaScript fallback.
 * `true` outside any dropdown, so an item rendered on its own keeps the menu item's markup.
 */
const DropdownEnhanced = createContext(true)

/**
 * The trigger of the {@link Dropdown} around an item, which stands on screen for the item's
 * `hotkey` while the menu is closed. `null` outside any dropdown, where the item stands for itself.
 */
const DropdownTrigger = createContext<RefObject<HTMLButtonElement> | null>(null)

/**
 * A disabled item is dimmed the way a disabled `Button` is, and takes no hover, so it cannot look
 * pressable.
 *
 * `whitespace-normal` undoes the menu panel's `whitespace-nowrap` for the item's text, so a label
 * too long for a capped menu wraps onto a second line instead of pushing the key hint past the
 * menu's edge. The panel's `w-max` keeps an uncapped menu as wide as its unwrapped text:
 * without it, the absolute panel shrinks to the trigger's narrow wrapper and short labels wrap.
 *
 * A row is 44 px tall on a phone, a touch target a finger hits, and 36 px from `sm` up.
 *
 * Keyboard focus draws the house ring inside the row, rounded like the menu, so a link item and a
 * button item look alike and the ring stays inside the menu's edges and corners.
 */
const itemClasses =
  "flex min-h-11 w-full items-center gap-2 whitespace-normal px-4 py-2 text-start text-sm sm:min-h-9 text-foreground hover:bg-hover focus:bg-hover focus-visible:rounded-md focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--color-ring) disabled:pointer-events-none disabled:opacity-50"
/** The key hint keeps its width and stays on one line, so a wrapping label never squeezes it. */
const hintClasses = "ms-auto shrink-0 whitespace-nowrap ps-4"
/**
 * Text colour of a {@link DropdownItemProps.danger} item, in both themes. A disabled item leaves it
 * out, so a disabled destructive action looks like any other disabled item rather than a live one.
 *
 * The theme's `--color-danger` reads at 4.5:1 or better on the menu's surface and, in the light
 * palette, on the highlighted row's grey too (red-700 on gray-100, 5.8:1). The dark palette's
 * danger, red-400, falls to 3.6:1 on the highlighted row's gray-700, so a highlighted row takes
 * the theme's `--color-danger-on-hover` (red-300 in the dark palette, 5.4:1).
 */
const dangerClasses = "text-danger hover:text-danger-on-hover focus:text-danger-on-hover"

/** The words of a {@link DropdownItem}, each with an English default. */
export interface DropdownItemLabels {
  /** Heard after the label of a `newTab` item, `"(opens in a new tab)"`. */
  newTab?: string
}

const DROPDOWN_ITEM_LABELS: Required<DropdownItemLabels> = { newTab: "(opens in a new tab)" }

export interface DropdownItemProps extends HotkeyProps {
  /** Target of the item. It is a link when this is set and a `<button>` otherwise. */
  href?: string
  /** The language of the page `href` leads to, as `hreflang` on the link. Ignored without `href`. */
  hreflang?: string
  /** The language of the item's text, as `lang`, such as a language's own name in a switcher. */
  lang?: string
  /**
   * Called with `href` on a plain click instead of the browser following the link — the app's
   * router, passed in, so choosing the item does not reload the app. A click with a modifier or a
   * middle click stays the browser's, as on `Link` and a `Button` link. Ignored without `href`.
   */
  navigate?: (href: string) => void
  /**
   * Opens `href` in a new tab (`target="_blank"`, `rel="noopener"`), draws an external-link icon
   * after the text and adds words a screen reader hears after the label. `navigate` never sees its
   * clicks. Ignored without `href`.
   */
  newTab?: boolean
  /** The words the item shows or announces, each overriding its English default. */
  labels?: DropdownItemLabels
  /** Runs on every click, before `navigate`. */
  onClick?: () => void
  /**
   * The button form's `type`. `"submit"` makes the item the submit button of a `<form>` the caller
   * wraps around it, for an action that posts. Ignored when `href` is set.
   */
  type?: "button" | "submit"
  /** Disables the button form. A disabled item is dimmed and skipped by the arrow keys. */
  disabled?: boolean
  /**
   * Renders the item in red, for an action that destroys or archives something. A disabled button
   * item is not red: it looks like any other disabled item.
   */
  danger?: boolean
  /** Extra utilities, merged over the item's own. */
  class?: string
  /** Sets `data-e2e` on the item. */
  dataE2E?: string
  /**
   * A combination such as `"mod+e"` that chooses the item from anywhere on the page, whether its
   * menu is open or closed, while the menu's trigger is shown. It clicks the item, so a link item
   * follows its link (through `navigate` when given) and a submit item posts its form; a disabled
   * item does nothing and passes the key on. The rules for text fields and dialogs are `Button`'s.
   * It sets `aria-keyshortcuts` on the item, and a hint at the item's right edge shows it. Give
   * it only to a menu that appears once on the page: on a menu repeated per row, the first row
   * whose trigger is shown takes the key, whichever row the reader meant.
   */
  hotkey?: string
  /**
   * Combinations the app binds itself that also choose this item, such as `["?"]` for an item that
   * opens the same dialog as `?`. They are announced in `aria-keyshortcuts` and the first shows as
   * the hint at the item's right edge, but the item binds none of them. With `hotkey` too, `hotkey`
   * comes first in both. A sequence such as `"g p"` is shown, "G then P", but not announced: the
   * attribute has no syntax for one.
   */
  keyshortcuts?: readonly string[]
  /**
   * Makes the item one choice of a set, such as the current group of a switcher. Given at all, the
   * item is a `menuitemradio` with `aria-checked`, and draws a check before its text when `true`
   * and an empty space of the same width when `false`, so the names of a set line up. Left out,
   * the item is a plain `menuitem` with no space before its text. Before its dropdown hydrates, a
   * checked link says `aria-current="page"`, since it leads to this very page, a checked button
   * `aria-current="true"`, and an unchecked link `aria-current="false"`.
   */
  checked?: boolean
  /**
   * Makes a `checked` item one of a set where any number can be on, such as the tags a list is
   * filtered by. The item is a `menuitemcheckbox`, draws a box before its text (filled with a check
   * when `true`), and choosing it leaves the menu open, so several can be chosen in one visit.
   * Ignored without `checked`.
   */
  multiple?: boolean
  /**
   * Leaves the menu open when the item is chosen, for a choice that changes what the rest of the
   * menu means, such as "Any of these tags" above a list of tags. `multiple` items stay open
   * without it.
   */
  keepOpen?: boolean
  /**
   * Work the item started is still running, such as a sign-out that first checks for unsent
   * changes. The item shows a spinner before its label (in place of a choice's check or box), sets
   * `aria-busy` and `aria-disabled`, ignores presses and its `hotkey`, and keeps the menu open,
   * but stays focusable with its label unchanged. Pair it with `keepOpen`: the press that starts
   * the work comes before `busy` renders, and without `keepOpen` that press closes the menu.
   */
  busy?: boolean
  children: ComponentChildren
}

/**
 * One item of a {@link Dropdown}'s menu.
 *
 * It exists because `role="menuitem"` cannot be applied from outside: `Dropdown` receives its
 * children already rendered, and a menu whose children carry no role is, to a screen reader, a
 * menu with nothing in it. Rendering the item here is what puts the role on the element the user
 * actually activates.
 *
 * The item renders out of the tab order (`tabindex="-1"`): inside a menu the arrow keys move
 * between items and Tab leaves the menu altogether, which is the behaviour {@link Dropdown}
 * implements. {@link Dropdown} gives the focused item `tabindex="0"`, a roving tab stop, so a menu
 * that scrolls holds one item in the tab order, as axe's `scrollable-region-focusable` asks.
 * Before its dropdown hydrates, the item is a plain link or button instead: it carries no
 * `role="menuitem"`, because no script answers the arrow keys yet, and it stays in the tab order,
 * because Tab is the only way a keyboard reaches it.
 *
 * A link item given `navigate` hands a plain click to the app's router instead of loading the page,
 * by the rule `Link` runs (`followLinkClick`). With `newTab` it opens the link in a new tab, marked
 * by an icon and for screen readers, and the router never sees the click.
 *
 * Its `hotkey` works while the menu is closed too, because a menu that shows a key next to an item
 * teaches the reader to press it instead of opening the menu. A closed menu's items are not
 * rendered, so the key asks whether the menu's trigger is shown, not the item.
 *
 * For an action that posts, wrap it in a `<form role="none">` and pass `type="submit"`: the form
 * posts with or without JavaScript, and the item is still the menu's own once it hydrates.
 * Focus is styled like hover, because focus now moves through these items without a pointer.
 *
 * `busy` does not set `disabled`, for `Button`'s reason: a disabled button drops focus to
 * `<body>`. It cancels the press instead, so a link does not navigate and a submit item does not
 * post, and the arrow keys still reach and leave the item.
 *
 * @param props See {@link DropdownItemProps}.
 */
export function DropdownItem(
  {
    href,
    hreflang,
    lang,
    navigate,
    newTab,
    labels,
    onClick,
    type = "button",
    disabled,
    danger,
    class: className,
    dataE2E,
    hotkey,
    hotkeyHint = true,
    kbdLabels,
    keyshortcuts = [],
    checked,
    multiple = false,
    keepOpen = false,
    busy = false,
    children,
  }: DropdownItemProps,
): JSX.Element {
  const text = useLabels("DropdownItem", DROPDOWN_ITEM_LABELS, labels)
  const item = useRef<HTMLElement>(null)
  const trigger = useContext(DropdownTrigger)
  const apple = useApplePlatform()
  useHotkeys(
    hotkey === undefined
      ? []
      : [hotkeyClickBinding(hotkey, () => item.current, () => trigger?.current ?? item.current)],
    { enabled: hotkey !== undefined },
  )
  const announced = hotkey === undefined ? keyshortcuts : [hotkey, ...keyshortcuts]
  const shortcuts = ariaKeyShortcutList(announced, apple)
  const hint = announced.length > 0 && hotkeyHint
    ? <HotkeyHint keys={announced[0]} apple={apple} labels={kbdLabels} class={hintClasses} />
    : null

  // `disabled` disables the button form only, so only there does it take the red away.
  const disabledButton = href === undefined && disabled === true
  const classes = cn(itemClasses, danger && !disabledButton && dangerClasses, className)
  const enhanced = useContext(DropdownEnhanced)
  const choice = checked !== undefined
  const box = choice && multiple
  const choiceRole = box ? "menuitemcheckbox" : "menuitemradio"
  const role = enhanced ? (choice ? choiceRole : "menuitem") : undefined
  const tabindex = enhanced ? -1 : undefined
  // The no-JavaScript fallback is a plain link or button, where `aria-checked` means nothing, so a
  // checked item there says it is the current one instead (a link: the current page), and a box
  // says it is pressed. An unchecked link says "false", so a framework that marks links to a
  // parent section (`/` is one of `/fr`) leaves it alone.
  const ariaChecked = enhanced && choice ? checked : undefined
  const ariaCurrent = enhanced || !choice || box
    ? undefined
    : checked
    ? (href === undefined ? "true" : "page")
    : href === undefined
    ? undefined
    : "false"
  const ariaPressed = !enhanced && box ? checked : undefined
  const mark = busy
    ? <IconSpinner class="size-4" />
    : box
    ? <CheckBoxMark checked={checked === true} />
    : choice
    ? checked ? <IconCheck class="size-4" /> : <span class="size-4 shrink-0" aria-hidden="true" />
    : null
  // A busy item keeps the menu open, so a press it ignores does not close the menu either.
  const stayOpen = keepOpen || box || busy ? "" : undefined
  const ariaBusy = busy ? "true" : undefined

  return href !== undefined
    ? (
      <a
        ref={item as RefObject<HTMLAnchorElement>}
        href={href}
        hreflang={hreflang}
        lang={lang}
        target={newTab ? "_blank" : undefined}
        rel={newTab ? "noopener" : undefined}
        class={classes}
        role={role}
        tabindex={tabindex}
        aria-checked={ariaChecked}
        aria-current={ariaCurrent}
        aria-pressed={ariaPressed}
        aria-keyshortcuts={shortcuts}
        aria-busy={ariaBusy}
        aria-disabled={ariaBusy}
        data-e2e={dataE2E}
        data-keep-open={stayOpen}
        onClick={(event) => {
          if (busy) return event.preventDefault()
          onClick?.()
          followLinkClick(event, { href, navigate, target: newTab ? "_blank" : undefined })
        }}
      >
        {mark}
        {children}
        {newTab && (
          <>
            <IconExternalLink class="size-4 shrink-0" aria-hidden="true" />
            <span class="sr-only">{` ${text.newTab}`}</span>
          </>
        )}
        {hint}
      </a>
    )
    : (
      <button
        ref={item as RefObject<HTMLButtonElement>}
        type={type}
        lang={lang}
        class={classes}
        role={role}
        tabindex={tabindex}
        disabled={disabled}
        aria-checked={ariaChecked}
        aria-current={ariaCurrent}
        aria-pressed={ariaPressed}
        aria-keyshortcuts={shortcuts}
        aria-busy={ariaBusy}
        aria-disabled={ariaBusy}
        data-e2e={dataE2E}
        data-keep-open={stayOpen}
        // Cancelling the click also stops a submit item from posting its form.
        onClick={busy ? (event) => event.preventDefault() : onClick}
      >
        {mark}
        {children}
        {hint}
      </button>
    )
}

/**
 * The box a {@link DropdownItemProps.multiple} item draws before its text: empty, or filled with
 * the selection colour and a check. Hidden from screen readers, which hear `aria-checked`.
 */
function CheckBoxMark({ checked }: { checked: boolean }): JSX.Element {
  return (
    <span
      aria-hidden="true"
      class={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-sm border",
        checked ? "border-selected bg-selected text-selected-foreground" : "border-strong",
      )}
    >
      {checked ? <IconCheck class="size-3" /> : null}
    </span>
  )
}

/**
 * The roles {@link DropdownItem} renders: the arrow keys move between them, and a click closes the
 * menu unless the item carries `data-keep-open`.
 */
const MENU_ITEM = `[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]`

/** The current choice of a single-choice menu: the item an opening menu focuses. */
const CHECKED_RADIO = `[role="menuitemradio"][aria-checked="true"]`

/** An open member of {@link MENU_GROUP}. */
const GROUP_OPEN = `details[name="${MENU_GROUP}"][open]`

/**
 * The menu's focusable items, in DOM order.
 *
 * Read out of the DOM rather than counted from props, because the panel takes arbitrary children:
 * a caller may wrap its items in a divider row or a `role="none"` group, and only the rendered
 * tree knows where the items ended up. {@link DropdownItem} is what marks them.
 *
 * An item that is not drawn (`display: none` at this width) is left out too: `focus()` on it does
 * nothing, so the arrow keys would stall on it.
 *
 * A disabled item is left out rather than focused-but-inert. ARIA allows either, and this is the
 * half a native `<button disabled>` can actually do: it is not focusable at all, so landing on it
 * would silently leave focus where it already was. A busy item says `aria-disabled` too but stays
 * in: it keeps its focus while its work runs, and the arrow keys must move on from it.
 *
 * @param panel The panel element, or `null` before it is mounted.
 * @returns The items the arrow keys move between.
 */
function menuItems(panel: HTMLElement | null): HTMLElement[] {
  if (!panel) return []

  return Array.from(panel.querySelectorAll<HTMLElement>(MENU_ITEM))
    .filter((item) =>
      !item.hasAttribute("disabled") &&
      (item.getAttribute("aria-disabled") !== "true" ||
        item.getAttribute("aria-busy") === "true") &&
      // An item hidden at this width, such as one shown on a phone only, takes no focus.
      item.getClientRects().length > 0
    )
}

/**
 * Trigger plus a real menu: opening moves focus into it, the arrow keys move between its items,
 * Escape closes it and gives the trigger its focus back, and it closes as soon as focus leaves.
 *
 * Open/closed is local visual state, so it stays inside the component. Every `document` access
 * lives in an effect or an event handler, which keeps the first render free of the DOM and the
 * component server-renderable.
 *
 * Opening moves focus from an effect rather than from the click handler: the items are only in
 * the layout after the render that drops `hidden`, and `focus()` on a hidden element does nothing.
 * Escape returns focus to the trigger; closing because focus left does not, because focus has
 * already gone where the user sent it.
 *
 * **It opens without JavaScript.** The server renders a `<details>` whose `<summary>` is the
 * trigger, so the browser itself opens and closes the panel before hydration or with scripts off,
 * and links and form posts inside it work. The first layout effect swaps that for the menu button
 * above before the browser paints, so the hydrated markup and accessibility tree are the menu
 * button's alone. The swap carries over a panel the visitor already opened and a trigger that
 * already had focus. The fallback has no Escape and no arrow keys: Enter or Space on the summary
 * toggles it, and Tab walks its items. So it carries no menu roles either: no `role="menu"`,
 * `aria-orientation` or menu name on the panel and no `role="menuitem"` on its items, which a
 * screen reader would otherwise announce as a menu whose keys do nothing. A page that never
 * hydrates the menu gets Escape, and a menu that closes when focus leaves it, by rendering
 * `MenuEscape` once; it adds no arrow keys.
 *
 * **One menu open at a time.** The fallback joins the {@link MENU_GROUP} `<details>` group, so the
 * browser closes any other member, another fallback or `SiteHeader`'s mobile menu, as it opens. A
 * hydrated menu closes the group's open members as it opens, and a press outside closes it. A menu
 * nested inside another's items leaves its parent open: its fallback joins no group. A hydrated
 * menu also leaves open any member around it, such as that mobile menu; its fallback does not.
 *
 * @param props See {@link DropdownProps}.
 */
export function Dropdown(props: DropdownProps): JSX.Element {
  const {
    trigger,
    triggerClasses,
    triggerDataE2E,
    triggerLabel,
    containerClasses,
    panelClasses,
    scrimClasses,
    children,
    vertical = "auto",
    horizontal = "end",
    menuLabel,
    panelHeader,
  } = props

  const isOpen = useSignal(false)
  // `false` until the first layout effect: the server and the hydrating render draw the
  // `<details>` fallback, so hydration matches the server's markup.
  const enhanced = useSignal(false)
  // Set when the fallback's summary had focus as it was swapped out, so the new trigger takes it.
  const focusTriggerOnUpgrade = useRef(false)
  // Where an `"auto"` menu opened last. Starts down, which is what the server renders.
  const autoOpensUp = useSignal(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const open = isOpen.value

  useLayoutEffect(() => {
    const fallback = readFallback(panelRef.current?.parentElement, document.activeElement)
    // An open fallback reopens as the menu, whose open effect then moves focus into it.
    if (fallback?.open) isOpen.value = true
    else if (fallback?.summaryFocused) focusTriggerOnUpgrade.current = true
    enhanced.value = true
  }, [])

  // Reads the render's value, not the signal: the effect above sets the signal during the same
  // flush, before the render that swaps the summary for the button.
  const isEnhanced = enhanced.value
  // The items' context is `false` only inside a fallback's panel. A fallback nested there joins no
  // group, since the browser's group would close the parent `<details>` too.
  const insideFallback = !useContext(DropdownEnhanced)
  useLayoutEffect(() => {
    if (!isEnhanced || !focusTriggerOnUpgrade.current) return
    focusTriggerOnUpgrade.current = false
    triggerRef.current?.focus()
  }, [isEnhanced])

  useDismiss(rootRef, open, () => isOpen.value = false)
  const opensUp = vertical === "up" || (vertical === "auto" && autoOpensUp.value)

  // Measured before the browser paints the opened panel, so an upward menu is never drawn
  // downward first. The panel is laid out by now: this render dropped its `hidden`.
  useLayoutEffect(() => {
    if (!open || vertical !== "auto") return
    const root = rootRef.current
    const panel = panelRef.current
    if (!root || !panel) return
    autoOpensUp.value = dropdownOpensUp(
      root.getBoundingClientRect(),
      panel.offsetHeight,
      viewportBottom(),
    )
    // Marked now, not by the render this write sets off: Preact runs the focus effect below before
    // that render, and focus would scroll the page to a panel still placed where it opened last.
    panel.toggleAttribute("data-opens-up", autoOpensUp.value)
  }, [open, vertical])

  // A menu that would run off the side of a narrow screen moves back onto it before paint. It
  // shifts with `translate` rather than swapping `start-0` for `end-0`: some callers place the
  // panel themselves (a rail's `start-[calc(100%+1.25rem)]`, a phone sheet's `inset-x-0`), and a
  // swapped edge class would stretch or misplace those. Cleared first, and on close, so a reopen
  // somewhere roomier measures and draws the panel where its classes put it.
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    panel.style.translate = ""
    if (!open) return
    const dx = dropdownShiftX(
      panel.getBoundingClientRect(),
      document.documentElement.clientWidth,
    )
    if (dx !== 0) panel.style.translate = `${dx}px 0`
  }, [open])

  // Measure after the flip and sideways shift, while the caller's offsets still resolve against
  // the trigger. A manual popover keeps the DOM ancestry, keyboard handling and dismissal intact.
  useLayoutEffect(() => {
    const panel = panelRef.current
    const root = rootRef.current
    if (!open || !root || !panel || !panel.showPopover) return
    const cell = root.closest("td, th")
    if (!cell || !/auto|scroll/.test(getComputedStyle(cell).overflow)) return
    const before = root.getBoundingClientRect()
    const box = panel.getBoundingClientRect()
    const overflow = getComputedStyle(panel).overflow
    const style = panel.style.cssText
    panel.popover = "manual"
    // UA [popover] sets overflow: auto, which clips unpadded items at the panel's rounded corners.
    panel.style.cssText =
      `position:fixed;inset:auto;margin:0;width:${box.width}px;color:inherit;overflow:${overflow}`
    panel.showPopover()
    // Removing the panel from the cell can remove its scrollbar and shift the trigger.
    const anchor = root.getBoundingClientRect()
    const top = box.top + anchor.top - before.top
    const bottom = viewportBottom()
    // A fixed panel cannot follow a page scroll. When neither side fits, use the roomier
    // side and let focus scroll the panel itself. Leave custom placements over the root alone.
    const clipsBelow = box.top >= before.bottom && top + box.height > bottom
    const clipsAbove = box.bottom <= before.top && top < 0
    if (vertical === "auto" && clipsBelow && anchor.top > bottom - anchor.bottom) {
      autoOpensUp.value = true
    }
    if (clipsAbove || clipsBelow) {
      panel.style.maxHeight = `${Math.max(0, clipsAbove ? top + box.height : bottom - top)}px`
      panel.style.overflowY = "auto"
    }
    panel.style.top = `${clipsAbove ? 0 : top}px`
    panel.style.left = `${box.left + anchor.left - before.left}px`
    const dismiss = () => isOpen.value = false
    const dismissIfMoved = () => {
      const current = root.getBoundingClientRect()
      if (current.top !== anchor.top || current.left !== anchor.left) dismiss()
    }
    globalThis.addEventListener("scroll", dismissIfMoved, true)
    globalThis.addEventListener("resize", dismiss)
    return () => {
      globalThis.removeEventListener("scroll", dismissIfMoved, true)
      globalThis.removeEventListener("resize", dismiss)
      panel.removeAttribute("popover")
      panel.style.cssText = style
    }
  }, [open, opensUp])

  // A downward menu that runs past the bottom of the viewport scrolls just enough to show it: the
  // shift `dropdownOpensUp` chose over flipping off the top of the window. Runs once the panel
  // sits below the trigger, a render after the decision when the menu opened upward last time.
  // `autoDown` was read before the effect above decided, so it re-reads the decision: a menu that
  // just flipped up must not scroll the page, which would push it off the top of the window.
  const autoDown = open && vertical === "auto" && !autoOpensUp.value
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (autoDown && panel && !panel.popover && !autoOpensUp.peek()) revealBelow(panel)
  }, [autoDown])

  // A closed menu has no tab stop, as it hydrated: the roving one below is undone. A layout effect,
  // so it lands in the same commit that closes the menu and nothing reads a closed menu with one.
  useLayoutEffect(() => {
    if (open) return
    for (const item of panelRef.current?.querySelectorAll<HTMLElement>(MENU_ITEM) ?? []) {
      item.tabIndex = -1
    }
  }, [open])

  // A single-choice menu opens on its current choice, so the keyboard starts where the check mark
  // is; any other menu, or one whose choice is hidden at this width, on its first item. A
  // checked box is no current choice: a menu of boxes still opens at the top. A `panelHeader` with
  // a field takes focus first, so typing narrows the items at once. An Escape that came before this
  // effect ran has closed the menu and given the trigger its focus, so a menu closed since this
  // render takes none: the render that hides it would drop focus to the page.
  useEffect(() => {
    if (!open || !isOpen.peek()) return
    const field = headerRef.current?.querySelector<HTMLElement>("input, textarea, select")
    if (field) {
      field.focus()
      return
    }
    const items = menuItems(panelRef.current)
    const checked = items.find((item) => item.matches(CHECKED_RADIO))
    ;(checked ?? items[0])?.focus()
  }, [open])

  // A hydrated menu is no `<details>`, so the browser's exclusive group no longer closes the
  // others for it: an open `<details>` menu, such as `SiteHeader`'s, is closed here, unless it
  // holds this menu.
  useEffect(() => {
    if (!open) return
    const root = rootRef.current
    for (const other of document.querySelectorAll<HTMLDetailsElement>(GROUP_OPEN)) {
      if (!root?.contains(other) && !other.contains(root)) other.open = false
    }
  }, [open])

  const close = (returnFocus: boolean) => {
    isOpen.value = false
    if (returnFocus) triggerRef.current?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent) => {
    if (!isOpen.value) return

    const inHeader = headerRef.current?.contains(event.target as Node) === true
    const action = dropdownKeyAction(event, inHeader)
    if (action === undefined) return
    if (action === "close") {
      event.preventDefault()
      // The innermost open layer answers Escape: a dropdown inside a dialog closes itself and
      // leaves the dialog where it is.
      event.stopPropagation()
      close(true)
      return
    }

    const items = menuItems(panelRef.current)
    const target = nextMenuIndex(
      event.key,
      items.indexOf(document.activeElement as HTMLElement),
      items.length,
    )
    if (target === undefined) return

    event.preventDefault()
    items[target]?.focus()
  }

  // A roving tab stop: the focused item alone is in the tab order. A scrolling menu then holds a
  // tabbable element, which axe's `scrollable-region-focusable` asks for. Tab and Shift+Tab from
  // an item still leave the menu in one press, since every other item stays at `tabindex="-1"`;
  // Tab from the trigger of an open menu goes back to that item, as in ARIA's menu pattern. Set
  // on the DOM, not through props: the items are the caller's children, rendered before the menu
  // sees them, and their render writes `-1` again only when that prop itself changes.
  const handleFocusIn = (event: FocusEvent) => {
    const focused = event.target as HTMLElement | null
    const panel = panelRef.current
    if (!panel || !focused?.matches(MENU_ITEM) || !panel.contains(focused)) return
    for (const item of panel.querySelectorAll<HTMLElement>(MENU_ITEM)) {
      item.tabIndex = item === focused ? 0 : -1
    }
  }

  // Tab is deliberately not handled here. Only the focused item is in the tab order, so one Tab
  // press already takes focus out of the menu; this listener is what notices and closes behind it.
  const handleFocusOut = (event: FocusEvent) => {
    const next = event.relatedTarget as Node | null
    if (next) {
      if (!rootRef.current?.contains(next)) isOpen.value = false
      return
    }

    // A null `relatedTarget` means two opposite things: focus left for somewhere the event cannot
    // name, and focus went **nowhere**. The second is an ordinary left click on the panel's own
    // padding — the strip above the first item, the gap between two rows — which blurs the item
    // and lands on nothing. Closing on that loses the menu and the user's place over a click a
    // few pixels off target. The event cannot tell them apart, so this waits a tick and reads
    // where focus actually ended up.
    const left = event.target as HTMLElement | null
    setTimeout(() => {
      const root = rootRef.current
      // Already closed — an outside press, which `useDismiss` answers first — or gone.
      // Deliberate belt and braces, with no check behind it: a review removed this line and
      // nothing went red, because a closed panel is `display:none`, its items cannot take focus,
      // and the restore below is already a no-op. Kept because it states the intent where a later
      // change could make it matter, not because it is load-bearing today.
      if (!isOpen.value || !root) return

      const active = document.activeElement
      if (active !== null && active !== document.body && !root.contains(active)) {
        isOpen.value = false
        return
      }
      // Focus went nowhere and the menu is still open, so the click was inside it. Hand the item
      // its focus back: leaving focus on `<body>` would keep the menu open with its arrow keys
      // dead, which is no better than closing it.
      if (!root.contains(active)) left?.focus()
    }, 0)
  }

  // Activating an item ends the interaction, so the menu closes and hands focus back. The click
  // lands on whatever is inside the item — an icon, a span — hence `closest` rather than `target`.
  // An item's hotkey clicks it while the menu is closed too; focus then stays where the reader is.
  // An item that keeps the menu open (a box among many, a mode switch) leaves focus on itself.
  const handlePanelClick = (event: MouseEvent) => {
    if (!isOpen.value) return
    const item = (event.target as HTMLElement | null)?.closest(MENU_ITEM)
    if (!item || item.hasAttribute("data-keep-open")) return
    close(true)
  }

  const verticalClass = opensUp ? "bottom-full mb-2" : "top-full mt-2"
  // `left` and `right` are the old names of `start` and `end`. `transform-origin` has no logical
  // keyword, so the corner the menu grows from swaps under `rtl:`.
  const atStart = horizontal === "start" || horizontal === "left"
  const horizontalClass = atStart ? "start-0" : "end-0"
  const originClass = opensUp
    ? (atStart
      ? "origin-bottom-left [&:dir(rtl)]:origin-bottom-right"
      : "origin-bottom-right [&:dir(rtl)]:origin-bottom-left")
    : (atStart
      ? "origin-top-left [&:dir(rtl)]:origin-top-right"
      : "origin-top-right [&:dir(rtl)]:origin-top-left")

  const rootClasses = cn("relative inline-flex text-start", containerClasses)
  const defaultTriggerClasses = triggerClasses ?? buttonClasses("icon")
  // The fallback is a disclosure of plain links and buttons: no script answers a menu's keys
  // there, so it announces no menu, and a role-less `<div>` takes no name.
  const menuAttributes: JSX.HTMLAttributes<HTMLDivElement> = isEnhanced
    ? { role: "menu", "aria-orientation": "vertical", "aria-label": menuLabel }
    : {}
  const items = (
    <DropdownEnhanced.Provider value={isEnhanced}>
      <DropdownTrigger.Provider value={isEnhanced ? triggerRef : null}>
        {children}
      </DropdownTrigger.Provider>
    </DropdownEnhanced.Provider>
  )
  // With a header the menu is a box inside the panel, so the header is no child of the menu.
  const withHeader = panelHeader !== undefined && isEnhanced
  const panel = (
    <div
      ref={panelRef}
      class={cn(
        "absolute z-10 w-max max-w-[calc(100vw-2rem)] whitespace-nowrap rounded-md bg-surface shadow-popover ring-1 ring-subtle focus:outline-hidden",
        horizontalClass,
        verticalClass,
        originClass,
        // The fallback's `<details>` hides a closed panel on its own.
        open || !isEnhanced ? "" : "hidden",
        panelClasses,
      )}
      data-opens-up={opensUp || undefined}
      {...(withHeader ? {} : menuAttributes)}
      onClick={handlePanelClick}
    >
      {withHeader
        ? (
          <>
            {open ? <div ref={headerRef}>{panelHeader}</div> : null}
            <div {...menuAttributes}>{items}</div>
          </>
        )
        : items}
    </div>
  )

  if (!isEnhanced) {
    return (
      <details class={rootClasses} name={insideFallback ? undefined : MENU_GROUP}>
        <summary
          // `cursor-default` first: a `<summary>` shows a text cursor where a `<button>` shows the
          // arrow, and a cursor the caller's classes set still wins the merge.
          class={cn(
            "cursor-default",
            defaultTriggerClasses,
            "list-none [&::-webkit-details-marker]:hidden",
          )}
          data-e2e={triggerDataE2E}
          aria-label={triggerLabel}
        >
          {trigger}
        </summary>
        {panel}
      </details>
    )
  }

  const scrim = scrimClasses && open
    ? (
      <div
        aria-hidden="true"
        data-dropdown-scrim=""
        class={scrimClasses}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation()
          close(true)
        }}
      />
    )
    : null

  return (
    <div
      class={rootClasses}
      ref={rootRef}
      onKeyDown={handleKeyDown}
      onFocusIn={handleFocusIn}
      onFocusOut={handleFocusOut}
    >
      <button
        ref={triggerRef}
        onClick={() => isOpen.value = !isOpen.value}
        type="button"
        class={defaultTriggerClasses}
        data-e2e={triggerDataE2E}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={triggerLabel}
      >
        {trigger}
      </button>
      {scrim}
      {panel}
    </div>
  )
}
