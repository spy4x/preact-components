// An island that renders a library `CopyBlock` (`island-bundle.test.ts`).
import { render } from "preact"
import { CopyBlock } from "@spy4x/preact-ui/copy-block"

render(<CopyBlock text="deno add jsr:@spy4x/preact-ui" />, document.body)
