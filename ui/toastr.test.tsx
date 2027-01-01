import { createToastStore, type ToastEntry } from "@spy4x/preact-signals/toast"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { options } from "preact"
import { render } from "preact-render-to-string"
import { TOUCH_TARGET } from "./touch-target.ts"
import {
  defaultToastActionDuration,
  defaultToastDuration,
  resolveDuration,
  type ToastCorner,
  type ToastId,
  type ToastItem,
  Toastr,
  type ToastrProps,
} from "./toastr.tsx"

/** The classes on the stack's own element, one per entry. */
function stackClasses(html: string): string[] {
  return html.match(/<div[^>]*role="region"[^>]*>/)?.[0].match(/class="([^"]*)"/)?.[1]
    .split(/\s+/) ?? []
}

describe("Toastr", () => {
  it("keeps the live area in the document when the stack is empty", () => {
    const html = render(<Toastr toasts={[]} onDismiss={() => {}} />)

    // The whole point of the change: an area that arrives together with its first message is
    // commonly not announced, so it has to be here, empty, before anything is pushed into it.
    expect(html).not.toBe("")
    expect(html).toContain('role="region"')
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('aria-label="Notifications"')
    expect(html).not.toContain("rounded-lg px-6 py-4")
  })

  it("renders one entry per toast", () => {
    const html = render(
      <Toastr
        toasts={[
          { id: 1, body: "Saved" },
          { id: 2, body: "Queued" },
        ]}
        onDismiss={() => {}}
      />,
    )

    expect(html).toContain("Saved")
    expect(html).toContain("Queued")
    expect(countOccurrences(html, "rounded-lg px-6 py-4")).toBe(2)
  })

  it("colours each variant", () => {
    expect(
      render(<Toastr toasts={[{ id: 1, body: "ok", type: "success" }]} onDismiss={() => {}} />),
    )
      .toContain("bg-success text-(--color-success-foreground)")
    expect(render(<Toastr toasts={[{ id: 1, body: "no", type: "error" }]} onDismiss={() => {}} />))
      .toContain("bg-danger-fill text-danger-fill-foreground")
    expect(
      render(<Toastr toasts={[{ id: 1, body: "hmm", type: "warning" }]} onDismiss={() => {}} />),
    )
      .toContain("bg-warning text-(--color-warning-foreground)")
  })

  it("falls back to the info variant", () => {
    const html = render(<Toastr toasts={[{ id: 1, body: "note" }]} onDismiss={() => {}} />)

    expect(html).toContain("bg-blue-700")
  })

  it("interrupts for an error toast and stays polite for every other one", () => {
    const error = render(
      <Toastr toasts={[{ id: 1, body: "no", type: "error" }]} onDismiss={() => {}} />,
    )

    expect(error).toContain('role="alert"')
    expect(error).not.toContain('role="status"')

    // Asserted per variant rather than on the error alone, so a component that marked *everything*
    // as an alert would fail here instead of passing on half the contract.
    for (const type of ["success", "info", "warning"] as const) {
      const html = render(<Toastr toasts={[{ id: 1, body: "note", type }]} onDismiss={() => {}} />)

      expect(html).toContain('role="status"')
      expect(html).not.toContain('role="alert"')
    }
  })

  it("defaults above phone controls and moves to the top end from sm up", () => {
    const html = render(<Toastr toasts={[{ id: 1, body: "note" }]} onDismiss={() => {}} />)

    expect(stackClasses(html)).toEqual(
      expect.arrayContaining([
        "fixed",
        "z-50",
        "bottom-[calc(var(--toastr-gap)+var(--pc-tab-bar-room,0px)+var(--pc-dock-height,0px))]",
        "sm:bottom-auto",
        "sm:top-(--toastr-gap)",
        "end-(--toastr-gap)",
        "start-(--toastr-far)",
      ]),
    )
    expect(stackClasses(html).filter((name) => name.startsWith("top-"))).toEqual([])
  })

  it("puts the stack a gutter from its corner's two edges, a bottom one above the tab bar and dock", () => {
    for (const corner of ["top-left", "top-right", "bottom-left", "bottom-right"] as const) {
      const classes = stackClasses(
        render(<Toastr toasts={[]} onDismiss={() => {}} corner={corner} />),
      )
      // The corner names a left-to-right page's side; the classes are logical, so they mirror.
      const [vertical, side] = corner.split("-")
      const horizontal = side === "left" ? "start" : "end"
      const [otherVertical, otherHorizontal] = [
        vertical === "top" ? "bottom" : "top",
        horizontal === "start" ? "end" : "start",
      ]

      expect(classes.filter((name) => /^(top|end|bottom|start)-/.test(name)).sort(), corner)
        .toEqual([
          vertical === "top"
            ? "top-(--toastr-gap)"
            // A bottom corner stands above the phone tab bar and a dock, when the page has them.
            : "bottom-[calc(var(--toastr-gap)+var(--pc-tab-bar-room,0px)+var(--pc-dock-height,0px))]",
          `${horizontal}-(--toastr-gap)`,
          `${otherHorizontal}-(--toastr-far)`,
        ].sort())
      expect(classes.filter((name) => name.startsWith(`${otherVertical}-`)), corner).toEqual([])
    }
  })

  it("uses a 1rem gutter and the full width on a phone, 2rem and a capped width from sm up", () => {
    const classes = stackClasses(render(<Toastr toasts={[]} onDismiss={() => {}} />))

    expect(classes).toEqual(expect.arrayContaining([
      "[--toastr-gap:1rem]",
      "[--toastr-far:1rem]",
      "[--toastr-width:auto]",
      "[--toastr-max:calc(100%-2rem)]",
      "sm:[--toastr-gap:2rem]",
      "sm:[--toastr-far:auto]",
      "sm:[--toastr-width:100%]",
      "sm:[--toastr-max:20rem]",
      "md:[--toastr-max:24rem]",
      "w-(--toastr-width)",
      "max-w-(--toastr-max)",
    ]))
  })

  it("appends a caller's classes after the stack's own, unmerged", () => {
    const own = ["top-20!", "end-4!", "bottom-auto!", "start-4!", "w-auto!", "max-w-sm!"]
    for (const corner of ["top-left", "top-right", "bottom-left", "bottom-right"] as const) {
      const classes = stackClasses(
        render(<Toastr toasts={[]} onDismiss={() => {}} corner={corner} class={own.join(" ")} />),
      )

      // The caller's classes come last, in their order, and the stack keeps its own width: an
      // important caller class wins by `!`, not by removing the stack's.
      expect(classes.slice(-own.length), corner).toEqual(own)
      expect(classes, corner).toEqual(expect.arrayContaining(["w-(--toastr-width)"]))
    }
  })

  it("slides a toast in from the right in a right corner and from the left in a left one", () => {
    const toastClasses = (corner?: ToastCorner) =>
      render(<Toastr toasts={[{ id: 1, body: "note" }]} onDismiss={() => {}} corner={corner} />)
        .match(/<div role="status" class="([^"]*)"/)?.[1].split(/\s+/) ?? []

    for (const corner of [undefined, "top-right", "bottom-right"] as const) {
      expect(toastClasses(corner), corner).toContain("motion-safe:starting:translate-x-8")
      expect(toastClasses(corner), corner).not.toContain("motion-safe:starting:-translate-x-8")
    }
    for (const corner of ["top-left", "bottom-left"] as const) {
      expect(toastClasses(corner), corner).toContain("motion-safe:starting:-translate-x-8")
      expect(toastClasses(corner), corner).not.toContain("motion-safe:starting:translate-x-8")
    }
  })

  it("enters a toast in 200 ms with ease-out on both sides", () => {
    for (const corner of ["top-left", "top-right"] as const) {
      const html = render(
        <Toastr toasts={[{ id: 1, body: "note" }]} onDismiss={() => {}} corner={corner} />,
      )
      const classes = html.match(/<div role="status" class="([^"]*)"/)?.[1].split(/\s+/) ?? []
      expect(classes, corner).toContain("duration-200")
      expect(classes, corner).toContain("ease-out")
      expect(classes, corner).not.toContain("duration-300")
    }
  })

  it("keeps the caller's order in every corner", () => {
    const toasts = [{ id: 1, body: "first" }, { id: 2, body: "second" }]
    for (const corner of ["top-left", "bottom-right"] as const) {
      const html = render(<Toastr toasts={toasts} onDismiss={() => {}} corner={corner} />)

      expect(html.indexOf("first"), corner).toBeLessThan(html.indexOf("second"))
      expect(stackClasses(html), corner).not.toContain("flex-col-reverse")
    }
  })

  it("gives every toast a dismiss control", () => {
    const html = render(
      <Toastr toasts={[{ id: 1, body: "a" }, { id: 2, body: "b" }]} onDismiss={() => {}} />,
    )

    expect(countOccurrences(html, 'aria-label="Dismiss"')).toBe(2)
  })

  it("names every dismiss control in the caller's own words", () => {
    const html = render(
      <Toastr
        toasts={[{ id: 1, body: "a" }, { id: 2, body: "b" }]}
        onDismiss={() => {}}
        dismissLabel="Ausblenden"
      />,
    )

    expect(countOccurrences(html, 'aria-label="Ausblenden"')).toBe(2)
    expect(html).not.toContain('aria-label="Dismiss"')
  })

  it("lets one toast name its own dismiss control", () => {
    const html = render(
      <Toastr
        toasts={[
          { id: 1, body: "upload failed", type: "error", dismissLabel: "Dismiss the upload error" },
          { id: 2, body: "saved" },
        ]}
        onDismiss={() => {}}
      />,
    )

    expect(html).toContain('aria-label="Dismiss the upload error"')
    expect(countOccurrences(html, 'aria-label="Dismiss"')).toBe(1)
  })

  it("renders a toast's action as a button named by its visible label alone", () => {
    const html = render(
      <Toastr
        toasts={[{ id: 1, body: "Note deleted", action: { label: "Undo", onAction: () => {} } }]}
        onDismiss={() => {}}
      />,
    )
    const button = html.match(/<button[^>]*>Undo<\/button>/)?.[0] ?? ""

    expect(button).toContain('type="button"')
    expect(button).not.toContain("aria-label")
    expect(button).not.toContain("title=")
    // The live area reads the toast's text, so the label has to be in it once and only once.
    expect(countOccurrences(html, "Undo")).toBe(1)
  })

  it("puts the action before the toast's dismiss control", () => {
    const html = render(
      <Toastr
        toasts={[{ id: 1, body: "Note deleted", action: { label: "Undo", onAction: () => {} } }]}
        onDismiss={() => {}}
      />,
    )
    const toast = html.slice(html.indexOf('role="status"'))

    expect(toast).toContain(">Undo</button>")
    expect(toast.indexOf(">Undo</button>")).toBeLessThan(toast.indexOf('aria-label="Dismiss"'))
  })

  it("still dismisses the toast when its action throws, and lets the error through", () => {
    // No DOM here: the action button's click handler is read off the element tree as it is made.
    let click: (() => void) | undefined
    const previous = options.vnode
    options.vnode = (vnode) => {
      const props = vnode.props as { onClick?: () => void; children?: unknown }
      if (vnode.type === "button" && props.children === "Undo") click = props.onClick
      previous?.(vnode)
    }
    const dismissed: ToastId[] = []
    try {
      render(
        <Toastr
          toasts={[{
            id: 7,
            body: "Note deleted",
            action: {
              label: "Undo",
              onAction: () => {
                throw new Error("restore failed")
              },
            },
          }]}
          onDismiss={(id) => void dismissed.push(id)}
        />,
      )
    } finally {
      options.vnode = previous
    }

    expect(click).toBeDefined()
    expect(() => click?.()).toThrow("restore failed")
    expect(dismissed).toEqual([7])
  })

  it("puts an action's data-e2e on its button, and none when the action names none", () => {
    const html = render(
      <Toastr
        toasts={[
          {
            id: 1,
            body: "Note deleted",
            action: { label: "Undo", onAction: () => {}, dataE2E: "note-undo" },
          },
          { id: 2, body: "Draft saved", action: { label: "Rename", onAction: () => {} } },
        ]}
        onDismiss={() => {}}
      />,
    )

    expect(html.match(/<button[^>]*>Undo<\/button>/)?.[0]).toContain('data-e2e="note-undo"')
    expect(html.match(/<button[^>]*>Rename<\/button>/)?.[0]).not.toContain("data-e2e")
    expect(countOccurrences(html, "data-e2e")).toBe(1)
  })

  it("gives the action button the library's touch target", () => {
    const html = render(
      <Toastr
        toasts={[{ id: 1, body: "Note deleted", action: { label: "Undo", onAction: () => {} } }]}
        onDismiss={() => {}}
      />,
    )

    expect(html.match(/<button[^>]*>Undo<\/button>/)?.[0]).toContain(TOUCH_TARGET)
  })

  it("gives the dismiss button the library's touch target and keeps its name", () => {
    const html = render(<Toastr toasts={[{ id: 1, body: "note" }]} onDismiss={() => {}} />)
    const button = html.match(/<button[^>]*aria-label="Dismiss"[^>]*>/)?.[0] ?? ""

    expect(button).toContain(TOUCH_TARGET)
    expect(button).toContain('type="button"')
    expect(button).toContain("focus-visible:outline-2")
    expect(button).toContain("focus-visible:outline-current")
  })

  it("renders no action button for a toast without an action", () => {
    const html = render(<Toastr toasts={[{ id: 1, body: "Saved" }]} onDismiss={() => {}} />)

    expect(countOccurrences(html, "<button")).toBe(1)
  })

  it("exposes the stack as a labelled region for assistive tech", () => {
    const html = render(<Toastr toasts={[{ id: 1, body: "note" }]} onDismiss={() => {}} />)

    expect(html).toContain('role="region"')
    expect(html).toContain('aria-label="Notifications"')
  })

  it("announces Alt+T, the shortcut into the stack, on the region", () => {
    const html = render(<Toastr toasts={[]} onDismiss={() => {}} />)

    expect(html).toMatch(/<div[^>]*role="region"[^>]*aria-keyshortcuts="Alt\+T"/)
  })

  it("takes a custom region label", () => {
    const html = render(
      <Toastr toasts={[{ id: 1, body: "note" }]} onDismiss={() => {}} label="Alerts" />,
    )

    expect(html).toContain('aria-label="Alerts"')
  })

  it("ships no test hook unless the caller asks for one", () => {
    const withoutHook = render(<Toastr toasts={[{ id: 1, body: "note" }]} onDismiss={() => {}} />)
    const withHook = render(
      <Toastr toasts={[{ id: 1, body: "note" }]} onDismiss={() => {}} dataE2E="guide-toastr" />,
    )

    expect(withoutHook).not.toContain("data-e2e")
    expect(withHook).toContain('data-e2e="guide-toastr"')
  })

  it("puts a toast's own data-e2e on that toast alone", () => {
    const html = render(
      <Toastr
        toasts={[
          { id: 1, body: "Saved", type: "success", dataE2E: "toast-saved" },
          { id: 2, body: "Queued" },
        ]}
        onDismiss={() => {}}
      />,
    )

    const toasts = html.match(/<div role="(?:status|alert)"[^>]*>/g) ?? []
    expect(toasts).toHaveLength(2)
    expect(toasts[0]).toContain('data-e2e="toast-saved"')
    expect(toasts[1]).not.toContain("data-e2e")
  })

  it("shows a toast's title above its body, inside the toast's live element", () => {
    const html = render(
      <Toastr
        toasts={[{ id: 1, type: "error", title: "Upload failed", body: "the file is too big" }]}
        onDismiss={() => {}}
      />,
    )

    const toast = html.match(/<div role="alert"[\s\S]*$/)?.[0] ?? ""
    expect(toast).toContain('<p class="font-semibold">Upload failed</p>')
    expect(toast.indexOf("Upload failed")).toBeLessThan(toast.indexOf("the file is too big"))
  })

  it("lets long unbroken title and body words shrink and wrap inside the toast", () => {
    const html = render(
      <Toastr
        toasts={[{ id: 1, title: "T".repeat(60), body: "B".repeat(60) }]}
        onDismiss={() => {}}
      />,
    )
    const content = /<div class="flex justify-between gap-4"><div class="([^"]*)"/.exec(html)?.[1]
      .split(" ") ?? []
    const textWrap = /<div class="([^"]*)"><p class="font-semibold">T{60}<\/p><p>B{60}<\/p>/
      .exec(html)?.[1].split(" ") ?? []

    expect(content).toContain("min-w-0")
    expect(textWrap).toContain("min-w-0")
    expect(textWrap).toContain("wrap-anywhere")
  })

  it("renders no heading for a toast without a title, or with an empty one", () => {
    const html = render(
      <Toastr
        toasts={[{ id: 1, body: "plain" }, { id: 2, title: "", body: "also plain" }]}
        onDismiss={() => {}}
      />,
    )

    expect(html).not.toContain("font-semibold")
  })

  it("renders element bodies, not just strings", () => {
    const html = render(
      <Toastr
        toasts={[{ id: 1, body: <a href="/invoices/1">Invoice 1</a> }]}
        onDismiss={() => {}}
      />,
    )

    expect(html).toContain('href="/invoices/1"')
  })
})

