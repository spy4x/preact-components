/**
 * The `ui/` controls that are not plain form fields: the two switches, the dropdown, the searchable
 * select, the tag field, the labelled switch row, the file picker, and the date range picker, day-only and
 * `withTime`.
 *
 * A card shows the markup the server render produces. The three decisions a card's status line
 * turns on are exported from this module as pure functions and asserted in
 * `sections/demo-decisions.test.ts`: {@link comboboxStatusLabel}, {@link dateRangeTouched} and
 * {@link dateTimeRangeTouched}. Everything after the first keystroke, hover or click is proven in a
 * browser, by `pages/checks/ui.ts`.
 */

import {
  Button,
  Checkbox,
  Cluster,
  Combobox,
  type ComboboxGroup,
  type ComboboxOptionState,
  DateRangePicker,
  type DateRangePickerLabels,
  type DateRangePreset,
  type DateRangePresetOption,
  type DateTimeRange,
  Dropdown,
  DropdownItem,
  type ExactDateTimeRange,
  Field,
  FileInput,
  Grid,
  isValidDateTimeRange,
  LanguageButton,
  LanguageDialog,
  LanguagePicker,
  NumberStepper,
  OnOffButtons,
  PeriodStepper,
  type PeriodStepperAlign,
  rangeForPreset,
  SegmentedControl,
  Slider,
  Stack,
  TagInput,
  ToggleField,
  ToggleSwitch,
} from "@spy4x/preact-ui"
import { type DateRange, isValidDateRange } from "@spy4x/time/date"
import { type Period, periodOf, PeriodUnit } from "@spy4x/time/period"
import type { ComponentChildren } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { useSignal } from "@preact/signals"
import {
  IconChevronDown,
  IconCog6Tooth,
  IconEllipsisVertical,
  IconGlobe,
  IconTrashBin,
  IconUser,
  IconWallet,
} from "@spy4x/preact-icons"
import type { DemoFragment } from "../registry.ts"
import {
  DEMO_LANGUAGES,
  InDemoLanguage,
  SimulateLanguageStates,
  useDemoLanguage,
} from "./language-demo.tsx"

/** The small caption over one variant inside a card that shows several. */
function Variant({ title, children }: { title: ComponentChildren; children: ComponentChildren }) {
  return (
    <Stack gap="sm">
      <h4 class="text-sm font-medium text-foreground">{title}</h4>
      {children}
    </Stack>
  )
}

/**
 * The picker every way, in one language state: a list that switches everything in the card, with
 * chips for the offline and failed states, the links a website's footer draws, and the globe menu
 * a website's header draws, lined up at the row's end as in a header.
 */
function LanguagePickerDemo() {
  const language = useDemoLanguage()
  return (
    <Stack gap="md">
      <SimulateLanguageStates language={language} />
      <InDemoLanguage language={language}>
        <Stack gap="lg">
          <Variant title="List, for an app">
            <LanguagePicker
              languages={DEMO_LANGUAGES}
              current={language.current}
              automatic={language.automatic}
              pending={language.pending}
              unavailable={language.unavailable}
              failed={language.failed}
              onSelect={language.select}
            />
          </Variant>
          <Variant title="Links, for a website's footer">
            <LanguagePicker
              mode="links"
              languages={DEMO_LANGUAGES}
              current={language.current ?? language.automatic}
              href={(tag) => `#language-${tag}`}
            />
          </Variant>
          <Variant title="Menu, for a website's header">
            <div
              data-e2e="language-menu-bar"
              class="relative flex justify-end rounded-lg border border-subtle bg-surface p-4"
            >
              <LanguagePicker
                mode="menu"
                languages={DEMO_LANGUAGES}
                current={language.current ?? language.automatic}
                href={(tag) => `#language-${tag}`}
              />
            </div>
          </Variant>
        </Stack>
      </InDemoLanguage>
    </Stack>
  )
}

/** The dialog behind a button, switching the card's language while it stays open. */
function LanguageDialogDemo() {
  const language = useDemoLanguage()
  const open = useSignal(false)
  return (
    <Stack gap="md">
      <SimulateLanguageStates language={language} />
      <InDemoLanguage language={language}>
        <Button variant="outline" onClick={() => open.value = true} data-e2e="language-dialog-open">
          <IconGlobe class="size-4" aria-hidden="true" />
          Choose a language
        </Button>
        <LanguageDialog
          open={open.value}
          onClose={() => open.value = false}
          languages={DEMO_LANGUAGES}
          current={language.current}
          automatic={language.automatic}
          pending={language.pending}
          unavailable={language.unavailable}
          failed={language.failed}
          onSelect={language.select}
        />
      </InDemoLanguage>
    </Stack>
  )
}

/**
 * The button a signed-out header carries, switching the card's language from the dialog it opens.
 * It sits at the card's end, as it would in a header.
 */
function LanguageButtonDemo() {
  const language = useDemoLanguage()
  return (
    <Stack gap="md">
      <SimulateLanguageStates language={language} />
      <InDemoLanguage language={language}>
        <div class="flex justify-end rounded-md border border-subtle px-3 py-2">
          <LanguageButton
            languages={DEMO_LANGUAGES}
            current={language.current}
            automatic={language.automatic}
            pending={language.pending}
            unavailable={language.unavailable}
            failed={language.failed}
            onSelect={language.select}
          />
        </div>
      </InDemoLanguage>
    </Stack>
  )
}

/** A quiet line under a control: what the caller now holds, or a short note on the variant. */
function Note(
  { children, e2e }: { children: ComponentChildren; e2e?: string },
) {
  return <p class="text-xs text-muted" data-e2e={e2e}>{children}</p>
}

/**
 * Controlled: the switch renders `value` and reports the intended value through `onChange`. The
 * rows sit `lg` apart so each switch's 44 px tap area clears its neighbour's track.
 */
function ToggleSwitchDemo() {
  const archived = useSignal(false)
  const notifications = useSignal(true)

  return (
    <Stack gap="lg">
      <Cluster gap="sm">
        <ToggleSwitch
          value={archived.value}
          onChange={(next) => archived.value = next}
          ariaLabel="Show archived"
          name="archived"
        />
        <span class="text-sm text-muted">
          archived: {archived.value ? "on" : "off"}
        </span>
      </Cluster>
      <Cluster gap="sm">
        <ToggleSwitch
          value={notifications.value}
          onChange={(next) => notifications.value = next}
          ariaLabel="Notifications"
        />
        <span class="text-sm text-muted">
          notifications: {notifications.value ? "on" : "off"}
        </span>
      </Cluster>
      <Cluster gap="sm">
        <ToggleSwitch value={false} onChange={() => {}} disabled ariaLabel="Disabled" />
        <span class="text-sm text-muted">disabled</span>
      </Cluster>
    </Stack>
  )
}

/**
 * Controlled: each slider renders `value` and reports every move through `onInput`. The first
 * shows a format and a spoken value text, two marks and a hint; the second a plain range; the
 * third is disabled.
 */
function SliderDemo() {
  const rate = useSignal(4)
  const years = useSignal(10)
  const percent = (value: number) => `${value.toFixed(1)}%`

  return (
    <Stack gap="lg">
      <Slider
        id="slider-rate"
        label="Yearly rate"
        value={rate.value}
        min={0}
        max={10}
        step={0.5}
        onInput={(next) => rate.value = next}
        format={percent}
        valueText={(value) => `${value.toFixed(1)} percent a year`}
        marks={[{ value: 2, label: "Inflation target" }, {
          value: 7,
          label: "Long-run stock average",
        }]}
        hint="Arrow keys move half a point; Page Up and Page Down move further."
      />
      <Slider
        id="slider-years"
        label="Years"
        value={years.value}
        min={1}
        max={40}
        onInput={(next) => years.value = next}
      />
      <Slider id="slider-disabled" label="Disabled" value={30} disabled />
    </Stack>
  )
}

/** `value === undefined` leaves both halves unselected, which is how an unfiltered list starts. */
function OnOffButtonsDemo() {
  const value = useSignal<boolean | undefined>(undefined)

  return (
    <Stack gap="md">
      <Cluster gap="sm">
        <OnOffButtons value={value.value} onChange={(on) => value.value = on} />
        <span class="text-sm text-muted">
          value: {value.value === undefined ? "undefined" : String(value.value)}
        </span>
      </Cluster>
      <Cluster gap="sm">
        <OnOffButtons
          value={value.value}
          onChange={(on) => value.value = on}
          amount={{ on: 128, off: 14 }}
          onLabel="Active"
          offLabel="Archived"
          ariaLabel="Rows to show"
        />
        <span class="text-sm text-muted">with counts and custom labels</span>
      </Cluster>
    </Stack>
  )
}

/** The period picker a stats page puts in its header, then a three-way view switch. */
function SegmentedControlDemo() {
  const days = useSignal("30")
  const view = useSignal("list")

  return (
    <Stack gap="md">
      <Cluster gap="sm" data-e2e="segmented-period">
        <SegmentedControl
          ariaLabel="Period"
          options={[
            { value: "7", label: "7 days" },
            { value: "30", label: "30 days" },
            { value: "90", label: "90 days" },
          ]}
          value={days.value}
          onChange={(value) => days.value = value}
        />
        <span class="text-sm text-muted" data-e2e="segmented-period-value">
          days: {days.value}
        </span>
      </Cluster>
      <Cluster gap="sm" data-e2e="segmented-view">
        <SegmentedControl
          ariaLabel="View"
          options={[
            { value: "list", label: "List" },
            { value: "board", label: "Board" },
            { value: "calendar", label: "Calendar" },
          ]}
          value={view.value}
          onChange={(value) => view.value = value}
        />
      </Cluster>
    </Stack>
  )
}

/**
 * One dropdown variant on a line: its caption on the left, its trigger on the right. The trigger
 * stays at the right because a menu lines up with its trigger's right edge by default and opens
 * leftward, so a trigger at the left of the card would push the menu over the page's navigation.
 */
function DropdownRow(
  { title, children }: { title: ComponentChildren; children: ComponentChildren },
) {
  return (
    <Cluster justify="between">
      <span class="text-sm text-muted">{title}</span>
      {children}
    </Cluster>
  )
}

/**
 * Every shape of `DropdownItem` in one standing menu. The routed link's `navigate` port only
 * records where it was asked to go, so a plain click shows the count below instead of loading the
 * page. The link to another site has the same port, which never sees its clicks. `pages/checks/ui.ts` clicks it, and measures the two disabled items against each other.
 */
/**
 * Restores Tab stops on enabled items in a standing menu outside a `<Dropdown>` wrapper, because
 * `DropdownItem` sets `tabindex="-1"` for `<Dropdown>`'s roving focus.
 */
export function enableStandingMenuTabStops(menu: {
  querySelectorAll: (selector: string) => Iterable<{
    tabIndex: number
    hasAttribute: (name: string) => boolean
    getAttribute: (name: string) => string | null
  }>
}): void {
  for (const item of menu.querySelectorAll(`[role="menuitem"]`)) {
    if (item.hasAttribute("disabled") || item.getAttribute("aria-disabled") === "true") continue
    item.tabIndex = 0
  }
}

