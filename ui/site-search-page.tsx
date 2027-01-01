// The server half of `SiteSearch`: the no-JavaScript results page and a 404 page's guesses, over
// the same `@spy4x/search` index the palette loads. No hooks, so a server renders them as they are.

import type { JSX } from "preact"
import type { SearchEntry, SearchIndex } from "@spy4x/search"
import { isSiteHref, searchSite, type SiteIndex } from "./site-search-index.ts"

/**
 * Where `SiteSearch`'s trigger leads until the page hydrates, unless its `searchPage` prop says
 * otherwise: the site's search page at `/search`, with the query in `q`. The site serves it with
 * {@link searchPage}.
 */
export const SITE_SEARCH_PAGE = "/search?q="

/**
 * The page's address on the server, where there is no `location`: relative paths and `mailto:` pass
 * {@link isSiteHref} against it, and any address on another origin does not.
 */
const SERVER_BASE = "https://site.invalid/"

/** How many results the search page lists. */
const PAGE_RESULTS = 20

/** The longest query or path searched, in characters; the rest is ignored, so a huge one is cheap. */
const MAX_INPUT = 200

/** The most words of a path {@link notFoundMatches} searches, one search each. */
const MAX_PATH_WORDS = 8

/** How many hits of each path word {@link notFoundMatches} weighs. */
const WORD_CANDIDATES = 10

/** An index entry a result may link to: its `href` passed the site's link guard. */
export type SiteSearchEntry = SearchEntry & { href: string }

/** A link {@link searchPage} offers under "Try instead" when a query finds nothing. */
export interface SearchPageLink {
  label: string
  href: string
}

/** The words of {@link searchPage}; English defaults in {@link defaultSearchPageLabels}. */
export interface SearchPageLabels {
  /** What the page says when nothing matches `query`. */
  empty: (query: string) => string
  /** The heading over `suggestions` when nothing matches. */
  tryInstead: string
}

/** Shared directly so a closed trigger can drop both sets of defaults when bundled. */
export const emptySearchMessage = (query: string): string => `Nothing for “${query}”`

/** English defaults for the {@link SearchPageLabels}. */
export const defaultSearchPageLabels: Readonly<SearchPageLabels> = {
  empty: emptySearchMessage,
  tryInstead: "Try instead",
}

/** Options of {@link searchPage}. */
export interface SearchPageOptions {
  /** Overrides for the words; see {@link defaultSearchPageLabels}. */
  labels?: Partial<SearchPageLabels>
  /** Links listed under "Try instead" when the query finds nothing, such as the blog's index. */
  suggestions?: readonly SearchPageLink[]
}

/** A link alone on its line: a 44 px target on a phone, 36 px from `sm`, with a focus ring. */
const LINK = "flex min-h-11 sm:min-h-9 w-fit items-center rounded-sm font-medium text-foreground " +
  "underline underline-offset-2 hover:text-muted focus-visible:outline-hidden " +
  "focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 " +
  "focus-visible:ring-offset-focus"

/** Each index with how many of its entries no result may show, counted once per index. */
const sites = new WeakMap<SearchIndex, SiteIndex>()

/** `index` with its blocked entries counted, so a blocked entry never costs a result its place. */
function siteIndex(index: SearchIndex): SiteIndex {
  let site = sites.get(index)
  if (site === undefined) {
    const blocked = index.toJSON().entries.filter((entry) => !isSiteHref(entry.href, SERVER_BASE))
      .length
    site = { index, blocked }
    sites.set(index, site)
  }
  return site
}

/** `text` cut to {@link MAX_INPUT} characters without splitting one. */
const capped = (text: string) => [...text.slice(0, MAX_INPUT * 2)].slice(0, MAX_INPUT).join("")

