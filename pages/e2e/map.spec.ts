/** Playwright specs for `map/`, on the guide's map page. */
import mapDe from "@spy4x/preact-map/i18n/de"
import type { Page } from "playwright-core"
import { MAP_PAGE_MARKERS } from "../src/map-page/page.tsx"
import { axeCleanIn } from "./axe-clean.ts"
import { abortedResource, type Spec } from "./runner.ts"
import { contrast, paintedRgb } from "./ui/shared.ts"

const TILE = /map-demo\/tile\.png/
const ATTRIBUTION = `#demo-LeafletMap [data-e2e="map-attribution"]`

export const specs: readonly Spec[] = [
  ...(["light", "dark", "ink"] as const).map((palette): Spec => {
    const colorScheme = palette === "light" ? "light" : "dark"
    return {
      name:
        `LeafletMap: the attribution passes axe's colour contrast in the ${palette} palette when ` +
        "no tile has loaded",
      pageId: "map",
      colorScheme,
      expectedConsoleError: (message) => abortedResource(message, TILE),
      run: async (page) => {
        // The runner's page already drew its tiles; load it again with every tile request refused,
        // which is also what a reader sees when the tile server is down.
        await page.route(TILE, (route) => route.abort())
        await page.reload()
        await page.locator(`html[data-hydrated="true"]`).waitFor()
        const paletteState = await page.evaluate((ink) => {
          const root = document.documentElement
          const dark = root.classList.contains("dark")
          const canvasBefore = getComputedStyle(root).getPropertyValue("--color-canvas").trim()
          if (ink) root.setAttribute("data-theme", "ink")
          const canvasAfter = getComputedStyle(root).getPropertyValue("--color-canvas").trim()
          return { dark, theme: root.getAttribute("data-theme"), canvasBefore, canvasAfter }
        }, palette === "ink")
        if (paletteState.dark !== (colorScheme === "dark")) {
          throw new Error(
            `the page is drawn ${paletteState.dark ? "dark" : "light"}, not ${colorScheme}`,
          )
        }
        if (palette === "ink") {
          if (paletteState.theme !== "ink") {
            throw new Error(`expected data-theme="ink", got ${JSON.stringify(paletteState.theme)}`)
          }
          if (
            !paletteState.canvasAfter || paletteState.canvasAfter === paletteState.canvasBefore
          ) {
            throw new Error(
              `data-theme="ink" did not change --color-canvas ` +
                `(${JSON.stringify(paletteState.canvasAfter)})`,
            )
          }
        }
        await page.locator("#demo-LeafletMap .leaflet-container").waitFor()
        await page.locator(ATTRIBUTION).waitFor()
        // Several tiles share one URL. Wait for the images themselves, even if a request was missed.
        await page.waitForFunction(() => {
          const selector = "#demo-LeafletMap img.leaflet-tile"
          const tiles = [...document.querySelectorAll<HTMLImageElement>(selector)]
          if (!tiles.length || tiles.some((tile) => !tile.src || !tile.complete)) return false
          if (tiles.some((tile) => tile.naturalWidth > 0)) throw new Error("a map tile loaded")
          return true
        })

        const axe = await axeCleanIn(page, ATTRIBUTION)
        const loaded = await page.evaluate(() =>
          document.querySelectorAll("#demo-LeafletMap img.leaflet-tile-loaded").length
        )
        if (loaded > 0) throw new Error(`${loaded} tiles loaded; none should have`)
        return `${palette}; ${axe}`
      },
    }
  }),
  // #855: the status in words, and pins that survive a marker update.
  {
    name:
      "LeafletMap: a focused pin keeps focus when markers change, and takes its new status in place",
    pageId: "map",
    run: async (page) => {
      const card = page.locator("#demo-LeafletMap")
      const pin = card.locator(`[data-marker-id="warehouse"]`)
      await pin.and(page.locator(`[aria-label="Paris warehouse, off"]`)).waitFor()
      const initialTitle = await pin.getAttribute("title")
      if (initialTitle !== "Paris warehouse, off") {
        throw new Error(`expected initial pin title "Paris warehouse, off", got "${initialTitle}"`)
      }
      await pin.focus()
      const before = await pin.elementHandle()
      // A click event alone: a real click would move focus to the button.
      await card.locator(`[data-e2e="map-toggle-paris"]`).dispatchEvent("click")
      await pin.and(page.locator(`[aria-label="Paris warehouse, on"]`)).waitFor()
      const state = await pin.evaluate((element, old) => ({
        same: element === old,
        focused: element === document.activeElement,
        active: document.activeElement?.getAttribute("data-marker-id") ?? "(none)",
        status: element.firstElementChild?.className ?? "",
        title: element.getAttribute("title"),
      }), before)
      if (!state.same) throw new Error("the warehouse pin was replaced by a new element")
      if (!state.focused) throw new Error(`focus moved to ${state.active}`)
      if (state.status !== "status-on") throw new Error(`the pin is coloured "${state.status}"`)
      if (state.title !== "Paris warehouse, on") {
        throw new Error(`expected updated pin title "Paris warehouse, on", got "${state.title}"`)
      }
      return `same element, focused, ${state.status}, title "${state.title}"`
    },
  },
  {
    name: "LeafletMap: every pin's accessible name says its label and its status",
    pageId: "map",
    run: async (page) => {
      const card = page.locator("#demo-LeafletMap")
      const names = ["London depot, on", "Paris warehouse, off", "Berlin outpost, status unknown"]
      for (const name of names) {
        const pin = card.getByRole("button", { name, exact: true })
        await pin.waitFor()
        const title = await pin.getAttribute("title")
        if (title !== name) {
          throw new Error(`pin "${name}" has title "${title}"`)
        }
      }
      return names.join(" | ")
    },
  },
  {
    name:
      "LeafletMap: each MarkerList row shows its status visibly in words and passes axe (light)",
    pageId: "map",
    expectedConsoleError: (message) => abortedResource(message, TILE),
    run: async (page) => {
      // Clipped offscreen Leaflet tiles extend past map-box's bounds over the list, so abort them
      // before axe runs, matching the attribution and zoom specs in this file.
      await page.route(TILE, (route) => route.abort())
      await page.reload()
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      await page.locator("#demo-LeafletMap .leaflet-container").waitFor()
      const visible = await checkVisibleListStatuses(page, "#demo-LeafletMap", [
        ", on",
        ", off",
        ", status unknown",
      ])
      const axe = await axeCleanIn(page, `#demo-LeafletMap [data-e2e="map-marker-list"]`)
      return `${visible}; axe ${axe}`
    },
  },
  {
    name: "LeafletMap: each MarkerList row shows its status visibly in words and passes axe (dark)",
    pageId: "map",
    colorScheme: "dark",
    expectedConsoleError: (message) => abortedResource(message, TILE),
    run: async (page) => {
      await page.route(TILE, (route) => route.abort())
      await page.reload()
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      await page.locator("#demo-LeafletMap .leaflet-container").waitFor()
      const visible = await checkVisibleListStatuses(page, "#demo-LeafletMap", [
        ", on",
        ", off",
        ", status unknown",
      ])
      const axe = await axeCleanIn(page, `#demo-LeafletMap [data-e2e="map-marker-list"]`)
      return `${visible}; axe ${axe}`
    },
  },
  {
    name: "LeafletMap: the plain list says each place and its status, in order, to assistive tech",
    pageId: "map",
    run: async (page) => {
      const rows = await listRows(page, "#demo-LeafletMap")
      const expected = [
        "London depot, on",
        "Paris warehouse, off",
        "Berlin outpost, status unknown",
      ]
      if (JSON.stringify(rows) !== JSON.stringify(expected)) {
        throw new Error(`the list reads ${rows.join(" | ") || "(nothing)"}`)
      }
      return rows.join(" | ")
    },
  },
  {
    name:
      "LeafletMap: a hydrated server-rendered LeafletMap lists the same places with their status",
    pageId: "map",
    run: async (page) => {
      await page.goto(new URL("map-demo/", page.url()).href)
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      await page.locator(`[data-e2e="map-box"] .leaflet-marker-icon`)
        .nth(MAP_PAGE_MARKERS.length - 1).waitFor()
      const words = { on: "on", off: "off", unknown: "status unknown" }
      const expected = MAP_PAGE_MARKERS.map((marker) =>
        `${marker.label}, ${words[marker.status ?? "unknown"]}`
      )
      const rows = await listRows(page, "body")
      if (JSON.stringify(rows) !== JSON.stringify(expected)) {
        throw new Error(`the list reads ${rows.join(" | ") || "(nothing)"}`)
      }
      return rows.join(" | ")
    },
  },
  // #1778: Leaflet builds its zoom buttons inside the mount effect, so a string-render test cannot
  // see whether their accessible names and tooltips read from the translator.
  {
    name: "LeafletMap: the Leaflet zoom buttons take their names from the translator",
    pageId: "map",
    expectedConsoleError: (message) => abortedResource(message, TILE),
    run: async (page) => {
      // As for attribution, axe cannot blend Leaflet's plus-lighter tiles behind the opaque buttons.
      await page.route(TILE, (route) => route.abort())
      await page.goto(new URL("map-demo/?lang=de", page.url()).href)
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      const zoom = page.locator(`[data-e2e="map-box"] .leaflet-control-zoom`)
      await zoom.waitFor()
      const zoomIn = zoom.locator(".leaflet-control-zoom-in")
      const zoomOut = zoom.locator(".leaflet-control-zoom-out")
      await zoomIn.and(
        page.getByRole("button", { name: mapDe["LeafletMap.zoomInLabel"], exact: true }),
      ).waitFor()
      await zoomOut.and(
        page.getByRole("button", { name: mapDe["LeafletMap.zoomOutLabel"], exact: true }),
      ).waitFor()
      const titles = await Promise.all([
        zoomIn.getAttribute("title"),
        zoomOut.getAttribute("title"),
      ])
      if (
        titles[0] !== mapDe["LeafletMap.zoomInLabel"] ||
        titles[1] !== mapDe["LeafletMap.zoomOutLabel"]
      ) {
        throw new Error(`zoom button titles read ${JSON.stringify(titles)}`)
      }
      // Axe filters out "+" as punctuation and treats "−" as non-text. Measure both original
      // glyphs, then give axe a letter in each span so it checks both buttons' contrast too.
      const icon = ':scope > span[aria-hidden="true"]'
      const plus = zoomIn.locator(icon)
      const minus = zoomOut.locator(icon)
      for (const [glyph, expected] of [[plus, "+"], [minus, "−"]] as const) {
        await glyph.waitFor()
        const [ink, surface] = await glyph.evaluate((span, expected) => {
          const button = span.parentElement
          if (!button || span.textContent !== expected) throw new Error(`expected zoom ${expected}`)
          const style = getComputedStyle(span)
          const control = getComputedStyle(button)
          if (
            style.opacity !== "1" || control.opacity !== "1" ||
            style.backgroundColor !== "rgba(0, 0, 0, 0)" ||
            style.backgroundImage !== "none" || control.backgroundImage !== "none"
          ) throw new Error(`cannot isolate zoom ${expected} against its button`)
          return [style.color, control.backgroundColor]
        }, expected)
        const [foreground, background] = await paintedRgb(page, [[ink], [surface]])
        const ratio = contrast(foreground, background)
        if (foreground[3] !== 255 || background[3] !== 255 || !(ratio >= 3)) {
          throw new Error(
            `zoom ${expected} needs opaque colours and 3:1 contrast, got ${ink} on ${surface} (${ratio}:1)`,
          )
        }
      }
      try {
        await plus.evaluate((span) => span.textContent = "A")
        await minus.evaluate((span) => span.textContent = "A")
        const axe = await axeCleanIn(page, ".leaflet-control-zoom")
        return `${titles.join(" / ")}; axe ${axe}`
      } finally {
        await Promise.all([
          plus.evaluate((span) => span.textContent = "+"),
          minus.evaluate((span) => span.textContent = "−"),
        ])
      }
    },
  },
  {
    name: "LeafletMap: a map created in a hidden container fills its box when revealed",
    pageId: "map",
    run: async (page) => {
      const mapDemoUrl = new URL("map-demo/", page.url()).href
      await page.addInitScript(() => {
        const sheet = new CSSStyleSheet()
        sheet.replaceSync("#root { display: none !important }")
        document.adoptedStyleSheets.push(sheet)
        ;(globalThis as { __mapHideSheet?: CSSStyleSheet }).__mapHideSheet = sheet
      })
      await page.goto(mapDemoUrl)
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      const container = page.locator(`[data-e2e="map-box"] .leaflet-container`)
      await container.waitFor({ state: "attached" })
      const hiddenSize = await container.evaluate((el) => ({
        width: el.clientWidth,
        height: el.clientHeight,
      }))
      if (hiddenSize.width !== 0 || hiddenSize.height !== 0) {
        throw new Error(
          `expected hidden map container to be 0x0, got ${hiddenSize.width}x${hiddenSize.height}`,
        )
      }
      await waitFrames(page, 3)

      // Reveal the container and give ResizeObserver multiple rendering cycles to re-measure.
      await page.evaluate(() => {
        ;(globalThis as { __mapHideSheet?: CSSStyleSheet }).__mapHideSheet?.replaceSync("")
      })
      await page.waitForFunction(() => {
        const el = document.querySelector(`[data-e2e="map-box"] .leaflet-container`)
        return el !== null && el.clientWidth > 500 && el.clientHeight >= 300
      })
      await waitFrames(page, 3)
      await waitForPresentTiles(page, `[data-e2e="map-box"]`)

      const coverage = await checkTileCoverage(page, `[data-e2e="map-box"]`)
      if (coverage.missing.length > 0) {
        throw new Error(
          `revealed ${Math.round(coverage.width)}x${Math.round(coverage.height)} map has ` +
            `${coverage.loadedCount} loaded tile(s) missing points: ` +
            coverage.missing.slice(0, 6).join(", "),
        )
      }
      return `${Math.round(coverage.width)}x${Math.round(coverage.height)}, ` +
        `${coverage.loadedCount} loaded tile(s)`
    },
  },
  {
    name: "LeafletMap: widening a visible map box draws tiles across the newly exposed width",
    pageId: "map",
    run: async (page) => {
      const mapDemoUrl = new URL("map-demo/", page.url()).href
      await page.addInitScript(() => {
        const sheet = new CSSStyleSheet()
        sheet.replaceSync("main { max-width: none !important; width: 192px !important }")
        document.adoptedStyleSheets.push(sheet)
        ;(globalThis as { __mapSizeSheet?: CSSStyleSheet }).__mapSizeSheet = sheet
      })
      await page.goto(mapDemoUrl)
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      await page.locator(`[data-e2e="map-box"] .leaflet-container`).waitFor()
      await page.waitForFunction(() => {
        const el = document.querySelector(`[data-e2e="map-box"] .leaflet-container`)
        return el !== null && el.clientWidth > 100 && el.clientWidth < 250
      })
      await page.locator(`[data-e2e="map-box"] img.leaflet-tile-loaded`).first().waitFor()
      await waitForPresentTiles(page, `[data-e2e="map-box"]`)

      const narrow = await checkTileCoverage(page, `[data-e2e="map-box"]`)
      if (narrow.missing.length > 0) {
        throw new Error(
          `initial narrow ${Math.round(narrow.width)}x${Math.round(narrow.height)} map missing: ` +
            narrow.missing.slice(0, 6).join(", "),
        )
      }

      // Widen past two extra 256px tile columns so old tiles cannot cover the right edge.
      await page.evaluate(() => {
        ;(globalThis as { __mapSizeSheet?: CSSStyleSheet }).__mapSizeSheet?.replaceSync(
          "main { max-width: none !important; width: 960px !important }",
        )
      })
      await page.waitForFunction(() => {
        const el = document.querySelector(`[data-e2e="map-box"] .leaflet-container`)
        return el !== null && el.clientWidth > 850
      })
      await waitFrames(page, 3)
      await waitForPresentTiles(page, `[data-e2e="map-box"]`)

      const wide = await checkTileCoverage(page, `[data-e2e="map-box"]`)
      if (wide.missing.length > 0) {
        throw new Error(
          `widened ${Math.round(wide.width)}x${Math.round(wide.height)} map has ` +
            `${wide.loadedCount} loaded tile(s) missing points: ` +
            wide.missing.slice(0, 6).join(", "),
        )
      }
      return `${Math.round(narrow.width)}px (${narrow.loadedCount} tiles) -> ` +
        `${Math.round(wide.width)}px (${wide.loadedCount} tiles)`
    },
  },
  {
    name: "LeafletMap: unmounting the map disconnects its ResizeObserver",
    pageId: "map",
    run: async (page) => {
      await page.addInitScript(() => {
        const Native = globalThis.ResizeObserver
        const tracked: Array<{ observed: Set<Element>; disconnected: boolean }> = []
        ;(globalThis as { __trackedObservers?: typeof tracked }).__trackedObservers = tracked
        globalThis.ResizeObserver = class extends Native {
          #entry: { observed: Set<Element>; disconnected: boolean }
          constructor(callback: ResizeObserverCallback) {
            super(callback)
            this.#entry = { observed: new Set(), disconnected: false }
            tracked.push(this.#entry)
          }
          override observe(target: Element, options?: ResizeObserverOptions) {
            this.#entry.observed.add(target)
            super.observe(target, options)
          }
          override unobserve(target: Element) {
            this.#entry.observed.delete(target)
            super.unobserve(target)
          }
          override disconnect() {
            this.#entry.disconnected = true
            super.disconnect()
          }
        }
      })
      await page.reload()
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      await page.locator(`html[data-shown-page="map"]`).waitFor({ state: "attached" })
      const container = page.locator("#demo-LeafletMap .leaflet-container")
      await container.waitFor()
      await waitFrames(page, 2)

      const mountedObservers = await page.evaluate(() => {
        const el = document.querySelector("#demo-LeafletMap .leaflet-container")
        const tracked = (globalThis as {
          __trackedObservers?: Array<{ observed: Set<Element>; disconnected: boolean }>
        }).__trackedObservers ?? []
        const active = tracked.filter((entry) => el !== null && entry.observed.has(el))
        ;(globalThis as { __mapContainerObservers?: typeof active }).__mapContainerObservers =
          active
        return {
          total: active.length,
          disconnected: active.filter((entry) => entry.disconnected).length,
        }
      })
      if (mountedObservers.total === 0) {
        throw new Error("no ResizeObserver observed the map container")
      }
      if (mountedObservers.disconnected > 0) {
        throw new Error(
          `${mountedObservers.disconnected} observer(s) disconnected before unmount`,
        )
      }

      await page.evaluate(() => {
        location.hash = "#/icons"
      })
      await page.locator(`html[data-shown-page="icons"]`).waitFor({ state: "attached" })
      await container.waitFor({ state: "detached" })

      const afterUnmount = await page.evaluate(() => {
        const active = (globalThis as {
          __mapContainerObservers?: Array<{ observed: Set<Element>; disconnected: boolean }>
        }).__mapContainerObservers ?? []
        return {
          total: active.length,
          stillActive: active.filter((entry) => !entry.disconnected && entry.observed.size > 0)
            .length,
        }
      })
      if (afterUnmount.stillActive > 0) {
        throw new Error(
          `${afterUnmount.stillActive} of ${afterUnmount.total} observer(s) stayed active after unmount`,
        )
      }
      return `${afterUnmount.total} observer(s) disconnected on unmount`
    },
  },
  ...(["ltr", "rtl"] as const).map((dir): Spec => ({
    name:
      `LeafletMap: attribution and zoom control sit at opposite corners in ${dir.toUpperCase()} ` +
      "at 390px and 1440px",
    pageId: "map",
    expectedConsoleError: (message) => abortedResource(message, TILE),
    run: async (page) => {
      await page.route(TILE, (route) => route.abort())
      if (dir === "rtl") {
        await page.route(/map-demo\/$/, async (route) => {
          const response = await route.fetch()
          const html = (await response.text()).replace(
            `<html lang="en">`,
            `<html lang="en" dir="rtl">`,
          )
          if (!html.includes(`dir="rtl"`)) {
            throw new Error('failed to inject dir="rtl" into map-demo/')
          }
          await route.fulfill({ response, body: html })
        })
      }
      await page.goto(new URL("map-demo/", page.url()).href)
      await page.locator(`html[data-hydrated="true"]`).waitFor()
      const box = page.locator(`[data-e2e="map-box"]`)
      const attr = box.locator(`[data-e2e="map-attribution"]`)
      const zoom = box.locator(".leaflet-control-zoom")
      await zoom.waitFor()
      await attr.waitFor()
      await page.waitForFunction(() => {
        const tiles = [...document.querySelectorAll<HTMLImageElement>(
          `[data-e2e="map-box"] img.leaflet-tile`,
        )]
        if (!tiles.length || tiles.some((tile) => !tile.src || !tile.complete)) return false
        if (tiles.some((tile) => tile.naturalWidth > 0)) throw new Error("a map tile loaded")
        return true
      })

      const rtl = dir === "rtl"
      const summary: string[] = []
      for (
        const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }] as const
      ) {
        await page.setViewportSize(viewport)
        await waitFrames(page, 2)
        const state = await readCornerState(page)
        if (state.boxDirection !== dir) {
          throw new Error(
            `${dir} ${viewport.width}px: expected computed direction "${dir}", got "${state.boxDirection}"`,
          )
        }
        const edgeGap = rtl
          ? Math.abs(state.attr.left - state.innerBox.left)
          : Math.abs(state.attr.right - state.innerBox.right)
        const bottomGap = Math.abs(state.attr.bottom - state.innerBox.bottom)
        if (edgeGap > 1 || bottomGap > 1) {
          throw new Error(
            `${dir} ${viewport.width}px: attribution is ${edgeGap.toFixed(1)}px from end edge ` +
              `and ${bottomGap.toFixed(1)}px from bottom edge`,
          )
        }
        if (rtl) {
          if (!(state.radius.topRight > 0) || state.radius.topLeft !== 0) {
            throw new Error(
              `rtl ${viewport.width}px: expected top-right radius > 0 and top-left 0, got ` +
                JSON.stringify(state.radius),
            )
          }
          if (state.zoom.rightGap >= state.zoom.leftGap) {
            throw new Error(
              `rtl ${viewport.width}px: zoom control is not at top-right: ` +
                JSON.stringify(state.zoom),
            )
          }
        } else {
          if (!(state.radius.topLeft > 0) || state.radius.topRight !== 0) {
            throw new Error(
              `ltr ${viewport.width}px: expected top-left radius > 0 and top-right 0, got ` +
                JSON.stringify(state.radius),
            )
          }
          if (state.zoom.leftGap >= state.zoom.rightGap) {
            throw new Error(
              `ltr ${viewport.width}px: zoom control is not at top-left: ` +
                JSON.stringify(state.zoom),
            )
          }
        }
        if (state.zoom.topGap >= state.zoom.bottomGap) {
          throw new Error(
            `${dir} ${viewport.width}px: zoom control is not at the top: ` +
              JSON.stringify(state.zoom),
          )
        }
        if (!state.bdi.present || state.bdi.unicodeBidi !== "isolate") {
          throw new Error(
            `${dir} ${viewport.width}px: attribution text is not isolated in <bdi>: ` +
              JSON.stringify(state.bdi),
          )
        }
        if (state.overlapsZoom) {
          throw new Error(`${dir} ${viewport.width}px: attribution overlaps zoom control`)
        }
        if (!state.attrHit) {
          throw new Error(`${dir} ${viewport.width}px: elementFromPoint missed attribution`)
        }
        if (state.scrollWidth > state.innerWidth) {
          throw new Error(
            `${dir} ${viewport.width}px: horizontal overflow ` +
              `${state.scrollWidth}px > ${state.innerWidth}px`,
          )
        }
        if (viewport.width === 390) {
          const original = state.text
          try {
            await attr.locator("bdi").evaluate((el, longText) => {
              el.textContent = longText
            }, "© Very Long Tile Provider Attribution Name " + "LongCreditToken".repeat(8))
            await waitFrames(page, 1)
            const wrapped = await readCornerState(page)
            if (
              wrapped.attr.left < wrapped.innerBox.left - 1 ||
              wrapped.attr.right > wrapped.innerBox.right + 1 ||
              wrapped.attr.height <= state.attr.height ||
              wrapped.overlapsZoom ||
              wrapped.scrollWidth > wrapped.innerWidth
            ) {
              throw new Error(
                `${dir} 390px long attribution failed to wrap cleanly: ` +
                  JSON.stringify({ before: state.attr, after: wrapped }),
              )
            }
            if (wrapped.textAlign !== "end") {
              throw new Error(
                `${dir} 390px long attribution text-align is "${wrapped.textAlign}", expected "end"`,
              )
            }
          } finally {
            await attr.evaluate((el, text) => {
              const bdi = el.querySelector("bdi")
              if (bdi) bdi.textContent = text
            }, original)
            await waitFrames(page, 1)
          }
        }
        summary.push(
          `${viewport.width}px endGap=${edgeGap.toFixed(1)} radius=` +
            `${state.radius.topLeft}/${state.radius.topRight}`,
        )
      }
      const axe = await axeCleanIn(page, `[data-e2e="map-box"] [data-e2e="map-attribution"]`)
      return `${summary.join(", ")}; ${axe}`
    },
  })),
]

