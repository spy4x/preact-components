import { assert, assertEquals } from "@std/assert"
import { describe, it } from "@std/testing/bdd"
import { type AxisLabel, fitXLabels } from "./x-labels.ts"

describe("fitXLabels", () => {
  /** Thirty daily labels, "Oct 1" to "Oct 30", spread evenly across the axis. */
  const days: AxisLabel[] = Array.from({ length: 30 }, (_, index) => ({
    position: index / 29,
    label: `Oct ${index + 1}`,
  }))

  /** The pixel span of a label at 7 px a character, placed as `LineChart` draws it. */
  function span({ position, label }: AxisLabel, width: number): [number, number] {
    const size = label.length * 7
    const at = position * width
    if (position < 0.05) return [at, at + size]
    if (position > 0.95) return [at - size, at]
    return [at - size / 2, at + size / 2]
  }

  /** Fails when any adjacent pair of labels is closer than 8 px at `width`. */
  function assertClear(kept: readonly AxisLabel[], width: number): void {
    for (let index = 1; index < kept.length; index++) {
      const gap = span(kept[index], width)[0] - span(kept[index - 1], width)[1]
      assert(gap >= 8, `"${kept[index - 1].label}" and "${kept[index].label}" are ${gap}px apart`)
    }
  }

  /** Fails when adjacent position gaps differ by more than half again (uneven rhythm). */
  function assertEvenSpacing(kept: readonly AxisLabel[]): void {
    if (kept.length < 3) return
    const gaps = kept.slice(1).map((item, index) => item.position - kept[index].position)
    const min = Math.min(...gaps)
    const max = Math.max(...gaps)
    assert(
      max <= min * 1.5 + 1e-9,
      `uneven gaps (${gaps.map((g) => g.toFixed(3)).join(", ")}) for [${
        kept.map((item) => item.label).join(", ")
      }]`,
    )
  }

  for (const width of [200, 220, 240, 260, 280, 320, 1280]) {
    it(`keeps 30 daily labels apart and evenly spaced at ${width} px, ends included`, () => {
      const kept = fitXLabels(days, width)

      assertEquals(kept[0].label, "Oct 1")
      assertEquals(kept.at(-1)?.label, "Oct 30")
      assertClear(kept, width)
      assertEvenSpacing(kept)
    })
  }

  it("spaces 25 hourly labels evenly at 320 px without forcing an uneven end (#1802)", () => {
    const hours: AxisLabel[] = Array.from({ length: 25 }, (_, hour) => ({
      position: hour / 24,
      label: `${String(hour).padStart(2, "0")}:00`,
    }))

    const kept = fitXLabels(hours, 320)

    assertEquals(kept.map((item) => item.label), ["00:00", "06:00", "12:00", "18:00", "24:00"])
    assertClear(kept, 320)
    assertEvenSpacing(kept)
  })

  it("spaces 24 hourly labels evenly across 200–320 px (#1802)", () => {
    const hours: AxisLabel[] = Array.from({ length: 24 }, (_, hour) => ({
      position: hour / 23,
      label: `${String(hour).padStart(2, "0")}:00`,
    }))

    for (const width of [200, 220, 240, 260, 280, 320]) {
      const kept = fitXLabels(hours, width)

      assertEquals(kept[0].label, "00:00")
      assertEquals(kept.at(-1)?.label, "23:00")
      assertClear(kept, width)
      assertEvenSpacing(kept)
    }
  })

  it("never drops 06:00 while keeping 12:00 and 18:00 on a narrow hourly time axis (#1802)", () => {
    const ticks: AxisLabel[] = [
      { position: 0, label: "1 Mar" },
      { position: 6 / 22, label: "06:00" },
      { position: 12 / 22, label: "12:00" },
      { position: 18 / 22, label: "18:00" },
    ]

    for (const width of [200, 220, 240, 260, 280, 320]) {
      const kept = fitXLabels(ticks, width)

      assertEquals(kept[0].label, "1 Mar")
      assertEquals(kept.at(-1)?.label, "18:00")
      assertClear(kept, width)
      assertEvenSpacing(kept)
    }
    assertEquals(fitXLabels(ticks, 320).map((item) => item.label), [
      "1 Mar",
      "06:00",
      "12:00",
      "18:00",
    ])
  })

  it("keeps more labels on a wide axis than on a narrow one", () => {
    assert(fitXLabels(days, 1280).length > fitXLabels(days, 320).length)
  })

  it("keeps every label when each has room", () => {
    assertEquals(fitXLabels(days, 5000), days)
  })

  it("drops the label before the last one when the two would touch", () => {
    const labels: AxisLabel[] = [0, 0.5, 0.9, 1].map((position) => ({ position, label: "Oct 10" }))

    assertEquals(fitXLabels(labels, 300).map((item) => item.position), [0, 0.5, 1])
  })

  it("keeps only the first label when even the first and the last overlap", () => {
    assertEquals(fitXLabels(days, 40), [days[0]])
  })

  it("keeps every label when the width is unknown", () => {
    assertEquals(fitXLabels(days, 0), days)
    assertEquals(fitXLabels(days, NaN), days)
  })
})
