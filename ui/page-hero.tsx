import { cn } from "@spy4x/preact-cn"
import type { ComponentChildren, JSX } from "preact"
import { useFormat } from "./format.tsx"
import { useLabels } from "./i18n.tsx"

/** The person who wrote a page, named in {@link PageHero}'s meta line. */
export interface PageHeroAuthor {
  /** The name shown, such as "Anton Shubin". */
  name: string
  /** Where the name links, such as the author's about page. Without it the name is plain text. */
  href?: string
}

/** The words of {@link PageHero}'s meta line. */
export interface PageHeroLabels {
  /** Before the author's name. Default `"By"`. */
  by: string
  /** Before the date. Default `"Updated"`. */
  updated: string
}

/** The English words {@link PageHero} shows when the caller passes none. */
export const PAGE_HERO_LABELS: PageHeroLabels = {
  by: "By",
  updated: "Updated",
}

const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/

/** The author link: foreground text, underlined on hover, with the library's focus ring. */
const AUTHOR_LINK = "font-medium text-foreground underline-offset-4 hover:underline " +
  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus " +
  "focus-visible:ring-offset-2 focus-visible:ring-offset-focus"

/** Whether `value` is `YYYY-MM-DD` and that day exists: `2026-02-30` and `2026-13-01` do not. */
function isCalendarDay(value: string): boolean {
  if (!CALENDAR_DAY.test(value)) return false
  const day = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value)
}

/** Props of {@link PageHero}. */
export interface PageHeroProps {
  /** A short line above the title, in mono accent text, such as "Pricing". */
  eyebrow?: ComponentChildren
  /** The page's heading, its `<h1>`. */
  title: ComponentChildren
  /** One or two sentences under the title, in the lead size. */
  lead?: ComponentChildren
  /** The page's buttons, or a line such as a date, under the lead. */
  children?: ComponentChildren
  /** Who wrote the page, in the quiet meta line under the buttons. */
  author?: PageHeroAuthor
  /**
   * The calendar day the page last changed, `YYYY-MM-DD`, in the meta line under the buttons as a
   * `<time datetime>`. Shown in the reader's region format (`FormatContext`), counted in UTC so
   * the day never shifts with the server's or the reader's zone. Any other shape, or a day that
   * does not exist (`2026-02-30`), throws.
   */
  updated?: string
  /**
   * A short caveat under the meta line, in the same quiet text, such as "Work in progress" or a
   * disclosure. The meta line and the note read as one block, `gap-1` apart.
   */
  note?: ComponentChildren
  /** The meta line's words; see {@link PAGE_HERO_LABELS}. */
  labels?: Partial<PageHeroLabels>
  /**
   * `"page"`, the default, sets the title as a marketing page `h1`. `"home"` sets it as the
   * marketing hero `h1` and spaces the text in two groups, for a public site's home page.
   */
  size?: "page" | "home"
  /**
   * Product media after the text, such as `WindowFrame variant="plain"` holding a `DemoVideo`, a
   * `LoopVideo` or an `<img>` with its `width` and `height`.
   */
  media?: ComponentChildren
  /**
   * Where `media` sits: `"below"` the text, the default, or `"side"`, beside it from `lg` (the
   * start side is the text's, so it mirrors in right-to-left). On a phone it is always below.
   */
  mediaPlacement?: "below" | "side"
  /** Utilities merged over the band's own, such as a background. */
  class?: string
}

/** The band's column: the marketing width, its gutters and its padding. */
const COLUMN = "mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16"

