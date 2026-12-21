import { useSignal } from "@preact/signals"
import { Button, VirtualList, type VirtualListHandle, type VirtualListItem } from "@spy4x/preact-ui"
import type { JSX } from "preact"
import { useLayoutEffect, useMemo, useRef } from "preact/hooks"

/** Expand only on request so the next guide card stays within easy reach. */
export function VirtualListDemo(): JSX.Element {
  const expanded = useSignal(false)
  const selected = useSignal("")
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<VirtualListHandle>(null)
  const pending = useRef<"jump" | "restore" | null>(null)
  const open = expanded.value
  const items = useMemo(
    () =>
      Array.from({ length: open ? 10000 : 2 }, (_, index): VirtualListItem => {
        const i = open ? index : index + 1
        const group = Math.floor(i / 51)
        return i % 51 === 0
          ? { kind: "heading", key: `Section ${group + 1}` }
          : { kind: "row", key: String(i - group) }
      }),
    [open],
  )

  useLayoutEffect(() => {
    if (open) {
      pending.current = "jump"
      list.current!.scrollToKey("750")
    } else if (pending.current === "restore") {
      pending.current = null
      trigger.current!.focus()
      trigger.current!.scrollIntoView({ block: "center" })
    }
  }, [open])

  /** Keep the preview and the full list selectable with the same row keys. */
  const renderItem = ({ key, kind }: VirtualListItem) =>
    kind === "heading" ? <h4 key={key} class="py-2 font-semibold">{key}</h4> : (
      <Button
        key={key}
        variant="ghost"
        class="w-full justify-start py-2 text-start"
        data-row={key}
        ref={(node) => {
          if (node && key === "750" && pending.current === "jump") {
            pending.current = "restore"
            node.focus()
          }
        }}
        aria-pressed={selected.value === key}
        onClick={() => selected.value = selected.value === key ? "" : key}
      >
        <span>
          Row {key}
          {selected.value === key ? " · Selected" : ""}
          <span class="block font-normal text-muted">
            {Number(key) % 2 === 0
              ? "A longer description that wraps onto another line on smaller screens."
              : "Short description"}
          </span>
        </span>
      </Button>
    )

  return (
    <div
      onKeyDown={(event) => {
        if (open && event.key === "Escape") expanded.value = false
      }}
    >
      <div class={open ? "fixed end-4 bottom-4 z-50" : "mb-3 flex flex-col sm:flex-row"}>
        <Button ref={trigger} onClick={() => expanded.value = !open}>
          {open ? "Close demo" : "Jump to row 750"}
        </Button>
      </div>
      <div data-list="">
        {/* Keep both preview rows in the list's two-item overscan when offscreen. */}
        {!open && renderItem({ kind: "heading", key: "Section 1" })}
        <VirtualList
          items={items}
          estimates={{ heading: 36, row: 68 }}
          listRef={list}
          renderItem={renderItem}
        />
      </div>
    </div>
  )
}
