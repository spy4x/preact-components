import { computed, effect, type ReadonlySignal, signal } from "@preact/signals"
import type { Type } from "arktype"
import {
  connectionError,
  ErrType,
  isSilentError,
  type OperationResult,
  type OperationState,
  type RequestError,
  responseError,
  type ValidationError,
} from "@spy4x/platform/universal/errors"
import {
  firstIssueMessage,
  isArkErrors,
  type SchemaInput,
  type SchemaOutput,
  validate,
} from "@spy4x/validation"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { catalogText } from "./catalog-text.ts"
import { deleteMapEntry, setMapEntry } from "./map-entry.ts"
import { type Model, RemoteEvent, type ToastPort } from "./types.ts"

/**
 * `@spy4x/preact-signals/build-model-store` — a signals CRUD store for one REST collection.
 *
 * Design choices:
 *
 * - **arktype in, not zod.** Schemas are arktype `Type`s, a payload is parsed once rather than
 *   twice, and the row type is derived from the full schema instead of declared beside it.
 * - **Immutable updates.** Per-row operation state lives in `Map`s that are copied on every write,
 *   so a signal's value never mutates in place and a consumer can compare identity to know what
 *   changed.
 * - **No domain in the generic type.** Domain operations such as `archive` or `publish` belong in
 *   `extraOps`, not on the generic store type.
 * - **Honest lookups.** `op.delete` is not optional, and `one.byId` says `undefined` when the row is
 *   absent, so callers do not need type casts.
 * - **Ordered by request, not by arrival.** Every write to a row is numbered, and an answer that
 *   belongs to a request older than one already answered is dropped rather than applied. Without
 *   it, two quick edits leave whichever answer came back last in the store, and an operation's
 *   "in progress" flag drops while a later write is still outstanding.
 * - **Scoped to a session.** The store counts its resets, and an answer to a request issued before
 *   a reset writes nothing after it. Without that, a save still on the wire when the user signed
 *   out landed in the next session's list under the same row id.
 * - **One clock over the list.** An `"updated"` remote event and the answer to this client's own
 *   request are both weighed against the row the list holds, by the same freshness check, and the
 *   later of the two wins. Without it our own answer always won, so a row another user deleted
 *   while our write was on the wire came back on screen when the write answered. A `"list"` event
 *   is weighed against nothing and replaces what it names outright.
 * - **A remote delete judged newer replaces the row wholesale, exactly like a remote update.** One
 *   judged older is narrower: it may only turn an unarchived row into an archived one, keeping
 *   every other column the list already held — an old copy of the row, and an old copy of
 *   `deletedAt` itself once the row is already archived, must not ride in on a delayed delete. An
 *   older delete carrying nothing to archive (`deletedAt` null, or no such column) makes no claim
 *   at all and changes nothing. Without the wholesale half, an application with its own freshness
 *   check over a version column could not defend a delete against an older answer of its own, which
 *   is exactly the bug this rule exists to close. See {@link applyRemoteDelete}.
 */

/** Arktype `full` row, `create` payload, and `update` payload schemas for a model store. */
export interface ModelSchemas<F extends Type<Model>, C extends Type, U extends Type> {
  /** Full row: every response body and every remote item is parsed through it. */
  full: F
  /** Create payload, without the server-owned columns. */
  create: C
  /** Update payload; its fields are typically all optional. */
  update: U
}

/**
 * Errors an operation that carries a payload settles with.
 *
 * `create` and `update` differ only in which schema produced the rejection; the error itself has no
 * schema in its type, because arktype reports nested failures as dotted paths that no `keyof` of the
 * schema produces.
 */
export type InputError = ValidationError | RequestError

/**
 * Signal state held by a model store: the row `list`, collection and create operation states, and
 * per-row update and delete maps.
 *
 * The store owns this shape. An application adds its own signals for its own operations rather than
 * widening this one — widening is what forced the casts the original type needed.
 */
export interface ModelStoreState<
  M extends Model,
  CreateError = RequestError,
  ItemError = RequestError,
> {
  /** Rows as received. Never reordered, never spliced by a read. */
  list: M[]
  /**
   * Status of the collection load. `onWs` resolves it; an app-owned loader may too.
   *
   * The store fetches no list, so it never sets `inProgress` itself: only an app-owned loader can.
   * Before the first list arrives, `inProgress` is `false` and `result` is `null`, as after
   * `reset()`; a loaded list, even an empty one, has a `result`. Read `result` to tell "not loaded
   * yet" from "loaded and empty".
   */
  listOp: OperationState<M[], RequestError>
  /** Status of the last create. */
  createOp: OperationState<M, CreateError>
  /** Per-row update status, keyed by row id. */
  updateOps: ReadonlyMap<string | number, OperationState<M, ItemError>>
  /** Per-row delete status, keyed by row id. */
  deleteOps: ReadonlyMap<string | number, OperationState<M, RequestError>>
}

/** State of a store built for a given row schema. */
export type StoreStateOf<F extends Type<Model>> = ModelStoreState<
  SchemaOutput<F>,
  InputError,
  InputError
>

/**
 * Request port that fetches, parses with an arktype schema, and returns an `OperationResult`
 * without throwing.
 *
 * `schema` parses the body, so a response whose shape drifted from the model is reported as a
 * payload error instead of reaching the UI as a mistyped row.
 */
export interface ModelStoreRequest {
  <R extends Type>(
    url: string,
    init: RequestInit,
    schema: R,
  ): Promise<OperationResult<SchemaOutput<R>, RequestError>>
}

/**
 * What an `extraOps` or `selectors` callback receives.
 *
 * Everything a domain operation needs to behave exactly like a built-in one: where the state lives,
 * how to patch it immutably, and the already-configured request port.
 */
