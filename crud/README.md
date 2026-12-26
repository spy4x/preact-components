# `@spy4x/preact-crud`

The list and editor scaffolding every resource page in a source application was rebuilt from: one table with search,
a status filter, a count and row actions, and one add/edit form with validation, a soft delete and a
dependency block. The package knows no entity — the store arrives as a prop and the cells and fields
arrive as slots.

```ts
import { CrudEditor, CrudList, TextField } from "@spy4x/preact-crud"
import { IconEllipsisVertical } from "@spy4x/preact-icons"
import { Dropdown, DropdownItem } from "@spy4x/preact-ui/dropdown"
import { search } from "@spy4x/platform/universal/text"
```

## Components

| Component            | Subpath               | Ports / key props                                                                               |
| -------------------- | --------------------- | ----------------------------------------------------------------------------------------------- |
| `AssociationEditor`  | `association-editor`  | a junction-row editor: `CrudEditor` with a `conflict` port instead of a schema                  |
| `CheckboxField`      | `field`               | `vm`, `vl`, `name`, `label`, `hint?`, `span?`, `renderIssue?`                                   |
| `CrudEditor`         | `crud-editor`         | `mode`, `store`, `editId?`, `validate?`, `archive?`, `canChange?`, `onCreated?`, `onSaveError?` |
| `CrudList`           | `crud-list`           | `store` or `rows`, `title`, `match`, `header`, `row`, `actions?`, `addHref?`                    |
| `DeletionValidation` | `deletion-validation` | `dependencies`, `model`, `label?`, `headingLevel?` — what blocks an archive                     |
| `FieldIssues`        | `field`               | `vl`, `name`, `renderIssue?` — one field's issues                                               |
| `NumberField`        | `field`               | as `TextField`; commits `0` for an empty box                                                    |
| `SelectField`        | `field`               | as `TextField`, plus `options`                                                                  |
| `TextField`          | `field`               | `vm`, `vl`, `name`, `label`, `hint?`, `placeholder?`, `span?`, `renderIssue?`                   |
| `TextareaField`      | `field`               | as `TextField`                                                                                  |

The sections below give each one's full contract.

## Why it exists

That source application carries sixteen `List.tsx` (2,948 lines) and eleven `Editor.tsx` (3,785 lines). Nine of the
eleven editors are the same six-part harness — load the row once, validate on every change, offer
the archive toggle, submit, reload, render a title, a card, a footer and a dependency list — with a
different field list in the middle. Roughly 55% of that is copy-paste.

The copies have already drifted, and every drift is a bug the type system did not catch because
each copy was written out by hand. A sample found in one pass over the source application's editors
and lists:

- A list read a different resource's error state than the one it rendered.
- A list read a store the page never loaded at all.
- A count badge counted the wrong resource.
- A search input lost its value binding, so a re-render wiped the box.
- A second field on one form reused another field's `for` attribute — four times over, so every
  label pointed at the first field.
- A field name collided with a different resource's id convention.
- A "navigate to it" link built the wrong resource's URL.
- An acknowledge button had no `onClick` at all.
- An editor branched on a row's `deletedAt` after the list had already been filtered to
  non-deleted rows only, so its "you can restore the old one" branch could never run.

The scaffold closes that class of bug by construction: the status slice, the error source, the
count, the control ids and the save rule are written once. `field.tsx` generates every control id
with `useId`, `crud-list.tsx` reads the error from the store it was handed, and both `value` and
`onInput` are bound to the search box.

## Slots, not a schema

`fields={[…]}` was the tempting API and it is the wrong one. The four largest editors (461, 456,
440 and 342 lines) and both association editors
put tables, grids, toggles and conditional sections between their fields; expressing them through a
field array needs a `render:` hatch per field, which is the same code plus indirection and a type
parameter nobody can read. So the field list is a function slot and the table's cells are a slot,
and the parts that are genuinely identical are the parts that live here.

What each slot receives is small: the editor's body gets `{ vm, vl }` — the model signal and the
validation signal — and the list gets `header`, `row` and `actions`.

## The data contract

