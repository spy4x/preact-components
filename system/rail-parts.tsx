/**
 * The parts `Rail` and `AppShell` share: the cell and tooltip classes, one navigation entry, the
 * counter badge, and the tooltip's placement. Internal to this package, so it is not in the
 * package's exports; import `Rail` or `AppShell` instead. `rail.tsx` re-exports `RailCell` and the
 * focus ring (as `railFocusRing`) for content in `Rail`'s slots.
 *
 * Every colour is a theme token: a preset class such as `bg-surface` where one exists, else the
 * token itself, so the rail follows whichever palette the page sets.
 *
 * @module
 */

import type { Translator } from "@spy4x/platform/universal/i18n"
import { cn } from "@spy4x/preact-cn"
import { join } from "@spy4x/preact-cn/join"
import { ariaKeyShortcutList, useApplePlatform } from "@spy4x/preact-ui/hotkeys"
import { ENGLISH, useLabels, useT } from "@spy4x/preact-ui/i18n"
import { Kbd, KBD_LABELS, type KbdLabels, keyFaces, sequenceSteps } from "@spy4x/preact-ui/kbd"
import { followLinkClick, isPlainClick, type LinkClickEvent } from "@spy4x/preact-ui/link"
import { type ComponentChildren, createContext, Fragment, isValidElement, type JSX } from "preact"
import { useContext } from "preact/hooks"
import { translate } from "./i18n.ts"
import type { RailCurrent, RailItem, RailVariant } from "./rail.tsx"

/** Where an entry is drawn: the desktop column, the phone tab bar, or the phone sheet. */
export type EntryPlace = "rail" | "tab" | "sheet"

/**
 * The keyboard focus ring: the components' ring colour (`--color-ring`, the accent, step 400 in the
 * dark palettes), which stands 3:1 or more off the rail in every palette. Tailwind's `outline-2`
 * sets no colour, so without it the browser draws its own ring, near-black on a dark rail.
 */
export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-ring)"

/** The column's and the tab bar's surface. */
export const surface = "bg-surface"

/** The hairline between the column or the tab bar and the page. */
export const rule = "border-subtle"

/** The hairline between the sheet's sections. */
export const sectionRule = "divide-y divide-(--color-border-subtle)"

/**
 * An entry at rest: a muted icon, the canvas step and the foreground under the pointer. Ink's hover
 * step is its current row's surface, one faint step off the rail, so in the rail ink hovers on its
 * canvas instead: a step darker than the rail, while the current cell is a step lighter.
 */
export const entryIdle =
  "text-muted hover:bg-hover [[data-theme=ink]_&]:hover:bg-canvas hover:text-foreground"

/**
 * The current entry: a tint of the accent (step 100 in light, the selected tint in dark) with its
 * text and icon in the selected colour, so it differs from a hovered entry's neutral fill. Ink
 * colours it with `--color-nav-active` on its track step (0.40 lightness on a 0.26 rail): its own
 * `--color-surface-active` (0.30) is too close to the rail to find the page by. Forced colours drop
 * every fill, so there a 2 px outline in the text colour marks it instead.
 */
export const entryCurrent =
  "bg-[var(--color-surface-active,var(--color-accent-100))] dark:bg-[var(--color-surface-active,var(--color-selected-soft))] [[data-theme=ink]_&]:dark:bg-(--color-track) text-[color:var(--color-nav-active,var(--color-selected-text))] font-semibold forced-colors:outline-2 forced-colors:outline-solid forced-colors:outline-[CanvasText]"

/**
 * The labels variant's mark on its current entry, on top of {@link entryCurrent}: a 3 px bar in
 * the current text colour on the entry's inner edge, the start edge of a column cell and the top
 * edge of a tab. A site's warm dark palette can leave the fill too faint to find the page by. The
 * bar is an absolutely placed, `aria-hidden` `<span>` ({@link CurrentBar}), so it takes no room and
 * moves nothing. It is not a pseudo-element or a background image, because axe cannot decide the
 * label's contrast under either, and it stays clear of the label's box. The icons variant keeps
 * the fill alone, and the sheet's rows draw no bar.
 */
