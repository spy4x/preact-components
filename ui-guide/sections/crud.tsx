/**
 * The CRUD section.
 *
 * Every component `crud/` exports has a card here. Almost everything in the package is scaffolding
 * for a store, so the cards need a real one: {@link makeTeamStore} is a
 * small in-memory implementation of the structural interfaces in `crud/store.ts`
 * (`CrudListStore`, `CrudEditorStore`) and `crud/types.ts`, built from `@preact/signals` and
 * nothing else.
 *
 * Why a double rather than `buildModelStore` from `signals/`: the guide is prerendered at build time
 * by `pages/`, and a store wired to a `fetch` would need either an endpoint that does not exist or a
 * stubbed `fetch` — and a stubbed `fetch` in a demo is a demo of the stub. The structural interfaces
 * are the package's actual contract, so implementing them directly is the honest demonstration, and
 * `crud/examples/regions.tsx` is the worked example of the same page against the real store.
 *
 * Everything here is deterministic: row timestamps are literals, no id comes from anything but a
 * counter, and no demo reads the clock.
 */

import {
  AssociationEditor,
  CheckboxField,
  CrudEditor,
  CrudList,
  type CrudRow,
  DeletionValidation,
  FieldIssues,
  fieldText,
  NumberField,
  SelectField,
  TextareaField,
  TextField,
} from "@spy4x/preact-crud"
import type { CrudAssociationStore } from "@spy4x/preact-crud/association-editor"
import type { CrudListStore } from "@spy4x/preact-crud/store"
import type { CrudEditorStore } from "@spy4x/preact-crud/store"
import type { OperationState } from "@spy4x/preact-crud"
import { Button, Cluster, Dropdown, DropdownItem, Stack } from "@spy4x/preact-ui"
import { IconEllipsisVertical } from "@spy4x/preact-icons"
import { computed, type ReadonlySignal, type Signal, signal, useSignal } from "@preact/signals"
import { search } from "@spy4x/platform/universal/text"
import type { FieldIssue, ValidationModel } from "@spy4x/validation/model"
import { type } from "arktype"
import { buildModelStore } from "@spy4x/preact-signals/build-model-store"
import { RemoteEvent } from "@spy4x/preact-signals/types"
import type { ComponentChildren, JSX } from "preact"
import { useMemo } from "preact/hooks"
import type { DemoFragment, DemoProp } from "../registry.ts"

/** The row every editor in this section edits. */
interface Team extends CrudRow {
  id: string | number
  name: string
  members: number
  notes: string
  hiring: boolean
  parentId: number
  deletedAt: Date | null
}

/** One settled operation, the shape the scaffold reads. `result` is never inspected by it. */
function settled(result: unknown, error: string | null = null): OperationState {
  return { inProgress: false, result, error: error === null ? null : { message: error } }
}

/** The blank a `mode="add"` editor starts from, server-owned columns included. */
function blankTeam(): Team {
  return {
    id: 0,
    name: "",
    members: 0,
    notes: "",
    hiring: false,
    parentId: 0,
    deletedAt: null,
  }
}

/** The seed rows: three live and one archived, so both status slices have something in them. */
function seedTeams(): Team[] {
  return [
    { ...blankTeam(), id: 1, name: "Design", members: 4, notes: "Owns the design system." },
    { ...blankTeam(), id: 2, name: "Support", members: 0, parentId: 1 },
    {
      ...blankTeam(),
      id: 3,
      name: "Platform",
      members: 7,
      parentId: 1,
      notes: "Split by product.",
    },
    {
      ...blankTeam(),
      id: 4,
      name: "Research",
      members: 2,
      deletedAt: new Date("2026-01-15T09:00:00.000Z"),
    },
  ]
}

/**
 * An in-memory team store: both slices, the two writes, and a log of what the form submitted.
 *
 * `writes` records what reached the port so a card can show that the port was reached without
 * pretending a server answered. Every write settles synchronously with the row it would have
 * created, patched or ended.
 */
function makeTeamStore() {
  const rows = signal<Team[]>(seedTeams())
  const writes = signal<string[]>([])
  const settledOp = signal<OperationState>(settled(null))
  // The list load settled with its rows: only then may an editor say a row is not found.
  const listOp = signal<OperationState>(settled(seedTeams()))
  const inProgress: ReadonlySignal<OperationState | undefined> = computed(() => undefined)
  let nextId = 100

  const store: CrudListStore<Team> & CrudEditorStore<Team> = {
    list: {
      nonDeleted: computed(() => rows.value.filter((row) => !row.deletedAt)),
      deleted: computed(() => rows.value.filter((row) => Boolean(row.deletedAt))),
    },
    one: {
      byId: (id: string | number) => computed(() => rows.value.find((row) => row.id === id)),
    },
    op: {
      list: listOp,
      create: settledOp,
      update: () => inProgress,
    },
    create: (data) => {
      const created: Team = { ...blankTeam(), ...data, id: nextId++ }
      rows.value = [...rows.value, created]
      writes.value = [...writes.value, `create #${created.id} "${created.name}"`]
      return Promise.resolve({ error: null, result: created })
    },
    update: (id, data) => {
      const before = rows.value.find((row) => row.id === id)
      const updated: Team = { ...blankTeam(), ...data, id }
      rows.value = rows.value.map((row) => (row.id === id ? updated : row))
      writes.value = [
        ...writes.value,
        `update #${id} ("${before?.name ?? "?"}" → "${updated.name}")`,
      ]
      return Promise.resolve({ error: null, result: updated })
    },
  }

  return { store, rows, writes }
}

/** How long a held store answer is kept back before it arrives by itself. */
const HOLD_MS = 8000

/**
 * The association store: the editor slice plus the collection-wide list and the two endings.
 *
 * `list.all` rather than `list.nonDeleted` is the point — the duplicate an association editor has to
 * tell the user about is usually a row removed earlier that can be restored instead of re-created.
 */
