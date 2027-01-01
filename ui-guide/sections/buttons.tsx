import {
  Button,
  type ButtonSize,
  type ButtonVariant,
  Cluster,
  CopyButton,
  Input,
  Link,
  Stack,
  ThemeToggle,
  useSucceeded,
} from "@spy4x/preact-ui"
import { useSignal } from "@preact/signals"
import { createThemeStore } from "@spy4x/preact-signals/theme"
import { useEffect, useRef, useState } from "preact/hooks"
import { IconPlus } from "@spy4x/preact-icons"
import { entries } from "../record.ts"
import { DemoNote } from "./demo-note.tsx"
import type { DemoFragment } from "../registry.ts"

/** One label per variant — a variant with no label does not compile. */
const variants: Record<ButtonVariant, string> = {
  primary: "Primary",
  secondary: "Secondary",
  outline: "Outline",
  ghost: "Ghost",
  icon: "Icon",
  danger: "Danger",
  "danger-ghost": "Danger ghost",
}

const sizes: Record<ButtonSize, string> = {
  sm: "sm",
  md: "md",
  lg: "lg",
}

/** One row per size, every variant in it, with the size named in a fixed-width first column. */
function ButtonMatrix() {
  const pressed = useSignal(true)
  return (
    <Stack gap="sm">
      {entries(sizes).map(([size, sizeLabel]) => (
        <Cluster key={size} align="baseline" class="flex-nowrap">
          <span class="w-16 shrink-0 text-xs text-muted">{sizeLabel}</span>
          <Cluster>
            {entries(variants).map(([variant, label]) => (
              <Button key={variant} variant={variant} size={size} title={`${variant} ${size}`}>
                {variant === "icon" ? <IconPlus class="size-4" /> : label}
              </Button>
            ))}
          </Cluster>
        </Cluster>
      ))}
      <Cluster align="baseline" class="flex-nowrap">
        <span class="w-16 shrink-0 text-xs text-muted">toggle</span>
        <Button
          variant="outline"
          title="outline toggle"
          aria-pressed={pressed.value}
          onClick={() => pressed.value = !pressed.value}
        >
          Bold
        </Button>
      </Cluster>
      <Cluster align="baseline" class="flex-nowrap">
        <span class="w-16 shrink-0 text-xs text-muted">disabled</span>
        <Cluster>
          <Button disabled>Disabled</Button>
          <Button variant="danger" disabled>Disabled danger</Button>
        </Cluster>
      </Cluster>
    </Stack>
  )
}

/**
 * Proves the button is a real control rather than a styled div: the counter only moves if
 * `onClick` reaches the native element, which is where every other button attribute goes too.
 *
 * "Focus via ref" proves `Button` forwards its own `ref` to that native `<button>` as well:
 * Preact strips `ref` off a function component's props and applies it to the component instance
 * instead, so a plain function here would make the ref resolve to something `.focus()` throws on.
 * `pages/checks/ui.ts` drives this trigger and reads `document.activeElement`.
 */
function ButtonClickDemo() {
  const clicks = useSignal(0)
  const clickMeRef = useRef<HTMLButtonElement>(null)
  return (
    <Cluster>
      <Button ref={clickMeRef} onClick={() => clicks.value += 1} data-e2e="ref-target">
        Click me
      </Button>
      <Button variant="outline" onClick={() => clicks.value = 0} disabled={clicks.value === 0}>
        Reset
      </Button>
      <Button
        variant="outline"
        data-e2e="ref-focus"
        onClick={() => clickMeRef.current?.focus()}
      >
        Focus via ref
      </Button>
      <span class="text-sm text-muted">
        clicked {clicks.value} {clicks.value === 1 ? "time" : "times"}
      </span>
    </Cluster>
  )
}

/**
 * `Button` given `href`: a link that looks like the button beside it. The first has a `navigate`
 * port that only records where it was asked to go, so a plain click shows its href below instead
 * of leaving the page, while a Ctrl, Meta, Shift, Alt or middle click opens it the browser's way.
 * The JSR link has the same port, but it points at another site, which a router cannot open, so
 * every click on it is the browser's. The disabled one has no href. The last is `size="none"`, sized by its own class.
 * `pages/checks/ui.ts` drives the first with real clicks and measures its focus ring.
 */
