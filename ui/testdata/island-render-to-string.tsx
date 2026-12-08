// The control for `island-bundle.test.ts`: an island that renders to a string, so it carries
// `preact-render-to-string`.
import { render } from "preact-render-to-string"

document.body.innerHTML = render(<p>Rendered</p>)
