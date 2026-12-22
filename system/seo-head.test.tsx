import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import type { PageHead } from "./head.ts"
import { SEOHead, seoHeadJsonLd, seoHeadTags } from "./seo-head.tsx"

const PAGE: PageHead = {
  title: "Widgets — Acme",
  description: "Widgets for teams.",
  canonical: "https://acme.example/products/widgets",
  ogImage: "https://acme.example/og/widgets.png",
  siteName: "Acme",
  twitterSite: "@acme",
  twitterCreator: "@jane",
  imageAlt: "Three blue widgets on a desk",
  imageWidth: 1200,
  imageHeight: 630,
  locale: "en_US",
  crumbs: [
    { name: "Home", href: "/" },
    { name: "Products", href: "/products" },
    { name: "Widgets" },
  ],
}

/**
 * A canonical address carrying every part that must not be published: credentials, a mixed-case
 * host, the default port and a fragment. Its cleaned form differs visibly from what is handed in.
 */
const DIRTY_CANONICAL = "https://user:pw@ACME.Example:443/products/widgets?page=2#reviews"
const CLEAN_CANONICAL = "https://acme.example/products/widgets?page=2"

/** Every tag as a flat `key=value` bag, for order-insensitive lookups by name/property. */
function tagMap(head: PageHead): Map<string, string> {
  const map = new Map<string, string>()
  for (const tag of seoHeadTags(head)) {
    const key = tag.attrs.name ?? tag.attrs.property ?? tag.attrs.rel ?? tag.tag
    map.set(key, tag.attrs.content ?? tag.attrs.href ?? tag.text ?? "")
  }
  return map
}

/** The JSON-LD `@graph` a page emits, parsed back out of the rendered markup. */
function graphOf(head: PageHead): unknown[] {
  const script = seoHeadTags(head).find((tag) => tag.tag === "script")?.text
  if (!script) throw new Error("no JSON-LD script for this page")
  return JSON.parse(script)["@graph"] as unknown[]
}

