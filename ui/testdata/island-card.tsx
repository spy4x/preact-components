// An island that renders a library `Card` (`island-bundle.test.ts`).
import { render } from "preact"
import { Card, CardBody, CardFooter, CardHeader } from "@spy4x/preact-ui/card"

render(
  <Card>
    <CardHeader title="A card" />
    <CardBody>Body</CardBody>
    <CardFooter>Footer</CardFooter>
  </Card>,
  document.body,
)
