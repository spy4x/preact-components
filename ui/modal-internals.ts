/**
 * The decisions behind `Modal`, `HelpPopover` and `Lightbox`: backdrop hit-tests, which event
 * carries Escape, Tab wrapping and where focus goes back to on close. Apart from
 * the component so they can be tested without a browser. Not an entry point of the package: an app
 * imports `./modal.tsx` alone.
 *
 * @module
 */

/**
 * Whether a click on the backdrop dismisses a {@link Modal} that says nothing about the policy.
 *
 * Named so the component's default and the predicate's default are one value instead of two literals
 * that can drift: `Modal`'s own default is a documented part of its API, and a flip here is what
 * would switch the whole feature off. Lowercase deliberately — the guide's helper lists treat a
 * PascalCase value export as a component unless an exception is declared, and this is a value.
 */
export const backdropDismissesByDefault = true

/** Anything the browser can move focus to. Narrower than `HTMLElement`, so a test can pass a stub. */
export interface FocusableElement {
  focus: () => void
}

/** Rectangle in viewport coordinates: a structural subset of `DOMRect`, so tests need no DOM. */
export interface DialogRect {
  left: number
  top: number
  right: number
  bottom: number
}

/** The two identities a backdrop hit-test compares. */
export interface BackdropHitTarget {
  /** `event.target` for the click. */
  target: unknown
  /** The dialog element itself. */
  dialog: unknown
}

/**
 * Whether a click landed on the dialog's backdrop rather than on the dialog's content.
 *
 * This is what the platform does *not* give: a modal `<dialog>` fills the viewport and paints its
 * box in the middle, so a click on the dimmed area arrives with the *dialog* as `event.target` while
 * a click on the content arrives with a descendant. Target identity is the first half. Geometry is
 * the second, because a click on the dialog's own box outside its content — margin, border, padding
 * — also targets the dialog, and the box settled by `max-width` and `m-auto` is the only boundary
 * that matches what the user sees as the surface.
 *
 * Pure and exported precisely because the DOM harness this repository does not have could not cover
 * it: given a rect and two coordinates it is decidable with no browser and no rendering.
 *
 * @param hit `event.target` and the dialog element.
 * @param rect The dialog's client rect at click time.
 * @param x Click coordinate, viewport space.
 * @param y Click coordinate, viewport space.
 * @returns `true` when the click is outside the dialog's box and on the dialog element itself.
 */
export function isBackdropClick(
  hit: BackdropHitTarget,
  rect: DialogRect,
  x: number,
  y: number,
): boolean {
  if (hit.target !== hit.dialog) return false
  return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom
}

/**
 * Whether one click should dismiss the dialog.
 *
 * The decision layer over {@link isBackdropClick}: a disabled `closeOnBackdrop` refuses before the
 * hit-test is consulted at all, so a click on the dialog's own margin can never dismiss a panel the
 * caller marked as destructive.
 *
 * @param event The click event; only its target and coordinates are read.
 * @param rect The dialog's client rect at click time.
 * @param dialog The dialog element.
 * @param closeOnBackdrop Caller policy; defaults to `true`.
 * @returns `true` when the caller should route a close through its port.
 */
export function backdropClickDismisses(
  event: MouseEvent,
  rect: DialogRect,
  dialog: unknown,
  closeOnBackdrop = backdropDismissesByDefault,
): boolean {
  if (!closeOnBackdrop) return false
  return isBackdropClick({ target: event.target, dialog }, rect, event.clientX, event.clientY)
}

/**
 * Whether the dialog still holds the focused element.
 *
 * The close-time reading, exported so a caller can report or assert it rather than re-deriving it. It
 * is deliberately **not** part of {@link shouldRetargetFocus}'s decision — see there for the bug that
 * came from gating a restore on this value.
 *
 * @param dialog The dialog.
 * @param activeElement `document.activeElement` at close time.
 * @returns `true` when focus is inside the dialog, `false` when it is not, or `false` when the active
 * element arrived as `null`.
 */
export function dialogHeldFocus(
  dialog: { contains: (element: unknown) => boolean },
  activeElement: unknown,
): boolean {
  if (activeElement === null || activeElement === undefined) return false
  // One cast, at the one place the DOM's own types are narrower than the port: `Node.contains` takes
  // `Node | null` while this decision only asks "is focus inside the dialog".
  return dialog.contains(activeElement as Node | null)
}

