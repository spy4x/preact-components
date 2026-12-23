import { useSignal } from "@preact/signals"
import type { ComponentChildren, JSX } from "preact"
import { useLayoutEffect, useMemo, useRef } from "preact/hooks"
import type { DataTableCursor } from "./data-table.tsx"
import { useRowCursor } from "./row-cursor.ts"
import { Table, type TableProps } from "./table.tsx"
import { layoutList } from "./virtual-list-internals.ts"

interface WindowedTableProps<T> extends Omit<TableProps, "bodySlots" | "bodyKeys"> {
  rows: readonly T[]
  bodyKeys: (string | number)[]
  renderRow: (index: number) => ComponentChildren
  cursor?: DataTableCursor<T>
  rowHeight: number
  focusKey?: string | number
  previousFocus: { current: string | number | undefined }
}

/** Keep the full ordered page outside the scroll path. Only construct cells for mounted rows. */
export function WindowedTable<T>({
  rows,
  bodyKeys,
  renderRow,
  cursor,
  rowHeight,
  focusKey,
  previousFocus,
  ...table
}: WindowedTableProps<T>): JSX.Element {
  if (!(rowHeight > 0 && Number.isFinite(rowHeight))) {
    throw new TypeError("DataTable: rowHeight must be a finite positive number.")
  }
  const body = useRef<HTMLTableSectionElement>(null)
  const viewport = useSignal({ top: 0, height: 640 })
  const sizes = useSignal(new Map<string, number>())
  const measured = sizes.value
  const layout = useMemo(() =>
    layoutList(
      bodyKeys.map((key) => ({ key: String(key), kind: "row" })),
      { row: rowHeight, heading: 0 },
      measured,
    ), [bodyKeys, rowHeight, measured])

  const { index, rowProps } = useRowCursor({
    count: rows.length,
    enabled: !!cursor && cursor.enabled !== false,
    onOpen: (i) => cursor?.onOpen(rows[i]),
  })
  const focused = useSignal<string>()
  const visible = layout.window(viewport.value.top, viewport.value.height, focused.value)

  // Include a requested destination in this commit even when it is far outside the viewport.
  const previous = useRef(-1)
  const request = focusKey !== undefined && focusKey !== previousFocus.current
  const destination = request ? bodyKeys.indexOf(focusKey) : index !== previous.current ? index : -1
  if (destination >= 0 && !visible.includes(destination)) {
    visible.push(destination)
    visible.sort((a, b) => a - b)
  }

  useLayoutEffect(() => {
    previous.current = index
    if (destination < 0) return
    const row = body.current!.querySelector<HTMLElement>(`tr[aria-rowindex="${destination + 2}"]`)!
    row.scrollIntoView({ block: "nearest", behavior: "instant" })
    if (request) (row.querySelector<HTMLElement>("a[href]") ?? row).focus({ preventScroll: true })
  })

  useLayoutEffect(() => {
    const node = body.current!
    // Skip Table's horizontal scroll frame, which grows with the body.
    let panel = node.closest("table")!.parentElement!.parentElement
    while (panel) {
      if (panel === document.body || panel === document.documentElement) {
        panel = null
        break
      }
      if (/auto|scroll/.test(getComputedStyle(panel).overflowY)) break
      panel = panel.parentElement
    }
    function update() {
      const top = (panel?.getBoundingClientRect().top ?? 0) - node.getBoundingClientRect().top
      const height = panel?.clientHeight ?? innerHeight
      const last = viewport.peek()
      if (last.top !== top || last.height !== height) viewport.value = { top, height }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(panel ?? document.body)
    observer.observe(node)
    const target = panel ?? globalThis
    target.addEventListener("scroll", update)
    addEventListener("resize", update)
    return () => {
      target.removeEventListener("scroll", update)
      removeEventListener("resize", update)
      observer.disconnect()
    }
  }, [])

  useLayoutEffect(() => {
    const observer = new ResizeObserver((entries) => {
      let next: Map<string, number> | undefined
      for (const { target, borderBoxSize: [{ blockSize: height }] } of entries) {
        const key = (target as HTMLElement).dataset.key!
        if (height > 0 && height !== measured.get(key)) {
          next ??= new Map(measured)
          next.set(key, height)
        }
      }
      if (next) sizes.value = next
    })
    for (const row of body.current!.querySelectorAll("tr[data-key]")) observer.observe(row)
    return () => observer.disconnect()
  }, [layout, visible.join(",")])

  // Hidden spacer rows preserve native column sizing, including gaps around a focused row.
  const bodyWindow = {
    count: rows.length + 1,
    body: (node: HTMLTableSectionElement | null) => {
      body.current = node
    },
    gap: (i: number) =>
      layout.offsets[visible[i] ?? rows.length] - layout.offsets[i ? visible[i - 1] + 1 : 0],
  }
  return (
    <Table
      {...table}
      bodyWindow={bodyWindow}
      // The prefix keeps a row key apart from the keys Table gives the gaps.
      bodyKeys={visible.map((i) => `row:${bodyKeys[i]}`)}
      bodySlots={visible.map(renderRow)}
      rowProps={(i) => {
        const at = visible[i]
        const key = String(bodyKeys[at])
        return {
          ...rowProps(at),
          "aria-rowindex": at + 2,
          "data-key": key,
          tabIndex: -1,
          onFocusIn: () => focused.value = key,
          onFocusOut: (event: FocusEvent) => {
            // Keep the next Tab stop mounted until focusin takes over, and this row while the
            // window is in the background: the row is still the active element then.
            if (
              event.target !== document.activeElement &&
              !body.current?.contains(event.relatedTarget as Node | null)
            ) {
              focused.value = undefined
            }
          },
        }
      }}
    />
  )
}