export interface ModelStoreContext<F extends Type<Model>> {
  /** Read-only access to the store state. */
  state: ReadonlySignal<StoreStateOf<F>>
  /** Immutably merge a patch into the state. */
  patch: (patch: Partial<StoreStateOf<F>>) => void
  /** Write one row's update slot. Copies the `Map` rather than mutating it in place. */
  setUpdateOp: (id: string | number, state: OperationState<SchemaOutput<F>, InputError>) => void
  /** Write one row's delete slot. Copies the `Map` rather than mutating it in place. */
  setDeleteOp: (id: string | number, state: OperationState<SchemaOutput<F>, RequestError>) => void
  /** Fetch, parse and normalise; returns an error object instead of throwing. */
  request: ModelStoreRequest
  /**
   * The store's generation: how many times `reset()` has run.
   *
   * A domain operation that awaits a request reads this before it starts and passes what it read to
   * {@link ModelStoreContext.isCurrentGeneration} when the answer arrives. An operation that skips
   * that comparison writes an answer belonging to a session the application has already left — a
   * save still on the wire when the user signed out — into the session it has now, which is exactly
   * what the built-in operations no longer do.
   */
  generation: () => number
  /**
   * True while the generation handed in is still the store's own: no `reset()` since it was read.
   *
   * False means the answer in hand belongs to a session that is over. Return it to whoever asked
   * for the operation and write nothing — not the list, not an operation slot, not a notification.
   */
  isCurrentGeneration: (captured: number) => boolean
  /** The notification port the store reports through. */
  toast: ToastPort
  /** Entity name used in copy, for example `"article"`. */
  model: string
  /** Collection endpoint. */
  endpoint: string
  /** URL of one row. */
  pathFor: (id: string | number) => string
}

/**
 * The words of the toasts {@link buildModelStore} sends, one function per outcome.
 *
 * Each function receives the config's `model` name. `*Failed` returns the toast's title (its body
 * is the request error's message); the other outcomes return the body of a toast with no title.
 * `malformedUpdate` receives the first issue found in a remote row (`undefined` when there is
 * none) and returns the body of that error toast; the same text is also the list's load error
 * (`listOp.error`). `malformedResponse` receives the detail of a server answer that is not JSON or
 * fails its schema and returns the error's message, which the error toast shows as its body.
 * `connectionFailed` returns the error's message when the request never reached the server (the
 * browser's `fetch` rejected, or answered `Response.error()`), in place of the browser's own text.
 * That error shows no toast; a form shows its message.
 */
export interface ModelStoreMessages {
  created: (model: string) => string
  updated: (model: string) => string
  deleted: (model: string) => string
  restored: (model: string) => string
  createFailed: (model: string) => string
  updateFailed: (model: string) => string
  deleteFailed: (model: string) => string
  restoreFailed: (model: string) => string
  malformedUpdate: (model: string, issue: string | undefined) => string
  malformedResponse: (model: string, detail: string) => string
  connectionFailed: (model: string) => string
}

/** English default toast messages used by {@link buildModelStore} for CRUD outcomes and request errors. */
export const DEFAULT_MODEL_STORE_MESSAGES: ModelStoreMessages = {
  created: (model) => `${model} was created`,
  updated: (model) => `${model} was updated`,
  deleted: (model) => `${model} was deleted`,
  restored: (model) => `${model} was restored`,
  createFailed: (model) => `Failed to create ${model}`,
  updateFailed: (model) => `Failed to update ${model}`,
  deleteFailed: (model) => `Failed to delete ${model}`,
  restoreFailed: (model) => `Failed to restore ${model}`,
  malformedUpdate: (model, issue) => `Malformed ${model} update: ${issue ?? "unknown issue"}`,
  malformedResponse: (model, detail) => `Malformed ${model} response: ${detail}`,
  connectionFailed: () => "No connection. Check your network and try again.",
}

/** The outcomes whose message is one text, with nothing but the model in it. */
const PLAIN_EVENTS = [
  "created",
  "updated",
  "deleted",
  "restored",
  "createFailed",
  "updateFailed",
  "deleteFailed",
  "restoreFailed",
  "connectionFailed",
] as const

/**
 * The messages `translator`'s catalogs hold for `model`, under `<model>.<event>`; an event they
 * lack is left out, so its English default stays.
 */
function catalogMessages(
  translator: Translator<string> | undefined,
  model: string,
): Partial<ModelStoreMessages> {
  if (translator === undefined) return {}
  const found: Partial<ModelStoreMessages> = {}
  for (const event of PLAIN_EVENTS) {
    const text = catalogText(translator, `${model}.${event}`)
    if (text !== undefined) found[event] = () => text
  }
  const offline = catalogText(translator, "ModelStore.connectionFailed")
  if (found.connectionFailed === undefined && offline !== undefined) {
    found.connectionFailed = () => offline
  }
  if (catalogText(translator, `${model}.malformedUpdate`) !== undefined) {
    const unknown = catalogText(translator, "ModelStore.unknownIssue") ?? "unknown issue"
    found.malformedUpdate = (_model, issue) =>
      translator.t(`${model}.malformedUpdate`, { issue: issue ?? unknown })
  }
  if (catalogText(translator, `${model}.malformedResponse`) !== undefined) {
    found.malformedResponse = (_model, detail) =>
      translator.t(`${model}.malformedResponse`, { detail })
  }
  return found
}

/** Configuration for {@link buildModelStore}. */
export interface BuildModelStoreConfig<
  F extends Type<Model>,
  C extends Type,
  U extends Type,
  Extra = object,
  Selected = object,
