/**
 * The imperative half of `Map`: everything that touches Leaflet or the DOM directly.
 *
 * Kept out of `map.tsx` so the component itself only holds refs and effects — every function here
 * takes the objects it needs as arguments rather than reading `document`/`window` on its own, except
 * where building a marker's icon genuinely requires `document.createElement` (Leaflet's `DivIcon`
 * takes either an HTML string, parsed with `innerHTML`, or a real `Element` it appends as-is; this
 * file always builds the latter, so nothing here ever turns a string into markup — see
 * `map/README.md` → "Security"). Nothing in this file runs from `map.tsx` except inside an effect, so
 * none of it runs during a server render.
 *
 * **Marker keyboard access lives on the pins themselves** — see `map/README.md` → "Keyboard and
 * screen readers" for the full reasoning. Each pin gets `keyboard: true`, which is Leaflet's own
 * option: it sets `tabindex="0"` and `role="button"` on the marker's icon element
 * (`leaflet-src.js:7914-7917`), putting every pin in the page's Tab order the moment it mounts. What
 * Leaflet does **not** do is activate a bare marker on a key press — its `_onKeyPress` handler exists
 * only inside `bindPopup` (`leaflet-src.js:10489`, `:10595`) and opens a popup, not a marker with
 * none bound. So this file adds its own `keydown` listener, directly on the icon element Leaflet
 * created (`marker.getElement()`), that calls `onMarkerClick` on a real Enter or Space press. Both
 * `title` and `aria-label` carry the label and the status word (from `markerName`), so the status
 * never reaches anyone as a colour alone — whether hovering for the native tooltip or hearing the
 * pin announced. `aria-label` remains the stronger name source Chromium's accessible-name
 * computation prefers over `title`.
 *
 * **Pins survive a marker update.** `setMarkers` matches pins by `id`: a marker that stays keeps its
 * pin and DOM element, updated in place, and only the markers that came or went are added or
 * removed. A keyboard user whose focused pin stays on the map keeps focus on it.
 */

import type * as Leaflet from "leaflet"
import type { MapCenter, MapMarker, MapMarkerStatus } from "./types.ts"

/** The `leaflet` module, loaded once via the dynamic `import()` in `map.tsx`'s mount effect. */
export type LeafletModule = typeof Leaflet

/**
 * The Leaflet namespace out of whatever `import("leaflet")` resolved to.
 *
 * Leaflet ships as CommonJS. Some bundlers hand a dynamic import of it back as the namespace itself
 * (`L.map` is right there); others — esbuild with code splitting, which is what
 * `deno bundle --code-splitting` runs — wrap it as `{ default: L }`, and `L.map` is then undefined,
 * so the map never mounts. This accepts both shapes, and throws on anything else rather than hand
 * back a value that fails later with an unrelated-looking error.
 *
 * @param imported What `import("leaflet")` resolved to.
 * @returns The namespace with `map`, `tileLayer` and the rest on it.
 * @throws When the import resolved to neither shape.
 */
export function leafletFromImport(
  imported: LeafletModule | { default: LeafletModule },
): LeafletModule {
  const L = "map" in imported ? imported : imported.default
  if (typeof L?.map !== "function") {
    throw new Error(
      `@spy4x/preact-map: import("leaflet") resolved to neither the Leaflet namespace ` +
        `nor { default: Leaflet }`,
    )
  }
  return L
}

/** The wrapper class `.status-on`/`.status-off`/`.status-unknown .map-marker` in `theme/preset.css`
 * reads for a marker's colour, keyed by {@link MapMarkerStatus} so a status this union does not name
 * is a type error rather than an unstyled pin. */
export const STATUS_WRAPPER_CLASS: Record<MapMarkerStatus, string> = {
  on: "status-on",
  off: "status-off",
  unknown: "status-unknown",
}

/** The status words a pin's name and a list row say after the label, by default. */
export const DEFAULT_STATUS_LABELS: Record<MapMarkerStatus, string> = {
  on: "on",
  off: "off",
  unknown: "status unknown",
}

/** What a screen reader hears for a pin: the place, then its status, e.g. `"London depot, on"`. */
export function markerName(marker: MapMarker, statusLabels: Record<MapMarkerStatus, string>) {
  return `${marker.label}, ${statusLabels[marker.status ?? "unknown"]}`
}

