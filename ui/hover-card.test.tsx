import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { HoverCard } from "./hover-card.tsx"
import { placeHoverCard } from "./hover-card-place.ts"

describe("HoverCard", () => {
  it("renders only the trigger on the server, so it works as a plain link", () => {
    const html = render(
      <HoverCard label="Mobile app" trigger={<a href="/projects/app">Mobile app</a>}>
        <p>Five open tasks</p>
      </HoverCard>,
    )
    expect(html).toContain(`<a href="/projects/app">Mobile app</a>`)
    expect(html).not.toContain("Five open tasks")
    expect(html).not.toContain("popover")
    expect(html).not.toContain(`role="dialog"`)
  })

  it("gives the trigger neither aria-expanded nor aria-describedby", () => {
    const html = render(
      <HoverCard label="Annual report" trigger={<a href="/projects/report">Annual report</a>}>
        Due on 20 March
      </HoverCard>,
    )
    expect(html).not.toContain("aria-expanded")
    expect(html).not.toContain("aria-describedby")
  })
})

/** A trigger 20 px tall at the top-left of a roomy 1000 × 800 viewport. */
const trigger = { top: 100, bottom: 120, left: 40, right: 140 }
const viewport = { width: 1000, height: 800 }

describe("placeHoverCard", () => {
  it("puts the card below the trigger, start-aligned, when there is room", () => {
    expect(placeHoverCard(trigger, 288, 200, viewport, false)).toEqual({ top: 120, left: 40 })
  })

  it("puts the card above the trigger when there is little room below", () => {
    const low = { top: 700, bottom: 720, left: 40, right: 140 }
    expect(placeHoverCard(low, 288, 200, viewport, false)).toEqual({ top: 500, left: 40 })
  })

  it("keeps the card below when neither side has room", () => {
    const tall = { width: 1000, height: 300 }
    expect(placeHoverCard({ ...trigger, top: 140, bottom: 160 }, 288, 200, tall, false).top)
      .toBe(160)
  })

  it("aligns the card's end with the trigger's end in a right-to-left page", () => {
    const right = { top: 100, bottom: 120, left: 800, right: 900 }
    expect(placeHoverCard(right, 288, 200, viewport, true)).toEqual({ top: 120, left: 612 })
  })

  it("shifts a card that would run past the viewport's edge back inside", () => {
    const edge = { top: 100, bottom: 120, left: 900, right: 980 }
    expect(placeHoverCard(edge, 288, 200, viewport, false).left).toBe(704)
  })
})
