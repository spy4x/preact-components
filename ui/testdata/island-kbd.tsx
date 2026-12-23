// An island that renders a library `Kbd` (`island-bundle.test.ts`).
import { render } from "preact"
import { Kbd } from "@spy4x/preact-ui/kbd"

render(<Kbd keys="Mod+K" />, document.body)