export const entryCurrentBar: Record<Exclude<EntryPlace, "sheet">, string> = {
  rail:
    "pointer-events-none absolute inset-y-3 start-0 w-[3px] rounded-full bg-[var(--color-nav-active,var(--color-selected-text))]",
  tab:
    "pointer-events-none absolute inset-x-3 top-0 h-[3px] rounded-full bg-[var(--color-nav-active,var(--color-selected-text))]",
}

/** The bar {@link entryCurrentBar} describes, as the first child of the current entry's control. */
export function CurrentBar(props: { place: Exclude<EntryPlace, "sheet"> }): JSX.Element {
  return <span class={entryCurrentBar[props.place]} aria-hidden="true" data-current-bar="" />
}

/**
 * The primary action: `Button`'s primary fill. In the dark palettes that fill, step 600, is about
 * 2.7:1 against the rail's surface, so a border in step 400 draws its edge at 3:1 or more.
 */
export const entryPrimary =
  "border border-transparent bg-accent-900 text-accent-foreground hover:bg-accent-800 dark:border-accent-400 dark:bg-accent-600 dark:hover:bg-accent-700"

/**
 * What every entry shares: a rounded, focusable cell whose colours ease under motion-safe. The
 * outline colour is left out of the transition, so the focus ring shows at once, not over 150 ms.
 */
const entryBase = join(
  "relative flex min-w-0 cursor-pointer items-center rounded-primary text-xs font-medium motion-safe:transition-[color,background-color,border-color] motion-safe:duration-150",
  focusRing,
)

/**
 * A desktop cell of the icons variant: a 48 px square with the icon centred. On a screen with no
 * hover, where a tooltip cannot appear, it takes the labels variant's shape instead.
 */
export const iconsCell =
  "size-12 justify-center [@media(hover:none)]:h-auto [@media(hover:none)]:min-h-14 [@media(hover:none)]:w-16 [@media(hover:none)]:flex-col [@media(hover:none)]:gap-1 [@media(hover:none)]:px-0 [@media(hover:none)]:py-2"

/**
 * A desktop cell of the labels variant: 80 px wide, at least 56 tall, the label under the icon.
 * 4 px of side padding leave a label 72 px, so "How I work" fits on one line with room around it.
 */
export const labelsCell = "min-h-14 w-20 flex-col justify-center gap-1 px-1 py-2 text-center"

/** The cell classes of each variant in the desktop column. */
export const railCell: Record<RailVariant, string> = { icons: iconsCell, labels: labelsCell }

const entryPlace: Record<Exclude<EntryPlace, "rail">, string> = {
  // No side padding in a tab, and 1 px on each side of its `<li>`: the 4 px each used to take made
  // a nine-letter label such as "Dashboard" truncate in a fifth of a 390 px bar. The bar's two
  // outer ends keep 4 px, so the first and last tabs' focus ring stays on screen.
  tab: "h-full w-full flex-col justify-center gap-1 px-0 py-1 text-center",
  // `text-start`: a `<button>` centres its text by default, unlike a link in the next row.
  sheet: "min-h-11 w-full gap-3 px-3 py-2 text-start text-sm",
}

/**
 * A tab's label, More's included: medium even on the current tab, see {@link labelClasses}. Its
 * 1 px of side padding counts in its tab's width, so two neighbouring labels never touch.
 */
export const tabLabel = "min-w-0 max-w-full truncate px-px tracking-tight font-medium"

/**
 * The label's text in a desktop cell, centred under the icon. It wraps only between words, and a
 * single word wider than the cell, such as "Notifications", is hyphenated where the browser has a
 * dictionary for the page's `lang`; it is never split between two letters with no hyphen. In the
 * labels variant it stops at two lines and ends in an ellipsis. In the icons variant on a screen
 * with no hover, the label is shown the same way and reaches 4 px past each side of its 64 px
 * cell, the column's full 72 px, so a word such as "Notifications" fits centred without a hyphen.
 */
const cellLabelText =
  "min-w-0 max-w-full text-center leading-4 tracking-tight line-clamp-2 break-normal hyphens-auto text-ellipsis"

