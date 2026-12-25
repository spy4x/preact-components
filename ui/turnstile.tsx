/**
 * The page half of Cloudflare Turnstile, a bot check for a public form. Turnstile puts its token in
 * a hidden `cf-turnstile-response` field inside the widget, so the form's post carries it; the
 * server verifies the token with Cloudflare's siteverify before it acts on the post.
 *
 * @module
 */

import { useSignal } from "@preact/signals"
import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { translate, useT } from "./i18n.tsx"
import { Notice } from "./notice.tsx"

/** Where Turnstile's script lives; both renderings load it from here. */
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js"

/** The palette the widget draws in: `auto` follows the visitor's system setting. */
export type TurnstileTheme = "auto" | "light" | "dark"

/** The part of Cloudflare's `window.turnstile` that {@link Turnstile} calls. */
interface TurnstileApi {
  render(container: HTMLElement, options: Record<string, unknown>): string | undefined
  reset(widgetId: string): void
  remove(widgetId: string): void
}

/** The one load of the explicit script per page, shared by every widget on it. */
let scriptLoad: Promise<TurnstileApi> | undefined

function turnstileApi(): TurnstileApi | undefined {
  return (globalThis as { turnstile?: TurnstileApi }).turnstile
}

/** Loads the explicit-rendering script once; a failed load is forgotten, so a later mount retries. */
function loadTurnstile(): Promise<TurnstileApi> {
  const ready = turnstileApi()
  if (ready) return Promise.resolve(ready)
  scriptLoad ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script")
    script.src = `${SCRIPT_URL}?render=explicit`
    script.async = true
    script.onload = () => {
      const api = turnstileApi()
      if (api) resolve(api)
      else reject(new Error("Turnstile's script loaded without defining window.turnstile"))
    }
    script.onerror = () => reject(new Error("Turnstile's script did not load"))
    document.head.append(script)
  }).catch((error) => {
    scriptLoad = undefined
    document.querySelector(`script[src^="${SCRIPT_URL}?render=explicit"]`)?.remove()
    throw error
  })
  return scriptLoad
}

export interface TurnstileProps {
  /** The site key from Cloudflare's dashboard. Missing or empty renders nothing and loads nothing. */
  siteKey?: string
  /**
   * Defaults to `"auto"`, which follows the visitor's system setting. A new value after mount draws
   * the widget again in it, so a page passes its own theme to follow the page's theme switch.
   */
  theme?: TurnstileTheme
  /** The widget's language, such as `"de"`. Defaults to `"auto"`, the visitor's browser language. */
  language?: string
  /**
   * The form's name, which siteverify returns, so the server can refuse a token solved on another
   * form. Up to 32 letters, digits, `_` and `-`.
   */
  action?: string
  /** Called with the token when the check passes, and with `null` when it expires, fails or resets. */
  onToken?: (token: string | null) => void
  /** Any value; a change after mount resets the widget, as after a submit the server refused. */
  resetKey?: unknown
  /** The page's message on the widget's problem line, such as the server's refusal. Wins over both. */
  error?: string
  /** The group's accessible name. Defaults to `"Bot check"`. */
  label?: string
  /** Shown when the script does not load. Defaults to the catalog's `Turnstile.loadError`. */
  loadError?: string
  /** Shown after Cloudflare reports an error. Defaults to the catalog's `Turnstile.failed`. */
  failedMessage?: string
  /** Shown after a token expires. Defaults to the catalog's `Turnstile.expired`. */
  expiredMessage?: string
  class?: string
}

/** What the widget last reported, beyond a token. */
enum WidgetProblem {
  None = 1,
  Failed = 2,
  Expired = 3,
}

/**
 * The line under the widget that says what went wrong. It stays in the page, empty and with no
 * height when nothing did, so a screen reader announces the text that appears in it.
 */
function problemLine(message: string | undefined): JSX.Element {
  return <p role="alert" class="mt-2 text-sm text-danger empty:mt-0">{message || ""}</p>
}

