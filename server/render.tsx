/**
 * Renders a page the way Fresh 2 does, so a site moved off Fresh keeps the same HTML:
 *
 * - the page renders first, inside its layouts; then the app wrapper renders around its HTML;
 * - `<Head>` children replace the wrapper's `<head>` element with the same key (`<title>`, a
 *   `<meta>` with the same name), and the rest go at the end of `<head>`, after the stylesheets;
 * - a component {@link registerIslands} registered is an island: its HTML is marked with comments,
 *   its props go to the browser as JSON, and the client script wakes it (`client.ts`);
 * - an `<img>` or `<source>` address on this site carries the build id, so it can be cached for a
 *   year (`static.ts`);
 * - a link to the current page gets `aria-current="page"`, one to an ancestor `aria-current`.
 *
 * @module
 */
import {
  type ComponentChildren,
  type ComponentType as PreactComponentType,
  createContext,
  Fragment,
  h,
  isValidElement,
  options,
  type VNode as PreactVNode,
} from "preact"
import { useContext } from "preact/hooks"
import { jsxTemplate } from "preact/jsx-runtime"
import { renderToString } from "preact-render-to-string"
import type { Context, PageComponent, PageProps } from "./app.ts"

// The renderer handles elements of every kind, whatever their props.
// deno-lint-ignore no-explicit-any
type VNode = PreactVNode<any>
// deno-lint-ignore no-explicit-any
type ComponentType = PreactComponentType<any>

/** What the build tells the renderer: the stylesheets, the client script and the build id. */
export interface Assets {
  buildId: string
  /** Stylesheets every page links. */
  css: string[]
  /** The client script, loaded on a page with an island; in development, on every page. */
  script: string | null
  /** The chunks to preload with the client script and with each island's file; none in development. */
  preload: Preload | null
  /** Scripts development needs on every page (Vite's client). */
  devScripts: string[]
}

/** The chunks a page with islands preloads, from the client build's manifest. */
export interface Preload {
  script: string[]
  islands: Record<string, string[]>
}

let ASSETS: Assets = { buildId: "dev", css: [], script: null, preload: null, devScripts: [] }

/** Sets what the build produced; the server entry calls it once. */
export function setAssets(assets: Assets): void {
  ASSETS = assets
}

/** The build id, for the static files' cache rule. */
export function buildId(): string {
  return ASSETS.buildId
}

/** An island: a component the client wakes, by its file and export. */
export interface IslandRef {
  file: string
  exportName: string
}

const ISLANDS = new Map<unknown, IslandRef>()

/** Registers the exports of `islands/` files, each a component the browser wakes. */
export function registerIslands(modules: Record<string, Record<string, unknown>>): void {
  for (const [file, module] of Object.entries(modules)) {
    for (const [exportName, value] of Object.entries(module)) {
      if (typeof value === "function" && !ISLANDS.has(value)) {
        ISLANDS.set(value, { file, exportName })
      }
    }
  }
}

interface RenderState {
  url: URL
  head: Map<string, VNode>
  islands: { file: string; exportName: string; props: Record<string, unknown> }[]
  islandDepth: number
  /** How many `<svg>` elements the vnode being rendered is inside: their `<title>` is no head tag. */
  svgDepth: number
  renderedHead: boolean
  /** Original `type` and `props` of patched vnodes, restored after each finishes rendering. */
  restores: { vnode: VNode; type: VNode["type"]; props: VNode["props"] }[]
}

let STATE: RenderState | null = null

const HeadContext = createContext(false)

/** Its children go into the page's `<head>`, as Fresh's `Head`. */
export function Head({ children }: { children?: ComponentChildren }): VNode {
  return h(HeadContext.Provider, { value: true }, children)
}

const HEAD_TAGS = new Set([
  "title",
  "meta",
  "link",
  "script",
  "style",
  "base",
  "noscript",
  "template",
])

/** Vnodes this file made, which the hook leaves alone. */
const OWN = new WeakSet<VNode>()
/** An island's own vnode: what renders inside it is not an island again. */
const ISLAND_ROOTS = new WeakSet<VNode>()

// deno-lint-ignore no-explicit-any
type Hook = ((vnode: any) => void) | undefined
// deno-lint-ignore no-explicit-any
const hooks = options as any as Record<string, Hook>
const oldDiff = hooks.__b
const oldDiffed = hooks.diffed

