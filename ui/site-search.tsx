import { IconSpinner } from "@spy4x/preact-icons"
import type { JSX } from "preact"
import { useSignal } from "@preact/signals"
import { useEffect, useRef } from "preact/hooks"
// Types only: the palette itself loads with `import()` below, on the first interaction.
import type {
  CommandPaletteLabels,
  CommandPaletteOption,
  CommandPaletteTrigger,
} from "./command-palette.tsx"
import { ariaKeyShortcuts, hotkeyActionBinding, useApplePlatform, useHotkeys } from "./hotkeys.ts"
import { useLabels } from "./i18n.tsx"
import type { KbdLabels } from "./kbd-keys.tsx"
import { PALETTE_PLACEHOLDER, PaletteTrigger, pendingKey, typedKey } from "./palette-trigger.tsx"
import type { SiteSearchPalette } from "./site-search-palette.tsx"
import { defaultSearchPageLabels, SITE_SEARCH_PAGE } from "./site-search-page.tsx"

export {
  defaultSearchPageLabels,
  notFoundMatches,
  searchPage,
  type SearchPageLabels,
  type SearchPageLink,
  type SearchPageOptions,
  SITE_SEARCH_PAGE,
  type SiteSearchEntry,
} from "./site-search-page.tsx"

/** What opens the palette by default: Ctrl/⌘+K first, the one the trigger's hint shows, then `/`. */
const SITE_SEARCH_HOTKEYS: readonly string[] = ["mod+k", "/"]

/** A client-side command, such as "Copy email" or "Toggle theme": a palette option that runs. */
export interface SiteSearchCommand extends CommandPaletteOption {
  run: () => void
}

/**
 * The words of {@link SiteSearch}: `CommandPalette`'s, with `empty` naming the query. `empty` and
 * `error` have their English defaults in {@link defaultSiteSearchLabels}, the rest in
 * `defaultCommandPaletteLabels`.
 */
export interface SiteSearchLabels extends Omit<CommandPaletteLabels, "empty"> {
  /** What the list says when nothing matches `query`. */
  empty: (query: string) => string
}

/** English defaults for the {@link SiteSearchLabels} a website's search words its own way. */
export const defaultSiteSearchLabels: Readonly<Pick<SiteSearchLabels, "empty" | "error">> = {
  empty: defaultSearchPageLabels.empty,
  error: "Search couldn't load. Check your connection and type again.",
}

/**
 * The type of the cancelable `CustomEvent` {@link openSiteSearch} dispatches on `document`, its
 * `detail` the query. The first mounted {@link SiteSearch} cancels it and opens.
 */
export const SITE_SEARCH_OPEN_EVENT = "site-search:open"

/**
 * The type of the `CustomEvent` {@link SiteSearch} dispatches on `document` when an explicit open
 * starts or stops waiting for its palette to load, with `detail` set to `true` or `false`.
 */
export const SITE_SEARCH_BUSY_EVENT = "site-search:busy"

/**
 * Opens the page's {@link SiteSearch} palette with `query` in its field, from anywhere on the page,
 * such as a 404 page's "Search the site" button in another island. With several mounted, the first
 * opens. It opens the way a click does: once the palette has loaded, or at the search page
 * (`searchPage`, default `/search?q=`) when it cannot load. Already open, it stays as it is.
 * Closing it gives focus back to the element that had it, such as that button.
 *
 * @param query The field's text, replacing anything typed while the palette loads; `""` by default.
 * @returns Whether a mounted `SiteSearch` took it: `false` with none, and on the server.
 */
export function openSiteSearch(query = ""): boolean {
  if (typeof document === "undefined") return false
  const event = new CustomEvent(SITE_SEARCH_OPEN_EVENT, { cancelable: true, detail: query })
  return !document.dispatchEvent(event)
}

/** What {@link SiteSearch} tells `onSearched` once per palette session. */
export interface SiteSearchEvent {
  /** The last query, trimmed and cut to 64 characters; `""` when nothing was typed. */
  query: string
  /** How many rows the last query listed, results and commands; `0` when it listed `fallback`. */
  results: number
  /** The chosen row's place in the list, from 1; absent when the reader chose nothing. */
  chosenPosition?: number
  /** Whether the chosen row was an index entry or one of `commands`. */
  chosenKind?: "result" | "command"
  /** `"layout"` or `"typo"` when the index answered a corrected query. */
  correction?: "layout" | "typo"
}

