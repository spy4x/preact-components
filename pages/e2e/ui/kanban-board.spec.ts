import type { Page } from "playwright-core"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"
import { kanbanDemo, showArabic } from "./shared.ts"

/** A phone: 390 px wide, touch emulated, so `(hover: none)` holds and touches are real input. */
async function asPhone(page: Page) {
  const session = await page.context().newCDPSession(page)
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 })
  await page.setViewportSize({ width: 390, height: 844 })
  if (!(await page.evaluate(() => matchMedia("(hover: none)").matches))) {
    throw new Error("touch emulation did not make the screen (hover: none)")
  }
  /** One finger through the browser's own touch input: down, moves, up. */
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }],
    })
  return { touch }
}

/** Wait two animation frames, so the page has handled the input sent before. */
async function twoFrames(page: Page) {
  await page.evaluate(() =>
    new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  )
}

/**
 * `KanbanBoard` moved by real pointer input: a finger on a phone, which native drag and drop did
 * not serve (#858), and a mouse, whose two checks moved here from `checks/ui.ts` with the port to
 * pointer events. The keyboard path keeps its checks there.
 */
function kanbanDragSpecs(): Spec[] {
  return [
    {
      name:
        "KanbanBoard at 390 px on a touch screen: a finger held on a card lifts it, carries it to " +
        "the board's edge, which scrolls the next column into view, and drops it there, while the " +
        "page stays still",
      pageId: "ui",
      run: async (page) => {
        const { touch } = await asPhone(page)
        const kanban = await kanbanDemo(page)
        const before = await kanban.read()
        const from = await kanban.middle(kanban.handle("notes"))
        const board = await kanban.board.boundingBox()
        if (board === null) throw new Error("the board is not drawn")
        /** Moves the finger in steps, two frames apart, so the page sees every move. */
        const slide = async (start: { x: number; y: number }, end: { x: number; y: number }) => {
          const steps = 8
          for (let step = 1; step <= steps; step++) {
            await touch(
              "touchMove",
              Math.round(start.x + ((end.x - start.x) * step) / steps),
              Math.round(start.y + ((end.y - start.y) * step) / steps),
            )
            await twoFrames(page)
          }
        }

        await touch("touchStart", from.x, from.y)
        // The finger rests: the card lifts on its own, with no move at all.
        await kanban.liveIs("Picked up Write the release notes. To do, position 1 of 3.")
        // At 390 px only a sliver of Doing shows; held near the board's right edge, the board
        // scrolls sideways until Doing is in view.
        const edge = { x: Math.round(board.x + board.width - 12), y: from.y }
        await slide(from, edge)
        await page.waitForFunction((left) => {
          const doing = document.querySelector("#demo-KanbanBoard [data-kanban-column='doing']")
          return (doing?.getBoundingClientRect().left ?? Infinity) <= left
        }, board.x + 120)
        // The board scrolls on while the finger stays at the edge, so a box read now goes stale and
        // the finger lands in Review (#1276). Leave the edge zone, then wait until the scroll and
        // the Doing card stay still for two frames, read in that same frame.
        const middle = { x: Math.round(board.x + board.width / 2), y: from.y }
        await touch("touchMove", middle.x, middle.y)
        const { scroll, export_ } = await page.evaluate(async () => {
          const root = document.querySelector("#demo-KanbanBoard")
          const boardEl = root?.querySelector("ul[aria-label]")
          const card = root?.querySelector(`[data-kanban-item="export"] [data-kanban-handle]`)
          if (!boardEl || !card) throw new Error("the board or the Doing card is not drawn")
          const read = () => {
            const { x, y, width, height } = card.getBoundingClientRect()
            return { scroll: boardEl.scrollLeft, export_: { x, y, width, height } }
          }
          const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
          const deadline = performance.now() + 5_000
          let last = ""
          let still = 0
          while (performance.now() < deadline) {
            await frame()
            const now = read()
            const key = JSON.stringify(now)
            still = key === last ? still + 1 : 0
            last = key
            if (still >= 2) return now
          }
          throw new Error(`the board never stopped scrolling: ${last}`)
        })
        // Then over Doing, below the middle of its one card: the card lands second.
        const to = {
          x: Math.round(Math.max(export_.x + 24, board.x + 64)),
          y: Math.round(export_.y + export_.height * 0.75),
        }
        if (to.x > export_.x + export_.width || to.x > board.x + board.width - 48) {
          throw new Error(
            `Doing is out of reach after the scroll settled: board scrollLeft ${scroll}, ` +
              `Doing card at x ${export_.x}, width ${export_.width}; board x ${board.x}, ` +
              `width ${board.width}`,
          )
        }
        await slide(middle, to)
        const over = await kanban.read()
        await touch("touchEnd")
        // The drop reaches `onMove` and the live region in a render after the release, which a
        // loaded page can take longer than two frames to draw: wait for it, then read the board.
        const moved = await kanban.movedTo("notes to doing at 1").then(() => true, () => false)
        const after = await kanban.read()

        if (!moved) {
          throw new Error(
            `after the release: ${after.lastMove}, live "${after.live}"; before it: drop line in ` +
              `${over.indicator}, live "${over.live}"`,
          )
        }
        await kanban.liveIs("Dropped Write the release notes in Doing, position 2 of 2.")
        if (over.indicator !== "doing") {
          throw new Error(`before the release the drop line is in ${over.indicator}`)
        }
        if (JSON.stringify(after.columns.doing) !== `["export","notes"]`) {
          throw new Error(`Doing shows ${JSON.stringify(after.columns.doing)}`)
        }
        if (after.pageScroll !== before.pageScroll) {
          throw new Error(`the page scrolled from ${before.pageScroll} to ${after.pageScroll}`)
        }
        if (after.opened !== "Last card opened through onOpen: none yet") {
          throw new Error(`the drag also opened the card: ${after.opened}`)
        }
        return `${after.lastMove}; the board scrolled ${after.boardScroll} px under the drag`
      },
    },
    {
      name:
        "KanbanBoard at 390 px on a touch screen: a finger that swipes a card at once scrolls the " +
        "board sideways and drags nothing",
      pageId: "ui",
      run: async (page) => {
        const { touch } = await asPhone(page)
        const kanban = await kanbanDemo(page)
        const from = await kanban.middle(kanban.handle("icons"))
        // The first move goes out with the touch itself, not a round trip later: on a loaded
        // machine that round trip alone can outlast the hold, which is not what a swipe is.
        await Promise.all([
          touch("touchStart", from.x, from.y),
          touch("touchMove", from.x - 20, from.y),
        ])
        for (let step = 2; step <= 8; step++) {
          await touch("touchMove", from.x - step * 20, from.y)
          await twoFrames(page)
        }
        await touch("touchEnd")
        await page.waitForFunction(() =>
          (document.querySelector("#demo-KanbanBoard ul[aria-label]")?.scrollLeft ?? 0) > 0
        )
        const after = await kanban.read()
        if (after.live !== "" || after.lastMove !== "Last move through onMove: none yet") {
          throw new Error(`the swipe dragged: live "${after.live}", ${after.lastMove}`)
        }
        return `the board scrolled to ${after.boardScroll} px`
      },
    },
    {
      name:
        "KanbanBoard: a mouse drag shows the drop line in the empty Done column and moves the card " +
        "there through onMove",
      pageId: "ui",
      run: async (page) => {
        const kanban = await kanbanDemo(page)
        // The board scrolls to its end first, as a reader would scroll it to see Done.
        await kanban.board.evaluate((element) => element.scrollLeft = element.scrollWidth)
        const from = await kanban.middle(kanban.handle("login"))
        const to = await kanban.middle(kanban.list("done"))
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(to.x, to.y, { steps: 10 })
        await kanban.card.locator(`[data-kanban-column="done"] [data-kanban-indicator]`).waitFor()
        await page.mouse.up()
        await kanban.movedTo("login to done at 0")
        await kanban.liveIs("Dropped Sign in with a passkey in Done, position 1 of 1.")
        const after = await kanban.read()
        if (JSON.stringify(after.columns.done) !== `["login"]` || after.columns.review.length) {
          throw new Error(`columns ${JSON.stringify(after.columns)}`)
        }
        if (after.indicator !== null) throw new Error(`a drop line is left in ${after.indicator}`)
        if (after.opened !== "Last card opened through onOpen: none yet") {
          throw new Error(`the drag also opened the card: ${after.opened}`)
        }
      },
    },
    {
      name:
        "KanbanBoard: a card held by mouse at the board's right edge scrolls the board to its " +
        "last column and stops there, the scroll area keeping its size",
      pageId: "ui",
      run: async (page) => {
        const kanban = await kanbanDemo(page)
        const rest = await kanban.board.evaluate((element) => ({
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
        }))
        if (rest.scrollWidth <= rest.clientWidth) throw new Error("the board does not scroll")
        const board = await kanban.board.boundingBox()
        if (board === null) throw new Error("the board is not drawn")
        const from = await kanban.middle(kanban.handle("notes"))
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(Math.round(board.x + board.width - 8), from.y, { steps: 10 })
        // The board's real end: its last column fully shown.
        await page.waitForFunction(
          (end) => {
            const element = document.querySelector("#demo-KanbanBoard ul[aria-label]")
            return element !== null && element.scrollLeft >= end - 1
          },
          rest.scrollWidth - rest.clientWidth,
        )
        // Held there a while longer: a board that made room for the card would keep growing.
        for (let frame = 0; frame < 10; frame++) await twoFrames(page)
        const held = await kanban.board.evaluate((element) => ({
          scrollWidth: element.scrollWidth,
          scrollLeft: element.scrollLeft,
        }))
        await page.mouse.up()
        if (held.scrollWidth !== rest.scrollWidth) {
          throw new Error(
            `the scroll area grew from ${rest.scrollWidth} to ${held.scrollWidth} px while held`,
          )
        }
        return `scroll area ${held.scrollWidth} px, stopped at ${held.scrollLeft} px`
      },
    },
    {
      name:
        "KanbanBoard: a card dragged by mouse past the board's right edge and below the board " +
        "stays wholly drawn under the pointer, clipped by nothing, and released there goes back",
      pageId: "ui",
      run: async (page) => {
        const kanban = await kanbanDemo(page)
        const board = await kanban.board.boundingBox()
        if (board === null) throw new Error("the board is not drawn")
        const from = await kanban.middle(kanban.handle("notes"))
        const viewport = page.viewportSize()
        if (viewport === null) throw new Error("no viewport")
        const copy = kanban.card.locator("[data-kanban-dragging]")
        /**
         * How many of nine points spread over the drawn card the browser's own hit test finds on
         * it, and its box. The hit test respects clipping, so a clipped part finds something else.
         * The card ignores the pointer, so it is made to take it for the test and then put back.
         */
        const shown = () =>
          copy.evaluate((element) => {
            const card = element as HTMLElement
            const box = card.getBoundingClientRect()
            card.style.pointerEvents = "auto"
            let hits = 0
            for (const fx of [0.05, 0.5, 0.95]) {
              for (const fy of [0.1, 0.5, 0.9]) {
                const hit = document.elementFromPoint(
                  box.left + box.width * fx,
                  box.top + box.height * fy,
                )
                if (hit !== null && card.contains(hit)) hits++
              }
            }
            card.style.pointerEvents = ""
            return {
              fraction: hits / 9,
              box: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
            }
          })
        // Outside the board on both counts, but clear of the zones that scroll the board or page.
        const points = [
          { what: "past the right edge", x: Math.round(board.x + board.width + 40), y: from.y },
          {
            what: "below the board",
            x: from.x,
            y: Math.round(Math.min(board.y + board.height + 60, viewport.height - 80)),
          },
        ]
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        const seen: string[] = []
        try {
          for (const point of points) {
            if (point.y <= board.y + board.height && point.x <= board.x + board.width) {
              throw new Error(`the point ${point.what} is on the board`)
            }
            await page.mouse.move(point.x, point.y, { steps: 8 })
            await copy.waitFor()
            await twoFrames(page)
            const { fraction, box } = await shown()
            const under = box.left <= point.x && point.x <= box.right && box.top <= point.y &&
              point.y <= box.bottom
            if (fraction < 1 || !under) {
              throw new Error(
                `${point.what}: ${Math.round(fraction * 9)} of 9 points on the card hit it, at ` +
                  `${JSON.stringify(box)}, pointer at ${point.x}, ${point.y}`,
              )
            }
            seen.push(`${point.what}: whole`)
          }
        } finally {
          await page.mouse.up()
        }
        await kanban.liveIs("Write the release notes is back in To do, position 1 of 3.")
        return seen.join("; ")
      },
    },
    {
      name:
        "KanbanBoard: a mouse drag released where the card started moves nothing and does not " +
        "open the card, though the release lands on it",
      pageId: "ui",
      run: async (page) => {
        const kanban = await kanbanDemo(page)
        const from = await kanban.middle(kanban.handle("notes"))
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(from.x + 30, from.y + 10, { steps: 4 })
        await kanban.liveIs("Picked up Write the release notes. To do, position 1 of 3.")
        await page.mouse.move(from.x, from.y, { steps: 4 })
        await page.mouse.up()
        await kanban.liveIs("Dropped Write the release notes in To do, position 1 of 3.")
        await twoFrames(page)
        const after = await kanban.read()
        if (after.lastMove !== "Last move through onMove: none yet") {
          throw new Error(`a drop in place reported a move: ${after.lastMove}`)
        }
        if (after.opened !== "Last card opened through onOpen: none yet") {
          throw new Error(`the drag also opened the card: ${after.opened}`)
        }
      },
    },
    {
      name:
        "KanbanBoard with a mouse: Escape during a drag puts the card back, and releasing the " +
        "button then does not open it",
      pageId: "ui",
      run: async (page) => {
        const kanban = await kanbanDemo(page)
        const from = await kanban.middle(kanban.handle("notes"))
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(from.x + 30, from.y + 10, { steps: 4 })
        await kanban.liveIs("Picked up Write the release notes. To do, position 1 of 3.")
        await page.keyboard.press("Escape")
        await kanban.liveIs("Write the release notes is back in To do, position 1 of 3.")
        await page.mouse.move(from.x, from.y, { steps: 4 })
        await page.mouse.up()
        await twoFrames(page)
        const after = await kanban.read()
        if (after.lastMove !== "Last move through onMove: none yet") {
          throw new Error(`the cancelled drag reported a move: ${after.lastMove}`)
        }
        if (after.opened !== "Last card opened through onOpen: none yet") {
          throw new Error(`releasing after Escape opened the card: ${after.opened}`)
        }
        await kanban.handle("notes").click()
        await kanban.card.getByText("Last card opened through onOpen: Write the release notes", {
          exact: true,
        }).waitFor()
      },
    },
    {
      name:
        "KanbanBoard: a mouse drag of the first card to below the second one's middle reports " +
        "index 1 in its own column and keeps focus on it",
      pageId: "ui",
      run: async (page) => {
        const kanban = await kanbanDemo(page)
        const from = await kanban.middle(kanban.handle("notes"))
        const second = await kanban.handle("icons").boundingBox()
        if (second === null) throw new Error("the second card is not drawn")
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(from.x, Math.round(second.y + second.height * 0.75), { steps: 8 })
        await page.mouse.up()
        await kanban.movedTo("notes to todo at 1")
        await kanban.handle("notes").and(page.locator(":focus")).waitFor()
        const after = await kanban.read()
        if (JSON.stringify(after.columns.todo) !== `["icons","notes","search"]`) {
          throw new Error(`To do shows ${JSON.stringify(after.columns.todo)}`)
        }
        if (after.opened !== "Last card opened through onOpen: none yet") {
          throw new Error(`the drag also opened the card: ${after.opened}`)
        }
      },
    },
  ]
}

