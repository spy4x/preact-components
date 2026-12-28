import { h } from "preact"
import { render as renderToString } from "preact-render-to-string"
import type { Page } from "playwright-core"
import { ScreenTour } from "@spy4x/preact-ui/screen-tour"
import { hold } from "../../checks/harness.ts"
import { axeCleanIn } from "../axe-clean.ts"
import type { Spec } from "../runner.ts"

/** The guide's browser `ScreenTour`, its tab named `name`, and the panel that tab controls. */
function screenTourStep(page: Page, name: string) {
  const card = page.locator("#demo-ScreenTour")
  const tab = card.getByRole("tablist", { name: "Pages of the app" }).getByRole("tab", {
    name,
    exact: true,
  })
  return {
    card,
    tab,
    /** Waits until this step is the selected one and owns the focus. */
    isSelectedAndFocused: () =>
      tab.and(page.locator(`[aria-selected="true"][tabindex="0"]:focus`)).waitFor(),
  }
}

/**
 * `ScreenTour`: the keyboard, `onSelect`, screenshots that load on first pick, the lightbox, the
 * reduced-motion switch, and a tab row that scrolls inside itself at 390 px. The guide's card clips
 * what overflows it, so the page-width read below only catches a tour that escapes the card.
 */
function screenTourSpecs(): Spec[] {
  return [
    {
      name: "ScreenTour: arrows, Up and Down, Home and End move the selection and the focus, " +
        "wrapping, and show only the selected step's text",
      pageId: "ui",
      run: async (page) => {
        const dashboard = screenTourStep(page, "Dashboard")
        await dashboard.tab.click()
        await dashboard.isSelectedAndFocused()
        const moves: [string, string][] = [
          ["ArrowRight", "Alerts"],
          ["ArrowDown", "Schedules"],
          ["End", "Users"],
          ["ArrowRight", "Dashboard"],
          ["ArrowUp", "Users"],
          ["Home", "Dashboard"],
          ["ArrowLeft", "Users"],
        ]
        for (const [key, name] of moves) {
          await page.keyboard.press(key)
          await screenTourStep(page, name).isSelectedAndFocused()
        }
        const card = dashboard.card
        await card.locator("#guide-tour-users-panel").waitFor({ state: "visible" })
        await card.locator("#guide-tour-alerts-panel").waitFor({ state: "hidden" })
        await card.locator("#guide-tour-dashboard-panel").waitFor({ state: "hidden" })
      },
    },
    {
      name: "ScreenTour: onSelect reports a picked step, and nothing before the first pick",
      pageId: "ui",
      run: async (page) => {
        const alerts = screenTourStep(page, "Alerts")
        const picked = alerts.card.locator(`[data-e2e="screen-tour-picked"]`)
        await picked.getByText("onSelect: not called yet", { exact: true }).waitFor()
        await alerts.tab.click()
        await picked.getByText("onSelect: guide-tour-alerts, 1 call", { exact: true }).waitFor()
      },
    },
    {
      name: "ScreenTour: a click on the selected tab does not call onSelect again",
      pageId: "ui",
      run: async (page) => {
        const alerts = screenTourStep(page, "Alerts")
        const picked = alerts.card.locator(`[data-e2e="screen-tour-picked"]`)
        await alerts.tab.click()
        await picked.getByText("onSelect: guide-tour-alerts, 1 call", { exact: true }).waitFor()
        await alerts.tab.click()
        // A third pick shows the count: 2 calls when the second click on Alerts was not counted.
        await screenTourStep(page, "Schedules").tab.click()
        await picked.getByText(/^onSelect: guide-tour-schedules, \d+ calls$/).waitFor()
        const text = await picked.textContent()
        if (text !== "onSelect: guide-tour-schedules, 2 calls") throw new Error(`read "${text}"`)
      },
    },
    {
      name: "ScreenTour: Tab right after an arrow key lands on the new step's panel, not on the " +
        "fading one",
      pageId: "ui",
      run: async (page) => {
        const dashboard = screenTourStep(page, "Dashboard")
        await dashboard.tab.click()
        await dashboard.isSelectedAndFocused()
        // Both presses in one task, well inside the 150 ms fade.
        await page.keyboard.press("ArrowRight")
        await page.keyboard.press("Tab")
        const panel = dashboard.card.locator("#guide-tour-alerts-panel")
        await panel.and(page.locator(":focus")).waitFor().catch(async () => {
          const focused = await page.evaluate(() => document.activeElement?.id ?? "")
          throw new Error(`focus is on "${focused || "body"}", expected the Alerts panel`)
        })
        // Past the fade, the focus is still there rather than dropped to the page.
        await hold(400)
        const after = await page.evaluate(() => document.activeElement?.id ?? "")
        if (after !== "guide-tour-alerts-panel") throw new Error(`focus moved to "${after}"`)
      },
    },
    {
      name: "ScreenTour: the server markup shows one step's text where scripts run, and every " +
        "step's text without them",
      pageId: "ui",
      run: async (page) => {
        const sheets = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLLinkElement>(`link[rel="stylesheet"]`)].map((link) =>
            link.href
          )
        )
        if (sheets.length === 0) throw new Error("the guide links no stylesheet")
        const tour = renderToString(h(ScreenTour, {
          frame: "browser",
          steps: ["one", "two", "three"].map((id, index) => ({
            id: `ssr-${id}`,
            label: id,
            text: `Text ${id}. `.repeat(index * 6 + 1),
            image: { src: "data:,", alt: `Screen ${id}`, width: 1280, height: 800 },
          })),
        }))
        const html = `<!doctype html><html><head>${
          sheets.map((href) => `<link rel="stylesheet" href="${href}">`).join("")
        }</head><body style="width: 390px">${tour}</body></html>`
        const browser = page.context().browser()
        if (browser === null) throw new Error("the page has no browser")
        const read = async (javaScriptEnabled: boolean) => {
          // Reduced motion: no fade runs while the stylesheet arrives, so the first read is final.
          const context = await browser.newContext({ javaScriptEnabled, reducedMotion: "reduce" })
          try {
            const bare = await context.newPage()
            await bare.setContent(html, { waitUntil: "load" })
            return await bare.locator(`[role="tabpanel"]`).evaluateAll((panels) => ({
              visible: panels.filter((panel) => getComputedStyle(panel).visibility === "visible")
                .length,
              stack: Math.round(panels[0].parentElement!.getBoundingClientRect().height),
              tallest: Math.round(Math.max(...panels.map((p) => p.getBoundingClientRect().height))),
              // The first step is the selected one in the server markup. Its own lines, not its
              // box: a grid item stretches to the cell, which the tallest panel would set.
              selected: Math.round(
                panels[0].lastElementChild!.getBoundingClientRect().bottom -
                  panels[0].getBoundingClientRect().top,
              ),
            }))
          } finally {
            await context.close()
          }
        }
        const scripted = await read(true)
        const bare = await read(false)
        // Where scripts run, the stack is as tall as the selected step's text alone, so a short
        // step leaves no gap under it (#991).
        if (scripted.visible !== 1 || scripted.stack !== scripted.selected) {
          throw new Error(
            `with scripts: ${JSON.stringify(scripted)}, expected one panel, the stack its height`,
          )
        }
        if (bare.visible !== 3 || bare.stack <= bare.tallest) {
          throw new Error(`without scripts: ${JSON.stringify(bare)}, expected three in a column`)
        }
        return `with scripts ${scripted.stack}px high, without ${bare.stack}px`
      },
    },
    {
      name: "ScreenTour: only the first screenshot is in the page until another step is picked",
      pageId: "ui",
      run: async (page) => {
        const schedules = screenTourStep(page, "Schedules")
        const tour = schedules.card.locator(`[role="tablist"][aria-label="Pages of the app"]`)
          .locator("xpath=..")
        const images = tour.locator("img[data-screen-tour-image]")
        await images.first().waitFor({ state: "attached" })
        const before = await images.evaluateAll((all) =>
          all.map((image) => image.getAttribute("data-screen-tour-image"))
        )
        if (before.join() !== "guide-tour-dashboard") {
          throw new Error(`before a pick the page holds ${before.join(", ")}`)
        }
        await schedules.tab.click()
        await tour.locator(`img[data-screen-tour-image="guide-tour-schedules"]`).waitFor()
        const after = await images.count()
        if (after !== 2) throw new Error(`after one pick the page holds ${after} screenshots`)
        return "1 screenshot, then 2 after picking Schedules"
      },
    },
    {
      name: "ScreenTour: View full size opens the lightbox on the selected screenshot, and Next " +
        "moves the tour along with it",
      pageId: "ui",
      run: async (page) => {
        const alerts = screenTourStep(page, "Alerts")
        await alerts.tab.click()
        const tour = alerts.card.locator(`[role="tablist"][aria-label="Pages of the app"]`)
          .locator("xpath=..")
        await tour.getByRole("link", { name: "View full size", exact: true }).click()
        const dialog = page.locator("dialog[open]")
        await dialog.getByText("The alerts list, newest first", { exact: true }).first().waitFor()
        await dialog.getByRole("button", { name: "Next image", exact: true }).click()
        await dialog.getByText("The schedules calendar", { exact: true }).first().waitFor()
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "detached" })
        await screenTourStep(page, "Schedules").tab.and(page.locator(`[aria-selected="true"]`))
          .waitFor()
      },
    },
    ...(["reduce", "no-preference"] as const).map((motion): Spec => ({
      name: `ScreenTour: the screenshots ${
        motion === "reduce" ? "switch at once under reduced motion" : "cross-fade in 150 ms"
      }`,
      pageId: "ui",
      run: async (page) => {
        await page.emulateMedia({ reducedMotion: motion })
        const image = page.locator(`#demo-ScreenTour img[data-screen-tour-image]`).first()
        await image.waitFor()
        const duration = await image.evaluate((node) => getComputedStyle(node).transitionDuration)
        const expected = motion === "reduce" ? "0s" : "0.15s"
        if (duration !== expected) throw new Error(`transition ${duration}, expected ${expected}`)
        return `transition-duration ${duration}`
      },
    })),
    {
      name: "ScreenTour at 390 px: the line above the frame names the selected step's group and " +
        "follows the selection; from 1024 px the column's labels take over and it hides",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const dashboard = screenTourStep(page, "Dashboard")
        const tour = dashboard.tab.locator("xpath=../..")
        const line = tour.locator("[data-screen-tour-group]")
        await line.scrollIntoViewIfNeeded()
        await line.filter({ hasText: /^Monitor$/ }).waitFor({ state: "visible" })
        await screenTourStep(page, "Schedules").tab.click()
        await line.filter({ hasText: /^Automate$/ }).waitFor({ state: "visible" })
        await page.setViewportSize({ width: 1440, height: 900 })
        await line.waitFor({ state: "hidden" })
      },
    },
    ...([390, 1440] as const).map((width): Spec => ({
      name: `ScreenTour at ${width} px: a step without text leaves no more room above View full ` +
        "size than a step with text does",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 900 })
        const tour = screenTourStep(page, "Dashboard").tab.locator("xpath=../..")
        const button = tour.locator("[data-screen-tour-full-size]")
        await button.scrollIntoViewIfNeeded()
        /**
         * The space between the selected step's last line and View full size, in px: its lines, not
         * its box, which a grid cell stretches to the tallest panel.
         */
        const space = () =>
          button.evaluate((link) => {
            const panel = link.parentElement!.querySelector(
              `[role="tabpanel"]:not([tabindex="-1"])`,
            )!
            return link.getBoundingClientRect().top -
              panel.lastElementChild!.getBoundingClientRect().bottom
          })
        const withText = await space()
        await screenTourStep(page, "Users").tab.click()
        await tour.locator(`[role="tabpanel"][id="guide-tour-users-panel"]:not([tabindex="-1"])`)
          .waitFor()
        const withoutText = await space()
        if (Math.abs(withoutText - withText) > 0.5) {
          throw new Error(`${withoutText}px above the button without text, ${withText}px with`)
        }
      },
    })),
    // 420 px draws the phone at its full 320 px, whatever the scrollbar takes; at 390 px a classic
    // scrollbar can make it a little narrower, and at 1440 px its column is narrower.
    ...([390, 420, 1440] as const).map((width): Spec => ({
      name:
        `ScreenTour in the phone frame at ${width} px: a shot shorter than 9:19, a 9:19 one and ` +
        "a taller one each show whole in their own shape, and the phone keeps its height from " +
        "the first step",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 900 })
        const tour = page.locator("#demo-ScreenTour").getByRole("tablist", {
          name: "Steps to a clip",
        }).locator("xpath=..")
        await tour.scrollIntoViewIfNeeded()
        const steps = [
          ["Pick a template", "guide-tour-pick"],
          ["Record", "guide-tour-record"],
          ["Watch", "guide-tour-watch"],
        ]
        const said: string[] = []
        let firstPhone: number | undefined
        for (const [name, id] of steps) {
          await tour.getByRole("tab", { name, exact: true }).click()
          const shown = await tour.locator(`img[data-screen-tour-image="${id}"]`).evaluate(
            async (img: HTMLImageElement) => {
              await img.decode()
              const box = img.getBoundingClientRect()
              const screen = img.closest(`[class*="overflow-hidden"]`)!
              const style = getComputedStyle(img)
              // The drawn picture, which `object-fit` scales past the element's box, placed by
              // `object-position`; under `fill` it is the box itself.
              const fit = style.objectFit
              const scale = (fit === "cover" ? Math.max : Math.min)(
                box.width / img.naturalWidth,
                box.height / img.naturalHeight,
              )
              const drawn = fit === "cover" || fit === "contain"
                ? { width: img.naturalWidth * scale, height: img.naturalHeight * scale }
                : { width: box.width, height: box.height }
              const [x, y] = style.objectPosition.split(" ").map((part) => parseFloat(part) / 100)
              const left = box.left + (box.width - drawn.width) * x
              const top = box.top + (box.height - drawn.height) * y
              return {
                drawn: { left, top, right: left + drawn.width, bottom: top + drawn.height },
                screen: screen.getBoundingClientRect().toJSON() as DOMRect,
                phone: screen.parentElement!.getBoundingClientRect().toJSON() as DOMRect,
                ratio: drawn.width / drawn.height,
                natural: img.naturalWidth / img.naturalHeight,
              }
            },
          )
          const { drawn, screen } = shown
          const where = `${name}: drawn ${JSON.stringify(drawn)}, screen ${JSON.stringify(screen)}`
          if (
            drawn.top < screen.top - 0.5 || drawn.bottom > screen.bottom + 0.5 ||
            drawn.left < screen.left - 0.5 || drawn.right > screen.right + 0.5
          ) throw new Error(`the shot runs past the screen, ${where}`)
          if (Math.abs(shown.ratio / shown.natural - 1) > 0.01) {
            throw new Error(`the shot is drawn at ${shown.ratio}, not its own ${shown.natural}`)
          }
          if (width === 420 && Math.abs(shown.phone.width - 320) > 0.5) {
            throw new Error(`the phone is ${shown.phone.width}px wide, not its full 320px`)
          }
          firstPhone ??= shown.phone.height
          if (Math.abs(shown.phone.height - firstPhone) > 0.5) {
            throw new Error(
              `the phone went from ${firstPhone}px to ${shown.phone.height}px high on ${name}`,
            )
          }
          said.push(`${name} ${Math.round(drawn.bottom - drawn.top)}px high`)
        }
        return `${said.join(", ")}, phone ${firstPhone}px`
      },
    })),
    ...([390, 1440] as const).map((width): Spec => ({
      name: `WindowFrame's phone around text keeps its 9:19 shape at ${width} px`,
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width, height: 900 })
        const phone = page.locator("#demo-WindowFrame figure").filter({ hasText: "A phone" })
          .locator(":scope > div")
        await phone.scrollIntoViewIfNeeded()
        const box = (await phone.boundingBox())!
        // The screen inside the bezel is the 9:19 box, which leaves the body 0.9 px taller.
        if (Math.abs(box.height - box.width * 19 / 9) > 1) {
          throw new Error(`the phone is ${box.width}×${box.height}, not 9:19`)
        }
        return `${box.width}×${box.height}`
      },
    })),
    {
      name: "ScreenTour in the phone frame: nothing of the notch covers the screenshot's top 40 px",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const image = page.locator("#demo-ScreenTour").getByRole("tablist", {
          name: "Steps to a clip",
        }).locator("xpath=..").locator("img[data-screen-tour-image]").first()
        await image.scrollIntoViewIfNeeded()
        const covered = await image.evaluate((element) => {
          // Centred, so the guide's sticky header covers none of the image's top.
          element.scrollIntoView({ block: "center" })
          const box = element.getBoundingClientRect()
          const misses: string[] = []
          for (const y of [1, 10, 20, 30, 39]) {
            for (const x of [0.2, 0.5, 0.8]) {
              const hit = document.elementFromPoint(box.left + box.width * x, box.top + y)
              if (hit !== element) misses.push(`${y}px at ${x}: ${hit?.outerHTML.slice(0, 60)}`)
            }
          }
          return misses
        })
        if (covered.length > 0) throw new Error(`covered: ${covered.join("; ")}`)
      },
    },
    ...(["ltr", "rtl"] as const).map((dir): Spec => ({
      name: `ScreenTour in the phone frame at 1440 px (${dir.toUpperCase()}): ` +
        "the tab column and phone sit gap-6 apart",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.evaluate((value) => document.documentElement.setAttribute("dir", value), dir)
        const tour = page.locator("#demo-ScreenTour").getByRole("tablist", {
          name: "Steps to a clip",
        }).locator("xpath=..")
        await tour.scrollIntoViewIfNeeded()
        const gap = await tour.evaluate((root, value) => {
          const list = root.querySelector(`[role="tablist"]`)!.getBoundingClientRect()
          const phone = root.querySelector(`img[data-screen-tour-image]`)!
            .closest(`[class*="max-w-xs"]`)!.getBoundingClientRect()
          return value === "rtl" ? list.left - phone.right : phone.left - list.right
        }, dir)
        if (Math.abs(gap - 24) > 4) {
          throw new Error(`gap between tab column and phone is ${gap}px in ${dir}, expected ~24px`)
        }
        return `${dir} gap ${gap.toFixed(1)}px`
      },
    })),
    {
      name: "ScreenTour in the phone frame at 1440 px: the caption and View full size start at " +
        "the phone's left edge",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 1440, height: 900 })
        const tour = page.locator("#demo-ScreenTour").getByRole("tablist", {
          name: "Steps to a clip",
        }).locator("xpath=..")
        const image = tour.locator("img[data-screen-tour-image]").first()
        await image.scrollIntoViewIfNeeded()
        const edges = await image.evaluate((element) => {
          const phone = element.closest(`[class*="max-w-xs"]`)!.getBoundingClientRect()
          const root = element.closest(`[class*="lg:grid-cols"]`)!
          const caption = root.querySelector(`[role="tabpanel"]:not([tabindex="-1"]) p`)!
          const button = root.querySelector("[data-screen-tour-full-size]")!
          return {
            phone: phone.left,
            caption: caption.getBoundingClientRect().left,
            button: button.getBoundingClientRect().left,
          }
        })
        if (
          Math.abs(edges.caption - edges.phone) > 0.5 || Math.abs(edges.button - edges.phone) > 0.5
        ) throw new Error(`left edges: ${JSON.stringify(edges)}`)
      },
    },
    ...(["light", "dark"] as const).map((palette): Spec => ({
      name: `ScreenTour: at 390 px the tabs scroll inside their own row, and axe finds no ` +
        `violation at 390 and 1440 px, ${palette}`,
      pageId: "ui",
      colorScheme: palette,
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 900 })
        const row = page.locator(`#demo-ScreenTour [role="tablist"]`).first()
        await row.scrollIntoViewIfNeeded()
        // Scrolled by script: a row that only overflows, without scrolling, keeps `scrollLeft` at 0.
        const overflow = await row.evaluate((node) => {
          node.scrollLeft = 40
          const scrolled = node.scrollLeft
          node.scrollLeft = 0
          return {
            scrolled,
            page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          }
        })
        if (overflow.page > 0) throw new Error(`the page scrolls ${overflow.page}px sideways`)
        if (overflow.scrolled <= 0) throw new Error("the tab row does not scroll inside itself")
        await page.addStyleTag({ content: `[data-card-part="demo"] { background-image: none; }` })
        // At 390 px each tab row scrolls sideways so its last tab sits past the edge, where axe
        // cannot decide contrast. Scan the panels, readout and visible tabs with each row at its
        // start, then scroll each row to its end and scan its last tab.
        const panels = await axeCleanIn(page, [
          `#demo-ScreenTour [role="tabpanel"]`,
          `#demo-ScreenTour [data-e2e="screen-tour-picked"]`,
          `#demo-ScreenTour [role="tablist"] [role="tab"]:not(:last-of-type)`,
        ])
        await page.locator(`#demo-ScreenTour [role="tablist"]`).evaluateAll((lists) => {
          for (const list of lists) list.scrollLeft = list.scrollWidth
        })
        const lastTabs = await axeCleanIn(page, [
          "#guide-tour-users-tab",
          "#guide-tour-watch-tab",
        ])
        await page.locator(`#demo-ScreenTour [role="tablist"]`).evaluateAll((lists) => {
          for (const list of lists) list.scrollLeft = 0
        })
        // From 1024 px the tabs are a column with the group labels showing.
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.locator(`#demo-ScreenTour [role="tablist"] [role="none"]`).first()
          .waitFor({ state: "visible" })
        return `390 px: ${panels}, ${lastTabs}; 1440 px: ${await axeCleanIn(page, [
          "#demo-ScreenTour",
        ])}`
      },
    })),
    {
      name: "ScreenTour: Alt, Ctrl and Meta arrow chords do not change the step (#2457)",
      pageId: "ui",
      run: async (page) => {
        const dashboard = screenTourStep(page, "Dashboard")
        await dashboard.tab.click()
        await dashboard.isSelectedAndFocused()
        const prevented = await dashboard.tab.evaluate((tab) => {
          const send = (modifier: "altKey" | "ctrlKey" | "metaKey") =>
            !tab.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: "ArrowLeft",
                bubbles: true,
                cancelable: true,
                [modifier]: true,
              }),
            )
          return { alt: send("altKey"), ctrl: send("ctrlKey"), meta: send("metaKey") }
        })
        await hold(300)
        if (prevented.alt || prevented.ctrl || prevented.meta) {
          throw new Error(`modified arrow was prevented: ${JSON.stringify(prevented)}`)
        }
        await dashboard.isSelectedAndFocused()
      },
    },
  ]
}

export const specs: readonly Spec[] = [
  ...screenTourSpecs(),
]