/**
 * The compile-time guard on the field both packages share.
 *
 * Both packages have to keep spelling the dismiss delay `duration`. Renaming either side turns
 * this line into a type error, and so does retyping one side to something disjoint from `number`
 * (a `string`), so `deno task ts:check` says so before anybody has to notice a toast leaving early.
 *
 * It does not catch a widening. `duration?: number | string` on one side still intersects with
 * `number` on the other, so the line compiles; a review would have to catch that one.
 */
type SharedDurationField = NonNullable<ToastEntry["duration"] & ToastItem["duration"]>
const _durationIsTheSharedName: SharedDurationField = 1

/**
 * The same guard for the title: renaming it on either side, or retyping one side to something
 * disjoint from `string`, makes this line a type error. That is the name #207 was about — the store
 * wrote it and the component never read it.
 */
type SharedTitleField = NonNullable<ToastEntry["title"] & ToastItem["title"]>
const _titleIsTheSharedName: SharedTitleField = "Saved"

/**
 * The same guard for the action: renaming it on either side, or retyping one side's shape so the
 * two no longer overlap, makes this line a type error.
 */
type SharedActionField = NonNullable<ToastEntry["action"] & ToastItem["action"]>
const _actionIsTheSharedName: SharedActionField = { label: "Undo", onAction: () => {} }

