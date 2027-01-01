// An island that renders a library `ThemeToggle` (`island-bundle.test.ts`).
import { render } from "preact"
import { createThemeStore } from "@spy4x/preact-signals/theme"
import { ThemeToggle } from "@spy4x/preact-ui/theme-toggle"

const store = createThemeStore({ storage: null, media: null })
render(<ThemeToggle store={store} hotkey="t" hotkeyHint />, document.body)
