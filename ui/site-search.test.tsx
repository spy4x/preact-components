import { IconSpinner } from "@spy4x/preact-icons"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { createIndex } from "@spy4x/search"
import { CommandPalette } from "./command-palette.tsx"
import { PaletteTrigger } from "./palette-trigger.tsx"
import {
  defaultSiteSearchLabels,
  openSiteSearch,
  SITE_SEARCH_BUSY_EVENT,
  SITE_SEARCH_OPEN_EVENT,
  SiteSearch,
} from "./site-search.tsx"
import {
  fetchSiteIndex,
  hashTarget,
  isSiteHref,
  MAX_REPORTED_QUERY,
  orderGroups,
  reportedQuery,
  resultIds,
  searchSite,
  withFallback,
} from "./site-search-index.ts"

const BASE = "https://site.example/blog/post"
/** A fetch port the string renders never call. */
const noFetch = () => Promise.reject(new Error("not in a string render"))

describe("isSiteHref", () => {
  it("allows paths, fragments and addresses on the page's own origin, and mailto", () => {
    for (
      const href of [
        "/blog/stripe",
        "/pricing#plans",
        "#heading",
        "notes",
        "https://site.example/about",
        "mailto:hello@example.com",
        "MAILTO:hello@example.com",
      ]
    ) expect(isSiteHref(href, BASE), href).toBe(true)
  })

  it("refuses javascript, data, other sites and paths that turn into another site", () => {
    for (
      const href of [
        "javascript:alert(1)",
        "JavaScript:alert(1)",
        " javascript:alert(1)",
        "java\tscript:alert(1)",
        "data:text/html,<script>alert(1)</script>",
        "https://other.example/",
        "http://site.example/",
        "//other.example/path",
        "/\\other.example/path",
        "/\t/other.example/path",
        "ftp://site.example/file",
      ]
    ) expect(isSiteHref(href, BASE), href).toBe(false)
  })

  it("refuses an entry without an href or with a non-string href", () => {
    expect(isSiteHref(undefined, BASE)).toBe(false)
    expect(isSiteHref(1 as unknown as string, BASE)).toBe(false)
    expect(isSiteHref(null as unknown as string, BASE)).toBe(false)
  })
})

describe("fetchSiteIndex", () => {
  const responseOf = (body: unknown) => () =>
    Promise.resolve(
      new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } }),
    )

  it("loads a serialised index and counts blocked entries", async () => {
    const json = JSON.parse(
      JSON.stringify(
        createIndex([
          { label: "Pricing", href: "/pricing" },
          { label: "Bad href", href: 1 as unknown as string },
        ]),
      ),
    )
    const site = await fetchSiteIndex(responseOf(json), "/search.json", BASE)
    expect(site.blocked).toBe(1)
    expect(searchSite(site, "pric", 10, BASE).entries.map((entry) => entry.href)).toEqual([
      "/pricing",
    ])
  })

  it("rejects a payload without an index, with mismatched counts, without a label, or a wrong type", async () => {
    await expect(fetchSiteIndex(responseOf({ entries: [] }), "/search.json", BASE)).rejects
      .toThrow("Not a serialised search index")
    await expect(
      fetchSiteIndex(responseOf({ entries: [{ href: "/a" }], index: {} }), "/search.json", BASE),
    ).rejects.toThrow("Not a serialised search index")
    await expect(
      fetchSiteIndex(
        responseOf({ entries: [{ href: "/a" }], index: { documentCount: 1 } }),
        "/search.json",
        BASE,
      ),
    ).rejects.toThrow("Search entry 0 has no label")
    await expect(
      fetchSiteIndex(
        responseOf({ entries: [{ label: "A", href: "/a" }], index: { documentCount: 2 } }),
        "/search.json",
        BASE,
      ),
    ).rejects.toThrow("1 entries for 2 indexed documents")
    await expect(fetchSiteIndex(responseOf("nope"), "/search.json", BASE)).rejects.toThrow(
      "Not a serialised search index",
    )
  })
})

describe("searchSite", () => {
  const entries = [
    { label: "Pricing trap", href: "javascript:alert(1)" },
    { label: "Pricing elsewhere", href: "https://other.example/pricing" },
    { label: "Pricing", href: "/pricing" },
    { label: "Pricing plans", href: "/pricing#plans", text: "Plans for a team of any size." },
    { label: "Pricing help", href: "mailto:help@example.com" },
  ]
  const site = { index: createIndex(entries), blocked: 2 }

  it("never lists an entry whose link isSiteHref refuses, even when it ranks first", () => {
    const hits = searchSite(site, "pricing", 10, BASE)
    expect(hits.entries.map((entry) => entry.href)).toEqual([
      "/pricing",
      "/pricing#plans",
      "mailto:help@example.com",
    ])
  })

  it("still fills the rows it is asked for when refused entries rank first", () => {
    expect(searchSite(site, "pricing", 2, BASE).entries.map((entry) => entry.label)).toEqual([
      "Pricing",
      "Pricing plans",
    ])
  })

  it("returns the body snippet and the correction the index reports", () => {
    expect(searchSite(site, "team", 10, BASE).snippets[0]).toContain("team")
    expect(searchSite(site, "pricimg", 10, BASE).correction).toBe("typo")
  })
})