/**
 * The key that asks a {@link Modal} to close.
 *
 * Named, and read by both the handler and its tests, so the string is one value instead of a literal
 * in a comparison that a test would have to restate.
 */
export const DISMISS_KEY = "Escape"

/**
 * Whether a keyboard event is a request to dismiss the dialog.
 *
 * Pure, and the whole rule the dialog's `keydown` handler applies: Escape, pressed in this dialog
 * rather than in a dialog nested inside it (whose own Escape must not close this one too), and not
 * while an input method composes (its Escape cancels the word, not the dialog). Where the platform
 * honours `closedby`, its own Escape path is disabled by `closedby="none"` because the `cancel` event
 * is not cancelable — see the handler's comment — so this predicate plus `requestClose` *is* the
 * Escape behaviour there, not a decoration on top of the platform's. Where it does not, uncancelled
 * Escape is handled by the platform's `cancel` event, while a `defaultPrevented` Escape that was not
 * stopped (such as a closed `Combobox` or `TagInput`) never fires `cancel` and is handled here; see
 * {@link escapeCloseStrategy}.
 *
 * @param event The keyboard event.
 * @param open Whether the dialog is still open; a dismissed dialog is not asked to close twice.
 * @param ownDialog Whether the event's target is this dialog or inside it with no other `<dialog>`
 *   between them; `false` for a target nested in another dialog, or one that is unknown.
 * @param onlyPrevented When `true`, accepts only a `defaultPrevented` event so uncancelled Escape
 *   stays with the platform's `cancel` listener. When `false`, `defaultPrevented` is ignored.
 * @returns `true` when the event should be routed through the close port.
 */
export function isDismissKey(
  event: { key: string; isComposing?: boolean; defaultPrevented?: boolean },
  open: boolean,
  ownDialog: boolean,
  onlyPrevented = false,
): boolean {
  if (!open || !ownDialog || event.isComposing) return false
  if (onlyPrevented && !event.defaultPrevented) return false
  return event.key === DISMISS_KEY
}

/**
 * Whether a dialog implementation knows the `closedby` attribute.
 *
 * The support floor this component is written against: `closedby` is honoured by Chrome/Edge 134+
 * and Firefox 141+, and by **no shipping WebKit** — Safari has it in preview only. Presence on the
 * prototype is the check, deliberately not the property's value: `closedBy` is a reflected IDL
 * accessor, so reading it on the prototype itself has no element to reflect and throws, while `"in"`
 * answers without invoking the getter.
 *
 * The prototype arrives as an argument rather than being read from a global here, because a global is
 * not a value a DOM-free suite can swap: {@link Modal} passes `globalThis.HTMLDialogElement?.prototype`
 * at effect time, and the tests pass plain objects.
 *
 * @param dialogPrototype `HTMLDialogElement.prototype`, or any object whose property chain should
 *   answer. Pass the prototype, not the constructor — a constructor carries no `closedBy` of its own.
 * @returns `true` when the implementation exposes `closedBy`, i.e. when the attribute is honoured.
 */
export function supportsClosedBy(dialogPrototype: unknown): boolean {
  if (dialogPrototype === null || dialogPrototype === undefined) return false
  // `in` throws on a primitive, and a capability check that throws inside an effect is worse than one
  // that reports no support.
  if (typeof dialogPrototype !== "object" && typeof dialogPrototype !== "function") return false
  return "closedBy" in dialogPrototype
}

/**
 * How Escape is handled on a platform, given whether it honours `closedby`.
 *
 * A decision table, and the only place this file encodes the support matrix. It is exported because
 * the two branches cannot both be observed from a DOM-free suite: which listener the effect registers
 * is a decision, so the decision is a value a test can hold.
 *
 * Where `closedby` is honoured, the attribute stops the platform's uncancellable close and the
 * component's own `keydown` listener is the whole Escape behaviour, so the port is *asked* before
 * anything closes and a refusal holds. Where it is not, the platform closes the dialog on an
 * uncancelled Escape itself, while a `defaultPrevented` Escape that was not stopped never fires
 * `cancel`; both `keydown` and `cancel` are registered and partitioned by `defaultPrevented` so one
 * Escape is still never routed through the port twice.
 */
