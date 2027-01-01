// An island that renders a library `ThemeToggle` (`island-bundle.test.ts`).
import { render } from "preact"
import { ThemeToggle, type ThemeToggleStore } from "@spy4x/preact-ui/theme-toggle"

const store: ThemeToggleStore = {
  preference: { value: "system" },
  actual: { value: "light" },
  cycle() {},
}
render(<ThemeToggle store={store} hotkey="t" hotkeyHint />, document.body)