function DropdownItemDemo() {
  const navigated = useSignal(0)
  const menuRef = useRef<HTMLDivElement>(null)
  // DropdownItem sets tabindex="-1" for <Dropdown>'s roving focus, and this standing menu has no
  // <Dropdown> wrapper, so restore Tab stops on enabled items after mount.
  useEffect(() => {
    if (menuRef.current) enableStandingMenuTabStops(menuRef.current)
  }, [])
  return (
    <Stack gap="sm">
      <div
        ref={menuRef}
        class="w-56"
        role="menu"
        aria-orientation="vertical"
        aria-label="Item shapes"
      >
        <DropdownItem href="#inputs">A link, because it has an href</DropdownItem>
        <DropdownItem
          href="#/system"
          navigate={() => navigated.value++}
          dataE2E="dropdown-item-routed"
        >
          A link the app routes, through navigate
        </DropdownItem>
        <DropdownItem
          href="https://jsr.io/@spy4x/preact-ui"
          navigate={() => navigated.value++}
          dataE2E="dropdown-item-foreign"
        >
          A link to another site, which navigate never sees
        </DropdownItem>
        <DropdownItem href="https://jsr.io/@spy4x/preact-ui" newTab dataE2E="dropdown-item-new-tab">
          A link in its own tab, through newTab
        </DropdownItem>
        <DropdownItem onClick={() => {}}>A button, because it has none</DropdownItem>
        <DropdownItem danger onClick={() => {}} dataE2E="dropdown-item-danger">
          Destructive, through danger
        </DropdownItem>
        <DropdownItem disabled onClick={() => {}} dataE2E="dropdown-item-disabled">
          Disabled
        </DropdownItem>
        <DropdownItem danger disabled onClick={() => {}} dataE2E="dropdown-item-disabled-danger">
          Disabled and destructive
        </DropdownItem>
        <form
          method="post"
          action="form-demo/"
          role="none"
          onSubmit={(event) => event.preventDefault()}
        >
          <DropdownItem type="submit">A submit button, through type</DropdownItem>
        </form>
      </div>
      <span class="text-sm text-muted" data-e2e="dropdown-item-navigated">
        {navigated.value === 0
          ? "navigate not called yet"
          : `navigate called ${navigated.value} ${navigated.value === 1 ? "time" : "times"}`}
      </span>
      <DropdownItemHotkeyDemo />
      <DropdownItemCheckedDemo />
      <DropdownItemLongLabelDemo />
      <DropdownItemBusyDemo />
      <DropdownItemBusyFormsDemo />
    </Stack>
  )
}

/** How long the busy demo's Sign out works, like a sign-out that first checks for unsent data. */
const SIGN_OUT_MS = 3000

/**
 * `DropdownItem`'s `busy`, paired with `keepOpen`: Sign out works for three seconds, showing a
 * spinner, and ignores presses and its key `shift+q` meanwhile; focus stays on it throughout.
 * `pages/e2e/ui/dropdown.spec.ts` presses it while busy and moves the arrow keys from it.
 */
function DropdownItemBusyDemo() {
  const busy = useSignal(false)
  const runs = useSignal(0)
  return (
    <DropdownRow
      title={<span data-e2e="dropdown-busy-status">Sign out runs: {runs.value}</span>}
    >
      <Dropdown
        trigger="Account"
        triggerNamedByContent
        triggerClasses="rounded-md px-3 py-2 text-sm ring-1 ring-subtle"
        triggerDataE2E="dropdown-busy-trigger"
        menuLabel="Account"
      >
        <DropdownItem onClick={() => {}}>Profile</DropdownItem>
        <DropdownItem
          busy={busy.value}
          keepOpen
          hotkey="shift+q"
          onClick={() => {
            runs.value++
            busy.value = true
            setTimeout(() => busy.value = false, SIGN_OUT_MS)
          }}
          dataE2E="dropdown-busy-item"
        >
          Sign out
        </DropdownItem>
        <DropdownItem onClick={() => {}}>Help</DropdownItem>
      </Dropdown>
    </DropdownRow>
  )
}

/**
 * A busy item in each form, without `keepOpen`: a press runs nothing, a link does not route, the
 * submit item does not post, and the menu stays open. The line counts what got through.
 */
function DropdownItemBusyFormsDemo() {
  const pressed = useSignal(0)
  const routed = useSignal(0)
  const posted = useSignal(0)
  return (
    <DropdownRow
      title={
        <span data-e2e="dropdown-busy-forms-status">
          pressed {pressed.value}, routed {routed.value}, posted {posted.value}
        </span>
      }
    >
      <Dropdown
        trigger="Busy items"
        triggerNamedByContent
        triggerClasses="rounded-md px-3 py-2 text-sm ring-1 ring-subtle"
        triggerDataE2E="dropdown-busy-forms-trigger"
        menuLabel="Busy items"
      >
        <DropdownItem busy onClick={() => pressed.value++}>A busy button</DropdownItem>
        <DropdownItem busy href="#/system" navigate={() => routed.value++}>
          A busy link
        </DropdownItem>
        <form
          method="post"
          action="form-demo/"
          role="none"
          onSubmit={(event) => {
            event.preventDefault()
            posted.value++
          }}
        >
          <DropdownItem busy type="submit">A busy submit button</DropdownItem>
        </form>
      </Dropdown>
    </DropdownRow>
  )
}

/**
 * A long label in a menu capped at 240 px: the label wraps onto a second line and the key hint
 * stays whole at the item's end. `pages/e2e/ui/dropdown.spec.ts` measures both.
 */
function DropdownItemLongLabelDemo() {
  return (
    <DropdownRow title="Long label, capped menu">
      <Dropdown
        trigger="Long label"
        triggerNamedByContent
        triggerClasses="rounded-md px-3 py-2 text-sm ring-1 ring-subtle"
        triggerDataE2E="dropdown-long-label-trigger"
        menuLabel="Long label"
        panelClasses="w-60"
      >
        <DropdownItem keyshortcuts={["g e"]} dataE2E="dropdown-long-label-item">
          Export all transactions as CSV
        </DropdownItem>
        <DropdownItem keyshortcuts={["g d"]}>Duplicate</DropdownItem>
      </Dropdown>
    </DropdownRow>
  )
}

const GROUPS = ["Family", "Work", "Book club"]

/**
 * `DropdownItem`'s `checked`, in a real `Dropdown`: a switcher whose current group carries the
 * check, and whose other groups keep an empty space where it would be, so the names line up.
 * Choosing a group, by pointer or by the arrow keys and Enter, moves the check and closes the
 * menu. `pages/e2e/ui.spec.ts` chooses one with the keyboard.
 */
function DropdownItemCheckedDemo() {
  const current = useSignal(GROUPS[0])
  return (
    <DropdownRow title={<span data-e2e="dropdown-checked-status">Group: {current.value}</span>}>
      <Dropdown
        trigger={current.value}
        triggerNamedByContent
        triggerClasses="rounded-md px-3 py-2 text-sm ring-1 ring-subtle"
        triggerDataE2E="dropdown-checked-trigger"
        menuLabel="Switch group"
      >
        <div role="group" aria-label="Switch group">
          {GROUPS.map((group) => (
            <DropdownItem
              key={group}
              checked={group === current.value}
              onClick={() => current.value = group}
            >
              {group}
            </DropdownItem>
          ))}
        </div>
      </Dropdown>
    </DropdownRow>
  )
}

/**
 * `DropdownItem`'s `hotkey`, in a real `Dropdown`: each key chooses its item with the menu open or
 * closed, and the line below counts what ran. The disabled item's key counts nothing. The routed
 * link's `navigate` records the address instead of going there. `pages/checks/ui.ts` presses
 * every key with the menu closed and reads the line.
 */
function DropdownItemHotkeyDemo() {
  const pressed = useSignal(0)
  const disabledPressed = useSignal(0)
  const routedTo = useSignal("nowhere")
  return (
    <DropdownRow
      title={
        <span data-e2e="dropdown-hotkey-status">
          chosen {pressed.value}, disabled chosen {disabledPressed.value}, routed to{" "}
          {routedTo.value}
        </span>
      }
    >
      <Dropdown
        trigger="Item hotkeys"
        triggerNamedByContent
        triggerClasses="rounded-md px-3 py-2 text-sm ring-1 ring-subtle"
        triggerDataE2E="dropdown-hotkey-trigger"
        menuLabel="Item hotkeys"
      >
        <DropdownItem
          hotkey="shift+e"
          onClick={() => pressed.value++}
          dataE2E="dropdown-hotkey-item"
        >
          Count a choice
        </DropdownItem>
        <DropdownItem
          hotkey="shift+r"
          href="#/system"
          navigate={(href) => routedTo.value = href}
          dataE2E="dropdown-hotkey-link"
        >
          Route to System
        </DropdownItem>
        <DropdownItem
          hotkey="shift+d"
          disabled
          onClick={() => disabledPressed.value++}
          dataE2E="dropdown-hotkey-disabled"
        >
          Disabled
        </DropdownItem>
      </Dropdown>
    </DropdownRow>
  )
}

/**
 * The four anchorings, every item a `DropdownItem`.
 *
 * The icon triggers pass `triggerLabel`, because they render no text a screen reader could read;
 * the text trigger passes `triggerNamedByContent` instead, so its own words stay its name. The
 * links point at `#inputs`, this section's own route: a menu item is either a real link or a real
 * button, never an anchor with a script URL in its `href`. `pages/checks/ui.ts` drives the first
 * dropdown on the card, so the icon trigger stays first.
 */
function DropdownDemo() {
  const selected = useSignal("Select action…")

  return (
    <Grid minColumnWidth="lg" gap="lg">
      <DropdownRow title="Icon trigger">
        <Dropdown
          trigger={<IconEllipsisVertical class="size-5" />}
          triggerLabel="Row actions"
          menuLabel="Row actions"
        >
          <div class="py-1" role="none">
            <DropdownItem href="#inputs">
              <IconUser class="size-4" />
              View profile
            </DropdownItem>
            <DropdownItem href="#inputs">
              <IconCog6Tooth class="size-4" />
              Settings
            </DropdownItem>
            <DropdownItem class="text-red-600 dark:text-red-400" onClick={() => {}}>
              <IconTrashBin class="size-4" />
              Delete
            </DropdownItem>
          </div>
        </Dropdown>
      </DropdownRow>

      <DropdownRow title="Text trigger">
        <Dropdown
          trigger={
            <span class="flex items-center gap-2 px-3 py-2 text-sm">
              {selected.value}
              <IconChevronDown class="size-4" />
            </span>
          }
          triggerNamedByContent
          triggerClasses="w-48 justify-between border border-control bg-surface text-foreground hover:bg-hover"
          panelClasses="min-w-[200px]"
          menuLabel="Bulk actions"
        >
          <div class="py-1" role="none">
            {["Create new item", "Import data", "Export data", "Archive items"].map((action) => (
              <DropdownItem key={action} onClick={() => selected.value = action}>
                {action}
              </DropdownItem>
            ))}
          </div>
        </Dropdown>
      </DropdownRow>

      <DropdownRow title="Always opens up">
        <Dropdown
          trigger={<IconEllipsisVertical class="size-5" />}
          triggerLabel="Last row actions"
          menuLabel="Last row actions"
          vertical="up"
        >
          <div class="py-1" role="none">
            <DropdownItem href="#inputs">Edit item</DropdownItem>
            <DropdownItem onClick={() => {}}>Duplicate</DropdownItem>
          </div>
        </Dropdown>
      </DropdownRow>

      <DropdownRow title="Lines up at the start">
        <Dropdown
          trigger={<IconEllipsisVertical class="size-5" />}
          triggerLabel="Start-anchored actions"
          menuLabel="Start-anchored actions"
          horizontal="start"
        >
          <div class="py-1" role="none">
            <DropdownItem onClick={() => {}}>Start action</DropdownItem>
          </div>
        </Dropdown>
      </DropdownRow>
    </Grid>
  )
}

/** One selectable city, so the object-valued combobox has a label that is not `String(item)`. */
interface City {
  code: string
  name: string
  country: string
  retired?: boolean
}

const cities: readonly City[] = [
  { code: "PAR", name: "Paris", country: "France" },
  { code: "TYO", name: "Tokyo", country: "Japan" },
  { code: "SAO", name: "São Paulo", country: "Brazil" },
  { code: "NYC", name: "New York", country: "United States" },
  { code: "BER", name: "Berlin", country: "Germany" },
  { code: "LIS", name: "Lisbon", country: "Portugal", retired: true },
]

const coins = ["BTC", "ETH", "USD", "EUR", "SOL"] as const

/**
 * Every whole-hour UTC offset, `UTC-12:00` through `UTC+14:00`.
 *
 * Twenty-seven rows against a popup that shows about six, which is the whole point of it: this is
 * the card's one list long enough for the keyboard highlight to walk off the bottom edge.
 */
