import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  createLeafletMap,
  DEFAULT_STATUS_LABELS,
  leafletFromImport,
  type LeafletModule,
  MARKER_DOT_CLASSES,
  markerName,
  mountLeafletMap,
  type MountOptions,
  STATUS_WRAPPER_CLASS,
} from "./leaflet-map.ts"
import type { MapMarkerStatus } from "./types.ts"

/**
 * Most of `leaflet-map.ts` needs `document`, which this repository's test runner does not provide —
 * every suite `deno task test` runs renders to a string, never a DOM (see `AGENTS.md`). What that
 * part builds is proven in `pages/checks/map.ts`, in a real browser. This file covers what does not
 * need a DOM: the status → class lookup, the dot's own utility classes — both `leaflet-map.ts`'s
 * marker icon and `marker-list.tsx`'s list row read from them — and `mountLeafletMap`'s failure path,
 * which is deliberately the one part of this module's imperative half that a fake `load` can drive
 * with no browser at all, since it returns before touching `document`.
 */
describe("STATUS_WRAPPER_CLASS", () => {
  it("names a wrapper class for every MapMarkerStatus", () => {
    const statuses: MapMarkerStatus[] = ["on", "off", "unknown"]
    for (const status of statuses) {
      expect(STATUS_WRAPPER_CLASS[status]).toBe(`status-${status}`)
    }
  })

  it("matches the status classes theme/preset.css defines", async () => {
    const preset = await Deno.readTextFile(new URL("../theme/preset.css", import.meta.url))
    for (const className of Object.values(STATUS_WRAPPER_CLASS)) {
      expect(preset, `.${className} is not defined in theme/preset.css`).toContain(`.${className} `)
    }
  })
})

describe("markerName", () => {
  it("names a pin by its label and its status word, unknown when it has none", () => {
    const base = { id: "a", lat: 0, lng: 0, label: "London depot" }
    expect(markerName({ ...base, status: "on" }, DEFAULT_STATUS_LABELS)).toBe("London depot, on")
    expect(markerName({ ...base, status: "off" }, DEFAULT_STATUS_LABELS)).toBe("London depot, off")
    expect(markerName(base, DEFAULT_STATUS_LABELS)).toBe("London depot, status unknown")
    expect(markerName(base, { ...DEFAULT_STATUS_LABELS, unknown: "?" })).toBe("London depot, ?")
  })
})

describe("MARKER_DOT_CLASSES", () => {
  it("carries the theme's map-marker class", () => {
    expect(MARKER_DOT_CLASSES.split(" ")).toContain("map-marker")
  })

  it("gives the dot a shape theme/preset.css does not: map-marker alone sets no size or radius", () => {
    expect(MARKER_DOT_CLASSES).toContain("rounded-full")
    expect(MARKER_DOT_CLASSES).toContain("size-4")
  })
})

/** A minimal stand-in for the real `leaflet` module — just enough of its surface for
 * `mountLeafletMap`'s tests below, which only ever need to know whether `L.map` was reached, never
 * to build a real map. Cast rather than genuinely typed as `LeafletModule`, the same way a fake
 * `container` is: this file has no `document`, so nothing past `L.map` itself could work anyway
 * (see this file's own doc). */
function fakeLeafletModule(map: (...args: unknown[]) => unknown): LeafletModule {
  return { map } as unknown as LeafletModule
}

describe("leafletFromImport", () => {
  it("returns the namespace when the import resolved to it", () => {
    const namespace = { map: () => {} } as unknown as LeafletModule
    expect(leafletFromImport(namespace)).toBe(namespace)
  })

  it("unwraps the namespace when the import resolved to { default: L }", () => {
    const namespace = { map: () => {} } as unknown as LeafletModule
    expect(leafletFromImport({ default: namespace })).toBe(namespace)
  })

  it("throws a named error when the import resolved to neither shape", () => {
    const shape = /neither the Leaflet namespace nor \{ default: Leaflet \}/
    expect(() => leafletFromImport({} as unknown as LeafletModule)).toThrow(shape)
    expect(() => leafletFromImport({ default: {} } as unknown as { default: LeafletModule }))
      .toThrow(shape)
  })
})

/** The arguments every test below shares; each test overrides only what it is about. `container`
 * is never touched on the paths these tests drive — `createLeafletMap`, the one call that would
 * touch it, either never runs or runs against a fake `L.map`. */
const BASE: Omit<MountOptions, "load" | "onLoadError" | "isCancelled"> = {
  container: {} as HTMLElement,
  tileUrl: "https://tiles.example.com/{z}/{x}/{y}.png",
  center: { lat: 0, lng: 0 },
  zoom: 3,
  zoomLabels: { zoomInLabel: "Zoom in", zoomOutLabel: "Zoom out" },
}