/**
 * The site's search page for `query`, as the server renders it at `/search?q=` (see
 * {@link SITE_SEARCH_PAGE}): a list of the best entries, each a link with its detail or snippet;
 * `empty(query)` and `suggestions` under "Try instead" when nothing matches; nothing at all for an
 * empty query, so the page shows only its own search form. Entries that would link off the site,
 * or to `javascript:`, are never listed.
 *
 * @param index The site's `@spy4x/search` index, the one the palette loads.
 * @param query The `q` parameter of the request; only its first 200 characters are searched.
 * @param options Labels and fallback links; see {@link SearchPageOptions}.
 */
export function searchPage(
  index: SearchIndex,
  query: string,
  options: SearchPageOptions = {},
): JSX.Element | null {
  const text = capped(query.trim())
  if (text === "") return null
  const labels = { ...defaultSearchPageLabels, ...options.labels }
  const hits = searchSite(siteIndex(index), text, PAGE_RESULTS, SERVER_BASE)
  if (hits.entries.length > 0) {
    return (
      <ul class="flex flex-col gap-3">
        {hits.entries.map((entry, at) => {
          const detail = entry.detail ?? hits.snippets[at]
          return (
            <li key={entry.id ?? entry.href}>
              <a href={entry.href} class={LINK}>{entry.label}</a>
              {detail && <p class="max-w-2xl text-sm text-pretty text-muted">{detail}</p>}
            </li>
          )
        })}
      </ul>
    )
  }
  const suggestions = options.suggestions ?? []
  return (
    <div class="flex flex-col gap-4">
      <p class="text-foreground">{labels.empty(text)}</p>
      {suggestions.length > 0 && (
        <section class="flex flex-col gap-2">
          <h2 class="font-medium text-balance text-foreground">{labels.tryInstead}</h2>
          <ul class="flex flex-col gap-1">
            {suggestions.map((link) => (
              <li key={link.href}>
                <a href={link.href} class={LINK}>{link.label}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/**
 * The entries a 404 page offers under "Maybe you were looking for": `pathname` read as words
 * (`/blog/stripe-webhook-idempotent` searches "blog", "stripe", "webhook" and "idempotent", each
 * forgiving one typo), best first by how many words an entry matches. Never the entry at
 * `pathname` itself, nor one that would link off the site. A malformed `%` escape is skipped, not
 * thrown; only the first 200 characters and eight words are searched, so a huge path stays cheap.
 *
 * @param index The site's `@spy4x/search` index, the one the palette loads.
 * @param pathname The path that was not found, such as `url.pathname`.
 * @param limit How many entries to return.
 */
export function notFoundMatches(
  index: SearchIndex,
  pathname: string,
  limit = 3,
): SiteSearchEntry[] {
  const path = capped(pathname)
  let decoded: string
  try {
    decoded = decodeURIComponent(path)
  } catch {
    decoded = path.replace(/%[0-9a-f]{0,2}/gi, " ")
  }
  const words = new Set(
    decoded.replace(/\.(?:html?|php|aspx?)$/i, "").split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 1),
  )
  const site = siteIndex(index)
  const tally = new Map<SiteSearchEntry, { words: number; rank: number }>()
  for (const word of [...words].slice(0, MAX_PATH_WORDS)) {
    searchSite(site, word, WORD_CANDIDATES, SERVER_BASE).entries.forEach((entry, rank) => {
      const score = tally.get(entry) ?? { words: 0, rank: 0 }
      score.words++
      score.rank += rank
      tally.set(entry, score)
    })
  }
  // Leading slashes collapse, so `//blog/post` is a path, not the host `blog`, and `//[x` parses.
  const self = URL.parse(path.replace(/^\/+/, `/`), SERVER_BASE)?.pathname ?? path
  return [...tally]
    .filter(([entry]) => new URL(entry.href, SERVER_BASE).pathname !== self)
    .sort(([, a], [, b]) => b.words - a.words || a.rank - b.rank)
    .slice(0, limit)
    .map(([entry]) => entry)
}
