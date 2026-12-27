import { useSignal } from "@preact/signals"
import type { ComponentChildren, JSX, Ref } from "preact"
import { useImperativeHandle, useLayoutEffect, useMemo, useRef } from "preact/hooks"
import { layoutList } from "./virtual-list-internals.ts"

/** A heading or row with a stable key unique across the entire list. */
export interface VirtualListItem {
  key: string
  kind: "heading" | "row"
}

/** Page navigation for a mounted VirtualList. */
export interface VirtualListHandle {
  /** Bring a known item into view without moving keyboard focus. */
  scrollToKey(key: string): void
}

/** Data, estimated heights in pixels and markup for a page-scrolling list. */
export interface VirtualListProps<T extends VirtualListItem = VirtualListItem> {
  items: readonly T[]
  estimates: Record<VirtualListItem["kind"], number>
  renderItem: (item: T) => ComponentChildren
  listRef?: Ref<VirtualListHandle>
}

/** A component of its own, so a signal `renderItem` reads redraws this row and not the list. */
function DrawnItem<T extends VirtualListItem>(
  { item, renderItem }: Pick<VirtualListProps<T>, "renderItem"> & { item: T },
) {
  return renderItem(item)
}

/** Render the visible portion of a variable-height list, keeping its headings and keyboard focus. */
export function VirtualList<T extends VirtualListItem>(
  { items, estimates, renderItem, listRef }: VirtualListProps<T>,
): JSX.Element {
  const root = useRef<HTMLDivElement>(null)
  const jump = useRef<string>()
  const viewport = useSignal({ top: 0, height: 640 })
  const focused = useSignal<string>()
  const sizes = useSignal(new Map<string, number>())
  const measured = sizes.value
  const layout = useMemo(() => layoutList(items, estimates, measured), [
    items,
    estimates.heading,
    estimates.row,
    measured,
  ])
  const visible = layout.window(viewport.value.top, viewport.value.height, focused.value)
  // Preact skips a child whose vnode is the one it drew last time.
  const lastDrawn = useRef(new Map<T, JSX.Element>())
  const drawn: typeof lastDrawn.current = new Map()
  for (const i of visible) {
    const item = items[i]
    const kept = lastDrawn.current.get(item)
    drawn.set(
      item,
      kept?.props.renderItem === renderItem
        ? kept
        : <DrawnItem item={item} renderItem={renderItem} />,
    )
  }
  lastDrawn.current = drawn

  useLayoutEffect(() => {
    const node = root.current!
    const key = focused.peek()
    if (key !== undefined && layout.offset(key) === undefined) focused.value = undefined
    function update() {
      const top = -node.getBoundingClientRect().top
      const previous = viewport.peek()
      if (top === previous.top && innerHeight === previous.height) return
      if (top !== previous.top) jump.current = undefined
      viewport.value = { top, height: innerHeight }
    }
    update()
    // Content above the list can collapse without a page scroll or a window resize.
    const page = new ResizeObserver(update)
    page.observe(document.body)
    const intersection = new IntersectionObserver(update)
    intersection.observe(node)
    addEventListener("scroll", update)
    addEventListener("resize", update)
    return () => {
      page.disconnect()
      intersection.disconnect()
      removeEventListener("scroll", update)
      removeEventListener("resize", update)
    }
  }, [items])

  function scrollToKey(key: string) {
    const offset = layout.offset(key)
    if (offset === undefined) return
    jump.current = key
    scrollBy({
      top: root.current!.getBoundingClientRect().top + offset - innerHeight / 2,
      behavior: "instant",
    })
    viewport.value = { top: -root.current!.getBoundingClientRect().top, height: innerHeight }
  }

  useImperativeHandle(listRef ?? null, () => ({ scrollToKey }), [layout])

  // Each correction can expose more unmeasured rows above the target.
  useLayoutEffect(() => {
    const key = jump.current
    if (key === undefined) return
    const top = -root.current!.getBoundingClientRect().top
    if (layout.offset(key) === undefined || top !== viewport.peek().top) {
      jump.current = undefined
      return
    }
    scrollToKey(key)
  }, [layout])

  useLayoutEffect(() => {
    const observer = new ResizeObserver((entries) => {
      let next: Map<string, number> | undefined
      for (const { target, contentRect } of entries) {
        const key = (target as HTMLElement).dataset.key!
        if (contentRect.height > 0 && measured.get(key) !== contentRect.height) {
          next ??= new Map(measured)
          next.set(key, contentRect.height)
        }
      }
      if (next) sizes.value = next
      else jump.current = undefined
    })
    for (const row of root.current!.children) observer.observe(row)
    return () => observer.disconnect()
  }, [items, visible.join(","), measured, jump.current])

  return (
    <div ref={root} style={{ position: "relative", height: layout.height, overflowAnchor: "none" }}>
      {visible.map((i) => {
        const item = items[i]
        return (
          <div
            key={item.key}
            data-key={item.key}
            style={{ position: "absolute", top: layout.offsets[i], insetInline: 0 }}
            onFocusIn={() => focused.value = item.key}
            onFocusOut={(event) => {
              // A render before focusin would unmount the next offscreen Tab stop.
              // Switching tabs sends a focusout too, and the target stays `activeElement`.
              if (
                event.target !== document.activeElement &&
                !root.current?.contains(event.relatedTarget as Node | null)
              ) {
                focused.value = undefined
              }
            }}
          >
            {drawn.get(item)}
          </div>
        )
      })}
    </div>
  )
}