/**
 * Utility classes the marker's own dot carries, alongside the theme's `map-marker` class: shape and
 * size come from here, colour from the `status-*` ancestor {@link STATUS_WRAPPER_CLASS} names.
 * `theme/preset.css` styles only `background-color` on `.map-marker` — it never sets a shape — so a
 * dot with no size/shape utilities of its own would be a zero-by-zero box.
 */
export const MARKER_DOT_CLASSES =
  "map-marker block size-4 rounded-full border-2 border-surface shadow-raised"

/** A live Leaflet map this module created, and the operations `map.tsx`'s effects need on it. */
export interface LeafletMapHandle {
  /** Move the view without recreating the map or its tile layer. */
  setView(center: MapCenter, zoom: number): void
  /** Show exactly `markers`: pins are matched by `id`, a staying one is updated in place, and only
   * the markers that came or went are added or removed — so a focused pin keeps focus. */
  setMarkers(
    markers: readonly MapMarker[],
    onMarkerClick: (id: string) => void,
    statusLabels: Record<MapMarkerStatus, string>,
  ): void
  /** Tear the map down — disconnects its resize observer and removes every DOM node and listener
   * Leaflet attached. Idempotent. */
  remove(): void
}

/**
 * Build one marker's icon: a status wrapper around the themed dot, as a real `Element` rather than an
 * HTML string. Passing an `Element` to `L.divIcon({ html })` is what lets Leaflet append it with
 * `appendChild` instead of parsing a string with `innerHTML` — see this file's own doc.
 *
 * The wrapper itself carries no `aria-hidden`: it sits inside the icon element {@link addMarker} names
 * with `aria-label`, and its own content would otherwise still reach a screen reader's fallback name
 * computation if the label were ever missing. Only the decorative dot — colour alone, nothing an
 * assistive technology should read as text — is `aria-hidden`.
 *
 * @param status The marker's status; `STATUS_WRAPPER_CLASS` colours it.
 */
export function buildMarkerIconElement(status: MapMarkerStatus): HTMLElement {
  const wrapper = document.createElement("span")
  wrapper.className = STATUS_WRAPPER_CLASS[status]

  const dot = document.createElement("span")
  dot.className = MARKER_DOT_CLASSES
  dot.setAttribute("aria-hidden", "true")
  wrapper.appendChild(dot)

  return wrapper
}

/** Square size, in pixels, of one marker's icon box — see {@link buildMarkerIconElement}. Leaflet
 * centres a `divIcon` on its coordinate by default when no `iconAnchor` is given, which is what a
 * round status dot wants. */
const ICON_SIZE: [number, number] = [20, 20]

/**
 * Add one marker to a layer group, and return its Leaflet marker so a later update can change it.
 *
 * `keyboard: true` is Leaflet's own option, and it is what puts the marker in the Tab order with
 * `role="button"` (see this file's own doc). `click` is wired through Leaflet's own event, for a
 * pointer interaction; `keydown` is wired by hand, directly on the DOM element Leaflet created,
 * because Leaflet has nothing built in that activates a bare marker from the keyboard — only Enter
 * and Space call `onMarkerClick`, and Space calls `preventDefault` first so the page does not scroll
 * under a keyboard user the way an unhandled Space on a focused element normally would.
 *
 * `marker.getElement()` only returns a node once the marker has been added to a map, which is why
 * this reads it back *after* `addTo` rather than building the listener into the icon up front.
 *
 * @param L The Leaflet module.
 * @param layer The layer group markers are added to.
 * @param marker The marker to add.
 * @param onMarkerClick Called with the marker's `id` on a pointer click, or a real Enter/Space press.
 * @param name The pin's tooltip and accessible name, from {@link markerName}.
 */
function addMarker(
  L: LeafletModule,
  layer: Leaflet.LayerGroup,
  marker: MapMarker,
  onMarkerClick: (id: string) => void,
  name: string,
): Leaflet.Marker {
  const icon = L.divIcon({
    html: buildMarkerIconElement(marker.status ?? "unknown"),
    className: "",
    iconSize: ICON_SIZE,
  })

  const leafletMarker = L.marker([marker.lat, marker.lng], {
    icon,
    keyboard: true,
    title: name,
  })
  leafletMarker.on("click", () => onMarkerClick(marker.id))
  leafletMarker.addTo(layer)

  const element = leafletMarker.getElement()
  if (element) {
    element.setAttribute("aria-label", name)
    // A stable hook for a browser check to identify which pin is which — never read by anything in
    // this package itself, and irrelevant to any accessibility API.
    element.setAttribute("data-marker-id", marker.id)
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return
      if (event.key === " ") event.preventDefault()
      onMarkerClick(marker.id)
    })
  }
  return leafletMarker
}

