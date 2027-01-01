# `@spy4x/preact-signals`

Signals state layer: a CRUD store factory and the small stores around them.
No Preact component, no Tailwind class, no application singleton.

```ts
import { buildModelStore } from "@spy4x/preact-signals/build-model-store"
// or
import { buildModelStore, createToastStore } from "@spy4x/preact-signals"
```

## Why it exists

`buildModelStore` is a single factory for CRUD stores over REST collections, validated with arktype.
The other modules replace per-app state singletons such as theme and toast stores with reusable
factories.

Table sort rules (`SortRule`, `toggleSort`, `sortRows`, `parseSort`, `serializeSort`) used to live
here as `table-state`. They are framework-free, and an API has to read the same `?sort=` a page
writes, so they now live in spy4x/ts-libs: import them from `@spy4x/platform/universal/sort`.

## What is in the box

| Module              | Exports                                                                                                                                                                                                                                                                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `build-model-store` | `buildModelStore` — CRUD over one REST collection, arktype-validated                                                                                                                                                                                                                                                              |
| `guarded-read`      | `createReadGuard` — tells a read whether a newer one has started since, so it can drop a stale answer; `createListState` — a filtered list from the server, with its pending and error state, where only the newest read's answer lands                                                                                           |
| `theme`             | `createThemeStore` — light/dark/system, persistence, `matchMedia`; `ThemeValue`, the choice; `themeBootstrapScript` — the inline `<head>` script that paints it before the first paint; `syncThemeWithSettings` — the theme follows a `settings` store across devices                                                             |
| `settings`          | `createSettingsStore` — one person's versioned settings from the server, saved optimistically, with conflicts rolled back to the record that won                                                                                                                                                                                  |
| `toast`             | `createToastStore` — the list behind `Toastr`; runs no timers                                                                                                                                                                                                                                                                     |
| `online`            | `createOnlineStatus` — `navigator.onLine` on a read-only signal, kept current by the `online` and `offline` events                                                                                                                                                                                                                |
| `install-prompt`    | `createInstallPrompt` — whether the app can be installed here (`prompt`, `ios`, `ios-in-app`, `installed`, `unavailable`), the captured `beforeinstallprompt`, and a stored dismissed flag; `createStoredInstallPrompt` — the same store with the flag kept in `localStorage`; `isIosDevice`, `isIosInAppBrowser`, `isStandalone` |
| `push-subscription` | `usePushSubscription` / `createPushSubscription` — whether this device gets push notifications, and turning them on and off against the browser and the server                                                                                                                                                                    |
| `onboarding`        | `createOnboardingState` — whether to show onboarding, its next step, all done and progress, from the app's step facts and a stored dismissed flag                                                                                                                                                                                 |
| `now`               | `useNow` / `createNow` — the current time on a signal that moves at each midnight in a given zone and when the page becomes visible again                                                                                                                                                                                         |
| `map-entry`         | `setMapEntry` / `deleteMapEntry` — immutable `Map` writes                                                                                                                                                                                                                                                                         |
| `patch-signal`      | `patchSignal` — merge a partial object into a signal's value                                                                                                                                                                                                                                                                      |
| `use-url-filters`   | `useUrlFilters` — two-way binding between URL params and signals                                                                                                                                                                                                                                                                  |

A toast in the store carries an `id`, a `title`, a `body`, a `type` and an optional `duration`;
`Toastr` in `@spy4x/preact-ui` shows the title in bold above the body. A message that names no
title gets its kind's: `"Info"`, `"Success"`, `"Error"` or `"Warning"` in English, or whatever
`createToastStore({ titles: { success: "Erfolg", error: "Fehler" } })` says instead — an app
in another language sets them there once, and `buildModelStore`'s success toasts, which name no
title, pick them up. `title: ""` asks for no heading. The rest of `buildModelStore`'s wording
is set by its `messages` option (below).

`ThemeValue` is what the user picked: `LIGHT`, `DARK` or `SYSTEM`.

`types.ts` holds the shapes this package owns (`Model`, `RemoteEvent`, `ToastMessage`,
`ToastAction`, `ToastPort`) and is re-exported from the barrel. The store's error envelope and
operation state come from spy4x/ts-libs, so every package reports failures in one shape:
`validate`, `ValidationError` and `firstIssueMessage` from `@spy4x/validation`, and `ErrType`,
`StoreError`, `RequestError`, `OperationState`, `OperationResult`, `connectionError`,
`responseError` and `isSilentError` from `@spy4x/platform/universal/errors`. `ErrType` is
numeric there (`ErrType.Validation`, `ErrType.Connection`, `ErrType.Server`, `ErrType.Payload`).

## `For` and `Show` live in the dependency, not here

This package used to ship its own `<For>` and `<Show>`. `@preact/signals` ships both (since
2.1.0, so in every version this library accepts), so ours are gone and the import moves:

```ts
import { For, Show } from "@preact/signals/utils"
```

The subpath resolves through the root import map's `@preact/signals` entry; there is nothing new to
pin. The two are not drop-in identical, and one of the differences is silent:

- **`fallback` renders for an _empty_ array.** Ours rendered nothing for an empty array and used
  `fallback` only for a missing one, so a list that legitimately empties out now shows the fallback
  where it used to show nothing. Decide per call site which you meant.
- **`each` must hold an array.** It takes `Signal<T[]>`, `ReadonlySignal<T[]>` or a function
  returning one; a signal holding `null` or `undefined` is not accepted, so give that signal a `[]`
  default or put the `<For>` inside a `<Show>`.
- **`fallback` and `children` are `ComponentChildren`** rather than a single `JSX.Element` — wider,
  not narrower: a string fallback and a list of children both type-check now.
- **`Show` also takes a getter** (`when={() => …}` as well as `when={signal}`), and its `children`
  function receives the value narrowed to non-nullable.
- **`Signal.prototype.map` has no replacement.** It was a patch on a type this package does not own,
  and `<For each={items}>{…}</For>` is what it expanded to, so write that.

## Design rules this package follows

- **Ports, not singletons.** `buildModelStore` takes `fetch`, a `toast` port and a `session` flag;
  `createThemeStore` takes `storage`, `media` and `apply`; `createOnlineStatus` takes `target` and `navigator`; `createNow` takes `clock`, `timers` and
  `visibility`. Every one has a browser default, and every
  one can be a test double. `createOnboardingState` takes a `dismissed` port with no default,
  because only the app knows where that flag is kept.
- **Immutability is load-bearing.** Signals compare by reference, so per-row operation state lives in
  `Map`s that are copied on write, `list.all` sorts a copy, and toasts append to a new array.
- **Honest types.** No optional members that are always present, no `as` casts in consumers. `op.delete`
  exists, `one.byId` returns `M | undefined`, and the generic store knows nothing about any domain's
  operations — those come in through `extraOps`.
- **arktype only.** A response body is parsed once with the schema you pass, and both the runtime
  validation and the TypeScript type come from that one schema.

## `buildModelStore` in one example