/**
 * The widget's height, kept before Cloudflare draws it so the form below does not jump. Cloudflare
 * documents 65 px for the normal and flexible sizes; its testing keys draw a few pixels more.
 */
const WIDGET_HEIGHT = "min-h-[65px]"

/**
 * How long an expired token may wait for its renewal before the problem line says it expired. The
 * widget usually renews it at once, and a message that flashes and vanishes only confuses.
 */
const EXPIRY_GRACE_MS = 3_000

/**
 * Cloudflare Turnstile, rendered explicitly by an effect, inside a group named for screen readers.
 * The first widget on a page loads Cloudflare's script; the others wait for that one load. An
 * expired token is cleared and the widget reset, so the visitor gets a fresh check. A script that
 * does not load shows `loadError` as an alert. The page's CSP must allow
 * `https://challenges.cloudflare.com` in `script-src` and `frame-src`.
 *
 * @param props The site key and options, see {@link TurnstileProps}.
 */
export function Turnstile(props: TurnstileProps): JSX.Element | null {
  const { siteKey, theme = "auto", language = "auto", action, resetKey, class: className } = props
  const translator = useT()
  const label = props.label ?? translate(translator, "Turnstile.label", "Bot check")
  const loadError = props.loadError ??
    translate(
      translator,
      "Turnstile.loadError",
      "The bot check did not load. Reload the page to try again.",
    )
  const failedMessage = props.failedMessage ??
    translate(
      translator,
      "Turnstile.failed",
      "The bot check failed. Try it again, or reload the page.",
    )
  const expiredMessage = props.expiredMessage ??
    translate(
      translator,
      "Turnstile.expired",
      "The bot check expired. Wait for a new check to finish before you send the form.",
    )
  const failed = useSignal(false)
  const problem = useSignal(WidgetProblem.None)
  const container = useRef<HTMLDivElement>(null)
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null)
  const onToken = useRef(props.onToken)
  onToken.current = props.onToken
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const setProblem = (next: WidgetProblem) => {
    clearTimeout(expiry.current)
    problem.value = next
  }
  // Set when a drawn widget is removed, so a redraw tells the page its old token is gone.
  const removed = useRef(false)

  useEffect(() => {
    if (removed.current) {
      removed.current = false
      onToken.current?.(null)
    }
    if (!siteKey) return
    let unmounted = false
    failed.value = false
    setProblem(WidgetProblem.None)
    // `.catch` comes after `.then`, so a render that throws (a site key Cloudflare refuses) falls
    // back like a failed load.
    loadTurnstile().then((api) => {
      if (unmounted || container.current === null) return
      const id = api.render(container.current, {
        sitekey: siteKey,
        theme,
        language,
        ...(action ? { action } : {}),
        size: "flexible",
        callback: (token: string) => {
          setProblem(WidgetProblem.None)
          onToken.current?.(token)
        },
        "expired-callback": () => {
          setProblem(WidgetProblem.None)
          expiry.current = setTimeout(() => problem.value = WidgetProblem.Expired, EXPIRY_GRACE_MS)
          onToken.current?.(null)
          if (widget.current) widget.current.api.reset(widget.current.id)
        },
        "error-callback": () => {
          setProblem(WidgetProblem.Failed)
          onToken.current?.(null)
        },
      })
      if (id !== undefined) widget.current = { api, id }
    }).catch(() => {
      if (unmounted) return
      failed.value = true
      onToken.current?.(null)
    })
    return () => {
      unmounted = true
      clearTimeout(expiry.current)
      if (widget.current) {
        widget.current.api.remove(widget.current.id)
        removed.current = true
      }
      widget.current = null
    }
  }, [siteKey, theme, language, action])

  const firstReset = useRef(true)
  useEffect(() => {
    if (firstReset.current) {
      firstReset.current = false
      return
    }
    if (widget.current) widget.current.api.reset(widget.current.id)
    setProblem(WidgetProblem.None)
    onToken.current?.(null)
  }, [resetKey])

  if (!siteKey) return null
  const own = problem.value === WidgetProblem.Failed
    ? failedMessage
    : problem.value === WidgetProblem.Expired
    ? expiredMessage
    : undefined
  return (
    <div role="group" aria-label={label} class={className}>
      {failed.value
        ? <Notice tone="danger" urgent>{loadError}</Notice>
        : <div ref={container} class={WIDGET_HEIGHT} />}
      {problemLine(props.error || own)}
    </div>
  )
}