/**
 * Bring a pin that stays on the map up to date with its marker, without replacing its DOM element:
 * its place, its tooltip, its name and its status colour.
 */
function updateMarker(leafletMarker: Leaflet.Marker, marker: MapMarker, name: string): void {
  const position = leafletMarker.getLatLng()
  if (position.lat !== marker.lat || position.lng !== marker.lng) {
    leafletMarker.setLatLng([marker.lat, marker.lng])
  }
  leafletMarker.options.title = name
  const element = leafletMarker.getElement()
  if (!element) return
  element.title = name
  element.setAttribute("aria-label", name)
  const wrapper = element.firstElementChild
  if (wrapper) wrapper.className = STATUS_WRAPPER_CLASS[marker.status ?? "unknown"]
}

/** The two zoom-control tooltips {@link createLeafletMap} takes — see `Map`'s `zoomInLabel`/
 * `zoomOutLabel` props, which is where their English defaults live. */
export interface ZoomLabels {
  zoomInLabel: string
  zoomOutLabel: string
}

/**
 * Create the live map: the Leaflet instance, its tile layer and an empty marker layer group, mounted
 * into `container`. Leaflet's own attribution control is switched off — `map.tsx` renders the credit
 * line itself, as plain text next to (not inside) Leaflet's own DOM, so it is never subject to
 * Leaflet's attribution control being collapsed, hidden, or scrolled out of its corner.
 *
 * The default zoom control is switched off too and replaced with one built by hand, because that is
 * the only way to reach its `zoomInTitle`/`zoomOutTitle` options — `L.Map`'s own constructor options
 * have no equivalent, and the control cannot be reconfigured once built. Leaflet's defaults for those
 * two ("Zoom in", "Zoom out") are English-only and would otherwise be the one pair of controls in
 * this component's Tab order with no label prop at all. The replacement is placed at `"topright"`
 * when `getComputedStyle(container).direction === "rtl"` and `"topleft"` otherwise, so it stays
 * diagonally opposite the credit line in both reading directions.
 *
 * When `ResizeObserver` exists, the container is observed after Leaflet finishes setting up, and
 * `map.invalidateSize()` runs whenever it resizes to a non-zero width and height so maps mounted
 * while hidden or widened later fill their box. `remove()` disconnects the observer before tearing
 * down the map, and ignores callbacks queued after removal.
 *
 * @param L The Leaflet module, already loaded.
 * @param container The element Leaflet mounts into — emptied and owned by Leaflet from this call on.
 * @param tileUrl Tile URL template, handed to `L.tileLayer` unmodified.
 * @param center Initial view centre.
 * @param zoom Initial zoom.
 * @param zoomLabels The zoom control's two tooltip/accessible-name strings.
 */
export function createLeafletMap(
  L: LeafletModule,
  container: HTMLElement,
  tileUrl: string,
  center: MapCenter,
  zoom: number,
  zoomLabels: ZoomLabels,
): LeafletMapHandle {
  const map = L.map(container, {
    attributionControl: false,
    zoomControl: false,
    center: [center.lat, center.lng],
    zoom,
  })
  const isRtl = typeof getComputedStyle === "function" &&
    getComputedStyle(container).direction === "rtl"
  L.control.zoom({
    position: isRtl ? "topright" : "topleft",
    zoomInTitle: zoomLabels.zoomInLabel,
    zoomOutTitle: zoomLabels.zoomOutLabel,
  }).addTo(map)
  L.tileLayer(tileUrl, { attribution: "" }).addTo(map)
  const markerLayer = L.layerGroup().addTo(map)
  const pins = new Map<string, Leaflet.Marker>()
  // Every pin's listeners call the latest callback through this, so a pin that stays never needs
  // new listeners.
  let onClick: (id: string) => void = () => {}
  const click = (id: string) => onClick(id)
  let removed = false
  const resizeObserver = typeof ResizeObserver === "undefined"
    ? undefined
    : new ResizeObserver(() => {
      if (removed) return
      if (container.clientWidth === 0 || container.clientHeight === 0) return
      map.invalidateSize()
    })
  resizeObserver?.observe(container)

  return {
    setView(nextCenter, nextZoom) {
      map.setView([nextCenter.lat, nextCenter.lng], nextZoom)
    },
    setMarkers(markers, onMarkerClick, statusLabels) {
      onClick = onMarkerClick
      const next = new Set(markers.map((marker) => marker.id))
      for (const [id, pin] of pins) {
        if (next.has(id)) continue
        markerLayer.removeLayer(pin)
        pins.delete(id)
      }
      for (const marker of markers) {
        const name = markerName(marker, statusLabels)
        const pin = pins.get(marker.id)
        if (pin) updateMarker(pin, marker, name)
        else pins.set(marker.id, addMarker(L, markerLayer, marker, click, name))
      }
    },
    remove() {
      if (removed) return
      removed = true
      resizeObserver?.disconnect()
      map.remove()
    },
  }
}