> {
  /** Entity name used in notification copy, for example `"article"`. */
  model: string
  /** Collection endpoint, for example `"/api/articles"`. */
  endpoint: string
  /** Payload and row schemas. */
  schemas: ModelSchemas<F, C, U>
  /** Ordering of `list.all`. The stored array itself is never reordered. */
  sort?: (a: SchemaOutput<F>, b: SchemaOutput<F>) => number
  /** Notification port. Omitted, the store stays silent. */
  toast?: ToastPort
  /**
   * Wording of the toasts, in English by default. Pass only the outcomes you translate; the rest
   * keep their English default. See {@link ModelStoreMessages}.
   */
  messages?: Partial<ModelStoreMessages>
  /**
   * The app's translator. Each toast then comes from the app's own catalog, one full message per
   * model and event under the key `<model>.<event>`: `note.created`, `note.createFailed` and the rest
   * of {@link ModelStoreMessages}' fields. `{issue}` fills `malformedUpdate` and `{detail}` fills
   * `malformedResponse`. A key the catalogs lack keeps its English default, and `messages` still
   * wins over the catalog.
   *
   * The store looks every key up when it is built, so the translator's `onMissing` fires then for
   * each key the catalogs lack. `malformedUpdate` and `malformedResponse` are filled in again each
   * time their toast shows, so `onMissing` can fire again for those two. The messages stay in the
   * language of the moment the store was built: to switch language, build the stores again with the
   * new translator.
   */
  translator?: Translator<string>
  /** Injected `fetch`, so a test never touches the network. Defaults to the global one. */
  fetch?: typeof fetch
  /** Row URLs, when they differ from the collection convention. */
  paths?: {
    /** Defaults to `` `${endpoint}/${id}` ``, with the id URI-encoded. */
    one?: (id: string | number) => string
    /** Defaults to `` `${endpoint}/${id}/undelete` ``, with the id URI-encoded. */
    undelete?: (id: string | number) => string
  }
  /**
   * Freshness check between a row arriving and the row the list holds; the older one is ignored.
   *
   * An `"updated"` remote event, a `"deleted"` one, and the answer to one of this client's own
   * requests are each weighed by it wholesale: the older row is ignored and the newer one replaces
   * everything the list held. A `"deleted"` event judged older is the one exception — it may then
   * only turn an unarchived row into an archived one, taking `deletedAt` from it and leaving every
   * other column, `deletedAt` on an already-archived row included, at the value the list already
   * held. It is not asked about a `"list"` event, which replaces what it names outright. The
   * default compares `updatedAt`, falls back to `createdAt` for a model that has neither side
   * stamped with an `updatedAt`, and accepts the incoming row whenever the two cannot be ordered —
   * including when the model carries no timestamp column at all. See {@link defaultIsNewer}.
   */
  isNewer?: (incoming: SchemaOutput<F>, existing: SchemaOutput<F>) => boolean
  /**
   * Session flag watched by `init()` — a signal, or a getter.
   *
   * While it is truthy the store is considered live. When it goes falsy after having been truthy,
   * `init`'s effect clears the store, and `init()` returns the effect's disposer.
   */
  session?: ReadonlySignal<unknown> | (() => unknown)
  /**
   * Runs after `reset()` has cleared the store-owned slices; clear app-owned state here.
   *
   * A request issued from here — or by an effect reacting to the list being cleared — belongs to
   * the **new** session and its answer is applied normally. The generation has already risen by the
   * time either runs, so such a request captures the new number rather than the one being left
   * behind; disowning it would strand its in-progress flag with nothing left to lower it.
   */
  onReset?: () => void
  /** Domain operations, merged onto the returned store. */
  extraOps?: (context: ModelStoreContext<F>) => Extra
  /** Derived signals, merged onto the returned store. */
  selectors?: (context: ModelStoreContext<F>) => Selected
}

/** Built-in CRUD store surface shared by every model: reactive `list`/`one`/`op` signals, REST actions, `onWs`, `reset`, `init`, and `dispose`. */
export interface ModelStoreBase<F extends Type<Model>, C extends Type, U extends Type> {
  /** Read-only state, for code that needs more than the signals below. */
  state: ReadonlySignal<StoreStateOf<F>>
  list: {
    /** Every row, ordered by `sort` when one was given. */
    all: ReadonlySignal<SchemaOutput<F>[]>
    /** Rows carrying a truthy `deletedAt`. */
    deleted: ReadonlySignal<SchemaOutput<F>[]>
    /** Rows with no `deletedAt`, including models that have no such column. */
    nonDeleted: ReadonlySignal<SchemaOutput<F>[]>
  }
  one: {
    /**
     * `undefined` when no such row is loaded — the honest result of a lookup. Asking twice for the
     * same id returns the same signal, until `reset()` starts a new session.
     */
    byId: (id: string | number) => ReadonlySignal<SchemaOutput<F> | undefined>
  }
  op: {
    list: ReadonlySignal<OperationState<SchemaOutput<F>[], RequestError>>
    create: ReadonlySignal<OperationState<SchemaOutput<F>, InputError>>
    /**
     * Per-row update status. Asking twice for the same id returns the same signal, until the row
     * leaves the store (`remove`, a `"list"` event without it, `reset()`).
     */
    update: (
      id: string | number,
    ) => ReadonlySignal<OperationState<SchemaOutput<F>, InputError> | undefined>
    /** Per-row delete status, cached per id like `update`. */
    delete: (
      id: string | number,
    ) => ReadonlySignal<OperationState<SchemaOutput<F>, RequestError> | undefined>
    /** Same slot, and the same signal, as `update`: an undelete is an update of the row. */
    undelete: (
      id: string | number,
    ) => ReadonlySignal<OperationState<SchemaOutput<F>, InputError> | undefined>
  }
  /** Validate, `POST`, and append the created row. */
  create: (data: SchemaInput<C>) => Promise<OperationResult<SchemaOutput<F>, InputError>>
  /** Validate, `PATCH`, and replace the row in place. */
  update: (
    id: string | number,
    data: SchemaInput<U>,
  ) => Promise<OperationResult<SchemaOutput<F>, InputError>>
  /** `DELETE` one row. The server soft-deletes, so the row stays in the list. */
  delete: (id: string | number) => Promise<OperationResult<SchemaOutput<F>, RequestError>>
  /** `POST` to the undelete path and replace the row in place. */
  undelete: (id: string | number) => Promise<OperationResult<SchemaOutput<F>, InputError>>
  /** Drop a row from the local list and clear its operation slots. Sends no request. */
  remove: (id: string | number) => void
  /** Apply a remote feed event. A batch that fails to parse is rejected whole. */
  onWs: (items: unknown[], event: RemoteEvent) => Promise<void>
  /**
   * Start a new session: clear the store-owned slices, then run `onReset`.
   *
   * Every request already on the wire is disowned by the same call. Its answer is returned to
   * whoever asked for the operation and changes nothing here, so a save made before a sign-out
   * cannot land in the list the next sign-in loads.
   */
  reset: () => void
  /** Start the session watch. Returns its disposer; safe to call twice. */
  init: () => () => void
  /** Run the disposer from `init`. Idempotent. */
  dispose: () => void
}

/** A built store: the common base, plus whatever `extraOps` and `selectors` added. */
export type ModelStore<
  F extends Type<Model>,
  C extends Type,
  U extends Type,
  Extra = object,
  Selected = object,
> = ModelStoreBase<F, C, U> & Extra & Selected

const silentToast: ToastPort = { success: () => {}, error: () => {} }