hooks.__b = (vnode: VNode) => {
  if (STATE !== null && !OWN.has(vnode)) patch(STATE, vnode)
  if (ISLAND_ROOTS.has(vnode) && STATE) STATE.islandDepth++
  // The renderer calls `diffed` for an element after its children, so this spans an svg's subtree.
  if (vnode.type === "svg" && STATE) STATE.svgDepth++
  oldDiff?.(vnode)
}

hooks.diffed = (vnode: VNode) => {
  if (ISLAND_ROOTS.has(vnode) && STATE) STATE.islandDepth--
  if (vnode.type === "svg" && STATE) STATE.svgDepth--
  if (STATE) restoreVNode(STATE, vnode)
  oldDiffed?.(vnode)
}

function restoreVNode(state: RenderState, vnode: VNode): void {
  const { restores } = state
  for (let i = restores.length - 1; i >= 0; i--) {
    if (restores[i].vnode !== vnode) continue
    const [entry] = restores.splice(i, 1)
    vnode.type = entry.type
    vnode.props = entry.props
    return
  }
}

function patch(state: RenderState, vnode: VNode): void {
  const type = vnode.type
  // deno-lint-ignore no-explicit-any
  const props = vnode.props as Record<string, any>
  let saved = false
  // deno-lint-ignore no-explicit-any
  let nextProps: Record<string, any> = props
  const save = () => {
    if (saved) return
    saved = true
    state.restores.push({ vnode, type, props })
  }
  const writable = () => {
    if (nextProps === props) {
      save()
      nextProps = { ...props }
      vnode.props = nextProps
    }
    return nextProps
  }
  if (typeof type === "function") {
    const island = ISLANDS.get(type)
    if (!island || state.islandDepth > 0) return
    save()
    vnode.type = (props: Record<string, unknown>) => {
      const index = state.islands.push({ ...island, props: islandProps(island, props) }) - 1
      const root = h(type as ComponentType, props)
      ISLAND_ROOTS.add(root)
      OWN.add(root)
      return [
        raw(`<!--island:${index}-->`),
        root,
        raw(`<!--/island:${index}-->`),
      ]
    }
    return
  }
  if (typeof type !== "string") return
  if (type === "a") setActiveUrl(props, state.url, writable)
  if (type === "img" || type === "source") hashAssets(props, writable)
  if (type === "link" && props.rel === "preload" && props.as === "image") {
    hashPreload(props, writable)
  }
  if (type === "head") {
    state.renderedHead = true
    writable().children = [props.children, h(HeadEnd, {})]
    return
  }
  if (type === "body") {
    writable().children = [props.children, h(BodyEnd, {})]
    return
  }
  // An icon's `<title>` names the icon; it neither takes nor gives the page's title.
  if (state.svgDepth > 0 || !HEAD_TAGS.has(type)) return
  const key = headKey(type, vnode.key, nextProps)
  save()
  vnode.type = (props: Record<string, unknown>) => {
    const inHead = useContext(HeadContext)
    const own = h(type, props)
    OWN.add(own)
    if (inHead) {
      state.head.set(key, own)
      return null
    }
    const replacement = state.head.get(key)
    if (replacement) {
      state.head.delete(key)
      return replacement
    }
    return own
  }
}

/** Fresh's key for a head element: its explicit key, else its tag and attributes. */
function headKey(type: string, key: unknown, props: Record<string, unknown>): string {
  if (key != null) return String(key)
  if (type === "title") return "title"
  let found = type
  for (const name of Object.keys(props).sort()) {
    if (name === "children" || name === "nonce" || name === "ref") continue
    if (name === "dangerouslySetInnerHTML") {
      found += String((props[name] as { __html: unknown }).__html)
    } else if (!(type === "meta" && name === "content") && !(type === "link" && name === "href")) {
      found += `::${props[name]}`
    }
  }
  return found
}

/** The stylesheets and the `<Head>` elements no wrapper element replaced. */
function HeadEnd(): VNode {
  const state = STATE!
  const items: VNode[] = ASSETS.css.map((href) =>
    h("link", { rel: "stylesheet", href: asset(href) })
  )
  items.push(...state.head.values())
  state.head.clear()
  return own(h(Fragment, {}, items))
}

