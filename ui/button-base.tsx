import { join } from "@spy4x/preact-cn/join"
import type { ButtonSize, ButtonVariant } from "./button-classes.ts"
import type { ButtonLinkProps, ButtonOverloads, ButtonProps } from "./button.tsx"
import { IconSpinner } from "@spy4x/preact-icons"
import type { Ref, RefObject, VNode } from "preact"
import { useCallback } from "preact/hooks"
import { forwardRef } from "./forward-ref.ts"
import { HotkeyHint } from "./hotkey-hint.tsx"
import { ariaKeyShortcutList, useApplePlatform, useHotkeyClick } from "./hotkeys.ts"
import { followLinkClick } from "./link.tsx"

/**
 * Composes a button's `class` from its variant, its size and the caller's class: `buttonClasses`
 * merges the caller's class through `cn`, `buttonClassesJoined` appends it.
 */
export type ButtonClassComposer = (
  variant: ButtonVariant,
  size: ButtonSize | "none",
  className?: string,
) => string

/** Cancels a press on a busy button: its own `onClick` never runs, and a form is not submitted. */
function ignorePress(event: MouseEvent): void {
  event.preventDefault()
}

/** Whether the props are a {@link ButtonLinkProps}: only the link form has an `href`. */
function isLinkProps(props: ButtonProps | ButtonLinkProps): props is ButtonLinkProps {
  return (props as ButtonLinkProps).href !== undefined
}

/** A disabled link's dimming: `:disabled` never matches an `<a>`, so it is written out. */
const disabledLinkClasses = "pointer-events-none opacity-50"

/** What a button with a key adds to its element: the announcement and the hint. */
interface HotkeyParts {
  /** The `aria-keyshortcuts` value, or `undefined` when no key can be announced. */
  shortcuts: string | undefined
  /** The `Kbd` hint, or `null`. */
  hint: VNode | null
}

/**
 * Gives a sequence's "then" the button's own text colour: the muted colour it has elsewhere is
 * unreadable on a hovered secondary button in the dark palette, and on a coloured button.
 */
const SEQUENCE_HINT_CLASS = "text-xs"

/** The {@link HotkeyParts} of a button without a key. */
const NO_HOTKEY: HotkeyParts = { shortcuts: undefined, hint: null }

/** The `<a>` a button renders when it is given `href`. */
function renderLink(
  {
    hotkey: _hotkey,
    hotkeyHint: _hotkeyHint,
    kbdLabels: _kbdLabels,
    keyshortcuts: _keyshortcuts,
    variant = "primary",
    size = "md",
    class: className,
    href,
    navigate,
    target,
    download,
    onClick,
    disabled = false,
    children,
    ...rest
  }: ButtonLinkProps,
  ref: Ref<HTMLAnchorElement> | null,
  { shortcuts, hint }: HotkeyParts,
  compose: ButtonClassComposer,
): VNode {
  if (disabled) {
    return (
      <a
        aria-keyshortcuts={shortcuts}
        {...rest}
        ref={ref}
        role="link"
        aria-disabled="true"
        class={compose(variant, size, join(disabledLinkClasses, className))}
      >
        {children}
        {hint}
      </a>
    )
  }
  return (
    <a
      aria-keyshortcuts={shortcuts}
      {...rest}
      ref={ref}
      href={href}
      target={target}
      download={download}
      class={compose(variant, size, className)}
      onClick={(event) => {
        onClick?.(event)
        followLinkClick(event, { href, navigate, target, download })
      }}
    >
      {children}
      {hint}
    </a>
  )
}

/** The native `<button>` a button renders without `href`. */
function renderButton(
  {
    hotkey: _hotkey,
    hotkeyHint: _hotkeyHint,
    kbdLabels: _kbdLabels,
    keyshortcuts: _keyshortcuts,
    variant = "primary",
    size = "md",
    class: className,
    type = "button",
    busy = false,
    busyLabel,
    children,
    ...rest
  }: ButtonProps,
  ref: Ref<HTMLButtonElement> | null,
  { shortcuts, hint }: HotkeyParts,
  compose: ButtonClassComposer,
): VNode {
  if (!busy) {
    return (
      <button
        aria-keyshortcuts={shortcuts}
        {...rest}
        ref={ref}
        type={type}
        class={compose(variant, size, className)}
      >
        {children}
        {hint}
      </button>
    )
  }

  return (
    <button
      aria-keyshortcuts={shortcuts}
      {...rest}
      ref={ref}
      type={type}
      class={compose(variant, size, className)}
      aria-busy="true"
      aria-disabled="true"
      onClick={ignorePress}
    >
      <IconSpinner class="size-4" />
      {variant === "icon" ? null : busyLabel ?? children}
      {hint}
    </button>
  )
}