/**
 * Build a signals-based CRUD store for one REST collection with arktype validation, ordered request
 * handling, soft deletes, remote event sync, and optional toast reporting.
 *
 * The row type is derived from `schemas.full`, so no type arguments are needed: the schemas are
 * passed as values and inference does the rest.
 *
 * @example
 * ```ts
 * import { type } from "arktype"
 * import { buildModelStore } from "@spy4x/preact-signals/build-model-store"
 * import { createToastStore } from "@spy4x/preact-signals/toast"
 *
 * const toast = createToastStore()
 * const dateSchema = type("Date | string.date.iso.parse")
 *
 * const articleSchema = type({
 *   id: "number",
 *   createdAt: dateSchema,
 *   updatedAt: dateSchema,
 *   deletedAt: dateSchema.or("null"),
 *   title: "1 <= string <= 255",
 *   published: "boolean",
 * })
 * const articleCreateSchema = articleSchema.omit(
 *   "id",
 *   "createdAt",
 *   "updatedAt",
 *   "deletedAt",
 *   "published",
 * )
 * const articleUpdateSchema = articleCreateSchema.partial()
 *
 * export const article = buildModelStore({
 *   model: "article",
 *   endpoint: "/api/articles",
 *   schemas: { full: articleSchema, create: articleCreateSchema, update: articleUpdateSchema },
 *   toast,
 *   sort: (a, b) => a.title.localeCompare(b.title),
 *   session: () => currentUser.value !== null,
 *   extraOps: ({ request, setUpdateOp, pathFor }) => ({
 *     publish: async (id: string | number, published: boolean) => {
 *       setUpdateOp(id, { inProgress: true, error: null, result: null })
 *       const outcome = await request(`${pathFor(id)}/publish`, {
 *         method: "POST",
 *         headers: { "Content-Type": "application/json" },
 *         body: JSON.stringify({ published }),
 *       }, articleSchema)
 *       if (outcome.error) {
 *         setUpdateOp(id, { inProgress: false, error: outcome.error, result: null })
 *         return false
 *       }
 *       setUpdateOp(id, { inProgress: false, error: null, result: outcome.result })
 *       return true
 *     },
 *   }),
 * })
 * ```
 */
export function buildModelStore<
  F extends Type<Model>,
  C extends Type,
  U extends Type,
  Extra = object,
  Selected = object,
