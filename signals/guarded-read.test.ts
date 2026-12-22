import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createListState, createReadGuard } from "./guarded-read.ts"

interface Filter {
  search: string
}

/** A `load` port whose answers the test settles by hand, one deferred promise per call. */
function deferredLoads() {
  const calls: PromiseWithResolvers<string[]>[] = []
  const load = (_filter: Filter) => {
    const call = Promise.withResolvers<string[]>()
    calls.push(call)
    return call.promise
  }
  return { calls, load }
}

describe("createReadGuard", () => {
  it("keeps a single read current, even after an await", async () => {
    const isCurrent = createReadGuard().start()
    expect(isCurrent()).toBe(true)
    await Promise.resolve()
    expect(isCurrent()).toBe(true)
  })

  it("makes an older read stale once a newer one starts", () => {
    const guard = createReadGuard()
    const first = guard.start()
    const second = guard.start()
    expect(first()).toBe(false)
    expect(second()).toBe(true)
  })

  it("keeps two guards independent of each other", () => {
    const one = createReadGuard()
    const other = createReadGuard()
    const read = one.start()
    other.start()
    expect(read()).toBe(true)
  })
})

describe("createListState", () => {
  it("starts with no filter, no list, nothing pending and no error", () => {
    const store = createListState(deferredLoads().load)
    expect(store.state.value).toEqual({ filter: null, list: null, pending: false, error: null })
  })

  it("marks the read pending at once, keeping the previous list and clearing the previous error", async () => {
    const { calls, load } = deferredLoads()
    const store = createListState(load)
    const loaded = store.load({ search: "a" })
    calls[0].resolve(["ann"])
    await loaded
    const failed = store.load({ search: "b" })
    calls[1].reject(new Error("old failure"))
    await failed

    const next = { search: "c" }
    store.load(next)
    expect(store.state.value).toEqual({ filter: next, list: ["ann"], pending: true, error: null })
  })

  it("applies the newest read's answer", async () => {
    const { calls, load } = deferredLoads()
    const store = createListState(load)
    const filter = { search: "a" }
    const done = store.load(filter)
    calls[0].resolve(["ann"])
    await done
    expect(store.state.value).toEqual({ filter, list: ["ann"], pending: false, error: null })
  })

  it("drops an older answer that lands before or after the newer one", async () => {
    const { calls, load } = deferredLoads()
    const store = createListState(load)
    const older = { search: "a" }
    const newer = { search: "b" }
    const olderDone = store.load(older)
    const newerDone = store.load(newer)

    calls[0].resolve(["old"])
    await olderDone
    expect(store.state.value).toEqual({ filter: newer, list: null, pending: true, error: null })

    calls[1].resolve(["new"])
    await newerDone
    const slowDone = store.load({ search: "c" })
    const latest = { search: "d" }
    const latestDone = store.load(latest)
    calls[3].resolve(["latest"])
    await latestDone
    calls[2].resolve(["slow"])
    await slowDone
    expect(store.state.value).toEqual({
      filter: latest,
      list: ["latest"],
      pending: false,
      error: null,
    })
  })

  it("drops an older failure that lands after a newer read started", async () => {
    const { calls, load } = deferredLoads()
    const store = createListState(load)
    const newer = { search: "b" }
    const olderDone = store.load({ search: "a" })
    store.load(newer)
    calls[0].reject(new Error("old failure"))
    await olderDone
    expect(store.state.value).toEqual({ filter: newer, list: null, pending: true, error: null })
  })

  it("keeps the previous list and current filter when the newest read fails", async () => {
    const { calls, load } = deferredLoads()
    const store = createListState(load)
    const first = store.load({ search: "a" })
    calls[0].resolve(["ann"])
    await first

    const filter = { search: "b" }
    const second = store.load(filter)
    calls[1].reject(new Error("boom"))
    await second
    expect(store.state.value).toEqual({ filter, list: ["ann"], pending: false, error: "boom" })
  })

  it("reports a thrown non-Error as its string", async () => {
    const { calls, load } = deferredLoads()
    const store = createListState(load)
    const done = store.load({ search: "a" })
    calls[0].reject("nope")
    await done
    expect(store.state.value.error).toBe("nope")
  })

  it("treats a load that throws synchronously as a failed read and still resolves", async () => {
    const store = createListState<Filter, string[]>(() => {
      throw new Error("boom")
    })
    const filter = { search: "a" }
    await store.load(filter)
    expect(store.state.value).toEqual({ filter, list: null, pending: false, error: "boom" })
  })

  it("applies only the second answer when the same filter object is loaded twice", async () => {
    const { calls, load } = deferredLoads()
    const store = createListState(load)
    const filter = { search: "a" }
    const firstDone = store.load(filter)
    const secondDone = store.load(filter)

    calls[0].resolve(["first"])
    await firstDone
    expect(store.state.value).toEqual({ filter, list: null, pending: true, error: null })

    calls[1].resolve(["second"])
    await secondDone
    expect(store.state.value).toEqual({ filter, list: ["second"], pending: false, error: null })
  })
})