/**
 * The label in each place. In the icons variant it is visually hidden and names the cell; on a
 * screen with no hover it shows under the icon, as in the labels variant. A desktop entry with no
 * icon always shows its label. A tab's label stays medium when its tab is current, so it keeps the
 * width it has at rest and a label that fits idle never truncates once it is the current page.
 *
 * Every label's own `<span>` takes `dir="auto"`: the ellipsis sits at the end of the box that clips,
 * so an English label in a right-to-left shell would otherwise lose its start. A sheet row's label
 * is only as wide as its text, or `dir="auto"` would move a short one to the row's far side.
 */
function labelClasses(place: EntryPlace, variant: RailVariant, hasIcon: boolean): string {
  if (place === "tab") return tabLabel
  if (place === "sheet") return "min-w-0 truncate"
  if (variant === "labels" || !hasIcon) return cellLabelText
  return iconsCellLabel
}

/**
 * The label of an icons-variant cell with an icon, such as the connection's. Hidden only where the
 * screen can hover, so on a touch screen nothing undoes `sr-only` and the label keeps the clamp's
 * `overflow: hidden`.
 */
export const iconsCellLabel = join(
  cellLabelText,
  "[@media(hover:hover)]:sr-only [@media(hover:none)]:-mx-1 [@media(hover:none)]:max-w-none [@media(hover:none)]:self-stretch",
)

/**
 * A counter's badge: the accent in light, step 400 with dark text in the dark palettes. A ring in
 * the surface colour makes it read as cut out of the icon it sits on.
 */
const badge =
  "h-5 min-w-5 shrink-0 rounded-full bg-accent-900 px-1 text-center text-xs leading-5 font-semibold text-accent-foreground dark:bg-accent-400 dark:text-canvas"
const badgeRing = "ring-2 ring-surface"

/**
 * Where the badge sits: on the icon's top-right corner, or at the end of a sheet row. In the tab
 * bar's last slot, nothing past it to spill into, the badge's start stops 20 px before its target's
 * end, or 28 px for "99+" (29 px wide), so with its 2 px ring it ends inside the slot's 4 px end
 * padding: on a narrow last tab it slides over its icon instead of off the page.
 */
function badgeClasses(place: EntryPlace, variant: RailVariant, text: string): string {
  if (place === "sheet") return cn(badge, "ms-auto")
  if (place === "tab") {
    return cn(
      badge,
      badgeRing,
      "absolute top-1 start-1/2 ms-2",
      text.length > 2
        ? "[li:last-child>*>&]:start-[min(50%,100%_-_2.25rem)]"
        : "[li:last-child>*>&]:start-[min(50%,100%_-_1.75rem)]",
    )
  }
  if (variant === "labels") {
    return cn(badge, badgeRing, "absolute top-1 start-1/2 ms-2")
  }
  return cn(badge, badgeRing, "absolute top-1 end-1")
}

/**
 * The tooltip of a desktop cell. It is `fixed`, so the scrolling list does not clip it, at the
 * column's inline-end edge plus 8 px and the cell's vertical middle, which {@link placeTip} writes onto it
 * as `--rail-tip-x` and `--rail-tip-y`. Only the last cell entered or focused
 * gets `data-active`. Inactive hints stay invisible but laid out so even a newly mounted cell
 * transitions from a hidden state on its first hover.
 *
 * It shows 300 ms after the pointer comes to rest on the cell, or at once when the cell's control
 * has keyboard focus, and hides at once when neither holds: only the shown state carries the fade,
 * so leaving runs no transition. The delay is a delay, not an animation, so it stays under reduced
 * motion; only the fade is motion-safe. It is hidden while the cell's
 * menu is open, after Escape, and always on a screen with no
 * hover. A transparent strip before it covers the gap back to the cell, so the pointer can rest on
 * the hint (WCAG 1.4.13).
 */
