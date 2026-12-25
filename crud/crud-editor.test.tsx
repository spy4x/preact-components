import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { computed, signal } from "@preact/signals"
import { render } from "preact-render-to-string"
import type { ValidationModel } from "@spy4x/validation/model"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { CrudEditorStore } from "./store.ts"
import {
  archiveBlockers,
  CrudEditor,
  type CrudSaveRouteInput,
  editorState,
  mergeCreatedDraft,
  routeSaveOutcome,
  submitEditor,
  toggleArchiveState,
} from "./crud-editor.tsx"
import type { CrudRow, DeletionDependency } from "./types.ts"
import type { JSX } from "preact"

interface Region extends CrudRow {
  name: string
}

const region = (patch: Partial<Region> = {}): Region => ({
  id: 3,
  name: "North",
  deletedAt: null,
  ...patch,
})

interface FakeStore {
  store: CrudEditorStore<Region>
  created: Region[]
  updated: [string | number, Region][]
}

/**
 * A store with no network behind it: it records what it was asked to do and answers with a row.
 *
 * @param failure When set, the answer is this error instead of a row.
 */
function fakeStore(failure?: { message: string }): FakeStore {
  const created: Region[] = []
  const updated: [string | number, Region][] = []
  const idle = { inProgress: false, result: null, error: null }

  return {
    created,
    updated,
    store: {
      one: { byId: () => computed(() => undefined) },
      op: {
        create: signal(idle),
        update: () => signal(undefined),
      },
      create: (data) => {
        created.push(data)
        return Promise.resolve(
          failure === undefined
            ? { error: null, result: { ...data, id: 7 } } as const
            : { error: failure, result: null } as const,
        )
      },
      update: (id, data) => {
        updated.push([id, data])
        return Promise.resolve(
          failure === undefined
            ? { error: null, result: data } as const
            : { error: failure, result: null } as const,
        )
      },
    },
  }
}

describe("submitEditor", () => {
  it("creates in add mode and hands back the new row", async () => {
    const fake = fakeStore()
    const outcome = await submitEditor({
      mode: "add",
      store: fake.store,
      value: region({ id: 0 }),
    })

    expect(fake.created).toHaveLength(1)
    expect(fake.updated).toHaveLength(0)
    expect(outcome.created?.id).toBe(7)
    expect(outcome.updated).toBe(false)
  })

  it("patches the edited row and asks for a reload", async () => {
    const fake = fakeStore()
    const outcome = await submitEditor({
      mode: "edit",
      id: 3,
      store: fake.store,
      value: region(),
      blocked: 0,
    })

    expect(fake.updated).toEqual([[3, region()]])
    expect(fake.created).toHaveLength(0)
    expect(outcome.updated).toBe(true)
    expect(outcome.created).toBeNull()
  })

  it("patches a row keyed by a UUID string under that same string", async () => {
    const fake = fakeStore()
    const id = uuidV7()
    const outcome = await submitEditor({
      mode: "edit",
      id,
      store: fake.store,
      value: region({ id }),
    })

    expect(fake.updated).toEqual([[id, region({ id })]])
    expect(outcome.updated).toBe(true)
  })

  it("writes nothing when the archive is blocked", async () => {
    const fake = fakeStore()
    const outcome = await submitEditor({
      mode: "edit",
      id: 3,
      store: fake.store,
      value: region({ deletedAt: new Date("2025-03-04T12:00:00Z") }),
      blocked: 2,
    })

    expect(fake.updated).toHaveLength(0)
    expect(outcome.updated).toBe(false)
    expect(outcome.error).toBeNull()
  })

  it("reports a failed create instead of a row to navigate to", async () => {
    const fake = fakeStore({ message: "server said no" })
    const outcome = await submitEditor({
      mode: "add",
      store: fake.store,
      value: region({ id: 0 }),
    })

    expect(outcome.created).toBeNull()
    expect(outcome.error?.message).toBe("server said no")
  })

  it("reports a failed update without asking for a reload", async () => {
    const fake = fakeStore({ message: "server said no" })
    const outcome = await submitEditor({
      mode: "edit",
      id: 3,
      store: fake.store,
      value: region(),
    })

    expect(outcome.updated).toBe(false)
    expect(outcome.error?.message).toBe("server said no")
  })

  it("returns the error of a store that throws instead of rejecting", async () => {
    const fake = fakeStore()
    const offline = () => Promise.reject(new Error("network is down"))
    const store = { ...fake.store, create: offline, update: offline }

    const added = await submitEditor({ mode: "add", store, value: region() })
    const edited = await submitEditor({ mode: "edit", id: 3, store, value: region() })

    expect(added).toEqual({ created: null, updated: false, error: { message: "network is down" } })
    expect(edited).toEqual({ created: null, updated: false, error: { message: "network is down" } })
  })
})

