import {
  computed,
  effect,
  type ReadonlySignal,
  type Signal,
  signal,
  untracked,
} from "@preact/signals"
import { jsonLdText } from "@spy4x/platform/universal/seo"
import type { SettingsSignals } from "./settings.ts"

/**
 * `@spy4x/preact-signals/theme` — light/dark/system preference on signals.
 *
 * The source store was a module-level singleton that read `localStorage` and touched `document` at
 * import time, which is why it could not be shared, reset, or tested. Here nothing is read until
 * {@link ThemeStore.attach} runs — or until {@link ThemeStore.set} writes, which is a caller asking
 * for it — and every outside world — storage, the OS media query, the document — arrives as a port.
 */

/** Theme preference enum chosen by the user: `"light"`, `"dark"`, or `"system"`. */
export enum ThemeValue {
  LIGHT = "light",
  DARK = "dark",
  SYSTEM = "system",
}

/** A resolved theme: what is actually painted. */
export type Theme = ThemeValue.LIGHT | ThemeValue.DARK

/** A stored preference: a resolved theme, or `"system"`. */
export type ThemePreference = Theme | ThemeValue.SYSTEM

/** Theme persistence port exposing `getItem` and `setItem`, satisfied by `localStorage`. */
export interface ThemeStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/**
 * Media-query list port exposing `matches` and optional `change` listeners, satisfied by the result
 * of `window.matchMedia(query)`.
 *
 * Both listeners are optional so a truncated test double needs nothing more than `matches`.
 */
export interface ThemeMediaQuery {
  readonly matches: boolean
  addEventListener?(type: "change", listener: (event: { matches: boolean }) => void): void
  removeEventListener?(type: "change", listener: (event: { matches: boolean }) => void): void
}

/** Media-query factory port returning a {@link ThemeMediaQuery} for a CSS media query, satisfied by `window.matchMedia`. */
export type ThemeMediaSource = (query: string) => ThemeMediaQuery

/** Optional storage (`localStorage`), `window.matchMedia`, key, query, default, and DOM-apply ports for {@link createThemeStore}. */
export interface ThemePorts {
  /** Where the preference is kept. Defaults to `globalThis.localStorage` when it exists. */
  storage?: ThemeStorage | null
  /** OS preference source. Defaults to `globalThis.matchMedia` when it exists. */
  media?: ThemeMediaSource | null
  /** Storage key. Defaults to `"theme"`. */
  storageKey?: string
  /** Media query watched for OS changes. Defaults to the dark-scheme query. */
  systemQuery?: string
  /**
   * Applies a resolved theme. Defaults to toggling the `dark` class on `documentElement` and setting
   * its `style.colorScheme` to `"dark"` or `"light"`.
   */
  apply?: (theme: Theme) => void
  /**
   * The preference used when storage holds none this version understands. Defaults to `"system"`.
   *
   * An app whose owner picks the default palette passes it here and to
   * {@link themeBootstrapScript}, so the first paint and the attached store agree.
   */
  defaultPreference?: ThemePreference
}

/** A theme store: preference in, resolved theme out, plus the DOM wiring. */
export interface ThemeStore {
  /**
   * The user's choice. Writable so a settings form can bind to it.
   *
   * The default preference (`"system"` unless {@link ThemePorts.defaultPreference} says otherwise)
   * until {@link ThemeStore.attach} has read the stored one, because nothing is read out of storage
   * before then.
   */
  preference: Signal<ThemePreference>
  /** What the OS asks for: light until {@link ThemeStore.attach} has asked the media source. */
  system: ReadonlySignal<Theme>
  /** The theme to paint: the preference, or the OS one when the preference is `"system"`. */
  actual: ReadonlySignal<Theme>
  /** Store a preference and persist it. A storage that refuses the write is ignored. */
  set(preference: ThemePreference): void
  /** Flip light↔dark. From `"system"`, flips away from whatever the OS currently asks for. */
  toggle(): void
  /**
   * Step through system → the opposite of the OS → the OS theme → system, through {@link set}.
   *
   * From `"system"` it picks the opposite of what the OS asks for now; from an explicit theme that
   * differs from the OS it picks the OS theme; from one that matches the OS it returns to
   * `"system"`. A dark device goes system → light → dark → system, a light one system → dark →
   * light → system. Each step is decided from the OS theme at the moment of the call.
   */
  cycle(): void
  /**
   * Read the stored preference and the OS one, start applying the theme and watch for OS changes.
   *
   * This is where the outside world is first read. The stored preference is loaded once, on the
   * first attach, so a re-attach cannot undo a {@link ThemeStore.set} whose write to storage
   * failed; the OS query is re-read every time, because it may have changed while detached.
   *
   * @returns A disposer; {@link ThemeStore.dispose} is the same thing.
   */
  attach(): () => void
  /** Run the disposer from `attach`. Idempotent. */
  dispose(): void
}

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)"
const DEFAULT_STORAGE_KEY = "theme"