/** Measure map attribution, zoom control, corner radii, `<bdi>`, overlap and overflow. */
function readCornerState(page: Page) {
  return page.evaluate(() => {
    const box = document.querySelector(`[data-e2e="map-box"]`)
    const attr = box?.querySelector<HTMLElement>(`[data-e2e="map-attribution"]`)
    const zoom = box?.querySelector<HTMLElement>(".leaflet-control-zoom")
    if (!box || !attr || !zoom) throw new Error("missing map box, attribution, or zoom control")
    const boxRect = box.getBoundingClientRect()
    const boxStyle = getComputedStyle(box)
    const innerBox = {
      left: boxRect.left + (Number.parseFloat(boxStyle.borderLeftWidth) || 0),
      right: boxRect.right - (Number.parseFloat(boxStyle.borderRightWidth) || 0),
      top: boxRect.top + (Number.parseFloat(boxStyle.borderTopWidth) || 0),
      bottom: boxRect.bottom - (Number.parseFloat(boxStyle.borderBottomWidth) || 0),
    }
    const attrRect = attr.getBoundingClientRect()
    const attrStyle = getComputedStyle(attr)
    const zoomRect = zoom.getBoundingClientRect()
    const bdi = attr.querySelector("bdi")
    const cx = attrRect.left + attrRect.width / 2
    const cy = attrRect.top + attrRect.height / 2
    const atPoint = document.elementFromPoint(cx, cy)
    return {
      boxDirection: boxStyle.direction,
      innerBox,
      attr: {
        left: attrRect.left,
        right: attrRect.right,
        top: attrRect.top,
        bottom: attrRect.bottom,
        height: attrRect.height,
      },
      radius: {
        topLeft: Number.parseFloat(attrStyle.borderTopLeftRadius) || 0,
        topRight: Number.parseFloat(attrStyle.borderTopRightRadius) || 0,
      },
      textAlign: attrStyle.textAlign,
      text: attr.textContent ?? "",
      bdi: {
        present: Boolean(bdi),
        unicodeBidi: bdi ? getComputedStyle(bdi).unicodeBidi : "",
      },
      zoom: {
        leftGap: zoomRect.left - innerBox.left,
        rightGap: innerBox.right - zoomRect.right,
        topGap: zoomRect.top - innerBox.top,
        bottomGap: innerBox.bottom - zoomRect.bottom,
      },
      overlapsZoom: attrRect.left < zoomRect.right && attrRect.right > zoomRect.left &&
        attrRect.top < zoomRect.bottom && attrRect.bottom > zoomRect.top,
      attrHit: atPoint === attr || attr.contains(atPoint),
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: globalThis.innerWidth,
    }
  })
}