function ButtonLinkDemo() {
  const navigated = useSignal<string[]>([])
  return (
    <Stack gap="sm">
      <Cluster>
        <Button
          href="#/system"
          data-e2e="button-link-routed"
          navigate={(href) => navigated.value = [...navigated.value, href]}
        >
          Open the system page
        </Button>
        <Button
          href="https://jsr.io/@spy4x/preact-ui"
          variant="outline"
          data-e2e="button-link-foreign"
          navigate={(href) => navigated.value = [...navigated.value, href]}
        >
          The package on JSR
        </Button>
        <Button href="#/system" variant="outline" disabled data-e2e="button-link-disabled">
          Disabled link
        </Button>
        <Button href="#/system" variant="secondary" size="none" class="px-6 py-3">
          size="none", sized by class
        </Button>
      </Cluster>
      <span class="text-sm text-muted" data-e2e="button-link-navigated">
        {navigated.value.length === 0
          ? "navigate not called yet"
          : `navigate called ${navigated.value.length} ${
            navigated.value.length === 1 ? "time" : "times"
          }, last with ${navigated.value.at(-1)}`}
      </span>
    </Stack>
  )
}

/**
 * A press on "Confirm" makes it busy until "Finish" ends the work, standing in for a request.
 * The count proves a busy button ignores presses: it moves once however often Confirm is pressed.
 * Confirm also answers to Shift+B, with no hint, to prove a busy button announces no shortcut.
 * `pages/checks/ui.ts` and `pages/e2e/ui/button.spec.ts` drive both buttons with real key presses.
 */
function BusyButtonDemo() {
  const busy = useSignal(false)
  const confirmations = useSignal(0)
  return (
    <Cluster>
      <Button
        busy={busy.value}
        busyLabel="Confirming…"
        hotkey="shift+b"
        hotkeyHint={false}
        data-e2e="busy-confirm"
        onClick={() => {
          busy.value = true
          confirmations.value += 1
        }}
      >
        Confirm
      </Button>
      <Button variant="outline" data-e2e="busy-finish" onClick={() => busy.value = false}>
        Finish
      </Button>
      <Button variant="icon" busy aria-label="Deleting">
        <IconPlus class="size-4" />
      </Button>
      <DemoNote>
        confirmed {confirmations.value} {confirmations.value === 1 ? "time" : "times"}
      </DemoNote>
    </Cluster>
  )
}

/**
 * `useSucceeded` behind a busy "Save": "Succeed" and "Fail" end the save, standing in for a
 * request. The count moves only on a save that succeeds; a failure, and dismissing its error
 * afterwards, leave it alone, and it starts at 0 because mounting does not count.
 * `pages/checks/ui.ts` drives all four buttons.
 */
function SucceededDemo() {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [saved, setSaved] = useState(0)
  useSucceeded(pending, failed, () => setSaved((count) => count + 1))
  return (
    <Cluster>
      <Button
        busy={pending}
        busyLabel="Saving…"
        data-e2e="succeeded-save"
        onClick={() => {
          setFailed(null)
          setPending(true)
        }}
      >
        Save
      </Button>
      <Button
        variant="outline"
        disabled={!pending}
        data-e2e="succeeded-ok"
        onClick={() => setPending(false)}
      >
        Succeed
      </Button>
      <Button
        variant="outline"
        disabled={!pending}
        data-e2e="succeeded-fail"
        onClick={() => {
          setFailed("Save failed")
          setPending(false)
        }}
      >
        Fail
      </Button>
      <Button
        variant="ghost"
        disabled={failed === null}
        data-e2e="succeeded-dismiss"
        onClick={() => setFailed(null)}
      >
        Dismiss error
      </Button>
      <DemoNote e2e="succeeded-count">
        saved {saved} {saved === 1 ? "time" : "times"}
        {failed === null ? "" : ` · ${failed}`}
      </DemoNote>
    </Cluster>
  )
}

/**
 * `hotkey`: N clicks "New note", which counts its presses, unless the checkbox has disabled it or
 * focus is in the text field, where N is typed instead. Control+Enter (Command+Enter on a Mac)
 * clicks "Send" even from inside the field, because a combination holding a modifier types no text.
 * Each button announces its key and shows it in a tooltip, but not while it is disabled.
 * `pages/checks/ui.ts` drives all of it with real key presses; `pages/e2e/ui/button.spec.ts` checks
 * the announcement.
 */