/**
 * The attribute a server renders on `<html>` so a page is dark on a dark system before any script
 * runs, and when none runs at all: `@spy4x/preact-theme`'s tokens and `dark` variant apply under
 * it while the system asks for dark. {@link themeBootstrapScript} removes it as its first
 * statement, and {@link createThemeStore}'s `attach()` before it applies a theme, whatever `apply`
 * it was given, so from then on the stored or chosen theme decides alone.
 */
export const THEME_AUTO_ATTRIBUTE = "data-theme-auto"

/** Whether a string read back from storage is a preference this version understands. */
function isThemePreference(value: unknown): value is ThemePreference {
  return value === ThemeValue.LIGHT || value === ThemeValue.DARK || value === ThemeValue.SYSTEM
}

/**
 * Toggle the `dark` class on the document root and set its `color-scheme` to match, when there is a
 * document. The class flips the tokens; `color-scheme` is what the browser paints its own canvas,
 * scrollbars and native controls from, before and after the stylesheet loads.
 */
function applyToDocument(theme: Theme): void {
  const root = globalThis.document?.documentElement
  if (!root) return
  const dark = theme === ThemeValue.DARK
  root.classList.toggle("dark", dark)
  root.style.colorScheme = dark ? ThemeValue.DARK : ThemeValue.LIGHT
}

/** `localStorage` when this runtime has one. Some runtimes throw on the property, not on use. */
function defaultStorage(): ThemeStorage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** `matchMedia` bound to the global object, when this runtime has one. */
function defaultMedia(query: string): ThemeMediaQuery | null {
  const matchMedia = globalThis.matchMedia
  return typeof matchMedia === "function" ? matchMedia.call(globalThis, query) : null
}

/**
 * Create a reactive light/dark/system theme store backed by storage, `window.matchMedia`, and
 * document root wiring. Reads nothing: the first read of the outside world is `attach()`.
 *
 * A module-level `createThemeStore()` is the normal way to hold one, and it runs on the server too.
 * Deno's `localStorage` is a real file shared by the whole process, so a preference read or written
 * during server rendering would be one visitor's choice applied to every request — which is why the
 * storage port, like the media query, is resolved on first use and not here.
 *
 * @example
 * ```ts
 * export const theme = createThemeStore()
 * // in the client entry point:
 * theme.attach()
 * ```
 */
export function createThemeStore(ports: ThemePorts = {}): ThemeStore {
  const storageKey = ports.storageKey ?? DEFAULT_STORAGE_KEY
  const systemQuery = ports.systemQuery ?? DARK_SCHEME_QUERY
  const apply = ports.apply ?? applyToDocument
  const defaultPreference = isThemePreference(ports.defaultPreference)
    ? ports.defaultPreference
    : ThemeValue.SYSTEM

  const preference = signal<ThemePreference>(defaultPreference)
  const system = signal<Theme>(ThemeValue.LIGHT)
  const actual = computed<Theme>(() =>
    preference.value === ThemeValue.SYSTEM ? system.value : preference.value
  )

  // `undefined` means "not resolved yet"; `null` is a resolved absence, which is what an explicit
  // `storage: null` and a runtime with no `localStorage` both come to.
  let storage: ThemeStorage | null | undefined
  let query: ThemeMediaQuery | null | undefined

  /** The storage port, resolved on the first read or write and remembered. */
  function storagePort(): ThemeStorage | null {
    if (storage === undefined) {
      storage = ports.storage === undefined ? defaultStorage() : ports.storage
    }
    return storage
  }

  /** The media query, resolved on the first attach and remembered, so listeners pair up. */
  function mediaQuery(): ThemeMediaQuery | null {
    if (query === undefined) {
      const source = ports.media === undefined ? defaultMedia : ports.media
      query = source?.(systemQuery) ?? null
    }
    return query
  }

  /** The stored preference, or `null` when there is none this version understands. */
  function readStored(): ThemePreference | null {
    try {
      const stored = storagePort()?.getItem(storageKey) ?? null
      // A value written by an older or unrelated version is ignored rather than trusted.
      return isThemePreference(stored) ? stored : null
    } catch {
      // A browser that refuses storage reads has no preference to offer, which is not an error.
      return null
    }
  }

  const set = (next: ThemePreference): void => {
    preference.value = next
    try {
      storagePort()?.setItem(storageKey, next)
    } catch {
      // A browser in private mode throws here. The theme still changes for this page; losing it on
      // reload beats throwing out of the click handler that set it.
    }
  }

  const toggle = (): void => {
    const current = preference.value
    if (current === ThemeValue.LIGHT) {
      set(ThemeValue.DARK)
    } else if (current === ThemeValue.DARK) {
      set(ThemeValue.LIGHT)
    } else {
      set(system.value === ThemeValue.LIGHT ? ThemeValue.DARK : ThemeValue.LIGHT)
    }
  }

  const cycle = (): void => {
    const current = preference.value
    const os = system.value
    if (current === ThemeValue.SYSTEM) {
      set(os === ThemeValue.LIGHT ? ThemeValue.DARK : ThemeValue.LIGHT)
    } else if (current !== os) {
      set(os)
    } else {
      set(ThemeValue.SYSTEM)
    }
  }

  let detach: (() => void) | null = null
  let loaded = false

  const onSystemChange = (event: { matches: boolean }): void => {
    system.value = event.matches ? ThemeValue.DARK : ThemeValue.LIGHT
  }

  function attach(): () => void {
    dispose()
    if (!loaded) {
      loaded = true
      const stored = readStored()
      if (stored) preference.value = stored
    }
    const watched = mediaQuery()
    system.value = watched?.matches ? ThemeValue.DARK : ThemeValue.LIGHT
    watched?.addEventListener?.("change", onSystemChange)
    // The server's auto-dark marker goes before the first apply, so a chosen light theme stays
    // light on a dark system with a custom `apply` too.
    globalThis.document?.documentElement?.removeAttribute(THEME_AUTO_ATTRIBUTE)
    const stopEffect = effect(() => apply(actual.value))
    detach = () => {
      watched?.removeEventListener?.("change", onSystemChange)
      stopEffect()
      detach = null
    }
    return dispose
  }

  function dispose(): void {
    detach?.()
    detach = null
  }

  return { preference, system, actual, set, toggle, cycle, attach, dispose }
}

