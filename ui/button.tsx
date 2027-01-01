import { cn } from "@spy4x/preact-cn"
import { buttonClassesJoined, type ButtonSize, type ButtonVariant } from "./button-classes.ts"
import type { ComponentChildren, JSX, Ref, VNode } from "preact"
import { createButton } from "./button-base.tsx"
import type { HotkeyProps } from "./hotkeys.ts"

export type { ButtonSize, ButtonVariant } from "./button-classes.ts"

export interface ButtonProps
  extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "class">, HotkeyProps {
  variant?: ButtonVariant
  /**
   * Control height, defaults to `"md"`: at least 44 px tall on a phone (the `icon` variant a
   * 44 px square) and 36 px from the `sm` breakpoint up; `"lg"` is at least 44 px on a phone too
   * and 40 px from `sm`; `"sm"` is at least 44 px wide (replaced by a caller's `min-w-*`), at least
   * 44 px tall on a phone and 32 px tall from `sm` up (the `icon` variant a 44 px square on a phone
   * and 32 px from `sm` up). Every variant is the same height at a size. `"none"` sets no padding,
   * gap, text size or minimum height (and, on the `icon` variant, no box size), so the caller sizes
   * the button with its own `class`.
   */
  size?: ButtonSize | "none"
  /**
   * Utilities merged into the button's own through `cn`: a caller's `px-8` replaces the size's
   * padding. Only a utility of the same breakpoint is replaced: on the `md` and `lg` sizes a
   * caller's `size-12` or `min-h-8` replaces the phone value and leaves the `sm:` one (such as
   * `sm:size-9` or `sm:min-h-9`), so pass the `sm:` value too, or use `size="none"`. On the `sm`
   * size a caller's `min-h-9` on a text variant, or `size-12` on the `icon` variant, replaces the
   * desktop value and leaves the phone's 44 px, which only a `max-sm:` value (such as
   * `max-sm:min-h-0` or `max-sm:size-12`) replaces; a caller's `min-w-*` replaces `min-w-11` at all
   * widths. Narrowed from Preact's `Signalish<string>`: this package never renders a signal in
   * `class`.
   */
  class?: string
  children?: ComponentChildren
  /**
   * Work the button started is still running. The button shows a spinner, sets `aria-busy` and
   * `aria-disabled`, and ignores presses, but stays focusable, so focus is not lost mid-action.
   */
  busy?: boolean
  /** Shown instead of `children` while `busy`, such as "Saving…". Left out, the children stay. */
  busyLabel?: ComponentChildren
  /**
   * Combinations the app binds itself that also press this button, such as `["n"]` for a key that
   * opens the same dialog from any page. They are announced in `aria-keyshortcuts`, only while the
   * button is enabled and not busy, and the first shows in the tooltip, but the button binds none of
   * them. With `hotkey` too, `hotkey` comes first in both. A sequence such as `"g p"` is shown,
   * "G then P", but not announced: the attribute has no syntax for one. `hotkeyHint` and
   * `kbdLabels` apply as they do to `hotkey`.
   */
  keyshortcuts?: readonly string[]
}

/**
 * A {@link Button} that is a link: given `href`, it renders an `<a>` with the classes the same
 * `variant`, `size` and `class` give a `<button>`. A separate interface rather than a union inside
 * {@link ButtonProps}, so an `interface` that extends `ButtonProps` keeps compiling.
 */
export interface ButtonLinkProps extends
  Omit<
    JSX.AnchorHTMLAttributes<HTMLAnchorElement>,
    "class" | "href" | "target" | "download" | "onClick" | "size"
  >,
  HotkeyProps {
  /**
   * Any `data-*` attribute, such as an analytics event name. JSX accepts these on its own, but an
   * object literal typed `ButtonLinkProps` (a `PlanCard` action) needs them declared.
   */
  [dataAttribute: `data-${string}`]: string | undefined
  /** Where the link goes. Rendered as a real `href`, so the link works before any script runs. */
  href: string
  /**
   * Called with `href` on a plain click instead of the browser following the link — the app's
   * router, passed in. A click with a modifier, a middle click, another `target` or a `download`
   * stays the browser's, as on `Link`. Left out, every click is the browser's.
   */
  navigate?: (href: string) => void
  /** Narrowed from Preact's `Signalish<string>`: the click rule reads it as a plain value. */
  target?: string
  /** Narrowed from Preact's `Signalish<…>`: the click rule reads it as a plain value. */
  download?: string | boolean
  /** Runs first, on every click; call `preventDefault()` in it to keep `navigate` out of one. */
  onClick?: (event: JSX.TargetedMouseEvent<HTMLAnchorElement>) => void
  /**
   * Renders the link with no `href`, `role="link"` and `aria-disabled="true"`, dimmed like a
   * disabled button. Without `href` it is out of the tab order and a click goes nowhere, as a
   * disabled `<button>` is; screen readers still announce it as an unavailable link.
   */
  disabled?: boolean
  variant?: ButtonVariant
  /**
   * Control height, defaults to `"md"`: at least 44 px tall on a phone (the `icon` variant a
   * 44 px square) and 36 px from the `sm` breakpoint up; `"lg"` is at least 44 px on a phone too
   * and 40 px from `sm`; `"sm"` is at least 44 px wide (replaced by a caller's `min-w-*`), at least
   * 44 px tall on a phone and 32 px tall from `sm` up (the `icon` variant a 44 px square on a phone
   * and 32 px from `sm` up). Every variant is the same height at a size. `"none"` sets no padding,
   * gap, text size or minimum height (and, on the `icon` variant, no box size), so the caller sizes
   * the button with its own `class`.
   */
  size?: ButtonSize | "none"
  /** Utilities merged into the button's own; see {@link ButtonProps.class}. */
  class?: string
  children?: ComponentChildren
  /** Keys the app binds itself, shown and announced only; see {@link ButtonProps.keyshortcuts}. */
  keyshortcuts?: readonly string[]
}

