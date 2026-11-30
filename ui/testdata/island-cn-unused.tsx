// An island that imports `cn`'s module but never calls `cn`, the way a component file that exports
// both a `cn`-styled component and a plain helper is imported for the helper alone
// (`island-bundle.test.ts`).
import { render } from "preact"
import { join } from "@spy4x/preact-cn"

render(<p class={join("text-sm", "text-muted")}>Saved</p>, document.body)