export interface EscapeCloseStrategy {
  /** Register a `keydown` listener: the port is consulted before anything has closed. */
  readonly listensForKeydown: boolean
  /** Register a `cancel` listener: the platform is closing already and the port is told after. */
  readonly listensForCancel: boolean
  /**
   * Whether the close port's `false` keeps the dialog open on the uncancelled Escape path.
   *
   * `false` wherever {@link EscapeCloseStrategy.listensForCancel} is, and that is the difference that
   * matters: a refusal that cannot hold must not be reported as holding.
   */
  readonly refusalHolds: boolean
}

/**
 * Choose the Escape plan for a platform.
 *
 * @param closedBySupported Whether the platform honours `closedby`; see {@link supportsClosedBy}.
 * @returns The listeners to register and whether a refusal can hold on this platform.
 */
export function escapeCloseStrategy(closedBySupported: boolean): EscapeCloseStrategy {
  if (closedBySupported) {
    return { listensForKeydown: true, listensForCancel: false, refusalHolds: true }
  }
  return { listensForKeydown: true, listensForCancel: true, refusalHolds: false }
}

/** The listener surface {@link bindEscapeClose} needs: a structural subset of `HTMLDialogElement`. */
export interface EscapeCloseTarget {
  /**
   * Register a listener; the platform passes the event. Declared with method syntax, as the DOM does,
   * so the narrower `keydown` handler is accepted without a cast.
   */
  addEventListener(type: string, listener: (event: Event) => void): void
  /** Remove the same listener reference. */
  removeEventListener(type: string, listener: (event: Event) => void): void
}

/** The two handlers an {@link EscapeCloseStrategy} can ask for, keyed by the event they belong to. */
export interface EscapeCloseHandlers {
  /** Used for every Escape with `closedby`, and for `defaultPrevented` Escape without it. */
  keydown: (event: KeyboardEvent) => void
  /** Used for uncancelled Escape where `closedby` is ignored. */
  cancel: () => void
}

/**
 * Register the Escape listeners a strategy asks for, and hand back how to undo them.
 *
 * Structurally typed so the decision "which events carry Escape here" is drivable and assertable
 * with a stub target — this repository has no DOM, and a listener left behind or registered twice is
 * exactly the kind of defect that would otherwise reach a browser unobserved.
 *
 * @param target The dialog element, or a stub that records what was registered.
 * @param strategy The plan; see {@link escapeCloseStrategy}.
 * @param handlers Both handlers; each is registered when its strategy flag is set.
 * @param keydownTarget Where `keydown` is attached; defaults to `target`. `Modal` passes
 *   `document` so Escape still closes the topmost dialog when focus falls to `document.body`.
 * @returns Removes every registered listener, and nothing else.
 */
export function bindEscapeClose(
  target: EscapeCloseTarget,
  strategy: EscapeCloseStrategy,
  handlers: EscapeCloseHandlers,
  keydownTarget: EscapeCloseTarget = target,
): () => void {
  const unbind: (() => void)[] = []
  if (strategy.listensForKeydown) {
    // The DOM types a listener's parameter as `Event`; this handler narrows to the event it is
    // registered for, which `keydown` always delivers. One cast, at the one place the DOM's typing is
    // wider than the port — same shape as the cast in `dialogHeldFocus`.
    const listener = handlers.keydown as (event: Event) => void
    keydownTarget.addEventListener("keydown", listener)
    unbind.push(() => keydownTarget.removeEventListener("keydown", listener))
  }
  if (strategy.listensForCancel) {
    const listener = handlers.cancel
    target.addEventListener("cancel", listener)
    unbind.push(() => target.removeEventListener("cancel", listener))
  }
  return () => {
    for (const remove of unbind) remove()
  }
}

/** What {@link platformCloseHandler} needs: the strategy's verdict, the port and the state setter. */
export interface PlatformCloseDeps {
  /** Whether a refusal can hold on this path; see {@link EscapeCloseStrategy.refusalHolds}. */
  refusalHolds: boolean
  /** The caller's close port, notified and not consulted. */
  onClose?: () => boolean | void
  /** Settle the component's own open state. A no-op for a caller-owned (`open` prop) dialog. */
  settleOpen: (open: boolean) => void
  /** Undo the platform's close after the port refused it: show the dialog again once it closed. */
  reopen?: () => void
}