>(
  config: BuildModelStoreConfig<F, C, U, Extra, Selected>,
): ModelStore<F, C, U, Extra, Selected> {
  type Row = SchemaOutput<F>
  type State = StoreStateOf<F>

  const { model, endpoint, schemas, sort, paths, onReset, extraOps, selectors } = config
  const toast = config.toast ?? silentToast
  const words: ModelStoreMessages = {
    ...DEFAULT_MODEL_STORE_MESSAGES,
    ...catalogMessages(config.translator, model),
    ...config.messages,
  }
  const isNewer = config.isNewer ?? defaultIsNewer
  const request = createRequest(model, config.fetch ?? globalThis.fetch, words)
  // Encoded, so a string id holding `/`, `?` or `#` stays one path segment. A number or a UUID
  // reads the same either way.
  const pathFor = paths?.one ?? ((id: string | number) => `${endpoint}/${encodeURIComponent(id)}`)
  const undeletePathFor = paths?.undelete ??
    ((id: string | number) => `${endpoint}/${encodeURIComponent(id)}/undelete`)

  const state = signal<State>({
    list: [],
    listOp: idle(),
    createOp: idle(),
    updateOps: new Map(),
    deleteOps: new Map(),
  })

  /**
   * Merge a patch into the state without touching the previous value.
   *
   * Every caller builds its patch from copies, so `state.value` is a fresh object each time and a
   * `computed` or `effect` reading it always fires.
   */
  const patch = (update: Partial<State>): void => {
    state.value = { ...state.value, ...update }
  }

  /**
   * The list as its own signal, so what reads only the rows is not woken by an operation slot.
   *
   * A `computed` that returns the same array as before tells nobody downstream, and `patch` passes
   * the list through by reference whenever it is not part of the patch.
   */
  const rows = computed(() => state.value.list)

  /**
   * Every held row by its id, rebuilt once per change of the list rather than scanned per lookup.
   *
   * `one.byId`, the remote events and the own-write paths all read it. It sits beside the array and
   * never replaces it: `list` stays an array, so `list.all`, `list.nonDeleted` and the
   * `CrudListStore` contract keep their types, and a write still copies one array instead of an
   * array and a `Map`. Where the list holds an id twice, the first row wins, as `find` did.
   */
  const index = computed(() => indexById(rows.value))

  /**
   * One `byId` signal per id asked for, so a component that calls `one.byId(id)` on every render
   * subscribes to the same signal instead of building a new `computed` each time.
   *
   * An entry reads `index`, never a row captured when it was made, so it cannot go stale: a row
   * that is updated is read anew, and one that is removed, or wiped by `reset()`, reads as
   * `undefined`. An entry is kept while its row is absent, because an id asked for before the list
   * arrives is the ordinary case. `reset()` drops every entry, so the cache holds only the ids asked
   * for in the current session; a signal handed out earlier keeps working, it is just no longer the
   * one the next call returns.
   */
  const byIdSignals = new Map<string | number, ReadonlySignal<Row | undefined>>()

  const byId = (id: string | number): ReadonlySignal<Row | undefined> => {
    const cached = byIdSignals.get(id)
    if (cached) return cached
    const made = computed(() => index.value.get(id))
    byIdSignals.set(id, made)
    return made
  }

  /**
   * One pair of operation-slot signals per id asked for, for the reason {@link byIdSignals} exists:
   * `crud` asks for `op.update(id)` on every render, and a fresh `computed` each time would be a
   * fresh subscription each time. `op.undelete` shares the update slot, so it shares its signal.
   *
   * Unlike `byIdSignals`, an entry goes when its row leaves the store — `remove(id)`, a `"list"`
   * event that no longer names it, or `reset()` — so the cache never holds more ids than the store
   * has rows plus the ones asked for since. A signal handed out before its entry went keeps
   * reading the slot; it is just no longer the one the next call returns.
   */
  const opSignals = new Map<string | number, RowOpSignals<Row>>()

  const opsOf = (id: string | number): RowOpSignals<Row> => {
    const cached = opSignals.get(id)
    if (cached) return cached
    const made: RowOpSignals<Row> = {
      update: computed(() => state.value.updateOps.get(id)),
      delete: computed(() => state.value.deleteOps.get(id)),
    }
    opSignals.set(id, made)
    return made
  }

  /** Drop the cached slot signals of every id `keep` does not hold. */
  const pruneOpSignals = (keep: ReadonlyMap<string | number, unknown>): void => {
    for (const id of opSignals.keys()) if (!keep.has(id)) opSignals.delete(id)
  }

  const setUpdateOp = (id: string | number, op: OperationState<Row, InputError>): void => {
    patch({ updateOps: setMapEntry(state.value.updateOps, id, op) })
  }

  const setDeleteOp = (id: string | number, op: OperationState<Row, RequestError>): void => {
    patch({ deleteOps: setMapEntry(state.value.deleteOps, id, op) })
  }

  /**
   * Request sequences, one per row.
   *
   * Update, undelete and delete of a row draw from the same counter, so the ordering holds across
   * kinds of request: a delete that answers before an older update is the newer request, and the
   * update's answer is dropped instead of resurrecting the row.
   *
   * Entries are never dropped, neither by `remove` nor by `reset`. That used to be the only thing
   * standing between an answer issued before a reset and the slot of a request issued after it;
   * since the store took a generation number such an answer is turned away before it is numbered at
   * all, so surviving a reset is now the second line rather than the first. It is kept because it
   * costs one small object per row the store has ever written to and it still holds if a request
   * path is ever written that forgets to compare generations. See {@link generation}.
   */
  const rowRequests = new Map<string | number, RequestSequence>()

  /**
   * How many times this store has been reset.
   *
   * Every operation reads it when it issues its request and compares it when the answer arrives.
   * An answer whose reading no longer matches belongs to a session the application has left — the
   * ordinary case is a save still on the wire when the user signed out — so the store writes
   * nothing for it: not the list, not an operation slot, not a notification. The caller that
   * started the operation is still told what the server said, because the promise it is waiting on
   * is about its own request and not about what the store now holds.
   *
   * The counters above order two requests against each other within one session; this orders a
   * request against the session it was made in. Only the second one protects the list, because an
   * answer from the previous session is still the newest thing the store has heard about that row.
   */
  let generation = 0

  /** The store's generation, read when a request is issued. See {@link generation}. */
  const generationNow = (): number => generation

  /** True while `captured` is still the store's generation — no `reset()` has run since. */
  const isCurrentGeneration = (captured: number): boolean => captured === generation

  /**
   * The sequence every create draws from.
   *
   * A create has no id until the server answers, so "the same row" cannot mean a row here. Two
   * creates in flight make two different rows and both belong in the list, so this sequence never
   * suppresses the append — it guards only the one thing the two contend for, the single `createOp`
   * slot, which only the newest create settles.
   */
  const createRequests: RequestSequence = { issued: 0, applied: 0 }

  const sequenceOf = (id: string | number): RequestSequence => {
    const existing = rowRequests.get(id)
    if (existing) return existing
    const started: RequestSequence = { issued: 0, applied: 0 }
    rowRequests.set(id, started)
    return started
  }

  /**
   * Write a row's update slot, and release its delete slot.
   *
   * Only an answer that settles calls this — the newest request for the row, with nothing newer
   * outstanding. A delete slot still flagged in progress at that moment belongs to a request whose
   * answer will be dropped as stale, and nothing else would ever lower its flag.
   */
  const settleUpdateOp = (id: string | number, op: OperationState<Row, InputError>): void => {
    patch({
      updateOps: setMapEntry(state.value.updateOps, id, op),
      deleteOps: released(state.value.deleteOps, id),
    })
  }

  /** Write a row's delete slot, and release its update slot. See {@link settleUpdateOp}. */
  const settleDeleteOp = (id: string | number, op: OperationState<Row, RequestError>): void => {
    patch({
      deleteOps: setMapEntry(state.value.deleteOps, id, op),
      updateOps: released(state.value.updateOps, id),
    })
  }

  /** Report a failed request, unless it is one the host already surfaces. */
  const notify = (error: RequestError, title: string): void => {
    if (isSilentError(error)) return
    toast.error({ title, body: error.message })
  }

  const replaceRow = (row: Row): Row[] =>
    state.value.list.map((existing) => existing.id === row.id ? row : existing)

  /**
   * True when `answer` — the row our own request came back with — may be written over the row the
   * list holds under its id.
   *
   * It is the same `isNewer` a remote `"updated"` event is judged by, and an application that
   * supplied its own is obeyed here too, so one clock decides between everything that can change a
   * row: what this client asked for, and what somebody else did while it was asking. Without it the
   * answer to a request that was already outstanding overwrote a remote change that arrived first,
   * however much later that change was, and a row somebody else had deleted came back on screen.
   *
   * Our own answer is the incoming row, so where the two cannot be ordered — stamps at the same
   * instant, a model carrying no timestamp column at all — it wins. That is the choice that keeps a
   * model with no usable clock behaving exactly as it did before this rule existed, rather than
   * quietly refusing every write; it also matches what the same check does for a remote event.
   *
   * A row the list does not hold is outranked by nothing, because there is nothing to compare
   * against. What the caller does with such an answer still differs: `create` appends it, and the
   * other operations write nothing, since a replacement needs a row to replace. No test can tell
   * that branch from its opposite, and it is written this way for the reader rather than for the
   * behaviour: `create` only asks once it has found the row, and for the other three a
   * `replaceRow` over a list with no such id is a copy of the same list either way.
   */
  const outranksHeldRow = (answer: Row): boolean => {
    const held = index.value.get(answer.id)
    return held === undefined || isNewer(answer, held)
  }

  /**
   * Fold a remote `"deleted"` event into the row it names.
   *
   * Judged newer by `isNewer`, the event replaces the held row wholesale, exactly like an
   * `"updated"` one: its columns are the newest known state of the row, not an old copy, so there
   * is nothing to protect them from. This is what lets an application with its own freshness check
   * over a version column — the one {@link BuildModelStoreConfig.isNewer}'s JSDoc and the README
   * recommend for a server that does not move `updatedAt` — defend a delete against an older answer
   * of this client's own; advancing only a stamp the check never reads could not.
   *
   * Judged older, the event is narrower: a claim that may only turn an unarchived row into an
   * archived one, and nothing else. The copy of the row it carries may be older than what the list
   * already holds — delayed in transit, or made by a client whose own clock is behind — and taking
   * it wholesale would revert an edit nobody undid. So every other column, including the freshness
   * columns {@link outranksHeldRow} judges the next write against, keeps the value the list already
   * held, and `deletedAt` moves only from a falsy value to the event's: an older event with nothing
   * to archive — `deletedAt` falsy, because the event says `null` or the model carries no such
   * column at all — is not a claim about anything, and a row the list already holds as archived
   * keeps its own instant, because the event's is then an old copy of that column too, not a fresh
   * claim about it. Neither case adds a phantom `deletedAt` to a model that has none.
   *
   * One consequence worth stating: a delete that arrives late can still re-archive a row a later
   * `undelete` had already restored, because ordering is judged by the freshness columns alone and
   * an archive/restore pair does not reliably move them in this library's data contract. See #201.
   */
  const applyRemoteDelete = (incoming: Row, held: Row): Row => {
    if (isNewer(incoming, held)) return incoming
    if (held.deletedAt || !incoming.deletedAt) return held
    return { ...held, deletedAt: incoming.deletedAt }
  }

  async function create(data: SchemaInput<C>): Promise<OperationResult<Row, InputError>> {
    const { error, data: payload } = validate(schemas.create, data)
    if (error) {
      patch({ createOp: { inProgress: false, error, result: null } })
      toast.error({ body: error.message })
      return { error, result: null }
    }

    const seq = beginRequest(createRequests)
    const issuedIn = generationNow()
    patch({ createOp: { inProgress: true, error: null, result: null } })
    const outcome = await request(endpoint, jsonRequest("POST", payload), schemas.full)
    // Reset while this was on the wire. The row the server made belongs to the session that ended,
    // so appending it would put one session's row in the next session's list.
    if (!isCurrentGeneration(issuedIn)) return outcome
    const answer = answerRights(createRequests, seq)
    if (outcome.error) {
      // Only the shared slot is contended here, so only `settles` is read: a create's own failure
      // is its own news, and is reported whichever of the creates in flight it belongs to.
      if (answer.settles) {
        patch({ createOp: { inProgress: false, error: outcome.error, result: null } })
      }
      notify(outcome.error, words.createFailed(model))
      return { error: outcome.error, result: null }
    }

    // The row is appended whichever create this is: two creates in flight are two different rows,
    // and only the shared `createOp` slot has to pick one of them. The one way the list already
    // holds this id is a remote `"created"` event for this very row arriving first; appending then
    // would show the row twice, so the clock picks between the two copies instead.
    const list = index.value.has(outcome.result.id)
      ? outranksHeldRow(outcome.result) ? replaceRow(outcome.result) : state.value.list
      : [...state.value.list, outcome.result]
    patch(
      answer.settles
        ? { createOp: { inProgress: false, error: null, result: outcome.result }, list }
        : { list },
    )
    toast.success({ body: words.created(model) })
    return { error: null, result: outcome.result }
  }

  async function update(
    id: string | number,
    data: SchemaInput<U>,
  ): Promise<OperationResult<Row, InputError>> {
    const { error, data: payload } = validate(schemas.update, data)
    if (error) {
      setUpdateOp(id, { inProgress: false, error, result: null })
      toast.error({ body: error.message })
      return { error, result: null }
    }

    const sequence = sequenceOf(id)
    const seq = beginRequest(sequence)
    const issuedIn = generationNow()
    setUpdateOp(id, { inProgress: true, error: null, result: null })
    const outcome = await request(pathFor(id), jsonRequest("PATCH", payload), schemas.full)
    // Reset while this was on the wire. `id` may name a different row in the session the store has
    // now, so this answer is returned to its caller and nothing here is written. See `generation`.
    if (!isCurrentGeneration(issuedIn)) return outcome
    const answer = answerRights(sequence, seq)
    if (outcome.error) {
      if (answer.settles) {
        settleUpdateOp(id, { inProgress: false, error: outcome.error, result: null })
      }
      if (answer.fresh) notify(outcome.error, words.updateFailed(model))
      return { error: outcome.error, result: null }
    }
    // A newer request for this row has already been answered: this one lost the race it was in,
    // and applying it would put back a value the user has since replaced.
    if (!answer.fresh) return { error: null, result: outcome.result }

    if (answer.settles) {
      settleUpdateOp(id, { inProgress: false, error: null, result: outcome.result })
    }
    // The list keeps whichever of the two is later. A remote event that landed while this was on
    // the wire may already carry a newer version of the row, and writing over it would put back a
    // value somebody else has since changed. The slot above settles either way, because the write
    // did finish, and the notification fires either way, because it did succeed at the server.
    if (outranksHeldRow(outcome.result)) patch({ list: replaceRow(outcome.result) })
    toast.success({ body: words.updated(model) })
    return { error: null, result: outcome.result }
  }

  async function removeRow(id: string | number): Promise<OperationResult<Row, RequestError>> {
    const sequence = sequenceOf(id)
    const seq = beginRequest(sequence)
    const issuedIn = generationNow()
    setDeleteOp(id, { inProgress: true, error: null, result: null })
    const outcome = await request(pathFor(id), { method: "DELETE" }, schemas.full)
    // Reset while this was on the wire; archiving whatever now sits under `id` would archive a row
    // of the new session on the strength of a request belonging to the old one. See `generation`.
    if (!isCurrentGeneration(issuedIn)) return outcome
    const answer = answerRights(sequence, seq)
    if (outcome.error) {
      if (answer.settles) {
        settleDeleteOp(id, { inProgress: false, error: outcome.error, result: null })
      }
      if (answer.fresh) notify(outcome.error, words.deleteFailed(model))
      return { error: outcome.error, result: null }
    }
    if (!answer.fresh) return { error: null, result: outcome.result }

    if (answer.settles) {
      settleDeleteOp(id, { inProgress: false, error: null, result: outcome.result })
    }
    // Replaced, not spliced: a delete is a soft delete and the row keeps its place in the list —
    // and replaced only while this answer is the later of it and whatever arrived from elsewhere
    // meanwhile. See the same comparison in `update`.
    if (outranksHeldRow(outcome.result)) patch({ list: replaceRow(outcome.result) })
    toast.success({ body: words.deleted(model) })
    return { error: null, result: outcome.result }
  }

  async function undelete(id: string | number): Promise<OperationResult<Row, InputError>> {
    const sequence = sequenceOf(id)
    const seq = beginRequest(sequence)
    const issuedIn = generationNow()
    setUpdateOp(id, { inProgress: true, error: null, result: null })
    const outcome = await request(undeletePathFor(id), { method: "POST" }, schemas.full)
    // Reset while this was on the wire; restoring whatever now sits under `id` would revive a row
    // of the new session on the strength of a request belonging to the old one. See `generation`.
    if (!isCurrentGeneration(issuedIn)) return outcome
    const answer = answerRights(sequence, seq)
    if (outcome.error) {
      if (answer.settles) {
        settleUpdateOp(id, { inProgress: false, error: outcome.error, result: null })
      }
      if (answer.fresh) notify(outcome.error, words.restoreFailed(model))
      return { error: outcome.error, result: null }
    }
    if (!answer.fresh) return { error: null, result: outcome.result }

    if (answer.settles) {
      settleUpdateOp(id, { inProgress: false, error: null, result: outcome.result })
    }
    // A remote change that arrived while this was on the wire and is later than this answer keeps
    // the row: an undelete does not outrank a deletion somebody made after it. See `update`.
    if (outranksHeldRow(outcome.result)) patch({ list: replaceRow(outcome.result) })
    toast.success({ body: words.restored(model) })
    return { error: null, result: outcome.result }
  }

  async function onWs(items: unknown[], event: RemoteEvent): Promise<void> {
    await applyRemote(items, event)
  }

  /**
   * Parse a remote batch and fold it into the list. A batch that fails to parse is dropped.
   *
   * An `"updated"` event replaces the held row wholesale, judged against it first by `isNewer`: the
   * older of the two is ignored. A `"deleted"` event does the same when `isNewer` judges it the
   * later of the two; judged older, it is narrower — see {@link applyRemoteDelete} — a claim about
   * archiving the row rather than about the row, so it never carries its other columns over the
   * held ones.
   *
   * What the event leaves in the list is what the answer to any request still on the wire is
   * compared with, so a remote change that arrives first is no longer overwritten by an older
   * answer.
   */
  function applyRemote(items: unknown[], event: RemoteEvent): void {
    const incoming: Row[] = []
    for (const item of items) {
      const { error, data } = validate(schemas.full, item)
      if (error) {
        const payloadError: RequestError = {
          type: ErrType.Payload,
          message: words.malformedUpdate(model, firstIssueMessage(error) ?? undefined),
        }
        patch({ listOp: { inProgress: false, error: payloadError, result: null } })
        toast.error({ body: payloadError.message })
        return
      }
      incoming.push(data)
    }

    // Each event below walks the held list at most once and looks every row up in a `Map`, never
    // scanning one list per row of the other: a 1,000-row batch over 5,000 held rows is about 6,000
    // steps rather than 5 million.

    switch (event) {
      case RemoteEvent.LIST:
        patch({ list: incoming, listOp: { inProgress: false, error: null, result: incoming } })
        pruneOpSignals(index.value)
        return
      case RemoteEvent.CREATED: {
        const held = index.value
        patch({ list: [...state.value.list, ...incoming.filter((row) => !held.has(row.id))] })
        return
      }
      case RemoteEvent.UPDATED: {
        const byIncomingId = indexById(incoming)
        patch({
          list: state.value.list.map((existing) => {
            const row = byIncomingId.get(existing.id)
            return row && isNewer(row, existing) ? row : existing
          }),
        })
        return
      }
      case RemoteEvent.DELETED: {
        const byIncomingId = indexById(incoming)
        patch({
          list: state.value.list.map((existing) => {
            const row = byIncomingId.get(existing.id)
            return row ? applyRemoteDelete(row, existing) : existing
          }),
        })
      }
    }
  }

  function remove(id: string | number): void {
    opSignals.delete(id)
    patch({
      list: state.value.list.filter((row) => row.id !== id),
      updateOps: deleteMapEntry(state.value.updateOps, id),
      deleteOps: deleteMapEntry(state.value.deleteOps, id),
    })
  }

  function reset(): void {
    // The one place the generation moves, and the session watch below clears the store by calling
    // this rather than by clearing the slices itself, so there is one way to start a new session.
    //
    // This line stays first. Clearing the slices notifies every subscriber, and `onReset` is the
    // application's own cleanup; either can throw, and a throw from either would leave the number
    // unraised if it were moved below them — so the old session's save would land in the new
    // session's list, which is the failure this counter exists to prevent. Two tests in
    // `buildModelStore across a reset` hold the order.
    generation += 1
    byIdSignals.clear()
    opSignals.clear()
    patch({
      list: [],
      listOp: idle(),
      createOp: idle(),
      updateOps: new Map(),
      deleteOps: new Map(),
    })
    onReset?.()
  }

  let stopSession: (() => void) | null = null

  function dispose(): void {
    stopSession?.()
    stopSession = null
  }

  function init(): () => void {
    dispose()
    const session = config.session
    if (!session) return noop

    let wasActive = false
    stopSession = effect(() => {
      const active = Boolean(typeof session === "function" ? session() : session.value)
      if (active) {
        wasActive = true
        return
      }
      // Only a live-then-cleared session clears the store: the first run must not wipe a fresh one.
      if (wasActive) {
        wasActive = false
        reset()
      }
    })
    return dispose
  }

  const all = computed(() => {
    const rows = state.value.list
    // A sorted copy: sorting in place reordered the stored array and so defeated the signal.
    return sort ? [...rows].sort(sort) : rows
  })

  const context: ModelStoreContext<F> = {
    state,
    patch,
    setUpdateOp,
    setDeleteOp,
    request,
    generation: generationNow,
    isCurrentGeneration,
    toast,
    model,
    endpoint,
    pathFor,
  }

  const base: ModelStoreBase<F, C, U> = {
    state,
    list: {
      all,
      deleted: computed(() => all.value.filter((row) => Boolean(row.deletedAt))),
      nonDeleted: computed(() => all.value.filter((row) => !row.deletedAt)),
    },
    one: {
      byId,
    },
    op: {
      list: computed(() => state.value.listOp),
      create: computed(() => state.value.createOp),
      update: (id: string | number) => opsOf(id).update,
      delete: (id: string | number) => opsOf(id).delete,
      undelete: (id: string | number) => opsOf(id).update,
    },
    create,
    update,
    delete: removeRow,
    undelete,
    remove,
    onWs,
    reset,
    init,
    dispose,
  }

  // `base` is checked against `ModelStoreBase` above; what follows is only the merge of two
  // optional, caller-supplied objects. TypeScript cannot verify a spread of `Extra | undefined`
  // against the generic `Extra`, so the assertion below stands in for that check. It is the only
  // assertion in this package that cannot be reduced to local narrowing inside one function, and it
  // licenses nothing about the runtime shape: `base` is complete, and the spread adds only what the
  // caller's own callbacks returned.
  return {
    ...base,
    ...selectors?.(context),
    ...extraOps?.(context),
  } as ModelStore<F, C, U, Extra, Selected>
}