/** Options of {@link turnstileField}. */
export interface TurnstileFieldOptions {
  /** Defaults to `"auto"`, which follows the visitor's system setting. */
  theme?: TurnstileTheme
  /** Defaults to `"auto"`, the visitor's browser language. */
  language?: string
  /** The form's name, which siteverify returns; see {@link TurnstileProps.action}. */
  action?: string
  /**
   * Names a global function Cloudflare's implicit widget calls with the token once the check
   * passes (`data-callback`). Omitted when empty.
   */
  callback?: string
  /** The page's message on the problem line, such as the server's refusal of the last post. */
  error?: string
  /** The group's accessible name. Defaults to `"Bot check"`. */
  label?: string
  /**
   * Shown when the script has not drawn the widget; see {@link turnstileField}. Defaults to
   * `"The bot check did not load. Reload the page to try again."`; a translated page passes
   * `useT().t("Turnstile.loadError")`.
   */
  loadError?: string
}

/**
 * How long the box may stay empty before {@link turnstileField} shows its load error. Cloudflare's
 * script normally draws the widget within a second or two, and a message that flashes and vanishes
 * only confuses. The message is hidden again if the widget draws after it showed.
 */
const LOAD_ERROR_DELAY = "delay-5000"

/**
 * Turnstile for a server-rendered form, rendered implicitly by Cloudflare's script: a named group
 * around the `cf-turnstile` box, then the script tag. The script refreshes an expired token on its
 * own, and a submit the server refuses renders the page again with a fresh widget. The script tag
 * comes with every call, so a page carries at most one field. Returns `null` for an empty site key.
 *
 * A script that does not load, such as one a privacy blocker blocked or a CSP refused, leaves the
 * box empty, since Cloudflare's script fills it. Once it has stayed empty for a few seconds, CSS
 * shows `loadError` over the box as an alert, with no script and no layout shift. If the widget
 * draws later, the box is no longer empty and the message hides. A CSS change of visibility is not
 * announced by every screen reader.
 *
 * @param siteKey The site key from Cloudflare's dashboard; written into an attribute, escaped.
 * @param options Theme, language, action, callback, label and load error, see
 * {@link TurnstileFieldOptions}. A translated page passes `label: useT().t("Turnstile.label")` and
 * `loadError: useT().t("Turnstile.loadError")`, since this is a function, not a component that
 * reads the context.
 */
export function turnstileField(
  siteKey: string,
  {
    theme = "auto",
    language = "auto",
    action,
    callback,
    error,
    label = "Bot check",
    loadError = "The bot check did not load. Reload the page to try again.",
  }: TurnstileFieldOptions = {},
): JSX.Element | null {
  if (!siteKey) return null
  return (
    <div role="group" aria-label={label} class="relative">
      <div
        class={`peer cf-turnstile ${WIDGET_HEIGHT}`}
        data-sitekey={siteKey}
        data-theme={theme}
        data-language={language}
        data-action={action || undefined}
        data-callback={callback || undefined}
        data-size="flexible"
      />
      {problemLine(error)}
      <p
        role="alert"
        class={`absolute inset-x-0 top-0 hidden text-sm text-danger peer-empty:block starting:invisible transition-[visibility] duration-0 ${LOAD_ERROR_DELAY}`}
      >
        {loadError}
      </p>
      <script src={SCRIPT_URL} async defer />
    </div>
  )
}