describe("routeSaveOutcome", () => {
  const sent = region({ name: "South" })
  const refused = { message: "the server refused the row" }
  const failed = { created: null, updated: false, error: refused }
  const route = (patch: Partial<CrudSaveRouteInput<Region>>) =>
    routeSaveOutcome<Region>({
      savedKey: "edit:number:3",
      currentKey: "edit:number:3",
      savedId: 3,
      sent,
      mounted: true,
      formUnchanged: true,
      outcome: failed,
      ...patch,
    })

  it("shows a failure in the form while its row is still on screen", () => {
    expect(route({})).toEqual({ kind: "show-error", error: refused })
  })

  it("hands a failure that answers after editId changed to onSaveError, with the row and values sent", () => {
    expect(route({ currentKey: "edit:number:4" })).toEqual({
      kind: "report-error",
      failure: { editId: 3, values: sent, error: refused },
    })
  })

  it("hands a failed add that answers after the editor switched to edit to onSaveError, with no id", () => {
    expect(route({ savedKey: "add", savedId: undefined, currentKey: "edit:number:1" })).toEqual({
      kind: "report-error",
      failure: { editId: undefined, values: sent, error: refused },
    })
  })

  it("hands a failure that answers after the editor unmounted to onSaveError", () => {
    expect(route({ mounted: false })).toEqual({
      kind: "report-error",
      failure: { editId: 3, values: sent, error: refused },
    })
  })

  it("does not call onCreated for a create that answers after the editor left add mode", () => {
    const outcome = { created: region({ id: 9 }), updated: false, error: null }
    expect(route({ savedKey: "add", currentKey: "edit:number:1", outcome })).toEqual({
      kind: "none",
    })
  })

  it("does not call onCreated for a create that answers after the editor unmounted", () => {
    const outcome = { created: region({ id: 9 }), updated: false, error: null }
    expect(route({ savedKey: "add", currentKey: "add", mounted: false, outcome })).toEqual({
      kind: "none",
    })
  })

  it("does not reload an update that answers after the editor unmounted", () => {
    const outcome = { created: null, updated: true, error: null }
    expect(route({ mounted: false, outcome })).toEqual({ kind: "none" })
  })

  it("calls onCreated for a create answered while add mode is still on screen", () => {
    const row = region({ id: 9 })
    const outcome = { created: row, updated: false, error: null }
    expect(route({ savedKey: "add", currentKey: "add", outcome })).toEqual({
      kind: "created",
      row,
    })
  })

  it("carries edits typed while a create was in flight onto the created draft", () => {
    const created = region({ id: 9, name: "South", deletedAt: null })
    const typed = region({ id: 0, name: "South v2", deletedAt: null })
    const outcome = { created, updated: false, error: null }
    expect(
      route({
        savedKey: "add",
        currentKey: "add",
        sent: region({ id: 0, name: "South" }),
        current: typed,
        formUnchanged: false,
        outcome,
      }),
    ).toEqual({
      kind: "created",
      row: created,
      draft: region({ id: 9, name: "South v2", deletedAt: null }),
    })
  })

  it("omits draft when edits made during a create return to the values sent", () => {
    const created = region({ id: 9, name: "South" })
    const outcome = { created, updated: false, error: null }
    expect(
      route({
        savedKey: "add",
        currentKey: "add",
        sent: region({ id: 0, name: "South" }),
        current: region({ id: 0, name: "South" }),
        formUnchanged: false,
        outcome,
      }),
    ).toEqual({ kind: "created", row: created })
  })

  it("reloads an updated row whose form is unchanged since Save", () => {
    const outcome = { created: null, updated: true, error: null }
    expect(route({ outcome })).toEqual({ kind: "reload" })
    expect(route({ outcome, formUnchanged: false })).toEqual({ kind: "none" })
  })

  it("does nothing for an update that answers after editId changed", () => {
    const outcome = { created: null, updated: true, error: null }
    expect(route({ currentKey: "edit:number:4", outcome })).toEqual({ kind: "none" })
  })
})

