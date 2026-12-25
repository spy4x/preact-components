/**
 * `SEOHead` — the page-head tag set, and the JSON-LD graph that mirrors it.
 *
 * Two exports, one definition: {@link seoHeadTags} returns the tag set as data (so an app whose
 * head is not a component tree can inject it, and so tests can assert the exact set), and
 * {@link SEOHead} renders that same set as JSX. Nothing is read from a global store: the props
 * *are* the page head, which is what makes this package usable from a layout, a route or a test.
 *
 * The canonical address is normalised before anything is emitted, and a `BreadcrumbList` is
 * emitted only for a trail the caller stated — nothing here reads a path and names a crumb after
 * a segment of it.
 */

import type { JSX } from "preact"
import type { PageHead } from "./head.ts"
import { breadcrumbListJsonLd, jsonLdText, normalizeCanonical } from "@spy4x/platform/universal/seo"

/**
 * HTML element name allowed in a `SEOHead` {@link HeadTag}: `"title"`, `"meta"`, `"link"`, or
 * `"script"`.
 */
export type HeadTagName = "title" | "meta" | "link" | "script"

/**
 * Serialisable `<head>` element descriptor returned by {@link seoHeadTags} for {@link SEOHead}:
 * `tag`, `attrs`, optional `text`, and `key`.
 */
export interface HeadTag {
  tag: HeadTagName
  attrs: Record<string, string>
  /** Text content: the document title, or the JSON-LD body. */
  text?: string
  /**
   * Identity for a host head pipeline, set only on a tag that shares its type and attributes with
   * a sibling and differs in content alone, such as each `og:locale:alternate`. Fresh's `<Head>`
   * would merge those into one; a key unique to the value keeps each.
   */
  key?: string
}

/**
 * Build the JSON-LD `@graph` for a page: the caller's entities, then the breadcrumb.
 *
 * The breadcrumb is the `crumbs` the caller stated, and it is emitted only when there are at
 * least two of them: a trail consisting of the current page alone is noise in a rich result, and
 * a page that states none wants none. Returns `[]` when nothing is left to emit.
 *
 * @param head The page head the graph describes.
 */
export function seoHeadJsonLd(head: PageHead): unknown[] {
  const graph: unknown[] = [...(head.jsonLd ?? [])]
  const crumbs = head.crumbs ?? []

  if (crumbs.length > 1) graph.push(breadcrumbListJsonLd(head.canonical, crumbs))

  return graph
}

/**
 * Each alternate Open Graph locale, supplied or derived from `lang`, once each.
 * Excludes `x-default`, links to this page and the page's own locale.
 */
function alternateLocales(
  locale: string,
  canonical: string,
  alternates: NonNullable<PageHead["alternates"]>,
): string[] {
  function canonicalLocale(lang: string): string | undefined {
    try {
      return Intl.getCanonicalLocales(lang)[0].replaceAll("-", "_")
    } catch {
      return undefined
    }
  }

  const seen = new Set([canonicalLocale(locale.replaceAll("_", "-"))])
  const locales: string[] = []
  for (const { lang, url, ogLocale } of alternates) {
    if (lang.toLowerCase() === "x-default" || url === canonical) continue
    const value = ogLocale ?? canonicalLocale(lang)
    if (!value || seen.has(value)) continue
    seen.add(value)
    locales.push(value)
  }
  return locales
}

/**
 * The full `<head>` tag set for a page, in document order.
 *
 * Primary meta (the `hreflang` alternates right after the canonical link), then the Twitter card,
 * then Open Graph, then JSON-LD. Optional tags are omitted
 * rather than emitted empty — no `og:image=""`, no `og:site_name` a caller did not supply. The
 * image's alt text and size are emitted only with the image they describe.
 *
 * `<link rel="canonical">`, `og:url` and every `hreflang` link carry the *normalised* address.
 * An address outside `http`/`https` rejects the whole set before any tags are emitted.
 *
 * @param head Page head; only `title`, `description` and `canonical` are required.
 * @returns Tag descriptors, ready to render or to hand to a non-JSX head pipeline.
 */
