/**
 * The page-level frame of `ui/`: the header a page starts with and the rows a settings page is made
 * of, with the `FilterBar` that sits under a list page's header. Spread into the Display section,
 * right after `PageTitle`.
 *
 * What only a browser shows is checked there: `pages/e2e/ui/page-header.spec.ts` measures the title
 * cut short at two lines with the actions beside it at 375 and 390 px and at one line at 1440 px,
 * the subtitle drawn in full at each of those widths, and the 44 px touch targets; at 390 and 1440
 * px it checks that a small mark and the controls are centred on the title's first line and that a
 * header without controls stays one title line tall;
 * `pages/checks/ui.ts` checks the accessible name of every icon button.
 */

import {
  Button,
  DropdownItem,
  InlineEdit,
  MoreMenu,
  PageAction,
  PageHeader,
  SettingGroup,
  SettingList,
  SettingRow,
  Stack,
} from "@spy4x/preact-ui"
import { TOUCH_TARGET } from "@spy4x/preact-ui/touch-target"
import { useSignal } from "@preact/signals"
import { IconDownload, IconPlus } from "@spy4x/preact-icons"
import { DemoNote } from "./demo-note.tsx"
import { filterBarDemos } from "./filter-bar.tsx"
import type { DemoFragment } from "../registry.ts"

/** The long title the checks cut short: more than two lines at 375 px, more than one at 1440. */
export const LONG_PAGE_TITLE = "Groceries for the long weekend at the lake house with everyone"

/**
 * The long subtitle the checks see drawn in full: more than two lines at 375 px, more than one at
 * 1440 in any font, since CI's narrower font fit a shorter one on one line at 1440.
 */
const LONG_PAGE_SUBTITLE =
  "Personal, shared with Ada, Grace, Linus, Margaret and Edsger, restocked every Friday before " +
  "the drive to the lake, with the ice, the charcoal and the sunscreen picked up at the last " +
  "stop before the turn-off"

/** A list's 12 px colour dot, the small mark the checks see centred on the title's first line. */
function ListDot() {
  return (
    <span
      class="size-3 shrink-0 rounded-full bg-primary"
      aria-hidden="true"
      data-e2e="page-header-dot"
    />
  )
}

function PageHeaderDemo() {
  const last = useSignal("nothing yet")
  const name = useSignal("Packing list")
  return (
    <Stack>
      <PageHeader
        title={LONG_PAGE_TITLE}
        headingLevel={4}
        subtitle={LONG_PAGE_SUBTITLE}
        back={{ href: "#lists", label: "Back to lists" }}
        navigate={() => last.value = "Back to lists"}
        action={
          <PageAction
            label="New task"
            Icon={IconPlus}
            onClick={() => last.value = "New task"}
          />
        }
        menu={
          <>
            <DropdownItem onClick={() => last.value = "Share"}>Share</DropdownItem>
            <DropdownItem onClick={() => last.value = "Delete list"} danger>
              Delete list
            </DropdownItem>
          </>
        }
        titleDataE2E="page-header-long-title"
      />
      <PageHeader
        title={name.value}
        headingLevel={4}
        heading={
          <InlineEdit
            class="[&>button]:text-xl [&>button]:font-medium sm:[&>button]:text-2xl"
            value={name.value}
            onSave={(next) => {
              name.value = next
            }}
            inputLabel="List name"
          />
        }
        menuLabel="List actions"
        menu={<DropdownItem onClick={() => last.value = "Archive"}>Archive</DropdownItem>}
        titleDataE2E="page-header-slot"
      />
      <PageHeader
        title="Errands"
        headingLevel={4}
        subtitle="3 open"
        mark={<ListDot />}
        back={{ href: "#lists", label: "Back to lists" }}
        navigate={() => last.value = "Back to lists"}
        menuLabel="Errands actions"
        menu={<DropdownItem onClick={() => last.value = "Rename"}>Rename</DropdownItem>}
        titleDataE2E="page-header-marked"
      />
      <PageHeader
        title="Tags"
        headingLevel={4}
        mark={<ListDot />}
        titleDataE2E="page-header-plain"
      />
      <PageHeader
        title="Notes"
        headingLevel={4}
        subtitle="Everything you wrote down this week"
        action={
          <PageAction
            label="New note"
            Icon={IconPlus}
            onClick={() => last.value = "New note"}
          />
        }
        titleDataE2E="page-header-short"
      />
      <DemoNote e2e="page-header-last">Last pressed: {last.value}.</DemoNote>
    </Stack>
  )
}