export const tooltip =
  "fixed top-[var(--rail-tip-y)] start-[var(--rail-tip-x)] z-40 block -translate-y-1/2 invisible opacity-0 transition-[visibility] duration-0 data-[active]:group-hover/cell:visible data-[active]:group-hover/cell:opacity-100 data-[active]:group-hover/cell:delay-300 data-[active]:group-hover/cell:motion-safe:transition-[opacity,visibility] data-[active]:group-hover/cell:motion-safe:duration-150 data-[active]:group-has-[:focus-visible]/cell:visible data-[active]:group-has-[:focus-visible]/cell:opacity-100 data-[active]:group-has-[:focus-visible]/cell:delay-0 data-[active]:group-has-[:focus-visible]/cell:motion-safe:transition-[opacity,visibility] data-[active]:group-has-[:focus-visible]/cell:motion-safe:duration-150 group-has-[[aria-expanded=true]]/cell:hidden [@media(hover:none)]:hidden before:absolute before:inset-y-0 before:end-full before:w-6"
const tooltipBubble =
  "block max-w-xs rounded-control bg-foreground px-2 py-1 text-xs font-medium text-canvas shadow-popover"

/** The wrapper every desktop cell sits in: the hover group its tooltip reads. */
export const cellGroup = "group/cell relative flex flex-col items-center"

/** A desktop cell's tooltip, hidden from assistive technology: the cell's name already says it. */
export function RailTooltip({ children }: { children: ComponentChildren }): JSX.Element {
  return (
    <span class={tooltip} aria-hidden="true" data-rail-tip="" data-e2e="rail-shell-tooltip">
      <span class={tooltipBubble}>{children}</span>
    </span>
  )
}

/**
 * The variant of the `Rail` a cell is drawn in, which `Rail` provides to its slots, so a
 * {@link RailCell} in the labels variant draws no tooltip without the caller saying so. Outside a
 * `Rail` it is `"icons"`, the cell's shape before the labels variant existed.
 */
export const RailVariantContext = createContext<RailVariant>("icons")

/** {@link RailCell}'s props. */
export interface RailCellProps {
  /** The tooltip's words, such as the control's name. Hidden from assistive technology. */
  tip: ComponentChildren
  /** The cell's control, such as a `Dropdown` trigger carrying `railFocusRing`. */
  children: ComponentChildren
  /** `data-e2e` on the cell's wrapper. */
  dataE2E?: string
}

/**
 * A desktop cell for caller content in `Rail`'s `top` or `bottom` slot, drawn like the rail's own:
 * the control with the rail's tooltip beside it, placed by `Rail` 8 px past the column, shown 300 ms
 * after the pointer rests or at once on keyboard focus, and hidden after Escape, while the control's
 * menu is open (`aria-expanded="true"`) and on a screen with no hover. In the labels variant, whose
 * cells print their label, it draws no tooltip, as the rail's own entries do there.
 */
export function RailCell({ tip, children, dataE2E }: RailCellProps): JSX.Element {
  const variant = useContext(RailVariantContext)
  return (
    <div class={cellGroup} data-rail-cell="" data-e2e={dataE2E}>
      {children}
      {variant === "icons" && <RailTooltip>{tip}</RailTooltip>}
    </div>
  )
}

/** Whether a counter is drawn at all: a positive number. */
export function hasCount(counter: number | undefined): counter is number {
  return typeof counter === "number" && counter > 0
}

/**
 * Whether a slot's render left nothing to draw: `null`, `undefined`, a boolean, an empty string,
 * or a list or fragment of those (including a precompiled JSX fragment whose `tpl` strings are
 * empty and whose `exprs` hold nothing to draw). A component that renders `null` is not detected,
 * since that needs a render.
 */
export function isEmptySlot(node: ComponentChildren): boolean {
  if (node === null || node === undefined || typeof node === "boolean" || node === "") return true
  if (isValidElement(node) && node.type === Fragment) {
    const props = node.props as {
      children?: ComponentChildren
      tpl?: readonly string[]
      exprs?: ComponentChildren
    }
    if (Array.isArray(props.tpl)) {
      return props.tpl.some((part) => part !== "") ? false : isEmptySlot(props.exprs)
    }
    return isEmptySlot(props.children)
  }
  return Array.isArray(node) && node.every((child) => isEmptySlot(child))
}