/**
 * Build a button component: everything `Button` renders and does, with its classes composed by
 * `compose`. `Button` passes `buttonClasses`, which merges a caller's class through `cn`; a library
 * component whose island must not carry `tailwind-merge` passes `buttonClassesJoined`. This module
 * imports no `cn`, so such an island never reaches it.
 *
 * @param compose Composes the `class` of every element the component renders.
 * @returns A component with `Button`'s call shapes and ref forwarding.
 */
export function createButton(compose: ButtonClassComposer): ButtonOverloads {
  return forwardRef<
    HTMLButtonElement | HTMLAnchorElement,
    ButtonProps | ButtonLinkProps
  >("Button", function Button(props, ref) {
    if (props.hotkey !== undefined || props.keyshortcuts?.length) {
      return <HotkeyButton {...props} forwardedRef={ref} compose={compose} />
    }
    return isLinkProps(props)
      ? renderLink(props, ref as Ref<HTMLAnchorElement> | null, NO_HOTKEY, compose)
      : renderButton(props, ref as Ref<HTMLButtonElement> | null, NO_HOTKEY, compose)
    // One implementation takes either form's ref, which a ref typed for one element cannot be
    // assigned to; the overloads are what tie each form to its own element's ref.
  }) as ButtonOverloads
}

/**
 * One callback ref that fills the button's own ref and the caller's, kept stable across renders
 * so Preact does not detach and reattach the caller's ref each time.
 */
function useMergedRef<Node>(
  own: RefObject<Node>,
  theirs: Ref<Node> | null,
): (node: Node | null) => void {
  return useCallback((node: Node | null) => {
    own.current = node
    if (typeof theirs === "function") theirs(node)
    else if (theirs !== null) theirs.current = node
  }, [own, theirs])
}

/**
 * A button with a `hotkey` or `keyshortcuts`: its own component, so a button with neither runs no
 * hook and renders exactly the element it always has. Going from neither to either therefore
 * remounts the element. Only `hotkey` is bound.
 */
function HotkeyButton(
  { forwardedRef, compose, ...props }: (ButtonProps | ButtonLinkProps) & {
    forwardedRef: Ref<HTMLButtonElement | HTMLAnchorElement> | null
    compose: ButtonClassComposer
  },
): VNode {
  const { hotkey, hotkeyHint, kbdLabels, keyshortcuts = [], variant } = props
  const link = isLinkProps(props)
  // A disabled or busy button binds nothing. A `disabled` given as a signal still binds, and
  // `clickByHotkey` refuses the press then, as it does for a disabled `<fieldset>` around it.
  const idle = props.disabled !== true && (link || (props as ButtonProps).busy !== true)
  const own = useHotkeyClick<HTMLButtonElement | HTMLAnchorElement>(hotkey, { enabled: idle })
  const apple = useApplePlatform()
  const ref = useMergedRef(own, forwardedRef)
  const announced = hotkey === undefined ? keyshortcuts : [hotkey, ...keyshortcuts]
  const parts: HotkeyParts = {
    shortcuts: ariaKeyShortcutList(announced, apple),
    hint: announced.length > 0 && (hotkeyHint ?? variant !== "icon")
      ? (
        <HotkeyHint
          keys={announced[0]}
          apple={apple}
          labels={kbdLabels}
          sequenceClass={SEQUENCE_HINT_CLASS}
        />
      )
      : null,
  }
  return link
    ? renderLink(props, ref as Ref<HTMLAnchorElement>, parts, compose)
    : renderButton(props as ButtonProps, ref as Ref<HTMLButtonElement>, parts, compose)
}