describe("seoHeadTags", () => {
  it("emits the primary meta set in document order", () => {
    const tags = seoHeadTags(PAGE)

    expect(tags.slice(0, 4)).toEqual([
      { tag: "title", attrs: {}, text: "Widgets — Acme" },
      { tag: "meta", attrs: { name: "description", content: "Widgets for teams." } },
      { tag: "link", attrs: { rel: "canonical", href: "https://acme.example/products/widgets" } },
      { tag: "meta", attrs: { name: "robots", content: "index, follow" } },
    ])
  })

  it("emits the twitter card set", () => {
    // twitter:card itself is covered below, by the "derives …" and "lets a caller force …" tests.
    const tags = tagMap(PAGE)

    expect(tags.get("twitter:site")).toBe("@acme")
    expect(tags.get("twitter:creator")).toBe("@jane")
    expect(tags.get("twitter:title")).toBe("Widgets — Acme")
    expect(tags.get("twitter:description")).toBe("Widgets for teams.")
    expect(tags.get("twitter:image")).toBe("https://acme.example/og/widgets.png")
  })

  it("derives summary_large_image when an ogImage is given", () => {
    expect(tagMap(PAGE).get("twitter:card")).toBe("summary_large_image")
  })

  it("derives summary when no ogImage is given", () => {
    const tags = tagMap({ ...PAGE, ogImage: undefined })

    expect(tags.get("twitter:card")).toBe("summary")
  })

  it("lets a caller force summary despite an ogImage", () => {
    const tags = tagMap({ ...PAGE, twitterCard: "summary" })

    expect(tags.get("twitter:card")).toBe("summary")
  })

  it("lets a caller force summary_large_image with no ogImage", () => {
    const tags = tagMap({ ...PAGE, ogImage: undefined, twitterCard: "summary_large_image" })

    expect(tags.get("twitter:card")).toBe("summary_large_image")
  })

  it("never emits twitter:card twice, across every image/override combination", () => {
    const cardTagCount = (head: PageHead) =>
      seoHeadTags(head).filter((tag) => tag.tag === "meta" && tag.attrs.name === "twitter:card")
        .length

    expect(cardTagCount(PAGE)).toBe(1)
    expect(cardTagCount({ ...PAGE, ogImage: undefined })).toBe(1)
    expect(cardTagCount({ ...PAGE, twitterCard: "summary" })).toBe(1)
    expect(cardTagCount({ ...PAGE, ogImage: undefined, twitterCard: "summary_large_image" })).toBe(
      1,
    )
  })

  it("emits the open graph set", () => {
    const tags = tagMap(PAGE)

    expect(tags.get("og:type")).toBe("website")
    expect(tags.get("og:title")).toBe("Widgets — Acme")
    expect(tags.get("og:url")).toBe("https://acme.example/products/widgets")
    expect(tags.get("og:image")).toBe("https://acme.example/og/widgets.png")
    expect(tags.get("og:image:width")).toBe("1200")
    expect(tags.get("og:image:height")).toBe("630")
    expect(tags.get("og:image:alt")).toBe("Three blue widgets on a desk")
    expect(tags.get("og:site_name")).toBe("Acme")
    expect(tags.get("og:locale")).toBe("en_US")
  })

  it("defaults og:type to website and honours an override", () => {
    expect(tagMap(PAGE).get("og:type")).toBe("website")

    const article = tagMap({ ...PAGE, ogType: "article" })
    expect(article.get("og:type")).toBe("article")
  })

  it("switches robots to noindex, nofollow", () => {
    expect(tagMap({ ...PAGE, noindex: true }).get("robots")).toBe("noindex, nofollow")
  })

  it("omits every optional tag a caller did not supply", () => {
    const tags = tagMap({
      title: "Bare",
      description: "Bare page.",
      canonical: "https://acme.example/bare",
    })

    for (
      const key of [
        "og:image",
        "og:image:width",
        "og:image:height",
        "og:image:alt",
        "og:site_name",
        "og:locale",
        "twitter:site",
        "twitter:creator",
        "twitter:image",
        "twitter:image:alt",
      ]
    ) {
      expect(tags.has(key)).toBe(false)
    }
  })

  it("puts the image size right after og:image, width first", () => {
    const keys = seoHeadTags(PAGE).map((tag) => tag.attrs.property ?? tag.attrs.name)
    const image = keys.indexOf("og:image")

    expect(keys.slice(image, image + 3)).toEqual(["og:image", "og:image:width", "og:image:height"])
  })

  it("publishes the image's alt text in both the open graph and the twitter sets", () => {
    const tags = tagMap(PAGE)

    expect(tags.get("og:image:alt")).toBe("Three blue widgets on a desk")
    expect(tags.get("twitter:image:alt")).toBe("Three blue widgets on a desk")
  })

  it("puts each alt text right after its image's own tags", () => {
    const keys = seoHeadTags(PAGE).map((tag) => tag.attrs.property ?? tag.attrs.name)

    expect(keys[keys.indexOf("twitter:image") + 1]).toBe("twitter:image:alt")
    expect(keys[keys.indexOf("og:image:height") + 1]).toBe("og:image:alt")
  })

  it("publishes no alt text for a page with no image", () => {
    const tags = tagMap({ ...PAGE, ogImage: undefined })

    expect(tags.has("og:image:alt")).toBe(false)
    expect(tags.has("twitter:image:alt")).toBe(false)
  })

  it("omits both alt tags when imageAlt is empty", () => {
    const tags = tagMap({ ...PAGE, imageAlt: "" })

    expect(tags.get("og:image")).toBe(PAGE.ogImage)
    expect(tags.get("twitter:image")).toBe(PAGE.ogImage)
    expect(tags.has("og:image:alt")).toBe(false)
    expect(tags.has("twitter:image:alt")).toBe(false)
  })

  it("puts twitter:creator right after twitter:site", () => {
    const keys = seoHeadTags(PAGE).map((tag) => tag.attrs.name)
    const site = keys.indexOf("twitter:site")

    expect(keys[site + 1]).toBe("twitter:creator")
  })

  it("publishes no image size for a page with no image", () => {
    const tags = tagMap({ ...PAGE, ogImage: undefined })

    expect(tags.has("og:image:width")).toBe(false)
    expect(tags.has("og:image:height")).toBe(false)
  })

  it("does not emit an empty og:image when only the social image is missing", () => {
    const tags = tagMap({ ...PAGE, ogImage: undefined })

    expect(tags.get("og:image")).toBeUndefined()
    expect(tags.get("twitter:image")).toBeUndefined()
  })

  it("emits one script tag, last, for the JSON-LD graph", () => {
    const tags = seoHeadTags(PAGE)
    const last = tags.at(-1)

    expect(last?.tag).toBe("script")
    expect(last?.attrs.type).toBe("application/ld+json")
    expect(tags.filter((tag) => tag.tag === "script")).toHaveLength(1)
  })
})