const utcOffsets: readonly string[] = Array.from({ length: 27 }, (_, index) => {
  const hours = index - 12

  return `UTC${hours < 0 ? "-" : "+"}${String(Math.abs(hours)).padStart(2, "0")}:00`
})

/** The list a page holds while its options are still on their way: none yet. */
const noItemsYet: readonly string[] = []

/** The options that turn up a moment later, standing in for a list a slow network delivers. */
const lateCurrencies: readonly string[] = ["EUR", "GBP", "USD"]

/** How long those options take to arrive. Written on the card's button, and read back by checks. */
const arrivalDelay = 1200

const cityLabel = (city: City) => `${city.name} — ${city.country}`

/**
 * A card's own one-line report of what the combobox is showing.
 *
 * `Combobox` takes the query as a prop and reports selection through a port, so "did the change
 * land?" is a question about the values the caller now holds — which is decidable without a DOM,
 * and therefore worth asserting rather than describing. The query is trimmed only for the report:
 * the component matches on the raw string and folds it itself.
 *
 * @param selection Identity of the item the caller's `value` now holds, or `null` when cleared.
 * @param query Query the caller's `onQueryChange` received.
 * @returns A sentence naming both, e.g. `selected PAR · query "sao"`.
 */
export function comboboxStatusLabel(selection: string | null, query: string): string {
  const chosen = selection === null ? "nothing selected" : `selected ${selection}`

  return query.trim() === "" ? chosen : `${chosen} · query "${query.trim()}"`
}

/**
 * A seed range, and the instant every preset in this card resolves against.
 *
 * The instant is injected rather than read from the clock, which is what makes the card's preset
 * note reproducible: the page is prerendered at build time in whatever zone the builder runs in, so
 * a build-time `new Date()` would print a different range every day. Reading the clock at click
 * time is still the component's own default, and is documented on the card.
 */
const fixedNow = new Date("2026-02-15T12:00:00Z")
const fixedZone = "Europe/Paris"
const fixedToday: DateRange = { from: "2026-02-09", to: "2026-02-15" }

/**
 * The panel's copy, spelled out in full for the first card only.
 *
 * Every key here is what the component would have defaulted to anyway, and writing them out is the
 * point of the first card: it documents what the object holds. The second card passes this object
 * nowhere — it hands over `placeholder` alone — so the two cards between them render both paths,
 * the caller supplying all six and the component supplying five of them.
 */
const dateLabels: DateRangePickerLabels = {
  menuLabel: "Date range",
  placeholder: "Any dates",
  from: "From",
  to: "To",
  apply: "Apply",
  cancel: "Cancel",
}

/** The week card's presets: the two week presets and nothing else. */
const weekPresetOptions: readonly DateRangePresetOption[] = [
  { preset: "this-week", label: "This week" },
  { preset: "last-week", label: "Last week" },
]

/** The preset list in render order, with `custom` last — which is what shows the from/to fields. */
const datePresetOptions: readonly DateRangePresetOption[] = [
  { preset: "last-7-days", label: "Last 7 days" },
  { preset: "this-month", label: "This month" },
  { preset: "this-year", label: "This year" },
  { preset: "custom", label: "Custom…" },
]

/**
 * What a card's status line says about a range the caller holds or would commit.
 *
 * The verdict is `isValidDateRange`, the very function the panel gates its Apply button on, so a
 * range this reports as incomplete is one the picker would refuse — the claim on the card is the
 * component's rule rather than a second one shaped like it. An earlier revision compared the two
 * strings directly, which is the same answer for well-formed input and a different one for anything
 * else: a raw `<=` accepts `"2026-2-15"` and `"nonsense"` alike, where `parseIsoDate` rejects both.
 *
 * Reported in the card rather than shown as a `disabled` button, because the button lives inside a
 * panel the server render emits closed.
 *
 * @param range Range to report on.
 * @returns A sentence describing it, or that it cannot be applied.
 */
export function dateRangeTouched(range: DateRange): string {
  return isValidDateRange(range)
    ? `${range.from} → ${range.to}`
    : "incomplete — Apply stays disabled"
}

/**
 * {@link dateRangeTouched}'s counterpart for a `withTime` range: delegates to `isValidDateTimeRange`,
 * the function the picker's own Apply button gates on in that mode, for the reason given on
 * {@link dateRangeTouched} itself.
 *
 * @param range Timed range to report on.
 * @returns A sentence describing it, or that it cannot be applied.
 */
export function dateTimeRangeTouched(range: DateTimeRange): string {
  return isValidDateTimeRange(range)
    ? `${range.from} → ${range.to}`
    : "incomplete — Apply stays disabled"
}

/**
 * The note for one preset option, computed rather than typed out.
 *
 * The picker's trigger shows the range it was handed and its panel highlights `selectedPreset`, so a
 * hardcoded range in the card could disagree with both. Asking `rangeForPreset` for the numbers the
 * button would produce keeps the note honest, and a broken preset fails in the browser rather than
 * hiding behind copy.
 *
 * `custom` carries no maths of its own — it validates and returns the range it is given — so it is
 * asked with the card's seed range. That is also why the option is labelled as a draft: a press on
 * it opens the fields rather than committing anything.
 */
function presetNote(preset: DateRangePreset): string {
  const range = preset === "custom"
    ? rangeForPreset("custom", { now: fixedNow, timeZone: fixedZone, custom: fixedToday })
    : rangeForPreset(preset, { now: fixedNow, timeZone: fixedZone })

  return `${range.from} … ${range.to}`
}

/**
 * The string combobox, plus the selection reported back.
 *
 * An empty query keeps every item and a query matching nothing renders `emptyMessage` — the function
 * form here, which is how the card says which query it was. `matchesQuery` folds case and
 * diacritics, so `"sao"` finds `"São Paulo"`; that rule is unit-tested in `ui/combobox.test.tsx`,
 * and this card drives it with a real list.
 */
function CoinCombobox({ lockable = false }: { lockable?: boolean }) {
  const disabled = useSignal(lockable)
  const coin = useSignal<string | null>("BTC")
  const query = useSignal("")

  return (
    <Stack gap="sm">
      <Combobox
        items={coins}
        value={coin.value}
        onChange={(next) => coin.value = next}
        onQueryChange={(next) => query.value = next}
        disabled={disabled.value}
        start={<IconWallet class="size-4" />}
        id={lockable ? "guide-combobox-disabled" : "guide-combobox-coin"}
        ariaLabel={lockable ? "Settlement coin" : "Coin"}
        placeholder="Select a coin…"
        emptyMessage={(text) => `No coin matches “${text}”`}
      />
      {lockable && (
        <Checkbox
          checked={disabled.value}
          onChange={(event) => {
            disabled.value = event.currentTarget.checked
            if (disabled.value) query.value = ""
          }}
        >
          Disable the field
        </Checkbox>
      )}
      <Note e2e="controlled-value">{comboboxStatusLabel(coin.value, query.value)}</Note>
    </Stack>
  )
}

/**
 * The object combobox: `getLabel`, a disabled item, custom option markup and a code-only report.
 *
 * An object list is where the defaults stop being right — `String(item)` would render
 * `[object Object]` — so `getLabel` is the prop that makes `T` usable at all. Lisbon is
 * `isItemDisabled`, which renders `aria-disabled`: the arrow keys skip it, and neither a click nor
 * `Enter` chooses it.
 */
function CityCombobox() {
  const city = useSignal<City | null>(null)
  const query = useSignal("")

  const renderOption = (item: City, state: ComboboxOptionState) => (
    <span class="flex w-full items-center justify-between gap-2">
      <span>{cityLabel(item)}</span>
      <span class="font-mono text-xs text-placeholder">
        {item.code}
        {state.selected ? " ✓" : ""}
      </span>
    </span>
  )

  return (
    <Stack gap="sm">
      <Combobox
        items={cities}
        value={city.value}
        onChange={(next) => city.value = next}
        onQueryChange={(next) => query.value = next}
        getLabel={cityLabel}
        isItemDisabled={(item) => item.retired === true}
        renderOption={renderOption}
        id="guide-combobox-city"
        ariaLabel="City"
        placeholder="Search a city…"
        clearLabel="Clear the city"
        listboxClass="max-h-48!"
      />
      <Note e2e="controlled-value">
        {comboboxStatusLabel(city.value?.code ?? null, query.value)}
      </Note>
    </Stack>
  )
}

/**
 * The controlled-query variant, which is the shape a server-side search needs.
 *
 * With `query` in a prop, the draft belongs to the caller: `filter` becomes the caller's own
 * function and the text it filters by is the text the caller holds, so the component keeps no state
 * the caller cannot see.
 */
function ServerSearchCombobox() {
  const query = useSignal("")
  const coin = useSignal<string | null>(null)

  return (
    <Stack gap="sm">
      <Combobox
        items={coins}
        value={coin.value}
        onChange={(next) => coin.value = next}
        query={query.value}
        onQueryChange={(next) => query.value = next}
        filter={(items, text) => items.filter((item) => item.startsWith(text.toUpperCase()))}
        id="guide-combobox-server"
        ariaLabel="Coin, prefix search"
        placeholder="Type a ticker prefix…"
        emptyMessage="No ticker starts with that"
      />
      <Note e2e="controlled-value">
        controlled query: {query.value === "" ? "(empty)" : `"${query.value}"`} ·{" "}
        {comboboxStatusLabel(coin.value, "")}
      </Note>
    </Stack>
  )
}

/**
 * A list far longer than the popup, which is where the keyboard highlight can get lost.
 *
 * The popup is a `max-h-60` scroller — about six rows — and this list is 27 of them, so arrowing
 * down walks the highlight past the bottom edge. The component scrolls the list to follow it;
 * `pages/checks/ui.ts` drives that with real arrow presses, because no rendered string can show a
 * scroll position.
 */
function UtcOffsetCombobox() {
  const offset = useSignal<string | null>(null)

  return (
    <Stack gap="sm">
      <Combobox
        items={utcOffsets}
        value={offset.value}
        onChange={(next) => offset.value = next}
        id="guide-combobox-offset"
        ariaLabel="UTC offset"
        placeholder="Choose an offset…"
      />
      <Note>{comboboxStatusLabel(offset.value, "")}</Note>
    </Stack>
  )
}

/**
 * An empty list, and the moment its options turn up.
 *
 * Untouched, this field says nothing at all — no message on screen, and an empty live region for a
 * screen reader to find nothing in. Open it, or type in it, and "no matches" arrives inside that
 * region as an answer.
 *
 * The button waits rather than loading on the spot: pressing anything outside a combobox closes
 * it, so a delay is what lets the options land while the popup is open and empty, which is what a
 * slow network does and what `pages/checks/ui.ts` drives. `data-delay` carries the wait so the
 * check waits the same amount rather than keeping its own copy of the number.
 */
function LoadingCombobox() {
  const currency = useSignal<string | null>(null)
  const options = useSignal<readonly string[]>(noItemsYet)

  const load = () => {
    options.value = noItemsYet
    setTimeout(() => options.value = lateCurrencies, arrivalDelay)
  }

  return (
    <Stack gap="sm">
      <Combobox
        items={options.value}
        value={currency.value}
        onChange={(next) => currency.value = next}
        id="guide-combobox-empty"
        ariaLabel="Currency, options still loading"
        placeholder="Choose a currency…"
      />
      <Cluster gap="sm">
        <Button
          variant="outline"
          size="sm"
          data-e2e="combobox-load"
          data-delay={arrivalDelay}
          onClick={load}
        >
          Load options in {arrivalDelay / 1000} s
        </Button>
        <Note>
          {options.value.length === 0
            ? "no options yet"
            : `${options.value.length} options · ${comboboxStatusLabel(currency.value, "")}`}
        </Note>
      </Cluster>
    </Stack>
  )
}

/** How long the fetching card's pretend search takes to answer: long enough to be seen. */
const fetchDelay = 900

/**
 * A search that fetches its options per keystroke, and says so while it waits.
 *
 * Every keystroke empties the list and sets `loading` until the pretend request answers, which is
 * the shape of a real server search: for the length of each fetch the field holds no options, and
 * without `loading` it would say "No matches" and take it back a moment later. With it, the region
 * says the caller's loading message, and then the count or — for a query nothing starts with — the
 * English default "No matches", as a change to that same region. `pages/checks/ui.ts` records
 * every text that region passes through while a query is fetched.
 */
