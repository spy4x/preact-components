// An island that renders a library `Modal` with its close button (`island-bundle.test.ts`).
import { render } from "preact"
import { Modal } from "@spy4x/preact-ui/modal"

render(
  <Modal open title="Rename" cancelLabel="Close" onClose={() => {}}>Body</Modal>,
  document.body,
)
