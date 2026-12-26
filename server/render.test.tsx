import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import type { VNode } from "preact"
import { App, type PageComponent } from "./app.ts"
import { asset, type Assets, Head, registerIslands, setAssets } from "./render.tsx"

const DEV: Assets = { buildId: "dev", css: [], script: null, preload: null, devScripts: [] }

/** A document with a head the page's `<Head>` fills. */
const Document: PageComponent<unknown> = ({ Component }) => (
  <html>
    <head>
      <title>Site</title>
      <meta name="description" content="Default" />
    </head>
    <body>
      <Component />
    </body>
  </html>
)

/** Renders `vnode` as the page at `path`, inside {@link Document}. */
async function render(vnode: VNode, path = "/"): Promise<Response> {
  const app = new App().appWrapper(Document).route("*", { default: () => vnode })
  return await app.handler()(new Request(`https://example.test${path}`))
}

// Islands, registered once for the whole file, as a server entry does.
function Counter({ start }: { start: number }) {
  return <button type="button">{start}</button>
}
function Takes({ onPick }: { onPick: () => void }) {
  return <button type="button" onClick={onPick}>pick</button>
}
function Outer({ label }: { label: string }) {
  return (
    <div>
      {label}
      <Counter start={1} />
    </div>
  )
}
function Tree({ tree }: { tree: Record<string, unknown>; children?: string }) {
  return <ul>{Object.keys(tree).length}</ul>
}
registerIslands({
  "./islands/counter.tsx": { Counter, NOT_A_COMPONENT: 1 },
  "./islands/takes.tsx": { Takes },
  "./islands/outer.tsx": { Outer },
  "./islands/tree.tsx": { Tree },
})

/** Renders `vnode`, expects a 500, and returns the message of the error the server logged. */
async function failure(vnode: VNode): Promise<string> {
  const original = console.error
  const logged: unknown[] = []
  console.error = (error: unknown) => logged.push(error)
  try {
    expect((await render(vnode)).status).toBe(500)
  } finally {
    console.error = original
  }
  if (!(logged[0] instanceof Error)) throw new Error("the server logged no error")
  return logged[0].message
}

afterEach(() => setAssets(DEV))

describe("Head", () => {
  it("replaces the wrapper's title and same-named meta, in place", async () => {
    const html = await (await render(
      <>
        <Head>
          <title>Pricing</title>
          <meta name="description" content="Plans" />
        </Head>
        <p>body</p>
      </>,
    )).text()
    expect(html).toContain(
      `<head><title>Pricing</title><meta name="description" content="Plans"/></head>`,
    )
    expect(html).not.toContain("Default")
  })

  it("leaves an svg's title in the body and keeps the page's title in the head", async () => {
    const IconTitle = () => <title>Icon</title>
    const html = await (await render(
      <>
        <Head>
          <title>Mine</title>
        </Head>
        <svg>
          <IconTitle />
          <path d="M0 0" />
        </svg>
      </>,
    )).text()
    expect(html).toContain(`<head><title>Mine</title>`)
    expect(html).toContain(`<svg><title>Icon</title><path d="M0 0"></path></svg>`)
    expect(html).not.toContain("Site")
  })

  it("adds the other head elements at the end of the head, after the stylesheets", async () => {
    setAssets({ ...DEV, css: ["/assets/site.css"] })
    const html = await (await render(
      <Head>
        <link rel="canonical" href="https://example.test/" />
      </Head>,
    )).text()
    expect(html).toContain(
      `<link rel="stylesheet" href="/assets/site.css?__v=dev"/>` +
        `<link rel="canonical" href="https://example.test/"/></head>`,
    )
  })
})