/** Collects the page's uncaught errors from now on. */
function pageErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  return () => {
    if (errors.length > 0) throw new Error(`the page threw: ${errors.join("; ")}`)
  }
}

/**
 * `KanbanBoard` given new `columns` or `items` while a card is held, as a live update or a filter
 * does (#1876): the hold ends and the card shows where the caller's data now puts it.
 */
function kanbanLiveUpdateSpecs(): Spec[] {
  return [
    {
      name:
        "KanbanBoard: a card carried by keyboard into a column that then disappears goes back to " +
        "its own column without an error, and the next pick-up and drop report a real move",
      pageId: "ui",
      run: async (page) => {
        const noErrors = pageErrors(page)
        const kanban = await kanbanDemo(page)
        await kanban.handle("notes").focus()
        await page.keyboard.press("Space")
        await kanban.liveIs("Picked up Write the release notes. To do, position 1 of 3.")
        for (let step = 0; step < 3; step++) await page.keyboard.press("ArrowRight")
        await kanban.liveIs("Write the release notes: Done, position 1 of 1.")
        await kanban.change({ columns: ["todo", "doing", "review"] })
        await twoFrames(page)
        noErrors()
        const after = await kanban.read()
        if (after.live !== "Write the release notes is back in To do, position 1 of 3.") {
          throw new Error(`the live region says "${after.live}"`)
        }
        if (JSON.stringify(after.columns.todo) !== `["notes","icons","search"]`) {
          throw new Error(`To do shows ${JSON.stringify(after.columns.todo)}`)
        }
        await kanban.handle("notes").and(page.locator(":focus")).waitFor()
        await page.keyboard.press("Space")
        await kanban.liveIs("Picked up Write the release notes. To do, position 1 of 3.")
        await page.keyboard.press("ArrowRight")
        await page.keyboard.press("Space")
        await kanban.movedTo("notes to doing at 0")
        noErrors()
      },
    },
    {
      name:
        "KanbanBoard: a card carried by keyboard while the columns are reordered goes back to " +
        "its own column, and the next Space picks it up again instead of reporting a move",
      pageId: "ui",
      run: async (page) => {
        const noErrors = pageErrors(page)
        const kanban = await kanbanDemo(page)
        await kanban.handle("notes").focus()
        await page.keyboard.press("Space")
        await page.keyboard.press("ArrowRight")
        await kanban.liveIs("Write the release notes: Doing, position 1 of 2.")
        await kanban.change({ columns: ["doing", "todo", "review", "done"] })
        await twoFrames(page)
        noErrors()
        const after = await kanban.read()
        if (after.live !== "Write the release notes is back in To do, position 1 of 3.") {
          throw new Error(`the live region says "${after.live}"`)
        }
        await page.keyboard.press("Space")
        await twoFrames(page)
        const again = await kanban.read()
        if (again.lastMove !== "Last move through onMove: none yet") {
          throw new Error(`Space reported a move: ${again.lastMove}`)
        }
        if (again.live !== "Picked up Write the release notes. To do, position 1 of 3.") {
          throw new Error(`after Space the live region says "${again.live}"`)
        }
        noErrors()
      },
    },
    {
      name: "KanbanBoard: a mouse drag whose column disappears under the pointer ends there; the " +
        "release reports no move and leaves no floating card",
      pageId: "ui",
      run: async (page) => {
        const noErrors = pageErrors(page)
        const kanban = await kanbanDemo(page)
        const from = await kanban.middle(kanban.handle("notes"))
        const to = await kanban.middle(kanban.list("doing"))
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(to.x, to.y, { steps: 10 })
        await kanban.card.locator(`[data-kanban-column="doing"] [data-kanban-indicator]`).waitFor()
        await kanban.change({ columns: ["todo"] })
        await twoFrames(page)
        await page.mouse.up()
        await twoFrames(page)
        noErrors()
        const after = await kanban.read()
        if (after.lastMove !== "Last move through onMove: none yet") {
          throw new Error(`the release reported a move: ${after.lastMove}`)
        }
        if (await kanban.card.locator("[data-kanban-dragging]").count() > 0) {
          throw new Error("the floating copy of the card is left on the page")
        }
        if (after.live !== "Write the release notes is back in To do, position 1 of 3.") {
          throw new Error(`the live region says "${after.live}"`)
        }
      },
    },
    {
      name: "KanbanBoard: a mouse drag ended by a live update and released over the dragged card " +
        "does not open it, and the next plain click on a card does (#1890)",
      pageId: "ui",
      run: async (page) => {
        const noErrors = pageErrors(page)
        const kanban = await kanbanDemo(page)
        const from = await kanban.middle(kanban.handle("notes"))
        const to = await kanban.middle(kanban.list("doing"))
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(to.x, to.y, { steps: 10 })
        await kanban.card.locator(`[data-kanban-column="doing"] [data-kanban-indicator]`).waitFor()
        // Done goes and To do stays in place: when the columns were reordered instead, this spec
        // passed even without the fix, as the release fired no click on the card.
        await kanban.change({ columns: ["todo", "doing", "review"] })
        await kanban.liveIs("Write the release notes is back in To do, position 1 of 3.")
        const back = await kanban.middle(kanban.handle("notes"))
        await page.mouse.move(back.x, back.y, { steps: 10 })
        await page.mouse.up()
        await twoFrames(page)
        noErrors()
        const after = await kanban.read()
        if (after.opened !== "Last card opened through onOpen: none yet") {
          throw new Error(`the release opened the card: ${after.opened}`)
        }
        if (after.lastMove !== "Last move through onMove: none yet") {
          throw new Error(`the release reported a move: ${after.lastMove}`)
        }
        await kanban.handle("icons").click()
        await kanban.card.getByText("Last card opened through onOpen: Draw the empty-state icon", {
          exact: true,
        }).waitFor()
      },
    },
    {
      name:
        "KanbanBoard: a card carried by keyboard that the caller moves to another column shows " +
        "there, and the next Space picks it up there instead of reporting a move",
      pageId: "ui",
      run: async (page) => {
        const noErrors = pageErrors(page)
        const kanban = await kanbanDemo(page)
        await kanban.handle("notes").focus()
        await page.keyboard.press("Space")
        await page.keyboard.press("ArrowRight")
        await page.keyboard.press("ArrowRight")
        await kanban.liveIs("Write the release notes: Review, position 1 of 2.")
        await kanban.change({ moveItem: { id: "notes", column: "doing" } })
        await twoFrames(page)
        noErrors()
        const after = await kanban.read()
        if (after.live !== "Write the release notes is back in Doing, position 1 of 2.") {
          throw new Error(`the live region says "${after.live}"`)
        }
        if (JSON.stringify(after.columns.doing) !== `["notes","export"]`) {
          throw new Error(`Doing shows ${JSON.stringify(after.columns.doing)}`)
        }
        await kanban.handle("notes").and(page.locator(":focus")).waitFor()
        await page.keyboard.press("Space")
        await twoFrames(page)
        const again = await kanban.read()
        if (again.lastMove !== "Last move through onMove: none yet") {
          throw new Error(`Space reported a move: ${again.lastMove}`)
        }
        if (again.live !== "Picked up Write the release notes. Doing, position 1 of 2.") {
          throw new Error(`after Space the live region says "${again.live}"`)
        }
        noErrors()
      },
    },
    {
      name: "KanbanBoard: a mouse drag of a card that the caller moves to another column ends " +
        "there; the release reports no move and leaves no floating card",
      pageId: "ui",
      run: async (page) => {
        const noErrors = pageErrors(page)
        const kanban = await kanbanDemo(page)
        const from = await kanban.middle(kanban.handle("notes"))
        // Review's centre is in the board's auto-scroll zone. Aim a quarter of the way
        // across its list so Done cannot scroll under the pointer before the caller moves Notes.
        const review = await kanban.list("review").boundingBox()
        if (review === null) throw new Error("the Review list is not drawn")
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(review.x + review.width / 4, from.y, { steps: 10 })
        await kanban.card.locator(`[data-kanban-column="review"] [data-kanban-indicator]`).waitFor()
        await kanban.change({ moveItem: { id: "notes", column: "doing" } })
        await twoFrames(page)
        await page.mouse.up()
        await twoFrames(page)
        noErrors()
        const after = await kanban.read()
        if (after.lastMove !== "Last move through onMove: none yet") {
          throw new Error(`the release reported a move: ${after.lastMove}`)
        }
        if (await kanban.card.locator("[data-kanban-dragging]").count() > 0) {
          throw new Error("the floating copy of the card is left on the page")
        }
        if (after.live !== "Write the release notes is back in Doing, position 1 of 2.") {
          throw new Error(`the live region says "${after.live}"`)
        }
        if (JSON.stringify(after.columns.doing) !== `["notes","export"]`) {
          throw new Error(`Doing shows ${JSON.stringify(after.columns.doing)}`)
        }
      },
    },
    {
      name:
        "KanbanBoard: once the card held by keyboard leaves the items, a mouse drag of another " +
        "card works and reports its move",
      pageId: "ui",
      run: async (page) => {
        const noErrors = pageErrors(page)
        const kanban = await kanbanDemo(page)
        await kanban.handle("notes").focus()
        await page.keyboard.press("Space")
        await kanban.liveIs("Picked up Write the release notes. To do, position 1 of 3.")
        // Chromium fires `blur` on a focused card as it leaves the page, and that blur alone puts
        // the card down; a browser may fire none. Swallowed here, the board must end the hold.
        await page.evaluate(() =>
          addEventListener("blur", (event) => event.stopImmediatePropagation(), { capture: true })
        )
        await kanban.change({ removeItem: "notes" })
        await kanban.card.locator(`[data-kanban-item="notes"]`).waitFor({ state: "detached" })
        const from = await kanban.middle(kanban.handle("icons"))
        const below = await kanban.handle("search").boundingBox()
        if (below === null) throw new Error("the last card of To do is not drawn")
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(from.x, Math.round(below.y + below.height * 0.75), { steps: 8 })
        await page.mouse.up()
        await twoFrames(page)
        const after = await kanban.read()
        if (after.lastMove !== "Last move through onMove: icons to todo at 1") {
          throw new Error(`the drag reported: ${after.lastMove}`)
        }
        noErrors()
      },
    },
  ]
}