/** Props of {@link SiteSearch}. */
export interface SiteSearchProps {
  /** The site's prebuilt index, `JSON.stringify` of an `@spy4x/search` index. */
  src?: string
  /**
   * How the index is fetched: pass the page's own `fetch`. A port, because no component of this
   * library talks to the network by itself.
   */
  fetch: (src: string) => Promise<Response>
  /** Commands listed with the results, filtered by the query, all of them on an empty query. */
  commands?: readonly SiteSearchCommand[]
  /**
   * Commands listed instead of the empty message when a typed query finds no result and matches
   * no command: a way forward, such as "Read the docs". Unset, the palette says only `empty`.
   */
  fallback?: readonly SiteSearchCommand[]
  /** Group names listed first, in this order; other groups follow as they come. */
  groupOrder?: readonly string[]
  /** Overrides for the words; see {@link defaultSiteSearchLabels}. */
  labels?: Partial<SiteSearchLabels>
  /**
   * Called once per palette session, when a result is chosen or the palette closes. Nothing is
   * sent anywhere by the component itself.
   */
  onSearched?: (event: SiteSearchEvent) => void
  /**
   * `"field"`, the default, reads the placeholder with the hotkey hint; `"icon"` is a magnifier
   * whose tooltip shows both.
   */
  trigger?: "field" | "icon"
  /**
   * The search page's address up to and including `q=`, such as `/de/search?q=` on a site that
   * serves it per language: where the trigger links before hydration, and where an opening goes,
   * with what was typed, when the palette fails to load. Defaults to `SITE_SEARCH_PAGE`,
   * `/search?q=`.
   */
  searchPage?: string
  /**
   * What opens the palette; see `CommandPalette`'s `hotkeys`. Defaults to `["mod+k", "/"]`:
   * Ctrl/⌘+K first, so the trigger's hint shows it, then `/`.
   */
  hotkeys?: readonly string[]
  /** The words the hotkey hint shows for a key; see `KBD_LABELS`. */
  kbdLabels?: Partial<KbdLabels>
  /** The dialog's `data-e2e`; see `CommandPalette`. */
  dataE2E?: string
  /** Extra classes for the trigger; see `CommandPalette`. */
  class?: string
}

/**
 * A website's search: a field-shaped button people notice, and the `CommandPalette` it opens on a
 * click, `/` or Ctrl/⌘+K, over the site's own prebuilt `@spy4x/search` index at `src` and the
 * site's `commands`. A page loads only the trigger and the hotkeys up front: the palette's code
 * loads with `import()` when the pointer reaches the trigger, when it takes focus or when the reader
 * opens it, and the click, hotkey or key that asked for it opens it once it has loaded, with every
 * key typed on the page meanwhile in its field. When the
 * code fails to load, an opening goes to the search page (`searchPage`, default `/search?q=`) with
 * what was typed, as the link does before hydration, and a failed early load is forgotten. The
 * index is fetched as the palette loads, then kept; a failed fetch shows the error, and the next
 * keystroke, or the pointer or focus reaching the trigger again, tries again. Entries that would
 * link off the site, or to `javascript:`, are never listed. Until the page hydrates the trigger is
 * a link to the search page (`searchPage`, default `/search?q=`), which the site serves.
 *
 * @param props See {@link SiteSearchProps}.
 */