describe("asset", () => {
  it("adds the build id to a path on this site, and leaves other addresses alone", () => {
    setAssets({ ...DEV, buildId: "b1" })
    expect(asset("/logo.svg#a")).toBe("/logo.svg?__v=b1#a")
    expect(asset("/logo.svg?__v=old")).toBe("/logo.svg?__v=old")
    expect(asset("//cdn.example/logo.svg")).toBe("//cdn.example/logo.svg")
    expect(asset("https://example.test/logo.svg")).toBe("https://example.test/logo.svg")
  })

  it("adds the build id to an image's src and every srcset entry", async () => {
    setAssets({ ...DEV, buildId: "b1" })
    const html = await (await render(
      <picture>
        <source srcset="/a.webp 1x, /b.webp 2x" />
        <img src="/a.png" alt="" />
      </picture>,
    )).text()
    expect(html).toContain(`srcset="/a.webp?__v=b1 1x, /b.webp?__v=b1 2x"`)
    expect(html).toContain(`src="/a.png?__v=b1"`)
  })

  it("adds the build id to a srcSet written in camelCase", async () => {
    setAssets({ ...DEV, buildId: "b1" })
    const html = await (await render(
      <picture>
        <source srcSet="/a.webp 1x, /b.webp 2x" />
        <img src="/a.png" srcSet="/a.png 1x" alt="" />
      </picture>,
    )).text()
    expect(html).toMatch(/srcset="\/a\.webp\?__v=b1 1x, \/b\.webp\?__v=b1 2x"/i)
    expect(html).toMatch(/srcset="\/a\.png\?__v=b1 1x"/i)
  })

  it("leaves an image alone when it opts out with data-fresh-disable-lock", async () => {
    setAssets({ ...DEV, buildId: "b1" })
    const html = await (await render(
      <img src="/a.png" srcSet="/a.png 1x" data-fresh-disable-lock alt="" />,
    )).text()
    expect(html).toContain(`src="/a.png"`)
    expect(html).toMatch(/srcset="\/a\.png 1x"/i)
    expect(html).not.toContain("__v")
  })

  it("leaves a srcset that holds a ( unchanged", async () => {
    setAssets({ ...DEV, buildId: "b1" })
    const srcset = "/a.webp 1x, url(/b.webp) 2x"
    const html = await (await render(<img srcset={srcset} alt="" />)).text()
    expect(html).toContain(`srcset="${srcset}"`)
  })

  it("gives an image preload the same URLs as the image it preloads", async () => {
    setAssets({ ...DEV, buildId: "b1" })
    const srcset = "/hero-1x.webp 1x, /hero-2x.webp 2x"
    const html = await (await render(
      <>
        <Head>
          <link rel="preload" as="image" href="/hero.webp" imageSrcSet={srcset} />
          <link rel="preload" as="image" href="/alt.webp" {...{ imagesrcset: "/alt.webp 1x" }} />
        </Head>
        <img src="/hero.webp" srcset={srcset} alt="" />
      </>,
    )).text()
    const hashed = "/hero-1x.webp?__v=b1 1x, /hero-2x.webp?__v=b1 2x"
    expect(html).toContain(`href="/hero.webp?__v=b1" imageSrcSet="${hashed}"`)
    expect(html).toContain(`src="/hero.webp?__v=b1" srcset="${hashed}"`)
    expect(html).toContain(`imagesrcset="/alt.webp?__v=b1 1x"`)
  })

  it("leaves other links and external preload URLs alone", async () => {
    setAssets({ ...DEV, buildId: "b1" })
    const html = await (await render(
      <Head>
        <link rel="preload" as="font" href="/font.woff2" />
        <link rel="stylesheet" href="/extra.css" />
        <link
          rel="preload"
          as="image"
          href="https://cdn.example/hero.webp"
          imageSrcSet="https://cdn.example/hero.webp 1x"
        />
      </Head>,
    )).text()
    expect(html).toContain(`href="/font.woff2"`)
    expect(html).toContain(`href="/extra.css"`)
    expect(html).toContain(`href="https://cdn.example/hero.webp"`)
    expect(html).toContain(`imageSrcSet="https://cdn.example/hero.webp 1x"`)
    expect(html).not.toContain("cdn.example/hero.webp?__v")
  })
})