/**
 * Build the handler for a close the platform performs itself: Escape where `closedby` is ignored.
 *
 * This is the branch that removes the state desync the issue measured. The port cannot stop the
 * close: `cancel` is not cancelable — `preventDefault()` inside it is a no-op — and the dialog closes
 * whatever the port answers. So an accepted close settles the component's own open state, and a
 * refused one is undone through `reopen`: the open state, the caller's or the component's own, still
 * says open, so the dialog is shown again. Without `reopen` a refusal cannot be undone and the state
 * follows the dialog closed. Where the refusal could hold, the keydown path is in charge and this
 * handler is never registered.
 *
 * @param deps The strategy's verdict, the close port, the state setter and the re-show.
 * @returns The `cancel` listener.
 */
export function platformCloseHandler(deps: PlatformCloseDeps): () => void {
  return () => {
    const answer = deps.onClose?.()
    if (deps.refusalHolds) return
    if (answer === false && deps.reopen) return deps.reopen()
    deps.settleOpen(false)
  }
}

/**
 * Decide whether focus should go back to the element that opened the dialog.
 *
 * `true` exactly when a trigger was captured — that is the whole rule, and it carries no second
 * condition on purpose. The tempting one, "restore only if focus is still inside the dialog", was
 * written first and cannot decide anything: the restore runs while the dialog is closing and its
 * content is unmounting, so where focus sits at that moment is the platform's business, and the
 * reading cannot tell a caller who moved focus somewhere deliberate from a teardown that moved it
 * for them. With that guard in place the restore never ran in a real browser while every unit test
 * of the helper stayed green.
 *
 * The {@link dialogHeldFocus} reading is therefore something a caller can report, never a gate.
 *
 * What the restore exists for, and what covers it, is the focus-restore paragraph on {@link Modal}: no
 * check in this repository proves this call does anything, because the browser they run in hands
 * focus back without it.
 *
 * @param target Element captured before `showModal()`, or `null` if there was none.
 * @returns `true` when focus should be moved back to `target`.
 */
export function shouldRetargetFocus(target: FocusableElement | null): boolean {
  return target !== null
}

/**
 * Move focus back to a captured element.
 *
 * @param target Element captured before `showModal()`, or `null`.
 * @returns Whether focus was moved.
 */
export function restoreFocus(target: FocusableElement | null): boolean {
  if (!target) return false
  target.focus()
  return true
}

/** `Node.DOCUMENT_POSITION_PRECEDING`, spelled out so this file needs no DOM to load. */
const PRECEDING = 2
/** `Node.DOCUMENT_POSITION_FOLLOWING`, the same. */
const FOLLOWING = 4

/**
 * Where Tab or Shift+Tab should wrap to inside a dialog, or `undefined` to leave it to the browser.
 *
 * Tab with no stop after the focused element (the last stop, or something inside or after it)
 * wraps to the first stop. Shift+Tab with no stop before it (the first stop, or the dialog itself,
 * which contains every stop) wraps to the last. Every Tab between two stops is the browser's.
 *
 * @param stops The dialog's tab stops, in document order, already filtered to the rendered ones.
 * @param active `document.activeElement`.
 * @param backward Whether Shift was held.
 * @returns The stop to focus, or `undefined` when the browser's own move stays inside.
 */
export function tabWrapTarget<T extends Node>(
  stops: readonly T[],
  active: Node | null,
  backward: boolean,
): T | undefined {
  const [edge, wrapTo] = backward ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]]
  if (!edge || !wrapTo || !active) return undefined
  const beyond = backward ? PRECEDING : FOLLOWING
  if (active !== edge && !(edge.compareDocumentPosition(active) & beyond)) return undefined
  return wrapTo
}

/**
 * Keeps Tab and Shift+Tab inside `container`, as a modal does, by {@link tabWrapTarget}'s rule.
 * Any other key does nothing. Call it from a `keydown` listener on the container.
 *
 * @param event The key press.
 * @param container The dialog or panel whose rendered {@link TABBABLE} stops Tab cycles through.
 */
export function keepTabInside(event: KeyboardEvent, container: Element): void {
  if (!isTabWrapEvent(event, true, true)) return
  const stops = [...container.querySelectorAll<HTMLElement>(TABBABLE)]
    .filter((stop) =>
      stop.checkVisibility({ visibilityProperty: true }) && !stop.closest("[inert]")
    )
  const target = tabWrapTarget(stops, document.activeElement, event.shiftKey)
  if (!target) return
  event.preventDefault()
  target.focus()
}

