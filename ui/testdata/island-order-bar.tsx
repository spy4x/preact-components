// An island that renders a library `OrderBar` (`island-bundle.test.ts`).
import { render } from "preact"
import { OrderBar } from "@spy4x/preact-ui/order-bar"

render(
  <OrderBar
    message="Hello"
    actions={[{ label: "Order", href: "https://example.com" }]}
    secondary={{ label: "Add", icon: <span /> }}
  />,
  document.body,
)