function HotkeyButtonDemo() {
  const notes = useSignal(0)
  const off = useSignal(false)
  const sent = useSignal(0)
  return (
    <Cluster>
      <Button
        hotkey="n"
        disabled={off.value}
        data-e2e="hotkey-button"
        onClick={() => notes.value += 1}
      >
        New note
      </Button>
      <label class="inline-flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={off.value}
          data-e2e="hotkey-disable"
          onChange={(event) => off.value = event.currentTarget.checked}
        />
        Disabled
      </label>
      <Input placeholder="Type n here" aria-label="Type n here" data-e2e="hotkey-field" />
      <Button
        hotkey="mod+enter"
        variant="secondary"
        data-e2e="hotkey-send"
        onClick={() => sent.value += 1}
      >
        Send
      </Button>
      <DemoNote e2e="hotkey-count">
        {notes.value} {notes.value === 1 ? "note" : "notes"}, sent {sent.value}{" "}
        {sent.value === 1 ? "time" : "times"}
      </DemoNote>
    </Cluster>
  )
}

/**
 * `keyshortcuts`: each control shows a key the app binds elsewhere and binds nothing itself, so
 * pressing B or L here leaves the count alone. `pages/e2e/ui/keyshortcuts.spec.ts` presses them.
 */
function ShownKeyButtonDemo() {
  const presses = useSignal(0)
  return (
    <Cluster>
      <Button
        keyshortcuts={["ctrl+s"]}
        data-e2e="shown-key-save"
        onClick={() => presses.value += 1}
      >
        Save
      </Button>
      <Button
        lang="ar"
        dir="rtl"
        keyshortcuts={["ctrl+s"]}
        data-e2e="shown-key-save-ar"
        onClick={() => presses.value += 1}
      >
        حفظ
      </Button>
      <Button
        keyshortcuts={["b"]}
        variant="secondary"
        data-e2e="shown-key-button"
        onClick={() => presses.value += 1}
      >
        Open board
      </Button>
      <Button
        href="#shown-key"
        keyshortcuts={["l"]}
        variant="secondary"
        data-e2e="shown-key-link"
        navigate={() => presses.value += 1}
      >
        Open list
      </Button>
      <Button keyshortcuts={["g b"]} variant="secondary" data-e2e="shown-key-sequence">
        Go to board
      </Button>
      <DemoNote e2e="shown-key-count">
        Clicked {presses.value}{" "}
        {presses.value === 1 ? "time" : "times"}. Each key shows on hover or focus. The app binds
        these keys, so pressing them here does nothing.
      </DemoNote>
    </Cluster>
  )
}

/**
 * A busy submit button inside a form: Enter in the field submits once, and the busy button then
 * cancels every later press, including the one the browser makes on it when Enter is pressed in
 * the field again. The submit count proves the form was not sent twice.
 */
function BusySubmitDemo() {
  const busy = useSignal(false)
  const submits = useSignal(0)
  return (
    <form
      data-e2e="busy-form"
      onSubmit={(event) => {
        event.preventDefault()
        busy.value = true
        submits.value += 1
      }}
    >
      <Cluster>
        <Input name="reference" aria-label="Reference" data-e2e="busy-form-field" />
        <Button type="submit" busy={busy.value} busyLabel="Saving…" data-e2e="busy-form-submit">
          Save
        </Button>
        <Button variant="outline" data-e2e="busy-form-finish" onClick={() => busy.value = false}>
          Finish
        </Button>
        <DemoNote>
          submitted {submits.value} {submits.value === 1 ? "time" : "times"}
        </DemoNote>
      </Cluster>
    </form>
  )
}

/**
 * The clipboard is a port: the first two buttons copy through the browser API, the third through
 * the injected callback, so the host app can route copies through its own clipboard service. The
 * fourth's port always fails, to show the failure state; the fifth is the primary look, for a page
 * whose main action is the copy. C presses the third. `pages/checks/ui.ts` presses the fourth
 * twice, and drives the first two with a clipboard it replaces.
 */
