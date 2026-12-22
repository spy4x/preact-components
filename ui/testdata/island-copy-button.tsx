// An island that renders a library `CopyButton` (`island-bundle.test.ts`).
import { render } from "preact"
import { CopyButton } from "@spy4x/preact-ui/copy-button"

render(<CopyButton textToCopy="deno add jsr:@spy4x/preact-ui" hotkey="c" />, document.body)