```ts
import { type } from "arktype"
import { buildModelStore } from "@spy4x/preact-signals/build-model-store"
import { createToastStore } from "@spy4x/preact-signals/toast"

const toast = createToastStore()
const dateSchema = type("Date | string.date.iso.parse")

const articleSchema = type({
  id: "number",
  createdAt: dateSchema,
  updatedAt: dateSchema,
  deletedAt: dateSchema.or("null"),
  title: "1 <= string <= 255",
  published: "boolean",
})
const articleCreateSchema = articleSchema.omit(
  "id",
  "createdAt",
  "updatedAt",
  "deletedAt",
  "published",
)
const articleUpdateSchema = articleCreateSchema.partial()

export const article = buildModelStore({
  model: "article",
  endpoint: "/api/articles",
  schemas: { full: articleSchema, create: articleCreateSchema, update: articleUpdateSchema },
  toast,
  sort: (a, b) => a.title.localeCompare(b.title),
  session: () => currentUser.value !== null,
  extraOps: ({ request, setUpdateOp, pathFor }) => ({
    publish: async (id: string | number, published: boolean) => {
      setUpdateOp(id, { inProgress: true, error: null, result: null })
      const outcome = await request(`${pathFor(id)}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ published }),
      }, articleSchema)
      if (outcome.error) {
        setUpdateOp(id, { inProgress: false, error: outcome.error, result: null })
        return false
      }
      setUpdateOp(id, { inProgress: false, error: null, result: outcome.result })
      return true
    },
  }),
})

article.list.nonDeleted.value // rows with no deletedAt
article.one.byId(3).value // Article | undefined; the same signal on every call, until reset()
article.op.update(3).value?.error // per-row operation state
await article.create({ title: "Hello" })
await article.delete(3) // soft delete: the row keeps its place in the list
await article.undelete(3)
article.remove(3) // local eviction, no request
await article.onWs(message.p, RemoteEvent.CREATED)
article.init() // one session watch, with a disposer
```

### Endpoints it calls

| Operation  | Request                           | Result                                 |
| ---------- | --------------------------------- | -------------------------------------- |
| `create`   | `POST ${endpoint}`                | appends the parsed row, or folds it in |
| `update`   | `PATCH ${endpoint}/${id}`         | replaces the row in place              |
| `delete`   | `DELETE ${endpoint}/${id}`        | replaces the row — a soft delete       |
| `undelete` | `POST ${endpoint}/${id}/undelete` | replaces the row                       |
| `remove`   | none                              | drops the row and its operation slots  |

`paths.one` and `paths.undelete` override the two URLs. Every response body must be a full row:
that is what `schemas.full` is for, and a body that does not match becomes a payload error rather
than a mistyped row in the UI. Each of those replacements is subject to the rules below.

### Which answer the store keeps

Five rules decide what a row looks like once several answers have arrived for it: the session the
request was made in, the order the requests were made in, a freshness check on a remote update, the
same check deciding whether a remote delete replaces the row or only archives it, and that check
again between the answer to one of your own requests and the row the list is holding when it lands.

**A draft belongs to one session.** Watch `store.sessionGeneration?.value` to discard it even if
the next session loads the same row id. This read-only signal starts at zero and advances once per
reset, including sign-out and resets of an empty store. Observers see the new generation together
with the cleared state. Ordinary row changes leave it alone. Keep `sessionGeneration` free in
`selectors` and `extraOps`, since they can replace built-in fields.

**An answer is only ever applied to the session that asked for it.** `reset()` raises a generation
number; every request reads it when it starts and compares it when its answer lands. An answer from
an earlier generation is handed back to its caller and otherwise ignored, so a save still on the
wire when the user signed out cannot reach the list the next sign-in loads. There is a longer note
on this below, because until recently it was a sharp edge rather than a promise.

**Requests are ordered by when they were made, not by when they answer.** Every write to a row
draws a number from one counter that the row's `update`, `undelete` and `delete` share. An answer
belonging to a request older than one already applied is dropped, so two quick edits leave the
second one's value in the store however the network reorders them, and a delete that answers before
an older update is not undone by it. A dropped answer is still returned to its own caller —
`await store.update(…)` tells you what the server said about _your_ request, and the store tells you
what it holds.

**`inProgress` drops when the newest request for the row has answered.** Nothing that reached the
network lowers it earlier, so no operation slot reports the work finished while the write that will
change the row is still on the wire. An older request does not hold the flag up: once the newest one
has settled, every answer still outstanding is one the store has already decided to discard, and
both of the row's slots are released. So a slot can read "finished" while a superseded request is,
strictly, still unanswered — there is nothing left that could change the row. Inside an operation,
the only thing that lowers a flag with no answer at all is input a schema rejects, because it never
reaches the network: the update schema for a row's slot, the create schema for the create slot.
There is a sharp edge about it below. `remove(id)` and `reset()` are the other way a flag stops
reading as in progress — they clear the slots outright rather than settling them.

A create has no id until the server answers, so "the same row" cannot mean a row there. Two creates
in flight make two different rows and both are appended; the only thing they contend for is the
single `createOp` slot, which the newest of them settles. The one id a create can collide with is
its own, when the server broadcast the new row before answering the client that asked for it: the
list is looked in rather than appended to blindly, so the row appears once, and which of the two
copies it keeps is the clock rule below.

**A remote `"updated"` event is judged by `updatedAt`.** `isNewer` decides whether an incoming row
replaces the one being held. The default reads the first of `updatedAt`, `createdAt` that either row
carries a usable value for, and accepts the incoming row when that value is at least as late as the
stored one. Every other case accepts the incoming row too: equal timestamps, a pair where only one
side carries the column, and a model with no timestamp column at all. The event is the server saying
the row changed, so where the two rows cannot be ordered the event wins — a check that cannot read a
clock must not silently drop the write. Pass your own `isNewer` for a model that versions its rows
some other way.

**A remote `"deleted"` event is judged by the same clock as an `"updated"` one, and follows it
wherever it points.** Judged the later of the two, the event replaces the held row wholesale —
name, every column, `updatedAt` — exactly like an `"updated"` event: its columns are the newest
known state of the row, not an old copy, so nothing protects them from landing. Judged the older of
the two, it is narrower: a claim that may only turn an unarchived row into an archived one, and
nothing else. Every other column, `updatedAt` included, keeps the value the list already held, and
`deletedAt` moves only from a falsy value to the event's — an older event with nothing to archive
(`deletedAt` false, or the model carries no such column at all) is not a claim about anything, and a
row the list already holds as archived keeps its own instant, because the event's is then an old
copy of that column too, not a fresh claim about it. Neither case adds a phantom `deletedAt` to a
model that has none.

Before this rule a delete replaced the held row wholesale whatever the clock said, two ways. A
delete carrying an older copy of the row overwrote a newer one and wound its clock back, leaving the
rule below judging this client's next write against the wrong instant — issue #201. And an
application with its own clock over a version column could not defend a delete against an older
answer of its own, because nothing that clock read was ever moved by an archive-only delete; the
review of the pull request that closed #201 found this one.

One consequence worth stating plainly: a delete that arrives late can still re-archive a row that a
later `undelete` had already restored — ordering is judged by the clock alone, and an
archive-then-restore pair does not reliably move it in every server's data contract. That is
accepted, not fixed: refusing it would need the store to remember more about a row than its
current state.

**The later of a remote change and your own answer wins.** When the answer to one of your own
requests comes back, it is compared against the row the list is holding — by the same `isNewer`,
including one you supplied yourself — and the list keeps the later of the two. So a row somebody
else deleted while your save was on the wire stays deleted, and a colleague's newer edit is not
replaced by your older one — both of those on the condition that the server moved the row's
`updatedAt` when it made the change, which is what the last paragraph of this section is about.
Your own answer is the incoming row, so a tie goes to it, and so does every pair the check cannot
order at all: for a model carrying no usable timestamp this rule changes nothing, and your own
answer always wins exactly as it used to.

The comparison governs the list and nothing else. An answer that loses it still settles its
operation slot, still lowers `inProgress`, still announces itself through the toast port, and still
resolves the promise the caller is waiting on with what the server said. The write did succeed —
your row simply is not the newest thing known about it any more — and a store that went quiet here
would leave the user watching a spinner stop with nothing said while the row shows somebody else's
text. There is no port for "succeeded but superseded": an application that wants to say so has to
compare `await store.update(…)` against `store.one.byId(id).value` itself.

**The order the three rules that judge your own answer apply in is fixed, and each of them can only
refuse.** The other rules above are not among them — the remote-update and remote-delete freshness
checks each judge a remote event, which is not an answer to anything this client asked for. The
session first: an answer from before a `reset()` is disowned and never reaches the other two. Then
the request order: an answer older than one already applied
for that row is dropped and never reaches the clock. Then the clock, which decides the list alone.
None of them can be bypassed by another — an answer fresh by its row's counter may still lose to a
remote change, and an answer that wins the clock is not thereby excused the other two — and through
all of them the caller that asked for the request still learns its own outcome.

**What the clock rule costs you.** It is worth only as much as the server's `updatedAt`. A model
with no `updatedAt` falls back to `createdAt`, which a write does not move, so the two compare equal
and your own answer wins — the rule is inert there rather than wrong, and a model that wants its
writes ordered against other people's has to carry `updatedAt`. Two application servers whose clocks
disagree will order two changes by the skew rather than by what happened.

And the case this rule exists for still needs the delete to move the clock. A server that
soft-deletes without moving `updatedAt` sends a `"deleted"` event whose own freshness check ties
with the held row. A tie goes to the incoming side, so the event replaces the row wholesale rather
than only archiving it — but a real soft-delete endpoint echoes the row's other columns unchanged,
so what lands is the same row with `deletedAt` newly set, at the same `updatedAt` it already
carried. The answer to the write you already had outstanding then ties with it or beats it, and
either way it wins and puts the row back undeleted. It beats it whenever your own `PATCH` did move
`updatedAt` and the `DELETE` did not, which is the ordinary shape of an endpoint that writes
`deleted_at` directly, so do not read this as a risk that only equal instants carry. The row a
colleague deleted reappears, which is exactly what this rule was added to stop.

The rule is deliberately not changed to fix it. Giving a deleted held row the tie would break
`undelete` in mirror image: on a server that does not move `updatedAt` when it restores a row, your
own restore would be refused and simply not appear, with no error and no notification to explain
it — somebody else's change reappearing is a lesser failure than your own change vanishing. Both
consequences are pinned by
`is undone by our own later answer when a remote delete did not move updatedAt` and
`lands our undelete on a deleted row stamped the same instant as our answer`, so the change that
would fix the first — refusing any answer that would restore a deleted held row — turns both of
them red at once. A soft delete in this library's data contract is an update, and a server that
writes it as one moves `updatedAt` with it; one that does not should pass its own `isNewer`.

Where any of that is true, pass your own `isNewer` and compare a version column instead. It is
asked for three comparisons — a remote `"updated"` event against the held row, a remote `"deleted"`
event against the held row, and your own answer against the held row — and the store never goes
around it for any of them, wholesale and the same way for all three: the older side is ignored, the
newer one replaces everything the list held. A `"deleted"` event judged older is the one narrowing:
the check still decides it, but the event's own claim never widens past `deletedAt` — a delete does
not get to bring an old copy of your version column back either. It is not asked about a `"list"`
event, because that is not weighed against anything.

### Translating the toasts

The store's toasts are English until told otherwise. `messages` takes any of the eleven functions
of `ModelStoreMessages`; each receives the config's `model` name, and any you leave out keeps its
default from `DEFAULT_MODEL_STORE_MESSAGES`. `created`, `updated`, `deleted` and `restored` return
the body of a toast with no title (the title comes from `createToastStore({ titles })`).
`createFailed`, `updateFailed`, `deleteFailed` and `restoreFailed` return the title of an error
toast, whose body is the request error's message. `malformedUpdate(model, issue)` returns the
message of a remote row that failed its schema (it is also the list's `listOp.error`), and
`malformedResponse(model, detail)` returns the message of a server answer that is not JSON or
fails its schema. `connectionFailed(model)` returns the message of a request that never reached the
server, in place of the browser's own text ("Failed to fetch", "Load failed"), which the console
still logs. That error shows no toast; a form such as `CrudEditor` shows its message.

```ts
buildModelStore({
  model: "Article",
  // ...
  messages: {
    created: (model) => `${model} erstellt`,
    createFailed: (model) => `${model} konnte nicht erstellt werden`,
  },
})
```

The messages of errors that come from elsewhere are not touched: the server's own text and input
validation (`Provided data doesn't seem valid…`, from `@spy4x/platform`).

