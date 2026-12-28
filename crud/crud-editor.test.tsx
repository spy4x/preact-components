import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { computed, signal } from "@preact/signals"
import { type ComponentChildren, Fragment, type JSX, render as mountRender } from "preact"
import { jsxTemplate } from "preact/jsx-runtime"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
import type { ValidationModel } from "@spy4x/validation/model"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { CrudEditorStore } from "./store.ts"
import {
  archiveBlockers,
  CrudEditor,
  type CrudSaveRouteInput,
  editorState,
  mergeCreatedDraft,
  reconcileRemoteRow,
  routeSaveOutcome,
  submitEditor,
  toggleArchiveState,
} from "./crud-editor.tsx"
import type { CrudRow, DeletionDependency } from "./types.ts"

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
 * @param pending Hold the answer until this promise settles.
 */
function fakeStore(failure?: { message: string }, pending?: Promise<void>): FakeStore {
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
      create: async (data) => {
        created.push(data)
        if (pending) await pending
        return failure === undefined
          ? { error: null, result: { ...data, id: 7 } } as const
          : { error: failure, result: null } as const
      },
      update: async (id, data) => {
        updated.push([id, data])
        if (pending) await pending
        return failure === undefined
          ? { error: null, result: data } as const
          : { error: failure, result: null } as const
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

  it("replaces thrown create and update details with safe retry advice", async () => {
    const fake = fakeStore()
    const offline = () => Promise.reject(new Error("network is down"))
    const store = {
      ...fake.store,
      create: offline,
      update: () => {
        throw "private"
      },
    }

    const added = await submitEditor({ mode: "add", store, value: region() })
    const edited = await submitEditor({ mode: "edit", id: 3, store, value: region() })

    expect(added).toEqual({ created: null, updated: false, error: { message: "Try again." } })
    expect(edited).toEqual({ created: null, updated: false, error: { message: "Try again." } })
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
          store={{ ...fakeStore().store, one: { byId: () => signal(region()) } }}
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

  it("distinguishes a failed load from a settled empty list and a pending load", () => {
    const withList = (
      list: { inProgress: boolean; result: Region[] | null; error: null | { message: string } },
    ) =>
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

    const failed = withList({ inProgress: false, result: [], error: { message: "private" } })
    expect(failed).toContain("Couldn't load this record.")
    expect(failed).not.toContain("private")
    expect(failed).not.toContain("Couldn't find")
    expect(failed).not.toContain("<form")
    expect(failed).not.toContain("Try again")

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

  it("disables viewer fields and omits the form for an absent row without list status", () => {
    expect(editor({ canChange: () => false })).toContain("<fieldset disabled")
    const absent = editor({ mode: "edit" })
    expect(absent).toContain("Couldn't find this Region")
    expect(absent).not.toContain("<form")
  })
})

describe("reconcileRemoteRow", () => {
  interface DetailedRegion extends Region {
    notes?: string
    tags?: string[]
    meta?: { owner: string; count: number }
    score?: number
  }

  const detailed = (patch: Partial<DetailedRegion> = {}): DetailedRegion => ({
    id: 3,
    name: "North",
    notes: "Initial",
    tags: ["a"],
    meta: { owner: "ops", count: 1 },
    deletedAt: null,
    ...patch,
  })

  it("adopts untouched remote fields while keeping edited fields with no conflict", () => {
    const baseline = detailed()
    const draft = detailed({ name: "North edited" })
    const remote = detailed({ notes: "Updated elsewhere" })

    const result = reconcileRemoteRow(baseline, draft, remote)

    expect(result.changed).toBe(true)
    expect(result.conflicts).toEqual([])
    expect(result.value.name).toBe("North edited")
    expect(result.value.notes).toBe("Updated elsewhere")
  })

  it("returns the draft reference unchanged when remote matches baseline, including cloned Dates", () => {
    const stamped = "2026-03-01T10:00:00.000Z"
    const baseline = detailed({ deletedAt: new Date(stamped) })
    const draft = detailed({ name: "North edited", deletedAt: new Date(stamped) })
    const remote = detailed({ deletedAt: new Date(stamped) })

    const result = reconcileRemoteRow(baseline, draft, remote)

    expect(result.changed).toBe(false)
    expect(result.conflicts).toEqual([])
    expect(result.value).toBe(draft)
  })

  it("adopts remote archive and un-archive changes when deletedAt is untouched, cloning the Date", () => {
    const archivedAt = new Date("2026-03-01T10:00:00.000Z")
    const archived = reconcileRemoteRow(
      detailed({ deletedAt: null }),
      detailed({ name: "North edited", deletedAt: null }),
      detailed({ deletedAt: archivedAt }),
    )

    expect(archived.changed).toBe(true)
    expect(archived.conflicts).toEqual([])
    expect(archived.value.deletedAt).toEqual(archivedAt)
    expect(archived.value.deletedAt).not.toBe(archivedAt)
    expect(archived.value.name).toBe("North edited")

    const restored = reconcileRemoteRow(
      detailed({ deletedAt: archivedAt }),
      detailed({ deletedAt: new Date(archivedAt.getTime()) }),
      detailed({ deletedAt: null }),
    )

    expect(restored.changed).toBe(true)
    expect(restored.conflicts).toEqual([])
    expect(restored.value.deletedAt).toBeNull()
  })

  it("keeps the draft and reports a conflict when both sides change a field differently", () => {
    const baseline = detailed()
    const draft = detailed({ name: "Mine" })
    const remote = detailed({ name: "Theirs" })

    const result = reconcileRemoteRow(baseline, draft, remote)

    expect(result.changed).toBe(false)
    expect(result.conflicts).toEqual(["name"])
    expect(result.value).toBe(draft)
    expect(result.value.name).toBe("Mine")
  })

  it("reports a conflict when both sides change deletedAt to different values", () => {
    const baseline = detailed({ deletedAt: null })
    const draftTime = new Date("2026-03-01T10:00:00.000Z")
    const remoteTime = new Date("2026-03-01T11:00:00.000Z")
    const draft = detailed({ deletedAt: draftTime })
    const remote = detailed({ deletedAt: remoteTime })

    const result = reconcileRemoteRow(baseline, draft, remote)

    expect(result.changed).toBe(false)
    expect(result.conflicts).toEqual(["deletedAt"])
    expect(result.value.deletedAt).toBe(draftTime)
  })

  it("reports no conflict when both sides change the same field to the same value", () => {
    const baseline = detailed()
    const draft = detailed({ name: "Same" })
    const remote = detailed({ name: "Same" })

    const result = reconcileRemoteRow(baseline, draft, remote)

    expect(result.changed).toBe(false)
    expect(result.conflicts).toEqual([])
    expect(result.value).toBe(draft)
  })

  it("avoids re-conflicting or reverting across sequential remote updates when baseline advances", () => {
    const b0 = detailed()
    const draft0 = detailed({ name: "Mine" })
    const r1 = detailed({ name: "Theirs", notes: "First" })
    const first = reconcileRemoteRow(b0, draft0, r1)
    expect(first.conflicts).toEqual(["name"])
    expect(first.value.notes).toBe("First")

    const r2 = detailed({ name: "Theirs", notes: "Second" })
    const second = reconcileRemoteRow(structuredClone(r1), first.value, r2)
    expect(second.conflicts).toEqual([])
    expect(second.changed).toBe(true)
    expect(second.value.name).toBe("Mine")
    expect(second.value.notes).toBe("Second")
  })

  it("compares nested arrays and plain objects deeply and clones adopted values", () => {
    const baseline = detailed({ tags: ["a"], meta: { owner: "ops", count: 1 } })
    const draft = detailed({ tags: ["a"], meta: { owner: "ops", count: 1 } })
    const sameRemote = detailed({ tags: ["a"], meta: { owner: "ops", count: 1 } })
    expect(reconcileRemoteRow(baseline, draft, sameRemote).changed).toBe(false)

    const remoteTags = ["a", "b"]
    const remoteMeta = { owner: "eng", count: 2 }
    const nextRemote = detailed({ tags: remoteTags, meta: remoteMeta })
    const updated = reconcileRemoteRow(baseline, draft, nextRemote)

    expect(updated.changed).toBe(true)
    expect(updated.conflicts).toEqual([])
    expect(updated.value.tags).toEqual(["a", "b"])
    expect(updated.value.tags).not.toBe(remoteTags)
    expect(updated.value.meta).toEqual({ owner: "eng", count: 2 })
    expect(updated.value.meta).not.toBe(remoteMeta)
  })

  it("adopts added remote keys and drops untouched keys removed remotely", () => {
    const baseline: DetailedRegion = { id: 3, name: "North", notes: "Old", deletedAt: null }
    const draft: DetailedRegion = { id: 3, name: "North", notes: "Old", deletedAt: null }
    const remote: DetailedRegion = { id: 3, name: "North", score: 5, deletedAt: null }

    const result = reconcileRemoteRow(baseline, draft, remote)

    expect(result.changed).toBe(true)
    expect(result.conflicts).toEqual([])
    expect(result.value.score).toBe(5)
    expect("notes" in result.value).toBe(false)
  })

  it("treats NaN and invalid Dates as equal to themselves", () => {
    const baseline = detailed({ score: NaN, deletedAt: new Date(NaN) })
    const draft = detailed({ score: NaN, deletedAt: new Date(NaN) })
    const remote = detailed({ score: NaN, deletedAt: new Date(NaN) })

    const result = reconcileRemoteRow(baseline, draft, remote)

    expect(result.changed).toBe(false)
    expect(result.conflicts).toEqual([])
    expect(result.value).toBe(draft)
  })

  it("keeps continued edits, reverted edits, and unticked archive when baseline advances to sent", () => {
    const archivedAt = new Date("2026-03-01T10:00:00.000Z")
    const sent = detailed({ name: "New", deletedAt: archivedAt })
    const savedRow = detailed({ name: "New", deletedAt: new Date(archivedAt.getTime()) })

    const continued = reconcileRemoteRow(
      sent,
      detailed({ name: "Newer", deletedAt: archivedAt }),
      savedRow,
    )
    expect(continued.changed).toBe(false)
    expect(continued.conflicts).toEqual([])
    expect(continued.value.name).toBe("Newer")

    const reverted = reconcileRemoteRow(
      sent,
      detailed({ name: "Old", deletedAt: archivedAt }),
      savedRow,
    )
    expect(reverted.changed).toBe(false)
    expect(reverted.conflicts).toEqual([])
    expect(reverted.value.name).toBe("Old")

    const unticked = reconcileRemoteRow(sent, detailed({ name: "New", deletedAt: null }), savedRow)
    expect(unticked.changed).toBe(false)
    expect(unticked.conflicts).toEqual([])
    expect(unticked.value.deletedAt).toBeNull()
  })
})

describe("CrudEditor remote changes", () => {
  it("renders no conflict notice in add mode or when the edited row is absent", () => {
    const added = render(
      <CrudEditor
        store={fakeStore().store}
        mode="add"
        blank={region()}
        entity="Region"
        cancelHref="/regions"
        changedElsewhereLabel="Custom conflict wording"
      >
        {() => <input name="name" />}
      </CrudEditor>,
    )
    const missing = render(
      <CrudEditor
        store={fakeStore().store}
        mode="edit"
        editId={99}
        blank={region()}
        entity="Region"
        cancelHref="/regions"
        changedElsewhereLabel="Custom conflict wording"
      >
        {() => <input name="name" />}
      </CrudEditor>,
    )

    expect(added).not.toContain("Custom conflict wording")
    expect(added).not.toContain("This record was changed elsewhere.")
    expect(missing).not.toContain("Custom conflict wording")
    expect(missing).not.toContain("This record was changed elsewhere.")
  })
})

class StubNode extends EventTarget {
  onclick = null
  onsubmit = null
  // Keep Preact's event proxy so the test can await the async submit handler itself.
  submit?: (event: Event) => unknown
  override addEventListener(name: string, listener: EventListener, options?: boolean) {
    if (name === "submit") this.submit = listener
    else super.addEventListener(name, listener, options)
  }
  childNodes: StubNode[] = []
  parentNode: StubNode | null = null
  attrs = new Map<string, string>()
  style: Record<string, string> = {}
  data = ""
  nodeValue = ""
  localName: string
  tagName: string
  constructor(private doc: StubDocument, tag: string, readonly nodeType = 1) {
    super()
    this.localName = tag.toLowerCase()
    this.tagName = tag.toUpperCase()
  }
  get firstChild(): StubNode | null {
    return this.childNodes[0] ?? null
  }
  get textContent(): string {
    return this.data + this.childNodes.map((child) => child.textContent).join("")
  }
  get nextSibling(): StubNode | null {
    if (!this.parentNode) return null
    const idx = this.parentNode.childNodes.indexOf(this)
    return idx >= 0 ? this.parentNode.childNodes[idx + 1] ?? null : null
  }
  get className(): string {
    return this.attrs.get("class") ?? ""
  }
  set className(value: string) {
    this.attrs.set("class", value)
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, String(value))
  }
  removeAttribute(name: string) {
    this.attrs.delete(name)
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null
  }
  insertBefore(child: StubNode, before: StubNode | null): StubNode {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    const at = before ? this.childNodes.indexOf(before) : -1
    if (at >= 0) this.childNodes.splice(at, 0, child)
    else this.childNodes.push(child)
    return child
  }
  appendChild(child: StubNode): StubNode {
    return this.insertBefore(child, null)
  }
  removeChild(child: StubNode): StubNode {
    const at = this.childNodes.indexOf(child)
    if (at >= 0) this.childNodes.splice(at, 1)
    child.parentNode = null
    return child
  }
  findByAttr(name: string, value: string): StubNode | null {
    for (const child of this.childNodes) {
      if (child.getAttribute(name) === value) return child
      const nested = child.findByAttr(name, value)
      if (nested) return nested
    }
    return null
  }
  getRootNode() {
    return this.doc
  }
}

class StubDocument extends EventTarget {
  documentElement: StubNode
  body: StubNode
  constructor() {
    super()
    this.documentElement = new StubNode(this, "html")
    this.body = new StubNode(this, "body")
  }
  createElement(tag: string): StubNode {
    return new StubNode(this, tag)
  }
  createElementNS(_ns: string, tag: string): StubNode {
    return new StubNode(this, tag)
  }
  createTextNode(text: string): StubNode {
    const node = new StubNode(this, "#text", 3)
    node.data = text
    node.nodeValue = text
    return node
  }
}

function Field(): JSX.Element {
  return <input name="field" />
}

describe("CrudEditor draft lifetime", () => {
  const globals = globalThis as { document?: unknown }
  const previous = globals.document
  let host: StubNode
  let vm = signal(region())
  let fake: FakeStore
  const sessionGeneration = signal(0)
  const row = signal<Region | undefined>(undefined)
  const created: Region[] = []
  const failed: Region[] = []

  beforeEach(() => {
    const doc = new StubDocument()
    globals.document = doc
    host = doc.createElement("div")
    doc.body.appendChild(host)
    fake = fakeStore()
    fake.store.one.byId = () => row
    fake.store.sessionGeneration = sessionGeneration
    row.value = region()
    created.length = failed.length = 0
  })

  afterEach(() => {
    act(() => mountRender(null, host as unknown as Element))
    if (previous === undefined) delete globals.document
    else globals.document = previous
  })

  /** Keep one editor mounted across route changes and observe the values handed to its slot. */
  function open(id?: number, onRetryLoad?: () => void) {
    const mode = id === undefined ? { mode: "add" } as const : { mode: "edit", editId: id } as const
    act(() => {
      mountRender(
        <CrudEditor
          {...mode}
          store={fake.store}
          blank={region({ id: 0, name: "" })}
          entity="Region"
          cancelHref="/regions"
          onRetryLoad={onRetryLoad}
          labels={{ saveRetryLabel: "Please retry." }}
          onCreated={(saved) => created.push(saved)}
          onSaveError={({ values }) => failed.push(values)}
        >
          {(slot) => {
            vm = slot.vm
            return <Field />
          }}
        </CrudEditor>,
        host as unknown as Element,
      )
    })
  }

  function save() {
    const form = host.findByAttr("class", "pc-card")
    if (!form?.submit) throw new Error("missing editor form")
    return form.submit(new Event("submit", { cancelable: true }))
  }

  it("shows custom save advice and keeps the draft when an update throws", async () => {
    fake.store.update = () => Promise.reject(new Error("private"))
    open(3)
    await act(async () => {
      vm.value = region({ name: "Draft" })
      await save()
    })
    expect(host.textContent).toContain("Couldn't save: Please retry.")
    expect(host.textContent).not.toContain("private")
    expect(vm.value.name).toBe("Draft")
  })

  it("keeps retry available after a throw or rejection and opens the row on success", async () => {
    row.value = undefined
    fake.store.op.list = signal({ inProgress: false, result: null, error: { message: "private" } })
    let attempts = 0
    open(3, () => {
      attempts++
      if (attempts === 1) throw new Error("private")
      if (attempts === 2) return Promise.reject("private")
      row.value = region()
    })
    for (let attempt = 1; attempt <= 3; attempt++) {
      expect(host.textContent).toContain("Try again")
      expect(host.textContent).not.toContain("private")
      const button = host.findByAttr("type", "button")
      if (!button) throw new Error("missing retry button")
      await act(async () => {
        button.dispatchEvent(new Event("click"))
        await Promise.resolve()
      })
      expect(attempts).toBe(attempt)
    }
    expect(host.textContent).not.toContain("Couldn't load")
    expect(vm.value).toEqual(region())
  })

  it("loads the second missing row and saves its draft when the first arrives late", async () => {
    const first = signal<Region | undefined>(undefined)
    const second = signal<Region | undefined>(undefined)
    fake.store.one.byId = (id) => id === 1 ? first : second
    open(1)
    open(2)
    const support = region({ id: 2, name: "Support" })
    act(() => {
      second.value = support
    })
    expect(vm.value).toEqual(support)

    const draft = { ...support, name: "Support draft" }
    act(() => {
      vm.value = draft
      first.value = region({ id: 1 })
    })
    expect(vm.value).toEqual(draft)
    await act(async () => {
      await save()
    })
    expect(fake.updated).toEqual([[2, draft]])
  })

  it("blocks a vanished row before render and keeps its draft until the row returns", async () => {
    open(3)
    await act(async () => {
      vm.value = region({ name: "Draft" })
      row.value = undefined
      await save()
    })
    expect(fake.updated).toEqual([])
    expect(host.textContent).toContain("Copy your changes")
    expect(vm.value.name).toBe("Draft")
    act(() => {
      row.value = region()
    })
    expect(host.textContent).not.toContain("Copy your changes")
    await act(async () => {
      await save()
    })
    expect(fake.updated).toEqual([[3, region({ name: "Draft" })]])
  })

  it("refuses the old draft before reset renders and loads the same id afresh", async () => {
    open(3)
    await act(async () => {
      vm.value = region({ name: "Private" })
      sessionGeneration.value++
      await save()
    })
    expect(fake.updated).toEqual([])
    act(() => {
      row.value = region({ name: "New session" })
    })
    expect(vm.value.name).toBe("New session")
    await act(async () => {
      await save()
    })
    expect(fake.updated).toEqual([[3, row.value]])
  })

  it("clears the old error and draft while waiting for the same id in another session", async () => {
    fake.store.update = fakeStore({ message: "Private" }).store.update
    open(3)
    await act(async () => {
      vm.value = region({ name: "Old" })
      await save()
    })
    expect(host.textContent).toContain("Private")
    act(() => {
      row.value = undefined
      sessionGeneration.value++
    })
    expect(host.textContent).not.toContain("Private")
    act(() => {
      row.value = region({ name: "Fresh" })
    })
    expect(vm.value).toEqual(row.value)
  })

  it("drops an add draft and its pending handoff on reset", async () => {
    open()
    await act(async () => {
      const saved = save()
      vm.value = region({ name: "Private" })
      await saved
    })
    expect(created).toHaveLength(1)
    act(() => {
      sessionGeneration.value++
    })
    expect(vm.value.name).toBe("")
    row.value = region({ id: 7 })
    open(7)
    expect(vm.value).toEqual(row.value)
  })

  for (const refuse of [false, true]) {
    const result = refuse ? "failure" : "success"
    for (const operation of ["create", "update"] as const) {
      it(`ignores ${operation} ${result} after a reset`, async () => {
        const reset = Promise.withResolvers<void>()
        const writes = refuse ? fakeStore({ message: "Private" }, reset.promise) : fakeStore()
        fake.store.create = writes.store.create
        fake.store.update = writes.store.update
        open(operation === "create" ? undefined : 3)
        const saved = save()
        await act(async () => {
          vm.value = region({ name: "Private edits" })
          sessionGeneration.value++
          row.value = region({ name: "New" })
          if (!refuse) await saved
        })
        expect(operation === "create" ? writes.created : writes.updated).toHaveLength(1)
        if (refuse) {
          expect(vm.value.name).toBe(operation === "create" ? "" : "New")
          await act(async () => {
            reset.resolve()
            await saved
          })
        }
        expect(created).toEqual([])
        expect(failed).toEqual([])
        expect(host.textContent).not.toContain("Private")
        expect(vm.value.name).toBe(operation === "create" ? "" : "New")
      })
    }

    it(`keeps a late create ${result} out of a fresh add without a session signal`, async () => {
      delete fake.store.sessionGeneration
      if (refuse) fake.store.create = fakeStore({ message: "Refused" }).store.create
      open()
      const sent = vm.value
      const saved = save()
      open(3)
      open()
      await act(async () => {
        vm.value = region({ name: "New draft" })
        await saved
      })
      expect(created).toEqual([])
      expect(failed).toEqual(refuse ? [sent] : [])
      expect(vm.value.name).toBe("New draft")
      expect(host.textContent).not.toContain("Refused")
      row.value = region({ id: 7 })
      open(7)
      expect(vm.value).toEqual(row.value)
    })
  }
})

/**
 * Mount `CrudEditor` in edit mode with a loading list store, fire its 300 ms skeleton timer
 * synchronously inside `act`, and return how many skeleton field rows (`h-12`) it rendered.
 */
function skeletonFieldCount(children: ComponentChildren): number {
  const globals = globalThis as {
    document?: unknown
    setTimeout?: typeof setTimeout
    clearTimeout?: typeof clearTimeout
  }
  const prevDocument = globals.document
  const prevSetTimeout = globals.setTimeout
  const prevClearTimeout = globals.clearTimeout
  if (!prevSetTimeout || !prevClearTimeout) {
    throw new Error("global timers unavailable")
  }
  const doc = new StubDocument()
  const host = doc.createElement("div")
  doc.body.appendChild(host)
  const pending = new Map<number, () => void>()
  let nextId = -1
  globals.document = doc
  globals.setTimeout = ((fn: TimerHandler, delay?: number, ...args: unknown[]) => {
    if (delay === 300 && typeof fn === "function") {
      const id = nextId--
      pending.set(id, () => fn(...args))
      return id as unknown as ReturnType<typeof setTimeout>
    }
    return prevSetTimeout(fn, delay, ...args)
  }) as typeof setTimeout
  globals.clearTimeout = ((id?: number) => {
    if (typeof id === "number" && pending.delete(id)) return
    prevClearTimeout(id)
  }) as typeof clearTimeout

  const base = fakeStore().store
  const store: CrudEditorStore<Region> = {
    ...base,
    op: {
      ...base.op,
      list: signal({ inProgress: true, result: null, error: null }),
    },
  }

  try {
    act(() => {
      mountRender(
        <CrudEditor
          store={store}
          mode="edit"
          editId={3}
          blank={region()}
          entity="Region"
          cancelHref="/regions"
        >
          {() => children}
        </CrudEditor>,
        host as unknown as Element,
      )
    })
    if (host.findByAttr("aria-hidden", "true") !== null) {
      throw new Error("skeleton rendered before the 300 ms timer fired")
    }
    if (pending.size === 0) throw new Error("expected a 300 ms skeleton timer")
    act(() => {
      for (const callback of [...pending.values()]) callback()
      pending.clear()
    })
    const skeleton = host.findByAttr("aria-hidden", "true")
    if (!skeleton) throw new Error("skeleton did not render after the 300 ms timer fired")
    return skeleton.childNodes.length
  } finally {
    act(() => mountRender(null, host as unknown as Element))
    if (prevDocument === undefined) delete globals.document
    else globals.document = prevDocument
    globals.setTimeout = prevSetTimeout
    globals.clearTimeout = prevClearTimeout
  }
}

describe("CrudEditor loading skeleton", () => {
  it("counts multiple component expressions in a precompiled fragment", () => {
    expect(skeletonFieldCount(jsxTemplate(["", "", "", ""], <Field />, <Field />, <Field />)))
      .toBe(3)
  })

  it("counts static HTML elements in a precompiled fragment", () => {
    expect(skeletonFieldCount(jsxTemplate(["<div>A</div><div>B</div>"]))).toBe(2)
  })

  it("counts mixed static HTML with a dynamic attribute, nested element, and component expression", () => {
    expect(
      skeletonFieldCount(
        jsxTemplate(["<div ", "><span>nested</span></div>", ""], signal("1"), <Field />),
      ),
    ).toBe(2)
  })

  it("counts static HTML elements interleaved with a component expression", () => {
    expect(skeletonFieldCount(jsxTemplate(["<div>A</div>", "<div>B</div>"], <Field />))).toBe(3)
  })

  it("counts a single precompiled wrapper element with nested expressions as one row", () => {
    expect(
      skeletonFieldCount(jsxTemplate(['<div class="wrap">', "", "</div>"], <Field />, <Field />)),
    ).toBe(1)
  })

  it("counts void HTML elements as separate top-level rows", () => {
    expect(skeletonFieldCount(jsxTemplate(['<input type="text"><input type="email">']))).toBe(2)
  })

  it("ignores conditional falsy and text expressions in a precompiled fragment", () => {
    expect(
      skeletonFieldCount(jsxTemplate(["", "", "", "", ""], null, false, "", <Field />)),
    ).toBe(1)
    expect(skeletonFieldCount(jsxTemplate(["<div>A</div>", "", ""], null, false))).toBe(1)
    expect(skeletonFieldCount(jsxTemplate(["<div>A</div>", ""], "note"))).toBe(1)
  })

  it("unwraps nested precompiled and regular fragments", () => {
    expect(
      skeletonFieldCount(jsxTemplate(["", ""], jsxTemplate(["", "", ""], <Field />, <Field />))),
    ).toBe(2)
    expect(
      skeletonFieldCount(jsxTemplate(
        ["", ""],
        <Fragment>
          <Field />
          <Field />
        </Fragment>,
      )),
    ).toBe(2)
  })

  it("flattens array expressions at depth zero", () => {
    expect(
      skeletonFieldCount(
        jsxTemplate(["", ""], [<Field key="a" />, <Field key="b" />, <Field key="c" />]),
      ),
    ).toBe(3)
  })

  it("returns one row for empty or text-only precompiled fragments", () => {
    expect(skeletonFieldCount(jsxTemplate([""]))).toBe(1)
    expect(skeletonFieldCount(jsxTemplate(["plain text"]))).toBe(1)
  })

  it("counts multiple fields in a regular Fragment", () => {
    expect(
      skeletonFieldCount(
        <Fragment>
          <Field />
          <Field />
          <Field />
        </Fragment>,
      ),
    ).toBe(3)
  })

  it("ignores quoted > characters inside HTML attribute values", () => {
    expect(
      skeletonFieldCount(jsxTemplate(['<div title="a /> b"><span>x</span></div><div>y</div>'])),
    ).toBe(2)
    expect(
      skeletonFieldCount(jsxTemplate(["<div title='a /> b'><span>x</span></div><div>y</div>"])),
    ).toBe(2)
    expect(
      skeletonFieldCount(
        jsxTemplate(['<div title="a', 'b"><span>x</span></div><div>y</div>'], " /> "),
      ),
    ).toBe(2)
  })

  it("ignores HTML comments and declarations before and between top-level elements", () => {
    expect(
      skeletonFieldCount(
        jsxTemplate([
          "<!-- note --><div>A</div><!-- <div>skip</div><div>more</div> --><div>B</div>",
        ]),
      ),
    ).toBe(2)
    expect(
      skeletonFieldCount(jsxTemplate(['<!DOCTYPE html><div>A</div><?pi x="1"?><div>B</div>'])),
    ).toBe(2)
    expect(
      skeletonFieldCount(jsxTemplate(["<!-- ", " --><div>A</div><div>B</div>"], <Field />)),
    ).toBe(2)
  })

  it("ignores non-tag angle brackets and self-closing nested elements", () => {
    expect(
      skeletonFieldCount(
        jsxTemplate(['<div>1 < 2</div><svg><path d="M0 0" /></svg><div>B</div>']),
      ),
    ).toBe(3)
  })
})