export function SiteSearch(props: SiteSearchProps): JSX.Element {
  const { trigger = "field", searchPage = SITE_SEARCH_PAGE } = props
  const hotkeys = props.hotkeys ?? SITE_SEARCH_HOTKEYS
  const { placeholder } = useLabels<Pick<CommandPaletteLabels, "placeholder">>(
    "CommandPalette",
    { placeholder: PALETTE_PLACEHOLDER },
    props.labels,
  )
  const apple = useApplePlatform()
  const button = useRef<HTMLButtonElement>(null)
  /** The palette, once its module has loaded. */
  const palette = useSignal<{ Palette: typeof SiteSearchPalette } | null>(null)
  /** The module's `import()` while it runs; cleared on a failure, so the next reach tries again. */
  const importing = useRef<Promise<void> | null>(null)
  /** What the palette handed back: its `open`, and what fetches the index. */
  const bound = useRef<{ api: CommandPaletteTrigger; warm: () => void } | null>(null)
  /** An opening asked for before the palette loaded, with the text typed meanwhile. */
  const pending = useRef<{ query?: string } | null>(null)
  /** Whether an explicit open is waiting for the palette module to load. */
  const busy = useSignal(false)
  /** Removes the page-wide key listener {@link keepKeys} added, while an opening waits. */
  const stopKeeping = useRef<(() => void) | null>(null)

  const setBusy = (next: boolean) => {
    if (busy.value === next) return
    busy.value = next
    document.dispatchEvent(new CustomEvent(SITE_SEARCH_BUSY_EVENT, { detail: next }))
  }

  /** Stops keeping keys, clears the pending open, and clears busy. */
  const clearPending = () => {
    stopKeeping.current?.()
    stopKeeping.current = null
    pending.current = null
    setBusy(false)
  }

  /**
   * While an opening waits for the palette, keeps every key typed anywhere on the page, swallows
   * Enter, deletes with Backspace, and cancels on Escape: after a hotkey, focus is still on the
   * page, so those keys reach no trigger.
   * Listens in the capture phase and takes the key from the page; the trigger then skips it.
   */
  const keepKeys = () => {
    if (stopKeeping.current !== null) return
    const keep = (event: KeyboardEvent) => {
      const next = pendingKey(pending.current?.query, event, hotkeys)
      if (next.kind === "ignore") return
      event.preventDefault()
      if (next.kind === "cancel") return clearPending()
      if (next.kind === "keep") return
      if (bound.current === null) pending.current = { query: next.query }
      else {
        clearPending()
        bound.current.api.open(next.query)
      }
    }
    document.addEventListener("keydown", keep, true)
    stopKeeping.current = () => document.removeEventListener("keydown", keep, true)
  }

  // A trigger that leaves the page while an opening waits leaves no listener behind.
  useEffect(() => clearPending, [])

  /** Loads the palette module, or once it has loaded fetches the index (again after a failure). */
  const reach = () => {
    if (bound.current !== null) return bound.current.warm()
    importing.current ??= import("./site-search-palette.tsx").then(
      (module) => {
        palette.value = { Palette: module.SiteSearchPalette }
      },
      () => {
        importing.current = null
        const asked = pending.current
        clearPending()
        // Chromium keeps a failed module fetch for the page's life: the next `import()` fails at
        // once, without a request. An opening goes where the link went before hydration instead.
        if (asked !== null) {
          location.assign(searchPage + encodeURIComponent(asked.query ?? ""))
        }
      },
    )
  }

  /**
   * {@link reach}, when the pointer or focus comes onto the trigger's button from elsewhere: never
   * for one moving inside the open palette, or a failing index would be fetched on every row it
   * crosses. Kept here, so the palette's island carries no handler for it.
   */
  const reachTrigger = (event: PointerEvent | FocusEvent) => {
    const trigger = button.current
    const from = event.relatedTarget
    if (
      trigger?.contains(event.target as Node) && !(from instanceof Node && trigger.contains(from))
    ) {
      reach()
    }
  }

  /**
   * Opens the palette with `typed` in the field, or with nothing: at once once it has loaded,
   * else as soon as it has, with every key typed on the page meanwhile.
   */
  const open = (typed?: string) => {
    const before = pending.current?.query
    const query = typed === undefined ? before : (before ?? "") + typed
    if (bound.current === null) {
      pending.current = { query }
      keepKeys()
      setBusy(true)
      return reach()
    }
    // The palette binds while it renders, before the effect below opens it: a key landing between
    // the two joins the keys kept meanwhile and opens it now, so the effect finds nothing waiting.
    clearPending()
    bound.current.api.open(query)
  }
  /** The latest {@link open}, for the page-wide listener added once below. */
  const latestOpen = useRef(open)
  latestOpen.current = open

  // `openSiteSearch` from anywhere on the page: the first mounted trigger takes it, with exactly
  // its query, so keys kept while the palette loads give way to it.
  useEffect(() => {
    const take = (event: Event) => {
      if (event.defaultPrevented) return
      event.preventDefault()
      const { detail } = event as CustomEvent<unknown>
      pending.current = null
      latestOpen.current(typeof detail === "string" ? detail : "")
    }
    document.addEventListener(SITE_SEARCH_OPEN_EVENT, take)
    return () => document.removeEventListener(SITE_SEARCH_OPEN_EVENT, take)
  }, [])

  // The palette has mounted and bound its `open`: the opening that loaded it happens now.
  useEffect(() => {
    const asked = pending.current
    if (palette.value === null || asked === null) return
    clearPending()
    bound.current?.api.open(asked.query)
  }, [palette.value])

  // Until the palette loads, its hotkeys load it; then the palette listens to them itself.
  useHotkeys(
    hotkeys.map((keys) => hotkeyActionBinding(keys, () => open(), () => button.current)),
    { enabled: hotkeys.length > 0 && palette.value === null },
  )

  const Palette = palette.value?.Palette
  return (
    <div class="contents" onPointerOver={reachTrigger} onFocusIn={reachTrigger}>
      <PaletteTrigger
        shape={trigger}
        placeholder={placeholder}
        hotkey={hotkeys[0]}
        shortcuts={hotkeys.length === 0
          ? undefined
          : hotkeys.map((keys) => ariaKeyShortcuts(keys, apple)).join(" ")}
        apple={apple}
        kbdLabels={props.kbdLabels}
        dataE2E={props.dataE2E}
        class={props.class}
        href={searchPage}
        busyIcon={busy.value ? (className) => <IconSpinner class={className} /> : undefined}
        button={button}
        onClick={() => open()}
        onKeyDown={(event) => {
          // Already kept by the page-wide listener while an opening waits.
          if (event.defaultPrevented) return
          const typed = trigger === "field" ? typedKey(event, hotkeys) : undefined
          if (typed === undefined) return
          event.preventDefault()
          open(typed)
        }}
      />
      {Palette !== undefined && (
        <Palette
          {...props}
          hotkeys={hotkeys}
          button={button}
          bind={(api, warm) => bound.current = { api, warm }}
        />
      )}
    </div>
  )
}