function makeAssociationStore() {
  const rows = signal<Team[]>([
    { ...blankTeam(), id: 101, name: "Paper supplier" },
    { ...blankTeam(), id: 102, name: "Print supplier" },
    {
      ...blankTeam(),
      id: 103,
      name: "Ink supplier",
      deletedAt: new Date("2026-02-01T00:00:00.000Z"),
    },
  ])
  const settledOp = signal<OperationState>(settled(null))
  const idle: ReadonlySignal<OperationState | undefined> = computed(() => undefined)
  // How often each ending reached the store, and a hold that keeps an answer back until released,
  // so the card can show what the dialog does while a request is in flight. A held answer also
  // arrives by itself after `HOLD_MS`: the waiting dialog covers the switch that releases it, so
  // without the timer a visitor could not leave the dialog.
  const calls = signal({ delete: 0, undelete: 0 })
  const held = signal(false)
  // Makes both endings fail the way a server would, so the card can show what a refusal looks like.
  const refusing = signal(false)
  const refusal = { error: { message: "the server refused the change" }, result: null }
  // Makes both endings throw, the way a dropped connection does in a store that lets it through.
  const throwing = signal(false)
  let release: (() => void)[] = []
  const answer = <T,>(result: T): Promise<T> =>
    held.value
      ? new Promise((resolve) => {
        const settle = () => resolve(result)
        release.push(settle)
        setTimeout(settle, HOLD_MS)
      })
      : Promise.resolve(result)
  const setHeld = (next: boolean) => {
    held.value = next
    if (next) return
    const waiting = release
    release = []
    for (const settle of waiting) settle()
  }

  const store: CrudAssociationStore<Team> = {
    list: {
      all: rows,
    },
    one: { byId: (id: string | number) => computed(() => rows.value.find((row) => row.id === id)) },
    op: {
      create: settledOp,
      update: () => idle,
      delete: () => idle,
      undelete: () => idle,
    },
    create: (data) => {
      const created: Team = { ...blankTeam(), ...data, id: 200 + rows.value.length }
      rows.value = [...rows.value, created]
      return Promise.resolve({ error: null, result: created })
    },
    update: (id, data) => {
      const current = rows.value.find((row) => row.id === id)
      if (!current) return Promise.resolve({ error: { message: `no row ${id}` }, result: null })
      // A held rename may predate a Delete or Restore.
      const updated: Team = { ...current, ...data, id, deletedAt: current.deletedAt }
      rows.value = rows.value.map((row) => (row.id === id ? updated : row))
      return Promise.resolve({ error: null, result: updated })
    },
    delete: async (id) => {
      calls.value = { ...calls.value, delete: calls.value.delete + 1 }
      const row = rows.value.find((entry) => entry.id === id)
      if (row === undefined) return { error: { message: `no row ${id}` }, result: null }
      const ended: Team = { ...row, deletedAt: new Date("2026-03-01T00:00:00.000Z") }
      await answer(null)
      if (throwing.value) throw new Error("the connection dropped")
      if (refusing.value) return refusal
      rows.value = rows.value.map((entry) => (entry.id === id ? ended : entry))
      return { error: null, result: ended }
    },
    undelete: async (id) => {
      calls.value = { ...calls.value, undelete: calls.value.undelete + 1 }
      const row = rows.value.find((entry) => entry.id === id)
      if (row === undefined) return { error: { message: `no row ${id}` }, result: null }
      const restored: Team = { ...row, deletedAt: null }
      await answer(null)
      if (throwing.value) throw "the connection dropped"
      if (refusing.value) return refusal
      rows.value = rows.value.map((entry) => (entry.id === id ? restored : entry))
      return { error: null, result: restored }
    },
  }

  return { store, rows, calls, held, setHeld, refusing, throwing }
}

/** Teams a team can sit under — the option list of the select row. */
const parentOptions = [
  { value: 0, label: "— none —" },
  { value: 1, label: "Design" },
  { value: 2, label: "Support" },
]

/**
 * The rule `CrudEditorDemo`'s schema adds: Name and Notes must differ.
 *
 * Deliberately artificial, because the point is the *shape* of the failure, not a real business
 * rule: a `.narrow` across the whole model has no field of its own to report against, which is what
 * issue #119 was about. `regionSchema` in `examples/regions.tsx` shows the ordinary, per-field kind;
 * this one is the other kind, and `CrudEditor` files it under `FORM_FIELD` and shows it above Save.
 *
 * `ctx.reject({ message })` rather than `ctx.mustBe(...)`: arktype's default wording for a
 * whole-model `.narrow` failure appends the entire rejected value as JSON — every field the row
 * carries, not just the two this rule is about — and a polite, atomic live region re-reads that
 * whole sentence to a screen reader on every field change that still fails the rule, not only the
 * ones that touch Name or Notes. `ctx.reject` gives the message in full instead, which is what the label
 * policy already asks a caller to do for any string this library shows.
 */
const teamCrossFieldSchema = type({
  name: "string",
  notes: "string",
}).narrow((row, ctx) =>
  row.name !== row.notes || ctx.reject({ message: "Name must differ from Notes" })
)

/** A stricter schema a demo swaps in, to show that a new `schema` re-validates the form at once. */
const bigTeamSchema = teamCrossFieldSchema.and({
  members: type("number > 10").configure({ message: "A team needs more than 10 members" }),
})

/** One editor's own model and validation signals. Local to a demo, never module-level. */
function useTeamForm(initial: Team = blankTeam()) {
  const vm = useSignal<Team>(initial)
  const vl = useSignal<ValidationModel<Team>>({})
  return { vm, vl }
}

/** A caption under a demo: what the demo's model holds, or what to try. */
function Caption(
  { children, e2e }: { children: ComponentChildren; e2e?: string },
): JSX.Element {
  return <p class="text-xs text-muted" data-e2e={e2e}>{children}</p>
}

/** The four field rows bound to one live model, with the model printed under them. */
function TeamFieldsDemo() {
  const { vm, vl } = useTeamForm({ ...blankTeam(), name: "Design", members: 4, parentId: 1 })

  return (
    <Stack>
      <div class="grid grid-cols-1 gap-6 sm:grid-cols-6">
        <TextField vm={vm} vl={vl} name="name" label="Name" placeholder="Design" />
        <NumberField vm={vm} vl={vl} name="members" label="Members" />
        <SelectField
          vm={vm}
          vl={vl}
          name="parentId"
          label="Parent team"
          options={parentOptions}
          placeholder="— none —"
        />
        <CheckboxField vm={vm} vl={vl} name="hiring" label="Hiring" />
        <TextareaField vm={vm} vl={vl} name="notes" label="Notes" rows={3} />
      </div>
      <Caption e2e="model">
        name: {fieldText(vm.value.name)} · members: {fieldText(vm.value.members)} · parentId:{" "}
        {fieldText(vm.value.parentId)} · hiring: {vm.value.hiring ? "on" : "off"} · notes:{" "}
        {fieldText(vm.value.notes) || "(empty)"}
      </Caption>
    </Stack>
  )
}

/**
 * One field row, buttons that write issues into its validation model, and the same issues rendered
 * a second time through `FieldIssues` with a custom `renderIssue`.
 */
function FieldIssueDemo() {
  const { vm, vl } = useTeamForm()

  const addIssue = (type: string) => {
    vl.value = {
      ...vl.value,
      name: { ...vl.value.name, [type]: { message: `${type} on name`, payload: 2 } },
    }
  }

  return (
    <Stack>
      <TextField vm={vm} vl={vl} name="name" label="Name" />
      <Stack gap="sm" class="items-start">
        <Button variant="outline" size="sm" onClick={() => addIssue("SCHEMA")}>
          Add a SCHEMA issue
        </Button>
        <Button variant="outline" size="sm" onClick={() => addIssue("NOT_UNIQUE")}>
          Add a NOT_UNIQUE issue
        </Button>
        <Button variant="ghost" size="sm" onClick={() => vl.value = {}}>Clear</Button>
      </Stack>
      <Stack gap="xs">
        <Caption>The same issues through a custom renderIssue:</Caption>
        <FieldIssues
          vl={vl}
          name="name"
          renderIssue={(issue: FieldIssue, type: string) => (
            <p key={type} class="text-sm text-danger">
              {type}: {issue.message}
              {issue.payload !== undefined ? ` (see row ${issue.payload})` : ""}
            </p>
          )}
        />
      </Stack>
    </Stack>
  )
}

/**
 * One editor in `mode="add"`, with its slot functions, and the write it performed printed below.
 * A held create and a switch to editing team #1 show that a late answer does not call `onCreated`,
 * and that a late refusal reaches `onSaveError` rather than team #1's form.
 */