/**
 * The same guard for the action's test hook: renaming `dataE2E` on either side's `ToastAction`, or
 * retyping one side to something disjoint from `string`, makes this line a type error.
 */
type SharedActionHook = NonNullable<
  NonNullable<ToastEntry["action"]>["dataE2E"] & NonNullable<ToastItem["action"]>["dataE2E"]
>
const _actionHookIsTheSharedName: SharedActionHook = "note-undo"

/**
 * What these tests prove, and what they cannot.
 *
 * They build toasts through a real `createToastStore` and ask the component's own
 * `resolveDuration` what delay each entry resolves to — so a store that writes the delay under
 * another name, or a resolver that reads another name or turns `0` into the default, goes red here.
 *
 * They do **not** prove that `Toastr` uses what `resolveDuration` returns. The string renderer
 * runs no effects, so no timer is ever started in this file, and a component that ignored the
 * delay entirely would pass every test below. That half is proven in a real browser, by the check
 * "a toast pushed through the store runs the delay the store was asked for, and duration: 0 keeps
 * it until somebody dismisses it" in `pages/checks/ui.ts`: it is the one that goes red when the
 * component stops reading the delay. Deleting it because these look like they cover the same
 * ground would leave that half unguarded.
 */
describe("Toastr wired to createToastStore", () => {
  it("resolves a store entry to the delay the store was asked for", () => {
    // Each package's own suite passed throughout both #174 and #175, because neither ever put the
    // two together: the store wrote its delay under one name and the component read another, so a
    // toast asked to stay for twenty seconds left after five.
    const store = createToastStore({ nextId: () => "wired" })
    store.add({ body: "read me", duration: 20_000 })

    const [entry] = store.list.value
    expect(resolveDuration(entry)).toBe(20_000)
    expect(resolveDuration(entry)).not.toBe(defaultToastDuration)
  })

  it("resolves a store entry asked to stay until it is dismissed to zero", () => {
    const store = createToastStore({ nextId: () => "sticky" })
    store.add({ body: "keep me", duration: 0 })

    // `0` has to survive the crossing as `0`. A `||` anywhere on either side turns it into the
    // five-second default, which is the case #175 broke worst.
    expect(store.list.value[0].duration).toBe(0)
    expect(resolveDuration(store.list.value[0])).toBe(0)
  })

  it("leaves a store toast on the list for as long as nothing dismisses it", () => {
    // The store's half of the same sentence, against a clock that has really moved: half a minute
    // passes, six times the component's default, and the toast is still there to be rendered.
    const clock = new FakeTime()
    try {
      const store = createToastStore({ nextId: () => "sticky" })
      store.add({ body: "keep me", duration: 0 })
      clock.tick(30_000)

      const html = render(
        <Toastr toasts={store.list.value} onDismiss={store.remove} />,
      )
      expect(html).toContain("keep me")
    } finally {
      clock.restore()
    }
  })

  it("resolves a store entry that named no delay to the component's default", () => {
    // The other side of "one default, in one place": the store deliberately puts no number here,
    // so the fallback is the component's and there is nothing for the two to disagree about.
    const store = createToastStore({ nextId: () => "plain" })
    store.add({ body: "saved" })

    expect(store.list.value[0].duration).toBeUndefined()
    expect(resolveDuration(store.list.value[0])).toBe(defaultToastDuration)
  })

  it("gives a store toast with an action and no delay the longer action default", () => {
    const store = createToastStore({ nextId: () => "undo" })
    store.info({ body: "Note deleted", action: { label: "Undo", onAction: () => {} } })

    expect(defaultToastActionDuration).toBe(10_000)
    expect(resolveDuration(store.list.value[0])).toBe(defaultToastActionDuration)
  })

  it("keeps the delay a store toast with an action was asked for, zero included", () => {
    const action = { label: "Undo", onAction: () => {} }

    expect(resolveDuration({ duration: 3000, action })).toBe(3000)
    expect(resolveDuration({ duration: 0, action })).toBe(0)
  })

  it("renders the action a store entry carries", () => {
    const store = createToastStore({ nextId: () => "undo" })
    store.info({ body: "Note deleted", action: { label: "Undo", onAction: () => {} } })

    const html = render(<Toastr toasts={store.list.value} onDismiss={store.remove} />)

    expect(html).toMatch(/<button[^>]*>Undo<\/button>/)
  })

  it("renders the data-e2e a store entry's action carries on the action button", () => {
    const store = createToastStore({ nextId: () => "undo" })
    store.info({
      body: "Note deleted",
      action: { label: "Undo", onAction: () => {}, dataE2E: "note-undo" },
    })

    const html = render(<Toastr toasts={store.list.value} onDismiss={store.remove} />)

    expect(store.list.value[0].action?.dataE2E).toBe("note-undo")
    expect(html.match(/<button[^>]*>Undo<\/button>/)?.[0]).toContain('data-e2e="note-undo"')
  })

  it("shows the title the store filled in, and the one a caller gave it", () => {
    // #207: the store has always written a title and this component drew none, so a caller's
    // heading — the part that said what failed — vanished between the two.
    const store = createToastStore({ nextId: counterIds() })
    store.success({ body: "saved", duration: 0 })
    store.error({ title: "Could not save the draft", body: "offline", duration: 0 })

    const html = render(
      <Toastr toasts={store.list.value} onDismiss={store.remove} />,
    )

    expect(html).toContain('<p class="font-semibold">Success</p>')
    expect(html).toContain('<p class="font-semibold">Could not save the draft</p>')
  })

  it("takes the store's remove as its dismiss port, with no wrapper", () => {
    // A type test first: this assignment does not compile while `remove` takes a narrower id than
    // `onDismiss` is called with. The call then shows the id `Toastr` hands back reaches the store.
    const store = createToastStore({ nextId: () => "42" })
    store.add({ body: "gone", duration: 0 })
    const onDismiss: ToastrProps["onDismiss"] = store.remove

    onDismiss(42)

    expect(store.list.value).toEqual([])
  })

  it("renders a store toast's own data-e2e on that toast", () => {
    const store = createToastStore({ nextId: counterIds() })
    store.error({ body: "Upload failed", duration: 0, dataE2E: "toast-upload-failed" })

    const html = render(<Toastr toasts={store.list.value} onDismiss={store.remove} />)

    expect(html).toMatch(/<div role="alert" data-e2e="toast-upload-failed"[^>]*>/)
  })

  it("renders a store's list without an adapter between them", () => {
    const store = createToastStore({ nextId: () => "rendered" })
    store.error({ body: "could not save", duration: 0 })

    const html = render(
      <Toastr toasts={store.list.value} onDismiss={store.remove} />,
    )

    expect(html).toContain("could not save")
    expect(html).toContain('role="alert"')
  })
})

function counterIds(): () => string {
  let next = 0
  return () => `toast-${++next}`
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1
}
