// An island: library `ToggleChips` with coloured chips (`island-bundle.test.ts`).
import { render } from "preact"
import { ToggleChips } from "@spy4x/preact-ui/toggle-chips"

render(
  <ToggleChips
    label="Tags"
    value={["home"]}
    onChange={() => {}}
    options={[{ value: "home", label: "Home", color: "#1d4ed8" }, { value: "work", label: "Work" }]}
  />,
  document.body,
)