/** "99+" past 99: a badge has room for three characters. The accessible name keeps the count. */
function badgeText(count: number): string {
  return count > 99 ? "99+" : String(count)
}

/**
 * An entry's accessible name with its count, "Notes, 3 unread" (joined with the catalog's
 * separator, such as "،" in Arabic), or `undefined` without a count, so the entry is named by its
 * content. An `aria-label` rather than hidden text after the label: Chromium joins a visually
 * hidden (absolutely positioned) span to the name with a space.
 */
export function countedName(
  label: string,
  count: number | undefined,
  counterWords: (count: number) => string,
  translator: Translator<string> = ENGLISH,
): string | undefined {
  if (!hasCount(count)) return undefined
  const counter = counterWords(count)
  return translate(translator, "Rail.countedName", `${label}, ${counter}`, { label, counter })
}

/** A counter as the eye gets it: a badge hidden from assistive technology. */
export function CounterBadge(
  { count, place, variant = "icons" }: { count: number; place: EntryPlace; variant?: RailVariant },
): JSX.Element {
  const text = badgeText(count)
  return (
    <span
      class={badgeClasses(place, variant, text)}
      aria-hidden="true"
      data-e2e="rail-shell-counter"
    >
      {text}
    </span>
  )
}

/** Dots for the "More" slot; drawn here so the package gains no icon it does not already have. */
export function MoreDots(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" class="size-6 shrink-0" aria-hidden="true">
      <circle cx="5" cy="12" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="19" cy="12" r="1.75" />
    </svg>
  )
}

/**
 * Which entries are current, and how. An entry whose key is `currentKey`, or whose `href` equals
 * `currentPath`, is the page (`"page"`). With no such entry, the one whose `href` is the longest
 * prefix of `currentPath` up to a `/` holds the page inside its section (`"true"`): a note's page
 * under Notes. `"/"` never claims a section, or it would hold every page.
 */
export function currentStates(
  entries: readonly RailItem[],
  currentKey: string | undefined,
  currentPath: string | undefined,
  pathOnly?: RailItem,
): Map<RailItem, RailCurrent> {
  const states = new Map<RailItem, RailCurrent>()
  for (const entry of entries) {
    const byKey = entry !== pathOnly && currentKey !== undefined && entry.key === currentKey
    const byPath = entry.href !== undefined && currentPath !== undefined &&
      entry.href === currentPath
    if (byKey || byPath) states.set(entry, "page")
  }
  if (states.size > 0 || currentPath === undefined) return states
  let section: RailItem | undefined
  for (const entry of entries) {
    const href = entry.href
    if (href === undefined || href === "/" || !currentPath.startsWith(`${href}/`)) continue
    if (!section || href.length > (section.href ?? "").length) section = entry
  }
  if (section) states.set(section, "true")
  return states
}

/** The ports an entry reaches the app through, as `RailProps` documents them. */
export interface EntryPorts {
  /** A link entry's plain click, with its `href`; with no `onSelect`, a button's, with its key. */
  navigate?: (target: string) => void
  /** Which entry was chosen: every button click, and a link's plain click. */
  onSelect?: (key: string) => void
  /** The deprecated link port; wins over `navigate` for a link entry. */
  navigateLink?: (key: string, href: string) => void
}

/**
 * The router call a link entry's plain same-origin click makes in place of the browser's: the
 * deprecated `navigateLink(key, href)` when given, else `navigate(href)`. `undefined`, with
 * neither, leaves every click the browser's.
 */
export function linkNavigation(
  ports: EntryPorts,
  key: string,
  href: string,
): (() => void) | undefined {
  const { navigate, navigateLink } = ports
  if (navigateLink) return () => navigateLink(key, href)
  if (navigate) return () => navigate(href)
  return undefined
}

/**
 * A link entry's click. The router port from {@link linkNavigation} takes a plain same-origin
 * click and cancels the browser's own navigation, by `followLinkClick`'s rule; a plain click of any
 * origin then reports the entry through `onSelect` and runs `onChoose`. A modified click opens the
 * page elsewhere, so it is not a choice here: nothing is reported and the sheet stays open.
 *
 * @param anchorHref The anchor's own resolved address, which decides the origin test.
 */