function CopyButtonDemo() {
  const lastCopy = useSignal("nothing yet")
  return (
    <Stack>
      <Cluster>
        <CopyButton textToCopy="INV-0007" />
        <CopyButton textToCopy="INV-0007" text="Copy number" />
      </Cluster>
      <Cluster>
        <CopyButton
          textToCopy="INV-0007"
          text="Copy via port"
          hotkey="c"
          copy={(text) => {
            lastCopy.value = text
          }}
        />
        <DemoNote>port received: {lastCopy.value}</DemoNote>
      </Cluster>
      <Cluster>
        <CopyButton textToCopy="INV-0007" text="Copy, then fail" copy={() => false} />
      </Cluster>
      <Cluster>
        <CopyButton textToCopy="INV-0007" text="Copy results" variant="primary" />
      </Cluster>
    </Stack>
  )
}

/**
 * One link with a `navigate` port that only records where it was asked to go, and one without.
 * A plain click on the first shows its href below instead of leaving the page; Ctrl, Meta, Shift,
 * Alt or a middle click opens it the browser's way. The third has the same port but points at
 * another site, which a router cannot open, so every click on it is the browser's.
 * `pages/checks/ui.ts` drives all three with real clicks.
 */
function LinkDemo() {
  const navigated = useSignal<string[]>([])
  return (
    <Stack gap="sm">
      <Cluster>
        <Link
          href="#/system"
          class="pc-link"
          data-e2e="link-routed"
          navigate={(href) => navigated.value = [...navigated.value, href]}
        >
          Open the system page
        </Link>
        <Link href="https://jsr.io/@spy4x/preact-ui" class="pc-link" data-e2e="link-plain">
          The package on JSR
        </Link>
        <Link
          href="https://github.com/spy4x/preact-components"
          class="pc-link"
          data-e2e="link-foreign"
          navigate={(href) => navigated.value = [...navigated.value, href]}
        >
          The source on GitHub, with navigate
        </Link>
      </Cluster>
      <span class="text-sm text-muted" data-e2e="link-navigated">
        {navigated.value.length === 0
          ? "navigate not called yet"
          : `navigate called ${navigated.value.length} ${
            navigated.value.length === 1 ? "time" : "times"
          }, last with ${navigated.value.at(-1)}`}
      </span>
    </Stack>
  )
}

/**
 * A theme store of the card's own, so pressing the demo never changes the guide's palette: it keeps
 * nothing in storage and paints nothing (`apply` does nothing), and it reads the device's real
 * colour scheme, so the cycle starts from the opposite of whatever the device asks for. The readout
 * shows what an app's store would now paint. T steps the first toggle.
 */
function ThemeToggleDemo() {
  const [store] = useState(() => createThemeStore({ storage: null, apply: () => {} }))
  useEffect(() => store.attach(), [store])
  return (
    <Stack gap="sm">
      <Cluster>
        <ThemeToggle store={store} hotkey="t" />
        <DemoNote e2e="theme-toggle-readout">
          preference {store.preference.value}, an app would paint {store.actual.value}
        </DemoNote>
      </Cluster>
      <Cluster justify="between" data-e2e="theme-toggle-header">
        <span class="text-sm font-medium">At the end of a header</span>
        <ThemeToggle store={store} />
      </Cluster>
    </Stack>
  )
}