/** The islands' props and the client script, when the page has an island. */
function BodyEnd(): VNode | null {
  const state = STATE!
  const scripts: VNode[] = ASSETS.devScripts.map((src) => h("script", { type: "module", src }))
  if (state.islands.length > 0) {
    scripts.push(h("script", {
      type: "application/json",
      id: "__islands",
      dangerouslySetInnerHTML: { __html: islandJson(state.islands) },
    }))
  }
  if (ASSETS.script && (state.islands.length > 0 || ASSETS.devScripts.length > 0)) {
    scripts.push(h("script", { type: "module", src: ASSETS.script }))
  }
  return scripts.length ? own(h(Fragment, {}, scripts)) : null
}

function own(vnode: VNode): VNode {
  OWN.add(vnode)
  return vnode
}

function raw(html: string): VNode {
  // deno-lint-ignore no-explicit-any
  return own(jsxTemplate([html]) as any)
}

/** JSON for a `<script>`: `<` escaped, so no text in it can close the element. */
function islandJson(islands: RenderState["islands"]): string {
  return JSON.stringify(islands).replaceAll("<", "\\u003c")
}

/** An island's props, refused when JSON cannot carry them to the browser. */
function islandProps(island: IslandRef, props: Record<string, unknown>): Record<string, unknown> {
  // `this` is the object holding `key`: only the island's own `children` is refused, and data
  // nested in a prop may use the key.
  JSON.stringify(props, function (this: unknown, key, value) {
    if (
      typeof value === "function" || isValidElement(value) || (key === "children" && this === props)
    ) {
      throw new Error(
        `Island ${island.file}#${island.exportName}: prop "${key}" cannot reach the browser; ` +
          "pass plain data",
      )
    }
    return value
  })
  return props
}

// Fresh's asset() and active-link rules, kept so the HTML stays the same.

function hashAssets(
  props: Record<string, unknown>,
  writable: () => Record<string, unknown>,
): void {
  if (props["data-fresh-disable-lock"]) return
  if (typeof props.src === "string") {
    const next = asset(props.src)
    if (next !== props.src) writable().src = next
  }
  for (const name of ["srcset", "srcSet"]) {
    const value = props[name]
    if (typeof value === "string") {
      const next = hashSrcset(value)
      if (next !== value) writable()[name] = next
    }
  }
}

/** An image preload's `href` and `imagesrcset`, rewritten like an `<img>`'s `src` and `srcset`. */
function hashPreload(
  props: Record<string, unknown>,
  writable: () => Record<string, unknown>,
): void {
  if (props["data-fresh-disable-lock"]) return
  if (typeof props.href === "string") {
    const next = asset(props.href)
    if (next !== props.href) writable().href = next
  }
  for (const name of ["imagesrcset", "imageSrcSet"]) {
    const value = props[name]
    if (typeof value === "string") {
      const next = hashSrcset(value)
      if (next !== value) writable()[name] = next
    }
  }
}

/** Every URL in a srcset with the build id; left alone when it holds a `(`. */
function hashSrcset(srcset: string): string {
  if (srcset.includes("(")) return srcset
  return srcset.split(",").map((part) => {
    const trimmed = part.trimStart()
    const end = trimmed.indexOf(" ") === -1 ? trimmed.length : trimmed.indexOf(" ")
    return part.slice(0, part.length - trimmed.length) + asset(trimmed.slice(0, end)) +
      trimmed.slice(end)
  }).join(",")
}

/** The query key that marks an address with the build id. */
export const BUILD_ID_KEY = "__v"

/** `path` with the build id, when it is a path on this site. */
export function asset(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) return path
  let url: URL
  try {
    url = new URL(path, "https://asset.local")
  } catch {
    return path
  }
  if (url.host !== "asset.local" || url.searchParams.has(BUILD_ID_KEY)) return path
  url.searchParams.set(BUILD_ID_KEY, ASSETS.buildId)
  return url.pathname + url.search + url.hash
}