/**
 * Decide whether a focus return that did not take should be tried once more, after the render.
 *
 * A `Modal` that unmounts in the same render as a dialog nested in it (a "Discard changes?" whose
 * confirm closes the form) restores first, while the nested dialog is still modal, so the trigger
 * cannot take focus; the teardown then drops it to the body. The retry runs only when focus was
 * lost and the trigger is still on the page: focus on any other element is someone's deliberate
 * move (a caller's `onClose`, a dialog still open), and it stays.
 *
 * @param connected Whether the trigger is still in the document.
 * @param activeElement `document.activeElement` at the retry.
 * @param body `document.body`.
 * @returns `true` when focus should be moved back to the trigger.
 */
export function shouldRetryFocusReturn(
  connected: boolean,
  activeElement: unknown,
  body: unknown,
): boolean {
  return connected && (activeElement === null || activeElement === body)
}

/**
 * Build the id of a dialog's title element.
 *
 * Exported rather than inlined so the `aria-labelledby` ↔ `id` correspondence is assertable without
 * rendering, and so the id is a named unit rather than a template literal buried in JSX. The prefix
 * earns its place in a devtools inspector: `modal-title-P0-1` says what the element is, where the
 * bare framework id says only that something generated it.
 *
 * @param base A per-component id from `useId()`. It is derived from the component's place in the
 *   render tree, which is what makes it unique on a page and identical between the server's render
 *   and the browser's — the two properties a module-level counter cannot have at once.
 * @returns The title element's id.
 */
export function dialogTitleId(base: string): string {
  return `modal-title-${base}`
}

const CONTROL =
  "a[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [tabindex]"

/** What Tab can stop on: controls that are neither disabled nor removed from the tab order. */
export const TABBABLE = `:is(${CONTROL}, [contenteditable]:not([contenteditable="false"]))` +
  `:not(:disabled, [tabindex^="-"])`

/** Edge sentinel that received focus inside a dialog's Tab loop. */
export type TabGuardEdge = "start" | "end"

/** Which end of a dialog's Tab stop list a guard wraps focus to. */
export type TabWrapDirection = "first" | "last"

/**
 * Choose which end of a dialog's Tab stops a `[data-tab-guard]` sentinel wraps focus to.
 *
 * The trailing sentinel always wraps to the first stop. The leading sentinel wraps to the first
 * stop only when forward Tab stepped onto it from the `<dialog>` element itself; every other entry
 * (such as Shift+Tab from the first stop or leaving a leading iframe) wraps to the last stop.
 *
 * @param edge Which sentinel received focus.
 * @param fromDialog Whether `event.relatedTarget` was the `<dialog>` element.
 * @param lastTabBackward Whether the most recent Tab keydown on the dialog carried Shift.
 * @returns `"first"` or `"last"`.
 */
export function guardWrapDirection(
  edge: TabGuardEdge,
  fromDialog: boolean,
  lastTabBackward: boolean,
): TabWrapDirection {
  if (edge === "end") return "first"
  return fromDialog && !lastTabBackward ? "first" : "last"
}

/**
 * Focus the first or last stop in `stops` that accepts focus.
 *
 * Iterates inward so a browser that refuses `.focus()` on a stop (such as an unfocusable overflow
 * container) falls through to the next real stop instead of leaving focus on a guard sentinel.
 *
 * @param stops Ordered tabbable stops inside the dialog.
 * @param direction End of `stops` to start from.
 * @param getActive Reads the currently focused element (`() => document.activeElement`).
 * @returns The stop that accepted focus, or `undefined` if none did.
 */
export function focusEdgeStop<T extends FocusableElement>(
  stops: readonly T[],
  direction: TabWrapDirection,
  getActive: () => unknown,
): T | undefined {
  const start = direction === "first" ? 0 : stops.length - 1
  const step = direction === "first" ? 1 : -1
  for (let i = start; i >= 0 && i < stops.length; i += step) {
    const stop = stops[i]
    stop.focus()
    if (getActive() === stop) return stop
  }
  return undefined
}

/** A stop shape {@link collapseRadioGroups} needs: only radio metadata, with no DOM global. */
export interface RadioStop {
  tagName?: string
  type?: string
  name?: string
  checked?: boolean
  form?: unknown
}

