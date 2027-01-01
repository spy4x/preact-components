import { useSignal } from "@preact/signals"
import { type ComponentChildren, Fragment, type JSX } from "preact"
import { useLayoutEffect, useMemo, useRef } from "preact/hooks"
import type { DataTableCursor } from "./data-table.tsx"
import { TABBABLE } from "./modal-internals.ts"
import { useRowCursor } from "./row-cursor.ts"
import { Table, type TableProps } from "./table.tsx"
import { layoutList } from "./virtual-list-internals.ts"

interface WindowedTableProps<T> extends Omit<TableProps, "bodySlots" | "bodyKeys"> {
  rows: readonly T[]
  bodyKeys: (string | number)[]
  columnKey: string
  renderRow: (index: number) => ComponentChildren
  cursor?: DataTableCursor<T>
  rowHeight: number
  focusKey?: string | number
  previousFocus: { current: string | number | undefined }
}

/** Convert a raw row key into the prefixed key Table uses so numbers and strings never collide. */
export function windowedRowKey(key: string | number): string {
  return typeof key === "string" ? `s:${key}` : String(key)
}

/**
 * Return the new index of `heldKey` when `nextKeys` keeps the old order and inserts a single
 * contiguous run above `heldKey` (prepend, batch prepend, or insert above the viewport), or `-1`
 * when the list should not follow `heldKey`.
 */
export function anchorIndex(
  prevKeys: readonly string[],
  nextKeys: readonly string[],
  heldKey: string,
  parkedAtTop: boolean,
): number {
  const nextIndex = new Map<string, number>()
  for (let i = 0; i < nextKeys.length; i++) nextIndex.set(nextKeys[i], i)

  const newHeldIndex = nextIndex.get(heldKey)
  if (newHeldIndex === undefined) return -1

  let oldHeldIndex = -1
  let lastNext = -1
  let gaps = 0
  for (let i = 0; i < prevKeys.length; i++) {
    const pos = nextIndex.get(prevKeys[i])
    if (pos === undefined) {
      // Every key at or before held must survive in the new list (rejects narrowing/switching).
      if (oldHeldIndex < 0) return -1
      continue
    }
    if (pos <= lastNext) return -1
    if (oldHeldIndex < 0) {
      gaps += i === 0 ? (pos > 0 ? 1 : 0) : (pos > lastNext + 1 ? 1 : 0)
      if (gaps > 1) return -1
    }
    lastNext = pos
    if (prevKeys[i] === heldKey) {
      oldHeldIndex = i
      if (i === 0 && parkedAtTop) return -1
      if (newHeldIndex === oldHeldIndex) return -1
    }
  }
  return oldHeldIndex < 0 ? -1 : newHeldIndex
}

