// An island: a website's header search, closed, as a site renders it (`site-search-graph.test.ts`).
import { render } from "preact"
import { SiteSearch } from "@spy4x/preact-ui/site-search"

render(
  <SiteSearch
    // The bundle is measured, never run, and the library's modules never name the global `fetch`.
    fetch={() => Promise.reject(new Error("not fetched"))}
    commands={[{ id: "theme", label: "Toggle theme", run: () => {} }]}
  />,
  document.body,
)