const isNamedRadio = (stop: RadioStop) =>
  stop.tagName === "INPUT" && stop.type === "radio" && Boolean(stop.name)

/**
 * Collapse each named `<input type="radio">` group into its single Tab stop.
 *
 * Groups are keyed by `(form, name)` when `name` is non-empty; unnamed radios stay separate. A
 * group with a checked radio keeps only the last checked one. An unchecked group keeps `active` if
 * focus is already in the group, else the first radio when tabbing forward or the last when
 * tabbing backward.
 *
 * @param stops Visible tabbable stops in DOM order.
 * @param active Currently focused node (`document.activeElement`).
 * @param backward `true` for Shift+Tab, `false` for forward Tab.
 * @returns `stops` in DOM order with each named radio group reduced to one stop.
 */
export function collapseRadioGroups<T extends RadioStop>(
  stops: readonly T[],
  active: unknown,
  backward: boolean,
): readonly T[] {
  const groups = new Map<unknown, Map<string, T[]>>()
  for (const stop of stops) {
    if (!isNamedRadio(stop)) continue
    const form = stop.form ?? null
    let byName = groups.get(form)
    if (!byName) {
      byName = new Map()
      groups.set(form, byName)
    }
    const name = stop.name!
    const list = byName.get(name)
    if (list) list.push(stop)
    else byName.set(name, [stop])
  }
  if (groups.size === 0) return stops
  const chosen = new Set<T>()
  for (const byName of groups.values()) {
    for (const group of byName.values()) {
      const checked = group.findLast((radio) => radio.checked)
      if (checked) chosen.add(checked)
      else {
        const focused = group.find((radio) => radio === active)
        chosen.add(focused ?? (backward ? group.at(-1)! : group[0]))
      }
    }
  }
  return stops.filter((stop) => !isNamedRadio(stop) || chosen.has(stop))
}

const isScroll = (overflow: string) => overflow === "auto" || overflow === "scroll"

function isOverflowingScroller(el: Element): boolean {
  if (el.matches('[tabindex^="-"]')) return false
  const scrollY = el.scrollHeight > el.clientHeight
  const scrollX = el.scrollWidth > el.clientWidth
  if (!scrollY && !scrollX) return false
  const style = getComputedStyle(el)
  return (scrollY && isScroll(style.overflowY)) || (scrollX && isScroll(style.overflowX))
}

function collectTabStops(container: Element): HTMLElement[] {
  const raw: HTMLElement[] = []
  const scrollers = new Set<Element>()
  for (const el of container.querySelectorAll<HTMLElement>("*")) {
    if (el.hasAttribute("data-tab-guard")) continue
    const tabbable = el.matches(TABBABLE) &&
      (!el.hasAttribute("contenteditable") || el.isContentEditable || el.matches(CONTROL))
    const scroller = !tabbable && isOverflowingScroller(el)
    if (!tabbable && !scroller) continue
    if (
      !el.checkVisibility({ visibilityProperty: true }) ||
      el.closest("dialog") !== container ||
      el.closest("[inert]")
    ) continue
    raw.push(el)
    if (scroller) scrollers.add(el)
  }
  if (scrollers.size === 0) return raw
  const ancestors = new Set<Element>()
  const kept: HTMLElement[] = []
  for (let i = raw.length - 1; i >= 0; i--) {
    const el = raw[i]
    if (scrollers.has(el) && ancestors.has(el)) continue
    kept.push(el)
    for (let p = el.parentElement; p && p !== container; p = p.parentElement) {
      if (ancestors.has(p)) break
      ancestors.add(p)
    }
  }
  return kept.reverse()
}

/**
 * Whether a keyboard event should be checked for Tab wrapping inside a dialog.
 *
 * Ignores closed dialogs, events from a nested `<dialog>` or open popover, IME composition,
 * already-prevented events, and modified chords (`Ctrl+Tab`, `Meta+Tab`, `Alt+Tab`).
 *
 * @param event The keyboard event.
 * @param open Whether the dialog is still open.
 * @param ownDialog Whether the event target's nearest `<dialog>` is this dialog.
 * @param insidePopover Whether the event target sits inside an open `:popover-open` element.
 * @returns `true` when the dialog's Tab handler should track direction and block empty-modal Tab.
 */
