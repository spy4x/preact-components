import { IconSpinner } from "@spy4x/preact-icons"
import { cn } from "@spy4x/preact-cn"
import { Button } from "@spy4x/preact-ui/button"
import { Checkbox } from "@spy4x/preact-ui/checkbox"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Stack } from "@spy4x/preact-ui/layout"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader, type PageHeaderProps } from "@spy4x/preact-ui/page-header"
import { type ReadonlySignal, type Signal, useSignal, useSignalEffect } from "@preact/signals"
import type { Type } from "arktype"
import { type ComponentChildren, Fragment, type JSX, toChildArray } from "preact"
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks"
import { formatTime } from "@spy4x/platform/universal/time"
import { useLabels, useT } from "@spy4x/preact-ui/i18n"
import { agoIn } from "./ago.ts"
import {
  type FieldIssue,
  FORM_FIELD,
  isValid,
  sameValidation,
  validateSchema,
  type ValidationModel,
} from "@spy4x/validation/model"
import { DeletionValidation } from "./deletion-validation.tsx"
import { setField } from "./field.tsx"
import { listSettled } from "./list-settled.ts"
import type { CrudEditorStore } from "./store.ts"
import type { CrudRow, DeletionDependency, StoreErrorLike } from "./types.ts"

/** How long a loading form stays blank before its skeleton shows, in milliseconds. */
const skeletonDelay = 300

/** HTML void elements: they have no closing tag and never nest children. */
const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
])

/**
 * Count top-level elements and depth-0 expressions inside a precompiled JSX fragment (`jsxTemplate`
 * output carrying `props.tpl` and `props.exprs`).
 */
function countTemplateFields(tpl: readonly string[], exprs: readonly unknown[]): number {
  let staticCount = 0
  let depth = 0
  let inTag = false
  let inComment = false
  let quote = ""
  let isClosing = false
  let selfClosing = false
  let readingTagName = false
  let tagName = ""
  const topExprs: ComponentChildren[] = []

  for (let chunkIndex = 0; chunkIndex < tpl.length; chunkIndex++) {
    const chunk = tpl[chunkIndex]
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i]
      if (inComment) {
        if (chunk.startsWith("-->", i)) {
          inComment = false
          i += 2
        }
        continue
      }
      if (inTag) {
        if (quote !== "") {
          if (ch === quote) quote = ""
          continue
        }
        if (ch === '"' || ch === "'") {
          quote = ch
          selfClosing = false
          readingTagName = false
        } else if (ch === ">") {
          inTag = false
          readingTagName = false
          if (isClosing) {
            depth = Math.max(0, depth - 1)
          } else if (tagName !== "" && !selfClosing && !VOID_ELEMENTS.has(tagName.toLowerCase())) {
            depth++
          }
        } else if (ch === "/") {
          selfClosing = true
          readingTagName = false
        } else if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f") {
          readingTagName = false
        } else {
          selfClosing = false
          if (readingTagName) tagName += ch
        }
        continue
      }
      if (ch !== "<") continue
      if (chunk.startsWith("<!--", i)) {
        inComment = true
        i += 3
        continue
      }
      const next = chunk[i + 1] ?? ""
      if (next === "!" || next === "?") {
        inTag = true
        isClosing = false
        selfClosing = false
        readingTagName = false
        tagName = ""
      } else if (next === "/") {
        inTag = true
        isClosing = true
        selfClosing = false
        readingTagName = false
        tagName = ""
        i++
      } else if (/[A-Za-z]/.test(next)) {
        inTag = true
        isClosing = false
        selfClosing = false
        readingTagName = true
        tagName = ""
        if (depth === 0) staticCount++
      }
    }
    if (!inTag && !inComment && depth === 0 && chunkIndex < exprs.length) {
      topExprs.push(exprs[chunkIndex] as ComponentChildren)
    }
  }

  if (staticCount === 0) return fieldCount(topExprs)
  return staticCount + toChildArray(topExprs).filter((child) => typeof child === "object").length
}

/**
 * How many field rows `children` renders, so the loading skeleton draws as many: the elements at the
 * top of what it returns, looking through a regular or precompiled JSX fragment that wraps them
 * all. At least one.
 */
function fieldCount(rendered: ComponentChildren): number {
  const top = toChildArray(rendered)
  const only = top.length === 1 ? top[0] : undefined
  if (typeof only === "object" && only.type === Fragment) {
    const props = only.props as {
      children?: ComponentChildren
      tpl?: readonly string[]
      exprs?: readonly unknown[]
    }
    if (Array.isArray(props.tpl)) {
      return countTemplateFields(props.tpl, Array.isArray(props.exprs) ? props.exprs : [])
    }
    return fieldCount(props.children)
  }
  return Math.max(1, top.filter((child) => typeof child === "object").length)
}

/**
 * The six-part editor harness, once.
 *
 * Every source editor was the same sequence — load the row from the store once, validate it on
 * every change, offer the archive toggle, submit through the store, reload the row, and render a
 * page title, a card, a footer and the dependency list — with a different field list in the middle.
 * The field list is the `children` slot; everything around it is here. Nothing about the entity is
 * hardcoded, so an editor is its schema plus its fields.
 */

/** Whether the form validates, whether it is busy, and whether Save is live. */
export interface EditorState {
  /** The form is initialised and carries no issue. */
  valid: boolean
  /** The user may not change the entity, or a request is in flight. */
  busy: boolean
  /** Save is enabled: valid, not busy, and nothing blocks the archive. */
  saveEnabled: boolean
}

/** What {@link editorState} derives its answer from. */
export interface EditorStateInput<M extends object> {
  /** Whether the model has been loaded from the store. */
  initialized: boolean
  /** The current validation model. */
  validation: ValidationModel<M>
  /** Whether the current user may change this entity. */
  canChange: boolean
  /** Whether the create or update request is in flight. */
  inProgress: boolean
  /** How many entities block the archive. */
  blocked: number
}

