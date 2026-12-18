// An island that renders a library `TagInput` (`island-bundle.test.ts`).
import { render } from "preact"
import { TagInput } from "@spy4x/preact-ui/tag-input"

render(
  <TagInput ariaLabel="Tags" value={["work"]} suggestions={["home"]} onChange={() => {}} />,
  document.body,
)