### Extension points

- `extraOps(context)` — domain operations, merged onto the returned store. The context hands over
  `state`, `patch`, `setUpdateOp`, `setDeleteOp`, `request`, `toast`, `pathFor`, `generation` and
  `isCurrentGeneration`, so a domain operation behaves like a built-in one without the generic type
  ever learning about it. Three things it does not inherit, because the store cannot see inside it.
  The request ordering above: `setUpdateOp` writes the slot as it is told, so two domain operations
  in flight for one row settle in the order their answers arrive. The session rule: read
  `context.generation()` before the request, and write nothing when
  `context.isCurrentGeneration(captured)` comes back false. That is also how an app-owned collection
  loader should be written — the store has no `fetch` of its own for the list, so `listOp` is
  resolved either by a remote event or by such a loader. Nothing else sets `listOp.inProgress`, so
  before the first list arrives it reads `false` with a `null` result: read `result`, not
  `inProgress`, to tell a list still loading from an empty one. And the clock: a domain operation
  that writes a row into the list through `patch` writes it whatever the list is holding, so compare
  the two yourself — with the same `isNewer` you gave the store — before you do.
- `selectors(context)` — derived signals, merged the same way. `extraOps` wins a key collision.
- `session` — a signal or getter. `init()` watches it: when it goes falsy after having been truthy,
  the store resets (and `onReset` runs, for state the app owns). It calls `reset()` rather than
  clearing the slices itself, so the generation rises the same way it does for an application that
  resets by hand — there is one way to start a new session. Unlike the 17 copies this replaces, the
  effect has a disposer. `dispose()` runs it; `init()` returns it.

## `createToastStore`, and who owns the dismiss timer

**The store holds the list. `Toastr` owns every timer.** The store schedules nothing at all: it
appends a toast, replaces one whose id is reused, and removes on request. Auto-dismiss belongs to
whatever renders the toast, because that is the side that can see a pointer resting on one, and a
timer on this side would take a toast away mid-read whatever the component had paused.

The delay is one field, `duration`, spelled the same in both packages, so a store entry goes
straight into the component with no adapter:

```tsx
import { createToastStore } from "@spy4x/preact-signals/toast"
import { Toastr } from "@spy4x/preact-ui"

const toast = createToastStore()

toast.success({ body: "Saved" }) // no duration named: Toastr's 5000ms default
toast.error({ body: "Could not save", duration: 0 }) // stays until somebody dismisses it
toast.info({ body: "Read this one", duration: 20_000 })
<Toastr toasts={toast.list.value} onDismiss={toast.remove} />
```

- **`duration: 0` means keep this toast until somebody dismisses it**, on both sides. Neither the
  store nor the component starts a timer for it.
- **Omitting `duration` leaves the delay to the renderer.** The store has no default of its own to
  put there — one default, on the side that runs the timer, which is `Toastr`'s exported
  `defaultToastDuration` (5000).