/**
 * Derive the form's chrome from the store's state.
 *
 * Split out of the component so the save-enabled rule is testable without a DOM: a form is only
 * savable once it has been initialised — an editor whose row has not loaded is not an empty row,
 * it is a form nobody has seen yet.
 */
export function editorState<M extends object>(input: EditorStateInput<M>): EditorState {
  const valid = input.initialized && isValid(input.validation)
  const busy = !input.canChange || input.inProgress
  return { valid, busy, saveEnabled: valid && !busy && input.blocked === 0 }
}

/** The store slice a submit writes through. */
export type CrudSubmitStore<M extends CrudRow> = Pick<CrudEditorStore<M>, "create" | "update">

/** What {@link submitEditor} decided. */
export interface CrudSubmitOutcome<M extends CrudRow> {
  /** The row a create returned, so the caller can navigate to it. */
  created: M | null
  /** Whether a row was updated — the caller then reloads the form from the store. */
  updated: boolean
  /** The failure, when the store reported one. */
  error: StoreErrorLike | null
}

/** A submit, narrowed by mode: an edit has an id to patch, an add does not. */
export type CrudSubmitInput<M extends CrudRow> =
  | { mode: "add"; store: CrudSubmitStore<M>; value: M }
  | {
    mode: "edit"
    id: string | number
    store: CrudSubmitStore<M>
    value: M
    /** How many entities block the archive. A blocked edit is not submitted at all. */
    blocked?: number
  }

/**
 * Route a submit to the store operation the mode implies.
 *
 * Split out of the component so the routing is testable against a fake store: an add creates and
 * hands the new row back for navigation, an edit patches and asks for a reload, and an edit whose
 * archive is blocked writes nothing. Structured refusals keep their messages. A thrown exception
 * is replaced with safe retry advice before it reaches the form or the caller.
 */
export async function submitEditor<M extends CrudRow>(
  input: CrudSubmitInput<M>,
  exceptionMessage = CRUD_EDITOR_LABELS.saveRetryLabel,
): Promise<CrudSubmitOutcome<M>> {
  try {
    return await writeThroughStore(input)
  } catch {
    return { created: null, updated: false, error: { message: exceptionMessage } }
  }
}

/** The store call {@link submitEditor} makes; a store that throws is caught there. */
async function writeThroughStore<M extends CrudRow>(
  input: CrudSubmitInput<M>,
): Promise<CrudSubmitOutcome<M>> {
  if (input.mode === "add") {
    const outcome = await input.store.create(input.value)
    return outcome.error === null
      ? { created: outcome.result, updated: false, error: null }
      : { created: null, updated: false, error: outcome.error }
  }

  if ((input.blocked ?? 0) > 0) return { created: null, updated: false, error: null }

  const outcome = await input.store.update(input.id, input.value)
  return outcome.error === null
    ? { created: null, updated: true, error: null }
    : { created: null, updated: false, error: outcome.error }
}

/** A save the store refused after its row left the screen, as `onSaveError` receives it. */
export interface CrudSaveFailure<M extends CrudRow> {
  /** The id of the row that was saved; `undefined` for an add. */
  editId: string | number | undefined
  /** The values sent to the store, which the form no longer holds. */
  values: M
  /** The store's error. */
  error: StoreErrorLike
}

/**
 * What the editor does once the store answers a save: show the error in the form, hand it to
 * `onSaveError`, call `onCreated` with the new row (and any newer `draft` typed during the save),
 * reload the row from the store, or nothing.
 */
export type CrudSaveAction<M extends CrudRow> =
  | { kind: "show-error"; error: StoreErrorLike }
  | { kind: "report-error"; failure: CrudSaveFailure<M> }
  | { kind: "created"; row: M; draft?: M }
  | { kind: "reload" }
  | { kind: "none" }

/** What {@link routeSaveOutcome} decides from. */
export interface CrudSaveRouteInput<M extends CrudRow> {
  /** The row key the form showed when Save was pressed. */
  savedKey: string
  /** The row key the form shows now. */
  currentKey: string
  /** The id of the row that was saved, read when Save was pressed; `undefined` for an add. */
  savedId: string | number | undefined
  /** The values sent to the store. */
  sent: M
  /** The values the form holds now, used to keep edits made while a create was in flight. */
  current?: M
  /** Whether the original form is still mounted, without a switch away and back. */
  mounted: boolean
  /** Whether the form still holds the values that were sent. */
  formUnchanged: boolean
  /** What the store answered. */
  outcome: CrudSubmitOutcome<M>
}

/**
 * Carry edits made while a create was in flight onto the row the server returned.
 *
 * Compares each own key of `current` against `sent` with `Object.is`, so server-assigned columns
 * come from `created` while every field the user changed keeps its newer value. Returns `undefined`
 * when nothing changed since Save was pressed.
 */
export function mergeCreatedDraft<M extends CrudRow>(
  created: M,
  sent: M,
  current: M,
): M | undefined {
  let merged: M | undefined
  for (const key of Object.keys(current) as (keyof M)[]) {
    if (Object.is(current[key], sent[key])) continue
    merged ??= { ...created }
    merged[key] = current[key]
  }
  return merged
}

/**
 * Entities blocking the archive of `row`, or `[]` when the row is not being newly archived.
 *
 * Editing an already-archived row (`stored.deletedAt` set) must remain savable without un-archiving
 * it first; blockers only apply while `deletedAt` moves from unset to set.
 */
export function archiveBlockers<M extends CrudRow>(
  row: M,
  stored: M | undefined,
  dependencies?: (row: NoInfer<M>) => DeletionDependency[],
): DeletionDependency[] {
  return Boolean(row.deletedAt) && !stored?.deletedAt ? (dependencies?.(row) ?? []) : []
}

/**
 * Decide where a save's answer goes.
 *
 * Show a failure in the original form while it stays open. After a switch or unmount, report
 * failures to `onSaveError` so the caller can recover the values sent. Ignore late successes:
 * navigating or reloading would discard the current draft, even on a return to the same row.
 */