function CrudEditorDemo() {
  // `useMemo` rather than a bare call: a save writes the `created` signal this component reads, so a
  // save re-renders the card, and a fresh `makeTeamStore()` on that render would reset the log.
  const { store, writes, rows } = useMemo(() => makeTeamStore(), [])
  const created = useSignal("nothing created yet")
  const lateFailure = useSignal("nothing yet")
  // The same store with a `create` the button below can make fail, the way a server would.
  const refusing = useSignal(false)
  // Holds the store's answer to a create until released, so the editor can leave add mode mid-save.
  const holdingCreate = useSignal(false)
  const heldCreates = useMemo<(() => void)[]>(() => [], [])
  const setHoldingCreate = (next: boolean) => {
    holdingCreate.value = next
    if (!next) heldCreates.splice(0).forEach((release) => release())
  }
  const editing = useSignal(false)
  const switchToCreated = useSignal(false)
  const createdId = useSignal<string | number | null>(null)
  const unmounted = useSignal(false)
  const creating = useSignal(false)
  const demoStore = useMemo<CrudEditorStore<Team>>(() => ({
    ...store,
    op: {
      ...store.op,
      create: computed(() =>
        creating.value ? { inProgress: true, result: null, error: null } : store.op.create.value
      ),
    },
    create: (data) => {
      const answer = () =>
        refusing.value
          ? Promise.resolve({ error: { message: "the server refused the row" }, result: null })
          : store.create(data)
      if (!holdingCreate.value) return answer()
      creating.value = true
      return new Promise((resolve) =>
        heldCreates.push(() => {
          creating.value = false
          resolve(answer())
        })
      )
    },
  }), [])
  const modeProps = editing.value
    ? { mode: "edit", editId: 1 } as const
    : createdId.value !== null
    ? { mode: "edit", editId: createdId.value } as const
    : { mode: "add" } as const

  return (
    <Stack data-e2e="add-demo">
      <Cluster>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={refusing.value}
          data-e2e="refuse-saves"
          onClick={() => refusing.value = !refusing.value}
        >
          Make the store refuse every save
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={holdingCreate.value}
          data-e2e="hold-create"
          onClick={() => setHoldingCreate(!holdingCreate.value)}
        >
          Hold the store's answer to creates
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={editing.value}
          data-e2e="edit-instead"
          onClick={() => {
            editing.value = !editing.value
            createdId.value = null
          }}
        >
          Edit team #1 in the same editor
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={switchToCreated.value}
          data-e2e="switch-to-created"
          onClick={() => switchToCreated.value = !switchToCreated.value}
        >
          Open the created team after saving
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={unmounted.value}
          data-e2e="unmount-editor"
          onClick={() => unmounted.value = !unmounted.value}
        >
          Unmount the editor
        </Button>
      </Cluster>
      {!unmounted.value && (
        <CrudEditor
          // Not keyed: leaving add mode reloads the same mounted editor, as a router that keeps it does.
          store={demoStore}
          {...modeProps}
          blank={blankTeam()}
          schema={teamCrossFieldSchema}
          entity="Team"
          title={modeProps.mode === "edit" ? "Edit a team" : "Add a team"}
          headingLevel={4}
          cancelHref="#crud"
          canChange={() => true}
          saveErrorLabel="The team was not saved"
          onCreated={(row, draft) => {
            created.value = draft === undefined
              ? `#${row.id} "${row.name}"`
              : `#${row.id} "${row.name}" (draft: "${draft.name}")`
            if (switchToCreated.value) createdId.value = row.id
          }}
          onSaveError={({ values, error }) =>
            lateFailure.value = `"${values.name}" — ${error.message}`}
          notice={() => (
            // `notice` renders straight after the component's field grid, which leaves the gap to it.
            <p class="mt-4 text-xs text-muted">
              A <code>notice</code> slot sits between the fields and the footer.
            </p>
          )}
          footerSlot={() => (
            // `footerSlot` renders first in the component's footer row; `me-auto` pushes the buttons
            // to the far end, as the footer's own layout expects.
            <span class="me-auto text-xs text-muted">
              <code>footerSlot</code> sits before Cancel and Save
            </span>
          )}
        >
          {({ vm, vl }) => (
            <>
              <TextField vm={vm} vl={vl} name="name" label="Name" />
              <TextField
                vm={vm}
                vl={vl}
                name="notes"
                label="Notes"
                hint="Must differ from Name"
              />
              <NumberField vm={vm} vl={vl} name="members" label="Members" />
            </>
          )}
        </CrudEditor>
      )}
      <Stack gap="xs" class="text-xs text-muted" data-e2e="model">
        <p>onCreated received: {created.value}</p>
        <p>onSaveError received: {lateFailure.value}</p>
        <p>
          the create port logged:{" "}
          {writes.value.length === 0 ? "nothing yet" : writes.value.join(", ")}
        </p>
        <p>rows in the store: {rows.value.length} (4 before the first save)</p>
      </Stack>
    </Stack>
  )
}

/** A row keyed the way the house rules key every row: by a version 7 UUID string. */
const uuidTeamSchema = type({
  id: "string.uuid.v7",
  name: "1 <= string <= 60",
  members: "number.integer >= 0",
  deletedAt: "null",
})

type UuidTeam = typeof uuidTeamSchema.infer

/** Fixed ids rather than fresh ones, so every render and every screenshot shows the same rows. */
const uuidTeams: UuidTeam[] = [
  { id: "019a1f2e-6c00-7a10-8b2c-3d4e5f607181", name: "Billing", members: 3, deletedAt: null },
  { id: "019a1f2e-6c01-7b20-9c3d-4e5f60718292", name: "Payroll", members: 5, deletedAt: null },
]

/**
 * A real `buildModelStore` over UUID-keyed rows, with a `fetch` that answers a `PATCH` the way a
 * server would: the row it holds, with the body merged in.
 */
function makeUuidTeamStore() {
  const held = new Map(uuidTeams.map((team) => [team.id, team]))
  const answer: typeof fetch = (input, init) => {
    const id = decodeURIComponent(String(input).split("/").pop() ?? "")
    const row = { ...held.get(id), ...JSON.parse(String(init?.body ?? "{}")), id }
    held.set(id, row)
    return Promise.resolve(Response.json(row))
  }
  const editable = uuidTeamSchema.omit("id", "deletedAt")
  const store = buildModelStore({
    model: "team",
    endpoint: "/api/teams",
    schemas: { full: uuidTeamSchema, create: editable, update: editable },
    fetch: answer,
  })
  void store.onWs(uuidTeams, RemoteEvent.LIST)
  return store
}

/** `CrudList` and `CrudEditor` over the same store, both keyed by UUID strings end to end. */
function CrudUuidDemo() {
  const store = useMemo(() => makeUuidTeamStore(), [])
  const editing = useSignal<string>(uuidTeams[0].id)

  return (
    <Stack data-e2e="uuid-demo">
      <CrudList
        store={store}
        title="Teams keyed by UUID"
        headingLevel={4}
        match={(row, word) => search(row.name, word)}
        statusFilter={false}
        class="w-full"
        header={
          <>
            <th scope="col" class="text-start">Name</th>
            <th scope="col" class="text-start">Members</th>
            <th scope="col" class="hidden text-start sm:table-cell">Id</th>
          </>
        }
        row={(row) => (
          <>
            <td class="text-foreground">{row.name}</td>
            <td class="tabular-nums">{row.members}</td>
            {/* A phone has room for the name, the count and the button; the id joins from `sm`. */}
            <td class="hidden sm:table-cell">
              {/* Last eight characters: a version 7 UUID starts with its timestamp. */}
              <code class="text-xs" title={row.id}>
                <span aria-hidden="true">…{row.id.slice(-8)}</span>
                <span class="sr-only">{row.id}</span>
              </code>
            </td>
          </>
        )}
        actions={(row) => (
          <Button
            variant="outline"
            size="sm"
            aria-pressed={editing.value === row.id}
            onClick={() => editing.value = row.id}
          >
            Edit {row.name}
          </Button>
        )}
      />
      <CrudEditor
        store={store}
        mode="edit"
        editId={editing.value}
        blank={uuidTeams[0]}
        schema={uuidTeamSchema}
        entity="Team"
        headingLevel={4}
        cancelHref="#crud"
      >
        {({ vm, vl }) => (
          <>
            <TextField vm={vm} vl={vl} name="name" label="Name" />
            <NumberField
              vm={vm}
              vl={vl}
              name="members"
              label="Members"
              hint="Type 1e3 and press Enter: the list shows 1000"
            />
          </>
        )}
      </CrudEditor>
    </Stack>
  )
}