describe("the canonical address seoHeadTags publishes", () => {
  it("rejects a relative canonical before emitting anything", () => {
    expect(() => seoHeadTags({ ...PAGE, canonical: "/products/widgets" })).toThrow(
      "canonical must be an absolute URL",
    )
  })

  it("rejects a javascript: canonical before emitting anything", () => {
    expect(() => seoHeadTags({ ...PAGE, canonical: "javascript:alert(1)" })).toThrow(
      "canonical must be an http or https URL",
    )
  })

  it("rejects a scheme that is not the web, such as ftp", () => {
    expect(() => seoHeadTags({ ...PAGE, canonical: "ftp://acme.example/widgets" })).toThrow(
      "canonical must be an http or https URL",
    )
  })

  it("puts the cleaned address in rel=canonical, not the string it was handed", () => {
    const tags = tagMap({ ...PAGE, canonical: DIRTY_CANONICAL })

    expect(tags.get("canonical")).toBe(CLEAN_CANONICAL)
  })

  it("puts the cleaned address in og:url too", () => {
    const tags = tagMap({ ...PAGE, canonical: DIRTY_CANONICAL })

    expect(tags.get("og:url")).toBe(CLEAN_CANONICAL)
  })

  it("prints no credentials anywhere in the tag set", () => {
    const printed = JSON.stringify(seoHeadTags({ ...PAGE, canonical: DIRTY_CANONICAL }))

    expect(printed).not.toContain("user:pw")
    expect(printed).not.toContain("pw@")
  })

  it("accepts a plain http canonical rather than insisting on https", () => {
    const tags = tagMap({ ...PAGE, canonical: "http://acme.example/products/widgets" })

    expect(tags.get("canonical")).toBe("http://acme.example/products/widgets")
  })
})

/** The page in English (itself), German and Brazilian Portuguese, plus the language picker. */
const ALTERNATES = [
  { lang: "en", url: "https://acme.example/products/widgets" },
  { lang: "de", url: "https://acme.example/de/products/widgets" },
  { lang: "pt-BR", url: "https://acme.example/pt-br/products/widgets" },
  { lang: "x-default", url: "https://acme.example/products/widgets" },
]