function FetchingCombobox() {
  const query = useSignal("")
  const coin = useSignal<string | null>(null)
  const options = useSignal<readonly string[]>(coins)
  const loading = useSignal(false)
  // Every call the field makes, on the wrapper's `data-query-calls`, so a check can tell a call that
  // changed nothing from no call without a line of developer wording on the card.
  const calls = useSignal(0)
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(pending.current), [])

  const search = (text: string) => {
    calls.value++
    query.value = text
    clearTimeout(pending.current)
    options.value = noItemsYet
    loading.value = true
    pending.current = setTimeout(() => {
      options.value = coins.filter((item) => item.startsWith(text.trim().toUpperCase()))
      loading.value = false
    }, fetchDelay)
  }

  return (
    <Stack gap="sm" data-e2e="combobox-fetch-card" data-query-calls={calls.value}>
      <Combobox
        items={options.value}
        value={coin.value}
        onChange={(next) => coin.value = next}
        query={query.value}
        onQueryChange={search}
        filter={(items) => [...items]}
        loading={loading.value}
        loadingMessage="Searching tickers…"
        id="guide-combobox-fetch"
        ariaLabel="Coin, fetched per keystroke"
        placeholder="Type a ticker prefix…"
      />
      <Note e2e="combobox-fetch">
        {loading.value ? "fetching…" : `${options.value.length} options`} ·{" "}
        {comboboxStatusLabel(coin.value, query.value)}
      </Note>
    </Stack>
  )
}

/**
 * The live region, and what typing puts into it.
 *
 * Every other field on this card is driven by a check that opens it, so none of them is still
 * untouched by the time the region is worth looking at. This one exists to be read first and then
 * typed in, and `pages/checks/ui.ts` drives nothing else on it.
 *
 * Both strings are the caller's rather than the component's defaults, so a check that found the
 * English wording would be reading a hard-coded string somewhere instead of the prop it is about.
 * The count is visually hidden, so the only visible sign of it is the report below the field.
 */
function AnnouncingCombobox() {
  const coin = useSignal<string | null>(null)
  const query = useSignal("")

  return (
    <Stack gap="sm">
      <Combobox
        items={coins}
        value={coin.value}
        onChange={(next) => coin.value = next}
        onQueryChange={(next) => query.value = next}
        id="guide-combobox-announce"
        ariaLabel="Coin, with the count announced"
        placeholder="Type to narrow the list…"
        emptyMessage="No coin left"
        countMessage={(count) => count === 1 ? "1 coin left" : `${count} coins left`}
      />
      <Note e2e="controlled-value">{comboboxStatusLabel(coin.value, query.value)}</Note>
    </Stack>
  )
}

/** A spending category: a parent leads its group, a child names its parent. */
interface DemoCategory {
  name: string
  parent?: string
  aliases?: readonly string[]
}

/** Parents with their children, then two categories with no parent, under "Other". */
const demoCategories: readonly DemoCategory[] = [
  { name: "Home", aliases: ["housing"] },
  { name: "Rent", parent: "Home", aliases: ["mortgage"] },
  { name: "Utilities", parent: "Home", aliases: ["electricity", "water", "gas bill"] },
  { name: "Food" },
  { name: "Groceries", parent: "Food", aliases: ["supermarket"] },
  { name: "Eating out", parent: "Food", aliases: ["restaurant", "cafe", "dining"] },
  { name: "Health" },
  { name: "Doctor", parent: "Health", aliases: ["clinic", "medical"] },
  { name: "Pharmacy", parent: "Health", aliases: ["medicine"] },
  { name: "Gifts", aliases: ["presents", "birthday"] },
  { name: "Charity", aliases: ["donation"] },
]

/** The group of a category without a parent or children: no lead, so a muted heading names it. */
const otherGroup: ComboboxGroup = { id: "other", label: "Other" }

/** How long the demo's "server" takes to create a category, so the spinner shows. */
const CREATE_MS = 800

/**
 * Categories in parent groups, found by alias, with a "Create" row. A parent is its group's first
 * row and stays choosable; "Other" has no parent, so a heading that is not an option names it. A
 * new category takes {@link CREATE_MS} to "save"; ticking the box makes the next save fail.
 */
function CategoryCombobox() {
  const disabled = useSignal(false)
  const items = useSignal<readonly DemoCategory[]>(demoCategories)
  const category = useSignal<DemoCategory | null>(demoCategories[5])
  const failNext = useSignal(false)
  const created = useSignal("")

  const groupOf = (item: DemoCategory): ComboboxGroup => {
    const parent = item.parent ??
      (items.value.some((other) => other.parent === item.name) ? item.name : undefined)
    return parent === undefined ? otherGroup : { id: parent, label: parent }
  }

  const create = async (name: string): Promise<DemoCategory> => {
    await new Promise((done) => setTimeout(done, CREATE_MS))
    if (failNext.value) {
      failNext.value = false
      throw new Error("The demo refused it")
    }
    const made: DemoCategory = { name }
    items.value = [...items.value, made]
    created.value = name
    return made
  }

  return (
    <Stack gap="sm">
      <Field id="guide-combobox-category" label="Category">
        <Combobox
          items={items.value}
          value={category.value}
          disabled={disabled.value}
          onChange={(next) => category.value = next}
          getLabel={(item) => item.name}
          aliasesOf={(item) => item.aliases ?? []}
          groupOf={groupOf}
          isGroupLead={(item) => item.parent === undefined && groupOf(item) !== otherGroup}
          onCreate={create}
          placeholder="Search or create a category…"
        />
      </Field>
      <Checkbox
        checked={failNext.value}
        onChange={(event) => failNext.value = event.currentTarget.checked}
      >
        Make the next create fail
      </Checkbox>
      <Checkbox
        checked={disabled.value}
        onChange={(event) => disabled.value = event.currentTarget.checked}
      >
        Disable category
      </Checkbox>
      <Note e2e="controlled-value">
        category: {category.value?.name ?? "(none)"}
        {created.value === "" ? "" : `, created: ${created.value}`}
      </Note>
      <Note>
        Try “out eat”, “eatng out”, “restaurant” or “щге уфештп”, then “Gym” and Enter.
      </Note>
    </Stack>
  )
}

/**
 * Every combobox on the card: strings, grouped categories with Create, objects, a controlled query, a long list, an empty one, one
 * whose screen-reader count uses the caller's own words, and one that fetches per keystroke.
 */
function ComboboxDemo() {
  return (
    <Grid minColumnWidth="md" gap="lg">
      <Variant title="Strings">
        <CoinCombobox />
      </Variant>
      <Variant title="Disabled field">
        <CoinCombobox lockable />
      </Variant>
      <Variant title="Groups, aliases and Create">
        <CategoryCombobox />
      </Variant>
      <Variant title="Objects, one disabled option">
        <CityCombobox />
      </Variant>
      <Variant title="Your own search">
        <ServerSearchCombobox />
      </Variant>
      <Variant title="A long list">
        <UtcOffsetCombobox />
      </Variant>
      <Variant title="Options still loading">
        <LoadingCombobox />
      </Variant>
      <Variant title="A spoken count in your words">
        <AnnouncingCombobox />
      </Variant>
      <Variant title="Fetched per keystroke">
        <FetchingCombobox />
      </Variant>
    </Grid>
  )
}

/** Tags a task already uses elsewhere: what the tag field suggests. */
const usedTags = ["work", "home", "errand", "waiting", "someday", "wishlist"]

/**
 * The tag field inside `Field`, with suggestions and the tags it holds reported back, and a disabled
 * one. Typing, picking, removing and the focus that returns to the field afterwards are driven in a
 * browser by `pages/checks/ui.ts`.
 */
function TagInputDemo() {
  const tags = useSignal<string[]>(["work"])

  return (
    <Grid minColumnWidth="md" gap="lg">
      <Variant title="In a Field, with suggestions">
        <Stack gap="sm">
          <Field id="guide-tag-input" label="Tags" hint="Enter or a comma adds a tag.">
            <TagInput
              value={tags.value}
              onChange={(next) => tags.value = next}
              suggestions={usedTags}
            />
          </Field>
          <Note e2e="controlled-value">tags: {tags.value.join(", ") || "(none)"}</Note>
          <Note>
            Backspace in the empty field removes the last tag. A Backspace held down clears the
            typed text and stops there.
          </Note>
        </Stack>
      </Variant>
      <Variant title="Disabled">
        <Field id="guide-tag-input-disabled" label="Tags" disabled>
          <TagInput value={["work", "phone"]} onChange={() => {}} disabled />
        </Field>
      </Variant>
    </Grid>
  )
}

/**
 * Six labelled switch rows: plain, described and required, and the read-only, disabled and failing
 * shapes. The card's report is the caller's own state after `onChange`, which is the whole
 * contract.
 */
function ToggleFieldDemo() {
  const archived = useSignal(false)
  const adminOnly = useSignal(true)
  const notifications = useSignal(true)

  return (
    <Stack gap="lg">
      <Grid minColumnWidth="md" gap="lg">
        <ToggleField
          id="guide-toggle-archived"
          label="Show archived"
          value={archived.value}
          onChange={(next) => archived.value = next}
        />
        <ToggleField
          id="guide-toggle-admin"
          label="Administrators only"
          value={adminOnly.value}
          onChange={(next) => adminOnly.value = next}
          description="Hides the row from everyone without the administrator role."
          required
        />
        <ToggleField
          id="guide-toggle-notifications"
          label="Notifications"
          value={notifications.value}
          onChange={(next) => notifications.value = next}
          description="Send an email when a run fails."
        />
        <ToggleField
          id="guide-toggle-readonly"
          label="Read-only setting"
          value={false}
          onChange={() => {}}
          description="The caller ignores the change, so the switch stays off."
        />
        <ToggleField
          id="guide-toggle-locked"
          label="Locked setting"
          value={false}
          onChange={() => {}}
          description="Disabled: the label dims with the switch."
          disabled
        />
        <ToggleField
          id="guide-toggle-error"
          label="Two-factor authentication"
          value={false}
          onChange={() => {}}
          error="Your role cannot change this setting."
        />
      </Grid>
      <Note e2e="controlled-value">
        archived: {archived.value ? "on" : "off"} · admin only: {adminOnly.value ? "on" : "off"}
        {" "}
        · notifications: {notifications.value ? "on" : "off"}
      </Note>
    </Stack>
  )
}

/**
 * `FileInput` in six shapes: image-only and size-limited, disabled, nested inside a `Field`, capped
 * at one file, as a button that keeps no list, and posting through a plain `<form>`.
 *
 * What a caller reads — `onFiles` and `onReject` — is echoed under the first and second pickers.
 * Every drop zone sits in a `Field`, which renders the label and the hint; `FileInput`'s own `hint`
 * and `error` are deprecated, and its `label` is the button's text.
 *
 * The single-file picker has no `multiple`, so a second file is refused with reason `"too-many"`;
 * it also accepts PNG only, which `pages/checks/ui.ts` uses to prove a wrong-type refusal leaves a
 * file already chosen in place. The last picker's `<form>` has no `onSubmit`: it is the plain
 * multipart post, which the checks prove against the `form-demo/` static page.
 *
 * The unmount button (`data-e2e="file-input-toggle-mount"`) is scaffolding, not a `FileInput` prop:
 * the catalogue never unmounts a card on its own, so proving preview URLs are revoked on unmount
 * needs a real Preact unmount, and this button gives the check one without leaving the page.
 */
