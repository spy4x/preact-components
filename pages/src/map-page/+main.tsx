/**
 * The island of `map-demo/index.html`: hydrates the server-rendered {@link MapPage}.
 *
 * `hydrate`, not `render`: the page already carries `LeafletMap`'s markup, and the point of the page is to
 * prove `LeafletMap` takes that markup over rather than building its own.
 *
 * `?lang=de` wraps the hydrated page in a German translator for `@spy4x/preact-map`, so browser
 * checks can verify strings Leaflet builds in the browser (such as the zoom control's button names)
 * read from `I18nContext`.
 */

import { createTranslator } from "@spy4x/platform/universal/i18n"
import mapDe from "@spy4x/preact-map/i18n/de"
import mapEn from "@spy4x/preact-map/i18n/en"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { hydrate } from "preact"
import { MapPage } from "./page.tsx"

const root = document.getElementById("root")
if (!root) {
  throw new Error("#root is missing — this bundle is meant to load the built map-demo/index.html")
}

if (new URLSearchParams(location.search).get("lang") === "de") {
  document.documentElement.lang = "de"
  const german = createTranslator({
    language: "de",
    catalogs: [{ source: mapEn, translation: mapDe }],
  })
  hydrate(
    <I18nContext.Provider value={german}>
      <MapPage />
    </I18nContext.Provider>,
    root,
  )
} else {
  hydrate(<MapPage />, root)
}