describe("the hreflang alternates seoHeadTags publishes", () => {
  it("emits one hreflang link per alternate, right after the canonical link", () => {
    const tags = seoHeadTags({ ...PAGE, alternates: ALTERNATES })
    const canonical = tags.findIndex((tag) => tag.attrs.rel === "canonical")

    expect(tags.slice(canonical + 1, canonical + 5)).toEqual(
      ALTERNATES.map(({ lang, url }) => ({
        tag: "link",
        attrs: { rel: "alternate", hreflang: lang, href: url },
      })),
    )
  })

  it("puts the cleaned address in each hreflang link, not the string it was handed", () => {
    const tags = seoHeadTags({ ...PAGE, alternates: [{ lang: "de", url: DIRTY_CANONICAL }] })

    expect(tags.find((tag) => tag.attrs.hreflang === "de")?.attrs.href).toBe(CLEAN_CANONICAL)
  })

  it("rejects a javascript: alternate before emitting anything", () => {
    expect(() => seoHeadTags({ ...PAGE, alternates: [{ lang: "de", url: "javascript:alert(1)" }] }))
      .toThrow()
  })

  it("names every other language in og:locale:alternate, written with an underscore", () => {
    const locales = seoHeadTags({ ...PAGE, alternates: ALTERNATES })
      .filter((tag) => tag.attrs.property === "og:locale:alternate")
      .map((tag) => tag.attrs.content)

    // `en` points at this page and `x-default` names no language, so neither is listed.
    expect(locales).toEqual(["de", "pt_BR"])
  })

  it("uses ogLocale verbatim without changing hreflang or repeating excluded locales", () => {
    const alternates = [
      { lang: "en", url: "https://acme.example/en", ogLocale: "en_US" },
      { ...ALTERNATES[1], ogLocale: "en_US" },
      ALTERNATES[2],
      { ...ALTERNATES[0], ogLocale: "en_GB" },
      { ...ALTERNATES[1], lang: "x-default", ogLocale: "fr_CA" },
      { ...ALTERNATES[1], lang: "fr", ogLocale: "fr_FR" },
      { ...ALTERNATES[1], lang: "it", ogLocale: "" },
    ]
    const tags = seoHeadTags({ ...PAGE, locale: "fr_FR", alternates })

    expect(tags.find((tag) => tag.attrs.rel === "alternate")?.attrs.hreflang).toBe("en")
    const locales = tags.filter((tag) => tag.attrs.property === "og:locale:alternate")
    expect(locales.map((tag) => tag.attrs.content)).toEqual(["en_US", "pt_BR"])
  })

  it("writes pt-br as pt_BR only in Open Graph", () => {
    const tags = seoHeadTags({ ...PAGE, alternates: [{ ...ALTERNATES[2], lang: "pt-br" }] })

    expect(tags.find((tag) => tag.attrs.rel === "alternate")?.attrs.hreflang).toBe("pt-br")
    expect(tags.find((tag) => tag.attrs.property === "og:locale:alternate")?.attrs.content)
      .toBe("pt_BR")
  })

  for (const lang of ["bad_tag", ""]) {
    it(`keeps hreflang="${lang}" but skips its invalid Open Graph locale`, () => {
      const tags = seoHeadTags({ ...PAGE, alternates: [{ ...ALTERNATES[2], lang }, ALTERNATES[1]] })

      const links = tags.filter((tag) => tag.attrs.rel === "alternate")
      const locales = tags.filter((tag) => tag.attrs.property === "og:locale:alternate")
      expect(links.map((tag) => tag.attrs.hreflang)).toEqual([lang, "de"])
      expect(locales.map((tag) => tag.attrs.content)).toEqual(["de"])
    })
  }

  it("names equivalent language tags only once in Open Graph", () => {
    const tags = seoHeadTags({
      ...PAGE,
      alternates: [
        { lang: "iw", url: "https://acme.example/iw" },
        { lang: "he", url: "https://acme.example/he" },
      ],
    })
    const locales = tags.filter((tag) => tag.attrs.property === "og:locale:alternate")

    expect(locales.map((tag) => tag.attrs.content)).toEqual(["he"])
  })

  it("excludes an alias of the page locale without rewriting og:locale", () => {
    const tags = seoHeadTags({
      ...PAGE,
      locale: "iw_IL",
      alternates: [{ lang: "he-IL", url: "https://acme.example/he" }],
    })

    expect(tags.find((tag) => tag.attrs.property === "og:locale")?.attrs.content).toBe("iw_IL")
    expect(tags.some((tag) => tag.attrs.property === "og:locale:alternate")).toBe(false)
  })

  it("still publishes valid alternates when the page locale is invalid", () => {
    const tags = seoHeadTags({ ...PAGE, locale: "!", alternates: [ALTERNATES[1]] })

    expect(tags.find((tag) => tag.attrs.property === "og:locale")?.attrs.content).toBe("!")
    expect(tags.find((tag) => tag.attrs.property === "og:locale:alternate")?.attrs.content)
      .toBe("de")
  })

  it("never names the page's own og:locale, nor one language twice", () => {
    const locales = seoHeadTags({
      ...PAGE,
      locale: "en_US",
      alternates: [
        { lang: "en-US", url: "https://acme.example/us/products/widgets" },
        { lang: "de", url: "https://acme.example/de/products/widgets" },
        { lang: "de", url: "https://acme.example/de/products/widgets" },
      ],
    })
      .filter((tag) => tag.attrs.property === "og:locale:alternate")
      .map((tag) => tag.attrs.content)

    expect(locales).toEqual(["de"])
  })

  it("never names x-default in og:locale:alternate, even when it points at another page", () => {
    const locales = seoHeadTags({
      ...PAGE,
      alternates: [
        { lang: "de", url: "https://acme.example/de/products/widgets" },
        { lang: "X-Default", url: "https://acme.example/choose-language" },
      ],
    })
      .filter((tag) => tag.attrs.property === "og:locale:alternate")
      .map((tag) => tag.attrs.content)

    expect(locales).toEqual(["de"])
  })

  it("puts og:locale:alternate right after og:locale", () => {
    const keys = seoHeadTags({ ...PAGE, alternates: ALTERNATES }).map((tag) => tag.attrs.property)
    const locale = keys.indexOf("og:locale")

    expect(keys.slice(locale, locale + 3)).toEqual([
      "og:locale",
      "og:locale:alternate",
      "og:locale:alternate",
    ])
  })

  it("emits no og:locale:alternate for a page with no og:locale", () => {
    const alternates = [...ALTERNATES, { ...ALTERNATES[1], ogLocale: "de_AT" }]
    const tags = seoHeadTags({ ...PAGE, locale: undefined, alternates })

    expect(tags.some((tag) => tag.attrs.property === "og:locale:alternate")).toBe(false)
    expect(tags.filter((tag) => tag.attrs.rel === "alternate")).toHaveLength(alternates.length)
  })

  it("leaves the tag set of a page with no alternates as it was, with no keys", () => {
    const tags = seoHeadTags(PAGE)

    expect(seoHeadTags({ ...PAGE, alternates: [] })).toEqual(tags)
    expect(tags.some((tag) => tag.attrs.rel === "alternate" || tag.key !== undefined)).toBe(false)
    expect(tags.some((tag) => tag.attrs.property === "og:locale:alternate")).toBe(false)
  })
})

