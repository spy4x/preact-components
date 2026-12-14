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
  /** Defaults to `"auto"`, which follows the visitor's system setting. */
  theme?: TurnstileTheme
  /** The widget's language, such as `"de"`. Defaults to `"auto"`, the visitor's browser language. */
  language?: string
  /** Called with the token when the check passes, and with `null` when it expires, fails or resets. */
  onToken?: (token: string | null) => void
  /** Any value; a change after mount resets the widget, as after a submit the server refused. */
  resetKey?: unknown
  /** The group's accessible name. Defaults to `"Bot check"`. */
  label?: string
  /** Shown when the script does not load. Defaults to the catalog's `Turnstile.loadError`. */
  loadError?: string
  class?: string
}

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
  const { siteKey, theme = "auto", language = "auto", resetKey, class: className } = props
  const translator = useT()
  const label = props.label ?? translate(translator, "Turnstile.label", "Bot check")
  const loadError = props.loadError ??
    translate(
      translator,
      "Turnstile.loadError",
      "The bot check did not load. Reload the page to try again.",
    )
  const failed = useSignal(false)
  const container = useRef<HTMLDivElement>(null)
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null)
  const onToken = useRef(props.onToken)
  onToken.current = props.onToken

  useEffect(() => {
    if (!siteKey) return
    let unmounted = false
    failed.value = false
    loadTurnstile().then((api) => {
      if (unmounted || container.current === null) return
      const id = api.render(container.current, {
        sitekey: siteKey,
        theme,
        language,
        size: "flexible",
        callback: (token: string) => onToken.current?.(token),
        "expired-callback": () => {
          onToken.current?.(null)
          if (widget.current) widget.current.api.reset(widget.current.id)
        },
        "error-callback": () => onToken.current?.(null),
      })
      if (id !== undefined) widget.current = { api, id }
    }, () => {
      if (unmounted) return
      failed.value = true
      onToken.current?.(null)
    })
    return () => {
      unmounted = true
      if (widget.current) widget.current.api.remove(widget.current.id)
      widget.current = null
    }
  }, [siteKey, theme, language])

  const firstReset = useRef(true)
  useEffect(() => {
    if (firstReset.current) {
      firstReset.current = false
      return
    }
    if (widget.current) widget.current.api.reset(widget.current.id)
    onToken.current?.(null)
  }, [resetKey])

  if (!siteKey) return null
  return (
    <div role="group" aria-label={label} class={className}>
      {failed.value ? <Notice tone="danger" urgent>{loadError}</Notice> : <div ref={container} />}
    </div>
  )
}

/** Options of {@link turnstileField}. */
export interface TurnstileFieldOptions {
  /** Defaults to `"auto"`, which follows the visitor's system setting. */
  theme?: TurnstileTheme
  /** Defaults to `"auto"`, the visitor's browser language. */
  language?: string
  /** The group's accessible name. Defaults to `"Bot check"`. */
  label?: string
}

/**
 * Turnstile for a server-rendered form, rendered implicitly by Cloudflare's script: a named group
 * around the `cf-turnstile` box, then the script tag. The script refreshes an expired token on its
 * own, and a submit the server refuses renders the page again with a fresh widget. The script tag
 * comes with every call, so a page carries at most one field. Returns `null` for an empty site key.
 *
 * @param siteKey The site key from Cloudflare's dashboard; written into an attribute, escaped.
 * @param options Theme, language and label, see {@link TurnstileFieldOptions}. A translated page
 * passes `label: useT().t("Turnstile.label")`, since this is a function, not a component that reads
 * the context.
 */
export function turnstileField(
  siteKey: string,
  { theme = "auto", language = "auto", label = "Bot check" }: TurnstileFieldOptions = {},
): JSX.Element | null {
  if (!siteKey) return null
  return (
    <div role="group" aria-label={label}>
      <div
        class="cf-turnstile"
        data-sitekey={siteKey}
        data-theme={theme}
        data-language={language}
        data-size="flexible"
      />
      <script src={SCRIPT_URL} async defer />
    </div>
  )
}
