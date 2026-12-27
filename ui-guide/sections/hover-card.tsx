/**
 * `HoverCard`'s card, spread into the Feedback section after `HelpPopover`'s. A short table of
 * projects: each name is a link with a card of facts the row does not show and three ghost
 * actions. "Show in a dialog" opens the same table in a `Modal`, where Escape closes only the card.
 * `pages/e2e/ui/hover-card.spec.ts` drives the pointer, the keys, the placement and axe.
 */

import {
  Button,
  Cluster,
  DropdownItem,
  FactList,
  HoverCard,
  Modal,
  MoreMenu,
  Stack,
  Table,
} from "@spy4x/preact-ui"
import { useSignal } from "@preact/signals"
import { DemoNote } from "./demo-note.tsx"
import type { DemoFragment } from "../registry.ts"

/** A project of the demo table. */
interface Project {
  id: string
  name: string
  due: string
  owner: string
  openTasks: number
  updated: string
}

const PROJECTS: readonly Project[] = [
  {
    id: "website",
    name: "Website redesign",
    due: "3 March",
    owner: "Ana Lima",
    openTasks: 12,
    updated: "Today",
  },
  {
    id: "app",
    name: "Mobile app",
    due: "9 March",
    owner: "Ben Okafor",
    openTasks: 5,
    updated: "Yesterday",
  },
  {
    id: "report",
    name: "Annual report",
    due: "20 March",
    owner: "Chen Wei",
    openTasks: 0,
    updated: "2 March",
  },
]

/** The card's quick actions, which the row's menu holds too: touch never opens the card. */
const ACTIONS = ["Open", "Add task", "Copy link"] as const

const nameLink =
  "rounded-sm font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"

/** The table, with a card on each name; `place` keeps the page's and the dialog's ids apart. */
function ProjectTable({ place }: { place: string }) {
  return (
    <Table
      caption="Projects"
      captionClass="sr-only"
      headerSlot={
        <>
          <th scope="col">Project</th>
          <th scope="col">Due</th>
          <th scope="col">
            <span class="sr-only">Actions</span>
          </th>
        </>
      }
      bodyKeys={PROJECTS.map((project) => project.id)}
      bodySlots={PROJECTS.map((project) => (
        <>
          <td>
            <HoverCard
              label={project.name}
              dataE2E={`hover-card-${place}-${project.id}`}
              trigger={
                <a
                  href={`#demo-HoverCard`}
                  class={nameLink}
                  data-e2e={`hover-card-${place}-${project.id}-trigger`}
                >
                  {project.name}
                </a>
              }
            >
              <Stack gap="sm">
                <p class="font-medium">{project.name}</p>
                <FactList
                  class="text-sm"
                  facts={[
                    { label: "Owner", value: project.owner },
                    { label: "Open tasks", value: String(project.openTasks) },
                    { label: "Updated", value: project.updated },
                  ]}
                />
                <Cluster gap="sm">
                  {ACTIONS.map((action) => (
                    <Button key={action} variant="ghost" size="sm">{action}</Button>
                  ))}
                </Cluster>
              </Stack>
            </HoverCard>
          </td>
          <td>{project.due}</td>
          <td class="text-end">
            <MoreMenu label={`Actions for ${project.name}`}>
              {ACTIONS.map((action) => <DropdownItem key={action}>{action}</DropdownItem>)}
            </MoreMenu>
          </td>
        </>
      ))}
    />
  )
}

function HoverCardDemo() {
  const open = useSignal(false)
  return (
    <Stack gap="sm" class="items-start">
      <ProjectTable place="page" />
      <Button
        variant="outline"
        size="sm"
        data-e2e="hover-card-dialog-open"
        onClick={() => open.value = true}
      >
        Show in a dialog
      </Button>
      <Modal
        open={open.value}
        onClose={() => open.value = false}
        title="Projects"
        cancelLabel="Close"
      >
        <ProjectTable place="dialog" />
      </Modal>
      <DemoNote>
        Rest the pointer on a name, or focus it and press i. Touch never opens it, so every action
        is also in the row's menu.
      </DemoNote>
    </Stack>
  )
}

export const hoverCardDemos: DemoFragment = {
  HoverCard: {
    summary:
      "Facts and quick actions for a named thing in a list, shown when a mouse rests on its name or `i` is pressed on it; touch never opens it.",
    wide: false,
    props: [
      {
        name: "trigger",
        type: "ComponentChildren",
        description: "The caller's own link or button, such as the thing's name.",
      },
      {
        name: "children",
        type: "ComponentChildren",
        description:
          "The card: the name as a title, a few facts, up to three ghost-button actions.",
      },
      { name: "label", type: "string", description: "The card's accessible name." },
      { name: "class", type: "string", description: "Utilities added to the card's panel." },
      { name: "dataE2E", type: "string", description: "`data-e2e` on the card." },
    ],
    snippet: `<HoverCard
  label="Website redesign"
  trigger={<a href="/projects/website">Website redesign</a>}
>
  <p class="font-medium">Website redesign</p>
  <FactList facts={[{ label: "Owner", value: "Ana Lima" }]} />
  <Button variant="ghost" size="sm">Add task</Button>
</HoverCard>`,
    render: () => <HoverCardDemo />,
  },
}