Decided in [#118](https://github.com/spy4x/preact-components/issues/118): `crud/` assumes three
things about any app that uses it, and this is the agreed standard for every app built from
`spy4x/seed`.

- A row is never really deleted — it carries a `deletedAt` timestamp; the editor sets and clears it
  through an optional archive checkbox, submitted with the form's normal update, and the list
  separates active rows from archived ones with a status filter.
- The store is shaped like `buildModelStore` from `signals/`.
- One `canChange` port — a function returning a boolean, supplied by the app because the library has
  no auth — decides whether the current user may edit; `CrudList` takes the same kind of port as
  `canAdd`.

The next section gives the exact store interfaces this scaffold reads.

## The store contract

`signals/` is a sibling package, and this one reads it through two **structural** interfaces
(`store.ts`) rather than importing `ModelStore`:

```ts
interface CrudListStore<M extends CrudModel> {
  list: { nonDeleted: ReadonlySignal<M[]>; deleted: ReadonlySignal<M[]> }
  op: { list: ReadonlySignal<OperationState> }
}

interface CrudEditorStore<M extends CrudRow, T = M> {
  sessionGeneration?: ReadonlySignal<number>
  one: { byId: (id: string | number) => ReadonlySignal<M | undefined> }
  op: {
    create: ReadonlySignal<OperationState>
    update: (id: string | number) => ReadonlySignal<OperationState | undefined>
    list?: ReadonlySignal<OperationState> // optional: holds "not found" back until it settles
  }
  create: (data: T) => Promise<OperationResult<M>>
  update: (id: string | number, data: T) => Promise<OperationResult<M>>
}
```

A real `buildModelStore` satisfies both with no adapter, no cast and no `extraOps` — that is what
`crud/store.test.ts` asserts, against the real factory bound to a fake `fetch`.

`buildModelStore.reset()` advances `sessionGeneration`. The editor discards drafts, errors and
pending save results, even when the next session loads the same id. Custom stores that keep the
editor mounted across sessions should advance this signal too. Without it, remount the editor
when the session changes.

Deriving these from `ModelStore<F, C, U>` instead would not work: its row type is `SchemaOutput<F>`,
so a prop typed `ModelStoreBase<…>` would have to spell out arktype schemas and would collapse every
component to `CrudList<Model>`, losing the row type that makes `CrudList<Region>` read as it does.
The interfaces here describe the slice actually consumed, and nothing else.

## `CrudList`

```tsx
<CrudList
  store={regionStore}                       // or `rows={…}` for a nested or read-only list
  title="Regions"
  pageSize={25}
  match={(region, word) => search(region.name, word)}
  addHref="/regions/add"
  canAdd={() => canChange.value}
  header={<th class="text-start" scope="col">Name</th>}
  row={(region) => <td>{region.name}</td>}
  actions={(region) => <Dropdown trigger={…} triggerLabel={…} menuLabel={…}>…</Dropdown>}
/>
```

| Prop                                     | Default                         | What it does                                                         |
| ---------------------------------------- | ------------------------------- | -------------------------------------------------------------------- |
| `store`                                  | —                               | model store: the status slices, the count and the load error         |
| `rows`                                   | —                               | a plain signal instead — nested, or a read-only collection           |
| `error`                                  | `store.op.list`                 | the banner source for a signal-backed list                           |
| `loading`                                | —                               | with `rows`: true while they are on their way; holds the empty state |
| `title` / `titleSlot`                    | —                               | the `PageHeader` title, or a slot in its place before the badge      |
| `badge`                                  | non-deleted count               | badge after the title; `false` hides it                              |
| `match`                                  | —                               | whether one word matches a row; words are ANDed                      |
| `header`, `row`                          | —                               | the table's cells, excluding the actions column                      |
| `actions`                                | —                               | right-aligned actions cell; adds its own header cell                 |
| `addHref`, `addLabel`, `canAdd`          | —                               | the header's primary action; hidden when there is nowhere to go      |
| `statusFilter`                           | on                              | `false`, or `{ label, active, archived }` for a different wording    |
| `query`, `status`                        | local signals                   | hand over the signals to own them (URL filters, a parent page)       |
| `searchDelay`                            | `300`                           | debounce of the search box                                           |
| `searchPlaceholder`                      | `"Search"`                      | placeholder of the search box                                        |
| `searchLabel`                            | `"Search"`                      | name of the Search button, which searches at once, as Enter does     |
| `searchFieldLabel`                       | the placeholder                 | accessible name of the search field                                  |
| `headingLevel`                           | `1`                             | level of the title's heading, for a page that has its `<h1>`         |
| `pageSize`                               | every row                       | rows a page; adds the pager once there is more than one page         |
| `page`                                   | local signal                    | the page number, `1`-based, for a URL filter to own                  |
| `paginationLabels`                       | `Pagination`'s                  | `{ label, previousLabel, nextLabel, pageLabel }` of the pager        |
| `emptyTitle`                             | `"Nothing here yet"`            | headline in place of the table when the list has no row              |
| `noMatchTitle`                           | `"Nothing matches your search"` | the same when the search leaves no row                               |
| `emptyDescription`, `noMatchDescription` | —                               | a second line under either headline                                  |
| `resultCountLabel`                       | `"1 result"`, `"N results"`     | what a screen reader hears after a search or a status change         |

A list with no row to show renders the library's `EmptyState` in place of the table, a
`role="status"` with `emptyTitle`, or `noMatchTitle` when a search term is set. It is held back
until the collection has loaded and when the load failed, where "nothing here" would be false. A
store has loaded once `store.op.list` holds a non-null `result` or the store holds a row; a store
built with `buildModelStore` sets that `result` when its list arrives. With `rows`, pass a `loading`
signal that is true while the rows are on their way. A test double that leaves `result` at `null`
and holds no row gets an empty table.

A visually hidden live region tells a screen reader what a search or an Active/Archived switch
left: the count of every matching row (`resultCountLabel`, not the rows of the page shown), or the
empty state's title when none matches. The empty state's own `role="status"` is created together
with its text, so it is usually not announced; the region is there from the first render, empty, and
gains its text only once the term or the status changes, from the list or from outside it (the
address, Back). A page load says nothing, and neither does a list still loading or whose load
failed.

For large lists, set `pageSize` so only the current page builds row cells and action menus.
Search and status filters still apply to the full collection. `Pagination` appears under the table
when the matches fill more than one page. Without `pageSize`, every matching row renders.

`page` hands the page number over, for an address to own. The list writes it in two cases only: a
press on the pager, and its own search box or status select, which set it to 1 in the same write as
the new term or status, so `useUrlFilters` records one history entry. A `query` or `status` that
changes from outside (an address with both `?q=` and `?page=`, a reload, Back) leaves the page
alone. A page past the end (rows were removed) shows the last page; the signal keeps the number it
was given, because writing it back would add a history entry nobody asked for.

Table rows are keyed by the row's `id`, so an open menu or a typed draft stays with its row when a
search or a page turn moves it.

The search field follows `query`: when something outside the list changes it, such as Back
restoring an earlier search from the address, the field shows that term.

`rows` is how the two variants the store cannot express are built. A nested list scoped to a parent
passes a selector (`state.child.childrenOfParent(parentId)`); a read-only collection with no
soft-delete column passes its own signal and its own error. Either way the status filter is off,
because there is nothing to switch between.

A row's actions menu is `@spy4x/preact-ui`'s `Dropdown` with `DropdownItem`s, returned from
`CrudList`'s `actions` slot: this package once wrapped the two as `RowActions` and `RowAction`, but
the wrapper only picked the three-dots icon and a label, and an item's red tone is `DropdownItem`'s
`danger` now.

## `CrudEditor`

```tsx
<CrudEditor
  mode="edit"                               // or mode="add"
  editId={params.id}                        // a UUID string; a numeric-id app passes Number(params.id)
  store={regionStore}
  blank={blankRegion}
  schema={regionBaseSchema}
  entity="Region"
  cancelHref="/regions"
  onCreated={(region) => navigate(`/regions/${region.id}/edit`)}
  validate={(value, vl) => …}               // optional domain checks
  archive={{ dependencies: (region) => regionDependents(region) }}   // the archive toggle
>
  {({ vm, vl }) => <TextField vm={vm} vl={vl} name="name" label="Name" />}
</CrudEditor>
```

The harness is the six parts, once:

1. **Load once per row** through `useSignalEffect` — the row is copied out of the store with
   `structuredClone`, so an edit nobody submitted cannot reach the store the rest of the page reads.
   A row that has not arrived yet re-runs the effect when it does. A new `editId` or `mode` on the
   same mounted editor drops the form and loads again, so a router that keeps the component between
   rows needs no `key`. "Not found" waits until the store's `op.list` has settled, so a cold edit
   link shows no error while the list is still loading. While the row is on its way, the form is
   `aria-busy` and its fields give way to a `LoadingSkeleton` with one field bar per field row and no card of its own, shown after 300 ms; a row that is not
   found after a successful load (or without list status) leaves only a message and Cancel.
   A failed load shows a separate error. Pass `onRetryLoad` to offer a retry that updates the store.
   A row already in the store remains usable even when a refresh fails. If the row disappears,
   the editor warns above the fields and blocks Save until the row returns. Copy the draft before
   leaving. Override the messages through `labels.loadErrorLabel`, `labels.retryLabel`,
   `labels.unavailableLabel` and `labels.saveRetryLabel`. While the
   form stays open, later updates to that row in the store are merged against the last row loaded
   (`reconcileRemoteRow`): untouched fields (including `deletedAt`, so a remote archive or restore
   survives Save) adopt the newer value, and edited fields keep what was typed. When both sides
   changed the same field to different values, a warning notice appears above Save (defaulting to
   `"This record was changed elsewhere. Your edits were kept."`, overridden by
   `changedElsewhereLabel`) and clears once a save on the same row succeeds without a newer
   conflict arriving mid-save. Before calling `update`, Save reconciles against the store's latest
   row too.
2. **Validate on every change** with arktype, plus the caller's own checks through `validate`, which
   runs after the schema and may read signals — that is how a check against a not-yet-loaded
   collection fixes itself. A new `schema` or `validate` re-validates the form at once, without
   waiting for the next change. A rule that compares two fields, or a value arktype rejects before it
   becomes an object, has no field row of its own to report against; `validateSchema` files that
   under `FORM_FIELD` (from `@spy4x/validation/model`) instead of dropping it, and the editor shows
   it as a form-level message — see part 6.
3. **Archive** by toggling `deletedAt` on the model — when the caller passed `archive`. The update
   that carries the stamp is the update the form already submits; the scaffold never issues a
   `DELETE`, and a row with no life of its own (a junction row) gets no toggle at all.
4. **Dependencies**: while the row is being newly archived (`deletedAt` set on a row that was not
   already archived in the store), `archive.dependencies(row)` runs during render and again on
   submit, so children that finish loading later or get archived update Save and
   `DeletionValidation` at once.
5. **Submit**: an add calls `create` and hands the new row to `onCreated(row, draft?)` (navigate
   from there; `draft` carries server-assigned fields merged with edits typed while the create was
   in flight, and the editor also carries that draft forward if switched to edit the created row).
   For full-page navigation, preserve the draft yourself or lock the fields during creation as
   in the Regions example below.
   An edit calls `update` and reloads the row from the store. A refusal shows the store's message
   above Save in an `ErrorState` (a `role="alert"`). An exception shows `Couldn't save: Try again.`
   without the exception text. The message starts with `Couldn't save`
   (`saveErrorLabel` replaces the first part) and stays until the next save. While the save is in
   flight the form and Save are `aria-busy`, and Save is `aria-disabled` and ignores presses, but
   by default nothing is natively disabled: the field or the Save that had focus keeps it, so a keyboard user
   is not thrown to the top of the page. A second submit is refused until the store answers. Text
   typed while the save is in flight stays in the form: a successful update reloads the row from
   the store only when nothing changed since Save was pressed, and a successful create merges the
   newer fields onto the returned row as `draft`. A save whose row left the screen
   before the store answered (even if you returned to it) never touches
   the form now on screen: a success there calls no `onCreated` and reloads nothing, and a failure
   goes to `onSaveError` with `{ editId, values, error }` (the saved row's id, `undefined` for an
   add; the values sent; the store's error). Without `onSaveError` that failure is dropped and the
   values sent are lost, so pass it whenever the editor can change rows or unmount mid-save, and
   tell the person there, for example with a toast.
6. **Chrome**: page title, error line, card, footer with the archive toggle, Cancel and Save, and the
   dependency block. The error line is an `ErrorState` (a `role="alert"`) saying `notFoundLabel`
   when `editId` names a row the store does not hold; the card then gives way to Cancel alone, so
   there is no empty form under the message and still a way back. A viewer `canChange` refuses gets the fields disabled and a footer with Cancel
   alone, so there is still a way back. Save is enabled only when the form is initialised, valid and unblocked, and busy (not disabled) while a save is in flight. Any
   `FORM_FIELD` message from part 2 renders as a live region above Save — present on every
   render, empty until such an issue arrives, and named by Save's `aria-describedby` at all times, so
   a screen-reader user who reaches the (possibly disabled) button is told why. arktype's default
   wording for a whole-model `.narrow` failure appends the entire rejected value as JSON, which a
   caller almost never wants read aloud on every field change that still fails the rule; write the
   message yourself with `ctx.reject({ message })` instead of `ctx.mustBe(...)`. The form itself
   carries no margin, and the dependency block is taken out of the flow while it is empty, so the
   editor ends at the form's bottom edge in any parent layout; once the block holds a list, the
   section's 24px gap separates it from the form. The archive line's time is formatted with
   `timeAgo` and `formatTime` from `@spy4x/platform/universal/time`; import them from there.
   This package does not re-export them.

| Prop                    | Default                                                      | Notes                                                              |
| ----------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------ |
| `blank`                 | —                                                            | the add-mode row; the row type is inferred from it                 |
| `schema`                | —                                                            | arktype schema validated on every change; omit if there is none    |
| `entity`                | —                                                            | "Add **Region**", "Couldn't find this Region", dependency sentence |
| `title`                 | `Add/Edit <entity>`                                          | the `PageHeader` title; a non-string is drawn as its heading       |
| `canChange`             | `true`                                                       | a port, because the library has no auth; `false` leaves Cancel     |
| `archive`               | no toggle                                                    | `{}` turns the toggle on; `{ label, dependencies, blockedLabel }`  |
| `onCreated`             | —                                                            | navigate where the created row belongs                             |
| `validate`              | —                                                            | extra checks after the schema                                      |
| `cancelHref`            | —                                                            | where Cancel points                                                |
| `onSaveError`           | —                                                            | gets a save that failed after its row left the screen              |
| `saveErrorLabel`        | `"Couldn't save"`                                            | what a failed save is introduced with                              |
| `changedElsewhereLabel` | `"This record was changed elsewhere. Your edits were kept."` | notice shown when the same field changed locally and elsewhere     |
| `saveLabel`             | `"Save"`                                                     | label of the Save button; `cancelLabel` is Cancel's                |
| `notFoundLabel`         | `Couldn't find this <entity>`                                | shown when `editId` names a row the store does not hold            |
| `headingLevel`          | `1`                                                          | level of the title's heading, for a page that has its `<h1>`       |
| `notice`                | —                                                            | slot between the field grid and the footer                         |
| `footerSlot`            | —                                                            | slot at the start of the footer                                    |

## Field rows

`field.tsx` holds the rows the nine validated editors repeat: `TextField`, `NumberField`,
`TextareaField`, `SelectField`, `CheckboxField`. Each takes `{ vm, vl, name, label }` plus `span`,
`hint`, `placeholder`, `inputClass` and `renderIssue`.

A row is `@spy4x/preact-ui`'s `Field` around `ui`'s own control — `Input`, `Textarea`, `Select` or
`Checkbox` — so the label, the hint and their id wiring are `Field`'s, and a fix there reaches every
editor. What a row adds is the validation model: it binds the control to one field of `vm`, commits
as you type (trimmed on blur), names the control by the model key (`name`, so autofill and password
managers can tell the fields apart), and renders that field's issues under `Field`, where the control's `aria-describedby`
points at them and `aria-invalid` is set while there are any. `CheckboxField`'s label is the
`Checkbox`'s own, after the box, so `Field` renders none of its own there.

```tsx
<TextField vm={vm} vl={vl} name="name" label="Name" />
<NumberField vm={vm} vl={vl} name="quantity" label="Quantity" span="sm:col-span-2" />
<SelectField
  vm={vm} vl={vl} name="zoneId" label="Zone" placeholder="Select zone"
  options={zones.value.map((zone) => ({ value: zone.id, label: zone.name }))}
  renderIssue={(issue) => (
    <p class="text-sm text-danger mt-2">
      {issue.message} <a class="btn-link" href={`/zones/${issue.payload}/edit`}>Go to it</a>
    </p>
  )}
/>
```

Four behaviours the copies got wrong, now in one place:

- **Ids.** Every control generates its own id with `useId`, so two rows — or two editors on one
  page — can no longer share one and steal each other's label.
- **Writes.** A field commits every keystroke into a fresh object (`setField`), because signals
  compare by reference and an in-place mutation renders nothing. Committing as you type is what lets
  Enter save the typed value and Save enable in add mode before the last field loses focus; the
  model is the form's own copy, so nothing reaches the store before Save.
- **Selects.** The control's value is the model's, not each option's `selected` flag; a value no
  option carries falls back to the empty option instead of displaying the first entry as chosen.
  Option values are rendered as strings, because a browser only reports a string and the server
  renderer compares an option to its select with `==` — a numeric `0` matched the empty placeholder
  (`"" == 0`) and rendered two options selected.
- **Numbers.** A keystroke commits only a number the box shows as typed; on blur an empty or
  half-typed number box commits `0`, not `NaN`, which is what the schema would otherwise reject.

## `DeletionValidation`

`DeletionValidation` renders the entities that block an archive, under the heading
`Archive these first, then you can archive this <model>:`, which `label` replaces (`archive.blockedLabel` on
`CrudEditor`). The heading is an `<h3>` unless `headingLevel` (2 to 6) names another level;
`CrudEditor` passes one level under its own title. It lives here rather than in `ui/`
because only the CRUD scaffold produces a `DeletionDependency`. Its `role="alert"` region is on the
page on every render — even with an empty list, as a zero-height node rather than nothing at all —
empty until `dependencies` is non-empty, the pattern `ui/`'s toasts and combobox use, so a screen
reader reliably announces the text rather than meeting a region already holding it. Because the
empty region is still a child of its parent, a flex or grid parent with a gap puts that gap before
it, which shows as blank space under the element above. `CrudEditor` avoids this by taking the
region's wrapper out of the flow while the list is empty; a caller that places
`DeletionValidation` directly in a `Stack` or other gap-spaced parent does the same.

A first render with a non-empty list scrolls the block into view — jumping immediately with
`behavior: "instant"` when `prefers-reduced-motion: reduce` matches, or scrolling smoothly
otherwise — and so does a later render whose non-empty list has different content; a later render
that replaces one non-empty list with an _equal_ one, without the list ever going empty in between (a caller that rebuilds the array from
scratch on every render, a keystroke elsewhere, a timer), does not move the page; a render that
replaces an _empty_ list with a non-empty one scrolls again, which is what a second blocked archive
attempt does for `CrudEditor` — unchecking its archive checkbox empties `dependencies` before
rechecking it repopulates it, even when the entities blocking the archive are the same both times.
Scrolling stays inside the component rather than becoming a caller-controlled port, because every
caller wants the same outcome and a port would only make each one write the same call back in.

## Worked example: a source application's regions, end to end

`crud/examples/regions.tsx` ports a real resource — `List.tsx` (116 lines) and `Editor.tsx` (204
lines) — against the real `buildModelStore`. The whole resource is a schema, a store and two
components; `crud/examples/regions.test.tsx` renders both.

```tsx
const regionSchema = type({
  id: "number",
  name: "1 <= string <= 255",
  createdAt: date,
  updatedAt: date,
  deletedAt: date.or("null"),
})
const regionBaseSchema = regionSchema.omit("id", "createdAt", "updatedAt", "deletedAt")

export const regionStore = buildModelStore({
  model: "region",
  endpoint: "/api/regions",
  schemas: { full: regionSchema, create: regionBaseSchema, update: regionBaseSchema.partial() },
  sort: (a, b) => a.name.localeCompare(b.name),
  toast: createToastStore(),
})

export function RegionList() {
  return (
    <CrudList
      store={regionStore}
      title="Regions"
      pageSize={25}
      match={(region, word) => search(region.name, word)}
      addHref="/regions/add"
      canAdd={() => canChange.value}
      header={<th class="text-start" scope="col">Name</th>}
      row={(region) => (
        <td>
          <a href={`/regions/${region.id}/edit`} class="hover:underline">{region.name}</a>
        </td>
      )}
      actions={(region) => (
        <Dropdown
          trigger={<IconEllipsisVertical />}
          triggerLabel={`Actions for ${region.name}`}
          menuLabel={`Actions for ${region.name}`}
        >
          <DropdownItem href={`/regions/${region.id}/edit`}>
            {canChange.value ? "Edit" : "View"}
          </DropdownItem>
        </Dropdown>
      )}
    />
  )
}

export function RegionEditor(props: RegionEditorProps) {
  return (
    <CrudEditor
      {...props}
      store={regionStore}
      blank={blankRegion}
      schema={regionBaseSchema}
      entity="Region"
      cancelHref="/regions"
      canChange={() => canChange.value}
      onCreated={(region) => navigate(`/regions/${region.id}/edit`)}
    >
      {({ vm, vl }) => (
        <fieldset
          class="contents"
          disabled={props.mode === "add" && regionStore.op.create.value.inProgress}
        >
          <TextField vm={vm} vl={vl} name="name" label="Name" />
        </fieldset>
      )}
    </CrudEditor>
  )
}
```

The two components are much shorter because `CrudList` and `CrudEditor` handle the shared UI.
They reuse the app's schema and store and specify only what is unique to regions.

## The 49 route stubs

The route files are 100% mechanical and deliberately not shipped. The convention, per resource `X`:

```
routes/<area>/x/index.tsx     → <XList />
routes/<area>/x/add.tsx       → <XEditor mode="add" />
routes/<area>/x/[id]/edit.tsx → <XEditor mode="edit" editId={params.id} />
```

`CrudEditor`'s props are a discriminated pair, so the `add` route cannot forget an id and the `edit`
route cannot omit one.

## Association rows

A junction row — one row exists only to connect two other rows — is the second editor shape in
that source application (three near-identical junction editors, 215, 223 and 295 lines). It
differs from a validated form in three ways, and each one is a slot or a port on
`CrudEditor` rather than a second harness to drift from:

- **No validation model.** A junction row has no rules of its own, so there is no schema; its one
  rule — "this pair already exists" — arrives through the same `validate` port everything else uses,
  as an issue on the field the user has to change.
- **A conflict instead of a dependency list.** `conflict(row, rows)` names the row that would be
  duplicated; `conflictIssue` turns it into an issue whose payload is that row's id, so the message
  appears beside the control and disables Save through the existing rule.
- **Removal instead of archiving.** Delete ends the row and Restore brings it back, written into
  `footerSlot`. Each asks first in the library's `ConfirmDialog`, never the browser's `confirm()`:
  `confirmDelete` and `confirmRestore` are the questions, `confirmDeleteTitle` and
  `confirmRestoreTitle` the headings, `deleteLabel` and `restoreLabel` name the confirming action,
  `confirmCancelLabel` the cancelling one and `confirmCloseLabel` the cross in the corner. All have
  English defaults. While the store has not
  answered, the confirming button is busy and the dialog stays. On failure, the dialog stays open
  and an `ErrorState` (`role="alert"`) takes focus so the person can try again or cancel.
  It shows `Couldn't delete` or `Couldn't restore` (override with `deleteErrorLabel` or
  `restoreErrorLabel`). A refusal adds the store's explanation after a colon. An exception goes
  only to `console.error`. When the action succeeds, the form's own copy of the row takes the new
  `deletedAt`: the footer offers the opposite action at once, on the same button, which keeps
  focus, and a later Save does not send the old value back. `removedLabel` words the line beside
  Restore, and `restoreHint` the sentence beside the offer to restore a removed duplicate. After
  that offer's restore, focus moves to the form's first invalid control, the field the duplicate is
  now reported on. Switching rows resets the notice and footer (closing any open confirmation
  dialog), and a late Delete or Restore answer never updates another row's form. `saveLabel`,
  `cancelLabel`, `saveErrorLabel`, `notFoundLabel`, `onSaveError` and `headingLevel` pass through to
  `CrudEditor`.

`association-editor.tsx` is the composition, not a copy:

```tsx
<AssociationEditor
  mode="edit"
  editId={membershipId}
  store={membershipStore}
  blank={blankMembership(groupId)}
  entity="group membership"
  cancelHref={`/groups/${groupId}/members`}
  conflictField="memberId"
  conflict={(value, rows) =>
    rows.find((other) =>
      other.id !== value.id && other.groupId === value.groupId && other.memberId === value.memberId
    )}
  onCreated={(created) => navigate(`/groups/${groupId}/members/${created.id}/edit`)}
>
  {({ vm, vl }) => (
    <SelectField
      vm={vm}
      vl={vl}
      name="memberId"
      label="Member"
      placeholder="Select member"
      options={members.value.map((member) => ({ value: member.id, label: member.name }))}
    />
  )}
</AssociationEditor>
```

`CrudAssociationStore` adds `list.all`, `delete` and `undelete` to `CrudEditorStore`. It reads
`list.all` rather than `list.nonDeleted` because the duplicate worth telling the user about is often
a row that was removed earlier: the source editors scanned `nonDeleted` and then branched on
`deletedAt`, which is always falsy there, so their "you can restore the old one" branch was
unreachable. Here the removed duplicate renders a Restore offer beside the conflict message.

## What is deliberately not here

- **Editor C — multi-form editors** (two independent forms plus a ban toggle) and the **singleton**
  settings form (no id, no collection). Neither is a list-plus-editor shape.
- **The 49 route stubs** — a convention, above, not library code.
- **A full ported association example.** `regions` proves the list and the validated editor end to
  end; the association editor is covered by `association-editor.test.tsx` against a fake junction
  store (removal, restore, the conflict issue, the unreachable-branch fix) and by the snippet above,
  rather than by a second resource ported into `examples/`.
- **A DOM-level test of the harness.** Effects do not run under `preact-render-to-string`, so the
  load, validate, submit and archive loops are covered against a fake store at the function level
  (`crud-editor.test.tsx`), and the markup is covered by a server render. Wiring a real browser to the
  scaffold is the app's test to write, the same way `signals/` leaves `useUrlFilters` to the app
  that renders it.

## Differences from the source files

Small, deliberate, and each one is why the source files could drift:

- **Statuses are `"active" | "archived"`, not numeric enums.** A `DeviceStatus.ACTIVE = 1` is not a
  library's to define, and the wording is a prop (`{ archived: "Banned" }`).
- **The error banner renders `error.message`.** The source files interpolated the error object into
  a paragraph.
- **`undelete`, not `restore`.** The state layer names the operation `undelete`, and the scaffold
  uses its vocabulary — the button label stays "Restore".
- **The archive toggle is a port (`archive`), not a default.** Every source editor had one; a
  junction row must not, and "no `dependencies` prop" was the wrong way to say so.
- **The status filter's count is the non-deleted total**, as in every source list, not the count of
  the rows the search term left visible.

## Helpers

The decisions the components make, as plain functions, each importable from the package root. They
are exported so each rule is tested without a DOM, and so a list or editor drawn by hand can follow
the same rules.

- `rowsForStatus(store, status)` is the slice of a `CrudListStore` a status shows: the archived rows
  for `"archived"`, the active rows otherwise. `listRows(store, status, query, match)` filters that
  slice by the search term the way `CrudList` does. `pageOf(rows, page, pageSize)` cuts one page
  out of those rows and returns `{ rows, page, pageCount }`, with the page brought into range.
  `resultAnnouncement(matches, searching, ready, words)` is what the list's live region says after a
  search or a status change: the match count, the no-match or empty title for none, and nothing
  while the rows are not known.
- `editorState({ initialized, validation, canChange, inProgress, blocked })` derives what the
  editor's buttons show: whether the form is valid, whether it is busy, and whether Save is enabled.
  Save needs a loaded, valid row, a user who may change it, no request in flight and nothing
  blocking the archive.
- `submitEditor({ mode, store, value, id, blocked }, exceptionMessage?)` sends a submit to the store and returns a
  promise of the outcome: an add creates the row and returns it as `created`, an edit updates it and
  returns `updated: true`, and an edit whose archive is blocked writes nothing. A store error is
  returned, never thrown. Exceptions become `exceptionMessage` (default `"Try again."`).
- `routeSaveOutcome({ savedKey, currentKey, savedId, sent, current, mounted, formUnchanged, outcome })`
  decides where a save's answer goes: a failure into the form while its row is on screen, otherwise
  to `onSaveError`; a create to `onCreated` (with merged `draft` when `current` changed since Save)
  and an unchanged update to a reload, only while mounted on the row key that was saved.
- `mergeCreatedDraft(created, sent, current)` copies own keys of `current` that differ from `sent`
  onto a shallow copy of `created`, or returns `undefined` when nothing changed.
- `archiveBlockers(row, stored, dependencies)` returns `dependencies(row)` only while a row that is
  not already archived in `stored` has `deletedAt` set, and `[]` otherwise.
- `toggleArchiveState(row, dependencies)` is the archive checkbox's next state: archiving stamps
  `deletedAt` with now and lists what `dependencies` says still points at the row in `blocked`;
  un-archiving clears both.
- `fieldText(value)` is a model value as the text a control shows, with `null` and `undefined` as
  `""`. `commitNumber(raw)` parses a number box's text, reading an empty or half-typed value as `null`.
  `typedNumber(raw)` is the number a keystroke may commit, or `undefined` while the text would not
  read back unchanged (`-`, `1.`, `1.0`).
- `CONFLICT` (`"CONFLICT"`) is the issue type an association editor reports a duplicate under, on
  the field the user has to change. `isRestorable(row)` answers whether that duplicate was removed
  earlier (it carries a `deletedAt`) and can be restored instead of re-created.
- `shouldApplyAssociationOutcome({ error, mounted, currentId, requestedId })` returns `true` only
  when a settled removal or restore succeeded while the footer is still mounted on the same row.
- `associationActions(store)` is exported for the package's own components and tests: it binds an
  association row's Delete and Restore buttons to the store's `delete` and `undelete`.

## Tests

```bash
deno test crud/       # from the repository root
```

Every module has a colocated suite: the save-enabled
rule, the submit routing, the archive toggle and editor chrome (`crud-editor.test.tsx`), the field rows
rendered to real markup (`field.test.tsx`), the list's status switch, count, error, search binding
actions column, empty state (on the real `buildModelStore` too), result announcement and paging (`crud-list.test.tsx`), the two structural interfaces satisfied by the real
`buildModelStore` (`store.test.ts`), and the ported regions resource
(`examples/regions.test.tsx`). No network, no timers left running.

## Translations

Every word the list and the editors show comes from this package's catalog,
`@spy4x/preact-crud/i18n/<language>`, in `ar`, `de`, `en`, `es`, `fr`, `ja`, `pt-BR`, `ru` and
`zh-CN`. It is read from the same `I18nContext` as the `ui` components (see "Translations" in
`@spy4x/preact-ui`), so an app adds it beside the `ui` catalog in one `createTranslator`:

```ts
import crudDe from "@spy4x/preact-crud/i18n/de"
import crudEn from "@spy4x/preact-crud/i18n/en"

createTranslator({
  language: "de",
  catalogs: [{ source: uiEn, translation: uiDe }, { source: crudEn, translation: crudDe }],
})
```

Each language subpath, `./i18n/de` and the rest, has one `default` export: that language's catalog.

Each key is `<Component>.<field>`: `CrudList.emptyTitle`, `CrudEditor.saveLabel`. A sentence that
names the entity is one message with `{entity}` (`CrudEditor.addTitle`, "Add {entity}"), so a
translation puts the caller's word where its grammar needs it. A word the app passes as a prop still
wins over the catalog, and without a provider every component renders the English it always has.
How long ago a row was archived or removed is in the translator's language too ("vor 5 Tagen"),
and in the old English words when that language is English. The entity name, the column headers and
the rows are the app's words, not the catalog's.