function FileInputDemo() {
  const chosen = useSignal<string[]>([])
  const refused = useSignal<string[]>([])
  const mounted = useSignal(true)
  const singleRefused = useSignal<string[]>([])
  const buttonChosen = useSignal<string[]>([])
  const buttonRefused = useSignal<string[]>([])
  const formCalls = useSignal(0)
  const formFiles = useSignal<string[]>([])

  return (
    <Stack gap="lg">
      <Grid minColumnWidth="md" gap="lg">
        <Variant title="Images only, up to 2 MB">
          {mounted.value && (
            <Field id="guide-file-input" label="Attachments" hint="PNG or JPEG, up to 2 MB each">
              <FileInput
                id="guide-file-input"
                accept="image/png,image/jpeg"
                maxSize={2 * 1024 * 1024}
                multiple
                onFiles={(files) =>
                  chosen.value = files.map((f) =>
                    f.name
                  )}
                onReject={(reasons) =>
                  refused.value = reasons.map((r) => `${r.file.name} (${r.reason})`)}
              />
            </Field>
          )}
          <Note e2e="file-input-chosen">
            chosen: {chosen.value.length === 0 ? "none" : chosen.value.join(", ")}
          </Note>
          <Note e2e="file-input-refused">
            refused: {refused.value.length === 0 ? "none" : refused.value.join(", ")}
          </Note>
          <Cluster>
            <Button
              variant="outline"
              size="sm"
              data-e2e="file-input-toggle-mount"
              onClick={() => mounted.value = !mounted.value}
            >
              {mounted.value ? "Unmount" : "Remount"} this picker
            </Button>
          </Cluster>
        </Variant>
        <Variant title="One file, PNG only">
          <Field id="guide-file-input-single" label="Attachment">
            <FileInput
              id="guide-file-input-single"
              accept="image/png"
              labels={{ tooMany: (name) => `${name}: un seul fichier est autorisé` }}
              onReject={(reasons) =>
                singleRefused.value = reasons.map((r) => `${r.file.name} (${r.reason})`)}
            />
          </Field>
          <Note e2e="file-input-single-refused">
            refused: {singleRefused.value.length === 0 ? "none" : singleRefused.value.join(", ")}
          </Note>
        </Variant>
        <Variant
          title={
            <>
              Inside a <code>Field</code>
            </>
          }
        >
          <Field
            id="guide-file-input-field"
            label="Attachments"
            hint="Up to 2 MB each"
          >
            <FileInput id="guide-file-input-field" />
          </Field>
        </Variant>
        <Variant title="Disabled">
          <Field id="guide-file-input-disabled" label="Attachments" disabled>
            <FileInput id="guide-file-input-disabled" disabled />
          </Field>
        </Variant>
        <Variant title="As a button, keeping no list">
          <Cluster>
            <FileInput
              id="guide-file-input-button"
              appearance="button"
              label="Attach files"
              accept="image/png,image/jpeg,application/pdf"
              maxSize={2 * 1024 * 1024}
              multiple
              onFiles={(files) => buttonChosen.value = files.map((f) => f.name)}
              onReject={(reasons) =>
                buttonRefused.value = reasons.map((r) => `${r.file.name} (${r.reason})`)}
            />
          </Cluster>
          <Note e2e="file-input-button-chosen">
            last choice: {buttonChosen.value.length === 0 ? "none" : buttonChosen.value.join(", ")}
          </Note>
          <Note e2e="file-input-button-refused">
            refused: {buttonRefused.value.length === 0 ? "none" : buttonRefused.value.join(", ")}
          </Note>
        </Variant>
      </Grid>
      <Variant title="A plain form post">
        <form action="form-demo/" method="post" encType="multipart/form-data">
          <Stack gap="sm">
            <Field id="guide-file-input-form" label="Attachment">
              <FileInput
                id="guide-file-input-form"
                name="attachment"
                accept="image/png,application/pdf"
                onFiles={(files) => {
                  formCalls.value = formCalls.peek() + 1
                  formFiles.value = files.map((f) => f.name)
                }}
              />
            </Field>
            <Note e2e="file-input-form-onfiles">
              calls: {formCalls.value}, files:{" "}
              {formFiles.value.length === 0 ? "none" : formFiles.value.join(", ")}
            </Note>
            <Cluster>
              <Button type="submit" variant="outline">Send</Button>
            </Cluster>
          </Stack>
        </form>
      </Variant>
    </Stack>
  )
}

/**
 * The picker with a real range and a highlighted preset, every label spelled out.
 *
 * The three pickers' wrappers use `space-y-3` rather than `Stack`. Only the `withTime` picker's
 * check in `pages/checks/ui.ts` needs the class: it finds that picker's status line through
 * `closest("div.space-y-3")`. The other two keep it so the three columns are spaced alike.
 */
function DateRangePickerDemo() {
  const range = useSignal<DateRange | null>(fixedToday)
  const preset = useSignal<DateRangePreset>("last-7-days")

  return (
    <div class="space-y-3">
      <DateRangePicker
        range={range.value}
        onChange={(next, chosen) => {
          range.value = next
          preset.value = chosen
        }}
        timeZone={fixedZone}
        now={fixedNow}
        presets={datePresetOptions}
        labels={dateLabels}
        selectedPreset={preset.value}
        dataE2E="guide-date-range"
      />
      <Note e2e="controlled-preset">preset: {preset.value}</Note>
      <Note e2e="controlled-value">
        range:{" "}
        <span class="whitespace-nowrap">
          {range.value === null ? "none" : dateRangeTouched(range.value)}
        </span>
      </Note>
    </div>
  )
}

/**
 * The picker with nothing chosen and only `placeholder` passed, so every other label in its panel
 * is the component's English default; the card above passes all six, so the two render both paths.
 */
function DateRangePickerEmptyDemo() {
  const range = useSignal<DateRange | null>(null)

  return (
    <div class="space-y-3">
      <DateRangePicker
        range={range.value}
        onChange={(next) => range.value = next}
        timeZone={fixedZone}
        now={fixedNow}
        presets={[
          { preset: "today", label: "Today" },
          { preset: "yesterday", label: "Yesterday" },
          { preset: "custom", label: "Custom…" },
        ]}
        labels={{ placeholder: "All time" }}
        dataE2E="guide-date-range-empty"
      />
      <Note e2e="controlled-value">
        range:{" "}
        <span class="whitespace-nowrap">
          {range.value === null ? "none" : dateRangeTouched(range.value)}
        </span>
      </Note>
    </div>
  )
}

/** The stepper demos' clock: Wednesday 4 November 2026, in Paris. */
const stepperNow = new Date("2026-11-04T10:00:00Z")

/**
 * One `PeriodStepper` showing a period and the range it hands back, for the browser checks.
 *
 * It names the period in the guide's own language, the stepper's default. Not `en-GB`: Deno 2.9
 * names a week inside one month "1–7 Nov 2026" there and Chromium 155 "1 – 7 Nov 2026", so the
 * served card and the hydrated one would read differently.
 */
function PeriodStepperExample(
  { start, firstWeekday, currentHotkey, singleKeys, align, title, e2e }: {
    start: Period
    firstWeekday?: number
    currentHotkey?: string
    singleKeys?: boolean
    align?: PeriodStepperAlign
    /** Given, the stepper sits at the end of a row that starts with this title, as in a header. */
    title?: string
    e2e: string
  },
) {
  const period = useSignal(start)
  const stepper = (
    <PeriodStepper
      period={period.value}
      onChange={(next) => period.value = next}
      now={stepperNow}
      timeZone={fixedZone}
      options={{ firstWeekday }}
      currentHotkey={currentHotkey}
      singleKeys={singleKeys}
      align={align}
    />
  )
  return (
    <div class="space-y-2" data-e2e={e2e}>
      {title
        ? (
          <div class="flex flex-wrap items-center justify-end gap-3" data-e2e={`${e2e}-row`}>
            {/* It grows into the room the stepper leaves, as `PageHeader`'s title column does. */}
            <span
              class="min-w-0 grow truncate text-xl font-semibold text-foreground"
              data-e2e={`${e2e}-title`}
            >
              {title}
            </span>
            {stepper}
          </div>
        )
        : stepper}
      <Note e2e={`${e2e}-value`}>
        period: <span class="whitespace-nowrap">{period.value.from} … {period.value.to}</span>
      </Note>
    </div>
  )
}

/**
 * Months, opened on October while today is in November, so "This month" shows after the name; `]`
 * or › brings November back and the button hides, keeping its width. Its return key is `m` here,
 * because this page already gives `t` to the theme toggle. Then weeks that start on Sunday, opened
 * on the current week, with `singleKeys` off: two steppers on one screen cannot both own `[` and
 * `]`. Last, months with `align="end"` at the end of a header-like row, opened on the current
 * month: the hidden button keeps its width before the arrows, so the name ends the row. Its keys
 * are off too.
 */
function PeriodStepperDemo() {
  return (
    <Stack>
      <Variant title="Months, one month back">
        <PeriodStepperExample
          start={periodOf(PeriodUnit.Month, "2026-10-01", {})}
          currentHotkey="m"
          e2e="guide-period-month"
        />
      </Variant>
      <Variant title="Weeks from Sunday, keys off">
        <PeriodStepperExample
          start={periodOf(PeriodUnit.Week, "2026-11-04", { firstWeekday: 7 })}
          firstWeekday={7}
          singleKeys={false}
          e2e="guide-period-week"
        />
      </Variant>
      <Variant title="In a page header, aligned to the end">
        <PeriodStepperExample
          start={periodOf(PeriodUnit.Month, "2026-11-01", {})}
          singleKeys={false}
          align="end"
          title="Expenses"
          e2e="guide-period-header"
        />
      </Variant>
    </Stack>
  )
}

/**
 * One `NumberStepper` beside its visible label, with the value and how many times `onChange` fired,
 * so the browser checks see that an edge reports nothing.
 */
function NumberStepperExample(
  { start, title, e2e, ...props }: {
    start: number
    title: string
    e2e: string
    max: number
    largeStep?: number
    min?: number
    zeroLabel?: string
    locale?: string
    disabled?: boolean
  },
) {
  const value = useSignal(start)
  const changes = useSignal(0)
  return (
    <div class="space-y-2" data-e2e={e2e}>
      <Cluster gap="sm">
        <span id={`${e2e}-label`} class="text-sm font-medium text-foreground">{title}</span>
        <NumberStepper
          {...props}
          value={value.value}
          aria-labelledby={`${e2e}-label`}
          onChange={(next) => {
            value.value = next
            changes.value += 1
          }}
        />
      </Cluster>
      <Note e2e={`${e2e}-value`}>value: {value.value}, changes: {changes.value}</Note>
    </div>
  )
}

/**
 * 0 to 10 with 0 shown as "Off"; 0 to 20 in a right-to-left page with Arabic digits, where
 * ArrowLeft adds and PageUp takes the default large step of 2; and the control disabled, as while
 * offline.
 */
function NumberStepperDemo() {
  return (
    <Stack>
      <Variant title="0 to 10, 0 reads Off, PageUp adds 5">
        <NumberStepperExample
          start={3}
          max={10}
          largeStep={5}
          zeroLabel="Off"
          title="Reminders a day"
          e2e="guide-number"
        />
      </Variant>
      <Variant title="Right to left, Arabic digits, 0 to 20">
        <div dir="rtl" lang="ar">
          <NumberStepperExample
            start={2}
            max={20}
            zeroLabel="إيقاف"
            locale="ar-EG"
            title="التذكيرات في اليوم"
            e2e="guide-number-rtl"
          />
        </div>
      </Variant>
      <Variant title="Disabled">
        <NumberStepperExample
          start={4}
          max={10}
          disabled
          title="Reminders a day"
          e2e="guide-number-off"
        />
      </Variant>
    </Stack>
  )
}

/**
 * The two week presets with weeks that start on Sunday (`firstWeekday={7}`). `fixedNow` is a Sunday,
 * so "This week" is 15 to 21 February here, where a Monday-start week would be 9 to 15 February.
 */
function DateRangePickerWeekDemo() {
  const range = useSignal<DateRange | null>(null)
  const preset = useSignal<DateRangePreset | undefined>(undefined)

  return (
    <div class="space-y-3">
      <DateRangePicker
        range={range.value}
        onChange={(next, chosen) => {
          range.value = next
          preset.value = chosen
        }}
        timeZone={fixedZone}
        now={fixedNow}
        firstWeekday={7}
        presets={weekPresetOptions}
        selectedPreset={preset.value}
        labels={{ placeholder: "Any week" }}
        dataE2E="guide-date-range-week"
      />
      <Note e2e="week-value">
        range:{" "}
        <span class="whitespace-nowrap">
          {range.value === null ? "none" : `${range.value.from} … ${range.value.to}`}
        </span>
      </Note>
    </div>
  )
}