/**
 * Connect a theme store to a synced settings store, so the theme follows the person across devices.
 *
 * The theme store keeps its own copy in storage, so the theme paints before sign-in and works
 * offline. Once `settings` has loaded:
 *
 * - A record the server has saved before (version above `0`) wins over this device's copy, and so
 *   does every newer record after it: one from another device ({@link SettingsSignals.apply}), a
 *   later load, or the record that won a conflict. The theme store's `set` stores it locally too.
 *   The theme follows the settings store's `value`, not its bare record, so while a theme change
 *   made here is still waiting for its answer, a record that arrives (the answer to an earlier
 *   change, or the socket's echo of it) never changes the theme back.
 * - A record never saved (version `0`) takes this device's copy, so a new account keeps the theme
 *   the person picked before signing up.
 * - A preference set here (the account menu, `toggle`, `cycle`) is saved to `settings`.
 * - A save that fails for want of a network keeps the theme here, and is sent again on the next
 *   record `settings` takes, such as the reload an app runs when its socket reconnects. That resend
 *   replaces whatever theme another device saved in the meantime, even one chosen later than the
 *   offline change, and nobody is told. The retry is held in memory only, so a page reloaded while
 *   offline loses it, and a `reset` (sign-out) cancels it.
 *
 * Before `settings` loads, and after its `reset` (sign-out), nothing is sent and nothing followed:
 * the theme is this device's own again.
 *
 * @param key The key of the settings value that holds the theme preference.
 * @returns A disposer that disconnects the two stores.
 *
 * @example
 * ```ts
 * const stop = syncThemeWithSettings(theme, settings, "theme")
 * ```
 */
export function syncThemeWithSettings<K extends string, T extends Record<K, `${ThemePreference}`>>(
  theme: ThemeStore,
  settings: SettingsSignals<T>,
  key: K,
): () => void {
  // The record version the theme last followed or offered; `-1` before the first loaded record.
  let seen = -1
  // A preference this device set whose save could not reach the server.
  let unsynced = false
  // Bumped whenever `settings` stops being loaded (sign-out), so an answer to a save sent for the
  // person before cannot schedule a resend for the person after.
  let session = 0

  /** The theme the settings store shows: its record with the changes still waiting on top. */
  const shown = (): unknown => settings.value.peek()[key]

  const push = (preference: ThemePreference): void => {
    const sentIn = session
    const patch = { [key]: preference } as unknown as Partial<T>
    settings.save(patch).then(
      (outcome) => {
        // A conflict needs nothing here: the record that won reaches the effect below.
        if (sentIn === session) unsynced = !outcome.ok && outcome.reason === "failed"
      },
      () => {
        if (sentIn === session) unsynced = true
      },
    )
  }

  const stopRecord = effect(() => {
    const isLoaded = settings.loaded.value
    const record = settings.record.value
    untracked(() => {
      if (!isLoaded) {
        session++
        seen = -1
        unsynced = false
        return
      }
      const local = theme.preference.peek()
      if (unsynced || (seen === -1 && record.version === 0)) {
        unsynced = false
        seen = record.version
        if (shown() !== local) push(local)
        return
      }
      if (record.version === seen) return
      seen = record.version
      // `shown()`, not the record: a theme change still waiting outranks the record it was made on.
      const next = shown()
      if (isThemePreference(next) && next !== local) theme.set(next)
    })
  })

  const stopLocal = effect(() => {
    const preference = theme.preference.value
    untracked(() => {
      if (!settings.loaded.peek() || seen === -1) return
      if (preference !== shown()) push(preference)
    })
  })

  return () => {
    stopRecord()
    stopLocal()
  }
}

