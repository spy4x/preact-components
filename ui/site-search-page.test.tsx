import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { createIndex, type SearchEntry, type SearchIndex } from "@spy4x/search"
import { defaultSiteSearchLabels, SiteSearch } from "./site-search.tsx"
import {
  defaultSearchPageLabels,
  notFoundMatches,
  searchPage,
  SITE_SEARCH_PAGE,
} from "./site-search-page.tsx"

const STRIPE = {
  label: "Make Stripe webhooks idempotent",
  detail: "Handle every event once",
  href: "/blog/stripe-webhook-idempotent",
}
const BLOCKED: SearchEntry[] = [
  { label: "Stripe webhook idempotent trick", href: "https://other.example/x" },
  { label: "Stripe webhook idempotent script", href: "javascript:alert(1)" },
  { label: "Stripe webhook idempotent data", href: "//other.example/y" },
]
const ENTRIES: SearchEntry[] = [
  ...BLOCKED,
  { label: "Stripe checkout in ten minutes", href: "/blog/stripe-checkout" },
  STRIPE,
  { label: "Idempotent database migrations", href: "/blog/idempotent-migrations" },
  {
    label: "Webhooks for beginners",
    text: "What a webhook is and why it retries.",
    href: "/learn",
  },
  { label: "Contact", href: "mailto:hello@example.com" },
]
const index = createIndex(ENTRIES)
const html = (node: ReturnType<typeof searchPage>) => node === null ? "" : render(node)
const hrefs = (entries: { href: string }[]) => entries.map((entry) => entry.href)
const noFetch = () => Promise.reject(new Error("not in a string render"))

/** `index` that counts its searches, for the cost of a huge path. */
function counted(inner: SearchIndex): SearchIndex & { calls: number } {
  const spy = {
    calls: 0,
    search: (query: string, options?: { limit?: number }) => {
      spy.calls++
      return inner.search(query, options)
    },
    toJSON: () => inner.toJSON(),
  }
  return spy
}

describe("searchPage", () => {
  it("renders nothing for an empty query", () => {
    expect(searchPage(index, "")).toBeNull()
  })

  it("renders nothing for a query of only spaces", () => {
    expect(searchPage(index, "  \t ")).toBeNull()
  })

  it("lists each matching entry as a link with its detail or snippet", () => {
    const page = html(searchPage(index, "webhook"))
    expect(page).toContain(`<a href="/blog/stripe-webhook-idempotent"`)
    expect(page).toContain(">Make Stripe webhooks idempotent</a>")
    expect(page).toContain("Handle every event once")
    expect(page).toContain(`<a href="/learn"`)
    expect(page).toContain("What a webhook is and why it retries.")
    expect(page).toContain("min-h-11 sm:min-h-9")
    expect(page).toContain("focus-visible:ring-2")
    expect(page).not.toContain(defaultSearchPageLabels.empty("webhook"))
  })

  it("says nothing matched, with no Try instead, when no suggestions are given", () => {
    const page = html(searchPage(index, "kubernetes"))
    expect(page).toContain("Nothing for “kubernetes”")
    expect(page).not.toContain("Try instead")
    expect(page).not.toContain("<ul")
  })

  it("offers the suggestions under Try instead when nothing matches", () => {
    const page = html(
      searchPage(index, "kubernetes", { suggestions: [{ label: "All posts", href: "/blog" }] }),
    )
    expect(page).toContain("Nothing for “kubernetes”")
    expect(page).toContain(">Try instead</h2>")
    expect(page).toContain(`<a href="/blog"`)
    expect(page).toContain(">All posts</a>")
  })

  it("uses the site's own words over the defaults", () => {
    const page = html(searchPage(index, "kubernetes", {
      labels: { empty: (query) => `Rien pour ${query}`, tryInstead: "Essayez" },
      suggestions: [{ label: "Blog", href: "/blog" }],
    }))
    expect(page).toContain("Rien pour kubernetes")
    expect(page).toContain(">Essayez</h2>")
  })

  it("never lists an entry that links off the site or to javascript", () => {
    const page = html(searchPage(index, "stripe webhook idempotent"))
    expect(page).toContain(`<a href="/blog/stripe-webhook-idempotent"`)
    for (const entry of BLOCKED) expect(page).not.toContain(entry.href!)
  })

  it("says nothing matched when every match is blocked", () => {
    const page = html(searchPage(createIndex(BLOCKED), "stripe"))
    expect(page).toContain("Nothing for “stripe”")
  })

  it("lets no blocked entry take a result's place", () => {
    const blocked = Array.from({ length: 30 }, (_, at) => ({
      label: `Stripe ${at}`,
      href: `https://other.example/${at}`,
    }))
    const page = html(searchPage(createIndex([...blocked, STRIPE]), "stripe"))
    expect(page).toContain(`<a href="/blog/stripe-webhook-idempotent"`)
  })

  it("shares its empty words with the palette", () => {
    expect(defaultSearchPageLabels.empty("strpe")).toBe("Nothing for “strpe”")
    expect(defaultSiteSearchLabels.empty).toBe(defaultSearchPageLabels.empty)
  })

  it("answers the page the palette's no-JavaScript trigger leads to", () => {
    const trigger = render(<SiteSearch fetch={noFetch} />)
    expect(trigger).toContain(`<a href="${SITE_SEARCH_PAGE}"`)
    const request = new URL(`${SITE_SEARCH_PAGE}idempotent`, "https://site.example/blog/")
    expect(request.pathname).toBe("/search")
    const page = html(searchPage(index, request.searchParams.get("q")!))
    expect(page).toContain(`<a href="/blog/stripe-webhook-idempotent"`)
  })
})