/**
 * Compose the class list of a button without rendering one.
 *
 * Exported so sibling primitives (`CopyButton`, `Dropdown`) share one
 * definition of a button instead of copying utility strings. A caller's class is merged through
 * `cn`, so it replaces the button's own utility of the same group. An island that must not carry
 * `tailwind-merge` uses `buttonClassesJoined` from `./button-classes.ts` instead.
 *
 * @param variant Visual role, defaults to `"primary"`.
 * @param size Control height, defaults to `"md"`, which is at least 44 px on a phone and 36 px
 *   from `sm` up; `"lg"` is at least 44 px on a phone and 40 px from `sm`; `"sm"` is at least 44 px
 *   wide (replaced by a caller's `min-w-*`), at least 44 px tall on a phone and 32 px tall from
 *   `sm` up (the `icon` variant a 44 px square on a phone and 32 px from `sm` up). `"none"` adds
 *   no padding, gap, text size or box size.
 * @param className Extra utilities supplied by the caller.
 * @returns The `class` attribute value.
 */
export function buttonClasses(
  variant: ButtonVariant = "primary",
  size: ButtonSize | "none" = "md",
  className?: string,
): string {
  return cn(buttonClassesJoined(variant, size), className)
}

/**
 * {@link Button}'s two call shapes: given `href`, a link with an anchor's ref, or a native
 * `<button>` with its ref. The link comes first: in the other order TypeScript stops typing a
 * link's callbacks from context, and `navigate={(href) => …}` fails as an implicit `any`.
 */
export interface ButtonOverloads {
  (props: ButtonLinkProps & { ref?: Ref<HTMLAnchorElement> }): VNode | null
  (props: ButtonProps & { ref?: Ref<HTMLButtonElement> }): VNode | null
}

/**
 * Native button with the library's variant and size vocabulary, or a link that looks like one.
 *
 * Every other `button` attribute (`onClick`, `disabled`, `title`, `aria-*`, …) passes
 * straight through. `type` defaults to `"button"` so a button inside a form does not
 * submit it by accident; pass `type="submit"` when that is the intent.
 *
 * Given `href` ({@link ButtonLinkProps}), it renders an `<a>` with the classes the same `variant`,
 * `size` and `class` give the `<button>`, focus ring included. Its optional `navigate` port follows
 * the rule `Link` runs (`followLinkClick`): a plain click on a link to this page's origin routes,
 * every other click is the browser's. A disabled link drops its `href`; see {@link ButtonLinkProps.disabled}. `busy` is a
 * button's alone: a link starts no work of its own to wait on.
 *
 * Wrapped in `forwardRef` from `./forward-ref.ts` — this package's own, not `preact/compat`'s; see
 * that file for why. Preact strips `ref` off a function component's props and applies it to the
 * component instance instead of a DOM node, so a plain function here would make
 * `<Button ref={box} />` type-check and never reach the native `<button>`. `ref`'s type comes from
 * `ButtonProps` (via `JSX.ButtonHTMLAttributes<HTMLButtonElement>`), so it is already
 * `Ref<HTMLButtonElement>` — no cast needed at the call site; a link's is `Ref<HTMLAnchorElement>`.
 *
 * `busy` does not set `disabled`: a disabled button drops focus to `<body>`, so a keyboard user who
 * pressed Enter would lose their place. It sets `aria-disabled` instead and cancels the press, which
 * also stops a submit button from sending its form a second time. An icon button has no room for a
 * label, so the spinner takes the icon's place and `busyLabel` is not shown.
 *
 * The pure mark lets a bundler drop `Button`, and the `cn` it brings, from an island that imports
 * only a helper from a module that renders one.
 */
export const Button: ButtonOverloads = /* @__PURE__ */ createButton(buttonClasses)