describe("mergeCreatedDraft", () => {
  it("preserves server fields and copies only fields changed since Save", () => {
    const sent = { id: 0, name: "North", deletedAt: null, count: Number.NaN }
    const created = { id: 12, name: "North", deletedAt: null, count: 1 }
    const current = { id: 0, name: "North updated", deletedAt: null, count: Number.NaN }

    expect(mergeCreatedDraft(created, sent, current)).toEqual({
      id: 12,
      name: "North updated",
      deletedAt: null,
      count: 1,
    })
  })

  it("returns undefined when every own key still matches what was sent", () => {
    const sent = region({ id: 0, name: "North" })
    const created = region({ id: 12, name: "North" })
    const current = region({ id: 0, name: "North" })

    expect(mergeCreatedDraft(created, sent, current)).toBeUndefined()
  })
})

describe("archiveBlockers", () => {
  const blockers: DeletionDependency[] = [
    { kind: "Zones", values: [{ title: "North gate", url: "/zones/4/edit" }] },
  ]
  const archivedAt = new Date("2025-01-01T00:00:00Z")

  it("returns blockers when a live row is newly archived", () => {
    expect(archiveBlockers(region({ deletedAt: archivedAt }), region(), () => blockers))
      .toEqual(blockers)
    expect(archiveBlockers(region({ deletedAt: archivedAt }), undefined, () => blockers))
      .toEqual(blockers)
  })

  it("returns no blockers when editing a row that is already archived", () => {
    expect(
      archiveBlockers(
        region({ deletedAt: archivedAt }),
        region({ deletedAt: archivedAt }),
        () => blockers,
      ),
    ).toEqual([])
  })

  it("returns no blockers while un-archived or when no dependency port is given", () => {
    expect(archiveBlockers(region(), region(), () => blockers)).toEqual([])
    expect(archiveBlockers(region({ deletedAt: archivedAt }), region())).toEqual([])
  })
})

describe("toggleArchiveState", () => {
  const blockers: DeletionDependency[] = [
    { kind: "Zones", values: [{ title: "North gate", url: "/zones/4/edit" }] },
  ]

  it("stamps the archive time and reports what blocks the archive", () => {
    const next = toggleArchiveState(region(), () => blockers)

    expect(next.deletedAt).toBeInstanceOf(Date)
    expect(next.blocked).toEqual(blockers)
  })

  it("asks nothing when the caller gave no dependency port", () => {
    expect(toggleArchiveState(region()).blocked).toEqual([])
  })

  it("un-archives by clearing the column and the blockers", () => {
    const next = toggleArchiveState(
      region({ deletedAt: new Date("2025-01-01T00:00:00Z") }),
      () => blockers,
    )

    expect(next.deletedAt).toBeNull()
    expect(next.blocked).toEqual([])
  })

  it("reads an undefined column as not archived", () => {
    expect(toggleArchiveState(region({ deletedAt: undefined })).deletedAt).toBeInstanceOf(Date)
  })
})

describe("editorState", () => {
  const clean: ValidationModel<Region> = {}
  const invalid: ValidationModel<Region> = { name: { SCHEMA: { message: "required" } } }
  const base = {
    initialized: true,
    validation: clean,
    canChange: true,
    inProgress: false,
    blocked: 0,
  }

  it("is not valid before the row has been loaded", () => {
    expect(editorState({ ...base, initialized: false, validation: clean }).valid).toBe(false)
  })

  it("is valid once an initialised form carries no issue", () => {
    expect(editorState(base).valid).toBe(true)
  })

  it("is busy while a request is in flight", () => {
    expect(editorState({ ...base, inProgress: true }).busy).toBe(true)
  })

  it("is busy when the user may not change the entity, even with nothing in flight", () => {
    expect(editorState({ ...base, canChange: false }).busy).toBe(true)
  })

  it("enables save only when valid, idle and unblocked", () => {
    expect(editorState(base).saveEnabled).toBe(true)
    expect(editorState({ ...base, validation: invalid }).saveEnabled).toBe(false)
    expect(editorState({ ...base, inProgress: true }).saveEnabled).toBe(false)
    expect(editorState({ ...base, blocked: 1 }).saveEnabled).toBe(false)
  })
})