describe("reportedQuery", () => {
  it("trims the query and cuts it to 64 characters without splitting one", () => {
    expect(reportedQuery("  stripe webhooks  ")).toBe("stripe webhooks")
    const long = `${"a".repeat(63)}😀😀`
    expect(reportedQuery(long)).toBe(`${"a".repeat(63)}😀`)
    expect([...reportedQuery("x".repeat(100))].length).toBe(MAX_REPORTED_QUERY)
  })
})

describe("orderGroups", () => {
  it("lists unheaded rows, then the named groups in order, then the rest as they came", () => {
    const rows = [
      { id: "1", group: "Posts" },
      { id: "2", group: "Other" },
      { id: "3" },
      { id: "4", group: "Pages" },
      { id: "5", group: "Posts" },
    ]
    expect(orderGroups(rows, ["Pages", "Posts"]).map((row) => row.id)).toEqual([
      "3",
      "4",
      "1",
      "5",
      "2",
    ])
  })
})

describe("withFallback", () => {
  const fallback = [{ id: "docs" }]

  it("lists the fallback when a typed query found nothing", () => {
    expect(withFallback([], fallback, "qqxqq")).toEqual({ rows: fallback, fellBack: true })
  })

  it("keeps the rows a typed query found, and lists no fallback beside them", () => {
    const rows = [{ id: "hello" }]
    expect(withFallback(rows, fallback, "hello")).toEqual({ rows, fellBack: false })
  })

  it("lists nothing, not the fallback, on the empty query", () => {
    expect(withFallback([], fallback, "")).toEqual({ rows: [], fellBack: false })
  })

  it("says it did not fall back when there is no fallback to list", () => {
    expect(withFallback([], [], "qqxqq")).toEqual({ rows: [], fellBack: false })
  })
})

describe("resultIds", () => {
  it("gives entries that share an href and have no id distinct ids, the same on every call", () => {
    const entries = [{ href: "/a" }, { href: "/a" }, { id: "b", href: "/b" }, { href: "/a" }]
    const ids = resultIds(entries)
    expect(new Set(ids).size).toBe(entries.length)
    expect(ids).toEqual(resultIds(entries))
  })

  it("keeps an entry's own id, and its href when it has none and is the first with it", () => {
    expect(resultIds([{ id: "intro", href: "/a" }, { href: "/b" }])).toEqual(["intro", "/b"])
  })
})

describe("hashTarget", () => {
  it("decodes a percent-encoded hash into the heading id", () => {
    expect(hashTarget("#caf%C3%A9")).toBe("café")
  })

  it("falls back to the raw hash when it is not valid percent-encoding", () => {
    expect(hashTarget("#100%")).toBe("100%")
  })
})

describe("SiteSearch", () => {
  it("renders, before hydration, a field-shaped link to /search?q= with the site's words", () => {
    const html = render(
      <SiteSearch fetch={noFetch} labels={{ placeholder: "Search posts, projects…" }} />,
    )
    expect(html).toContain(`<a href="/search?q="`)
    // Named by its words, which it shows, not by an aria-label that leaves out the hotkey hint
    // beside them (#2019).
    expect(html).not.toContain("aria-label=")
    expect(html).toContain(">Search posts, projects…</span>")
    expect(html).not.toContain("aria-haspopup")
  })

  it("links, before hydration, to the search page the site passes", () => {
    const html = render(<SiteSearch fetch={noFetch} searchPage="/de/search?q=" />)
    expect(html).toContain(`<a href="/de/search?q="`)
  })

  it("renders the icon trigger as a named link with no visible words", () => {
    const html = render(<SiteSearch fetch={noFetch} trigger="icon" />)
    const link = html.match(/<a href="\/search\?q="[^>]*>.*?<\/a>/)?.[0] ?? ""
    expect(link).toContain(`aria-label="Search…"`)
    expect(link).not.toContain("Search…<")
  })

  it("gives the icon trigger a tooltip with its name and the Ctrl+K hint", () => {
    const html = render(<SiteSearch fetch={noFetch} trigger="icon" />)
    const tooltip = html.match(/<span id="[^"]*" role="tooltip".*$/)?.[0] ?? ""
    expect(tooltip).toContain("Search…<span")
    expect(tooltip).toContain(">Ctrl</kbd><span>+</span><kbd")
    expect(tooltip).toContain(">K</kbd>")
  })

  it("hints Ctrl+K, not /, on the trigger when the site keeps the default hotkeys", () => {
    const html = render(<SiteSearch fetch={noFetch} />)
    const hint = html.match(/<span aria-hidden="true" data-hotkey-hint.*?<\/kbd><\/kbd><\/span>/)
      ?.[0] ?? ""
    expect(hint).toContain(">Ctrl</kbd><span>+</span><kbd")
    expect(hint).toContain(">K</kbd>")
    expect(hint).not.toContain(">/</kbd>")
  })

  it("renders on the server the trigger CommandPalette draws, and no palette yet", () => {
    // What `SiteSearch` rendered before its palette moved behind `import()`: the same trigger,
    // drawn by `CommandPalette`, followed by its closed dialog. The trigger must stay the same
    // markup, so hydration matches and nothing moves.
    for (const trigger of ["field", "icon"] as const) {
      const labels = { placeholder: "Search posts…" }
      const html = render(<SiteSearch fetch={noFetch} trigger={trigger} labels={labels} />)
      const before = render(
        <div class="contents">
          <CommandPalette
            search={() => Promise.resolve([])}
            onSelect={() => {}}
            trigger={trigger}
            triggerHref="/search?q="
            hotkeys={["mod+k", "/"]}
            labels={labels}
          />
        </div>,
      )
      // `useId` counts differently once `CommandPalette` no longer draws the trigger: the tooltip's
      // id is the one difference, and server and client agree on it either way.
      const ids = (text: string) => text.replaceAll(/P\d+-\d+/g, "P-id")
      expect(ids(html)).toBe(ids(before).replace(/<dialog.*<\/dialog>/s, ""))
      expect(html).not.toContain("<dialog")
    }
  })

  it("says what failed and what to do in its default error", () => {
    expect(defaultSiteSearchLabels.error).toBe(
      "Search couldn't load. Check your connection and type again.",
    )
    expect(defaultSiteSearchLabels.empty("strpe")).toBe("Nothing for “strpe”")
  })
})