export function routeSaveOutcome<M extends CrudRow>(
  input: CrudSaveRouteInput<M>,
): CrudSaveAction<M> {
  const { outcome } = input
  const sameRow = input.savedKey === input.currentKey
  if (outcome.error !== null) {
    if (sameRow && input.mounted) return { kind: "show-error", error: outcome.error }
    const failure = { editId: input.savedId, values: input.sent, error: outcome.error }
    return { kind: "report-error", failure }
  }
  if (!sameRow || !input.mounted) return { kind: "none" }
  if (outcome.created !== null) {
    const draft = input.current !== undefined && !input.formUnchanged
      ? mergeCreatedDraft(outcome.created, input.sent, input.current)
      : undefined
    return draft === undefined
      ? { kind: "created", row: outcome.created }
      : { kind: "created", row: outcome.created, draft }
  }
  return outcome.updated && input.formUnchanged ? { kind: "reload" } : { kind: "none" }
}

/** What the archive toggle changes: the soft-delete column, and what blocks it. */
export interface ArchiveToggleState {
  /** The next value of `deletedAt`: a fresh instant, or `null` when un-archiving. */
  deletedAt: Date | null
  /** Entities blocking the archive; empty when un-archiving. */
  blocked: DeletionDependency[]
}

/**
 * The archive toggle's next state.
 *
 * Archiving asks what still points at the row before it stamps it, because a row whose children
 * would be orphaned is not archived at all; un-archiving clears the list. Either way the row keeps
 * its place in the collection — this is a soft delete, expressed as a field of the update the form
 * submits, so the scaffold never issues a `DELETE`.
 */
export function toggleArchiveState<M extends CrudRow>(
  row: M,
  dependencies?: (row: NoInfer<M>) => DeletionDependency[],
): ArchiveToggleState {
  if (row.deletedAt) return { deletedAt: null, blocked: [] }
  return { deletedAt: new Date(), blocked: dependencies?.(row) ?? [] }
}

/** What {@link reconcileRemoteRow} returned after comparing a draft against a baseline and a remote row. */
export interface ReconcileResult<M extends CrudRow> {
  /** The merged row: remote values adopted for untouched fields, draft kept for edited fields. */
  value: M
  /** Whether any untouched field changed to adopt a newer remote value. */
  changed: boolean
  /** Field keys where both the draft and the remote row changed away from the baseline to different values. */
  conflicts: string[]
}

/** Whether `value` is a plain object whose own keys should be compared recursively. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** Compare two field values by value: primitives (`NaN` equals `NaN`), `Date`, arrays, and plain objects. */
function sameFieldValue(a: unknown, b: unknown): boolean {
  if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return true
  if (a instanceof Date && b instanceof Date) return sameFieldValue(a.getTime(), b.getTime())
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!sameFieldValue(a[i], b[i])) return false
    }
    return true
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a)
    const keysB = Object.keys(b)
    if (keysA.length !== keysB.length) return false
    for (const key of keysA) {
      if (!Object.hasOwn(b, key) || !sameFieldValue(a[key], b[key])) return false
    }
    return true
  }
  return false
}

/**
 * Merge a newer store row into an open form's draft using the last row loaded as the baseline.
 *
 * Untouched fields adopt the remote value (cloned so the form never mutates the store), fields
 * edited in the form keep the draft, and fields changed on both sides to different values are
 * listed in `conflicts`. When nothing changed, `draft` itself is returned so reference equality
 * checks stay true.
 */
export function reconcileRemoteRow<M extends CrudRow>(
  baseline: M,
  draft: M,
  remote: M,
): ReconcileResult<M> {
  const baseRec = baseline as Record<string, unknown>
  const draftRec = draft as Record<string, unknown>
  const remoteRec = remote as Record<string, unknown>
  const keys = new Set([
    ...Object.keys(baseRec),
    ...Object.keys(draftRec),
    ...Object.keys(remoteRec),
  ])
  let next: Record<string, unknown> | null = null
  let changed = false
  const conflicts: string[] = []

  for (const key of keys) {
    const localChanged = !sameFieldValue(draftRec[key], baseRec[key])
    const remoteChanged = !sameFieldValue(remoteRec[key], baseRec[key])
    if (!localChanged && remoteChanged) {
      if (next === null) next = { ...draftRec }
      if (Object.hasOwn(remoteRec, key)) next[key] = structuredClone(remoteRec[key])
      else delete next[key]
      changed = true
    } else if (
      localChanged && remoteChanged && !sameFieldValue(draftRec[key], remoteRec[key])
    ) {
      conflicts.push(key)
    }
  }

  return { value: (next ?? draft) as M, changed, conflicts }
}

/** What the form body receives: the model signal to write, the validation signal to read. */
export interface CrudEditorSlot<M extends CrudRow> {
  /** Model signal the field rows read and write. */
  vm: Signal<M>
  /** Validation model signal the field rows show issues from. */
  vl: ReadonlySignal<ValidationModel<M>>
}

/** Which mode the editor is in. `editId` is required exactly when the mode is `"edit"`. */
export type CrudEditorMode =
  | { mode: "add"; editId?: undefined }
  | { mode: "edit"; editId: string | number }

/**
 * Everything a CRUD editor needs, whatever it is editing.
 *
 * The row type is inferred from `blank` alone: every other mention of `M` is wrapped in `NoInfer`,
 * because a store's `create` and a field row's `vm` are inference sites too, and TypeScript would
 * otherwise give up and settle on the `CrudRow` constraint rather than the caller's row.
 */