function PageActionDemo() {
  const presses = useSignal(0)
  return (
    <Stack>
      <div class="flex flex-wrap items-center gap-2">
        <PageAction
          label="New task"
          Icon={IconPlus}
          onClick={() => presses.value++}
          hotkey="p"
          dataE2E="page-action-hotkey"
        />
        <PageAction
          label="Export"
          Icon={IconDownload}
          href="#export"
          navigate={() => presses.value++}
          variant="secondary"
          keyshortcuts={["e"]}
          dataE2E="page-action-shown-key"
        />
      </div>
      <DemoNote e2e="page-action-presses">
        Pressed {presses.value}{" "}
        times; P presses New task. Export only shows E, a key the app binds itself. Each key shows
        on hover or focus.
      </DemoNote>
    </Stack>
  )
}

function MoreMenuDemo() {
  const last = useSignal("nothing yet")
  return (
    <Stack>
      <div class="flex items-center justify-between gap-3">
        <span class="truncate text-sm">Ada Lovelace</span>
        <MoreMenu label="Actions for Ada Lovelace">
          <DropdownItem onClick={() => last.value = "Make owner"}>Make owner</DropdownItem>
          <DropdownItem onClick={() => last.value = "Remove"} danger>Remove</DropdownItem>
        </MoreMenu>
      </div>
      <DemoNote>Last chosen: {last.value}.</DemoNote>
    </Stack>
  )
}

/** A row's Edit button: visible "Edit", named after its setting for a screen reader. */
function EditButton({ setting }: { setting: string }) {
  return (
    <Button variant="ghost" size="sm" class={TOUCH_TARGET}>
      Edit<span class="sr-only">{` ${setting}`}</span>
    </Button>
  )
}

