/**
 * The `ui/` layout components: how a page puts space between its parts.
 *
 * No component in the library carries an outer margin, so every gap on a page comes from one of
 * these five and its named `gap`. The tiles inside each card are plain placeholders, tinted and
 * unbordered, so the space between them is what the eye reads and no card shows a box in a box.
 */

import { Badge, Button, Cluster, Grid, Page, Section, Stack } from "@spy4x/preact-ui"
import type { SpacingGap } from "@spy4x/preact-theme/spacing"
import type { DemoFragment } from "../registry.ts"

/** A tinted placeholder, so the space around it is what the demo shows. */
function Tile({ children }: { children: string }) {
  return (
    <div class="rounded-md bg-accent-100 px-3 py-2 text-sm text-accent-900 dark:bg-accent-900/40 dark:text-accent-100">
      {children}
    </div>
  )
}

/** The three gaps the `Stack` card sets side by side, each with what it is for. */
const stackGaps: readonly { gap: SpacingGap; size: string; use: string }[] = [
  { gap: "sm", size: "8 px", use: "buttons stacked on a phone" },
  { gap: "md", size: "16 px", use: "the fields of a form" },
  { gap: "xl", size: "32 px", use: "the sections of a page" },
]

/** The named gaps' type, as the props tables of the three layout components name it. */
const GAP_TYPE = "SpacingGap"

export const layoutDemos = {
  Stack: {
    summary: "Puts its children in a column, a named gap apart.",
    wide: true,
    props: [
      {
        name: "gap",
        type: GAP_TYPE,
        default: `"md"`,
        description: "`none`, `xs`, `sm`, `md`, `lg`, `xl` or `2xl`: from 0 to 48 px.",
      },
      {
        name: "as",
        type: "LayoutElement",
        default: `"div"`,
        description: "The element it renders, such as `section`, `ul` or `form`.",
      },
    ],
    snippet: `<Stack>
  <Field id="name" label="Name"><Input id="name" /></Field>
  <Field id="email" label="Email"><Input id="email" type="email" /></Field>
</Stack>`,
    render: () => (
      <Grid minColumnWidth="sm" gap="xl" class="sm:grid-cols-3">
        {stackGaps.map(({ gap, size, use }) => (
          <Stack key={gap} gap={gap}>
            <Tile>{`gap="${gap}"`}</Tile>
            <Tile>{`${size} apart`}</Tile>
            <Tile>{use}</Tile>
          </Stack>
        ))}
      </Grid>
    ),
  },
  Cluster: {
    summary:
      "Puts its children in a row that wraps, such as a toolbar or a list of tags; a dialog's buttons use `DialogActions` instead, which stacks them on a phone.",
    wide: false,
    props: [
      {
        name: "gap",
        type: GAP_TYPE,
        default: `"sm"`,
        description: "The space between the children, across and down.",
      },
      {
        name: "align",
        type: "ClusterAlign",
        default: `"center"`,
        description:
          "Lines the children up across the row: `start`, `center`, `end`, `baseline` or `stretch`.",
      },
      {
        name: "justify",
        type: "ClusterJustify",
        default: `"start"`,
        description: "Places the children along the row: `start`, `center`, `end` or `between`.",
      },
      {
        name: "as",
        type: "LayoutElement",
        default: `"div"`,
        description: "The element it renders, such as `ul` for a list of tags or `nav` for links.",
      },
    ],
    snippet: `<Cluster justify="between">
  <h4 class="pc-h3">Invoices</h4>
  <Cluster>
    <Button variant="secondary">Export</Button>
    <Button>New invoice</Button>
  </Cluster>
</Cluster>`,
    render: () => (
      <Stack gap="xl">
        <Cluster justify="between">
          <h4 class="pc-h3">Invoices</h4>
          <Cluster>
            <Button variant="secondary">Export</Button>
            <Button>New invoice</Button>
          </Cluster>
        </Cluster>
        <Cluster>
          {["paid", "overdue", "draft", "refunded"].map((tag) => (
            <Badge key={tag} text={tag} tone="neutral" />
          ))}
        </Cluster>
      </Stack>
    ),
  },
  Section: {
    summary: "A titled block of a page: a heading, an optional description, then its content.",
    wide: false,
    props: [
      { name: "title", type: "string", description: "The heading, which also names the section." },
      { name: "description", type: "ComponentChildren", description: "A line under the heading." },
      {
        name: "headingLevel",
        type: "2 | 3 | 4",
        default: "2",
        description: "The heading's level, and its size.",
      },
      {
        name: "action",
        type: "ComponentChildren",
        description:
          "Controls beside the heading, such as a button; they wrap under it when narrow.",
      },
      {
        name: "as",
        type: "SectionElement",
        default: `"section"`,
        description: "`section`, `article`, `aside` or `div`, which is not a landmark.",
      },
    ],
    snippet: `<Section
  title="Payment methods"
  description="Cards we can charge."
  headingLevel={4}
  action={<Button variant="outline" size="sm">Add card</Button>}
>
  <Grid>…</Grid>
</Section>`,
    render: () => (
      <Section
        title="Payment methods"
        description="Cards we can charge for this workspace."
        headingLevel={4}
        action={<Button variant="outline" size="sm">Add card</Button>}
      >
        <Grid minColumnWidth="sm">
          <Tile>Company card</Tile>
          <Tile>Backup card</Tile>
        </Grid>
      </Section>
    ),
  },
  Grid: {
    summary: "Lays its children out in equal columns, as many as fit the width.",
    wide: true,
    props: [
      {
        name: "minColumnWidth",
        type: `"sm" | "md" | "lg"`,
        default: `"md"`,
        description: "The narrowest a column gets: 12, 16 or 20 rem.",
      },
      {
        name: "gap",
        type: GAP_TYPE,
        default: `"md"`,
        description: "The space between the cells, across and down.",
      },
      {
        name: "as",
        type: "LayoutElement",
        default: `"div"`,
        description: "The element it renders, such as `ul` for a list of cards.",
      },
    ],
    snippet: `<Grid minColumnWidth="sm">
  <Card>…</Card>
  <Card>…</Card>
  <Card>…</Card>
</Grid>`,
    render: () => (
      <Grid minColumnWidth="sm">
        {["Revenue", "Customers", "Refunds", "Churn", "Trials", "Upgrades"].map((name) => (
          <Tile key={name}>{name}</Tile>
        ))}
      </Grid>
    ),
  },
  Page: {
    summary:
      "The content column of a page: centred, with the page's side gutter and room between its sections.",
    wide: true,
    props: [
      {
        name: "as",
        type: "LayoutElement",
        default: `"div"`,
        description: "The element it renders; pass `main` when the app's shell has no `<main>`.",
      },
    ],
    snippet: `<Page>
  <PageTitle>Billing</PageTitle>
  <Section title="Invoices">…</Section>
  <Section title="Payment methods">…</Section>
</Page>`,
    render: () => (
      <Page>
        <Tile>page title</Tile>
        <Tile>first section</Tile>
        <Tile>second section</Tile>
      </Page>
    ),
  },
} satisfies DemoFragment