export interface CrudEditorBaseProps<M extends CrudRow> {
  /** Store the row is read from and written back to. */
  store: CrudEditorStore<NoInfer<M>>
  /**
   * Model `mode="add"` starts from.
   *
   * The whole row, including the server-owned columns: the store's create schema ignores them, and
   * the archive toggle and the dependency lookup read `deletedAt` and `id` from the same signal.
   */
  blank: M
  /**
   * Schema the model is validated against on every change.
   *
   * Omit it for a form with nothing to validate — an association row has no rules of its own — and
   * only the caller's own `validate` port runs.
   */
  schema?: Type
  /** Entity name in the page title and the "not found" message, for example `"Region"`. */
  entity: string
  /**
   * Full page title. Defaults to `Add <entity>` or `Edit <entity>` in sentence case (`Edit team`;
   * an acronym such as `API key` keeps its capitals; a language other than English keeps `entity`
   * as written). A string is the `PageHeader`
   * title; anything else is drawn as its `heading`, with the default text as the tooltip.
   */
  title?: ComponentChildren
  /**
   * Level of the title's heading, `<h1>` to `<h6>`. Defaults to `1`. Pick another when the page
   * already has its `<h1>`; the look stays the same.
   */
  headingLevel?: PageHeaderProps["headingLevel"]
  /** Shown when `mode="edit"` names a row the store does not hold. Defaults to `Couldn't find this <entity>`. */
  notFoundLabel?: string
  /** Retry a failed list load. Update the store's list state or supply the row on success. */
  onRetryLoad?: () => void | Promise<void>
  /** Override the catalog wording for load failures, unavailable rows and save exceptions. */
  labels?: {
    loadErrorLabel?: string
    retryLabel?: string
    unavailableLabel?: string
    saveRetryLabel?: string
  }
  /** Where Cancel points. */
  cancelHref: string
  /** Label of the Cancel link. Defaults to `"Cancel"`. */
  cancelLabel?: string
  /** Label of the Save button. Defaults to `"Save"`. */
  saveLabel?: string
  /**
   * What a failed save is introduced with, before the store's own message. Defaults to
   * `"Couldn't save"`.
   */
  saveErrorLabel?: string
  /**
   * Warning shown above Save when both the open form and the store changed the same field to
   * different values. Defaults to `"This record was changed elsewhere. Your edits were kept."`.
   */
  changedElsewhereLabel?: string
  /**
   * Called after a successful create, with the created row and, when the form changed while the
   * create was in flight, those merged values as `draft`. Navigate from here.
   */
  onCreated?: (row: NoInfer<M>, draft?: NoInfer<M>) => void
  /**
   * Called when a save fails after its row left the screen: `editId` or the mode changed, or the
   * editor unmounted, before the store answered. It gets the saved row's id, the values sent and the
   * store's error, so the app can tell the person and offer the values back. A failure while the row
   * is still on screen is shown in the form instead and does not call this. Without it, such a late
   * failure is dropped. A store session reset discards all pending answers, including failures.
   */
  onSaveError?: (failure: CrudSaveFailure<NoInfer<M>>) => void
  /**
   * Whether the current user may change this entity. Defaults to `true`; `false` renders a
   * read-only form, whose footer keeps Cancel as the way back and drops everything that writes.
   */
  canChange?: () => boolean
  /**
   * Extra validation, run after the schema on every change.
   *
   * Domain checks belong here — a value that must be unique, a foreign key that points at an
   * archived row. Reading signals inside it is what makes the editor re-validate when those rows
   * load, so a check against a not-yet-loaded collection fixes itself.
   */
  validate?: (
    value: NoInfer<M>,
    vl: ValidationModel<NoInfer<M>>,
  ) => ValidationModel<NoInfer<M>>
  /**
   * The archive toggle, for a row that is archived rather than removed.
   *
   * Omit it and the form has no toggle at all — which is what a junction row wants, since a
   * relation between two entities has no life of its own to keep. Passing the object is what turns
   * the toggle on, so an editor whose entity nothing points at still archives.
   */
  archive?: ArchiveConfig<NoInfer<M>>
  /**
   * The form body: the editor's own field rows, one per grid cell.
   *
   * A function rather than children so the rows receive the model and validation signals directly
   * — the same contract every field row in `field.tsx` takes. Whatever cannot be expressed as a
   * field row (a schedule grid, a nested table) is written here and gets the same harness around it.
   */
  children: (slot: CrudEditorSlot<NoInfer<M>>) => ComponentChildren
  /**
   * Content between the field grid and the footer: a conflict notice, a warning, a hint.
   *
   * A function of the editor's context like `children`, so a component wrapping this one can read
   * the model — which is what an association editor needs in order to notice a duplicate. The
   * caller keeps the explanation; the scaffold only reserves the slot.
   */
  notice?: (slot: CrudEditorSlot<NoInfer<M>>) => ComponentChildren
  /**
   * Content at the start of the footer, before Cancel and Save. A function of the editor's context,
   * like `children`.
   *
   * Where an operation the scaffold does not perform belongs — an association editor's Delete and
   * Restore, which end a row instead of archiving it.
   */
  footerSlot?: (slot: CrudEditorSlot<NoInfer<M>>) => ComponentChildren
  class?: string
}

/**
 * The archive toggle: a checkbox in the footer that stamps `deletedAt` through the update the form
 * already submits, plus whatever has to be archived first for it to be allowed.
 */
export interface ArchiveConfig<M extends CrudRow> {
  /** Label of the checkbox. Defaults to `"Archived"`. */
  label?: string
  /**
   * Heading of the list of what blocks the archive. Defaults to
   * `Archive these first, then you can archive this <entity>:`.
   */
  blockedLabel?: string
  /**
   * Entities blocking the archive of a row. A non-empty answer disables Save and is listed under
   * the form. Omit it when nothing can block the archive.
   */
  dependencies?: (row: M) => DeletionDependency[]
}

/** {@link CrudEditorBaseProps} plus the mode. */
export type CrudEditorProps<M extends CrudRow> = CrudEditorBaseProps<M> & CrudEditorMode