export function clickLinkEntry(
  event: LinkClickEvent,
  anchorHref: string,
  item: { key: string; href: string },
  ports: EntryPorts,
  onChoose?: () => void,
): void {
  followLinkClick(event, {
    href: anchorHref,
    navigate: linkNavigation(ports, item.key, item.href),
  })
  if (!isPlainClick(event)) return
  ports.onSelect?.(item.key)
  onChoose?.()
}

/**
 * A button entry's click: `onSelect(key)` when given, else the deprecated `navigate(key)`, which
 * is what `navigate` meant before it took an `href`; then `onChoose`.
 */
export function clickButtonEntry(key: string, ports: EntryPorts, onChoose?: () => void): void {
  if (ports.onSelect) ports.onSelect(key)
  else ports.navigate?.(key)
  onChoose?.()
}

/** The shared props of one entry. */
export interface EntryProps extends EntryPorts {
  item: RailItem
  place: EntryPlace
  variant: RailVariant
  current: RailCurrent | undefined
  primary: boolean
  /**
   * Runs after the entry is chosen, and for a link only on a plain click; the sheet closes itself
   * through this.
   */
  onChoose?: () => void
  counterWords: (count: number) => string
  /** The words a key shortcut's hint shows, as {@link RailLabels.kbd}. */
  kbdLabels?: Partial<KbdLabels>
}

/**
 * An entry's `aria-keyshortcuts`: every single press of {@link RailItem.keyshortcuts}, separated
 * by spaces, or `undefined` without one. A sequence such as `"g x"` is shown, not announced.
 */
export function entryKeyShortcuts(
  keyshortcuts: readonly string[] | undefined,
  apple: boolean,
): string | undefined {
  return ariaKeyShortcutList(keyshortcuts ?? [], apple)
}

/**
 * A cell's tooltip words: the label, and the first of {@link RailItem.keyshortcuts} in brackets as
 * the platform writes it, such as "Search (Ctrl+K)" or "Search (⌘K)". A sequence's presses are
 * joined by {@link KbdLabels.then}, as `Kbd` joins them: "Transactions (G then X)". The `+` key is
 * {@link KbdLabels.plus} outside Apple platforms: "Zoom (Ctrl+Plus)", and "Zoom (⌘+)" on them.
 */
export function entryTip(
  label: string,
  keyshortcuts: readonly string[] | undefined,
  apple: boolean,
  kbdLabels: Partial<KbdLabels> = {},
): string {
  const first = keyshortcuts?.[0]
  if (first === undefined) return label
  const words = { ...KBD_LABELS, ...kbdLabels }
  const presses = sequenceSteps(first).map((press) =>
    keyFaces(press, apple, words).map((face) => face.text).join(apple ? "" : "+")
  )
  return `${label} (${presses.join(` ${words.then} `)})`
}

/**
 * The labels variant's key hint under a desktop cell's label: the first of
 * {@link RailItem.keyshortcuts} drawn with `Kbd`, in the cell's text colour (muted at rest, the
 * selected colour on the current entry), each key of a combination too. Hidden from assistive
 * technology, which hears `aria-keyshortcuts`, and shown only where the main pointer is fine. It
 * spans the cell's 4 px side padding, so "Ctrl + K" stays on one line, and a longer combination
 * wraps inside the cell.
 */
function KeyHint(
  { keys, apple, labels }: { keys: string; apple: boolean; labels?: Partial<KbdLabels> },
): JSX.Element {
  return (
    <span
      aria-hidden="true"
      data-rail-key-hint=""
      class="-mx-1 hidden self-stretch justify-center pointer-fine:flex [&_kbd]:text-current"
    >
      <Kbd
        keys={keys}
        apple={apple}
        labels={labels}
        class="flex-wrap justify-center"
      />
    </span>
  )
}

/**
 * One entry: a link when it has an `href`, its clicks as {@link clickLinkEntry} says, and a button
 * otherwise, as {@link clickButtonEntry} says. In the desktop column it is
 * wrapped in its cell, with the tooltip beside the control rather than inside it, so the tooltip
 * never joins the control's name.
 */