export const buttonDemos = {
  Button: {
    summary:
      "A native button in the library's variants and sizes, or a link that looks like one; every other attribute passes through.",
    wide: true,
    props: [
      {
        name: "variant",
        type: "ButtonVariant",
        default: `"primary"`,
        description:
          'One of the seven looks in the rows above. `"danger-ghost"` is the quiet destructive action in a dialog footer or a menu, guarded by a confirmation. An outline button shows the selection tint and border when `aria-pressed="true"`.',
      },
      {
        name: "size",
        type: `"sm" | "md" | "lg" | "none"`,
        default: `"md"`,
        description:
          'The button\'s height and padding. `"md"` is at least 44 px tall on a phone and 36 px from `sm` up; `"lg"` is at least 44 px on a phone and 40 px from `sm`; `"sm"` is at least 44 px wide (replaced by a caller\'s `min-w-*`), at least 44 px tall on a phone and 32 px tall from `sm` up (the `icon` variant is 44 px square on a phone and 32 px from `sm` up). Every variant is the same height at a size. `"none"` sets no padding, gap, text size or minimum height; size it with `class`.',
      },
      {
        name: "href",
        type: "string",
        description:
          "Renders an `<a>` with the same classes instead of a `<button>` (`ButtonLinkProps`).",
      },
      {
        name: "navigate",
        type: "(href) => void",
        description:
          "A link's router port: a plain click calls it instead of the browser navigating; modified clicks and links to another origin stay the browser's.",
      },
      {
        name: "disabled",
        type: "boolean",
        description:
          'On a link: drops `href`, sets `role="link"` and `aria-disabled`, and dims it; it leaves the tab order.',
      },
      {
        name: "type",
        type: `"button" | "submit" | "reset"`,
        default: `"button"`,
        description: "A button submits a form only when you say so.",
      },
      {
        name: "busy",
        type: "boolean",
        default: "false",
        description:
          "Shows a spinner, sets `aria-busy` and ignores presses, but keeps focus on the button.",
      },
      {
        name: "busyLabel",
        type: "ComponentChildren",
        description: "Shown instead of the children while busy. An icon button shows no label.",
      },
      {
        name: "hotkey",
        type: "string",
        description:
          'A key such as `"n"` or `"mod+enter"` that clicks the button while it is shown and enabled. A plain key never fires while you type in a field; a combination holding Control, Command or `mod` does, except the editing chords a field keeps, such as `mod+z`. Sets `aria-keyshortcuts` while enabled and not busy.',
      },
      {
        name: "keyshortcuts",
        type: "readonly string[]",
        description:
          'Keys the app binds itself. Announced in `aria-keyshortcuts` while the button is enabled and not busy, the first shown in the tooltip, none bound by the button. `hotkey` comes first in both. A sequence such as `"g p"` is shown but not announced.',
      },
      {
        name: "hotkeyHint",
        type: "boolean",
        default: "true, false on an icon button",
        description:
          "Shows the key in a tooltip, on hover and on keyboard focus, with a fine pointer (mouse or trackpad). The hint follows the visible part of the button as you scroll. The shortcut works either way.",
      },
      {
        name: "kbdLabels",
        type: "Partial<KbdLabels>",
        default: "English",
        description: "The words the hint shows for a key, such as Ctrl.",
      },
      {
        name: "class",
        type: "string",
        description: 'Utilities merged into the button\'s own: `class="px-8"` replaces the ' +
          "size's padding.",
      },
      {
        name: "ref",
        type: "Ref<HTMLButtonElement>",
        description: "Reaches the native `<button>`, so it can be focused.",
      },
    ],
    snippet: `<Button variant="primary" size="md" onClick={save}>Save</Button>
<Button variant="danger" disabled>Delete</Button>
<Button variant="outline" aria-pressed={bold.value} onClick={toggleBold}>Bold</Button> // tinted while pressed
<Button type="submit" busy={saving.value} busyLabel="Confirming…">Confirm</Button>
<Button href="/reports" navigate={router.navigate}>Reports</Button>
<Button href="/book" size="none" class="px-6 py-3">Book a call</Button>
<Button hotkey="n" onClick={addNote}>New note</Button>
<Button hotkey="mod+enter" onClick={send}>Send</Button>
<Button keyshortcuts={["n"]} onClick={openNewNote}>New note</Button> // the app binds N itself
useSucceeded(saving.value, error.value, closeDialog) // once a save ends well`,
    render: () => (
      <Stack gap="lg">
        <ButtonMatrix />
        <ButtonClickDemo />
        <BusyButtonDemo />
        <SucceededDemo />
        <BusySubmitDemo />
        <ButtonLinkDemo />
        <HotkeyButtonDemo />
        <ShownKeyButtonDemo />
      </Stack>
    ),
  },
  CopyButton: {
    summary: "Copies a piece of text to the clipboard, as an icon alone or with visible text.",
    wide: false,
    props: [
      {
        name: "textToCopy",
        type: "string | () => string",
        description: "What lands on the clipboard; a function is read at click time.",
      },
      {
        name: "text",
        type: "string",
        description:
          "Visible text, replaced by the confirmation while it shows; without it, the icon alone.",
      },
      {
        name: "title",
        type: "string",
        description: "Deprecated: use `text`; `text` wins when both are given. From the next " +
          "major it is the HTML `title`.",
      },
      {
        name: "variant",
        type: `"outline" | "primary"`,
        default: `"outline"`,
        description:
          "The look of a button with `text`; primary for a page whose main action is the copy. The icon alone ignores it.",
      },
      {
        name: "copy",
        type: "(text) => void | boolean | Promise",
        default: "the clipboard",
        description:
          "Replaces the clipboard; throwing, rejecting or returning false shows the failure state.",
      },
      {
        name: "copiedLabel",
        type: "string",
        default: `"Copied"`,
        description: "Shown and announced after a copy that worked.",
      },
      {
        name: "failedLabel",
        type: "string",
        default: `"Couldn't copy"`,
        description: "Shown and announced after a copy that failed.",
      },
      {
        name: "copiedForMs",
        type: "number",
        default: "1500",
        description: "How long either confirmation stays.",
      },
      {
        name: "hotkey",
        type: "string",
        description:
          "A key that copies, as `Button`'s does; with `text` it shows in a tooltip, the icon alone shows none.",
      },
      {
        name: "data-*, id, …",
        type: "button attributes",
        description: "Passed to the button, for analytics among other things.",
      },
      {
        name: "hotkeyHint",
        type: "boolean",
        description:
          "Whether a tooltip shows the `hotkey`. Defaults to `true` with `text` and `false` on an icon-only button.",
      },
      {
        name: "onClick",
        type: "(event) => void",
        description: "Runs first on every click, before the copy starts, for analytics, say.",
      },
    ],
    snippet: `<CopyButton textToCopy={invoice.id} />
<CopyButton textToCopy={invoice.id} text="Copy id" copy={app.clipboard.copy} />
<CopyButton textToCopy={() => input.value} data-umami-event="copy-input" />
<CopyButton textToCopy={invoice.id} text="Copy id" hotkey="c" />
<CopyButton textToCopy={results} text="Copy results" variant="primary" />`,
    render: () => <CopyButtonDemo />,
  },
  Link: {
    summary:
      "A real link that hands plain clicks to your router and leaves new tabs, windows, downloads and other sites to the browser.",
    wide: false,
    props: [
      { name: "href", type: "string", description: "Where it goes; works before any script runs." },
      {
        name: "navigate",
        type: "(href) => void",
        description:
          "Called on a plain click instead of the browser navigating; never for a link to another origin. Left out, every click is the browser's.",
      },
      {
        name: "onClick",
        type: "(event) => void",
        description: "Runs first; `preventDefault()` in it keeps `navigate` out of that click.",
      },
      {
        name: "class",
        type: "string",
        description:
          "The link has no look of its own; every other anchor attribute passes through.",
      },
    ],
    snippet: `<Link href="/reports" navigate={router.navigate} class="pc-link">Reports</Link>`,
    render: () => <LinkDemo />,
  },
  ThemeToggle: {
    summary:
      "One icon button that steps the theme through auto, the opposite of the device and the device's own, with an Auto mode hint on the switch back to auto.",
    wide: false,
    props: [
      {
        name: "store",
        type: "ThemeToggleStore",
        description:
          "Your app's `createThemeStore()`; you call its `attach()`, the button calls `cycle()`.",
      },
      {
        name: "labels",
        type: "Partial<ThemeToggleLabels>",
        default: "English",
        description: "The accessible name for each state and the hint's text.",
      },
      {
        name: "hintForMs",
        type: "number",
        default: "2000",
        description: "How long the Auto mode hint stays up.",
      },
      {
        name: "class",
        type: "string",
        description: "Utilities appended to the wrapper around the button and its hint.",
      },
      {
        name: "hotkey",
        type: "string",
        description:
          "A key that steps the theme, as `Button`'s does. An icon button shows no hint unless `hotkeyHint` asks.",
      },
      {
        name: "hotkeyHint",
        type: "boolean",
        default: "false",
        description: "Shows the `hotkey` in a tooltip; the icon-only toggle has none unless asked.",
      },
    ],
    snippet: `const theme = createThemeStore()
useEffect(() => theme.attach(), [])

<ThemeToggle store={theme} hotkey="t" />`,
    render: () => <ThemeToggleDemo />,
  },
} satisfies DemoFragment