/**
 * One editor in `mode="edit"` whose archive checkbox is blocked by one entity, so ticking it shows
 * the list of what has to be archived first.
 */
function CrudEditorArchiveDemo() {
  const { store, rows, writes } = useMemo(() => makeTeamStore(), [])
  const readOnly = useSignal(false)
  const worded = useSignal(false)
  const wordedConflict = useSignal(false)
  const missing = useSignal(false)
  const other = useSignal(false)
  const strict = useSignal(false)
  const childrenLoaded = useSignal(true)
  const childActive = useSignal(true)
  // Keeps the list loading, the way a cold edit link meets a store that has not answered yet.
  const loading = useSignal(false)
  const failedLoad = useSignal(false)
  const throwSave = useSignal(false)
  // Holds the store's answer to an update until released, so a row can be switched mid-save.
  const holdingSave = useSignal(false)
  const heldSaves = useMemo<(() => void)[]>(() => [], [])
  const setHoldingSave = (next: boolean) => {
    holdingSave.value = next
    if (!next) heldSaves.splice(0).forEach((release) => release())
  }
  // The row whose held update is in flight, reported through `op.update` as a real store does.
  const savingId = useSignal<string | number | null>(null)
  const demoStore = useMemo<CrudEditorStore<Team>>(() => ({
    ...store,
    update: (id, data) => {
      if (throwSave.value) throw new Error("internal details")
      if (!holdingSave.value) return store.update(id, data)
      savingId.value = id
      return new Promise((resolve) =>
        heldSaves.push(() => {
          savingId.value = null
          resolve(store.update(id, data))
        })
      )
    },
    one: {
      byId: (id) =>
        computed(() => loading.value || failedLoad.value ? undefined : store.one.byId(id).value),
    },
    op: {
      ...store.op,
      update: (id) =>
        computed(() =>
          savingId.value === id ? { inProgress: true, result: null, error: null } : undefined
        ),
      list: computed(() =>
        failedLoad.value
          ? { inProgress: false, result: null, error: { message: "internal details" } }
          : loading.value
          ? { inProgress: true, result: null, error: null }
          : store.op.list.value
      ),
    },
  }), [])
  const editId = missing.value ? 999 : other.value ? 2 : 1
  const held = rows.value.find((row) => row.id === editId)
  const updateStoreRow = (patch: Partial<Team>) => {
    rows.value = rows.value.map((row) =>
      row.id === editId ? { ...structuredClone(row), ...patch } : row
    )
  }

  return (
    <Stack data-e2e="archive-demo">
      <Cluster>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={worded.value}
          data-e2e="word-block"
          onClick={() => worded.value = !worded.value}
        >
          Word the blocked archive as the app would
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={wordedConflict.value}
          data-e2e="word-conflict"
          onClick={() => wordedConflict.value = !wordedConflict.value}
        >
          Word the conflict notice as the app would
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="remote-notes"
          onClick={() => updateStoreRow({ notes: "Updated by a colleague." })}
        >
          Update notes elsewhere
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="remote-name"
          onClick={() => updateStoreRow({ name: "Renamed elsewhere" })}
        >
          Rename team elsewhere
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="remote-archive"
          onClick={() => updateStoreRow({ deletedAt: new Date("2026-03-01T10:00:00.000Z") })}
        >
          Archive team elsewhere
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={missing.value}
          data-e2e="missing-row"
          onClick={() => missing.value = !missing.value}
        >
          Edit a team the store does not hold
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={other.value}
          data-e2e="other-row"
          onClick={() => other.value = !other.value}
        >
          Edit the Support team in the same editor
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={loading.value}
          data-e2e="hold-list"
          onClick={() => loading.value = !loading.value}
        >
          Keep the list loading
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="fail-load"
          onClick={() => {
            missing.value = false
            if (!loading.value) other.value = !other.value
            failedLoad.value = true
          }}
        >
          {loading.value ? "Fail this load" : "Fail to load the other team"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={throwSave.value}
          data-e2e="throw-save"
          onClick={() => throwSave.value = !throwSave.value}
        >
          Throw an exception on Save
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={holdingSave.value}
          data-e2e="hold-save"
          onClick={() => setHoldingSave(!holdingSave.value)}
        >
          Hold the store's answer to updates
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={readOnly.value}
          data-e2e="read-only"
          onClick={() => readOnly.value = !readOnly.value}
        >
          View as someone who may not change the team
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={strict.value}
          data-e2e="strict-schema"
          onClick={() => strict.value = !strict.value}
        >
          Require more than 10 members
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={!childrenLoaded.value}
          data-e2e="children-loading"
          onClick={() => childrenLoaded.value = !childrenLoaded.value}
        >
          Hold the child teams while they load
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={!childActive.value}
          data-e2e="archive-child"
          onClick={() => childActive.value = !childActive.value}
        >
          Archive the last child team
        </Button>
      </Cluster>
      {
        // Above the editor, so the editor stays the demo's last child: nothing may sit under its form.
      }
      <Stack gap="xs" class="text-xs text-muted" data-e2e="stored">
        <p>
          team #{editId} in the store: {held === undefined
            ? "none"
            : `"${held.name}", ${held.members} members, notes "${held.notes}", ${
              held.deletedAt ? "archived" : "active"
            }`}
        </p>
        <p>
          the update port logged:{" "}
          {writes.value.length === 0 ? "nothing yet" : writes.value.join(", ")}
        </p>
      </Stack>
      <CrudEditor
        // Not keyed: a new `editId` reloads the same mounted editor, as a router that keeps it does.
        store={demoStore}
        mode="edit"
        editId={editId}
        blank={blankTeam()}
        schema={strict.value ? bigTeamSchema : teamCrossFieldSchema}
        entity="Team"
        title="Edit a team"
        headingLevel={4}
        cancelHref="#crud"
        saveLabel="Save the team"
        onRetryLoad={() => {
          failedLoad.value = false
        }}
        labels={{ retryLabel: "Try loading the team again" }}
        notFoundLabel={missing.value ? "That team is no longer here" : undefined}
        changedElsewhereLabel={wordedConflict.value
          ? "Another person edited this team. Your draft stays here."
          : undefined}
        canChange={() => !readOnly.value}
        archive={{
          blockedLabel: worded.value ? "Move these out of the team first:" : undefined,
          dependencies: (row) =>
            row.id === 1 && childrenLoaded.value && childActive.value
              ? [{ kind: "Teams", values: [{ title: "Support", url: "#crud" }] }]
              : [],
        }}
      >
        {({ vm, vl }) => (
          <>
            <TextField vm={vm} vl={vl} name="name" label="Name" />
            <NumberField vm={vm} vl={vl} name="members" label="Members" />
            <TextField vm={vm} vl={vl} name="notes" label="Notes" />
          </>
        )}
      </CrudEditor>
    </Stack>
  )
}

