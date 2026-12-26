/**
 * The Map section.
 *
 * One card, one component. The card reaches `LeafletMap` only through `LazyMap` (`map-leaflet.tsx`), so the
 * package, and Leaflet with it, loads only when the map page is shown; the card's
 * server-rendered form is a sized placeholder box. Confirming the map loads, the tiles draw and the markers become live pins needs a browser,
 * which `pages/checks/map.ts` and `pages/e2e/map.spec.ts` are; `map/map.test.tsx` proves the box, the list and the escaping of
 * caller data.
 *
 * The tiles come from the shell (`../map-tiles.ts`): OpenStreetMap's by default, so the published
 * guide draws a real map, or whatever provider the host passes as `mapTiles`. The demo site's
 * browser checks pass one tiny local image there, so `deno task verify`'s browser phase never
 * reaches past the preview server — see issue #143's security requirement.
 */

import type { MapMarker } from "@spy4x/preact-map"
import { useSignal } from "@preact/signals"
import { Button, Stack } from "@spy4x/preact-ui"
import { useContext } from "preact/hooks"
import { MapTilesContext } from "../map-tiles.ts"
import type { DemoFragment } from "../registry.ts"
import { LazyMap } from "./map-leaflet.tsx"

/** Three places, one of each status, so every `status-*` colour the theme defines has a marker. */
const PLACES: MapMarker[] = [
  { id: "depot", lat: 51.5074, lng: -0.1278, label: "London depot", status: "on" },
  { id: "warehouse", lat: 48.8566, lng: 2.3522, label: "Paris warehouse", status: "off" },
  { id: "outpost", lat: 52.5200, lng: 13.4050, label: "Berlin outpost" },
]

/** `PLACES` with the Paris warehouse switched on: the second state the demo's button swaps in. */
const PLACES_PARIS_ON: MapMarker[] = PLACES.map((place) =>
  place.id === "warehouse" ? { ...place, status: "on" } : place
)

/**
 * `LeafletMap` wired to signals, so `onMarkerClick` — from a pin's click, or Enter or Space while a pin
 * has focus — has something visible to echo, and a button can swap in new markers to show that a
 * pin that stays keeps its place, and its focus.
 */
function MapInteractiveDemo() {
  const lastClicked = useSignal("none yet")
  const markers = useSignal(PLACES)
  const tiles = useContext(MapTilesContext)
  const parisOn = markers.value === PLACES_PARIS_ON

  return (
    <Stack gap="sm" data-e2e="map-interactive">
      <LazyMap
        center={{ lat: 50, lng: 5 }}
        zoom={4}
        markers={markers.value}
        onMarkerClick={(id) => lastClicked.value = id}
        tileUrl={tiles.url}
        attribution={tiles.attribution}
      />
      <p class="text-xs text-muted">
        onMarkerClick: <span data-e2e="map-last-clicked">{lastClicked.value}</span>
      </p>
      <div>
        <Button
          variant="outline"
          size="sm"
          data-e2e="map-toggle-paris"
          onClick={() => markers.value = parisOn ? PLACES : PLACES_PARIS_ON}
        >
          {parisOn ? "Turn Paris warehouse off" : "Turn Paris warehouse on"}
        </Button>
      </div>
    </Stack>
  )
}

export const mapDemos = {
  LeafletMap: {
    summary:
      "Markers on a map, from plain data, with a list of the same places under it; you pick the tile provider and give its credit line.",
    wide: true,
    props: [
      { name: "center", type: "{ lat, lng }", description: "The point the map centres on." },
      { name: "zoom", type: "number", description: "The starting zoom level." },
      {
        name: "markers",
        type: "MapMarker[]",
        description:
          "The places: an `id`, `lat`, `lng`, a `label` and an optional `status`. Pins are matched by `id`, so one that stays keeps its focus.",
      },
      {
        name: "onMarkerClick",
        type: "(id: string) => void",
        description: "Called with a marker's `id` when its pin is clicked or pressed.",
      },
      {
        name: "tileUrl",
        type: "string",
        description: "The tile provider's URL template, with `{z}`, `{x}` and `{y}`.",
      },
      {
        name: "attribution",
        type: "string",
        description: "The credit line the tile provider requires.",
      },
      {
        name: "statusLabels",
        type: "{ on?, off?, unknown? }",
        description:
          "The status word each pin's tooltip and name and list row say after the label. Defaults to on, off and status unknown.",
      },
      {
        name: "listHeadingLevel",
        type: "2 | 3 | 4 | 5 | 6",
        description: "The level of the list's heading. Defaults to 3.",
      },
      {
        name: "label",
        type: "string",
        default: `"Map"`,
        description: "The accessible name of the map region.",
      },
      {
        name: "onLoadError",
        type: "(error: unknown) => void",
        description:
          "Called when Leaflet fails to load or the map fails to build; the list stays usable. Defaults to logging the error. Read once, at mount.",
      },
    ],
    snippet:
      `// A constant, or state replaced only when the places change: not a new array per render.
const PLACES = [{ id: "depot", lat: 51.5, lng: -0.13, label: "London depot", status: "on" }]

<LeafletMap
  center={{ lat: 50, lng: 5 }}
  zoom={4}
  markers={PLACES}
  onMarkerClick={(id) => select(id)}
  tileUrl="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
  attribution="© OpenStreetMap contributors"
/>`,
    render: () => <MapInteractiveDemo />,
  },
} satisfies DemoFragment