- **Only `0`, a positive number up to 2,147,483,647, or nothing.** The value goes to the
  component unvalidated, and there a negative number or `Infinity` dismisses the toast at once
  (the browser runs both as a zero delay), and so does anything above 2,147,483,647 ms (about
  24.8 days), because browsers hold a timer's delay as a 32-bit signed integer. `NaN` starts no
  timer and so behaves like `0`. `Infinity` and a huge number read like "keep it" and do the
  opposite; spell that `0`.
- **Re-pushing under the same id does not restart the countdown.** This changed with the store
  giving up its timer: it used to cancel and reschedule on every re-push, so the toast got its
  whole delay again. Now `Toastr` keeps the replaced toast's remaining time unless the re-push
  changes `duration`, which refills it in full — to extend a toast, push it again with a new
  `duration`.
- **`remove` is `Toastr`'s `onDismiss` as it stands.** Both take `ToastId` (`string | number`),
  exported from this package and from `@spy4x/preact-ui`. This store's own ids are strings, and a
  number is matched by its string form.
- **`dataE2E` on a message** reaches its entry and `Toastr` renders it on that toast as `data-e2e`,
  so a test can wait for one message.
- **`action` on a message**, a `ToastAction` of `{ label, onAction, dataE2E? }`, reaches its entry
  as the same object, and `Toastr` renders it as a button that runs `onAction` once and dismisses
  the toast: `toast.info({ body: "Note deleted", action: { label: "Undo", onAction: restore } })`.
  Named no `duration`, such a toast stays ten seconds under `Toastr` instead of five. The action's
  own `dataE2E` becomes `data-e2e` on that button:
  `action: { label: "Undo", onAction: restore, dataE2E: "note-undo" }`.
- **`list` appends the newest toast last**, so the documented wiring renders oldest at the top. A
  caller who wants the newest first hands `Toastr` a reversed copy.

An application that renders toasts some other way gets no auto-dismiss from this store, and
schedules its own removals in two lines:

```ts
const id = toast.info({ body: "Saved", duration: 4000 })
setTimeout(() => toast.remove(id), 4000)
```