/** One association editor whose conflict port reports the row a new one would duplicate. */
function AssociationEditorDemo() {
  // `useMemo` rather than a bare call: the caption below reads `rows`, so a save or a restore
  // re-renders the card, and a fresh `makeAssociationStore()` on that render would drop the change.
  const { store, rows, calls, held, setHeld, refusing, throwing } = useMemo(
    () => makeAssociationStore(),
    [],
  )
  const removed = rows.value.filter((row) => Boolean(row.deletedAt)).length
  const editing = useSignal(false)
  const otherRow = useSignal(false)
  const refusingSaves = useSignal(false)
  const holdingSaves = useSignal(false)
  const heldSaves = useSignal<{ id: string | number; release: () => void }[]>([])
  const lateSaveErrors = useSignal(new Map<Team["id"], { name: string; message: string }>())
  const setHoldingSaves = (next: boolean) => {
    holdingSaves.value = next
    if (next) return
    const pending = heldSaves.value
    heldSaves.value = []
    for (const save of pending) save.release()
  }
  const demoStore = useMemo<CrudAssociationStore<Team>>(() => ({
    ...store,
    op: {
      ...store.op,
      update: (id) =>
        computed(() =>
          heldSaves.value.some((save) => save.id === id)
            ? { inProgress: true, result: null, error: null }
            : undefined
        ),
    },
    update: (id, data) => {
      const answer = async () => {
        if (refusingSaves.value) {
          return { error: { message: "the server refused the change" }, result: null }
        }
        const saved = await store.update(id, data)
        if (!saved.error && lateSaveErrors.value.has(id)) {
          const remaining = new Map(lateSaveErrors.value)
          remaining.delete(id)
          lateSaveErrors.value = remaining
        }
        return saved
      }
      if (!holdingSaves.value) return answer()
      return new Promise((resolve) => {
        heldSaves.value = [...heldSaves.value, { id, release: () => resolve(answer()) }]
      })
    },
  }), [])
  // Everything but the mode. The row being edited is not its own duplicate.
  const shared = {
    store: demoStore,
    blank: blankTeam(),
    entity: "supplier association",
    cancelHref: "#crud",
    headingLevel: 4,
    conflictField: "name",
    conflict: (row: Team, all: Team[]) =>
      all.find((entry) => entry.id !== row.id && entry.name === row.name),
    conflictMessage: "A supplier with that name already exists.",
    conflictRemovedMessage: "That supplier existed before and was removed — restore it instead.",
    onSaveError: ({ editId, values, error }: {
      editId: string | number | undefined
      values: Team
      error: { message: string }
    }) => {
      lateSaveErrors.value = new Map(lateSaveErrors.value).set(editId ?? "add", {
        name: values.name,
        message: error.message,
      })
    },
    children: ({ vm, vl }: { vm: Signal<Team>; vl: ReadonlySignal<ValidationModel<Team>> }) => (
      <TextField vm={vm} vl={vl} name="name" label="Supplier name" />
    ),
  } as const

  return (
    <Stack>
      <Button
        variant="outline"
        size="sm"
        class="self-start"
        aria-pressed={editing.value}
        data-e2e="edit-association"
        onClick={() => editing.value = !editing.value}
      >
        Edit an existing association, which adds Delete
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="self-start"
        aria-pressed={otherRow.value}
        data-e2e="other-association"
        onClick={() => otherRow.value = !otherRow.value}
      >
        Edit the other supplier in the same editor
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="self-start"
        aria-pressed={held.value}
        data-e2e="hold-answers"
        onClick={() => setHeld(!held.value)}
      >
        Hold the store's answers for {HOLD_MS / 1000} seconds, to see a dialog wait
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="self-start"
        aria-pressed={holdingSaves.value}
        data-e2e="hold-association-saves"
        data-pending={heldSaves.value.length}
        onClick={() => setHoldingSaves(!holdingSaves.value)}
      >
        Hold the store's answer to association saves
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="self-start"
        aria-pressed={refusingSaves.value}
        data-e2e="refuse-association-saves"
        onClick={() => refusingSaves.value = !refusingSaves.value}
      >
        Make the store refuse association saves
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="self-start"
        aria-pressed={refusing.value}
        data-e2e="refuse-endings"
        onClick={() => refusing.value = !refusing.value}
      >
        Make the store refuse Delete and Restore
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="self-start"
        aria-pressed={throwing.value}
        data-e2e="throw-endings"
        onClick={() => throwing.value = !throwing.value}
      >
        Make the store throw on Delete and Restore
      </Button>
      {
        // Keyed by mode only, so switching between rows 102 and 101 reuses the same mounted editor.
        editing.value
          ? (
            <AssociationEditor
              key="edit"
              {...shared}
              mode="edit"
              editId={otherRow.value ? 101 : 102}
              title="Edit a supplier"
              // The edit form words its two dialogs itself; the add form keeps the defaults.
              confirmDeleteTitle="Detach this supplier?"
              confirmDelete="It can be attached again later."
              confirmRestoreTitle="Attach this supplier again?"
              confirmRestore="It comes back as it was."
              confirmCancelLabel="Keep it as it is"
              confirmCloseLabel="Close the question"
              restoreErrorLabel="The supplier was not attached again"
              removedLabel={(ago) => `Detached ${ago}`}
            />
          )
          : <AssociationEditor key="add" {...shared} mode="add" title="Add a supplier" />
      }
      <Caption>
        Type <code>Paper supplier</code> for a duplicate, or <code>Ink supplier</code>{" "}
        for one that was removed.
      </Caption>
      <Caption e2e="association-rows">
        The conflict port scans {rows.value.length} rows, {removed}{" "}
        of them removed. A save adds one.
      </Caption>
      <Caption e2e="association-calls">
        The store was asked to delete {calls.value.delete} times and to restore{" "}
        {calls.value.undelete} times.
      </Caption>
      <Caption e2e="association-save-error">
        onSaveError received: {lateSaveErrors.value.size === 0
          ? "nothing yet"
          : [...lateSaveErrors.value].map(([id, error]) => (
            <span key={id} class="block pt-1 wrap-anywhere">
              <strong>#{id}</strong> "<bdi>{error.name}</bdi>" — {error.message}
            </span>
          ))}
      </Caption>
    </Stack>
  )
}

/**
 * The blocked-archive block, with a dependency list the reader can fill in to see it appear, plus a
 * second button that re-renders this demo for a reason that has nothing to do with the dependency
 * list — the same kind of re-render a keystroke in another field would cause in a real form — so
 * the block visibly does not move when it fires.
 */
function DeletionValidationDemo() {
  const blocked = useSignal(false)
  const worded = useSignal(false)
  const renders = useSignal(0)
  const dependencies = [
    {
      kind: "Projects",
      values: [
        { title: "Launch plan", url: "#crud" },
        { title: "Help centre", url: "#crud" },
      ],
    },
    { kind: "Schedules", values: [{ title: "Weekly summary", url: "#crud" }] },
  ]

  return (
    <Stack>
      <Stack gap="sm" class="items-start">
        <Button variant="outline" size="sm" onClick={() => blocked.value = !blocked.value}>
          {blocked.value ? "Empty the dependency list" : "Restore the dependency list"}
        </Button>
        <Button variant="outline" size="sm" onClick={() => renders.value++}>
          Re-render for an unrelated reason
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-pressed={worded.value}
          data-e2e="word-label"
          onClick={() => worded.value = !worded.value}
        >
          Head the list with the app's own sentence
        </Button>
      </Stack>
      <DeletionValidation
        dependencies={blocked.value ? dependencies : []}
        model="Team"
        label={worded.value ? "This team is still used by:" : undefined}
        // Under this card's own `<h3>`.
        headingLevel={4}
      />
      <Caption>
        {blocked.value ? "" : "An empty list shows nothing. "}Re-rendered {renders.value}{" "}
        time{renders.value === 1 ? "" : "s"} for an unrelated reason.
      </Caption>
    </Stack>
  )
}