/** Options for {@link themeBootstrapScript}: `storageKey`, `systemQuery`, `defaultPreference`, and `followSystem`. Each default matches {@link createThemeStore}'s. */
export interface ThemeBootstrapOptions {
  /** Storage key the preference is read from. Defaults to `"theme"`. */
  storageKey?: string
  /** Media query that says the OS asks for dark. Defaults to the dark-scheme query. */
  systemQuery?: string
  /** The preference used when nothing understood is stored. Defaults to `"system"`. */
  defaultPreference?: ThemePreference
  /**
   * Keep following the OS after the first paint, for a page that never attaches a store. When
   * `true`, the script also listens for changes to `systemQuery` and repaints while the stored
   * preference (read again on every change) resolves to `"system"`. Defaults to `false`.
   */
  followSystem?: boolean
}

/**
 * A value as a JavaScript literal that is also safe inside an inline `<script>` element: the
 * JSON-LD escape from ts-libs, which writes `<`, `>`, `&`, U+2028 and U+2029 as `\u` escapes, is
 * exactly that.
 */
const scriptLiteral = jsonLdText

/**
 * The source of an inline `<head>` script that paints the stored theme before the first paint.
 *
 * A theme store attaches only once the client bundle runs, so a page rendered dark for a reader who
 * chose dark would flash light until then. Render this string in a `<script>` element in `<head>`
 * (not a module, not deferred): it reads the same storage key as {@link createThemeStore}, accepts
 * the same values, resolves `"system"` through the same media query, toggles the same `dark`
 * class on `documentElement` and sets the same `style.colorScheme`, so the browser's own canvas
 * matches the theme before the app's stylesheet has loaded. Its first statement removes the
 * {@link THEME_AUTO_ATTRIBUTE} marker, so a page that renders it is dark on a dark system only
 * until the script runs; from then on the stored preference decides. It never writes storage and never throws: a browser that refuses
 * storage reads gets the default preference.
 *
 * The options are written into the script as string literals, escaped so that none of them can end
 * the script element or run code; a `defaultPreference` this version does not know becomes
 * `"system"`, and only `followSystem: true` itself turns the listener on.
 *
 * A page that attaches a store needs nothing more: the store follows the OS from then on. A page
 * that never runs a store (a server-rendered embed without islands) passes `followSystem: true`,
 * so a reader on `"system"` still sees the theme change when the OS switches. The listener reads
 * storage again on every change, so a light or dark choice stored meanwhile is never overridden.
 *
 * @example
 * ```tsx
 * <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript() }} />
 * ```
 */
export function themeBootstrapScript(options: ThemeBootstrapOptions = {}): string {
  const key = scriptLiteral(options.storageKey ?? DEFAULT_STORAGE_KEY)
  const query = scriptLiteral(options.systemQuery ?? DARK_SCHEME_QUERY)
  const fallback = scriptLiteral(
    isThemePreference(options.defaultPreference) ? options.defaultPreference : ThemeValue.SYSTEM,
  )
  // `color-scheme` is set next to the class, as the store's default `apply` does.
  const set = `var r=document.documentElement;r.classList.toggle("dark",!!d);` +
    `r.style.colorScheme=d?"dark":"light"`
  // The marker goes first, before anything that could throw, so the stored preference decides.
  const unmark = `try{document.documentElement.removeAttribute(${
    scriptLiteral(THEME_AUTO_ATTRIBUTE)
  })}catch(e){}`
  const paint =
    `${unmark};(function(){try{var s=null;try{s=localStorage.getItem(${key})}catch(e){}` +
    `var p=s==="light"||s==="dark"||s==="system"?s:${fallback};` +
    `var d=p==="dark"||(p==="system"&&typeof matchMedia==="function"&&matchMedia(${query}).matches);` +
    `${set}}catch(e){}})()`
  if (options.followSystem !== true) return paint
  return paint +
    `;(function(){try{var m=matchMedia(${query});` +
    `var f=function(){try{var s=null;try{s=localStorage.getItem(${key})}catch(e){}` +
    `var p=s==="light"||s==="dark"||s==="system"?s:${fallback};` +
    `if(p==="system"){var d=m.matches;${set}}}catch(e){}};` +
    `m.addEventListener("change",f)` +
    `}catch(e){}})()`
}