/** Wait for `count` animation frames so ResizeObserver callbacks and layout settle without sleeps. */
function waitFrames(page: Page, count: number): Promise<void> {
  return page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
    }
  }, count)
}

/** Wait until every tile image currently in `scope` has finished loading cleanly (no-op if none). */
async function waitForPresentTiles(page: Page, scope: string): Promise<void> {
  await page.waitForFunction((selector) => {
    const tiles = [...document.querySelectorAll<HTMLImageElement>(`${selector} img.leaflet-tile`)]
    return tiles.every((tile) =>
      tile.complete && tile.naturalWidth > 0 && tile.classList.contains("leaflet-tile-loaded")
    )
  }, scope)
}

/** Sample an 8×4 interior grid of `.leaflet-container` and report any point not covered by a loaded tile. */
function checkTileCoverage(
  page: Page,
  scope: string,
): Promise<{ width: number; height: number; loadedCount: number; missing: string[] }> {
  return page.evaluate((selector) => {
    const container = document.querySelector(`${selector} .leaflet-container`)
    if (!container) throw new Error("missing .leaflet-container")
    const rect = container.getBoundingClientRect()
    const tiles = [
      ...container.querySelectorAll<HTMLImageElement>("img.leaflet-tile-loaded"),
    ].filter((tile) => tile.complete && tile.naturalWidth > 0)
    const tileRects = tiles.map((tile) => tile.getBoundingClientRect())
    const missing: string[] = []
    if (rect.width <= 0 || rect.height <= 0) {
      return { width: rect.width, height: rect.height, loadedCount: tiles.length, missing: ["0x0"] }
    }
    const cols = 8
    const rows = 4
    for (let r = 0; r < rows; r++) {
      const y = rect.top + 1 + ((rect.height - 2) * r) / (rows - 1)
      for (let c = 0; c < cols; c++) {
        const x = rect.left + 1 + ((rect.width - 2) * c) / (cols - 1)
        const covered = tileRects.some((t) =>
          x >= t.left - 1 && x <= t.right + 1 && y >= t.top - 1 && y <= t.bottom + 1
        )
        if (!covered) {
          missing.push(`(${Math.round(x - rect.left)},${Math.round(y - rect.top)})`)
        }
      }
    }
    return { width: rect.width, height: rect.height, loadedCount: tiles.length, missing }
  }, scope)
}