/**
 * The picker with `withTime` on: From and To are `datetime-local` fields, and the panel also offers
 * the two presets that only make sense with a time of day, `"last-hour"` and `"last-24-hours"`.
 * `now` is injected, so the two sub-day presets resolve to the same numbers at every build.
 *
 * The second readout prints the exact instants `onChange` handed back. Paris puts its clocks
 * back on 2026-10-25, so a time typed between 02:00 and 02:59 that day makes the field ask which of
 * the two it means, and the readout shows the answer as the UTC instant.
 */
function DateRangePickerWithTimeDemo() {
  const range = useSignal<ExactDateTimeRange | null>(null)

  return (
    <div class="space-y-3">
      <DateRangePicker
        withTime
        range={range.value}
        onChange={(next) => range.value = next}
        timeZone={fixedZone}
        now={fixedNow}
        dataE2E="guide-date-range-time"
      />
      <Note e2e="controlled-value">
        range:{" "}
        <span class="whitespace-nowrap">
          {range.value === null ? "none" : dateTimeRangeTouched(range.value)}
        </span>
      </Note>
      <Note e2e="controlled-instants">
        instants:{" "}
        <span class="whitespace-nowrap">
          {range.value === null ? "none" : `${range.value.fromInstant} → ${range.value.toInstant}`}
        </span>
      </Note>
      <Note>
        Try 2026-10-25 02:30: the clocks in Paris go back that night, so the field asks which 02:30
        you mean.
      </Note>
    </div>
  )
}

/**
 * `keyshortcuts`: the trigger shows D, which the app binds elsewhere, and binds nothing itself. The
 * long range shows that the text truncates while the hint and the arrow stay visible.
 */
function DateRangePickerShownKeyDemo() {
  const range = useSignal<DateRange | null>(fixedToday)
  return (
    <div class="max-w-64 space-y-3">
      <DateRangePicker
        range={range.value}
        onChange={(next) => range.value = next}
        timeZone={fixedZone}
        now={fixedNow}
        presets={datePresetOptions}
        formatRange={({ from, to }) => `From the morning of ${from} to the evening of ${to}`}
        keyshortcuts={["d"]}
        dataE2E="guide-date-range-shown-key"
      />
      <Note>The app binds D, so pressing it here does nothing.</Note>
    </div>
  )
}

/** The pickers side by side: a chosen range, nothing chosen, `withTime` and a shown key. */
function DateRangePickersDemo() {
  return (
    <Stack gap="lg">
      <Grid minColumnWidth="sm" gap="lg">
        <Variant title="Presets">
          <DateRangePickerDemo />
        </Variant>
        <Variant title="Nothing chosen">
          <DateRangePickerEmptyDemo />
        </Variant>
        <Variant
          title={
            <>
              <code>withTime</code>
            </>
          }
        >
          <DateRangePickerWithTimeDemo />
        </Variant>
        <Variant title="Weeks from Sunday">
          <DateRangePickerWeekDemo />
        </Variant>
        <Variant title="A key the app binds">
          <DateRangePickerShownKeyDemo />
        </Variant>
      </Grid>
      <Stack gap="xs">
        <Note>
          The first picker's presets, resolved against a fixed{" "}
          <code class="whitespace-nowrap">now</code> so every build prints the same dates:
        </Note>
        <ul class="text-xs text-muted">
          {datePresetOptions.map((option) => (
            <li key={option.preset}>
              {option.label}: <span class="whitespace-nowrap">{presetNote(option.preset)}</span>
            </li>
          ))}
        </ul>
      </Stack>
    </Stack>
  )
}