That is deliberately not an option on the store. A default timer here would be a second clock for
the component to disagree with, which is the pair of defects this replaced: the store's delay never
reached the component under its old name, both clocks ran, and a toast lived whichever was shorter
— so a twenty-second delay was cut to five, and `duration: 0` lost its toast after five. See
[#174](https://github.com/spy4x/preact-components/issues/174) and
[#175](https://github.com/spy4x/preact-components/issues/175).

## `createOnboardingState`, beside `OnboardingChecklist`

`OnboardingChecklist` in `@spy4x/preact-ui` takes plain props and needs nothing from here. Reach
for `createOnboardingState` when the same answers are needed in more than one place, such as a
checklist on the dashboard and a badge in the menu, or by a tour with no checklist. It takes the
steps as a signal of `{ id, done }` (the checklist's own steps fit) and a `dismissed` port with
`read()` and `write(value)`, and gives back:

- `visible`: `true` until `dismiss()`. A checklist whose steps are all done stays visible, so the
  user sees the completion message and presses Finish, which is what calls `dismiss()`.
- `next`: the id of the first step not done, in list order, or `null`. It is the step
  `OnboardingChecklist` marks as current; a test holds the two to that rule.
- `allDone`: `true` when no step is left, which includes an empty list.
- `progress`: `{ done, total }`.
- `dismiss()` and `reset()`: write `true` or `false` through the port and change `visible`.

The port's `read()` is synchronous: an app that keeps the flag on the server loads it before the
store first needs it. The store calls it once, on first use rather than when it is created, so a
store created at module level reads nothing on a server until a render asks for `visible`. Its
`write()` may be either:

- **Synchronous**, such as `localStorage`. The write runs first and `visible` changes after it, so a
  write that throws leaves `visible` as it was, and the error reaches the caller of `dismiss()`.
- **Asynchronous**, such as a request that saves a user setting. `visible` changes at once, so the
  card goes away without waiting for the network. If the promise rejects, the promise that
  `dismiss()` returns rejects with the same error. Catch it and tell the user: a dropped promise is
  an unhandled rejection.

Whatever order the calls come in and their writes end in, once every write has ended `visible`
follows the newest call whose write succeeded, or the stored flag when none did. While writes are
still pending, it follows the newest call that has not failed. So a failed save never leaves the
card hidden with nothing saved, and an older save that fails late never undoes a newer choice.

```tsx
const onboarding = createOnboardingState({ steps, dismissed: settingsPort })

{
  onboarding.visible.value && (
    <OnboardingChecklist
      steps={steps.value}
      onDismiss={() => Promise.resolve(onboarding.dismiss()).catch(showSaveError)}
    />
  )
}
```

## `createInstallPrompt`, beside `InstallPrompt`

`createInstallPrompt(ports)` captures `beforeinstallprompt` (and cancels the browser's own mini
info bar), so `install()` can open the browser's dialog later from a button. Its `mode` is
`prompt` once the event fired, `ios` on an iPhone or iPad, where no browser fires it and the
person installs through Share, then Add to Home Screen, `ios-in-app` in an app's own browser on
iOS (a link opened from Instagram or Gmail), which has no Add to Home Screen, so the person opens
the page in Safari first, `installed` when the app already runs standalone or `appinstalled`
fired, and `unavailable` otherwise. `visible` is `true` for `prompt`, `ios` and `ios-in-app` until `dismiss()` stores the flag through `dismissed`, the same `{ read, write }` port
`createOnboardingState` takes, read once on first use; left out, the flag lives in memory. Call `watch()` early in the
client entry point: the event can fire before the app renders. `isIosDevice(navigator)`,
`isIosInAppBrowser(navigator)` and `isStandalone(navigator, matchMedia)` are the checks it starts
from; `isIosInAppBrowser` is a user-agent guess: an iOS device whose user agent has no `Safari/`
token, or names a known app (Facebook, Instagram, Line, the Google app, WeChat, X, Telegram).
`InstallPrompt` in
`@spy4x/preact-system` draws it.

```ts
const install = createInstallPrompt({
  dismissed: {
    // Storage throws in some private windows and when the person blocks it: guard both calls.
    read: () => {
      try {
        return localStorage.getItem("install-dismissed") === "1"
      } catch {
        return false
      }
    },
    write: (value) => {
      try {
        localStorage.setItem("install-dismissed", value ? "1" : "0")
      } catch {
        // Not kept: the offer stays hidden until the page is loaded again.
      }
    },
  },
})
install.watch()
```

`createStoredInstallPrompt({ key?, storage?, ...ports })` is that store with the port filled in,
for an app that keeps the flag in the browser: one call, no port to write. The flag is the text `1`
under `key`, which defaults to `INSTALL_DISMISSED_KEY` (`install-prompt-dismissed`); any other
stored text counts as not dismissed. `storage` defaults to `localStorage` and takes anything with
`getItem`, `setItem` and `removeItem`. Storage that is missing, blocked or full never throws: a
dismissal it could not keep still hides the offer until the page is loaded again. Pass
`storage: null` on a server, where Deno's `localStorage` is shared by every request.

```ts
export const install = createStoredInstallPrompt()
install.watch()
```

## `usePushSubscription`, beside `PushSettings`

`usePushSubscription(options)` answers "will this device notify me?" and returns the props
`PushSettings` in `@spy4x/preact-system` takes: `status`, `busy`, `failed`, `sent`, `onEnable`,
`onDisable` and, when `sendTest` is given, `onTest`. `createPushSubscription(options)` is the same
store outside a component, with `status`, `busy`, `failed` and `sent` as signals and `refresh()`,
`enable()`, `disable()`, `reset()`, `test()` and `start()`; no action ever rejects, and `onError`
hears what went wrong.

- `status` is `checking` until the browser was read, then `unsupported`, `needs-install` (an
  iPhone or iPad in a browser tab, where push exists only in the home-screen app; told apart with
  `isIosDevice` and `isStandalone`), `unavailable` (`publicKey` is `null` or empty), `blocked`
  (the permission is `denied`), `off` or `on`. A `publicKey` of `undefined` means "still loading"
  and stays `checking`: an app whose request for the key fails must pass `null`, or the block says
  "Checking this device…" for ever.
- **Turning on** asks for permission only then, and only when the browser has not asked before, so
  the prompt never opens on page load. It subscribes with `publicKey` (the server's VAPID public
  key, base64url, decoded here) and passes `subscription.toJSON()` to `save`. When `save` fails,
  it asks the server to forget the endpoint, unsubscribes again and reports `off`, whatever the
  browser then holds, so "Try again" is a press that can work. A subscription left over under
  another key, which the browser refuses to replace by itself, is dropped and made again. A prompt
  the person closes leaves `off` and is not a failure.
- **On each page load** that finds the browser subscribed and allowed, the subscription goes to
  `save` again, because the store cannot ask the server what it holds: this repairs a server that
  lost it and a tab closed between subscribing and saving. One made with another server key is
  replaced first (unsubscribe, `remove` the old endpoint, subscribe, `save`); the push service
  refuses the new key's messages for it. **`save` must be an upsert by endpoint.** If this `save`
  fails the status stays `on`, `onError` hears it with `"refresh"`, and it is tried again the next
  time the page becomes visible.
- **Turning off** calls `remove(endpoint)`, then unsubscribes. A failed `remove` leaves both in
  place. `remove` must succeed for a subscription that is already gone.
- **Sign-out** calls `await push.reset()` before ending the session: it waits for any in-flight
  sync or action, calls `remove` and unsubscribes even when `remove` fails, and clears the store
  and stored owner id. Neither reset nor disable removes another tab's differently owned
  subscription. If sign-out fails to unsubscribe, the store retries the unowned endpoint on
  refresh. A failed cleanup of another person's subscription keeps their owner id for retry.
  An account change during permission or save cancels turn-on.
  `usePushSubscription` returns `PushSettingsState` (no `reset`), so an app
  that signs out creates one store with `createPushSubscription(() => ({ ... }))` (function options
  so `userId` stays current), calls `push.start()` and re-reads with `push.refresh()` whenever the
  signed-in user changes (for example in an `effect`, so a profile that loads after startup still
  reads and repairs the subscription), passes its signals and actions to `PushSettings`, and calls
  `await push.reset()` before ending the session. Pass `userId` (the signed-in person's id, or
  `null` when signed out or while the profile loads — `undefined` turns owner scoping off) so a
  subscription recorded for another person is reported `off` and never saved for the new one. An
  existing browser subscription with no recorded owner shows `off` until the person turns
  notifications on again or signs out with `reset()`. `storage` (defaults to `localStorage`, `null`
  for memory only) and `storageKey` (defaults to `"push-subscription-owner"`) control where that
  owner id is stored across reloads; readable storage is the source of truth across tabs, with
  in-memory fallback only when storage is `null`, unavailable, or throws.
- The permission is read again each time the page becomes visible, so a change made in the
  browser's settings shows when the person comes back. The browser drops the subscription itself
  then, and the store calls `remove` for the endpoint it last saved. That call, like the one after
  a failed `save`, is best effort: its failure goes to `onError` only, and the server still learns
  it from the push service's "gone" answer to its next message.
- The app must register a service worker (`SWUpdater` does). Without one, turning on fails with a
  message, not an endless spinner.
- **The repair runs where the store starts.** `usePushSubscription` makes one store per mount, so
  an app that mounts it only on its settings screen repairs a lost subscription or a changed key
  only when the person opens settings. To repair on every page load, create one store with
  `createPushSubscription` when the app starts, call `start()` there, and draw `PushSettings` from
  it.
- `serviceWorker`, `notification`, `navigator`, `matchMedia` and `visibility` are ports with the
  browser's own as defaults, so a test needs no browser. Nothing is touched before `start()`,
  `refresh()` or an action, so the store can be created on a server.

`save` receives the subscription and `remove` the endpoint; what the app sends to its server, and
how it names the device, is the app's choice.

```tsx
export const push = createPushSubscription(() => ({
  publicKey: config.pushPublicKey ?? null,
  userId: currentUser.value?.id ?? null,
  save: (subscription) => server.savePushSubscription(subscription),
  remove: (endpoint) => server.removePushSubscription(endpoint),
  sendTest: () => server.sendTestPush(),
}))
// Start once, and re-read whenever the signed-in user changes so a profile that loads after
// startup still repairs a lost subscription and reports `on`.
push.start()
effect(() => {
  void currentUser.value?.id
  void push.refresh()
})

async function signOut() {
  await push.reset()
  await server.signOut()
}

function NotificationSettings() {
  return (
    <PushSettings
      status={push.status.value}
      busy={push.busy.value}
      failed={push.failed.value}
      sent={push.sent.value}
      onEnable={push.enable}
      onDisable={push.disable}
      onTest={push.test}
    />
  )
}
```

## `createSettingsStore` and `syncThemeWithSettings`

Settings that follow a person across devices are one versioned record on the server, defined and
checked by `defineSettings` and `saveSettings` from `@spy4x/platform/universal/settings`.
`createSettingsStore(definition, transport)` is the client side of that record. The app hands in
the transport, `load()` and `save({ version, value })`, so HTTP, a WebSocket or anything else
works; when its socket delivers a record another device saved, it calls `apply(record)`.

- `record` is the last record the server confirmed; `value` is that record with every change still
  on its way applied on top, so a UI bound to `value` changes at once.
- Changes go out one at a time, each on the version the answer before it confirmed.
- A save refused as a conflict keeps whichever record has the higher version (the answer or the
  one already held), drops every change still waiting and puts that record in `conflict`, so a UI
  can say "Updated on another device". A save the transport could not deliver is dropped and
  `record` stays as it was.
- When a save fails for any reason other than a conflict (no network, invalid, too large), no
  signal says it failed: `value` goes back and `saving` turns false, just as after a success, so
  the person may not notice. The promise `save()` returns is the only place that says so, so an
  app shows that failure from it, and leaves a conflict to `conflict`:
  `const outcome = await settings.save(patch); if (!outcome.ok && outcome.reason !== "conflict") showError(outcome)`.
- `apply` and `load` ignore a record no newer than the one held, so the echo of a device's own save
  changes nothing. `apply` is also ignored until `load` has finished, including after `reset()`.
  `reset()` is for sign-out: defaults, not loaded, and late answers ignored.

`syncThemeWithSettings(theme, settings, key)` connects a `createThemeStore` to one key of such a
store. The theme keeps its copy in storage, so it paints before sign-in and while offline. After
`load`, a record the server has saved wins and the theme follows every newer one; a record never
saved takes this device's theme; a preference set here is saved. The theme follows the store's
`value`, so a record that arrives while a theme change made here is still waiting never changes it
back. A save that fails offline keeps the theme here and is sent again on the next record the
settings store takes, such as the reload an app runs when its socket reconnects. That resend
replaces any theme another device saved meanwhile, even a later one, without a notice. The retry
lives in memory only, and `reset()` cancels it.

```ts
const settings = createSettingsStore(preferences, { load, save })
const stop = syncThemeWithSettings(theme, settings, `theme`)
socket.on(`settings`, (record) => settings.apply(record))
```

## Notes and sharp edges

- **Importing this package changes nothing globally.** It renders nothing, augments no prototype
  and registers no listener, and `+index.test.ts` is the guard on that. `<For>` and `<Show>` used to
  live here and the module patched `Signal.prototype.map` as a side effect of being imported, which
  reached every consumer of every package that imported this one.
- **`createOnlineStatus` reports what the browser reports, not whether a server answers.**
  `online` is `navigator.onLine`: `false` means the browser knows it has no network, while `true`
  only means it has one, so a failed request is still the app's to notice. Create one store per app
  (`export const connection = createOnlineStatus()`) and call `watch()` in the client entry point:
  it re-reads `navigator.onLine`, then follows the window's `online` and `offline` events. Each
  `watch()` adds its own listeners and returns the function that removes only those, so two
  callers can watch at once. With no `navigator.onLine` to ask, as on the server, `online` is
  `true`. `watch(target)` listens on `target` for that call only, so an app's test passes a fake
  event target and fires `offline` on it to go offline; to reset, it calls the stop function and
  `watch()` again, which re-reads `navigator.onLine`.
- **`useNow` moves at midnight, not every second.** It returns a signal holding the time the clock
  last read, and reads it again at the first instant of each new day in `zone` (the runtime's own
  zone by default) and whenever the page becomes visible again: a browser pauses a background tab's
  timers, and a phone sleeps through midnight. A view that groups by "today" derives the day from it
  (`isoDateInTz(now.value, zone)` from `@spy4x/time/tz`). The timer and the `visibilitychange`
  listener go when the component unmounts. Outside a component, `createNow(options).start()` does
  the same and returns the function that stops it; a test passes a `clock` and `timers` it moves
  itself, and a `visibility` it flips.
- **`useUrlFilters` re-reads the address every time it changes.** A link, a router push, back or
  forward: each one re-reads every parameter into its signal, and a parameter that has left the
  address takes its field back to `initialValue`. It did not always. The URL-to-signals effect was a
  `useSignalEffect` whose body reads no signal, and in `@preact/signals` (2.5.1, and still in
  2.11.2) that is an
  effect with an empty dependency list, so the address was read once at mount and never again: a
  pushed route left the filters showing the previous route's values while the address bar showed the
  new one. The effect is keyed on the router's search string now, and the `popstate` listener that
  used to sit beside it is gone — the router re-renders on `popstate`, `pushState`, `replaceState`
  and `hashchange` by itself, so the listener was a duplicate, and one that read
  `globalThis.location.search` by hand rather than the half of the address its router was
  configured to use.
- **Reading the address never writes to it; a filter changing in the page is the only thing that
  does.** Reading flips `isInitializing`, which re-runs the signals-to-address effect, so the write
  has to be able to tell "the filters moved" from "I have just read them". It compares what the
  filters now imply against what they implied at the last read (`agreed` in the source), not against
  the address. Comparing against the address is nearly right and wrong in one case that matters: an
  address the hook would spell differently — a filter written out at its default (`?page=1`), a
  value a `parser` rejects (`?size=huge`), an empty value (`?status=`) — is not a filter change, and
  treating it as one rewrote the address on arrival. That cost a history entry nobody asked for, so
  Back landed on the address that had just been rewritten and was rewritten again, and on a
  fragment-routed page the rewrite took the route with it. Such an address is now left exactly as it
  arrived; the first real filter change rewrites the query string canonically.
- **A write changes the query string and nothing else.** The path, a parameter belonging to
  something else on the page and the fragment all survive a filter change. The fragment takes one
  extra step to survive, because the router's `navigate` is handed `pathname?search` and a target
  with no `#` resolves to an address with no fragment: the write reads `location.hash` at the moment
  it writes — not at mount, so a page that moves its own route while the card is mounted keeps the
  route it has now — and puts it back with `history.replaceState`, which the router patches in the
  same breath as `pushState`. So the cost stays one history entry per filter change, every listener
  subscribed through the router is told, no `hashchange` is fired, and the page is not scrolled back
  to the anchor. The same step takes off the bare `?` the router leaves when a write empties the
  query string, so a clear ends at `/list` and `/list#section` rather than at `/list?` and
  `/list#section`. `restoredAddress` is that step, and it answers "nothing to do" when the address
  kept a fragment of its own — which is what a router keeping its location in the fragment
  (wouter's `useHashLocation`) does, and handing the fragment to `navigate` instead would have
  landed it percent-encoded inside that router's query string. No browser check reaches that guard,
  because the demo runs one router; `use-url-filters.test.ts` holds it over the address instead.
- **Percent-encoded query values are never double-decoded.** `useUrlFilters` reads the raw query
  string from `router.searchHook(router)` rather than wouter's `useSearchParams()`, whose
  `useSearch()` calls `decodeURI` before `URLSearchParams` parses it. A query such as
  `?q=50%2520off` or `?q=a%2526b` keeps its decoded value (`50%20off`, `a%26b`) across loads,
  reloads and navigation, and unrelated percent-encoded parameters survive filter writes intact.
- **The one case where the fragment is still lost: a router that defers its navigation.** Putting
  the fragment back runs immediately after the router's write, so it depends on that write having
  already happened. A `<Router>` given an `aroundNav` that defers — wouter's own option, and what a
  view transition is configured with — navigates later, and the step finds an address nothing has
  changed yet and does nothing. What a reader sees is the original defect: changing a filter takes
  the fragment out of the address bar, silently. Nothing in this repository configures `aroundNav`,
  so no check covers it.
- **A filter the reader changes before the first read keeps its value.** The address is read in an
  effect, after the first paint, so a field focused the moment it appears — a shortcut that opens a
  search view, say — can take a key press before that read. Overwriting it from the address would
  lose the letter ("hello" arriving as "ello"). So a filter whose signal no longer holds what it
  held at the first render keeps the reader's value, and the hook writes it to the address as an
  ordinary filter change: one history entry, fragment kept. Every other filter still loads from
  the address. `readAddress` is that rule, and the next point is the same rule after the first
  read. Reading the address during the render instead, so the effect had nothing to correct, would
  have meant writing the signals during a render, which this library never does (#300), and a
  signal owned by a parent has already rendered its old value by then.
- **A filter the reader has just changed keeps its value over an older address.** The read runs in
  an effect, a frame behind the render that reported the address, and a changed filter is written a
  frame after the change. Typing fast into a bound field puts a key inside those gaps. A read of an
  address the hook has already written past is skipped, and on any read a filter that no longer
  holds what it held when filters and address last agreed keeps its value and is written as an
  ordinary change. Before, such a read set the field back for 5 to 24 ms after about one key in
  five, and a key pressed in that time was typed onto the older value: "hello" could arrive as
  "helo". Back, forward, a link and a push still win over any filter the reader has not changed
  within the last frame.
- **A link clicked in the same task as a key press wins.** The key press wakes the write for the
  next frame, and by then the link has moved the address. Writing anyway put every filter's old
  value over the link's: a letter typed while `?status=open` was clicked left `?q=x`. A write that
  finds an address someone else moved and the hook has not read yet now waits for that read, which
  loads the link's filters and keeps the typed letter, then writes both: `?status=open&q=x`.
- **Other code that replaces the address straight after the hook's write is not always followed.**
  When it puts back the address the router last reported before the router re-renders, the router
  reports no change and nothing is read, so the filters keep what the hook wrote while the address
  shows the other code's; the next filter change writes as usual.
- **Filters that have not changed never write.** The write decides by comparing the filters with
  what they held at the last read, not with the address the router last reported, which can be a
  frame ahead of that read. The older comparison pushed the address a second time when the address
  changed twice within a frame, and on a page with two `useUrlFilters` the one nobody touched could
  push an older address back over the other one's write. `pages/e2e/signals.spec.ts` holds both
  rules in a browser.
- **One address change costs one history entry**, in either direction, so one press of Back moves
  the reader once. `clearFilters` batches its writes through `clearFilterFields`, so clearing is one
  change rather than one per field. Preact's signals adapter batches writes inside an event handler
  anyway, so a clear driven by a button looks the same either way; the batch is what covers an
  application clearing from a timer or after a request.
- **A typed word is one history entry, not one per letter.** The first letter adds an entry and
  each letter after it replaces that entry while the person keeps typing, so one press of Back
  returns to the filter that was there before the word. Before, every letter added an entry and
  Back took the word apart one letter at a time. A change counts as typing when the focus is in a
  text field (a text `<input>`, a `<textarea>` or an editable element), the hook's last write was
  made with the focus in that same field less than a second ago, and the address is still the one
  that write left. Anything else adds an entry: a filter chosen with a button, a link or a
  checkbox, however quickly it follows the last one; the first letter after a pause of a second;
  the first letter in another field; and the first letter after Back, Forward or a link moved the
  address, so the entry the reader returned to is never overwritten. `pages/e2e/signals.spec.ts`
  holds each of these in a browser.
- **Chromium ignores `pushState` and `replaceState` past 200 calls in 10 seconds on one page.**
  Each letter typed into a bound field costs one of them, and a second when the address has a
  fragment to put back, so a browser test that types into a filter field fast or many times on one
  page can run past the limit. The filters and the list they drive still follow the field, but
  the address stops moving, and a test that asserts the address fails for no fault of the app.
  Use `fill` (one `input` event, one write) where the letters do not matter, open a fresh page
  every few runs as `pages/e2e/signals.spec.ts` does, or assert on what the filters drive.
- **A `number | null` filter needs a `parser`.** Without one, only a field whose `initialValue` is
  a number is parsed with `parseInt`; any other, one that starts as `null` included, gets the
  parameter as a string, so `?category=5` gives `"5"` and `category === row.categoryId` is never true.
  `parser: (value) => /^\d+$/.test(value) ? Number(value) : null` reads it. A parser is called
  only with a parameter the address has; an absent one means `initialValue`.
- **`useUrlFilters` needs a DOM and a wouter router**, so what can be tested here is what it does to
  a query string: `resolveFilterValue`, `shouldPersistFilter`, and the address rules in
  `use-url-filters-internals.ts`, which is not an entry point (`filterWrite`, `filterSearch`,
  `readAddress`, `restoredAddress` and `clearFilterFields`) — which between them hold the rules for
  dropping a default, carrying a parameter the filters do not own, answering with the same string
  when nothing changed, keeping a value the reader changed before the first read, putting a fragment
  back on the address a write left behind, and clearing as one change.
  The binding itself is an effect, and no
  test in this repository runs one: it is proven in a real browser by `pages/checks/signals.ts`,
  which drives a demo on the Pages host and asserts the filters change from one value to another as
  the address changes — including the history entry each change costs, an address the hook would
  spell differently, a parameter belonging to something else on the page, a field with a custom
  `parser`, the fragment surviving both a filter set and a clear with no `hashchange` fired, and a
  letter typed into a field focused on mount before the first read.
- **`createThemeStore` reads nothing until `attach()`.** Creating the store touches neither
  `localStorage` nor `matchMedia`, so a module-level `createThemeStore()` is inert on a server —
  which matters on Deno, where `localStorage` is a real file shared by every request the process
  serves. `attach()` loads the stored preference (once, on the first attach), reads the OS
  preference, starts watching it and applies the theme; until then `preference` is `"system"` and
  `system` is light. `set()` is the other caller-initiated read: it persists through the storage
  port, and a storage that refuses the write — a browser in private mode throws on `setItem` — is
  ignored rather than allowed to throw out of the click handler.
- **`cycle()` is the three-step order for a theme button; `toggle()` only flips.** `toggle()` swaps
  light and dark and never returns to `"system"`. `cycle()` goes from `"system"` to the opposite of
  the OS theme, from an explicit theme that differs from the OS to the OS theme, and from one that
  matches the OS back to `"system"`: a dark device goes system → light → dark → system, a light one
  system → dark → light → system. Each step reads the OS theme at the moment of the call, so a
  device that changes theme between clicks still gets a defined next step, and every step persists
  through `set()`.
- **`themeBootstrapScript` paints the store's theme before the bundle runs.** It returns the source
  of an inline `<head>` script that reads the same storage key, accepts the same values, resolves
  `"system"` through the same media query, toggles the same `dark` class and sets the same
  `color-scheme` on `<html>` as an attached `createThemeStore`, so a reader who chose dark sees no
  light flash first. Pass both the same `storageKey`, `systemQuery` and `defaultPreference`.
  `color-scheme` is what the browser paints its blank first frame, scrollbars and native controls
  from before the stylesheet loads, so an app needs only
  `<meta name="color-scheme" content="light dark">` and this script in `<head>`, and no
  `:root { color-scheme }` rule of its own. Put the script before the stylesheet link, so a slow
  stylesheet does not hold it back. A custom `apply` passed to the
  store replaces both writes and has to set `color-scheme` itself. The script never writes storage and never
  throws; its options are written in as escaped string literals. A page that never attaches a store
  (a server-rendered embed with no islands) passes `followSystem: true`: the script then also
  listens for OS changes and repaints while the stored preference, read again on each change, is
  `"system"`. The script's first statement removes `THEME_AUTO_ATTRIBUTE` (`data-theme-auto`)
  from `<html>`, and the store's default `apply` removes it too: a page renders that marker so it is
  dark on a dark system when no script runs (`@spy4x/preact-theme`'s README, "Dark mode without
  JavaScript"), and once one runs the stored preference decides alone.
- **`as` assertions.** The package uses a handful, and only one is unavoidable: the spread of
  `extraOps`/`selectors` onto the base store in `build-model-store.ts`, where TypeScript cannot verify
  a spread of `Extra | undefined` against a generic `Extra`. The rest are local narrowing inside one
  function, each next to the check that justifies it — `resolveFilterValue` and the `filters` map
  in `useUrlFilters` where a generic `T` loses its key mapping. To audit them:

  ```bash
  grep -n " as " signals/*.ts | grep -v "\.test\." | grep -v "as const"
  ```
- **A reused toast id replaces that toast** where it stands; it does not append a second entry a
  `remove(id)` could not tell apart. There is no timer to cancel with it — the store holds no
  timers at all, which the section above explains.
- **Input a schema rejects settles the slot even while a write is outstanding.** An `update(id, …)`
  whose payload does not validate never reaches the network, so it takes no place in the row's
  request sequence: it files the validation error in that row's slot and lowers `inProgress` there,
  which is how the message reaches the form. A write for the same row that is still on the wire
  settles the slot again when its own answer lands. `create` does the same to the create slot, which
  another create may still be holding.
- **A request `reset()` leaves behind can no longer change anything.** `reset()` is what an
  application calls when somebody signs out. It raises a generation number that every operation
  reads when it issues its request and compares when the answer comes back, so an answer belonging
  to the session that ended writes nothing into the one that followed: not the list, not an
  operation slot, not a notification. It does not matter how many resets have happened in between,
  or whether the id it names still exists. The caller is still told the truth about its own
  request — `await store.update(…)` resolves with the row the server returned, or with the failure
  it returned, exactly as it would have — so a form waiting on that promise can stop waiting and
  say what happened; it is only the shared store that stays out of it.

  This used to be the other way round for the list. The per-row counters already refused to let an
  older answer settle a newer request's slot, but nothing stopped that answer replacing the row in
  the freshly loaded list. Where row ids are unique across the whole table that was a briefly stale
  name; where they restart per tenant it put one tenant's row under an id naming a different one,
  and a save from the editor made it permanent. #181 closed it. `buildModelStore across a reset` in
  the test file is the set of tests that pins the rule, and the generated cases reset the store
  mid-run and check the whole store against a model of it.

  The rule is about the request's own session, so a request issued _during_ a reset — from inside
  `onReset`, or by an effect reacting to the list being cleared — belongs to the **new** session and
  its answer is applied normally. The generation rises at the start of `reset()`, before the
  slices are cleared and before `onReset` runs, which is also why a cleanup that throws partway
  through a reset still leaves the old session's requests disowned.

  **It covers requests, not remote events, and closing that gap is your job.** An event delivered
  through `onWs` after a reset is applied to whichever session the store has when the call is made,
  even when the server sent it for the session that ended. `applyRemote` runs synchronously inside
  the call, so the store has no in-flight window of its own to judge, and an event carries nothing
  saying which session it was sent for — only the application knows, because only the application
  owns the subscription. So the rule is yours to hold: **tear the subscription down before you
  reset.** That one is a requirement. Re-attaching after the next session's list has loaded is a
  preference, and the difference between the two is set out below.

  ```ts
  /** The live subscription, held where both halves of the session can reach it. */
  let feed: { close: () => void } | null = null

  async function signOut(): Promise<void> {
    // Close first, reset second. A frame already on its way is applied to whichever session the
    // store has when it arrives, and you do not control when that is.
    feed?.close()
    feed = null
    store.reset()
  }

  async function signIn(): Promise<void> {
    // Load first, attach second. Either order ends with the same list; this one cannot show a row
    // and then take it away again.
    await loadList()
    feed = openFeed((items, event) => store.onWs(items, event))
  }
  ```

  **Why closing first is a requirement.** Once `reset()` has run, a frame the old session's
  subscription is still delivering is applied to the store the next session will use, and where it
  lands depends on timing you have no say in. Arriving before the new list, a `"created"` frame
  appends the old session's row and a `"list"` frame fills the whole list with the old session's
  rows — one tenant's data on screen in another tenant's session until the new list replaces it.
  Arriving after the new list, an `"updated"` or `"deleted"` frame changes the new session's row
  under the same id and nothing replaces it at all. Closing before the reset is the only point in
  the sequence you control, which is what makes it the rule. Three tests hold it, one for the frame
  arriving at each of those moments: `closes the feed before resetting, so a frame arriving
  mid-sign-out is dropped`, `shows the old session's rows when the reset happens before the close`,
  and `lets the old session's event overwrite the new session's row when the feed is not closed`.

  **Why the attach order is only a preference.** Both orders end with the same list, so neither is
  safer than the other, and this is an equivalence rather than a rule. Attach first and a frame
  arriving before the list is either discarded — an `"updated"` or `"deleted"` one is folded into an
  empty list — or applied and then thrown away by the `"list"` event, which replaces the list
  outright; a `"created"` one is the case where a row appears and then vanishes. Load first and that
  frame simply never reaches you. So the only thing separating them is that flicker, and loading
  first is the simpler order rather than the correct one.
  `reaches the same list whether the feed is attached before or after the list loads` holds both
  halves of that: the transient row under the early attach, and the two lists being equal at
  the end.

  Either way a frame sent in the window is lost, so an application that cannot afford to miss one
  loads again after attaching, or lets the feed's own `"list"` event resynchronise the collection.

  A stamped event port was considered instead of all of this, so the store could compare an event
  against its generation the way it compares a request. It was left out: every application would
  have to carry the stamp through its feed for a failure any of them can prevent with one line in
  the right place, and the store would have to hold a wider contract for it. Say so here rather than
  widening it.

  A domain operation added through `extraOps` does not inherit the rule — the store cannot see
  inside it — and the extension points above say how one holds it.

## Tests

```bash
deno test signals/          # from the repository root
```

Every module has a colocated test except `types.ts`, which is types and enums only; the barrel's
own test is about what importing it does to the process rather than about an export of its own.
The model store is exercised against a fake `fetch`. The toast store is exercised against a fake
clock that replaces `setTimeout` for the whole process, which is how "this store schedules nothing"
is asserted against a clock that has really moved rather than against an injected port the store
could have gone around. No network, no timers left running. The ordering rules above are tested
with a second fake `fetch` that holds every request open until the test answers it, so two writes
to one row can be put in flight and answered in the other order. `useUrlFilters` is the one
exception: it needs a DOM and a router, so only its pure coercion helpers are covered here and its
binding to the address bar is covered in a real browser, by `pages/checks/signals.ts` and
`pages/e2e/signals.spec.ts` — run with
`deno task --cwd pages build` and `deno task --cwd pages verify`. `useNow` is split the same way:
`now.test.ts` drives `createNow` with a fake clock, fake timers and a fake page, and the effect that
starts it on mount and stops it on unmount is checked in the browser by the same file.

The model store has a second file, `build-model-store.generated.test.ts`. The named tests fix one
arrangement each and hold everything else still — three small row ids, two requests, a handful of
statuses, a list of one or two rows — and a rule that reads an axis none of them varies cannot fail
when it breaks. That is not hypothetical: a freshness check comparing the wrong column and a request
counter shared by every row both survived a green suite here. The generated file varies those axes
instead, from a fixed seed, and checks the store against a model of the rules after every step. It
covers what no finite set of fixtures can — row identity, how many rows are in flight, how long the
list is, which status came back, whether the store was reset between a request and its answer, and
whether somebody else changed the row through the feed while that request was outstanding —
and its own header says what it does not cover, how many of its cases reach each of those shapes,
and how to reproduce a failure from the number it prints. It is not a description of the store: read
the named tests for that.

## Translations

Nothing here renders, so the stores take the app's translator as an option instead of reading
`I18nContext`. `createToastStore({ translator })` titles each kind from `Toast.info`,
`Toast.success`, `Toast.error` and `Toast.warning` in this package's catalog,
`@spy4x/preact-signals/i18n/<language>`, in `ar`, `de`, `en`, `es`, `pt-BR` and `ru`. Each language
subpath, `./i18n/de` and the rest, has one `default` export: that language's catalog. An app whose
language can change after the store is made passes a function instead,
`translator: () => current`, and each toast takes the language in use when it is shown.

`buildModelStore({ model: "note", translator })` takes each toast from the app's own catalog, one
full message per model and event: `note.created`, `note.createFailed` and the rest of
`ModelStoreMessages`' fields, with `{issue}` in `note.malformedUpdate` and `{detail}` in
`note.malformedResponse`. A lost connection without `note.connectionFailed` takes
`ModelStore.connectionFailed` from this package's catalog. A translation is then a whole sentence,
never "{model}" glued into one. An event the app's catalog lacks keeps its English default, and
`messages` still wins over the catalog. The model store looks every key up when it is built: the
translator's `onMissing` fires then for each key the catalog lacks, and the messages stay in that
language. The `malformedUpdate` and `malformedResponse` messages are filled in again each time
their toast shows, so `onMissing` can fire again for those two keys. To switch language, build the
model stores again with the new translator. Without a translator both stores use their English
defaults.