/** Keep the full ordered page outside the scroll path. Only construct cells for mounted rows. */
export function WindowedTable<T>({
  rows,
  bodyKeys,
  columnKey,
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
  // Prefix every text key so it cannot match a number or Table's "end" and "gap:" keys.
  const keys = useMemo(() => bodyKeys.map(windowedRowKey), [bodyKeys])
  const items = useMemo(() => keys.map((key) => ({ key, kind: "row" as const })), [keys])
  const layout = useMemo(() => layoutList(items, { row: rowHeight, heading: 0 }, measured), [
    items,
    rowHeight,
    measured,
  ])

  const { index, rowProps } = useRowCursor({
    count: rows.length,
    rowKeys: bodyKeys,
    enabled: !!cursor && cursor.enabled !== false,
    onOpen: (i) => cursor?.onOpen(rows[i]),
  })
  const focused = useSignal<string>()
  const { top, height } = viewport.value
  // Keep the server's initial sample until the viewport is measured.
  const visible = layout.window(top, height, focused.value, body.current ? height * 0.8 : 0)

  // A cell can render any component. Inspect the live controls, one window at a time, before
  // the browser performs Tab's default action. Leave focus and both ends to the browser.
  const search = useSignal<{
    start: number
    step: number
    items: typeof items
    cells: Map<number, ComponentChildren>
  }>()
  const probe = search.value?.items === items ? search.value : undefined
  const windowKey = visible.join(",")
  // Only reuse viewport cells during this key press. Normal renders track signals in renderRow.
  const cells = probe?.step ? probe.cells : new Map(visible.map((i) => [i, renderRow(i)]))
  const slots = new Map<number, string>()
  if (probe?.step) {
    const mounted = new Set(visible)
    for (let n = 0; n < mounted.size; n++) {
      const i = probe.start + n * probe.step
      if (i < 0 || i >= rows.length || mounted.has(i)) break
      slots.set(i, `probe:${slots.size}`)
      visible.push(i)
    }
    visible.sort((a, b) => a - b)
  } else if (probe && !visible.includes(probe.start)) {
    // Give the match its permanent key before the browser moves focus into it.
    visible.push(probe.start)
    visible.sort((a, b) => a - b)
  }

  /** Stop at the first control in this direction, including another in the focused row. */
  function findGap(start: number, step: number, from?: HTMLElement) {
    const direction = step > 0 ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING
    for (let i = start; i >= 0 && i < rows.length; i += step) {
      const row = body.current!.querySelector(`:scope > tr[aria-rowindex="${i + 2}"]`)
      if (!row) {
        search.value = { start: i, step, items, cells }
        return
      }
      for (const stop of row.querySelectorAll(TABBABLE)) {
        if (from && !(from.compareDocumentPosition(stop) & direction)) continue
        if (stop.checkVisibility({ visibilityProperty: true }) && !stop.closest("[inert]")) {
          if (probe) search.value = slots.has(i) ? { ...probe, start: i, step: 0 } : undefined
          return
        }
      }
    }
    search.value = undefined
  }
  useLayoutEffect(() => {
    if (probe?.step) findGap(probe.start, probe.step)
  }, [probe])

  // Include a requested destination in this commit even when it is far outside the viewport.
  // Track the row's key so prepending or reordering does not scroll to the shifted index.
  const highlightedKey = index >= 0 ? items[index].key : undefined
  const previousKey = useRef<string | undefined>(undefined)
  const request = focusKey !== undefined && focusKey !== previousFocus.current
  const destination = request
    ? bodyKeys.indexOf(focusKey)
    : highlightedKey !== undefined && highlightedKey !== previousKey.current
    ? index
    : -1
  if (destination >= 0 && !visible.includes(destination)) {
    visible.push(destination)
    visible.sort((a, b) => a - b)
  }

  // A row mounted above takes its real height while the gap gives up only the estimate, which moves
  // every row below. Read a row on screen before this commit changes the DOM, to hold it there.
  // The browser's scroll anchoring usually has, and then nothing is left to scroll.
  const scrollArea = useRef<HTMLElement | null>(null)
  const committed = useRef({ bodyKeys, keys })
  const same = committed.current.bodyKeys === bodyKeys ||
    (committed.current.bodyKeys.length === bodyKeys.length &&
      committed.current.bodyKeys.every((key, i) => key === bodyKeys[i]))
  let held: { row: Element; top: number } | undefined
  // The temporary rows disappear before paint. Never anchor to them, even on the last pass.
  const scanning = useRef(false)
  const anchorBody = probe?.step || scanning.current ? null : body.current
  const area = anchorBody && scrollArea.current?.getBoundingClientRect()
  for (const row of anchorBody?.querySelectorAll("tr[data-key]") ?? []) {
    const { top, bottom } = row.getBoundingClientRect()
    if (bottom > (area?.top ?? 0) && top < (area?.bottom ?? innerHeight)) {
      held = { row, top }
      break
    }
  }
  // Keep an anchored row mounted when a batch insertion above pushes it past the overscan window.
  const anchor = !same && destination < 0 && held
    ? anchorIndex(
      committed.current.keys,
      keys,
      (held.row as HTMLElement).dataset.key!,
      scrollArea.current
        ? scrollArea.current.scrollTop <= 0
        : (body.current?.closest("table")?.getBoundingClientRect().top ?? 0) >= 0,
    )
    : -1
  if (anchor >= 0 && !visible.includes(anchor)) {
    visible.push(anchor)
    visible.sort((a, b) => a - b)
  }

  // Let native table layout size the headers and mounted sample once per data or frame change.
  // Parent updates can recreate the header slot without changing the list or columns.
  const sizing = useRef<{ width: number; columns: string }>()
  useLayoutEffect(() => {
    const grid = body.current!.closest("table")!
    const frame = grid.parentElement!
    const headers = Array.from(grid.tHead!.rows[0].cells)
    if (!same) sizing.current = undefined
    function measure() {
      const width = frame.clientWidth
      if (!width || (sizing.current?.width === width && sizing.current.columns === columnKey)) {
        return
      }
      sizing.current = { width, columns: columnKey }
      grid.removeAttribute("data-fixed")
      grid.style.tableLayout = ""
      grid.style.width = ""
      for (const cell of headers) cell.style.width = ""
      const widths = headers.map((cell) => cell.getBoundingClientRect().width)
      grid.style.width = `${grid.getBoundingClientRect().width}px`
      grid.style.tableLayout = "fixed"
      grid.setAttribute("data-fixed", "")
      headers.forEach((cell, i) => cell.style.width = `${widths[i]}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [bodyKeys, columnKey])

  useLayoutEffect(() => {
    scanning.current = !!probe?.step
    previousKey.current = highlightedKey
    // A sorted, filtered or appended list is not followed; an insertion above the reader is.
    committed.current = { bodyKeys, keys }
    if (destination < 0) {
      if ((!same && anchor < 0) || !held?.row.isConnected) return
      const moved = held.row.getBoundingClientRect().top - held.top
      if (Math.abs(moved) > 0.5) {
        ;(scrollArea.current ?? globalThis).scrollBy({ top: moved, behavior: "instant" })
      }
      return
    }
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
    scrollArea.current = panel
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
  }, [layout, windowKey, destination, anchor])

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
      bodyKeys={visible.map((i) => slots.get(i) ?? items[i].key)}
      bodySlots={visible.map((i) =>
        // Reuse the tr, but never carry a cell's local state to another row.
        slots.has(i)
          ? <Fragment key={items[i].key}>{renderRow(i)}</Fragment>
          : cells.has(i)
          ? cells.get(i)
          : renderRow(i)
      )}
      rowProps={(i) => {
        const at = visible[i]
        const key = items[at].key
        return {
          ...rowProps(at),
          "aria-rowindex": at + 2,
          "data-key": key,
          tabIndex: -1,
          onKeyDown: (event: KeyboardEvent) => {
            if (event.key !== "Tab" || event.defaultPrevented) return
            const step = event.shiftKey ? -1 : 1
            findGap(at, step, event.target as HTMLElement)
          },
          onFocusIn: () => {
            search.value = undefined
            focused.value = key
          },
          onFocusOut: (event: FocusEvent) => {
            // Keep the next Tab stop mounted until focusin takes over, and this row while the
            // window is in the background: the row is still the active element then.
            if (
              event.target !== document.activeElement &&
              !body.current?.contains(event.relatedTarget as Node | null)
            ) {
              focused.value = undefined
              search.value = undefined
            }
          },
        }
      }}
    />
  )
}
