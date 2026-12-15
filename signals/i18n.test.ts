import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type Type, type } from "arktype"
import { createTranslator, type Translator } from "@spy4x/platform/universal/i18n"
import { buildModelStore, type ModelStoreMessages } from "./build-model-store.ts"
import signalsDe from "./i18n/de.ts"
import signalsEn from "./i18n/en.ts"
import { createToastStore } from "./toast.ts"
import { RemoteEvent, type ToastMessage } from "./types.ts"

/** An app's own catalog: one full message per model and event. */
const appEn = {
  "note.created": "Note created",
  "note.malformedUpdate": "A note update could not be read: {issue}",
  "note.malformedResponse": "Unexpected note response: {detail}",
}
const appDe = {
  "note.created": "Notiz angelegt",
  "note.malformedUpdate": "Eine Notiz-Änderung war nicht lesbar: {issue}",
  "note.malformedResponse": "Unerwartete Notiz-Antwort: {detail}",
}

const GERMAN = createTranslator({
  language: "de",
  catalogs: [{ source: signalsEn, translation: signalsDe }, { source: appEn, translation: appDe }],
})

const rowSchema = type({ id: "number", name: "string", deletedAt: "null" })

interface NoteStoreOptions {
  translator?: Translator<string>
  messages?: Partial<ModelStoreMessages>
  fetch?: typeof fetch
  fullSchema?: Type<typeof rowSchema.infer>
}

function noteStore(messages: ToastMessage[], options: NoteStoreOptions = {}) {
  const record = (message: ToastMessage) => messages.push(message)
  const created = { id: 1, name: "A", deletedAt: null }
  return buildModelStore({
    model: "note",
    endpoint: "/api/notes",
    schemas: {
      full: options.fullSchema ?? rowSchema,
      create: type({ name: "string" }),
      update: type({ name: "string" }),
    },
    fetch: options.fetch ??
      ((() => Promise.resolve(Response.json(created, { status: 201 }))) as typeof fetch),
    toast: { success: record, error: record },
    translator: options.translator,
    messages: options.messages,
  })
}

describe("the signals words under a translator", () => {
  it("title a toast from the catalog, unless the app names the title", () => {
    const german = createToastStore({ translator: GERMAN, titles: { warning: "Achtung" } })
    german.error({ body: "x" })
    german.warning({ body: "x" })
    const english = createToastStore()
    english.error({ body: "x" })
    expect(german.list.value.map((entry) => entry.title)).toEqual(["Fehler", "Achtung"])
    expect(english.list.value[0].title).toBe("Error")
  })

  it("title each toast in the language in use when it is shown", () => {
    let current: Translator<string> | undefined = undefined
    const store = createToastStore({ translator: () => current })
    store.error({ body: "x" })
    current = GERMAN
    store.error({ body: "x" })
    expect(store.list.value.map((entry) => entry.title)).toEqual(["Error", "Fehler"])
  })

  it("send the app's full message for the model and event", async () => {
    const messages: ToastMessage[] = []
    const store = noteStore(messages, { translator: GERMAN })
    await store.create({ name: "A" })
    expect(messages[0].body).toBe("Notiz angelegt")
  })

  it("keep the English default for an event the catalogs lack", async () => {
    const messages: ToastMessage[] = []
    const store = noteStore(messages, { translator: GERMAN })
    await store.update(1, { name: "B" })
    expect(messages[0].body).toBe("note was updated")
  })

  it("fill a malformed update's issue into the app's message", async () => {
    const messages: ToastMessage[] = []
    const store = noteStore(messages, { translator: GERMAN })
    await store.onWs([{ id: "one", name: "A", deletedAt: null }], RemoteEvent.CREATED)
    expect(messages[0].body).toMatch(/^Eine Notiz-Änderung war nicht lesbar: id must be a number/)
  })

  it("fill ModelStore.unknownIssue into a malformed update with no issue message", async () => {
    const silentReject = rowSchema.narrow((_row, ctx) => ctx.reject({ message: "" }))
    const appOnlyGerman = createTranslator({
      language: "de",
      catalogs: [{ source: appEn, translation: appDe }],
    })

    const germanMessages: ToastMessage[] = []
    const germanStore = noteStore(germanMessages, { translator: GERMAN, fullSchema: silentReject })
    await germanStore.onWs([{ id: 1, name: "A", deletedAt: null }], RemoteEvent.CREATED)
    expect(germanMessages[0].body).toBe(
      "Eine Notiz-Änderung war nicht lesbar: unbekanntes Problem",
    )

    const fallbackMessages: ToastMessage[] = []
    const fallbackStore = noteStore(fallbackMessages, {
      translator: appOnlyGerman,
      fullSchema: silentReject,
    })
    await fallbackStore.onWs([{ id: 1, name: "A", deletedAt: null }], RemoteEvent.CREATED)
    expect(fallbackMessages[0].body).toBe(
      "Eine Notiz-Änderung war nicht lesbar: unknown issue",
    )
  })

  it("fill a malformed response's detail into the app's message", async () => {
    const messages: ToastMessage[] = []
    const store = noteStore(messages, {
      translator: GERMAN,
      fetch: (() =>
        Promise.resolve(
          Response.json({ id: "one", name: "A", deletedAt: null }, { status: 201 }),
        )) as typeof fetch,
    })
    await store.create({ name: "A" })
    expect(messages[0].body).toMatch(/^Unerwartete Notiz-Antwort: id must be a number/)
  })

  it("let a caller's message override the catalog", async () => {
    const messages: ToastMessage[] = []
    const store = noteStore(messages, {
      translator: GERMAN,
      messages: { created: () => "Notiz gespeichert" },
    })
    await store.create({ name: "A" })
    expect(messages[0].body).toBe("Notiz gespeichert")
  })

  it("say a lost connection in the package catalog's language, unless the app names it", async () => {
    const rejecting = (() => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch

    const packageStore = noteStore([], { translator: GERMAN, fetch: rejecting })
    const packageResult = await packageStore.create({ name: "A" })
    expect(packageResult.error?.message).toBe(signalsDe["ModelStore.connectionFailed"])

    const appGerman = createTranslator({
      language: "de",
      catalogs: [
        { source: signalsEn, translation: signalsDe },
        {
          source: { "note.connectionFailed": "Note not saved: offline" },
          translation: { "note.connectionFailed": "Notiz nicht gespeichert: offline" },
        },
      ],
    })
    const appStore = noteStore([], { translator: appGerman, fetch: rejecting })
    const appResult = await appStore.create({ name: "A" })
    expect(appResult.error?.message).toBe("Notiz nicht gespeichert: offline")
  })

  it("keep every English default without a translator", async () => {
    const messages: ToastMessage[] = []
    const store = noteStore(messages)
    await store.create({ name: "A" })
    expect(messages[0].body).toBe("note was created")
  })
})