/** The editor's English words, each a key `CrudEditor.<field>` of the catalog. */
const CRUD_EDITOR_LABELS = {
  addTitle: (entity: string) => `Add ${entity}`,
  editTitle: (entity: string) => `Edit ${entity}`,
  notFoundLabel: (entity: string) => `Couldn't find this ${entity}`,
  cancelLabel: "Cancel",
  saveLabel: "Save",
  saveErrorLabel: "Couldn't save",
  loadErrorLabel: "Couldn't load this record.",
  retryLabel: "Try again",
  unavailableLabel: "This record is unavailable. Copy your changes before leaving.",
  saveRetryLabel: "Try again.",
  changedElsewhereLabel: "This record was changed elsewhere. Your edits were kept.",
  archiveLabel: "Archived",
}

/**
 * Add/edit form for one row of a collection.
 *
 * Add and edit differ in exactly three places: where the starting model comes from, which operation
 * the busy flag watches, and what happens after a successful submit. Everything else — the
 * validation loop, the archive toggle, the soft delete that is an update and never a `DELETE`, the
 * blocking-dependency list — is shared.
 *
 * One issue type has no field row to appear beside: a `schema` rule that compares two fields, or a
 * value arktype rejects before it becomes an object. `validateSchema` files that under
 * {@link FORM_FIELD}, and this is where it is shown — a live region above Save, present on
 * every render (empty until such an issue arrives, the same "created once, filled later" shape
 * `Combobox` uses, so assistive technology announces the message rather than staying silent about a
 * region that arrived with its text already inside it) and always named by Save's
 * `aria-describedby`, so a screen-reader user who lands on the disabled button — Tab skips it, but
 * browse mode does not — is told why. An issue here always fails {@link isValid}, the same as any
 * field's.
 *
 * A save the store refuses, or one that throws, is shown above Save too, in the library's
 * `ErrorState` (a `role="alert"`, the same panel `CrudList` shows a failed load in), and stays
 * until the next save. One that fails after its row left the screen goes to `onSaveError` instead.
 *
 * An absent row shows a load error or `notFoundLabel` in place of the form. If a row disappears
 * after editing starts, keep the draft mounted for copying and disable Save until the row returns.
 */
export function CrudEditor<M extends CrudRow>(props: CrudEditorProps<M>): JSX.Element {
  // Remount the fields too: a slot can hold its own draft even after the model is cleared.
  return <EditorSession key={props.store.sessionGeneration?.value} {...props} />
}

/** Only an edit without a draft or a stored row depends on the list load. */
function editorLoadState<M extends CrudRow>(
  props: CrudEditorProps<M>,
  initialized: ReadonlySignal<boolean>,
) {
  const { store } = props
  const rowless = props.mode === "edit" && !initialized.value
  const absent = props.mode === "edit" && store.one.byId(props.editId).value === undefined
  const load = rowless && absent ? store.op.list?.value : undefined
  const failed = load !== undefined && load.error !== null
  const waiting = load !== undefined && !failed && !listSettled(load)
  const unavailable = rowless && absent && !waiting
  return { rowless, absent, failed, waiting, unavailable }
}

