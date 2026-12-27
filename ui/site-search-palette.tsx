/**
 * The palette of `SiteSearch`: `CommandPalette` over the site's index and commands. `SiteSearch`
 * loads this module with `import()` on the first interaction, so a page whose search stays closed
 * never downloads it. Internal: not an export of the package.
 */

import type { JSX, RefObject } from "preact"
import { useSignal } from "@preact/signals"
import { useEffect, useRef } from "preact/hooks"
import {
  CommandPalette,
  type CommandPaletteOption,
  type CommandPaletteTrigger,
  groupOptions,
  matchOptions,
} from "./command-palette.tsx"
import { useLabels } from "./i18n.tsx"
import { bestMatch } from "./palette-pins.ts"
import {
  fetchSiteIndex,
  hashTarget,
  orderGroups,
  reportedQuery,
  resultIds,
  searchSite,
  type SiteIndex,
  withFallback,
} from "./site-search-index.ts"
import {
  defaultSiteSearchLabels,
  type SiteSearchCommand,
  type SiteSearchProps,
} from "./site-search.tsx"

/** How many results a query lists, besides the commands it matches. */
const RESULT_ROWS = 10

/** A palette row: an index entry, which has an `href`, or a command, which has a `run`. */
interface SiteSearchOption extends CommandPaletteOption {
  href?: string
}

/** Props of {@link SiteSearchPalette}: `SiteSearch`'s, plus how it hands over control. */
export interface SiteSearchPaletteProps extends SiteSearchProps {
  /** The hotkeys `SiteSearch` resolved, which the palette now listens to. */
  hotkeys: readonly string[]
  /** `SiteSearch`'s trigger, which focus goes back to when nothing else had it as the palette opened. */
  button: RefObject<HTMLButtonElement>
  /** Called on every render with the palette's `open` and with what fetches the index. */
  bind: (api: CommandPaletteTrigger, warm: () => void) => void
}

/** What one palette session has learned so far, for `onSearched`. */
interface Session {
  query: string
  rows: readonly SiteSearchOption[]
  correction?: "layout" | "typo"
  /** Whether `rows` are the `fallback`, listed because the query found nothing. */
  fellBack?: boolean
  chosen?: SiteSearchOption
  reported: boolean
}

/**
 * The 1-based place of `chosen` in the list the palette draws: the Best match for `query` pinned
 * first, then the other rows by group. `undefined` when nothing was chosen or `chosen` is not in
 * `rows`.
 *
 * @param rows The rows listed, in the order the search ranked them.
 * @param query What the reader typed.
 * @param chosen The row picked.
 */
export function chosenPosition(
  rows: readonly SiteSearchOption[],
  query: string,
  chosen: SiteSearchOption | undefined,
): number | undefined {
  const best = bestMatch(rows, query)
  const order = [
    ...best === undefined ? [] : [best],
    ...groupOptions(rows.filter((row) => row !== best)).flatMap((group) => group.options),
  ]
  const index = chosen === undefined ? -1 : order.indexOf(chosen)
  return index < 0 ? undefined : index + 1
}

/**
 * Opens a result: a heading on this page by its hash, focused so its `:target` tint shows and a
 * keyboard reader goes on from there; any other address in this tab, or in a new one when the
 * reader asked for that.
 */
function openHref(href: string, newTab: boolean): void {
  const url = new URL(href, location.href)
  if (newTab && url.protocol !== "mailto:") {
    globalThis.open(url.href, "_blank", "noopener")
    return
  }
  const here = url.origin === location.origin && url.pathname === location.pathname &&
    url.search === location.search
  if (!here || url.hash === "") return location.assign(url.href)
  location.hash = url.hash
  const target = document.getElementById(hashTarget(url.hash))
  if (target === null) return
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1")
  target.scrollIntoView()
  target.focus({ preventScroll: true })
}

/**
 * `SiteSearch`'s palette, drawn without a trigger of its own: `SiteSearch` keeps drawing its
 * trigger and opens the palette through `bind`. Fetches the index as soon as it mounts, since it
 * mounts only once someone reached for the search.
 *
 * @param props See {@link SiteSearchPaletteProps}.
 */
