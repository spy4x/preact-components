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

  useLayoutEffect(() => {
    const node = root.current!
    function update() {
      const top = -node.getBoundingClientRect().top
      if (top !== viewport.peek().top) jump.current = undefined
      viewport.value = { top, height: innerHeight }
    }
    update()
    addEventListener("scroll", update)
    addEventListener("resize", update)
    return () => {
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

  // Reposition once after measuring overscan rows above a newly mounted target.
  useLayoutEffect(() => {
    if (jump.current !== undefined) {
      scrollToKey(jump.current)
      jump.current = undefined
    }
  }, [measured])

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
  }, [items, visible.join(","), measured])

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
            onFocusOut={() => {
              focused.value = undefined
            }}
          >
            {renderItem(item)}
          </div>
        )
      })}
    </div>
  )
}