/**
 * The top band of an inner page on a public site: an eyebrow, the page's `<h1>`, a lead and its
 * buttons, in the marketing column (`max-w-6xl`) with a hairline under it.
 *
 * Sizes and spacing are the design language's (`docs/design-language.md`): the title is the
 * marketing page `h1` (`text-3xl`, `text-5xl` from `lg`, weight 600, balanced), the lead is
 * `text-lg` to `text-xl`, muted and at most `max-w-2xl`, and the band is `py-12`, `py-16` from
 * `lg`. It renders on the server and needs no JavaScript.
 *
 * `author` and `updated` add one quiet line under the buttons (`text-sm`, muted), which wraps on a
 * phone: the byline and the "Updated" date a reader and a search engine look for on an article.
 * `note` adds a caveat right under that line, in the same block.
 *
 * `size="home"` makes it a home page hero: the marketing hero `h1` (`text-4xl`, `text-6xl` from
 * `lg`, weight 700), the eyebrow, title and lead `gap-4` apart, and the buttons and note `gap-3`
 * apart, `gap-8` below them. `media` comes after the text in every layout, `gap-12` from it:
 * below by default, or beside it from `lg` with `mediaPlacement="side"`. Its wrapper is `min-w-0`
 * and crops nothing, so media that reserves its box (a poster with `width` and `height`) moves
 * nothing when it loads. The hero adds no motion of its own.
 *
 * The band is a `<div>`, not a `<header>`: a page that places it outside `<main>` would otherwise
 * gain a second banner landmark beside its site header.
 *
 * @param props See {@link PageHeroProps}.
 * @returns The band.
 */
export function PageHero(
  {
    eyebrow,
    title,
    lead,
    children,
    author,
    updated,
    note,
    labels,
    size = "page",
    media,
    mediaPlacement = "below",
    class: className,
  }: PageHeroProps,
): JSX.Element {
  const format = useFormat()
  if (updated !== undefined && !isCalendarDay(updated)) {
    throw new Error(`PageHero: updated must be a calendar day, YYYY-MM-DD, got "${updated}"`)
  }
  const words = useLabels("PageHero", PAGE_HERO_LABELS, labels)
  const home = size === "home"
  const hasMedia = media !== undefined && media !== null && media !== false
  // A 0 is a note to show; JSX would print a bare 0 for `note && …` and nothing for "".
  const hasNote = note !== undefined && note !== null && note !== false && note !== ""
  const head = (
    <>
      {eyebrow && <p class="font-mono text-sm font-medium text-primary">{eyebrow}</p>}
      <h1
        class={home
          ? "max-w-3xl text-4xl font-bold tracking-tight text-balance wrap-anywhere " +
            "text-foreground lg:text-6xl"
          : "max-w-3xl text-3xl font-semibold tracking-tight text-balance wrap-anywhere " +
            "text-foreground lg:text-5xl"}
      >
        {title}
      </h1>
      {lead && (
        <p class="max-w-2xl text-lg text-muted text-pretty wrap-anywhere lg:text-xl">{lead}</p>
      )}
    </>
  )
  const meta = (author || updated || hasNote) && (
    <div class="flex flex-col gap-1">
      {(author || updated) && (
        <p
          class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted"
          data-e2e="page-hero-meta"
        >
          {author && (
            <span>
              {words.by} {author.href
                ? (
                  <a
                    class={AUTHOR_LINK}
                    href={author.href}
                  >
                    {author.name}
                  </a>
                )
                : <span class="font-medium text-foreground">{author.name}</span>}
            </span>
          )}
          {updated && (
            <span>
              {words.updated} <time dateTime={updated}>{format.utc().date(updated)}</time>
            </span>
          )}
        </p>
      )}
      {hasNote && (
        <p class="max-w-2xl text-sm text-muted text-pretty" data-e2e="page-hero-note">
          {note}
        </p>
      )}
    </div>
  )
  const text = home
    ? (
      <div class="flex min-w-0 flex-col gap-8" data-e2e="page-hero-text">
        <div class="flex flex-col gap-4">{head}</div>
        {(children || meta) && (
          <div class="flex flex-col gap-3">
            {children}
            {meta}
          </div>
        )}
      </div>
    )
    : (
      <>
        {head}
        {children}
        {meta}
      </>
    )
  // Without media a page hero is one column `gap-4`, as it always was; media gets the wide gap.
  const layout = !hasMedia
    ? (home ? "flex flex-col gap-12" : "flex flex-col gap-4")
    : mediaPlacement === "side"
    ? "grid gap-12 lg:grid-cols-2 lg:items-center"
    : "flex flex-col gap-12"
  return (
    <div class={cn("border-b border-subtle", className)} data-e2e="page-hero">
      <div class={`${COLUMN} ${layout}`}>
        {hasMedia && !home ? <div class="flex min-w-0 flex-col gap-4">{text}</div> : text}
        {hasMedia && <div class="min-w-0" data-e2e="page-hero-media">{media}</div>}
      </div>
    </div>
  )
}