export const inputDemos = {
  ToggleSwitch: {
    summary:
      "Changes apply immediately, and the track uses the strong border colour when off and the selected fill when on.",
    wide: false,
    props: [
      { name: "value", type: "boolean", description: "Whether the switch is on." },
      {
        name: "onChange / onToggle",
        type: "(value: boolean) => void",
        description: "Called with the value a press asks for; the caller stores it. " +
          "`onToggle` is its deprecated name.",
      },
      {
        name: "ariaLabel / label",
        type: "string",
        description: "The switch's accessible name. `label` is its deprecated name.",
      },
      { name: "disabled", type: "boolean", default: "false", description: "Greys it out." },
      {
        name: "aria-invalid",
        type: "boolean",
        description: "Marks the switch invalid; `Field` sets it while it carries an error.",
      },
      {
        name: "name",
        type: "string",
        description: "Form field name: posts `on` while the switch is on and enabled, " +
          "nothing otherwise, like a checkbox.",
      },
    ],
    snippet: `<ToggleSwitch
  value={archived.value}
  onChange={(next) => archived.value = next}
  ariaLabel="Show archived"
/>`,
    render: () => <ToggleSwitchDemo />,
  },
  Slider: {
    summary:
      "A labelled range slider on the native range input: the value printed beside the label, a graphite fill up to the thumb, and up to two marks.",
    wide: false,
    props: [
      { name: "label", type: "string", description: "The visible label, which names the input." },
      { name: "value", type: "number", description: "The current value; the caller stores it." },
      {
        name: "min / max / step",
        type: "number",
        default: "0 / 100 / 1",
        description: "The range and the step between values.",
      },
      {
        name: "onInput",
        type: "(value: number) => void",
        description: "Called with the new value on every move, by pointer or keyboard.",
      },
      {
        name: "format",
        type: "(value: number) => string",
        default: "String",
        description: "How the value prints beside the label.",
      },
      {
        name: "valueText",
        type: "(value: number) => string",
        default: "format",
        description: "What a screen reader announces, as `aria-valuetext`.",
      },
      {
        name: "marks",
        type: "{ value, label }[]",
        description: "Up to two labelled ticks under the track.",
      },
      { name: "hint", type: "string", description: "One line under the slider, read with it." },
    ],
    snippet: `<Slider
  label="Yearly rate"
  value={rate.value}
  min={0}
  max={10}
  step={0.5}
  onInput={(next) => rate.value = next}
  format={(value) => \`\${value.toFixed(1)}%\`}
  valueText={(value) => \`\${value.toFixed(1)} percent a year\`}
  marks={[{ value: 2, label: "Inflation target" }]}
/>`,
    render: () => <SliderDemo />,
  },
  LanguagePicker: {
    summary:
      "Every language by its own name: a list for an app's settings, or plain links that work without JavaScript, in a row for a website's footer or behind a globe menu for its header.",
    wide: false,
    props: [
      {
        name: "languages / current",
        type: "string[] / string | null",
        description:
          "The tags offered, in order, and the one in use; `null` follows the device (`automatic`).",
      },
      {
        name: "mode",
        type: `"list" | "links" | "menu"`,
        default: `"list"`,
        description:
          '`list` is a listbox: one tab stop, the arrow keys move focus only, Enter or Space chooses. `links` is a `<nav>` of `<a href hreflang lang>`. `menu` puts those links behind a globe `Dropdown` named "Language: <name>", showing the name from `xl`.',
      },
      {
        name: "onSelect / href",
        type: "(tag | null) => void / (tag) => string",
        description:
          "What a choice does: the list calls `onSelect`; each link, in `links` and `menu`, goes to `href(tag)`.",
      },
      {
        name: "automatic",
        type: "string",
        description:
          'The device\'s language. Given, the list starts with "Automatic: <language>, like this device", chosen when `current` is `null`.',
      },
      {
        name: "pending / unavailable / failed",
        type: "string | null / string[] / string",
        description:
          "The language loading (a spinner, read aloud), the ones that cannot load offline (disabled), and one that failed (an error under the list).",
      },
      {
        name: "labels",
        type: "{ label?, automatic?, loading?, error?, offline? }",
        description: "The words; each language's own name always comes from `Intl.DisplayNames`.",
      },
      {
        name: "labelledBy",
        type: "string",
        description:
          "The id of the element that names the group, such as a dialog's title, in place of `labels.label`.",
      },
    ],
    snippet: `<LanguagePicker
  languages={["en", "de", "es", "pt-BR", "ru", "ar"]}
  current={language}
  automatic={navigator.language}
  pending={loading}
  onSelect={(tag) => switchLanguage(tag)}
/>

<LanguagePicker
  mode="links"
  languages={["en", "de", "ar"]}
  current="en"
  href={(tag) => \`/\${tag}/\`}
/>

<LanguagePicker
  mode="menu"
  languages={["en", "de", "zh-CN", "ar"]}
  current="en"
  href={(tag) => \`/\${tag}/\`}
/>`,
    render: () => <LanguagePickerDemo />,
  },
  LanguageDialog: {
    summary:
      "The language list in a dialog: a choice applies at once and the dialog stays open in the new language, with focus on the chosen row.",
    wide: false,
    props: [
      {
        name: "open / onClose",
        type: "boolean / () => void",
        description: "On screen, and closed by Done, Escape, the close control or the backdrop.",
      },
      {
        name: "languages / current / onSelect",
        type: "string[] / string | null / (tag | null) => void",
        description: "As on `LanguagePicker`'s list.",
      },
      {
        name: "automatic / pending / unavailable / failed",
        type: "string / string | null / string[] / string",
        description:
          "As on `LanguagePicker`: the device's language, and the loading, offline and error states.",
      },
      {
        name: "labels / pickerLabels",
        type: "{ title?, description?, done?, closeLabel? } / LanguagePickerLabels",
        description: "The dialog's words, and the list's.",
      },
    ],
    snippet: `<LanguageDialog
  open={open}
  onClose={() => setOpen(false)}
  languages={["en", "de", "es", "pt-BR", "ru", "ar"]}
  current={language}
  automatic={navigator.language}
  pending={loading}
  onSelect={(tag) => switchLanguage(tag)}
/>`,
    render: () => <LanguageDialogDemo />,
  },
  LanguageButton: {
    summary:
      "A globe and the language in use, named in itself, that opens `LanguageDialog`: the language switch of a signed-out header.",
    wide: false,
    props: [
      {
        name: "languages / current / onSelect",
        type: "string[] / string | null / (tag | null) => void",
        description:
          "As on `LanguageDialog`. The button shows `current`, or `automatic` while it follows the device.",
      },
      {
        name: "automatic / pending / unavailable / failed",
        type: "string / string | null / string[] / string",
        description: "Passed to the dialog, as on `LanguagePicker`.",
      },
      {
        name: "labels / pickerLabels",
        type: "{ title?, description?, done?, closeLabel? } / LanguagePickerLabels",
        description:
          "The dialog's words and the list's. `title` is also read aloud before the language's name.",
      },
      {
        name: "buttonDataE2E",
        type: "string",
        default: `"language-button"`,
        description: "`data-e2e` on the button; `dataE2E` stays the dialog's.",
      },
    ],
    snippet: `<LanguageButton
  languages={["en", "de", "es", "pt-BR", "ru", "ar"]}
  current={language}
  automatic={navigator.language}
  pending={loading}
  onSelect={(tag) => switchLanguage(tag)}
/>`,
    render: () => <LanguageButtonDemo />,
  },
  OnOffButtons: {
    summary:
      "A two-button ON/OFF filter that can also start with neither half chosen, with optional counts.",
    wide: false,
    props: [
      {
        name: "value",
        type: "boolean | undefined",
        description: "The chosen half; `undefined` chooses neither.",
      },
      {
        name: "onChange / onSwitch",
        type: "(on: boolean) => void",
        description: "Called with the half that was pressed. `onSwitch` is its deprecated name.",
      },
      {
        name: "amount",
        type: "{ on: number; off: number }",
        description: "A count shown under each half.",
      },
      {
        name: "onLabel / offLabel",
        type: "string",
        default: `"ON" / "OFF"`,
        description: "The halves' text.",
      },
      {
        name: "ariaLabel / label",
        type: "string",
        default: "the two labels, `ON / OFF`",
        description: "The pair's name for a screen reader, which also hears which half is " +
          "pressed. `label` is its deprecated name.",
      },
    ],
    snippet: `<OnOffButtons
  ariaLabel="Rows to show"
  onLabel="Active"
  offLabel="Archived"
  value={showActive.value}
  amount={{ on: 128, off: 14 }}
  onChange={(on) => showActive.value = on}
/>`,
    render: () => <OnOffButtonsDemo />,
  },
  SegmentedControl: {
    summary:
      "One choice among a few short options, drawn as joined segments that the arrow keys move through, such as a period picker in a page header.",
    wide: false,
    props: [
      {
        name: "options",
        type: "{ value, label }[]",
        description: "The segments, in order.",
      },
      { name: "value", type: "string", description: "The chosen segment's value." },
      {
        name: "onChange",
        type: "(value: string) => void",
        description: "Called with the segment a click or an arrow key chose.",
      },
      {
        name: "ariaLabel",
        type: "string",
        description: "The group's name for a screen reader; required.",
      },
    ],
    snippet: `<SegmentedControl
  ariaLabel="Period"
  options={[
    { value: "7", label: "7 days" },
    { value: "30", label: "30 days" },
    { value: "90", label: "90 days" },
  ]}
  value={days.value}
  onChange={(value) => days.value = value}
/>`,
    render: () => <SegmentedControlDemo />,
  },
  ToggleField: {
    summary:
      "A settings row: a label and a `ToggleSwitch` on one line, with a description or an error under them.",
    wide: true,
    props: [
      {
        name: "id",
        type: "string",
        description: "The switch's id; the messages' ids derive from it.",
      },
      { name: "label", type: "ComponentChildren", description: "The row's visible name." },
      { name: "value", type: "boolean", description: "Whether the switch is on." },
      {
        name: "onChange / onToggle",
        type: "(value: boolean) => void",
        description: "Called with the value a press asks for. `onToggle` is its deprecated name.",
      },
      { name: "description", type: "ComponentChildren", description: "A hint under the row." },
      { name: "error", type: "string | null", description: "An error under the row, announced." },
      {
        name: "name",
        type: "string",
        description: "Form field name, handed to the switch: the row posts `on` while on.",
      },
    ],
    snippet: `<ToggleField
  id="show-archived"
  label="Show archived"
  value={archived.value}
  onChange={(next) => archived.value = next}
  description="Hides the row from the list"
  required
/>`,
    render: () => <ToggleFieldDemo />,
  },
  Dropdown: {
    summary:
      "A button that opens a menu of actions, which the arrow keys, Home, End and Escape work through, and which opens as a plain disclosure without JavaScript.",
    wide: true,
    props: [
      { name: "trigger", type: "ComponentChildren", description: "What the button shows." },
      {
        name: "triggerLabel",
        type: "string",
        description: "Names a trigger that shows only an icon.",
      },
      { name: "menuLabel", type: "string", description: "The menu's accessible name." },
      {
        name: "panelHeader",
        type: "ComponentChildren",
        description:
          "Drawn above the menu while it is open, such as a field that narrows the items; opening focuses its field, and Arrow Down from there reaches the first item. `FilterBar`'s `searchable` menu uses it.",
      },
      {
        name: "vertical / horizontal",
        type: `"auto" | "up" | "down" / "start" | "end" | "left" | "right"`,
        default: `"auto" / "end"`,
        description:
          "Which way the menu opens and which edge it lines up with. `auto` prefers down: it flips up only when the menu fits above but not below, and otherwise scrolls the page to show it. `start` and `end` follow the reading direction; `left` and `right` are their old names. A menu that would run off a side of the screen moves back onto it.",
      },
      {
        name: "containerClasses",
        type: "string",
        description:
          "Classes for the root container; defaults to `relative inline-flex text-start`.",
      },
      {
        name: "scrimClasses",
        type: "string",
        description:
          "Classes for a scrim element drawn behind the open panel, such as a phone sheet's backdrop; tapping it closes the menu without reaching the page underneath.",
      },
    ],
    snippet: `<Dropdown
  trigger={<IconEllipsisVertical />}
  triggerLabel="Row actions"
  menuLabel="Row actions"
>
  <DropdownItem href={editHref}>Edit</DropdownItem>
  <DropdownItem onClick={archive}>Archive</DropdownItem>
</Dropdown>`,
    render: () => <DropdownDemo />,
  },
  DropdownItem: {
    summary:
      "One entry of a `Dropdown` menu: a link when it has an `href`, a button when it does not.",
    wide: true,
    props: [
      { name: "href", type: "string", description: "Makes the item a link to this address." },
      {
        name: "hreflang / lang",
        type: "string / string",
        description:
          "The language of the page the link leads to, and of the item's own text, as in a language switcher.",
      },
      {
        name: "navigate",
        type: "(href: string) => void",
        description:
          "The app's router, called on a plain click on a link item instead of loading the page; never for a link to another origin.",
      },
      {
        name: "newTab",
        type: "boolean",
        default: "false",
        description:
          "Opens the link in a new tab, with an external-link icon after the text and words a screen reader hears after the label; `navigate` never sees its clicks. Ignored without `href`.",
      },
      {
        name: "labels",
        type: "{ newTab?: string }",
        description: 'The words a screen reader hears for `newTab`, `"(opens in a new tab)"`.',
      },
      { name: "onClick", type: "() => void", description: "What a button item does." },
      {
        name: "type",
        type: `"button" | "submit"`,
        default: `"button"`,
        description:
          '`submit` makes the item the submit button of a `<form role="none">` around it, for an action that posts.',
      },
      {
        name: "disabled",
        type: "boolean",
        default: "false",
        description: "Dims it, and drops the red of `danger`; the arrow keys skip it.",
      },
      {
        name: "danger",
        type: "boolean",
        default: "false",
        description: "Colours it red, for an action that destroys or archives something.",
      },
      {
        name: "hotkey",
        type: "string",
        description:
          "A key such as `mod+e` that chooses the item from anywhere on the page, with its menu open or closed, while the trigger is shown. A disabled item ignores it. A hint at the right edge shows it.",
      },
      {
        name: "hotkeyHint",
        type: "boolean",
        default: "true",
        description: "Whether the hint shows the key. It never shows for a coarse pointer.",
      },
      {
        name: "kbdLabels",
        type: "Partial<KbdLabels>",
        description: "The words the hint shows for a key; see `KBD_LABELS`.",
      },
      {
        name: "keyshortcuts",
        type: "string[]",
        description:
          'Keys the app binds itself to the same action, such as `?`: announced in `aria-keyshortcuts`, the first shown as the hint, none bound by the item. A sequence such as `"g p"` is shown, not announced.',
      },
      {
        name: "checked",
        type: "boolean",
        description:
          'Makes it one choice of a set: a `menuitemradio` with `aria-checked`, a check before its text when `true` and an empty space as wide when `false`. Without JavaScript a checked link says `aria-current="page"` and an unchecked one `"false"`.',
      },
      {
        name: "busy",
        type: "boolean",
        default: "false",
        description:
          "Work it started still runs: a spinner before its label, `aria-busy`, presses and its hotkey ignored, the menu kept open, focus kept. Pair it with `keepOpen`, or the press that starts the work closes the menu.",
      },
      {
        name: "multiple",
        type: "boolean",
        description:
          "With `checked`, makes it one of a set where any number can be on, such as tag filters: a `menuitemcheckbox` with a box before its text, and choosing it leaves the menu open.",
      },
      { name: "class", type: "string", description: "Extra classes, merged over its own." },
    ],
    snippet: `<DropdownItem href="/regions/1/edit">Edit</DropdownItem>
<DropdownItem href="/regions/1" navigate={router.navigate} hotkey="mod+o">Open</DropdownItem>
<DropdownItem href="/regions/1" navigate={router.navigate}>Open</DropdownItem>
<DropdownItem href="https://jsr.io/@spy4x/preact-ui" newTab>Open the docs</DropdownItem>
<DropdownItem danger onClick={archive}>Archive</DropdownItem>
<DropdownItem disabled onClick={archive}>Archive</DropdownItem>
<DropdownItem danger disabled onClick={remove}>Delete</DropdownItem>
<DropdownItem onClick={duplicate} hotkey="shift+e">Duplicate</DropdownItem>
<form method="post" action="/sign-out" role="none">
  <DropdownItem type="submit">Sign out</DropdownItem>
</form>
<DropdownItem busy={signingOut.value} keepOpen onClick={signOut}>Sign out</DropdownItem>
<div role="group" aria-label="Switch group">
  {groups.map((group) => (
    <DropdownItem checked={group.id === currentId} onClick={() => switchTo(group.id)}>
      {group.name}
    </DropdownItem>
  ))}
</div>
<DropdownItem href="/de/" hreflang="de" lang="de" checked={false}>Deutsch</DropdownItem>`,
    render: () => <DropdownItemDemo />,
  },
  Combobox: {
    summary:
      "A text field that filters a list as you type and picks one item from it, by keyboard or pointer.",
    wide: true,
    props: [
      { name: "items", type: "readonly T[]", description: "Everything that can be picked." },
      { name: "value", type: "T | null", description: "The picked item." },
      {
        name: "onChange",
        type: "(value: T | null) => void",
        description: "Called with the new pick, or `null` when cleared.",
      },
      {
        name: "getLabel",
        type: "(item: T) => string",
        default: "String",
        description: "The text shown and searched for an item; pass it for objects.",
      },
      {
        name: "filter",
        type: "(items, query) => T[]",
        default: "searchEntries",
        description:
          "Replaces the built-in search, which takes words in any order, one typo and the other keyboard layout, best match first. Groups still apply.",
      },
      {
        name: "aliasesOf",
        type: "(item: T) => readonly string[]",
        description: "Other names the built-in search finds an item by; never shown.",
      },
      {
        name: "groupOf / isGroupLead",
        type: "(item: T) => { id, label } | null / (item: T) => boolean",
        description:
          "Puts items in named groups. A lead (a parent category) is its group's first row and name, and stays choosable; a group without one gets a heading the arrow keys skip.",
      },
      {
        name: "groupedLabel",
        type: "(label, group) => string",
        default: `"Eating out (Food)"`,
        description: "How the closed field reads a chosen group member.",
      },
      {
        name: "onCreate",
        type: "(query: string) => T | void | Promise<T | void>",
        description:
          "Adds a last row, Create “Gym”, highlighted when nothing else matches. A returned item is chosen; a pending promise shows a spinner, a rejected one a field error.",
      },
      {
        name: "createLabel / createOnlyMessage / createErrorMessage",
        type: "(query: string) => string",
        default:
          `"Create “Gym”" / "No matches. You can create “Gym”." / "Couldn't create “Gym”. Try again."`,
        description: "The Create row, what the live region says when it is alone, and the error.",
      },
      {
        name: "query / onQueryChange",
        type: "string / (query: string) => void",
        description:
          "Hands the typed text to the caller, as a server-side search needs. Closing the list leaves a controlled query alone.",
      },
      {
        name: "disabled",
        type: "boolean",
        default: "false",
        description: "Locks the whole field. Use isItemDisabled to disable individual options.",
      },
      {
        name: "start",
        type: "ComponentChildren",
        description: "A decorative icon beside the selection, hidden while searching or empty.",
      },
      {
        name: "showClearButton",
        type: "boolean",
        default: "true",
        description: "Shows the clear button whenever there is something to clear.",
      },
      {
        name: "inputClass / listboxClass",
        type: "string",
        description: "Utilities added to the search input and to the popup list.",
      },
      {
        name: "emptyMessage",
        type: "string | ((query: string) => ComponentChildren)",
        default: `"No matches"`,
        description: "What the list says when nothing matches.",
      },
      {
        name: "loading",
        type: "boolean",
        default: "false",
        description:
          "Set while the options are being fetched; the field then never says the list is empty.",
      },
      {
        name: "loadingMessage",
        type: "string",
        default: `"Loading…"`,
        description: "What the field says while `loading` is set.",
      },
      {
        name: "required",
        type: "boolean",
        default: "false",
        description:
          "An item must be chosen: with none the browser refuses the submit; `Field` sets it.",
      },
      {
        name: "requiredMessage",
        type: "string",
        default: `"Choose an option"`,
        description: "What the browser shows on a submit with nothing chosen.",
      },
      {
        name: "aria-describedby / aria-invalid",
        type: "string / boolean",
        description: "Set by `Field`: its messages describe the input, and an error marks it.",
      },
      {
        name: "autoFocus",
        type: "boolean",
        default: "false",
        description:
          "Focuses the input when a `Modal` around it opens; the list stays closed until typing, an arrow key or a click.",
      },
    ],
    snippet: `<Combobox
  items={cities}
  value={city.value}
  onChange={(next) => city.value = next}
  getLabel={(city) => \`\${city.name} — \${city.country}\`}
  isItemDisabled={(city) => city.retired === true}
  placeholder="Search a city…"
  emptyMessage={(query) => \`No city matches “\${query}”\`}
/>`,
    render: () => <ComboboxDemo />,
  },
  TagInput: {
    summary:
      "A text field that collects several tags, typed or picked from suggestions, each shown as a removable chip.",
    wide: true,
    props: [
      { name: "value", type: "readonly string[]", description: "The chosen tags, in order." },
      {
        name: "onChange",
        type: "(value: string[]) => void",
        description: "Called with the whole list after a tag is added or removed.",
      },
      {
        name: "suggestions",
        type: "readonly string[]",
        default: "[]",
        description: "Tags to offer while typing; chosen ones are hidden.",
      },
      {
        name: "ariaLabel",
        type: "string",
        description: "A name when there is no visible label; inside `Field`, leave it out.",
      },
      {
        name: "label / error",
        type: "ComponentChildren / string | null",
        description: "Deprecated, removed in the next major: pass them to the `Field` around it.",
      },
      {
        name: "disabled",
        type: "boolean",
        default: "false",
        description: "No typing, no removing.",
      },
      {
        name: "required",
        type: "boolean",
        default: "false",
        description: "At least one tag: with none the browser refuses the submit; `Field` sets it.",
      },
      {
        name: "requiredMessage",
        type: "string",
        default: `"Add at least one tag"`,
        description: "What the browser shows on a submit with no tag.",
      },
      {
        name: "removeLabel",
        type: "(tag: string) => string",
        default: "`Remove tag ${tag}`",
        description: "Name of each chip's remove button.",
      },
    ],
    snippet: `<Field id="task-tags" label="Tags">
  <TagInput
    value={tags.value}
    onChange={(next) => tags.value = next}
    suggestions={["work", "home", "errand"]}
  />
</Field>`,
    render: () => <TagInputDemo />,
  },
  DateRangePicker: {
    summary:
      "A filter-bar control that picks a date range from presets such as Last 7 days, or from two date fields.",
    wide: true,
    props: [
      {
        name: "range / onChange",
        type: "DateRange | null / (range) => void",
        description: "The chosen range, held by the caller.",
      },
      {
        name: "timeZone",
        type: "string",
        description: "The zone presets resolve in, because the server's is not the visitor's.",
      },
      {
        name: "presets",
        type: "DateRangePresetOption[]",
        description: "The preset buttons, in order; a `custom` entry opens the date fields.",
      },
      {
        name: "now",
        type: "Date",
        default: "the clock, read on a press",
        description: "The instant presets resolve against.",
      },
      {
        name: "firstWeekday",
        type: "number",
        default: "1",
        description:
          "The day a week starts on for the `this-week` and `last-week` presets, 1 for Monday to 7 for Sunday.",
      },
      {
        name: "withTime",
        type: "boolean",
        default: "false",
        description:
          "Date and time fields, last-hour presets, and a timed range that carries the exact instant of each end; a time the clocks repeat asks which one is meant.",
      },
      {
        name: "labels",
        type: "DateRangePickerLabels",
        default: "English",
        description: "Every word in the panel, one key at a time.",
      },
      {
        name: "keyshortcuts",
        type: "readonly string[]",
        description:
          "Keys the app binds itself to open the picker: announced on the trigger, the first shown as a hint before the arrow, none bound.",
      },
      {
        name: "kbdLabels",
        type: "Partial<KbdLabels>",
        default: "English",
        description: "The words the hint shows for a key, such as Ctrl.",
      },
      {
        name: "triggerClass",
        type: "string",
        description:
          "Utilities for the trigger button, merged after its defaults; `class` goes on the root.",
      },
      {
        name: "panelClass",
        type: "string",
        description:
          "Utilities for the panel, merged after its defaults, such as a sheet at the bottom on a phone.",
      },
      {
        name: "scrimClass",
        type: "string",
        description:
          "Utilities for a scrim drawn behind the open panel, such as a phone sheet's backdrop; tapping it closes the panel without reaching the page underneath.",
      },
    ],
    snippet: `<DateRangePicker
  range={range.value}
  onChange={(next) => range.value = next}
  timeZone="Europe/Paris"
  presets={[
    { preset: "last-7-days", label: "Last 7 days" },
    { preset: "custom", label: "Custom…" },
  ]}
  selectedPreset="last-7-days"
/>

// Every label is English by default; override only the ones you need to.
<DateRangePicker {...props} labels={{ placeholder: "All time" }} />

// Shows D, a key the app binds itself; the picker binds nothing.
<DateRangePicker {...props} keyshortcuts={["d"]} />

// Size the trigger button itself; class would go on the root container.
<DateRangePicker {...props} triggerClass="h-11 min-w-0" />

// Open the panel as a sheet at the bottom on a phone.
<DateRangePicker
  {...props}
  panelClass="max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:w-auto"
  scrimClass="fixed inset-0 z-50 bg-scrim sm:hidden"
/>

// Week presets: weeks start on Monday unless firstWeekday says otherwise (7 is Sunday).
<DateRangePicker
  {...props}
  firstWeekday={7}
  presets={[
    { preset: "this-week", label: "This week" },
    { preset: "last-week", label: "Last week" },
  ]}
/>

// withTime: datetime-local fields, two sub-day presets — no presets prop — and a range whose
// fromInstant / toInstant say exactly which moment each end means, even in a repeated hour.
<DateRangePicker
  withTime
  range={timedRange.value}
  onChange={(next) => {
    timedRange.value = next
    query({ after: next.fromInstant, before: next.toInstant })
  }}
  timeZone="Europe/Paris"
  labels={{ repeatedTime: "This time happens twice that day" }}
/>`,
    render: () => <DateRangePickersDemo />,
  },
  PeriodStepper: {
    summary:
      "Steps a screen through weeks or months, with a button back to the current one and the keys [, ] and T.",
    wide: true,
    props: [
      { name: "period", type: "Period", description: "The week or month on screen." },
      {
        name: "onChange",
        type: "(period: Period) => void",
        description: "Called with the period to show next.",
      },
      {
        name: "now",
        type: "Date",
        description: "The current instant; the stepper never reads the clock.",
      },
      { name: "timeZone", type: "string", description: "The zone whose calendar holds today." },
      {
        name: "options",
        type: "PeriodOptions",
        description: "The week's first day, as the period was made with.",
      },
      {
        name: "labels",
        type: "Partial<PeriodStepperLabels>",
        description: "Overrides for the words, one set per unit.",
      },
      {
        name: "locale",
        type: "string",
        description: "Locale of the period's name; defaults to the translator's language.",
      },
      {
        name: "currentHotkey",
        type: "string",
        default: `"t"`,
        description: "The key back to the current period.",
      },
      {
        name: "singleKeys",
        type: "boolean",
        default: "true",
        description: "Whether [, ] and the current key work; off, the tooltips show no key.",
      },
      {
        name: "align",
        type: `"start" | "end"`,
        default: `"start"`,
        description:
          "The container side it is aligned to; the hidden return button's space goes on the other.",
      },
    ],
    snippet: `import { currentPeriod, PeriodUnit } from "@spy4x/time/period"

const period = useSignal(currentPeriod(PeriodUnit.Month, { now, timeZone }))

<PeriodStepper
  period={period.value}
  onChange={(next) => period.value = next}
  now={now}
  timeZone={timeZone}
/>`,
    render: () => <PeriodStepperDemo />,
  },
  NumberStepper: {
    summary:
      "− 3 + for a small whole number applied as it changes, with a word such as Off for 0, keys on one spinbutton, and no Save button.",
    wide: false,
    props: [
      { name: "value", type: "number", description: "The number on screen." },
      {
        name: "onChange",
        type: "(next: number) => void",
        description: "Called on every change, never with the number already shown.",
      },
      { name: "max", type: "number", description: "The largest value." },
      { name: "min", type: "number", default: "0", description: "The smallest value." },
      { name: "step", type: "number", default: "1", description: "One arrow or button press." },
      {
        name: "largeStep",
        type: "number",
        default: "a tenth of the range",
        description: "What PageUp and PageDown move by; at least step.",
      },
      {
        name: "zeroLabel",
        type: "string",
        description: "A word shown and announced for 0; unset, 0 reads as a number.",
      },
      {
        name: "disabled",
        type: "boolean",
        default: "false",
        description: "Makes the whole control inert, such as while offline.",
      },
      {
        name: "locale",
        type: "string",
        description: "Locale of the number; defaults to the translator's language.",
      },
      {
        name: "label / aria-labelledby",
        type: "string",
        description: "The accessible name, or the id of a visible label; one is needed.",
      },
      { name: "aria-describedby", type: "string", description: "The id of help text." },
      {
        name: "labels",
        type: "Partial<NumberStepperLabels>",
        description: "Names of the − and + buttons.",
      },
    ],
    snippet: `const reminders = useSignal(3)

<span id="reminders-label">Reminders a day</span>
<NumberStepper
  value={reminders.value}
  onChange={(next) => reminders.value = next}
  max={10}
  zeroLabel="Off"
  aria-labelledby="reminders-label"
/>`,
    render: () => <NumberStepperDemo />,
  },
  FileInput: {
    summary:
      "A file picker with a drop zone, or a plain button, that previews images and refuses the wrong type or size, without uploading anything.",
    wide: true,
    props: [
      { name: "id", type: "string", description: "The native input's id." },
      {
        name: "accept / maxSize",
        type: "string / number",
        description: "What it keeps: file types, and the largest size in bytes.",
      },
      { name: "multiple", type: "boolean", default: "false", description: "Allows several files." },
      { name: "onFiles", type: "(files: File[]) => void", description: "The files it kept." },
      {
        name: "onReject",
        type: "(reasons: FileRejection[]) => void",
        description: "The files it refused, each with its reason.",
      },
      {
        name: "previews",
        type: "boolean",
        default: "true",
        description:
          "Shows a thumbnail beside each image, or an image icon when the browser cannot decode it.",
      },
      {
        name: "hint / error",
        type: "ComponentChildren / string | null",
        description: "Deprecated, removed in the next major: pass them to the `Field` around it.",
      },
      {
        name: "appearance",
        type: `"zone" | "button"`,
        default: `"zone"`,
        description:
          "`button` draws one button that opens the chooser and hands each choice to `onFiles`, keeping no list.",
      },
      {
        name: "buttonVariant / busy / busyLabel",
        type: "ButtonVariant / boolean / ComponentChildren",
        default: `"secondary"`,
        description: "The button's variant, and its busy state while the caller uploads.",
      },
    ],
    snippet:
      `<Field id="attachments" label="Attachments" hint="PNG or JPEG, up to 2 MB each" error={error}>
  <FileInput
    id="attachments"
    accept="image/png,image/jpeg"
    maxSize={2 * 1024 * 1024}
    multiple
    onFiles={(files) => chosen.value = files}
    onReject={(reasons) => refused.value = reasons}
  />
</Field>
<FileInput
  id="attach"
  appearance="button"
  label="Attach files"
  accept="image/*,application/pdf"
  multiple
  onFiles={(files) => upload(files)}
  onReject={(reasons) => refused.value = reasons}
/>`,
    render: () => <FileInputDemo />,
  },
} satisfies DemoFragment