export function isTabWrapEvent(
  event: {
    key: string
    isComposing?: boolean
    defaultPrevented?: boolean
    ctrlKey?: boolean
    metaKey?: boolean
    altKey?: boolean
  },
  open: boolean,
  ownDialog: boolean,
  insidePopover = false,
): boolean {
  if (!open || !ownDialog || insidePopover) return false
  if (event.isComposing || event.defaultPrevented) return false
  if (event.ctrlKey || event.metaKey || event.altKey) return false
  return event.key === "Tab"
}

/**
 * Return visible tabbable stops belonging directly to `container`, with each named radio group
 * collapsed to its single stop and `[data-tab-guard]` sentinels excluded.
 *
 * @param container The open `<dialog>` element.
 * @param active Currently focused node (`document.activeElement`).
 * @param backward `true` for Shift+Tab, `false` for forward Tab.
 * @returns Ordered tabbable stops inside `container`.
 */
export function modalTabStops(
  container: Element,
  active: unknown,
  backward: boolean,
): readonly HTMLElement[] {
  return collapseRadioGroups(collectTabStops(container), active, backward)
}

/**
 * Whether a `keydown` event heard on `document` belongs to `dialog`.
 *
 * Returns `true` when the event target sits inside `dialog` with no closer `<dialog>`, or when the
 * target sits outside every `<dialog>` while `dialog` is the topmost open `Modal` and every open
 * `:modal` dialog is in `stack` (so a `Lightbox` or `CommandPalette` above a `Modal` is never
 * bypassed).
 */
export function eventTargetsModal(
  closestDialog: unknown,
  dialog: unknown,
  stack: readonly unknown[],
  activeModals: readonly unknown[],
): boolean {
  if (closestDialog === dialog) return true
  if (closestDialog !== null) return false
  return stack.at(-1) === dialog && activeModals.every((el) => stack.includes(el))
}

/** Attributes synced onto a {@link Modal}'s body container while open. */
export interface ModalBodyScrollAttrs {
  readonly tabindex: "0" | null
  readonly role: "region" | null
  readonly "aria-labelledby": string | null
  readonly "aria-label": string | null
}

/**
 * Decide keyboard-focus and accessible-name attributes for a {@link Modal}'s body container.
 *
 * Sets `tabindex="0"` only while the body overflows so a non-scrolling dialog gains no extra Tab
 * stop. Names the region after the dialog heading (`hasTitle` + `headingId`) or `ariaLabel`, and
 * omits `role` and label attributes when neither is present so no dangling `aria-labelledby` is
 * written.
 */
export function modalBodyScrollAttrs(input: {
  overflows: boolean
  headingId: string
  hasTitle: boolean
  ariaLabel?: string
}): ModalBodyScrollAttrs {
  if (!input.overflows) {
    return { tabindex: null, role: null, "aria-labelledby": null, "aria-label": null }
  }
  if (input.hasTitle) {
    return { tabindex: "0", role: "region", "aria-labelledby": input.headingId, "aria-label": null }
  }
  if (input.ariaLabel?.trim()) {
    return {
      tabindex: "0",
      role: "region",
      "aria-labelledby": null,
      "aria-label": input.ariaLabel,
    }
  }
  return { tabindex: "0", role: null, "aria-labelledby": null, "aria-label": null }
}

/** A field shape {@link focusInitialField} needs: focusability and radio metadata, with no DOM global. */
export interface InitialField extends FocusableElement, RadioStop {}

/**
 * Focus the first field in `fields` that accepts focus, jumping to the last checked radio in the
 * same `(form, name)` group when that field is an unchecked named radio.
 *
 * Unnamed radios stay ungrouped. If the checked radio refuses `.focus()`, falls back to `field`
 * and continues through `fields` until something accepts focus.
 *
 * @param fields Eligible editable fields in DOM order.
 * @param getActive Reads the currently focused element (`() => document.activeElement`).
 * @returns The field that accepted focus, or `undefined` if none did.
 */
export function focusInitialField<T extends InitialField>(
  fields: readonly T[],
  getActive: () => unknown,
): T | undefined {
  for (const field of fields) {
    if (isNamedRadio(field) && !field.checked) {
      const form = field.form ?? null
      const checked = fields.findLast((r) =>
        isNamedRadio(r) && r.name === field.name && (r.form ?? null) === form && r.checked
      )
      if (checked) {
        checked.focus()
        if (getActive() === checked) return checked
      }
    }
    field.focus()
    if (getActive() === field) return field
  }
  return undefined
}
