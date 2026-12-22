import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { computed, signal } from "@preact/signals"
import { options, type VNode } from "preact"
import type { ComponentChildren } from "preact"
import { render } from "preact-render-to-string"
import { createTranslator, type Translator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import uiDe from "@spy4x/preact-ui/i18n/de"
import uiEn from "@spy4x/preact-ui/i18n/en"
import uiRu from "@spy4x/preact-ui/i18n/ru"
import type { ValidationModel } from "@spy4x/validation/model"
import { agoIn } from "./ago.ts"
import { AssociationEditor, CONFLICT, type CrudAssociationStore } from "./association-editor.tsx"
import { CrudEditor, type CrudEditorProps } from "./crud-editor.tsx"
import { CrudList } from "./crud-list.tsx"
import { DeletionValidation } from "./deletion-validation.tsx"
import { TextField } from "./field.tsx"
import crudDe from "./i18n/de.ts"
import crudEn from "./i18n/en.ts"
import crudRu from "./i18n/ru.ts"
import type { CrudEditorStore, CrudListStore } from "./store.ts"
import type { CrudRow, OperationState } from "./types.ts"

const ENGLISH = createTranslator({
  language: "en",
  catalogs: [{ source: uiEn }, { source: crudEn }],
})

const GERMAN = createTranslator({
  language: "de",
  catalogs: [{ source: uiEn, translation: uiDe }, { source: crudEn, translation: crudDe }],
})

const RUSSIAN = createTranslator({
  language: "ru",
  catalogs: [{ source: uiEn, translation: uiRu }, { source: crudEn, translation: crudRu }],
})

function inLanguage(
  translator: Translator<string> | undefined,
  children: ComponentChildren,
): string {
  return render(
    translator === undefined
      ? <>{children}</>
      : <I18nContext.Provider value={translator}>{children}</I18nContext.Provider>,
  )
}

function inGerman(children: ComponentChildren): string {
  return inLanguage(GERMAN, children)
}

interface Link extends CrudRow {
  zoneId: number
}

const idle: OperationState = { inProgress: false, result: null, error: null }
const settledEmpty: OperationState = { inProgress: false, result: [], error: null }

/** A junction store that holds `rows` and never writes. */
function linkStore(rows: Link[]): CrudAssociationStore<Link> {
  const done = (id: string | number) =>
    Promise.resolve({ error: null, result: { id, zoneId: 0, deletedAt: null } as Link } as const)
  return {
    list: { all: signal(rows) },
    one: { byId: (id) => computed(() => rows.find((row) => row.id === id)) },
    op: {
      create: signal(idle),
      update: () => signal(undefined),
      delete: () => signal(undefined),
      undelete: () => signal(undefined),
    },
    create: (data) => Promise.resolve({ error: null, result: { ...data, id: 9 } } as const),
    update: (_id, data) => Promise.resolve({ error: null, result: data } as const),
    delete: done,
    undelete: done,
  }
}

/** A settled list store with one active row, so the status select renders. */
function listStore(rows: Link[] = [{ id: 1, zoneId: 2, deletedAt: null }]): CrudListStore<Link> {
  return {
    list: { nonDeleted: signal(rows), deleted: signal([]) },
    op: { list: signal({ inProgress: false, result: rows, error: null }) },
  }
}

/** A settled editor store holding no rows, so an edit of any id is missing. */
function emptyEditorStore(): CrudEditorStore<Link> {
  return {
    one: { byId: () => computed(() => undefined) },
    op: {
      list: signal(settledEmpty),
      create: signal(idle),
      update: () => signal(undefined),
    },
    create: (data) => Promise.resolve({ error: null, result: { ...data, id: 9 } } as const),
    update: (_id, data) => Promise.resolve({ error: null, result: data } as const),
  }
}

const sameZone = (row: Link, rows: Link[]) =>
  rows.find((other) => other.id !== row.id && other.zoneId === row.zoneId)

const emptyList = () => (
  <CrudList
    title="Gebiete"
    match={() => true}
    header={<th>Name</th>}
    row={() => <td />}
    rows={signal([])}
    addHref="/new"
  />
)

const noMatchList = () => (
  <CrudList
    title="Gebiete"
    match={() => false}
    header={<th>Name</th>}
    row={() => <td />}
    rows={signal([{ id: 1, zoneId: 2, deletedAt: null }])}
    query={signal("missing")}
  />
)

const missingEdit = (notFoundLabel?: string) => (
  <CrudEditor
    mode="edit"
    editId={99}
    store={emptyEditorStore()}
    blank={{ id: 0, zoneId: 0, deletedAt: null } as Link}
    entity="Gebiet"
    cancelHref="/back"
    notFoundLabel={notFoundLabel}
  >
    {({ vm, vl }) => <TextField vm={vm} vl={vl} name="zoneId" label="Zone" />}
  </CrudEditor>
)

/** Five days ago, fixed once so that two renders of the same fixture match. */
const FIVE_DAYS_AGO = new Date(Date.now() - 5 * 86_400_000)

const activeLink = () => (
  <AssociationEditor
    mode="edit"
    editId={1}
    store={linkStore([])}
    blank={{ id: 1, zoneId: 0, deletedAt: null } as Link}
    entity="Zuordnung"
    cancelHref="/back"
    conflictField="zoneId"
    conflict={sameZone}
  >
    {({ vm, vl }) => <TextField vm={vm} vl={vl} name="zoneId" label="Zone" />}
  </AssociationEditor>
)

const removedLink = () => (
  <AssociationEditor
    mode="edit"
    editId={1}
    store={linkStore([])}
    blank={{ id: 1, zoneId: 0, deletedAt: FIVE_DAYS_AGO } as Link}
    entity="Zuordnung"
    cancelHref="/back"
    conflictField="zoneId"
    conflict={() => undefined}
  >
    {({ vm, vl }) => <TextField vm={vm} vl={vl} name="zoneId" label="Zone" />}
  </AssociationEditor>
)

const removedDuplicate = () => (
  <AssociationEditor
    mode="add"
    store={linkStore([{ id: 5, zoneId: 0, deletedAt: FIVE_DAYS_AGO }])}
    blank={{ id: 0, zoneId: 0, deletedAt: null } as Link}
    entity="Zuordnung"
    cancelHref="/back"
    conflictField="zoneId"
    conflict={sameZone}
  >
    {({ vm, vl }) => <TextField vm={vm} vl={vl} name="zoneId" label="Zone" />}
  </AssociationEditor>
)

const blocked = () => (
  <DeletionValidation model="Gebiet" dependencies={[{ kind: "Orte", values: [] }]} />
)

interface CapturedConfirm {
  label: string
  title: string
  message: string
  errorLabel: string
}

/**
 * Render `node` and capture the `validate` callback passed to `CrudEditor` and every confirm-dialog
 * wording object built for a `ConfirmedAction`. String rendering never runs effects or opens a
 * dialog on click, so reading the vnodes as Preact creates them checks the exact words wired in.
 */
function captureAssociation(
  translator: Translator<string> | undefined,
  node: ComponentChildren,
): {
  validate?: CrudEditorProps<Link>["validate"]
  confirms: CapturedConfirm[]
} {
  let validate: CrudEditorProps<Link>["validate"]
  const confirms: CapturedConfirm[] = []
  const previous = options.vnode
  options.vnode = (vnode: VNode) => {
    if (vnode.type === CrudEditor) {
      validate = (vnode.props as CrudEditorProps<Link>).validate
    } else if (typeof vnode.type === "function") {
      const wording = (vnode.props as { wording?: CapturedConfirm }).wording
      if (wording && "title" in wording && "message" in wording && "errorLabel" in wording) {
        confirms.push(wording)
      }
    }
    previous?.(vnode)
  }
  try {
    inLanguage(translator, node)
  } finally {
    options.vnode = previous
  }
  return { validate, confirms }
}

describe("the crud components under a translator", () => {
  it("render the same English with the English catalog as without a provider", () => {
    for (
      const fixture of [
        emptyList,
        noMatchList,
        missingEdit,
        activeLink,
        removedLink,
        removedDuplicate,
        blocked,
      ]
    ) {
      expect(inLanguage(ENGLISH, fixture())).toBe(inLanguage(undefined, fixture()))
    }
  })

  it("word an empty list, a search with no match and the status filter in the translator's language", () => {
    const empty = inGerman(emptyList())
    expect(empty).toContain(crudDe["CrudList.emptyTitle"])
    expect(empty).toContain(`placeholder="${crudDe["CrudList.searchPlaceholder"]}"`)
    expect(empty).toContain(crudDe["CrudList.addLabel"])

    const noMatch = inGerman(noMatchList())
    expect(noMatch).toContain(crudDe["CrudList.noMatchTitle"])
    expect(noMatch).not.toContain(crudEn["CrudList.noMatchTitle"])

    // Russian has a distinct status label ("Статус" vs English "Status"), so both default and
    // override are observable.
    const statusList = (label?: string) => (
      <CrudList
        title="Регионы"
        store={listStore()}
        match={() => true}
        header={<th>Name</th>}
        row={() => <td />}
        statusFilter={label === undefined ? undefined : { label }}
      />
    )
    const translatedStatus = inLanguage(RUSSIAN, statusList())
    expect(translatedStatus).toContain(`>${crudRu["CrudList.statusLabel"]}</label>`)
    expect(translatedStatus).not.toContain(">Status</label>")

    const overriddenStatus = inLanguage(RUSSIAN, statusList("Состояние"))
    expect(overriddenStatus).toContain(">Состояние</label>")
    expect(overriddenStatus).not.toContain(`>${crudRu["CrudList.statusLabel"]}</label>`)
  })

  it("word the missing-row error in the translator's language, and let notFoundLabel override it", () => {
    const html = inGerman(missingEdit())
    expect(html).toContain("Gebiet nicht gefunden")
    expect(html).not.toContain("Couldn't find this")

    const overridden = inGerman(missingEdit("Dieses Gebiet fehlt"))
    expect(overridden).toContain("Dieses Gebiet fehlt")
    expect(overridden).not.toContain("Gebiet nicht gefunden")
  })

  it("word live and removed conflict notices in the translator's language", () => {
    const liveStore = linkStore([{ id: 5, zoneId: 3, deletedAt: null }])
    const removedStore = linkStore([{ id: 5, zoneId: 3, deletedAt: FIVE_DAYS_AGO }])
    const editor = (store: CrudAssociationStore<Link>, overrides?: {
      conflictMessage?: string
      conflictRemovedMessage?: string
    }) => (
      <AssociationEditor
        mode="add"
        store={store}
        blank={{ id: 0, zoneId: 3, deletedAt: null } as Link}
        entity="Zuordnung"
        cancelHref="/back"
        conflictField="zoneId"
        conflict={sameZone}
        {...overrides}
      >
        {({ vm, vl }) => <TextField vm={vm} vl={vl} name="zoneId" label="Zone" />}
      </AssociationEditor>
    )
    const draft: Link = { id: 0, zoneId: 3, deletedAt: null }
    const clean: ValidationModel<Link> = {}

    const liveDe = captureAssociation(GERMAN, editor(liveStore)).validate?.(draft, clean)
    expect(liveDe?.zoneId?.[CONFLICT]?.message).toBe("„Zuordnung“ gibt es schon.")

    const removedDe = captureAssociation(GERMAN, editor(removedStore)).validate?.(draft, clean)
    expect(removedDe?.zoneId?.[CONFLICT]?.message).toBe("„Zuordnung“ wurde schon einmal entfernt.")

    // Restore hint renders directly when the conflicting row was removed.
    const hintHtml = inGerman(removedDuplicate())
    expect(hintHtml).toContain(crudDe["AssociationEditor.restoreHint"])
    expect(hintHtml).not.toContain(crudEn["AssociationEditor.restoreHint"])

    // Prop overrides still win over the catalog.
    const customLive = captureAssociation(
      GERMAN,
      editor(liveStore, { conflictMessage: "Doppelt." }),
    ).validate?.(draft, clean)
    expect(customLive?.zoneId?.[CONFLICT]?.message).toBe("Doppelt.")

    const customRemoved = captureAssociation(
      GERMAN,
      editor(removedStore, { conflictRemovedMessage: "War entfernt." }),
    ).validate?.(draft, clean)
    expect(customRemoved?.zoneId?.[CONFLICT]?.message).toBe("War entfernt.")

    // English catalog matches no provider for both conflict messages.
    expect(captureAssociation(ENGLISH, editor(liveStore)).validate?.(draft, clean))
      .toEqual(captureAssociation(undefined, editor(liveStore)).validate?.(draft, clean))
    expect(captureAssociation(ENGLISH, editor(removedStore)).validate?.(draft, clean))
      .toEqual(captureAssociation(undefined, editor(removedStore)).validate?.(draft, clean))
  })

  it("word the delete and restore confirmation dialogs in the translator's language", () => {
    const deleteDe = captureAssociation(GERMAN, activeLink()).confirms
    expect(deleteDe).toHaveLength(1)
    expect(deleteDe[0]).toMatchObject({
      label: crudDe["AssociationEditor.deleteLabel"],
      title: "Zuordnung löschen?",
      message: "Du kannst „Zuordnung“ später wiederherstellen.",
      errorLabel: crudDe["AssociationEditor.deleteErrorLabel"],
    })

    const restoreDe = captureAssociation(GERMAN, removedLink()).confirms
    expect(restoreDe).toHaveLength(1)
    expect(restoreDe[0]).toMatchObject({
      label: crudDe["AssociationEditor.restoreLabel"],
      title: "Zuordnung wiederherstellen?",
      message: "„Zuordnung“ ist danach wieder da, genau wie vorher.",
      errorLabel: crudDe["AssociationEditor.restoreErrorLabel"],
    })

    // The restore offer on a removed duplicate uses the same translated confirm wording.
    const offerDe = captureAssociation(GERMAN, removedDuplicate()).confirms
    expect(offerDe).toHaveLength(1)
    expect(offerDe[0]).toMatchObject({
      title: "Zuordnung wiederherstellen?",
      message: "„Zuordnung“ ist danach wieder da, genau wie vorher.",
    })

    // Prop overrides still win over the catalog.
    const customDelete = captureAssociation(
      GERMAN,
      <AssociationEditor
        mode="edit"
        editId={1}
        store={linkStore([])}
        blank={{ id: 1, zoneId: 0, deletedAt: null } as Link}
        entity="Zuordnung"
        cancelHref="/back"
        conflictField="zoneId"
        conflict={sameZone}
        confirmDeleteTitle="Entfernen?"
        confirmDelete="Bleibt im Verlauf."
      >
        {({ vm, vl }) => <TextField vm={vm} vl={vl} name="zoneId" label="Zone" />}
      </AssociationEditor>,
    ).confirms
    expect(customDelete[0]).toMatchObject({
      title: "Entfernen?",
      message: "Bleibt im Verlauf.",
    })

    const customRestore = captureAssociation(
      GERMAN,
      <AssociationEditor
        mode="edit"
        editId={1}
        store={linkStore([])}
        blank={{ id: 1, zoneId: 0, deletedAt: FIVE_DAYS_AGO } as Link}
        entity="Zuordnung"
        cancelHref="/back"
        conflictField="zoneId"
        conflict={sameZone}
        confirmRestoreTitle="Zurückholen?"
        confirmRestore="Kommt zurück."
      >
        {({ vm, vl }) => <TextField vm={vm} vl={vl} name="zoneId" label="Zone" />}
      </AssociationEditor>,
    ).confirms
    expect(customRestore[0]).toMatchObject({
      title: "Zurückholen?",
      message: "Kommt zurück.",
    })

    // English catalog matches no provider for both confirmation wordings.
    expect(captureAssociation(ENGLISH, activeLink()).confirms)
      .toEqual(captureAssociation(undefined, activeLink()).confirms)
    expect(captureAssociation(ENGLISH, removedLink()).confirms)
      .toEqual(captureAssociation(undefined, removedLink()).confirms)
  })

  it("put the entity into the translated title, removed line and archive heading", () => {
    const html = inGerman(removedLink())
    expect(html).toContain("Zuordnung bearbeiten")
    expect(html).toContain(">Wiederherstellen</button>")
    expect(html).toContain("Entfernt vor 5 Tagen")
    expect(inGerman(blocked())).toContain(
      "Archiviere zuerst diese Einträge, dann kannst du „Gebiet“ archivieren:",
    )
  })

  it("say how long ago in Intl's words only under a language other than English", () => {
    const at = FIVE_DAYS_AGO
    const english = createTranslator({ language: "en-GB", catalogs: [{ source: crudEn }] })
    expect(agoIn(GERMAN, at)).toBe("vor 5 Tagen")
    expect(agoIn(english, at)).toBe("5 days ago")
    expect(agoIn(GERMAN, null)).toBe(agoIn(english, null))
  })
})
