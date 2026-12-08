// An island: `Prose` with copy buttons, as an SPA renders an article (`island-bundle.test.ts`).
import { render } from "preact"
import { Prose } from "@spy4x/preact-ui/prose"

render(<Prose html="<pre><code>deno task check</code></pre>" copyCode />, document.body)