export function Entry(props: EntryProps): JSX.Element {
  const { item, place, variant, current, primary, navigate, onSelect, navigateLink, onChoose } =
    props
  const ports: EntryPorts = { navigate, onSelect, navigateLink }
  const { Icon, label, href, key, counter, attributes, keyshortcuts } = item
  const apple = useApplePlatform()
  // The tooltip's words come from the catalog as the key hint's `Kbd` does, so both say "dann".
  const kbdWords = useLabels("Kbd", KBD_LABELS, props.kbdLabels)
  const translator = useT()
  const shortcuts = entryKeyShortcuts(keyshortcuts, apple)
  const spoken = item.ariaLabel ?? label
  const name = countedName(spoken, counter, props.counterWords, translator) ?? item.ariaLabel
  const className = cn(
    entryBase,
    place === "rail" ? railCell[variant] : entryPlace[place],
    primary ? entryPrimary : current ? entryCurrent : entryIdle,
  )
  const barred = current !== undefined && !primary && variant === "labels" && place !== "sheet"
  // Only the labels column prints a hint: the icons variant has its tooltip, a phone no keys.
  const hint = place === "rail" && variant === "labels" ? keyshortcuts?.[0] : undefined
  const content = (
    <>
      {barred && <CurrentBar place={place} />}
      {Icon && (
        <span class="flex shrink-0" aria-hidden="true">
          <Icon class="size-6" />
        </span>
      )}
      <span class={labelClasses(place, variant, Icon !== undefined)} dir="auto">{label}</span>
      {hint !== undefined && <KeyHint keys={hint} apple={apple} labels={props.kbdLabels} />}
      {hasCount(counter) && <CounterBadge count={counter} place={place} variant={variant} />}
    </>
  )

  const control = href !== undefined
    ? (
      <a
        {...attributes}
        href={href}
        aria-current={current ?? "false"}
        aria-label={name}
        aria-keyshortcuts={shortcuts}
        class={className}
        onClick={(event) =>
          clickLinkEntry(event, event.currentTarget.href, { key, href }, ports, onChoose)}
        data-e2e="rail-shell-entry"
      >
        {content}
      </a>
    )
    : (
      <button
        {...attributes}
        type="button"
        aria-current={current ?? "false"}
        aria-label={name}
        aria-keyshortcuts={shortcuts}
        class={className}
        onClick={() => clickButtonEntry(key, ports, onChoose)}
        data-e2e="rail-shell-entry"
      >
        {content}
      </button>
    )

  if (place !== "rail") return control
  return (
    <div class={cellGroup} data-rail-cell="">
      {control}
      {variant === "icons" && Icon && (
        <RailTooltip>{entryTip(label, keyshortcuts, apple, kbdWords)}</RailTooltip>
      )}
    </div>
  )
}

/**
 * Write where a cell's tooltip goes: 8 px past the column's inline-end edge (its right edge, or its
 * left edge on a right-to-left page, where the column stands on the right), so every tooltip starts
 * on the same line, and at the cell's vertical middle in the window. `--rail-tip-x` is measured from
 * the window's inline-start side, which is where the tooltip's `start-` inset counts from. Read when
 * the hint is about to show, so a scrolled list or page never leaves it behind.
 */
export function placeTip(target: EventTarget | null, column: Element | null): void {
  const cell = (target as Element | null)?.closest?.("[data-rail-cell]")
  const tip = cell?.querySelector(":scope > [data-rail-tip]")
  if (!cell || !column || !(tip instanceof HTMLElement)) return
  const box = cell.getBoundingClientRect()
  const edge = column.getBoundingClientRect()
  const x = getComputedStyle(column).direction === "rtl"
    ? document.documentElement.clientWidth - edge.left
    : edge.right
  tip.style.setProperty("--rail-tip-x", `${x + 8}px`)
  tip.style.setProperty("--rail-tip-y", `${box.top + box.height / 2}px`)
  const previous = column.querySelector("[data-rail-tip][data-active]")
  if (previous !== tip) {
    previous?.removeAttribute("data-active")
    tip.setAttribute("data-active", "")
  }
}