export const pageHeaderDemos = {
  PageHeader: {
    summary:
      "The header a page starts with: a back arrow, a title cut short to fit, one primary action and a More actions menu.",
    wide: true,
    props: [
      {
        name: "title",
        type: "string",
        description:
          "The heading: up to two lines on a phone, one from `sm` up, then an ellipsis; its full text is the tooltip.",
      },
      {
        name: "headingLevel",
        type: "1 | 2 | 3 | 4 | 5 | 6",
        default: "1",
        description: "The heading's level. The cards here use 4, under the card's own `h3`.",
      },
      {
        name: "heading",
        type: "ComponentChildren",
        description: "Drawn inside the heading in place of `title`, such as a field that renames.",
      },
      {
        name: "subtitle",
        type: "ComponentChildren",
        description: "Quiet text under it, never cut: it wraps in full at every width.",
      },
      {
        name: "back",
        type: "{ href: string; label: string }",
        description: "An arrow link to the parent page, named by `label`.",
      },
      {
        name: "navigate",
        type: "(href: string) => void",
        description: "Follows `back` without a page load.",
      },
      {
        name: "action",
        type: "ComponentChildren",
        description:
          "The primary action. It moves with the menu to a new row when a long title would get under 160 px on a phone.",
      },
      {
        name: "menu",
        type: "ComponentChildren",
        description: "`DropdownItem`s behind one three-dots button.",
      },
      {
        name: "menuLabel",
        type: "string",
        default: `"More actions"`,
        description: "The three-dots button's accessible name.",
      },
    ],
    snippet: `<PageHeader
  title="Groceries for the long weekend"
  subtitle="Personal"
  back={{ href: "/lists", label: "Back to lists" }}
  navigate={navigate}
  action={<PageAction label="New task" Icon={IconPlus} onClick={addTask} />}
  menu={<DropdownItem onClick={share}>Share</DropdownItem>}
/>
<PageHeader
  title={name}
  heading={
    <InlineEdit
      class="[&>button]:text-xl [&>button]:font-medium sm:[&>button]:text-2xl"
      value={name}
      onSave={rename}
      inputLabel="List name"
    />
  }
/>`,
    render: () => <PageHeaderDemo />,
  },
  ...filterBarDemos,
  PageAction: {
    summary: "A page header's primary action: an icon and a visible label at every width.",
    wide: false,
    props: [
      { name: "label", type: "string", description: "The visible and accessible name." },
      { name: "Icon", type: "ComponentType<IconProps>", description: "Shown at every width." },
      { name: "href", type: "string", description: "Makes it a link; otherwise a button." },
      { name: "onClick", type: "() => void", description: "Runs on a press of the button form." },
      {
        name: "variant",
        type: "ButtonVariant",
        default: `"primary"`,
        description: "The button's look.",
      },
      {
        name: "hotkey",
        type: "string",
        description: "A key that presses the action, shown in a hint, as `Button`'s does.",
      },
      {
        name: "keyshortcuts",
        type: "readonly string[]",
        description: "Keys the app binds itself: shown and announced, never bound, as on `Button`.",
      },
      {
        name: "hotkeyHint",
        type: "boolean",
        description:
          "Whether a tooltip shows the `hotkey`. Defaults to `true`, and to `false` on an icon-only button.",
      },
    ],
    snippet: `<PageAction label="New task" Icon={IconPlus} onClick={addTask} hotkey="p" />
<PageAction label="Export" Icon={IconDownload} href="/export" variant="secondary" />
<PageAction label="New note" Icon={IconPlus} onClick={openNewNote} keyshortcuts={["n"]} />`,
    render: () => <PageActionDemo />,
  },
  MoreMenu: {
    summary:
      "A three-dots button that opens a menu of `DropdownItem`s, for a page or for one row of a list.",
    wide: false,
    props: [
      {
        name: "label",
        type: "string",
        description: "The button's and the menu's accessible name; required.",
      },
      { name: "children", type: "ComponentChildren", description: "The `DropdownItem`s." },
    ],
    snippet: `<MoreMenu label="Actions for Ada Lovelace">
  <DropdownItem onClick={promote}>Make owner</DropdownItem>
  <DropdownItem onClick={remove} danger>Remove</DropdownItem>
</MoreMenu>`,
    render: () => <MoreMenuDemo />,
  },
  SettingList: {
    summary: "A card of setting rows, one per line and divided by a rule.",
    wide: false,
    snippet: `<SettingList>
  <SettingRow
    label="Name"
    value="Ada Lovelace"
    action={
      <Button variant="ghost" size="sm" class={TOUCH_TARGET} onClick={editName}>
        Edit<span class="sr-only"> name</span>
      </Button>
    }
  />
  <SettingRow label="E-mail" value="ada@example.com" />
</SettingList>`,
    render: () => (
      <SettingList>
        <SettingRow label="Name" value="Ada Lovelace" action={<EditButton setting="name" />} />
        <SettingRow label="E-mail" value="ada@example.com" />
      </SettingList>
    ),
  },
  SettingRow: {
    summary:
      "One setting: its name, its value under it, and one action that stays beside them on a phone, or moves under them with `stack`.",
    wide: false,
    props: [
      { name: "label", type: "string", description: "The setting's name." },
      { name: "value", type: "ComponentChildren", description: "Its current value." },
      {
        name: "action",
        type: "ComponentChildren",
        description: "One control on the right; name it after the setting.",
      },
      {
        name: "stack",
        type: "boolean",
        description:
          "Below `sm`, the action goes on its own line under the text, at the start: for a wide control such as a `NumberStepper`. Off by default.",
      },
    ],
    snippet: `<SettingRow
  label="Time zone"
  value="Europe/Lisbon, which is where the calendar shows every event"
  action={
    <Button variant="ghost" size="sm" class={TOUCH_TARGET} onClick={editTimeZone}>
      Edit<span class="sr-only"> time zone</span>
    </Button>
  }
/>`,
    render: () => (
      <SettingList>
        <SettingRow
          label="Time zone"
          value="Europe/Lisbon, which is where the calendar shows every event"
          action={<EditButton setting="time zone" />}
        />
      </SettingList>
    ),
  },
  SettingGroup: {
    summary:
      "A named group of settings: a small `h2` over its rows, so the page title stays the one large heading.",
    wide: false,
    props: [
      { name: "title", type: "string", description: "The group's `h2`, which names it." },
      { name: "description", type: "ComponentChildren", description: "One line under it." },
    ],
    snippet: `<SettingGroup title="Security" description="How you sign in.">
  <SettingList>
    <SettingRow
      label="Password"
      value="Changed 3 months ago"
      action={
        <Button variant="ghost" size="sm" class={TOUCH_TARGET} onClick={changePassword}>
          Edit<span class="sr-only"> password</span>
        </Button>
      }
    />
  </SettingList>
</SettingGroup>`,
    render: () => (
      <SettingGroup title="Security" description="How you sign in.">
        <SettingList>
          <SettingRow
            label="Password"
            value="Changed 3 months ago"
            action={<EditButton setting="password" />}
          />
          <SettingRow label="Two-factor" value="On" />
        </SettingList>
      </SettingGroup>
    ),
  },
} satisfies DemoFragment