export function seoHeadTags(head: PageHead): HeadTag[] {
  const canonical = normalizeCanonical(head.canonical)
  // A page never claims a large preview image it has none of: `summary_large_image` only when an
  // `ogImage` is given, unless the caller overrides it — see `PageHead.twitterCard`.
  const twitterCard = head.twitterCard ?? (head.ogImage ? "summary_large_image" : "summary")

  const alternates = (head.alternates ?? []).map(({ lang, url, ogLocale }) => ({
    lang,
    ogLocale,
    url: normalizeCanonical(url),
  }))

  const tags: HeadTag[] = [
    { tag: "title", attrs: {}, text: head.title },
    { tag: "meta", attrs: { name: "description", content: head.description } },
    { tag: "link", attrs: { rel: "canonical", href: canonical } },
    ...alternates.map(({ lang, url }): HeadTag => ({
      tag: "link",
      attrs: { rel: "alternate", hreflang: lang, href: url },
    })),
    {
      tag: "meta",
      attrs: {
        name: "robots",
        content: head.noindex ? "noindex, nofollow" : "index, follow",
      },
    },

    { tag: "meta", attrs: { name: "twitter:card", content: twitterCard } },
  ]

  if (head.twitterSite) {
    tags.push({ tag: "meta", attrs: { name: "twitter:site", content: head.twitterSite } })
  }
  if (head.twitterCreator) {
    tags.push({ tag: "meta", attrs: { name: "twitter:creator", content: head.twitterCreator } })
  }
  tags.push(
    { tag: "meta", attrs: { name: "twitter:title", content: head.title } },
    { tag: "meta", attrs: { name: "twitter:description", content: head.description } },
  )
  if (head.ogImage) {
    tags.push({ tag: "meta", attrs: { name: "twitter:image", content: head.ogImage } })
    if (head.imageAlt) {
      tags.push({ tag: "meta", attrs: { name: "twitter:image:alt", content: head.imageAlt } })
    }
  }

  tags.push(
    { tag: "meta", attrs: { property: "og:type", content: head.ogType ?? "website" } },
    { tag: "meta", attrs: { property: "og:title", content: head.title } },
    { tag: "meta", attrs: { property: "og:description", content: head.description } },
    { tag: "meta", attrs: { property: "og:url", content: canonical } },
  )
  if (head.ogImage) {
    tags.push({ tag: "meta", attrs: { property: "og:image", content: head.ogImage } })
    // The size and the alt text follow their image, as the Open Graph protocol lists structured
    // properties.
    if (head.imageWidth !== undefined) {
      tags.push({
        tag: "meta",
        attrs: { property: "og:image:width", content: String(head.imageWidth) },
      })
    }
    if (head.imageHeight !== undefined) {
      tags.push({
        tag: "meta",
        attrs: { property: "og:image:height", content: String(head.imageHeight) },
      })
    }
    if (head.imageAlt) {
      tags.push({ tag: "meta", attrs: { property: "og:image:alt", content: head.imageAlt } })
    }
  }
  if (head.siteName) {
    tags.push({ tag: "meta", attrs: { property: "og:site_name", content: head.siteName } })
  }
  if (head.locale) {
    tags.push({ tag: "meta", attrs: { property: "og:locale", content: head.locale } })
    for (const locale of alternateLocales(head.locale, canonical, alternates)) {
      tags.push({
        tag: "meta",
        attrs: { property: "og:locale:alternate", content: locale },
        key: `og:locale:alternate:${locale}`,
      })
    }
  }

  const graph = seoHeadJsonLd(head)
  if (graph.length > 0) {
    tags.push({
      tag: "script",
      attrs: { type: "application/ld+json" },
      text: jsonLdText({ "@context": "https://schema.org", "@graph": graph }),
    })
  }

  return tags
}

/**
 * One tag as JSX, never with an index `key`. Fresh's `<Head>` prints a head tag's key as
 * `data-key` and treats it as the tag's identity across every `<Head>` block on the page, so an
 * index key replaced another block's tag that happened to share the number. With no key, Fresh
 * identifies each tag by its type and attributes, which are unique within this set except for the
 * tags that carry {@link HeadTag.key}, a name no index key can equal. Preact matches unkeyed
 * children by position, which for these tags only means rewriting attributes.
 */
function renderTag(tag: HeadTag) {
  switch (tag.tag) {
    case "title":
      return <title>{tag.text}</title>
    case "link":
      return <link {...tag.attrs} />
    case "script":
      return (
        <script
          {...tag.attrs}
          // `jsonLdText` serialises this JSON with `<`, `>` and `&` escaped.
          dangerouslySetInnerHTML={{ __html: tag.text ?? "" }}
        />
      )
    default:
      return <meta key={tag.key} {...tag.attrs} />
  }
}

/**
 * Render the `seoHeadTags(head)` descriptor list (meta, canonical, hreflang, Open Graph, Twitter
 * Card, JSON-LD) as JSX.
 *
 * The fragment goes wherever the host framework puts head tags — `<Head>` in Fresh, a
 * `<HeadContent>` in a custom `_app.tsx`, or straight into an SSR string. The component itself
 * touches no framework and no global, so it also renders under `preact-render-to-string` in a
 * test with no head pipeline at all.
 */
export function SEOHead(head: PageHead): JSX.Element {
  return <>{seoHeadTags(head).map((tag) => renderTag(tag))}</>
}