describe("mountLeafletMap", () => {
  it("reports a failed load through onLoadError instead of throwing", async () => {
    const error = new Error("network blip")
    const errors: unknown[] = []

    const handle = await mountLeafletMap({
      ...BASE,
      load: () => Promise.reject(error),
      onLoadError: (reportedError) => errors.push(reportedError),
      isCancelled: () => false,
    })

    expect(handle).toBeUndefined()
    expect(errors).toEqual([error])
  })

  it("calls onLoadError exactly once for one failed load", async () => {
    const errors: unknown[] = []

    await mountLeafletMap({
      ...BASE,
      load: () => Promise.reject(new Error("fails once")),
      onLoadError: (reportedError) => errors.push(reportedError),
      isCancelled: () => false,
    })

    expect(errors.length).toBe(1)
  })

  it("never calls L.map once the caller has already cancelled, even though load succeeded", async () => {
    // The regression this guards: an earlier version built the map first and only checked
    // cancellation in the caller's own .then(), so a component that unmounted while load() was
    // still in flight still got a complete map built into its detached container, then immediately
    // torn down. Checking before L.map runs is what actually skips that work.
    const mapCalls: unknown[] = []
    const L = fakeLeafletModule((...args) => {
      mapCalls.push(args)
      return { setView() {}, remove() {} }
    })

    const handle = await mountLeafletMap({
      ...BASE,
      load: () => Promise.resolve(L),
      onLoadError: () => {
        throw new Error("onLoadError must not be called for a load that succeeded")
      },
      // Already cancelled by the time load() resolves — the exact shape of a component that
      // unmounted while the dynamic import was still in flight.
      isCancelled: () => true,
    })

    expect(handle).toBeUndefined()
    expect(mapCalls.length).toBe(0)
  })

  it("does not call onLoadError for a load that rejects after the caller has cancelled", async () => {
    const errors: unknown[] = []

    const handle = await mountLeafletMap({
      ...BASE,
      load: () => Promise.reject(new Error("rejects after unmount")),
      onLoadError: (reportedError) => errors.push(reportedError),
      isCancelled: () => true,
    })

    expect(handle).toBeUndefined()
    expect(errors).toEqual([])
  })

  it("reports a throw from building the map through onLoadError, not as a rejected promise", async () => {
    const thrown = new Error("L.map threw")
    const errors: unknown[] = []
    const L = fakeLeafletModule(() => {
      throw thrown
    })

    const handle = await mountLeafletMap({
      ...BASE,
      load: () => Promise.resolve(L),
      onLoadError: (reportedError) => errors.push(reportedError),
      isCancelled: () => false,
    })

    expect(handle).toBeUndefined()
    expect(errors).toEqual([thrown])
  })
})

interface FakeLeafletCalls {
  invalidateSize: number
  remove: number
}

function fakeLeafletForCreate(options?: { layerGroupThrows?: Error }): {
  L: LeafletModule
  calls: FakeLeafletCalls
} {
  const calls: FakeLeafletCalls = { invalidateSize: 0, remove: 0 }
  const map = {
    invalidateSize() {
      calls.invalidateSize++
    },
    setView() {},
    remove() {
      calls.remove++
    },
  }
  const addable = { addTo: () => map }
  const L = {
    map: () => map,
    control: { zoom: () => addable },
    tileLayer: () => addable,
    layerGroup: () => {
      if (options?.layerGroupThrows) throw options.layerGroupThrows
      return { addTo: () => ({}) }
    },
  } as unknown as LeafletModule
  return { L, calls }
}

interface FakeObserverRecord {
  observed: Element[]
  disconnected: number
  trigger: () => void
}

async function withResizeObserver(
  replacement: typeof ResizeObserver | undefined,
  run: () => void | Promise<void>,
): Promise<void> {
  const original = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver")
  Object.defineProperty(globalThis, "ResizeObserver", {
    value: replacement,
    configurable: true,
    writable: true,
  })
  try {
    await run()
  } finally {
    if (original) Object.defineProperty(globalThis, "ResizeObserver", original)
    else delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver
  }
}

function makeFakeResizeObserver(): {
  ResizeObserverStub: typeof ResizeObserver
  records: FakeObserverRecord[]
} {
  const records: FakeObserverRecord[] = []
  const ResizeObserverStub = class {
    #callback: ResizeObserverCallback
    #record: FakeObserverRecord
    constructor(callback: ResizeObserverCallback) {
      this.#callback = callback
      this.#record = {
        observed: [],
        disconnected: 0,
        trigger: () => this.#callback([], this as unknown as ResizeObserver),
      }
      records.push(this.#record)
    }
    observe(target: Element) {
      this.#record.observed.push(target)
    }
    unobserve() {}
    disconnect() {
      this.#record.disconnected++
    }
  } as unknown as typeof ResizeObserver
  return { ResizeObserverStub, records }
}