/** The list, its search box, the status filter and the per-row actions menu. */
function CrudListDemo() {
  // Memoized like the editor demos' stores: nothing re-renders this card today, but a bare call
  // would silently reset the rows the first time something did.
  const { store } = useMemo(() => makeTeamStore(), [])
  const query = useSignal("")
  const patient = useSignal(false)
  const paged = useSignal(false)

  return (
    <Stack>
      <Button
        variant="outline"
        size="sm"
        class="self-start"
        aria-pressed={paged.value}
        data-e2e="page-rows"
        onClick={() => paged.value = !paged.value}
      >
        Show two rows a page
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="self-start"
        data-e2e="clear-search"
        onClick={() => query.value = ""}
      >
        Clear the search from outside the list, as a page's own link would
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="self-start"
        aria-pressed={patient.value}
        data-e2e="patient-search"
        onClick={() => patient.value = !patient.value}
      >
        Search only on Enter or the button
      </Button>
      <CrudList
        store={store}
        title="Teams"
        headingLevel={4}
        match={(row, word) => search(row.name, word)}
        query={query}
        searchDelay={patient.value ? 60_000 : undefined}
        searchLabel="Search teams"
        searchFieldLabel="Team name"
        pageSize={paged.value ? 2 : undefined}
        paginationLabels={{ label: "Pages of teams" }}
        emptyTitle="No teams yet"
        noMatchTitle="No team has that name"
        noMatchDescription="Search for part of a team's name."
        // In a flex column the list's own `mx-auto` would size it to its content, past a phone's edge.
        class="w-full"
        addHref="#crud"
        canAdd={() => true}
        header={
          <>
            <th scope="col" class="text-start">Name</th>
            <th scope="col" class="text-start">Members</th>
          </>
        }
        row={(row) => (
          <>
            <td class="text-foreground">{row.name}</td>
            <td class="tabular-nums">{row.members}</td>
          </>
        )}
        actions={(row) => (
          <Dropdown
            trigger={<IconEllipsisVertical />}
            triggerLabel={`Actions for ${row.name}`}
            menuLabel={`Actions for ${row.name}`}
          >
            <DropdownItem href={`#crud-${row.id}`}>Edit</DropdownItem>
            <DropdownItem onClick={() => {}}>Duplicate</DropdownItem>
            <DropdownItem danger onClick={() => {}}>Archive</DropdownItem>
          </Dropdown>
        )}
      />
    </Stack>
  )
}

/** The numeric row on its own, so the parse rule is the thing on screen. */
function NumberFieldDemo() {
  const { vm, vl } = useTeamForm({ ...blankTeam(), members: 4 })
  return (
    <Stack gap="sm" class="max-w-sm">
      <NumberField
        vm={vm}
        vl={vl}
        name="members"
        label="Members"
        hint="Clear the box, then click away: the model holds null"
      />
      <Caption e2e="model">members in the model: {JSON.stringify(vm.value.members)}</Caption>
    </Stack>
  )
}

/** The select row, seeded with a foreign key one of its options really carries. */
function SelectFieldDemo() {
  const { vm, vl } = useTeamForm({ ...blankTeam(), parentId: 2 })
  return (
    <Stack gap="sm" class="max-w-sm">
      <SelectField
        vm={vm}
        vl={vl}
        name="parentId"
        label="Parent team"
        options={parentOptions}
        placeholder="— none —"
      />
      <Caption e2e="model">
        parentId in the model: {fieldText(vm.value.parentId)} ({typeof vm.value.parentId})
      </Caption>
    </Stack>
  )
}

/** The checkbox row, on a model whose field is already true. */
function CheckboxFieldDemo() {
  const { vm, vl } = useTeamForm({ ...blankTeam(), hiring: true })
  return (
    <Stack gap="sm" class="max-w-sm">
      <CheckboxField vm={vm} vl={vl} name="hiring" label="Hiring" />
      <Caption e2e="model">hiring in the model: {vm.value.hiring ? "on" : "off"}</Caption>
    </Stack>
  )
}

/** The multi-line row, on a model with a note in it. */
function TextareaFieldDemo() {
  const { vm, vl } = useTeamForm({ ...blankTeam(), notes: "Runs the night shift." })
  return (
    <Stack gap="sm" class="max-w-sm">
      <TextareaField vm={vm} vl={vl} name="notes" label="Notes" rows={3} />
      <Caption e2e="model">notes in the model: {fieldText(vm.value.notes) || "(empty)"}</Caption>
    </Stack>
  )
}

/** The props every field row takes, shown on each of the five field cards. */
const fieldRowProps: DemoProp[] = [
  { name: "vm", type: "Signal<M>", description: "The model the row reads and writes." },
  {
    name: "vl",
    type: "ReadonlySignal<ValidationModel<M>>",
    description: "The validation model whose issues the row shows.",
  },
  { name: "name", type: "keyof M", description: "The field of the model this row edits." },
  { name: "label", type: "string", description: "The label, which names the control." },
  { name: "hint", type: "ComponentChildren", description: "Helper text under the control." },
  {
    name: "span",
    type: "string",
    default: `"sm:col-span-3"`,
    description: "The row's cell in the editor's six-column grid.",
  },
  {
    name: "inputClass",
    type: "string",
    default: "none",
    description: "Extra utilities merged onto the control's own class.",
  },
  {
    name: "renderIssue",
    type: "(issue: FieldIssue, type: string) => ComponentChildren",
    default: "a red paragraph",
    description:
      "Renders one issue under the control, such as a message with a link to the row it collides with.",
  },
]