describe("CrudEditor header", () => {
  const editor = (title?: string | JSX.Element) =>
    render(
      <CrudEditor
        store={fakeStore().store}
        mode="add"
        blank={region()}
        entity="Region"
        title={title}
        cancelHref="/regions"
      >
        {() => null}
      </CrudEditor>,
    )

  it("starts with a PageHeader titled after the mode and entity", () => {
    const html = editor()

    expect(html.indexOf(`data-e2e="page-header"`)).toBeLessThan(html.indexOf("<form"))
    expect(html).toMatch(
      /<h1[^>]*title="Add region"><span[^>]*>Add region<\/span>/,
    )
  })

  it("words the default title in sentence case, keeping an acronym's capitals", () => {
    const titled = (entity: string, mode: "add" | "edit") =>
      render(
        mode === "add"
          ? (
            <CrudEditor
              store={fakeStore().store}
              mode="add"
              blank={region()}
              entity={entity}
              cancelHref="/x"
            >
              {() => null}
            </CrudEditor>
          )
          : (
            <CrudEditor
              store={fakeStore().store}
              mode="edit"
              editId={3}
              blank={region()}
              entity={entity}
              cancelHref="/x"
            >
              {() => null}
            </CrudEditor>
          ),
      )

    expect(titled("Team", "edit")).toContain(`title="Edit team"`)
    expect(titled("API key", "add")).toContain(`title="Add API key"`)
    expect(titled("X", "add")).toContain(`title="Add X"`)
  })

  it("labels the archive checkbox in sentence case unless the app words it", () => {
    const archived = (label?: string) =>
      render(
        <CrudEditor
          store={fakeStore().store}
          mode="edit"
          editId={3}
          blank={region()}
          entity="Region"
          cancelHref="/x"
          archive={{ label }}
        >
          {() => null}
        </CrudEditor>,
      )

    expect(archived()).toContain("<span>Archived ")
    expect(archived("Retired")).toContain("Retired")
    expect(archived("Retired")).not.toContain("Archived")
  })

  it("puts a string title in the header as its title", () => {
    expect(editor("New region")).toMatch(
      /<h1[^>]*title="New region"><span[^>]*>New region<\/span>/,
    )
  })

  it("draws a non-string title as the heading, with the default text as its tooltip", () => {
    expect(editor(<em>Region for site ABC</em>)).toMatch(
      /<h1[^>]*title="Add region"><em>Region for site ABC<\/em><\/h1>/,
    )
  })

  it("shows notFoundLabel on a settled empty store, and stays waiting while op.list is still loading", () => {
    const withList = (list: { inProgress: boolean; result: Region[] | null; error: null }) =>
      render(
        <CrudEditor
          store={{
            ...fakeStore().store,
            op: { ...fakeStore().store.op, list: signal(list) },
          }}
          mode="edit"
          editId={99}
          blank={region()}
          entity="Region"
          cancelHref="/regions"
        >
          {() => null}
        </CrudEditor>,
      )

    const settled = withList({ inProgress: false, result: [], error: null })
    expect(settled).toContain("Couldn't find this Region")
    expect(settled).not.toContain("<form")

    const loading = withList({ inProgress: true, result: null, error: null })
    expect(loading).not.toContain("Couldn't find this Region")
    expect(loading).toContain(`aria-busy="true"`)
  })
})

describe("CrudEditor while saving", () => {
  const editor = (
    { saving = false, canChange, mode = "add" }: {
      saving?: boolean
      canChange?: () => boolean
      mode?: "add" | "edit"
    },
  ) => {
    const fake = fakeStore().store
    const store = {
      ...fake,
      op: { ...fake.op, create: signal({ inProgress: saving, result: null, error: null }) },
    }
    return render(
      mode === "add"
        ? (
          <CrudEditor
            store={store}
            mode="add"
            blank={region()}
            entity="Region"
            cancelHref="/x"
            {...{ canChange }}
          >
            {() => <input name="name" />}
          </CrudEditor>
        )
        : (
          <CrudEditor
            store={store}
            mode="edit"
            editId={3}
            blank={region()}
            entity="Region"
            cancelHref="/x"
          >
            {() => <input name="name" />}
          </CrudEditor>
        ),
    )
  }
  const save = (html: string) => html.match(/<button type="submit"[^>]*>/)?.[0] ?? ""

  it("keeps Save focusable but busy and the fields enabled while the save is in flight", () => {
    const html = editor({ saving: true })

    expect(save(html)).toContain(`aria-busy="true"`)
    expect(save(html)).toContain(`aria-disabled="true"`)
    expect(save(html)).not.toMatch(/\sdisabled/)
    expect(html).toMatch(/<form[^>]*aria-busy="true"/)
    expect(html).toContain("<fieldset>")
  })

  it("leaves an idle Save without busy attributes, and the form not busy", () => {
    const html = editor({})

    expect(save(html)).not.toContain("aria-busy")
    expect(save(html)).not.toContain("aria-disabled")
    expect(html).not.toMatch(/<form[^>]*aria-busy/)
  })

  it("disables the fields for a viewer who may not change the row, and for a rowless edit", () => {
    expect(editor({ canChange: () => false })).toContain("<fieldset disabled")
    expect(editor({ mode: "edit" })).toContain("<fieldset disabled")
  })
})