describe("active links", () => {
  it("marks a link to the current page with aria-current=page", async () => {
    const html = await (await render(<a href="/pricing/">Pricing</a>, "/pricing")).text()
    expect(html).toContain(`aria-current="page"`)
  })

  it("marks a link to an ancestor of the current page with aria-current=true", async () => {
    const html = await (await render(<a href="/blog">Blog</a>, "/blog/hello")).text()
    expect(html).toContain(`aria-current="true"`)
    expect(html).toContain(`data-ancestor="true"`)
  })

  it("leaves a link to a section of the current page unmarked", async () => {
    const html = await (await render(<a href="/features#billing">Billing</a>, "/features")).text()
    expect(html).not.toContain("aria-current")
    expect(html).not.toContain("data-current")
  })

  it("leaves a section link on a parent page unmarked", async () => {
    const html = await (await render(<a href="/#hero">Hero</a>, "/pricing")).text()
    expect(html).not.toContain("aria-current")
    expect(html).not.toContain("data-ancestor")
  })

  it("leaves a link to another page unmarked", async () => {
    const html = await (await render(<a href="/about">About</a>, "/pricing")).text()
    expect(html).not.toContain("aria-current")
  })

  it("keeps a caller's own aria-current on a link to the current page", async () => {
    const html = await (await render(
      <a href="/pricing" aria-current="step">Pricing</a>,
      "/pricing",
    )).text()
    expect(html).toContain(`aria-current="step"`)
    expect(html).not.toContain(`aria-current="page"`)
    expect(html).not.toContain("data-current")
  })
})

describe("islands", () => {
  it("marks an island's HTML and lists its file, export and props for the browser", async () => {
    setAssets({ ...DEV, script: "/assets/client.js" })
    const html = await (await render(<Counter start={3} />)).text()
    expect(html).toContain(`<!--island:0--><button type="button">3</button><!--/island:0-->`)
    expect(html).toContain(
      `<script type="application/json" id="__islands">` +
        `[{"file":"./islands/counter.tsx","exportName":"Counter","props":{"start":3}}]</script>`,
    )
    expect(html).toContain(`<script type="module" src="/assets/client.js"></script></body>`)
  })

  it("loads no client script on a page without an island", async () => {
    setAssets({ ...DEV, script: "/assets/client.js" })
    const html = await (await render(<p>static</p>)).text()
    expect(html).not.toContain("<script")
  })

  it("marks only the outer island when one island renders another", async () => {
    const html = await (await render(<Outer label="x" />)).text()
    expect(html).toContain(`<!--island:0-->`)
    expect(html).not.toContain(`<!--island:1-->`)
  })

  it("escapes < in the props JSON, so no prop can close the script element", async () => {
    const html = await (await render(<Outer label="</script><b>" />)).text()
    expect(html).toContain(`"label":"\\u003c/script>\\u003cb>"`)
  })

  it("refuses an island prop that JSON cannot carry to the browser", async () => {
    expect(await failure(<Takes onPick={() => {}} />)).toBe(
      `Island ./islands/takes.tsx#Takes: prop "onPick" cannot reach the browser; pass plain data`,
    )
  })

  it("refuses children passed to an island", async () => {
    expect(await failure(<Tree tree={{}}>text</Tree>)).toBe(
      `Island ./islands/tree.tsx#Tree: prop "children" cannot reach the browser; pass plain data`,
    )
  })

  it("sends island data with a children key nested inside a prop", async () => {
    const response = await render(<Tree tree={{ children: [{ name: "a" }] }} />)
    expect(response.status).toBe(200)
    expect(await response.text()).toContain(
      `"exportName":"Tree","props":{"tree":{"children":[{"name":"a"}]}}`,
    )
  })

  it("preloads the client script and the islands' chunks in a Link header", async () => {
    setAssets({
      ...DEV,
      script: "/assets/client.js",
      preload: {
        script: ["/assets/client.js", "/assets/preact.js"],
        islands: { "./islands/counter.tsx": ["/assets/counter.js", "/assets/preact.js"] },
      },
    })
    const response = await render(<Counter start={1} />)
    expect(response.headers.get("Link")).toBe(
      `</assets/client.js>; rel="modulepreload"; as="script", ` +
        `</assets/preact.js>; rel="modulepreload"; as="script", ` +
        `</assets/counter.js>; rel="modulepreload"; as="script"`,
    )
    expect((await render(<p>static</p>)).headers.get("Link")).toBeNull()
  })

  it("loads the dev scripts and the client script on every page in development", async () => {
    setAssets({ ...DEV, script: "/client.ts", devScripts: ["/@vite/client"] })
    const html = await (await render(<p>static</p>)).text()
    expect(html).toContain(
      `<script type="module" src="/@vite/client"></script>` +
        `<script type="module" src="/client.ts"></script></body>`,
    )
  })
})