/** Build the request port over an injected `fetch`. */
function createRequest(
  model: string,
  fetchImpl: typeof fetch,
  words: Pick<ModelStoreMessages, "malformedResponse" | "connectionFailed">,
): ModelStoreRequest {
  const describe = words.malformedResponse
  return async function request<R extends Type>(url: string, init: RequestInit, schema: R) {
    let response: Response
    try {
      response = await fetchImpl(url, init)
    } catch (error) {
      // The browser's own text ("Failed to fetch", "Load failed") differs per browser and is never
      // translated, so the person reads the store's words and the console keeps the original.
      console.warn(`${model} request to ${url} failed:`, error)
      return { error: connectionError(words.connectionFailed(model)), result: null }
    }

    if (!response.ok) {
      const error = await responseError(response)
      if (error.type === ErrType.Connection) {
        return { error: connectionError(words.connectionFailed(model)), result: null }
      }
      return { error, result: null }
    }

    let body: unknown
    try {
      body = await response.json()
    } catch (error) {
      return { error: malformed(describe(model, errorMessage(error))), result: null }
    }

    const parsed = schema(body)
    if (isArkErrors(parsed)) {
      return { error: malformed(describe(model, parsed.summary)), result: null }
    }
    return { error: null, result: parsed }
  }
}

