import type { VirtualListItem, VirtualListProps } from "./virtual-list.tsx"

/** Index heights and section boundaries once per data or size change, outside the scroll path. */
export function layoutList(
  items: readonly VirtualListItem[],
  estimates: VirtualListProps["estimates"],
  measured: ReadonlyMap<string, number>,
) {
  const positions = new Map<string, number>()
  const offsets = [0]
  const headings: number[] = []
  let heading = -1
  items.forEach(({ key, kind }, i) => {
    positions.set(key, i)
    if (kind === "heading") heading = i
    headings.push(heading)
    offsets.push(offsets[i] + (measured.get(key) ?? estimates[kind]))
  })

  function firstVisible(top: number) {
    let low = 0
    let high = items.length
    while (low < high) {
      const mid = Math.floor((low + high) / 2)
      if (offsets[mid + 1] <= top) low = mid + 1
      else high = mid
    }
    return low
  }

  return {
    height: offsets[items.length],
    offsets,
    offset(key: string) {
      const index = positions.get(key)
      return index === undefined ? undefined : offsets[index]
    },
    window(top: number, height: number, focused?: string, overscan = 0) {
      const indexes = new Set<number>()
      function include(i: number) {
        if (headings[i] >= 0) indexes.add(headings[i])
        indexes.add(i)
      }
      const first = firstVisible(top - overscan)
      let end = first
      while (
        end < items.length &&
        (offsets[end] < top + height || offsets[end + 1] <= top + height + overscan)
      ) end++
      const spare = overscan ? 0 : 2
      for (let i = Math.max(0, first - spare); i < Math.min(items.length, end + spare); i++) {
        include(i)
      }
      const current = focused === undefined ? undefined : positions.get(focused)
      if (current !== undefined) {
        include(current)
        for (const step of [-1, 1]) {
          for (let i = current + step; i >= 0 && i < items.length; i += step) {
            if (items[i].kind === "row") {
              include(i)
              break
            }
          }
        }
      }
      return [...indexes].sort((a, b) => a - b)
    },
  }
}