/** One store session. Row changes within it can carry a pending create draft into Edit. */
function EditorSession<M extends CrudRow>(props: CrudEditorProps<M>): JSX.Element {
  const {
    store,
    blank,
    schema,
    entity,
    title,
    headingLevel,
    notFoundLabel,
    cancelHref,
    cancelLabel,
    saveLabel,
    saveErrorLabel,
    changedElsewhereLabel,
    onCreated,
    onSaveError,
    canChange,
    validate,
    archive,
    class: className,
  } = props
  const session = useRef(store.sessionGeneration?.peek()).current
  const translator = useT()
  const words = useLabels(
    "CrudEditor",
    CRUD_EDITOR_LABELS,
    {
      ...props.labels,
      cancelLabel,
      saveLabel,
      saveErrorLabel,
      changedElsewhereLabel,
      archiveLabel: archive?.label,
    },
    { addTitle: ["entity"], editTitle: ["entity"], notFoundLabel: ["entity"] },
  )

  const vm = useSignal<M>(structuredClone(blank))
  const vl = useSignal<ValidationModel<M>>({})
  const initialized = useSignal(false)
  const saveError = useSignal("")
  const baseline = useRef<M | null>(null)
  const changedElsewhere = useSignal(false)
  const savingInFlight = useRef(false)
  const formIssueId = useId()
  // Draft edits typed while a create was in flight, kept until the matching edit row loads.
  const pendingDraft = useRef<{ key: string; values: M } | null>(null)

  /** Copy the row out of the store into the form. Runs once, and again after a successful update. */
  function loadFromStore(): void {
    if (props.mode === "add") {
      initialized.value = true
      return
    }

    const row = store.one.byId(props.editId).value
    if (row === undefined) return

    const pending = pendingDraft.current
    if (pending?.key === rowKey) {
      vm.value = structuredClone(pending.values)
      pendingDraft.current = null
    } else {
      // Cloned, because the form mutates what it holds: an edit that was never submitted must not
      // reach the store the rest of the page reads from.
      vm.value = structuredClone(row)
    }
    baseline.current = structuredClone(row)
    changedElsewhere.value = false
    initialized.value = true
  }

  /** Schema validation plus the caller's own checks, in that order. Either may be absent. */
  function runValidation(value: M, current: ValidationModel<M>): ValidationModel<M> {
    const next = schema === undefined ? current : validateSchema(schema, value, current)
    return validate?.(value, next) ?? next
  }

  // Another row, or the other mode, on the same mounted editor (a router that keeps the component
  // when only `editId` changes): drop the form and load again, so Save never writes the previous
  // row's values into this one. A layout effect, so the previous row is never painted under the new
  // id.
  const rowKey = props.mode === "add" ? "add" : `edit:${typeof props.editId}:${props.editId}`
  const loadedKey = useSignal(rowKey)
  // Incremented on every row/mode switch so a save from an earlier load of the same row (leave
  // row 1, come back to row 1 before the save answers) is not mistaken for the current load.
  const loadGeneration = useRef(0)
  useLayoutEffect(() => {
    if (loadedKey.peek() === rowKey) return
    loadGeneration.current += 1
    if (pendingDraft.current?.key !== rowKey) pendingDraft.current = null
    vm.value = structuredClone(blank)
    vl.value = {}
    saveError.value = ""
    baseline.current = null
    changedElsewhere.value = false
    savingInFlight.current = false
    initialized.value = false
    loadedKey.value = rowKey
  }, [rowKey])

  // Whether the editor is still on the page, so a save that answers after it left reaches
  // `onSaveError` instead of a form nobody sees.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  /**
   * Merge a newer store row into the open draft and advance `baseline`.
   *
   * Reads `vm.peek()` so typing in the form does not re-trigger the signal effect.
   */
  function reconcileWith(row: M): ReconcileResult<M> {
    const current = vm.peek()
    if (baseline.current === null) return { value: current, changed: false, conflicts: [] }
    const reconciled = reconcileRemoteRow(baseline.current, current, row)
    baseline.current = structuredClone(row)
    if (reconciled.changed) vm.value = reconciled.value
    if (reconciled.conflicts.length > 0) changedElsewhere.value = true
    return reconciled
  }

  // Load once per row, then reconcile later store updates into the open form. `one.byId` is a
  // computed over the collection, so a row that has not arrived yet or changes elsewhere re-runs
  // this effect; `reconcileWith` peeks `vm` so typing never triggers it. Read `one.byId` before
  // checking `savingInFlight` so an echo arriving mid-save never drops the subscription.
  useSignalEffect(() => {
    // Switching between two unloaded rows leaves initialized false. Track the key too.
    if (loadedKey.value !== rowKey) return
    if (!initialized.value) {
      loadFromStore()
      return
    }
    if (props.mode !== "edit") return
    const row = store.one.byId(props.editId).value
    if (savingInFlight.current) return
    if (row !== undefined && baseline.current !== null) reconcileWith(row)
  })

  /** Validate `value` and store the result, unless it equals what the form already shows. */
  function revalidate(value: M): void {
    const current = vl.peek()
    const next = runValidation(value, current)
    if (!sameValidation(next, current)) vl.value = next
  }

  useSignalEffect(() => {
    if (initialized.value) revalidate(vm.value)
  })

  // The effect above re-runs on a change to the form, not to the rules: a new `schema` or `validate`
  // is applied here. Running again on mount, or on an inline `validate` with a new identity every
  // render, writes nothing, because `revalidate` skips a result equal to the one shown.
  useEffect(() => {
    if (initialized.peek()) revalidate(vm.peek())
  }, [schema, validate])

  /**
   * Read one signal through whichever accessor the caller wants — `.value` for the render below,
   * where subscribing is the point, and `.peek()` for `readyToSave`'s guard, an event handler where
   * it is not. Anything with both accessors works: `Signal` and `ReadonlySignal` both qualify.
   */
  interface Readable<T> {
    readonly value: T
    peek(): T
  }

  /**
   * Compute archive blockers through `read`, so render subscribes to signals read by
   * `archive.dependencies` while `readyToSave` peeks at their latest values without subscribing.
   */
  function currentBlockers(read: <T>(signal: Readable<T>) => T): DeletionDependency[] {
    if (props.mode !== "edit" || !read(initialized)) return []
    return archiveBlockers(
      read(vm),
      read(store.one.byId(props.editId)),
      archive?.dependencies,
    )
  }

  /**
   * `editorState`'s five inputs, gathered once through `read` rather than written out twice.
   *
   * The render reads through `.value` and `readyToSave` through `.peek()`; building both from this
   * one function means an input's derivation (`inProgress`, say) cannot change in one path and not
   * the other.
   */
  function editorStateInput(
    read: <T>(signal: Readable<T>) => T,
    blockedCount: number,
  ): EditorStateInput<M> {
    return {
      initialized: read(initialized) &&
        (props.mode === "add" || read(store.one.byId(props.editId)) !== undefined),
      validation: read(vl),
      canChange: canChange?.() ?? true,
      inProgress: props.mode === "add"
        ? read(store.op.create).inProgress
        : read(store.op.update(props.editId))?.inProgress === true,
      blocked: blockedCount,
    }
  }

  const blocked = currentBlockers((signal) => signal.value)
  const stateInput = editorStateInput((signal) => signal.value, blocked.length)
  const state = editorState(stateInput)
  const editable = stateInput.canChange
  // A save in flight, read from the store rather than from `state.busy`, which a viewer also sets.
  const saving = stateInput.inProgress
  // An edit form with no row in it yet — the list is loading, or the row was not found — takes no
  // input: whatever was typed into the blank form would be thrown away when the row arrives.
  const { rowless, absent, failed, waiting, unavailable } = editorLoadState(props, initialized)
  // Keep the same button through loading and a second failure. Once the fields mount,
  // hand off focus before removing it, but only if the person stayed on Retry.
  const retryRow = useSignal<string | null>(null)
  const retry = useRef<HTMLButtonElement>(null)
  const fields = useRef<HTMLDivElement>(null)
  const retrying = retryRow.value === rowKey
  // Preact detaches the form link before mounting the failed load's Cancel link.
  const focusedCancelRow = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (retrying && rowless && (!unavailable || failed)) return
    retryRow.value = null
    if (!retrying || !editable || !fields.current || document.activeElement !== retry.current) {
      return
    }
    const controls = fields.current.querySelectorAll<HTMLElement>(
      ":is(input, textarea, select):enabled:not([readonly], [type=button], [type=submit], " +
        "[type=reset], [type=image])",
    )
    for (const control of controls) {
      if (control.tabIndex < 0 || control.closest("[hidden], [inert], [aria-hidden=true]")) continue
      control.focus()
      if (document.activeElement === control) break
    }
  }, [retrying, rowless, unavailable, failed, editable])
  let message = ""
  if (failed) message = words.loadErrorLabel
  else if (unavailable) message = notFoundLabel ?? words.notFoundLabel(entity)
  else if (absent && initialized.value) message = words.unavailableLabel
  // The design language's loading rule: nothing for the first 300 ms, then the skeleton.
  const skeletonShown = useSignal(false)
  useEffect(() => {
    if (!waiting) {
      skeletonShown.value = false
      return
    }
    const timer = setTimeout(() => skeletonShown.value = true, skeletonDelay)
    return () => clearTimeout(timer)
  }, [waiting])

  // An issue with no field of its own — a cross-field `.narrow`, or a value that was never an
  // object — is filed under `FORM_FIELD` rather than on one of the rows `children` renders, so
  // there is no field row to show it next to. This is the one place it is shown.
  const formIssue = vl.value[FORM_FIELD]
  const formMessages = formIssue === undefined
    ? []
    : Object.values(formIssue).filter((issue): issue is FieldIssue => issue !== undefined)

  /**
   * Turn the soft-delete column on, or off.
   *
   * Nothing here calls `delete`: the row stays in the collection with a `deletedAt` on it, and the
   * update that carries the stamp is the one the form already submits.
   */
  function toggleArchive(): void {
    const next = toggleArchiveState(vm.value)
    setField(vm, "deletedAt", next.deletedAt)
  }

  /**
   * Whether the form may be saved right now, read straight off the signals rather than off `state`
   * above.
   *
   * `state` is a value closed over by the render that created this `submit` function, and the
   * button's own `disabled` attribute is the only thing that ever kept an invalid form from reaching
   * this function — nothing inside it checked. A click on that disabled button never fires, and
   * Enter is refused by the browser's own implicit-submission rule while no button is enabled, but a
   * script that calls `form.requestSubmit()` or dispatches a `submit` event bypasses both and still
   * reached `store.create`/`store.update` with data the validation model had just rejected.
   *
   * `.peek()` here, not `.value`: this runs inside an event handler, outside any effect or computed,
   * so either accessor would track nothing regardless — `.peek()` is chosen only to say so, so a
   * reader does not have to work out whether the difference matters here.
   */
  function readyToSave(): boolean {
    const read = <T,>(signal: Readable<T>) => signal.peek()
    return editorState(editorStateInput(read, currentBlockers(read).length)).saveEnabled
  }

  async function submit(event: Event): Promise<void> {
    event.preventDefault()
    // Reset can precede the render that unmounts this form.
    if (session !== store.sessionGeneration?.peek() || !readyToSave()) return
    saveError.value = ""
    // The row and load this save belongs to. The editor may switch away (or away and back) before
    // the store answers.
    const savedKey = loadedKey.peek()
    const savedGeneration = loadGeneration.current
    // Read now, not after the await: by then the props may name another row.
    const savedId = props.mode === "edit" ? props.editId : undefined
    // The fields stay editable while the save is in flight. Reconcile against the store's latest
    // row before sending so an untouched remote change is never reverted, and pause
    // `useSignalEffect` until the save settles so our own echo cannot conflict with mid-save edits.
    const latest = savedId === undefined ? undefined : store.one.byId(savedId).peek()
    const sent = latest !== undefined && baseline.current !== null
      ? reconcileWith(latest).value
      : vm.value
    const blockers = savedId === undefined
      ? []
      : archiveBlockers(sent, latest, archive?.dependencies)

    let outcome: CrudSubmitOutcome<M>
    if (savedId !== undefined) savingInFlight.current = true
    try {
      outcome = savedId === undefined
        ? await submitEditor({ mode: "add", store, value: sent }, words.saveRetryLabel)
        : await submitEditor({
          mode: "edit",
          id: savedId,
          store,
          value: sent,
          blocked: blockers.length,
        }, words.saveRetryLabel)
    } finally {
      if (savedGeneration === loadGeneration.current) savingInFlight.current = false
    }

    if (session !== store.sessionGeneration?.peek()) return
    const sameLoad = savedGeneration === loadGeneration.current
    const action = routeSaveOutcome({
      savedKey,
      currentKey: loadedKey.peek(),
      savedId,
      sent,
      current: vm.peek(),
      mounted: mounted.current && sameLoad,
      formUnchanged: vm.peek() === sent,
      outcome,
    })
    if (action.kind === "created") {
      if (action.draft !== undefined) {
        pendingDraft.current = {
          key: `edit:${typeof action.row.id}:${action.row.id}`,
          values: action.draft,
        }
      }
      onCreated?.(action.row, action.draft)
    }
    if (action.kind === "show-error") {
      const label = words.saveErrorLabel
      saveError.value = action.error.message ? `${label}: ${action.error.message}` : label
    }
    if (action.kind === "report-error") onSaveError?.(action.failure)
    if (savedId !== undefined && savedKey === loadedKey.peek() && mounted.current) {
      if (sameLoad && action.kind === "reload") {
        loadFromStore()
      } else if (sameLoad && outcome.error === null && outcome.updated) {
        baseline.current = structuredClone(sent)
        changedElsewhere.value = false
        const after = store.one.byId(savedId).peek()
        if (after !== undefined) reconcileWith(after)
      } else if (outcome.error !== null || (!sameLoad && outcome.updated)) {
        const after = store.one.byId(savedId).peek()
        if (after !== undefined) reconcileWith(after)
      }
    }
  }

  // English lowercases a common noun inside a title; German keeps it capitalised.
  const titleEntity = translator.language.startsWith("en") ? midSentence(entity) : entity
  const defaultTitle = props.mode === "add"
    ? words.addTitle(titleEntity)
    : words.editTitle(titleEntity)

  return (
    <Stack as="section" gap="lg" class={cn("mx-auto max-w-6xl", className)}>
      <PageHeader
        title={typeof title === "string" ? title : defaultTitle}
        heading={title === undefined || typeof title === "string" ? undefined : title}
        headingLevel={headingLevel}
      />
      <ErrorState message={message} class="mx-0 max-w-none wrap-anywhere text-start" />
      {(failed || retrying) && props.onRetryLoad && (
        <Button
          ref={retry}
          busy={!failed}
          class="h-auto max-w-full self-start whitespace-normal wrap-anywhere"
          onClick={async () => {
            retryRow.value = rowKey
            try {
              await props.onRetryLoad?.()
            } catch {
              // The failed load stays visible. Never show an exception from the host.
            }
          }}
        >
          {words.retryLabel}
        </Button>
      )}
      {unavailable
        ? (
          <a
            href={cancelHref}
            class="btn btn-link self-start"
            ref={(link) => {
              if (link && failed && retrying && focusedCancelRow.current === rowKey) link.focus()
              focusedCancelRow.current = null
            }}
          >
            {words.cancelLabel}
          </a>
        )
        : (
          <form
            class="pc-card"
            aria-busy={waiting || saving || undefined}
            onSubmit={submit}
          >
            {
              /*
              Not disabled while a save is in flight: a disabled control drops focus to `<body>`, so
              the field or the Save a keyboard user pressed Enter on keeps it. `readyToSave` refuses
              a second submit until the store answers.
            */
            }
            <fieldset disabled={!editable || rowless}>
              <div class="pc-card-body">
                {waiting
                  ? skeletonShown.value && (
                    <LoadingSkeleton fields={fieldCount(props.children({ vm, vl }))} />
                  )
                  : (
                    <>
                      <div ref={fields} class="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                        {props.children({ vm, vl })}
                      </div>
                      {props.notice?.({ vm, vl })}
                      {changedElsewhere.value && (
                        <Notice tone="warning" urgent class="mt-4">
                          {words.changedElsewhereLabel}
                        </Notice>
                      )}
                    </>
                  )}
                {
                  /*
              The form-level live region, rendered on every render and empty until an issue with no
              field of its own arrives — the same shape `Combobox` and `Toastr` use: a region created
              together with its text announces nothing, because assistive technology announces a
              *change* to a region it is already watching, so the empty container has to exist first
              and gain its text on a later render. `aria-describedby` on Save points here always, not
              only while a message is present, so the association never has to be added and removed.
            */
                }
                <div id={formIssueId} role="status" aria-live="polite" aria-atomic="true">
                  {formMessages.map((issue, index) => (
                    <p key={index} class="text-sm text-danger mt-2">{issue.message}</p>
                  ))}
                </div>
                {
                  /*
              The failed save is the other kind of region. A `role="alert"` is announced when it is
              added to the page with its text, so this one is rendered only while there is a
              failure; the rule above is for polite `role="status"` regions.
            */
                }
                <ErrorState
                  message={saveError.value}
                  class="mx-0 mt-4 max-w-none wrap-anywhere text-start"
                />
              </div>
              {
                /*
            The footer stays for a read-only viewer, with Cancel alone: it is their only way back.
            A link is not a form control, so the disabled fieldset around it does not switch it off.
          */
              }
              <div class="pc-card-footer">
                {editable && props.footerSlot?.({ vm, vl })}
                {editable && props.mode === "edit" && archive !== undefined && (
                  <Checkbox
                    checked={Boolean(vm.value.deletedAt)}
                    onChange={toggleArchive}
                  >
                    <span>
                      {words.archiveLabel} {vm.value.deletedAt
                        ? (
                          <span
                            title={formatTime(vm.value.deletedAt, { full: true })}
                            class="text-danger"
                          >
                            ({agoIn(translator, vm.value.deletedAt)})
                          </span>
                        )
                        : ""}
                    </span>
                  </Checkbox>
                )}

                <a
                  href={cancelHref}
                  ref={(link) => {
                    if (!link) return
                    // The returning fields can push the still-focused link below the viewport.
                    if (retrying && !rowless && document.activeElement === link) {
                      link.scrollIntoView({ block: "nearest", behavior: "instant" })
                    }
                    return () => {
                      focusedCancelRow.current = document.activeElement === link ? rowKey : null
                    }
                  }}
                  class={cn("btn btn-link ms-auto", editable && "w-full sm:w-auto")}
                >
                  {words.cancelLabel}
                </a>
                {editable && (
                  // Keep focus on Save while busy and ignore repeated presses.
                  <button
                    type="submit"
                    class="btn btn-primary w-full sm:w-auto dark:bg-primary-fill dark:text-primary-fill-foreground dark:hover:bg-primary-fill-hover"
                    aria-describedby={formIssueId}
                    aria-busy={saving || undefined}
                    aria-disabled={saving || undefined}
                    onClick={saving ? (event) => event.preventDefault() : undefined}
                    disabled={!saving && !state.saveEnabled}
                  >
                    {saving && <IconSpinner />}
                    {words.saveLabel}
                  </button>
                )}
              </div>
            </fieldset>
          </form>
        )}

      {
        /*
        The wrapper takes the empty region out of the flow. The section is a flex column with a
        gap, and a flex item of zero height still gets a gap before it: without this, the form
        would carry 24px of blank space below it whenever nothing blocks the archive. An
        absolutely positioned element takes no gap, and it stays in the accessibility tree, so the
        live region is still watched. Once the region holds a message the wrapper is an ordinary
        child again and the gap separates it from the form.
        */
      }
      <div class={blocked.length === 0 ? "absolute" : undefined}>
        <DeletionValidation
          dependencies={blocked}
          model={entity}
          label={archive?.blockedLabel}
          // One level under the editor's title, so the page's heading order skips none.
          headingLevel={Math.min((headingLevel ?? 1) + 1, 6) as 2 | 3 | 4 | 5 | 6}
        />
      </div>
    </Stack>
  )
}

/**
 * An entity name as it reads after a verb in a sentence-case title: `Team` becomes `team`, while a
 * name whose second letter is a capital (`API key`) is taken for an acronym and kept.
 */
function midSentence(entity: string): string {
  const [first = "", second = ""] = entity
  // Only a lowercase letter changes when upper-cased, so this is "the second letter is lowercase".
  return second !== second.toUpperCase() ? first.toLowerCase() + entity.slice(1) : entity
}