describe("createLeafletMap resize observer", () => {
  it("observes the container and calls map.invalidateSize when resized with positive dimensions", async () => {
    const { L, calls } = fakeLeafletForCreate()
    const { ResizeObserverStub, records } = makeFakeResizeObserver()
    const container = { clientWidth: 600, clientHeight: 320 } as HTMLElement

    await withResizeObserver(ResizeObserverStub, () => {
      const handle = createLeafletMap(
        L,
        container,
        BASE.tileUrl,
        BASE.center,
        BASE.zoom,
        BASE.zoomLabels,
      )
      expect(records.length).toBe(1)
      expect(records[0].observed).toEqual([container])

      records[0].trigger()
      expect(calls.invalidateSize).toBe(1)

      records[0].trigger()
      expect(calls.invalidateSize).toBe(2)

      handle.remove()
    })
  })

  it("skips invalidateSize when width or height is zero, then calls it once both are positive", async () => {
    const { L, calls } = fakeLeafletForCreate()
    const { ResizeObserverStub, records } = makeFakeResizeObserver()
    const size = { clientWidth: 0, clientHeight: 0 }
    const container = size as unknown as HTMLElement

    await withResizeObserver(ResizeObserverStub, () => {
      const handle = createLeafletMap(
        L,
        container,
        BASE.tileUrl,
        BASE.center,
        BASE.zoom,
        BASE.zoomLabels,
      )
      expect(records.length).toBe(1)

      records[0].trigger()
      expect(calls.invalidateSize).toBe(0)

      size.clientWidth = 600
      size.clientHeight = 0
      records[0].trigger()
      expect(calls.invalidateSize).toBe(0)

      size.clientWidth = 0
      size.clientHeight = 320
      records[0].trigger()
      expect(calls.invalidateSize).toBe(0)

      size.clientWidth = 600
      size.clientHeight = 320
      records[0].trigger()
      expect(calls.invalidateSize).toBe(1)

      size.clientWidth = 0
      size.clientHeight = 0
      records[0].trigger()
      expect(calls.invalidateSize).toBe(1)

      size.clientWidth = 800
      size.clientHeight = 320
      records[0].trigger()
      expect(calls.invalidateSize).toBe(2)

      handle.remove()
    })
  })

  it("disconnects on remove, makes remove idempotent, and ignores stale callbacks after remove", async () => {
    const { L, calls } = fakeLeafletForCreate()
    const { ResizeObserverStub, records } = makeFakeResizeObserver()
    const container = { clientWidth: 600, clientHeight: 320 } as HTMLElement

    await withResizeObserver(ResizeObserverStub, () => {
      const handle = createLeafletMap(
        L,
        container,
        BASE.tileUrl,
        BASE.center,
        BASE.zoom,
        BASE.zoomLabels,
      )
      expect(records.length).toBe(1)

      handle.remove()
      expect(records[0].disconnected).toBe(1)
      expect(calls.remove).toBe(1)

      handle.remove()
      expect(records[0].disconnected).toBe(1)
      expect(calls.remove).toBe(1)

      records[0].trigger()
      expect(calls.invalidateSize).toBe(0)
    })
  })

  it("works when ResizeObserver is undefined", async () => {
    const { L, calls } = fakeLeafletForCreate()
    const container = { clientWidth: 600, clientHeight: 320 } as HTMLElement

    await withResizeObserver(undefined, () => {
      const handle = createLeafletMap(
        L,
        container,
        BASE.tileUrl,
        BASE.center,
        BASE.zoom,
        BASE.zoomLabels,
      )
      handle.remove()
      expect(calls.remove).toBe(1)
    })
  })

  it("does not construct a ResizeObserver if map setup throws", async () => {
    const boom = new Error("layerGroup threw")
    const { L } = fakeLeafletForCreate({ layerGroupThrows: boom })
    const { ResizeObserverStub, records } = makeFakeResizeObserver()
    const container = { clientWidth: 600, clientHeight: 320 } as HTMLElement

    await withResizeObserver(ResizeObserverStub, () => {
      expect(() =>
        createLeafletMap(
          L,
          container,
          BASE.tileUrl,
          BASE.center,
          BASE.zoom,
          BASE.zoomLabels,
        )
      ).toThrow(boom)
      expect(records.length).toBe(0)
    })
  })
})
