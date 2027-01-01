// An island that renders a library `ConfirmDialog` (`island-bundle.test.ts`).
import { render } from "preact"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"

render(
  <ConfirmDialog
    title="Delete item?"
    message="This cannot be undone."
    onConfirm={() => {}}
    onCancel={() => {}}
  />,
  document.body,
)