/**
 * `KanbanBoard` moved without dragging: the always-visible Move menu, synthetic clicks without
 * `onOpen`, and layout/accessibility at phone and desktop widths in light, dark and RTL.
 */
function kanbanNoDragSpecs(): Spec[] {
  const moveButton = (card: ReturnType<Page["locator"]>, id: string) =>
    card.locator(`[data-kanban-item="${id}"] [data-kanban-move] button[aria-haspopup="menu"]`)
  const openMoveMenu = async (
    page: Page,
    card: ReturnType<Page["locator"]>,
    id: string,
  ) => {
    const trigger = moveButton(card, id)
    await trigger.scrollIntoViewIfNeeded()
    await trigger.click()
    const menu = card.locator(`[data-kanban-item="${id}"] [data-kanban-move] [role="menu"]`)
    await menu.waitFor()
    await twoFrames(page)
    return menu
  }
  const menuItem = (menu: ReturnType<Page["locator"]>, name: string) =>
    menu.getByRole("menuitem", { name, exact: true })

  return [
    {
      name: "KanbanBoard: the Move menu moves cards down, to another column, and up by click/tap " +
        "only, disables boundary items, announces each move, keeps focus on the Move button, and " +
        "never fires onOpen",
      pageId: "ui",
      run: async (page) => {
        const kanban = await kanbanDemo(page)

        // Check disabled ends on top and bottom cards of To do.
        let menu = await openMoveMenu(page, kanban.card, "notes")
        if (!(await menuItem(menu, "Move up").isDisabled())) {
          throw new Error("Move up is enabled on the first card in To do")
        }
        if (await menuItem(menu, "Move down").isDisabled()) {
          throw new Error("Move down is disabled on the first card in To do")
        }
        await menuItem(menu, "Move down").click()
        await kanban.movedTo("notes to todo at 1")
        await kanban.liveIs("Write the release notes: To do, position 2 of 3.")
        try {
          await moveButton(kanban.card, "notes").and(page.locator(":focus")).waitFor({
            timeout: 3000,
          })
        } catch {
          const active = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120))
          throw new Error(`after Move down, focus was on: ${active}`)
        }
        let after = await kanban.read()
        if (JSON.stringify(after.columns.todo) !== `["icons","notes","search"]`) {
          throw new Error(`To do after Move down: ${JSON.stringify(after.columns.todo)}`)
        }
        if (after.opened !== "Last card opened through onOpen: none yet") {
          throw new Error(`Move down fired onOpen: ${after.opened}`)
        }

        // Last card in To do has Move down disabled.
        menu = await openMoveMenu(page, kanban.card, "search")
        if (!(await menuItem(menu, "Move down").isDisabled())) {
          throw new Error("Move down is enabled on the last card in To do")
        }
        await page.keyboard.press("Escape")
        try {
          await moveButton(kanban.card, "search").and(page.locator(":focus")).waitFor({
            timeout: 3000,
          })
        } catch {
          const active = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120))
          throw new Error(`after Escape on search, focus was on: ${active}`)
        }

        // Cross-column move places the card at the top of the target column and keeps focus.
        menu = await openMoveMenu(page, kanban.card, "notes")
        await menuItem(menu, "Move to Doing").click()
        await kanban.movedTo("notes to doing at 0")
        await kanban.liveIs("Write the release notes: Doing, position 1 of 2.")
        try {
          await moveButton(kanban.card, "notes").and(page.locator(":focus")).waitFor({
            timeout: 3000,
          })
        } catch {
          const active = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120))
          throw new Error(`after Move to Doing, focus was on: ${active}`)
        }
        after = await kanban.read()
        if (
          JSON.stringify(after.columns.todo) !== `["icons","search"]` ||
          JSON.stringify(after.columns.doing) !== `["notes","export"]`
        ) {
          throw new Error(`columns after Move to Doing: ${JSON.stringify(after.columns)}`)
        }
        if (after.opened !== "Last card opened through onOpen: none yet") {
          throw new Error(`Move to Doing fired onOpen: ${after.opened}`)
        }

        // Moving the second card in Doing up puts it at index 0.
        menu = await openMoveMenu(page, kanban.card, "export")
        await menuItem(menu, "Move up").click()
        await kanban.movedTo("export to doing at 0")
        await kanban.liveIs("Export to CSV: Doing, position 1 of 2.")
        await moveButton(kanban.card, "export").and(page.locator(":focus")).waitFor()
        after = await kanban.read()
        if (JSON.stringify(after.columns.doing) !== `["export","notes"]`) {
          throw new Error(`Doing after Move up: ${JSON.stringify(after.columns.doing)}`)
        }
        if (after.opened !== "Last card opened through onOpen: none yet") {
          throw new Error(`Move up fired onOpen: ${after.opened}`)
        }

        // Clicking blank space blurs the Move button to document.body and clears the kept target
        // via onFocusOut, so a later re-render without moving focus does not pull focus back.
        await kanban.card.locator(`[data-e2e="kanban-last-move"]`).click()
        await twoFrames(page)
        await kanban.change({ columns: ["todo", "doing", "review", "done"] })
        await twoFrames(page)
        const afterBlur = await page.evaluate(() => document.activeElement?.tagName ?? "")
        if (afterBlur !== "BODY") {
          throw new Error(`after blank-space click and re-render, focus was on: ${afterBlur}`)
        }
      },
    },
    {
      name: "KanbanBoard: without onOpen a synthetic click (detail 0) picks up and drops a card " +
        "with aria-pressed while a plain mouse click does nothing, with onOpen a click opens it, " +
        "and Escape reaches the parent only when no card is held",
      pageId: "ui",
      run: async (page) => {
        const kanban = await kanbanDemo(page)
        const toggle = kanban.card.locator(`[data-e2e="kanban-open-toggle"]`)
        await toggle.uncheck()
        await twoFrames(page)

        const notes = kanban.handle("notes")
        const readInstructions = () =>
          notes.evaluate((el) => {
            const id = el.getAttribute("aria-describedby")
            return id ? document.getElementById(id)?.textContent?.trim() ?? "" : ""
          })
        if (!(await readInstructions()).startsWith("Press Space or Enter to pick the card up")) {
          throw new Error(`unexpected instructions without onOpen: "${await readInstructions()}"`)
        }
        if ((await notes.getAttribute("aria-pressed")) !== "false") {
          throw new Error("aria-pressed is not false at rest")
        }

        // Plain mouse click without onOpen does nothing.
        await notes.click()
        await twoFrames(page)
        const plain = await kanban.read()
        if (
          plain.live !== "" ||
          plain.lastMove !== "Last move through onMove: none yet" ||
          plain.opened !== "Last card opened through onOpen: none yet" ||
          (await notes.getAttribute("aria-pressed")) !== "false"
        ) {
          throw new Error(`plain click without onOpen acted: ${JSON.stringify(plain)}`)
        }

        // Synthetic click (detail: 0) picks up, ArrowRight moves, second synthetic click drops.
        await notes.focus()
        await notes.dispatchEvent("click", { detail: 0, bubbles: true, cancelable: true })
        await kanban.liveIs("Picked up Write the release notes. To do, position 1 of 3.")
        if ((await notes.getAttribute("aria-pressed")) !== "true") {
          throw new Error("aria-pressed did not become true on synthetic pick-up")
        }
        await page.keyboard.press("ArrowRight")
        await kanban.liveIs("Write the release notes: Doing, position 1 of 2.")
        if ((await notes.getAttribute("aria-pressed")) !== "true") {
          throw new Error("aria-pressed did not stay true while moved")
        }
        await notes.dispatchEvent("click", { detail: 0, bubbles: true, cancelable: true })
        await kanban.movedTo("notes to doing at 0")
        await kanban.liveIs("Dropped Write the release notes in Doing, position 1 of 2.")
        if ((await notes.getAttribute("aria-pressed")) !== "false") {
          throw new Error("aria-pressed did not return to false after synthetic drop")
        }

        // Turning onOpen back on updates the spoken instructions and restores plain click opening.
        await toggle.check()
        await twoFrames(page)
        if (!(await readInstructions()).startsWith("Press Enter or click to open the card")) {
          throw new Error(`unexpected instructions with onOpen: "${await readInstructions()}"`)
        }
        await notes.click()
        await kanban.card.getByText("Last card opened through onOpen: Write the release notes", {
          exact: true,
        }).waitFor()
        if ((await notes.getAttribute("aria-pressed")) !== "false") {
          throw new Error("aria-pressed changed when opening a card")
        }
        const escapes = await kanban.card.evaluateHandle((parent) => {
          let count = 0
          parent.addEventListener("keydown", (event) => {
            if (event instanceof KeyboardEvent && event.key === "Escape") count++
          })
          return () => count
        })
        await notes.focus()
        await page.keyboard.press("Space")
        await kanban.liveIs("Picked up Write the release notes. Doing, position 1 of 2.")
        if ((await notes.getAttribute("aria-pressed")) !== "true") {
          throw new Error("aria-pressed did not become true on Space lift")
        }
        await page.keyboard.press("Escape")
        if ((await notes.getAttribute("aria-pressed")) !== "false") {
          throw new Error("aria-pressed did not return to false after Escape")
        }
        if (await escapes.evaluate((count) => count()) !== 0) {
          throw new Error("Escape reached the parent while cancelling a keyboard move")
        }
        await notes.and(page.locator(":focus")).waitFor()
        await page.keyboard.press("Escape")
        if (await escapes.evaluate((count) => count()) !== 1) {
          throw new Error("Expected exactly one Escape at the parent with no card held")
        }
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name:
        `KanbanBoard Move menu (${colorScheme}): target size and overflow at 360, 390 and 1440 px, ` +
        "and axe-clean at 390 px",
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        if (colorScheme === "dark") {
          await page.locator("html.dark").waitFor({ state: "attached" })
        }
        const notes: string[] = []
        for (const width of [360, 390, 1440]) {
          await page.setViewportSize({ width, height: 844 })
          const kanban = await kanbanDemo(page)
          await twoFrames(page)
          const trigger = moveButton(kanban.card, "notes")
          const box = await trigger.boundingBox()
          const minSize = width < 640 ? 44 : 36
          if (box === null || box.width < minSize || box.height < minSize) {
            throw new Error(
              `${colorScheme} ${width}px: Move button box ${
                JSON.stringify(box)
              }, wanted >= ${minSize}`,
            )
          }
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          )
          if (overflow > 0) {
            throw new Error(`${colorScheme} ${width}px: page overflows sideways by ${overflow} px`)
          }
          if (width === 390) {
            const passed = await axeCleanIn(page, "#demo-KanbanBoard")
            const menu = await openMoveMenu(page, kanban.card, "notes")
            const menuBox = await menu.boundingBox()
            const boardBox = await kanban.board.boundingBox()
            const menuBottom = menuBox === null ? 0 : menuBox.y + menuBox.height
            const boardBottom = boardBox === null ? 0 : boardBox.y + boardBox.height
            const clipped = menuBox !== null && boardBox !== null && menuBottom > boardBottom + 1
            const menuSel =
              `#demo-KanbanBoard [data-kanban-item="notes"] [data-kanban-move] [role="menu"]`
            const openPassed = await axeCleanIn(page, menuSel)
            await page.keyboard.press("Escape")
            notes.push(
              `${width}px: ${passed}/${openPassed}${
                clipped
                  ? ` [board clips open menu bottom ${Math.round(menuBottom)} > ${
                    Math.round(boardBottom)
                  }]`
                  : ""
              }`,
            )
          } else {
            notes.push(`${width}px: box ${Math.round(box.width)}x${Math.round(box.height)}`)
          }
        }
        return notes.join("; ")
      },
    })),
    {
      name:
        "KanbanBoard Move menu (RTL): target size at 360, 390 and 1440 px, board axe-clean at " +
        "390 px and open menu axe-clean at 1440 px",
      pageId: "ui",
      run: async (page) => {
        await showArabic(page, "#demo-KanbanBoard")
        const notes: string[] = []
        for (const width of [360, 390, 1440]) {
          await page.setViewportSize({ width, height: 844 })
          const kanban = await kanbanDemo(page)
          await twoFrames(page)
          const trigger = moveButton(kanban.card, "notes")
          const box = await trigger.boundingBox()
          const minSize = width < 640 ? 44 : 36
          if (box === null || box.width < minSize || box.height < minSize) {
            throw new Error(`RTL ${width}px: Move button box ${JSON.stringify(box)}`)
          }
          if (width === 360) {
            notes.push(`360px: box ${Math.round(box.width)}x${Math.round(box.height)}`)
            continue
          }
          if (width === 390) {
            const passed = await axeCleanIn(page, "#demo-KanbanBoard")
            notes.push(`390px: ${passed}`)
          } else {
            await openMoveMenu(page, kanban.card, "notes")
            const menuSel =
              `#demo-KanbanBoard [data-kanban-item="notes"] [data-kanban-move] [role="menu"]`
            const openPassed = await axeCleanIn(page, menuSel)
            await page.keyboard.press("Escape")
            notes.push(`1440px: ${openPassed}`)
          }
        }
        return notes.join("; ")
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...kanbanDragSpecs(),
  ...kanbanLiveUpdateSpecs(),
  ...kanbanNoDragSpecs(),
]
