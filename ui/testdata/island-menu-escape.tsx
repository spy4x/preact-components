// An island: `MenuEscape` alone, as a server-rendered page ships it (`island-bundle.test.ts`).
import { render } from "preact"
import { MenuEscape } from "@spy4x/preact-ui/menu-escape"

render(<MenuEscape />, document.body)