/**
 * Runs `body` with `document` stood in for by a bare `EventTarget`, the part `openSiteSearch`
 * uses; a string render has no `document`, and a mounted `SiteSearch` is proven in the browser.
 */
function withDocument(body: (document: EventTarget) => void) {
  const page = new EventTarget()
  Object.assign(globalThis, { document: page })
  try {
    body(page)
  } finally {
    Reflect.deleteProperty(globalThis, "document")
  }
}

describe("openSiteSearch", () => {
  it("returns false and throws nothing on the server, where there is no document", () => {
    expect("document" in globalThis).toBe(false)
    expect(openSiteSearch("pricing")).toBe(false)
  })

  it("returns false when no SiteSearch on the page takes the event", () => {
    withDocument((page) => {
      const heard: unknown[] = []
      page.addEventListener(SITE_SEARCH_OPEN_EVENT, (event) => heard.push(event))
      expect(openSiteSearch("pricing")).toBe(false)
      expect(heard.length).toBe(1)
    })
  })

  it("returns true when a SiteSearch takes the event, which carries the query", () => {
    withDocument((page) => {
      const queries: unknown[] = []
      page.addEventListener(SITE_SEARCH_OPEN_EVENT, (event) => {
        queries.push((event as CustomEvent).detail)
        event.preventDefault()
      })
      expect(openSiteSearch("pricing")).toBe(true)
      expect(queries).toEqual(["pricing"])
    })
  })

  it("asks for an empty field when the query is omitted", () => {
    withDocument((page) => {
      const queries: unknown[] = []
      page.addEventListener(SITE_SEARCH_OPEN_EVENT, (event) => {
        queries.push((event as CustomEvent).detail)
        event.preventDefault()
      })
      expect(openSiteSearch()).toBe(true)
      expect(queries).toEqual([""])
    })
  })
})

describe("CommandPalette trigger", () => {
  it("is a button when no triggerHref is given", () => {
    const html = render(<CommandPalette options={[]} onSelect={() => {}} />)
    expect(html).toContain(`<button type="button"`)
    expect(html).not.toContain("<a ")
  })
})

describe("SITE_SEARCH_BUSY_EVENT", () => {
  it("names the busy state event", () => {
    expect(SITE_SEARCH_BUSY_EVENT).toBe("site-search:busy")
  })
})

describe("PaletteTrigger busy state", () => {
  const base = {
    placeholder: "Search…",
    hotkey: "mod+k",
    shortcuts: "Control+K",
    apple: false,
    button: { current: null },
    onClick: () => {},
    onKeyDown: () => {},
  }

  for (const shape of ["field", "icon"] as const) {
    it(`marks the ${shape} button busy with a spinner and keeps it enabled`, () => {
      const html = render(
        <PaletteTrigger
          {...base}
          shape={shape}
          busyIcon={(className) => <IconSpinner class={className} />}
        />,
      )
      expect(html).toContain(`aria-busy="true"`)
      expect(html).toContain("animate-spin")
      expect(html).toContain("motion-reduce:animate-none")
      expect(html).not.toContain("disabled")
    })

    it(`leaves aria-busy and the spinner off the idle ${shape} button`, () => {
      const html = render(<PaletteTrigger {...base} shape={shape} />)
      expect(html).not.toContain("aria-busy")
      expect(html).not.toContain("animate-spin")
    })
  }
})