function malformed(message: string): RequestError {
  return { type: ErrType.Payload, message }
}

function jsonRequest(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }
}

/**
 * Rows keyed by id. Where `rows` holds an id twice the first one wins, which is what `find` returned
 * before the store kept an index.
 */
function indexById<M extends Model>(rows: readonly M[]): ReadonlyMap<string | number, M> {
  const index = new Map<string | number, M>()
  for (const row of rows) if (!index.has(row.id)) index.set(row.id, row)
  return index
}

/** The cached signals over one row's two operation slots. */
interface RowOpSignals<M extends Model> {
  update: ReadonlySignal<OperationState<M, InputError> | undefined>
  delete: ReadonlySignal<OperationState<M, RequestError> | undefined>
}

/** A settled, empty operation slot. */
function idle<T, E>(): OperationState<T, E> {
  return { inProgress: false, error: null, result: null }
}

/**
 * Sequence numbers for one contested slot — one row, or the collection's create slot.
 *
 * `issued` is the number given to the most recently started request; `applied` is the number of the
 * newest request whose answer the store has acted on. Both only ever go up, which is what lets an
 * answer be judged by the request it belongs to rather than by the moment it happens to arrive.
 */
interface RequestSequence {
  issued: number
  applied: number
}

/**
 * What the store may do with an answer that has just arrived.
 *
 * `fresh` is false when a newer request for the same row has already been answered: that answer is
 * the store's truth and this one is discarded. `settles` is true only when no newer request was
 * ever issued, which is the one condition under which an operation slot may stop saying "in
 * progress" — a slot cleared while a newer write is outstanding tells the user the work is
 * finished when it is not.
 *
 * Both are about this client's own requests and neither is the last word on the list. An answer
 * both fresh and settling is still compared against the row the list holds, because something that
 * did not come from this client may have changed it meanwhile; see `outranksHeldRow`. The order is
 * fixed: the session first, then this, then the clock, and each of the three can only refuse.
 */