describe("notFoundMatches", () => {
  it("returns the right post first for a misspelled slug", () => {
    const found = notFoundMatches(index, "/blog/stripe-webhok-idempotnt")
    expect(found[0]).toBe(STRIPE)
    expect(found.length).toBeLessThanOrEqual(3)
  })

  it("reads underscores, dots and a .html ending as word breaks", () => {
    expect(notFoundMatches(index, "/blog/stripe_webhook.idempotent.html")[0]).toBe(STRIPE)
  })

  it("returns nothing for the root path", () => {
    expect(notFoundMatches(index, "/")).toEqual([])
  })

  it("returns only entries matching the one word of /blog/", () => {
    const blog = createIndex([STRIPE, { label: "Blog", href: "/blog" }])
    expect(hrefs(notFoundMatches(blog, "/blog/"))).toEqual(["/blog"])
  })

  it("skips a malformed percent escape instead of throwing", () => {
    expect(notFoundMatches(index, "/blog/%E0%A4%A")).toEqual([])
    expect(notFoundMatches(index, "/blog/idempotent-%E0%A4%A")[0].href).toBe(
      "/blog/idempotent-migrations",
    )
  })

  it("reads percent-encoded words", () => {
    expect(notFoundMatches(index, "/blog/stripe%20webhook%20idempotent")[0]).toBe(STRIPE)
  })

  it("searches at most eight words of a 10 KB path", () => {
    const spy = counted(index)
    const path = "/blog/stripe-webhook-idempotent/" +
      Array.from({ length: 2000 }, (_, i) => `w${i}`).join(`-`)
    expect(path.length).toBeGreaterThan(10_000)
    expect(notFoundMatches(spy, path)[0]).toBe(STRIPE)
    expect(spy.calls).toBeLessThanOrEqual(8)
  })

  it("reads a path that starts with two slashes as a path", () => {
    expect(notFoundMatches(index, `//[x`)).toEqual([])
    expect(notFoundMatches(index, `/` + STRIPE.href)).not.toContain(STRIPE)
  })

  it("never returns an entry that links off the site or to javascript", () => {
    const found = hrefs(notFoundMatches(index, "/stripe-webhook-idempotent", 10))
    expect(found).toContain(STRIPE.href)
    for (const entry of BLOCKED) expect(found).not.toContain(entry.href)
  })

  it("returns nothing when every match is blocked", () => {
    expect(notFoundMatches(createIndex(BLOCKED), "/stripe-webhook")).toEqual([])
  })

  it("never returns the entry at the path itself", () => {
    const found = hrefs(notFoundMatches(index, "/blog/stripe-webhook-idempotent", 10))
    expect(found).not.toContain(STRIPE.href)
    expect(found).toContain("/blog/stripe-checkout")
  })

  it("returns at most limit entries", () => {
    expect(notFoundMatches(index, "/stripe-webhook-idempotent-migrations", 1)).toHaveLength(1)
  })
})
