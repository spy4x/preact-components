// An island: a website's header search, closed, as a site renders it (`site-search-graph.test.ts`).
import { render } from "preact"
import { SiteSearch } from "@spy4x/preact-ui/site-search"

render(
  <SiteSearch
    fetch={(src) => fetch(src)}
    commands={[{ id: "theme", label: "Toggle theme", run: () => {} }]}
  />,
  document.body,
)