describe("shared JSX", () => {
  it("renders the same constant identically across requests and clears active state for other URLs", async () => {
    setAssets({ ...DEV, script: "/assets/client.js" })
    const shared = (
      <>
        <Head>
          <title>Pricing</title>
        </Head>
        <a href="/pricing">Pricing</a>
        <Counter start={2} />
      </>
    )
    const first = await (await render(shared, "/pricing")).text()
    const second = await (await render(shared, "/pricing")).text()
    const other = await (await render(shared, "/about")).text()
    for (const html of [first, second]) {
      expect(html).toContain(`<head><title>Pricing</title>`)
      expect(html).toContain(`aria-current="page"`)
      expect(html).toContain(`<!--island:0--><button type="button">2</button><!--/island:0-->`)
      expect(html).toContain(`id="__islands"`)
      expect(html).toContain(`<script type="module" src="/assets/client.js"></script>`)
    }
    expect(second).toBe(first)
    expect(other).not.toContain("aria-current")
    expect(other).not.toContain("data-current")
    expect(other).toContain(`<head><title>Pricing</title>`)
    expect(other).toContain(`<!--island:0-->`)
  })

  it("re-hashes shared image and preload elements for each build id", async () => {
    const media = (
      <>
        <Head>
          <link rel="preload" as="image" href="/hero.webp" imageSrcSet="/hero-1x.webp 1x" />
        </Head>
        <img src="/hero.webp" alt="" />
      </>
    )
    setAssets({ ...DEV, buildId: "b1" })
    const first = await (await render(media)).text()
    setAssets({ ...DEV, buildId: "b2" })
    const second = await (await render(media)).text()
    expect(first).toContain(`href="/hero.webp?__v=b1"`)
    expect(first).toContain(`src="/hero.webp?__v=b1"`)
    expect(second).toContain(`href="/hero.webp?__v=b2"`)
    expect(second).toContain(`imageSrcSet="/hero-1x.webp?__v=b2 1x"`)
    expect(second).toContain(`src="/hero.webp?__v=b2"`)
    expect(second).not.toContain("__v=b1")
  })

  it("renders a shared document shell twice without duplicating stylesheets or scripts", async () => {
    setAssets({ ...DEV, css: ["/assets/site.css"], script: "/assets/client.js" })
    const sharedHead = (
      <head>
        <title>Site</title>
      </head>
    )
    const sharedBody = (
      <body>
        <Counter start={1} />
      </body>
    )
    const SharedShell: PageComponent<unknown> = () => (
      <html>
        {sharedHead}
        {sharedBody}
      </html>
    )
    const app = new App().appWrapper(SharedShell).route("*", { default: () => <p>ok</p> })
    const handler = app.handler()
    const first = await (await handler(new Request("https://example.test/"))).text()
    const second = await (await handler(new Request("https://example.test/"))).text()
    for (const html of [first, second]) {
      expect(html.match(/rel="stylesheet"/g)?.length).toBe(1)
      expect(html.match(/id="__islands"/g)?.length).toBe(1)
      expect(html.match(/src="\/assets\/client\.js"/g)?.length).toBe(1)
    }
  })

  it("renders the same vnode constant twice inside one page", async () => {
    const island = <Counter start={7} />
    const title = (
      <Head>
        <title>Twice</title>
      </Head>
    )
    const link = <a href="/pricing">Pricing</a>
    const html = await (await render(
      <>
        {title}
        {title}
        {link}
        {link}
        {island}
        {island}
      </>,
      "/pricing",
    )).text()
    expect(html).toContain(`<head><title>Twice</title>`)
    expect(html).toContain(`<!--island:0--><button type="button">7</button><!--/island:0-->`)
    expect(html).toContain(`<!--island:1--><button type="button">7</button><!--/island:1-->`)
    expect(html).not.toContain(`<!--island:2-->`)
    const manifest = html.match(/id="__islands">([^<]+)<\/script>/)?.[1]
    expect(JSON.parse(manifest ?? "[]")).toHaveLength(2)
    expect(html.match(/aria-current="page"/g)?.length).toBe(2)
  })

  it("leaves shared JSX intact after a render throws", async () => {
    const sharedLink = <a href="/pricing">Pricing</a>
    const sharedIsland = <Counter start={4} />
    const sharedHead = (
      <Head>
        <title>Recovered</title>
      </Head>
    )
    await failure(
      <>
        {sharedHead}
        {sharedLink}
        {sharedIsland}
        <Takes onPick={() => {}} />
      </>,
    )
    const html = await (await render(
      <>
        {sharedHead}
        {sharedLink}
        {sharedIsland}
      </>,
      "/about",
    )).text()
    expect(html).toContain(`<head><title>Recovered</title>`)
    expect(html).toContain(`<!--island:0--><button type="button">4</button><!--/island:0-->`)
    expect(html).not.toContain("aria-current")
  })

  it("renders elements whose props objects are frozen", async () => {
    setAssets({ ...DEV, buildId: "b1", css: ["/assets/site.css"] })
    const link = <a href="/pricing">Pricing</a>
    const img = <img src="/hero.webp" alt="" />
    const preload = <link rel="preload" as="image" href="/hero.webp" />
    const head = <head>{preload}</head>
    const body = (
      <body>
        {link}
        {img}
      </body>
    )
    Object.freeze(link.props)
    Object.freeze(img.props)
    Object.freeze(preload.props)
    Object.freeze(head.props)
    Object.freeze(body.props)
    const FrozenDoc: PageComponent<unknown> = () => (
      <html>
        {head}
        {body}
      </html>
    )
    const app = new App().appWrapper(FrozenDoc).route("*", { default: () => null })
    const response = await app.handler()(new Request("https://example.test/pricing"))
    expect(response.status).toBe(200)
    const html = await response.text()
    expect(html).toContain(`aria-current="page"`)
    expect(html).toContain(`src="/hero.webp?__v=b1"`)
    expect(html).toContain(`href="/hero.webp?__v=b1"`)
    expect(html).toContain(`rel="stylesheet"`)
  })
})

describe("malformed links", () => {
  it("answers 200 and leaves malformed or protocol-relative links unmarked", async () => {
    for (
      const href of [
        "//[",
        "//",
        "/\\[bad",
        "//other.example/pricing",
        "/\\other.example/pricing",
      ]
    ) {
      const response = await render(<a href={href}>bad</a>, "/pricing")
      expect(response.status, href).toBe(200)
      const html = await response.text()
      expect(html, href).not.toContain("aria-current")
      expect(html, href).not.toContain("data-current")
      expect(html, href).not.toContain("data-ancestor")
    }
  })

  it("leaves a malformed asset path unchanged instead of throwing", () => {
    setAssets({ ...DEV, buildId: "b1" })
    expect(asset("/\\[bad")).toBe("/\\[bad")
  })
})