export const crudDemos = {
  CrudList: {
    summary:
      "A resource list read from a store: title, count, search box, Active and Archived filter, an add link, and a table whose header, cells and row actions you supply.",
    wide: true,
    props: [
      { name: "title", type: "string", description: "The list's heading." },
      {
        name: "titleSlot",
        type: "ComponentChildren",
        default: "the title",
        description:
          "Drawn in the heading in place of the title, such as the parent row's name; `title` stays its tooltip.",
      },
      {
        name: "badge",
        type: "ComponentChildren | false",
        default: "the row count",
        description: "The badge after the title; `false` hides it.",
      },
      {
        name: "store",
        type: "CrudListStore<M>",
        description:
          "The active and archived rows and their load state; pass `rows`, a plain signal, instead for a list with no archive.",
      },
      {
        name: "rows / error",
        type: "ReadonlySignal<M[]> / ReadonlySignal<StoreErrorLike | null>",
        description:
          "Instead of `store`: the rows of a list with no archive, which turns the status filter off, and the failure to show above the table.",
      },
      {
        name: "match",
        type: "(row: M, word: string) => boolean",
        description: "Whether a row matches one word of the search; every word must match.",
      },
      { name: "header", type: "ComponentChildren", description: "The table's header cells." },
      { name: "row", type: "(row: M) => ComponentChildren", description: "One row's cells." },
      {
        name: "actions",
        type: "(row: M) => ComponentChildren",
        default: "no actions column",
        description: "The row's actions, usually a `Dropdown` menu.",
      },
      {
        name: "addHref",
        type: "string",
        default: "no add link",
        description: "Where the add link leads; `canAdd` decides whether it shows.",
      },
      {
        name: "canAdd",
        type: "() => boolean",
        default: "may add",
        description: "Whether the viewer may add a row; returning `false` hides the add link.",
      },
      {
        name: "searchPlaceholder",
        type: "string",
        default: `"Search"`,
        description: "The search box's placeholder, and its name when `searchFieldLabel` is unset.",
      },
      {
        name: "searchDelay",
        type: "number",
        default: "300",
        description:
          "Milliseconds to wait after typing, including text entered before hydration. Enter and the Search button search at once.",
      },
      {
        name: "status",
        type: "Signal<CrudStatus>",
        default: "a signal of the list's own",
        description:
          "The Active or Archived filter sits beside search and wraps below it on narrow screens. Pass a signal to keep the filter in the address, as `query` does for search.",
      },
      {
        name: "searchLabel",
        type: "string",
        default: `"Search"`,
        description: "The Search button's name, for a screen reader and the tooltip.",
      },
      {
        name: "searchFieldLabel",
        type: "string",
        default: "the placeholder",
        description: "The search field's name for a screen reader.",
      },
      {
        name: "headingLevel",
        type: "1 | 2 | 3 | 4 | 5 | 6",
        default: "1",
        description: "The level of the title's heading; pick another when the page has its `<h1>`.",
      },
      {
        name: "pageSize",
        type: "number",
        default: "every row",
        description:
          "Rows a page; with it a pager sits under the table. `paginationLabels` words the pager.",
      },
      {
        name: "page",
        type: "Signal<number>",
        default: "a signal of the list's own",
        description:
          "The page number, so the address can own it. The list writes it on a press of the pager, and sets it to 1 together with its own search or status change; a `query` changed from outside leaves it alone.",
      },
      {
        name: "loading",
        type: "ReadonlySignal<boolean>",
        default: "none",
        description:
          "With `rows`, true while the rows are on their way: the empty state waits. A `store` says so itself, through its list load.",
      },
      {
        name: "emptyTitle",
        type: "string",
        default: `"Nothing here yet"`,
        description:
          "Shown in place of the table when the list has no row; `emptyDescription` adds a second line.",
      },
      {
        name: "emptyDescription",
        type: "string",
        default: "none",
        description: "The second line under `emptyTitle`, usually what to do about it.",
      },
      {
        name: "noMatchTitle",
        type: "string",
        default: `"Nothing matches your search"`,
        description:
          "Shown in place of the table when the search leaves no row; `noMatchDescription` adds a second line.",
      },
      {
        name: "resultCountLabel",
        type: "(count: number) => string",
        default: `"1 result" / "N results"`,
        description:
          "What a screen reader hears after a search or a status change: every matching row, not one page's.",
      },
    ],
    snippet: `<CrudList
  title="Teams"
  store={teamStore}
  match={(row, word) => search(row.name, word)}
  query={query}
  searchLabel="Search teams"
  searchFieldLabel="Team name"
  pageSize={25}
  emptyTitle="No teams yet"
  noMatchTitle="No team has that name"
  header={<th scope="col">Name</th>}
  row={(row) => <td>{row.name}</td>}
  actions={(row) => (
    <Dropdown
      trigger={<IconEllipsisVertical />}
      triggerLabel={\`Actions for \${row.name}\`}
      menuLabel={\`Actions for \${row.name}\`}
    >
      <DropdownItem href={\`/teams/\${row.id}/edit\`}>Edit</DropdownItem>
    </Dropdown>
  )}
/>`,
    render: () => <CrudListDemo />,
  },
  CrudEditor: {
    summary:
      "The add and edit form loads one row and validates every change. On phones, Cancel sits above a full-width Save button.",
    wide: true,
    props: [
      {
        name: "store",
        type: "CrudEditorStore<M>",
        description:
          "Reads and saves the row. A change to the optional `sessionGeneration` signal clears drafts, errors and pending save results.",
      },
      {
        name: "mode",
        type: `"add" | "edit"`,
        description: "Whether the form creates a row or edits the one `editId` names.",
      },
      {
        name: "entity",
        type: "string",
        description: "The row's kind, used in the default title and messages.",
      },
      {
        name: "cancelHref",
        type: "string",
        description: "Where Cancel leads; a read-only viewer keeps this link.",
      },
      { name: "blank", type: "M", description: "The row an add form starts from." },
      {
        name: "canChange",
        type: "() => boolean",
        default: "may change",
        description:
          "Whether the viewer may change the row; `false` disables the fields and leaves Cancel alone in the footer.",
      },
      {
        name: "onRetryLoad",
        type: "() => void | Promise<void>",
        description:
          "If focus stays on Retry, it moves to the first editable field when the row loads. If you tab to Cancel, focus stays there even if the retry fails. When the fields return, the editor keeps the focused link in view.",
      },
      {
        name: "labels",
        type: "object",
        description:
          "Override loadErrorLabel, retryLabel, unavailableLabel or saveRetryLabel for recovery messages.",
      },
      {
        name: "saveErrorLabel",
        type: "string",
        default: `"Couldn't save"`,
        description: "What a failed save is introduced with, before the store's own message.",
      },
      {
        name: "changedElsewhereLabel",
        type: "string",
        default: `"This record was changed elsewhere. Your edits were kept."`,
        description:
          "Warning shown above Save when both the open form and the store changed the same field to different values.",
      },
      {
        name: "onCreated",
        type: "(row: M, draft?: M) => void",
        default: "none",
        description:
          "Called only if the original Add form stayed open. Includes a `draft` with edits made while saving.",
      },
      {
        name: "onSaveError",
        type: "(failure: CrudSaveFailure<M>) => void",
        default: "none",
        description:
          "Called with `{ editId, values, error }` when a save fails after its row left the screen (another `editId`, the other mode, or unmounted); a failure on screen shows in the form instead.",
      },
      {
        name: "saveLabel",
        type: "string",
        default: `"Save"`,
        description: "The Save button's label; `cancelLabel` words Cancel.",
      },
      {
        name: "notFoundLabel",
        type: "string",
        default: "`Couldn't find this <entity>`",
        description: 'Shown when `mode="edit"` names a row the store does not hold.',
      },
      {
        name: "headingLevel",
        type: "1 | 2 | 3 | 4 | 5 | 6",
        default: "1",
        description: "The level of the title's heading; pick another when the page has its `<h1>`.",
      },
      {
        name: "schema",
        type: "Type",
        default: "none",
        description: "An arktype schema every change is checked against.",
      },
      {
        name: "validate",
        type: "(value, vl) => ValidationModel",
        default: "none",
        description: "Your own checks, run after the schema.",
      },
      {
        name: "archive",
        type: "ArchiveConfig<M>",
        default: "no archive checkbox",
        description:
          "Adds the archive checkbox and what blocks it; blockers update reactively while a live row is marked archived and are re-checked on submit. `blockedLabel` replaces the heading above the list.",
      },
      {
        name: "children",
        type: "({ vm, vl }) => ComponentChildren",
        description: "The field rows, given the model and validation signals.",
      },
      {
        name: "notice / footerSlot",
        type: "(slot) => ComponentChildren",
        default: "none",
        description:
          "Extra content, given the same context as `children`: `notice` between the fields and the footer (a conflict warning), `footerSlot` at the footer's start, before Cancel and Save, only while the form is editable.",
      },
    ],
    snippet: `<CrudEditor
  store={teamStore}
  mode="add"
  blank={blankTeam}
  schema={teamBaseSchema}
  entity="Team"
  cancelHref="/teams"
  saveErrorLabel="The team was not saved"
  archive={{}}
  onCreated={(row) => navigate(\`/teams/\${row.id}/edit\`)}
>
  {({ vm, vl }) => <TextField vm={vm} vl={vl} name="name" label="Name" />}
</CrudEditor>`,
    render: () => (
      <Stack gap="lg">
        <CrudEditorDemo />
        <CrudEditorArchiveDemo />
        <CrudUuidDemo />
      </Stack>
    ),
  },
  AssociationEditor: {
    summary:
      "The editor for a row that joins two others, which blocks Save when the new row would duplicate one that exists or was removed.",
    wide: true,
    props: [
      {
        name: "store",
        type: "CrudAssociationStore<M>",
        description:
          "The editor's store plus every row, removed ones included, and `delete` and `undelete`.",
      },
      { name: "blank", type: "M", description: "The row an add form starts from." },
      {
        name: "mode",
        type: `"add" | "edit"`,
        description: "Whether the form creates a row or edits the one `editId` names.",
      },
      {
        name: "entity",
        type: "string",
        description: "The row's kind, used in the default title and messages.",
      },
      { name: "cancelHref", type: "string", description: "Where Cancel leads." },
      {
        name: "children",
        type: "({ vm, vl }) => ComponentChildren",
        description: "The field rows, given the model and validation signals.",
      },
      {
        name: "canChange",
        type: "() => boolean",
        default: "may change",
        description:
          "Whether the viewer may change the association; returning `false` renders it read-only, as on `CrudEditor`.",
      },
      {
        name: "onCreated",
        type: "(row: M, draft?: M) => void",
        default: "none",
        description:
          "Called with the created row after a successful add, plus `draft` when the form changed while the create was in flight.",
      },
      {
        name: "onSaveError",
        type: "(failure: CrudSaveFailure<M>) => void",
        default: "none",
        description:
          "Called with `{ editId, values, error }` when a save fails after its row left the screen (another `editId`, the other mode, or unmounted); a failure on screen shows in the form instead.",
      },
      {
        name: "schema",
        type: "Type",
        default: "none",
        description: "An arktype schema for the row's own rules; an association rarely has any.",
      },
      {
        name: "headingLevel",
        type: "1 | 2 | 3 | 4 | 5 | 6",
        default: "1",
        description: "The level of the title's heading; pick another when the page has its `<h1>`.",
      },
      {
        name: "conflict",
        type: "(row: M, rows: M[]) => M | undefined",
        description: "The existing row the new one would duplicate, if any.",
      },
      {
        name: "conflictField",
        type: "keyof M",
        description: "The field the duplicate's message is shown under.",
      },
      {
        name: "conflictRemovedMessage",
        type: "string",
        default: "an English sentence",
        description: "What to say when the duplicate was removed and can be restored.",
      },
      {
        name: "confirmDelete / confirmRestore",
        type: "string",
        default: "an English sentence",
        description:
          "What the dialog asks before Delete removes the row, and before Restore brings a removed one back.",
      },
      {
        name: "confirmDeleteTitle / confirmRestoreTitle",
        type: "string",
        default: "Delete <entity>? / Restore <entity>?",
        description:
          "The heading of the dialog that confirms a removal, and of the one that confirms a restore.",
      },
      {
        name: "confirmCancelLabel",
        type: "string",
        default: `"Cancel"`,
        description: "The label of the dialog's cancelling action.",
      },
      {
        name: "confirmCloseLabel",
        type: "string",
        default: `"Close"`,
        description: "The name of the cross in the dialog's corner.",
      },
      {
        name: "deleteErrorLabel / restoreErrorLabel",
        type: "string",
        default: `"Couldn't delete" / "Couldn't restore"`,
        description:
          "The alert shows this label alone if the store throws. If the store refuses the action, its explanation follows the label.",
      },
      {
        name: "removedLabel",
        type: "(ago: string) => string",
        default: "Removed <ago>",
        description: "The line beside Restore on a removed row.",
      },
      {
        name: "restoreHint",
        type: "string",
        default: "an English sentence",
        description: "The sentence beside the offer to restore a removed duplicate.",
      },
    ],
    snippet: `<AssociationEditor
  store={associationStore}
  mode="add"
  blank={blankAssociation}
  entity="Supplier association"
  cancelHref="/suppliers"
  confirmDeleteTitle="Detach this supplier?"
  confirmDelete="It can be attached again later."
  confirmCancelLabel="Keep it as it is"
  confirmCloseLabel="Close the question"
  deleteErrorLabel="The supplier was not detached"
  conflictField="supplierId"
  conflict={(row, all) => all.find((entry) => entry.supplierId === row.supplierId)}
  conflictMessage="That supplier is already attached."
  conflictRemovedMessage="It was attached before and removed — restore it instead."
>
  {({ vm, vl }) => <SelectField vm={vm} vl={vl} name="supplierId" label="Supplier" options={…} />}
</AssociationEditor>`,
    render: () => <AssociationEditorDemo />,
  },
  TextField: {
    summary:
      "A labelled text input bound to one field of a model signal, which writes the trimmed value when it loses focus.",
    wide: true,
    props: fieldRowProps,
    snippet:
      `<TextField vm={vm} vl={vl} name="name" label="Name" placeholder="Design" span="sm:col-span-2" />`,
    render: () => <TeamFieldsDemo />,
  },
  NumberField: {
    summary:
      "The numeric field row, which writes `0` for an empty or half-typed box instead of `NaN`.",
    wide: false,
    props: fieldRowProps,
    snippet:
      `<NumberField vm={vm} vl={vl} name="members" label="Members" hint="Commits 0 for an empty box" />`,
    render: () => <NumberFieldDemo />,
  },
  SelectField: {
    summary:
      "A labelled select whose options are data, so a numeric id stays a number in the model.",
    wide: false,
    props: [
      ...fieldRowProps,
      {
        name: "options",
        type: "SelectOption[]",
        description: "The choices, each a `value` and a `label`; a numeric value stays a number.",
      },
      {
        name: "placeholder",
        type: "string",
        default: "no empty option",
        description:
          "The label of the empty option; omit it for a select that must always hold a value.",
      },
    ],
    snippet: `<SelectField
  vm={vm}
  vl={vl}
  name="parentId"
  label="Parent team"
  options={[{ value: 1, label: "Design" }, { value: 2, label: "Support" }]}
  placeholder="— none —"
/>`,
    render: () => <SelectFieldDemo />,
  },
  CheckboxField: {
    summary: "A labelled checkbox bound to one boolean field of the model.",
    wide: false,
    props: fieldRowProps,
    snippet: `<CheckboxField vm={vm} vl={vl} name="hiring" label="Hiring" />`,
    render: () => <CheckboxFieldDemo />,
  },
  TextareaField: {
    summary: "The multi-line field row, which writes when it loses focus, like `TextField`.",
    wide: false,
    props: [
      ...fieldRowProps,
      { name: "rows", type: "number", default: "4", description: "The box's height in lines." },
    ],
    snippet: `<TextareaField vm={vm} vl={vl} name="notes" label="Notes" rows={3} />`,
    render: () => <TextareaFieldDemo />,
  },
  FieldIssues: {
    summary:
      "The messages of one field, one per issue type, so your own checks show beside the schema's.",
    wide: false,
    snippet: `<FieldIssues vl={vl} name="name" />

// Or with your own rendering, and the payload the issue carries:
<FieldIssues
  vl={vl}
  name="name"
  renderIssue={(issue, type) => <p>{type}: {issue.message}</p>}
/>`,
    render: () => <FieldIssueDemo />,
  },
  DeletionValidation: {
    summary:
      "The rows that still point at a row and so stop it being archived; with none, it shows nothing.",
    wide: false,
    props: [
      {
        name: "dependencies",
        type: "{ kind: string; values: { title: string; url: string }[] }[]",
        description: "What still points at the row, grouped by kind; with none, nothing is shown.",
      },
      {
        name: "model",
        type: "string",
        description: "The entity's name in the default sentence above the list.",
      },
      {
        name: "label",
        type: "string",
        default: "`Archive these first, then you can archive this <model>:`",
        description: "The sentence above the list, in the app's own words.",
      },
      {
        name: "headingLevel",
        type: "2 | 3 | 4 | 5 | 6",
        default: "`3`",
        description:
          "The level of the sentence's heading; one under the section it sits in. `CrudEditor` passes one under its title.",
      },
    ],
    snippet: `<DeletionValidation
  dependencies={[
    { kind: "Projects", values: [{ title: "Launch plan", url: "/projects/1/edit" }] },
  ]}
  model="Team"
  label="This team is still used by:"
  headingLevel={4}
/>`,
    render: () => <DeletionValidationDemo />,
  },
} satisfies DemoFragment