interface AnswerRights {
  fresh: boolean
  settles: boolean
}

/** Number the next request drawn from `sequence`. */
function beginRequest(sequence: RequestSequence): number {
  sequence.issued += 1
  return sequence.issued
}

/**
 * Decide what the answer to request `seq` may do, and record it.
 *
 * Call it exactly once per answer the store is willing to act on: a fresh answer advances the
 * sequence, so a second ask about the same answer reports it as stale. An answer turned away for
 * belonging to an earlier generation never gets here, and nothing depends on it having been
 * recorded — every request issued after a reset draws a higher number than every request issued
 * before it, because the sequences are never wound back.
 *
 * `settles` implies `fresh`, because the newest request issued is answered at most once and nothing
 * later can have been applied before it.
 */
function answerRights(sequence: RequestSequence, seq: number): AnswerRights {
  const fresh = seq > sequence.applied
  if (fresh) sequence.applied = seq
  return { fresh, settles: seq === sequence.issued }
}

/**
 * The same map with `id`'s in-progress flag lowered.
 *
 * Returns the map itself when there is nothing to lower, so a slot nobody is waiting on does not
 * churn the signal's identity.
 */
function released<T, E>(
  ops: ReadonlyMap<string | number, OperationState<T, E>>,
  id: string | number,
): ReadonlyMap<string | number, OperationState<T, E>> {
  const op = ops.get(id)
  return op?.inProgress ? setMapEntry(ops, id, { ...op, inProgress: false }) : ops
}

/**
 * Columns the default freshness check reads, in the order it prefers them.
 *
 * `updatedAt` first, because that is the column an edit moves. `createdAt` is the fallback for a
 * model that has no `updatedAt` at all, and it is a weak one: it never moves after the row is
 * written, so it can only order two rows that were created at different moments. An edit leaves it
 * standing still, the two values compare equal, and the tie rule below lets the incoming row
 * through — which is why a model that wants its edits ordered has to carry `updatedAt`.
 */
const FRESHNESS_COLUMNS = ["updatedAt", "createdAt"] as const

/**
 * Default freshness check between an incoming row and the one the list holds.
 *
 * The incoming row is an `"updated"` remote event, a `"deleted"` one, or the answer to one of this
 * client's own requests; the check does not know which, and that is the point of it being one
 * check.
 *
 * It compares the first of `updatedAt`, `createdAt` that either row carries a usable value for, and
 * accepts the incoming row when that value is at least as late as the stored one. Every other case
 * accepts the incoming row: a pair where neither side carries a usable timestamp at all, and a pair
 * where only one side carries the column being compared. Either kind of incoming row is the server
 * saying this is what the row now is, so where the two cannot be ordered the incoming one wins —
 * dropping it because the model has no clock loses the write, which is what this check exists to
 * prevent, and for a model with no timestamp column that is the whole of the rule.
 *
 * Equal timestamps accept the incoming row too. Two rows stamped the same instant should be the
 * same row, and where they are not, the one that has just arrived is the authority.
 */
function defaultIsNewer<M extends Model>(incoming: M, existing: M): boolean {
  for (const column of FRESHNESS_COLUMNS) {
    const incomingAt = timestamp(incoming[column])
    const existingAt = timestamp(existing[column])
    if (incomingAt === null && existingAt === null) continue
    if (incomingAt === null || existingAt === null) return true
    return incomingAt >= existingAt
  }
  return true
}

/** Best-effort timestamp for an `unknown` row column. `null` when it cannot be read as one. */
function timestamp(value: unknown): number | null {
  if (value instanceof Date) return finite(value.getTime())
  if (typeof value === "number") return finite(value)
  if (typeof value === "string") return finite(new Date(value).getTime())
  return null
}

/** The millisecond count, or `null` when it is `NaN` or infinite. */
function finite(milliseconds: number): number | null {
  return Number.isFinite(milliseconds) ? milliseconds : null
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function noop(): void {}