/** Assert every marker list row renders its status word visibly (not `sr-only` or clipped). */
async function checkVisibleListStatuses(
  page: Page,
  scope: string,
  expected: readonly string[],
): Promise<string> {
  const list = page.locator(`${scope} [data-e2e="map-marker-list"] ul`)
  await list.waitFor()
  const rows = await list.locator("li").evaluateAll((items) =>
    items.map((item) => {
      const srOnly = item.querySelector(".sr-only")
      const status = item.querySelector("span.text-muted")
      if (srOnly) return { text: srOnly.textContent ?? "", srOnly: true, visible: false }
      if (!status) return { text: "", srOnly: false, visible: false }
      const rect = status.getBoundingClientRect()
      const style = getComputedStyle(status)
      const visible = rect.width > 1 && rect.height > 1 && style.clipPath === "none" &&
        style.visibility !== "hidden" && style.display !== "none" && style.opacity !== "0"
      return { text: status.textContent ?? "", srOnly: false, visible }
    })
  )
  const srOnlyRows = rows.filter((row) => row.srOnly)
  if (srOnlyRows.length > 0) {
    throw new Error(
      `status text is still sr-only: ${srOnlyRows.map((row) => row.text).join(" | ")}`,
    )
  }
  const hiddenRows = rows.filter((row) => !row.visible)
  if (hiddenRows.length > 0) {
    throw new Error(`status text is not visibly rendered: ${JSON.stringify(rows)}`)
  }
  const texts = rows.map((row) => row.text)
  if (JSON.stringify(texts) !== JSON.stringify(expected)) {
    throw new Error(`expected visible statuses ${expected.join(" | ")}, got ${texts.join(" | ")}`)
  }
  return texts.join(" | ")
}

/**
 * The rows of the marker list under `scope` as the accessibility tree reads them, so a row, or the
 * status text in it, hidden from assistive tech is missing here.
 */
async function listRows(page: Page, scope: string): Promise<string[]> {
  const list = page.locator(`${scope} [data-e2e="map-marker-list"] ul`)
  await list.waitFor()
  const snapshot = await list.ariaSnapshot()
  // The snapshot puts a space between the label's text node and the status span's: "depot , on".
  return [...snapshot.matchAll(/^\s*- listitem: (.+)$/gm)].map(([, text]) =>
    text.trim().replace(/\s+,/g, ",")
  )
}