/** What {@link mountLeafletMap} needs to load Leaflet and build one map. */
export interface MountOptions {
  /** Loads the Leaflet module — `() => import("leaflet").then(leafletFromImport)` in production. */
  load: () => Promise<LeafletModule>
  /** The element to mount into. */
  container: HTMLElement
  /** Tile URL template. */
  tileUrl: string
  /** Initial view centre. */
  center: MapCenter
  /** Initial zoom. */
  zoom: number
  /** The zoom control's two tooltip/accessible-name strings. */
  zoomLabels: ZoomLabels
  /** Called, never thrown, if `load` rejects or `createLeafletMap` throws — unless `isCancelled`
   * already reads true by then, in which case it is not called at all. */
  onLoadError: (error: unknown) => void
  /** Checked once `load()` settles (whether it resolved or rejected) and again after a successful
   * load, before `createLeafletMap` runs. `true` skips building the map (and skips `onLoadError` on
   * a rejection), and the function returns `undefined`. */
  isCancelled: () => boolean
}

/**
 * Load Leaflet and mount the map, or report the failure without throwing.
 *
 * This is `map.tsx`'s mount effect's whole body, factored out so it is testable without a browser —
 * `load` stands in for the dynamic `import("leaflet")`, the same way `SWUpdater`'s
 * `serviceWorkerContainer` takes an injectable host — and so the effect itself stays a thin caller
 * with nothing left in it worth a test of its own. A `leaflet` chunk can fail to load (a network
 * blip, an ad blocker, a CDN outage on whatever serves the app's own bundle); left as a bare
 * `import("leaflet")` with no `.catch`, that rejection reached nothing and surfaced only as an
 * unhandled promise rejection in the console, while the box stayed empty forever with no signal
 * anyone could act on.
 *
 * **`isCancelled` is checked before `createLeafletMap` is ever called, not only around the awaited
 * `load()`.** An earlier version of this function built the map first and left the "did the
 * component unmount while we were loading?" check to the caller, in the `.then()` after this
 * function returned — which meant a component that unmounted while `load()` was still in flight
 * still got a complete Leaflet map built into its now-detached container, immediately torn down
 * again. Checking here, before `createLeafletMap` runs at all, is what actually skips that work
 * rather than doing it and discarding the result.
 *
 * **A throw from `createLeafletMap` is caught too**, not only a rejection from `load`: without this,
 * "never throws" was true of the import alone, and a synchronous throw while building the map (a
 * malformed `tileUrl`, say) still left this function's returned promise rejected.
 *
 * **`onLoadError` is never called once `isCancelled` reads true** — see `map.tsx`'s own prop doc for
 * `onLoadError`: a component that has already unmounted has nowhere for that error to usefully go,
 * and calling a port after the component that owns it is gone is the kind of surprise a caller has
 * to guard against defensively if this function does not.
 *
 * @param options See {@link MountOptions}.
 * @returns The live handle, or `undefined` if `load` rejected, `createLeafletMap` threw, or
 * `isCancelled` read true before the map was built.
 */
export async function mountLeafletMap(
  { load, container, tileUrl, center, zoom, zoomLabels, onLoadError, isCancelled }: MountOptions,
): Promise<LeafletMapHandle | undefined> {
  let L: LeafletModule
  try {
    L = await load()
  } catch (error) {
    if (!isCancelled()) onLoadError(error)
    return undefined
  }

  if (isCancelled()) return undefined

  try {
    return createLeafletMap(L, container, tileUrl, center, zoom, zoomLabels)
  } catch (error) {
    if (!isCancelled()) onLoadError(error)
    return undefined
  }
}
