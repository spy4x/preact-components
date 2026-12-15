/**
 * Picks the X-axis labels that fit a `LineChart`'s width. Internal: no `exports` entry names this
 * module, so it is not part of the published API.
 */

/** Average width of one character of a 12 px axis label, in pixels. */
const CHAR_WIDTH = 7
/** Least space between two labels, in pixels. */
const GAP = 8
/** Widest allowed ratio between the largest and smallest gap of kept labels. */
const MAX_GAP_RATIO = 1.5
/** Tolerance for comparing floating-point position gaps. */
const EPSILON = 1e-6

/** One X-axis label: where it sits along the axis, from 0 (left) to 1 (right), and its text. */
export interface AxisLabel {
  position: number
  label: string
}

/**
 * Keep the X labels that fit side by side in `width` pixels: the first, the last, and as many
 * evenly spaced labels between them as fit without overlapping.
 *
 * A label's width is estimated from its length, at {@link CHAR_WIDTH} pixels a character. It is
 * placed the way `LineChart` draws it: from its left edge near the left end (before 5 %), up to
 * its right edge near the right end (past 95 %), centred everywhere else. Candidate counts are
 * tried from most segments down to one, picking the label nearest each equal fraction of the span
 * so neither end creates an uneven jump; when one fewer segment divides the span into exact equal
 * gaps, that cleaner rhythm is preferred. When even the first and the last overlap, only the first
 * is kept.
 *
 * @param labels The candidates, in axis order.
 * @param width The axis's width, in pixels. Zero, negative or not finite keeps every label.
 * @returns The labels to draw, in axis order.
 */
export function fitXLabels<T extends AxisLabel>(
  labels: readonly T[],
  width: number,
): T[] {
  if (labels.length <= 1 || !Number.isFinite(width) || width <= 0) return [...labels]
  const span = (item: AxisLabel): [number, number] => {
    const size = item.label.length * CHAR_WIDTH
    const at = item.position * width
    if (item.position < 0.05) return [at, at + size]
    if (item.position > 0.95) return [at - size, at]
    return [at - size / 2, at + size / 2]
  }
  const clear = (left: AxisLabel, right: AxisLabel) => span(left)[1] + GAP <= span(right)[0]
  const allClear = (kept: readonly T[]) =>
    kept.every((item, index) => index === 0 || clear(kept[index - 1], item))

  const first = labels[0]
  const last = labels[labels.length - 1]
  if (!clear(first, last)) return [first]
  if (allClear(labels)) return [...labels]

  const lastIndex = labels.length - 1
  const range = last.position - first.position
  const pick = (segments: number): T[] | null => {
    const kept: T[] = [first]
    let cursor = 1
    for (let step = 1; step < segments; step++) {
      const target = first.position + (step / segments) * range
      while (
        cursor + 1 < lastIndex &&
        (labels[cursor + 1].position === labels[cursor].position ||
          Math.abs(labels[cursor + 1].position - target) <
            Math.abs(labels[cursor].position - target))
      ) {
        cursor++
      }
      if (cursor >= lastIndex || !clear(kept[kept.length - 1], labels[cursor])) return null
      kept.push(labels[cursor])
      cursor++
    }
    if (!clear(kept[kept.length - 1], last)) return null
    kept.push(last)
    return gapRatio(kept) <= MAX_GAP_RATIO + EPSILON ? kept : null
  }

  const maxSegments = Math.min(lastIndex - 1, Math.floor(width / GAP))
  for (let segments = maxSegments; segments >= 1; segments--) {
    const kept = pick(segments)
    if (!kept) continue
    if (!exactGaps(kept) && segments >= 3) {
      const fewer = pick(segments - 1)
      if (fewer && exactGaps(fewer)) return fewer
    }
    return kept
  }
  return [first, last]
}

/** Ratio of the widest to narrowest adjacent position gap; `1` for fewer than three labels. */
function gapRatio(labels: readonly AxisLabel[]): number {
  if (labels.length < 3) return 1
  let min = Infinity
  let max = 0
  for (let index = 1; index < labels.length; index++) {
    const gap = labels[index].position - labels[index - 1].position
    if (gap < min) min = gap
    if (gap > max) max = gap
  }
  return min > 0 ? max / min : Infinity
}

/** Whether every adjacent pair of labels sits the same fraction of the axis apart. */
function exactGaps(labels: readonly AxisLabel[]): boolean {
  if (labels.length < 3) return true
  const first = labels[1].position - labels[0].position
  for (let index = 2; index < labels.length; index++) {
    if (Math.abs(labels[index].position - labels[index - 1].position - first) >= EPSILON) {
      return false
    }
  }
  return true
}