function setActiveUrl(
  props: Record<string, unknown>,
  url: URL,
  writable: () => Record<string, unknown>,
): void {
  const href = props.href
  if (
    typeof href !== "string" || !href.startsWith("/") || href.startsWith("//") ||
    props["aria-current"] !== undefined
  ) {
    return
  }
  let needle: URL
  try {
    needle = new URL(href, "http://localhost")
  } catch {
    return
  }
  if (needle.host !== "localhost") return
  // A `#fragment` link points at a place on a page, not at a page: a footer's `/features#billing`
  // on `/features` must not read as a second "current page". A caller marks one itself.
  if (needle.hash) return
  const trim = (path: string) => path !== "/" && path.endsWith("/") ? path.slice(0, -1) : path
  const current = trim(url.pathname)
  const target = trim(needle.pathname)
  if (current === target) {
    const next = writable()
    if (needle.search && needle.search !== url.search) {
      next["data-ancestor"] = "true"
      next["aria-current"] = "true"
    } else {
      next["data-current"] = "true"
      next["aria-current"] = "page"
    }
  } else if (current.startsWith(`${target}/`) || target === "/") {
    const next = writable()
    next["data-ancestor"] = "true"
    next["aria-current"] = "true"
  }
}

/**
 * A page, a layout or the app wrapper as something to render. One declared `async` is called and
 * awaited, as in Fresh, and may answer with a `Response`. Any other renders as a component, so its
 * hooks work, and fails when it returns a Promise or a `Response`, which only an `async` one may.
 */
export async function resolveComponent<S>(
  component: PageComponent<S>,
  props: PageProps<S>,
): Promise<VNode | null | Response> {
  if (component.constructor.name === "AsyncFunction") return await component(props)
  const name = component.name || "A component"
  const Sync = (props: PageProps<S>) => {
    const result: unknown = component(props)
    const kind = result instanceof Response
      ? "Response"
      : result instanceof Promise
      ? "Promise"
      : null
    if (kind) {
      throw new Error(
        `${name} returned a ${kind}: a page, layout or app wrapper that does must be declared async`,
      )
    }
    return result as VNode | null
  }
  return h(Sync, props)
}

/** Renders `vnode` in `layouts` and `app` into an HTML response. */
export async function renderPage<S>(
  ctx: Context<S>,
  vnode: VNode | null,
  layouts: PageComponent<S>[],
  app: PageComponent<S> | null,
  init: ResponseInit,
): Promise<Response> {
  // Every await comes before `STATE` is set: concurrent requests share it.
  let tree: VNode | null = vnode
  for (let i = layouts.length - 1; i >= 0; i--) {
    const child = tree
    const wrapped = await resolveComponent(layouts[i], ctx.pageProps(null, () => child))
    if (wrapped instanceof Response) return wrapped
    tree = wrapped
  }
  // The app wrapper resolves before the page renders, so its `Component` reads the page's HTML
  // from a variable set once the page has rendered.
  let pageHtml = ""
  const shell = app ? await resolveComponent(app, ctx.pageProps(null, () => raw(pageHtml))) : null
  if (shell instanceof Response) return shell
  const previous = STATE
  STATE = {
    url: ctx.url,
    head: new Map(),
    islands: [],
    islandDepth: 0,
    svgDepth: 0,
    renderedHead: false,
    restores: [],
  }
  try {
    let html = renderToString(tree ?? h(Fragment, {}))
    if (app) {
      pageHtml = html
      html = renderToString(shell ?? h(Fragment, {}))
    }
    const headers = new Headers(init.headers)
    headers.set("content-type", "text/html; charset=utf-8")
    // As Fresh did: the browser fetches the client script and the islands' chunks while it parses.
    const preload = ASSETS.preload
    if (preload && STATE.islands.length > 0) {
      const urls = new Set(preload.script)
      for (const { file } of STATE.islands) {
        for (const url of preload.islands[file] ?? []) urls.add(url)
      }
      headers.append(
        "Link",
        [...urls].map((url) => `<${encodeURI(url)}>; rel="modulepreload"; as="script"`).join(", "),
      )
    }
    return new Response(`<!DOCTYPE html>${html}`, {
      status: init.status ?? 200,
      statusText: init.statusText,
      headers,
    })
  } finally {
    while (STATE.restores.length > 0) {
      const entry = STATE.restores.pop()!
      entry.vnode.type = entry.type
      entry.vnode.props = entry.props
    }
    STATE = previous
  }
}