export function SiteSearchPalette(props: SiteSearchPaletteProps): JSX.Element {
  const { src = "/search.json", commands = [], groupOrder = [] } = props
  const own = useLabels("SiteSearch", defaultSiteSearchLabels, props.labels, { empty: ["query"] })
  const query = useSignal("")
  /** Whether the list shows `fallback`, so the status says nothing matched, not "1 result". */
  const listsFallback = useSignal(false)
  const loading = useRef<Promise<SiteIndex> | null>(null)
  const session = useRef<Session>({ query: "", rows: [], reported: true })
  const latest = useRef(props)
  latest.current = props

  /** The index, fetched once; a failure is forgotten, so the next call fetches again. */
  const load = () =>
    loading.current ??= fetchSiteIndex(latest.current.fetch, src, location.href).catch((error) => {
      loading.current = null
      throw error
    })
  const warm = () => {
    load().catch(() => {})
  }

  useEffect(warm, [])

  /** Tells `onSearched` about the session, once. */
  const report = () => {
    const now = session.current
    if (now.reported) return
    now.reported = true
    latest.current.onSearched?.({
      query: reportedQuery(now.query),
      results: now.fellBack ? 0 : now.rows.length,
      chosenPosition: chosenPosition(now.rows, now.query, now.chosen),
      chosenKind: now.chosen === undefined ? undefined : now.chosen.run ? "command" : "result",
      correction: now.correction,
    })
  }

  /** `command` as a row that tells `onSearched` it was chosen before it runs. */
  const commandRow = (command: SiteSearchCommand) => {
    const row: SiteSearchOption = {
      ...command,
      run: () => {
        session.current.chosen = row
        if (!command.keepOpen) report()
        command.run()
      },
    }
    return row
  }
  const commandRows = commands.map(commandRow)
  const fallbackRows = (props.fallback ?? []).map(commandRow)

  const search = async (typed: string, signal: AbortSignal): Promise<SiteSearchOption[]> => {
    const text = typed.trim()
    query.value = text
    // A query starting with ">" lists only the commands, as the palette's "> for commands" says.
    const commandsOnly = text.startsWith(">")
    let rows: SiteSearchOption[] = matchOptions(
      commandRows,
      commandsOnly ? text.slice(1).trim() : text,
    )
    let correction: Session["correction"]
    if (text === "") {
      // Opening the palette fetches the index; the commands show at once.
      warm()
    } else if (!commandsOnly) {
      const hits = searchSite(await load(), text, RESULT_ROWS, location.href)
      correction = hits.correction
      const ids = resultIds(hits.entries)
      rows = [
        ...hits.entries.map((entry, index) => ({
          id: ids[index],
          label: entry.label,
          detail: entry.detail ?? hits.snippets[index],
          hint: hits.aliases[index],
          group: entry.group,
          href: entry.href,
        })),
        ...rows,
      ]
    }
    const listed = withFallback(rows, fallbackRows, text)
    const fellBack = listed.fellBack
    rows = orderGroups(listed.rows, latest.current.groupOrder ?? groupOrder)
    if (!signal.aborted) {
      Object.assign(session.current, { query: text, rows, correction, fellBack })
      listsFallback.value = fellBack
    }
    return rows
  }

  return (
    <CommandPalette<SiteSearchOption>
      search={search}
      debounce={0}
      // `SiteSearch` draws the trigger; the palette only learns where it is and hands back `open`.
      trigger={(api) => {
        api.ref(props.button.current)
        props.bind(api, warm)
        return null
      }}
      hotkeys={props.hotkeys}
      kbdLabels={props.kbdLabels}
      dataE2E={props.dataE2E}
      labels={{
        ...props.labels,
        error: own.error,
        empty: query.value === "" ? "" : own.empty(query.value),
        ...(listsFallback.value ? { results: () => own.empty(query.value) } : {}),
      }}
      onOpenChange={(open) => {
        if (open) session.current = { query: "", rows: [], reported: false }
        else report()
      }}
      onSelect={(option, { alternative }) => {
        session.current.chosen = option
        report()
        if (option.href !== undefined) openHref(option.href, alternative)
      }}
    />
  )
}