describe("seoHeadJsonLd", () => {
  it("emits the caller's crumbs as the BreadcrumbList", () => {
    const graph = graphOf(PAGE)
    const breadcrumb = graph.at(-1) as Record<string, unknown>

    expect(breadcrumb["@type"]).toBe("BreadcrumbList")
    expect(breadcrumb["@id"]).toBe("https://acme.example/products/widgets#breadcrumb")
    expect(breadcrumb.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Home", item: "https://acme.example/" },
      {
        "@type": "ListItem",
        position: 2,
        name: "Products",
        item: "https://acme.example/products",
      },
      {
        "@type": "ListItem",
        position: 3,
        name: "Widgets",
        item: "https://acme.example/products/widgets",
      },
    ])
  })

  it("invents no breadcrumb for a deep path when the caller stated none", () => {
    const graph = seoHeadJsonLd({
      title: "A Post",
      description: "A post.",
      canonical: "https://acme.example/section/24/title",
    })

    expect(graph).toEqual([])
  })

  it("names a crumb what the caller called it, not what the path segment says", () => {
    const graph = graphOf({
      ...PAGE,
      canonical: "https://acme.example/section/24/title",
      crumbs: [
        { name: "Field reports", href: "/section" },
        { name: "August 2026", href: "/section/24" },
        { name: "How I work" },
      ],
    })
    const breadcrumb = graph.at(-1) as { itemListElement: { name: string }[] }

    expect(breadcrumb.itemListElement.map((item) => item.name)).toEqual([
      "Field reports",
      "August 2026",
      "How I work",
    ])
  })

  it("puts caller entities ahead of the breadcrumb", () => {
    const entity = { "@type": "Organization", "@id": "https://acme.example/#org" }
    const graph = graphOf({ ...PAGE, jsonLd: [entity] })

    expect(graph[0]).toEqual(entity)
    expect((graph[1] as Record<string, unknown>)["@type"]).toBe("BreadcrumbList")
  })

  it("anchors the breadcrumb to the cleaned address, with one fragment marker", () => {
    const graph = graphOf({ ...PAGE, canonical: DIRTY_CANONICAL })
    const breadcrumb = graph.at(-1) as { "@id": string }

    expect(breadcrumb["@id"]).toBe(`${CLEAN_CANONICAL}#breadcrumb`)
    expect(breadcrumb["@id"].match(/#/g)).toHaveLength(1)
  })

  it("skips a one-entry trail, which is noise in a rich result", () => {
    const graph = seoHeadJsonLd({ ...PAGE, crumbs: [{ name: "Widgets" }] })

    expect(graph).toEqual([])
  })

  it("skips the breadcrumb when the caller states no crumbs", () => {
    const entity = { "@type": "WebSite" }
    const graph = seoHeadJsonLd({ ...PAGE, crumbs: undefined, jsonLd: [entity] })

    expect(graph).toEqual([entity])
  })

  it("omits the script tag entirely when the graph is empty", () => {
    const tags = seoHeadTags({
      title: "Acme",
      description: "Home.",
      canonical: "https://acme.example/",
    })

    expect(tags.some((tag) => tag.tag === "script")).toBe(false)
  })

  it("still emits the script for a page that supplies its own entities", () => {
    const tags = seoHeadTags({
      title: "Acme",
      description: "Home.",
      canonical: "https://acme.example/",
      jsonLd: [{ "@type": "WebSite" }],
    })

    expect(tags.at(-1)?.tag).toBe("script")
  })

  it("refuses a javascript: crumb href", () => {
    expect(() =>
      seoHeadJsonLd({
        ...PAGE,
        crumbs: [{ name: "Trap", href: "javascript:alert(1)" }, { name: "Widgets" }],
      })
    ).toThrow("crumb href must be an http or https URL")
  })
})

describe("SEOHead", () => {
  it("renders the whole tag set as markup", () => {
    const html = render(<SEOHead {...PAGE} />)

    expect(html).toContain("<title>Widgets — Acme</title>")
    expect(html).toContain('name="description"')
    expect(html).toContain('rel="canonical"')
    expect(html).toContain('href="https://acme.example/products/widgets"')
    expect(html).toContain('property="og:url"')
    expect(html).toContain('name="twitter:card"')
    expect(html).toContain('type="application/ld+json"')
  })

  it("renders the cleaned canonical address, not the one it was handed", () => {
    const html = render(<SEOHead {...PAGE} canonical={DIRTY_CANONICAL} />)

    expect(html).toContain(`href="${CLEAN_CANONICAL}"`)
    expect(html).not.toContain("pw@")
    expect(html).not.toContain("#reviews")
  })

  it("renders a caller entity carrying a closing tag escaped in the markup", () => {
    const html = render(
      <SEOHead {...PAGE} jsonLd={[{ "@type": "Organization", name: "a </script> trick" }]} />,
    )
    const body = html.slice(html.indexOf('type="application/ld+json"'))

    expect(body).toContain("\\u003c/script")
    // Only the element's own closing tag survives.
    expect(body.indexOf("</script>")).toBe(body.lastIndexOf("</script>"))
  })

  it("renders a crumb name carrying a closing tag escaped too", () => {
    const html = render(
      <SEOHead
        {...PAGE}
        crumbs={[{ name: "</script><script>alert(1)</script>", href: "/" }, { name: "Widgets" }]}
      />,
    )
    const body = html.slice(html.indexOf('type="application/ld+json"'))

    expect(body).toContain("\\u003c/script")
    expect(body.indexOf("</script>")).toBe(body.lastIndexOf("</script>"))
  })

  it("renders one hreflang link per alternate in the server markup", () => {
    const html = render(<SEOHead {...PAGE} alternates={ALTERNATES.slice(0, 3)} />)

    expect(html).toContain(`<link rel="alternate" hreflang="en" href="${ALTERNATES[0].url}"/>`)
    expect(html).toContain(`<link rel="alternate" hreflang="de" href="${ALTERNATES[1].url}"/>`)
    expect(html).toContain(`<link rel="alternate" hreflang="pt-BR" href="${ALTERNATES[2].url}"/>`)
  })

  it("renders nothing but markup — no wrapper element of its own", () => {
    const html = render(<SEOHead {...PAGE} />)

    expect(html.startsWith("<title>")).toBe(true)
  })
})
