import type { Locator, Page } from "playwright-core"
import { scaleTimeout } from "../../checks/harness.ts"
import { COPY_BUTTON_CHECKMARK } from "../../checks/ui/shared.ts"
import type { Spec } from "../runner.ts"
import { contrast, type Layer, paintedRgb } from "./shared.ts"

/** `IconXMark`'s path, which `CopyButton` swaps in for its own glyph after a failed copy. */
const CROSS = "M6 18 18 6M6 6l12 12"

/** One `CopyButton` as it looked when its live region first said "Couldn't copy". */
interface FailedReading {
  /** The glyph's path: the first `<path>` in the button's `<svg>`. */
  icon: string | null
  /** The button's visible text. */
  text: string
  /** The polite live region right after the button. */
  region: string
}

/** What the page recorded: each button's reading, and every text the clipboard was asked for. */
interface FailedRecord {
  icon?: FailedReading
  titled?: FailedReading
  copied: string[]
}

/** One change of a `CopyButton` live region's text, as a `MutationObserver` in the page saw it. */
interface RegionChange {
  /** Which tagged button the region belongs to. */
  which: string
  /** The region's text after the change. */
  text: string
  /** `performance.now()` when the observer saw it. */
  at: number
  /** The button's glyph path in the same callback. */
  icon: string | null
  /** The button's visible text in the same callback. */
  label: string
}

/** One element's paint as layers, bottom first: what it is drawn on, and with its colour on top. */
interface Painted {
  ground: Layer[]
  text: Layer[]
}

/** What the page keeps for the specs: the region log, the texts copied and two late handles. */
interface Noted {
  copyLog: RegionChange[]
  copied: string[]
  copyContrast?: { label: Painted; cross: Painted; labelColor: string }
  copySuccessContrast?: {
    label: Painted
    icon: Painted
    titledIcon: Painted
    labelColor: string
    iconColor: string
    hasLabelClass: boolean
    hasIconClass: boolean
    hasTitledIconClass: boolean
  }
  slowReject?: (reason: unknown) => void
}

/** The shortest and longest a 1500ms confirmation may be seen for, timer and observer lag included. */
const COPY_WINDOW_MS = { min: 1_000, max: 2_200 } as const

/**
 * How long a region showed `message` the last time it did: from the change that put the message
 * there to the next change that emptied the region, in milliseconds; `null` when either is missing.
 */
function shownFor(log: readonly RegionChange[], which: string, message: string): number | null {
  const own = log.filter((change) => change.which === which)
  const start = own.findLastIndex((change) => change.text === message)
  if (start === -1) return null
  const end = own.slice(start + 1).find((change) => change.text === "")
  return end ? Math.round(end.at - own[start].at) : null
}

/** The three demo buttons, by the tags {@link arm} put on them. */
function demoButtons(page: Page): Record<"icon" | "titled" | "fails", Locator> {
  const tagged = (which: string) => page.locator(`[data-check-copy="${which}"]`)
  return { icon: tagged("icon"), titled: tagged("titled"), fails: tagged("fails") }
}

/**
 * Find the card's icon-only, titled and always-failing buttons (each wait throws when one is
 * missing), tag them, log every change of their live regions in the page, and replace the clipboard
 * and `document.execCommand`: the library falls back to `execCommand("copy")`, which succeeds in
 * headless Chromium, so without that second patch a rejected clipboard never shows a failure.
 */
async function arm(page: Page, clipboard: "resolves" | "rejects"): Promise<void> {
  const card = page.locator("#demo-CopyButton")
  await card.getByRole("button", { name: "Copy", exact: true }).waitFor()
  await card.getByRole("button", { name: "Copy number", exact: true }).waitFor()
  await card.getByRole("button", { name: "Copy, then fail", exact: true }).waitFor()
  await card.evaluate((root, works) => {
    const noted = globalThis as unknown as Noted
    noted.copyLog = []
    noted.copied = []
    const buttons = [...root.querySelectorAll("button")]
    const tagged = {
      icon: buttons.find((button) => button.getAttribute("aria-label") === "Copy"),
      titled: buttons.find((button) => button.textContent?.trim() === "Copy number"),
      fails: buttons.find((button) => button.textContent?.trim() === "Copy, then fail"),
    }
    for (const [which, button] of Object.entries(tagged)) {
      if (!button?.nextElementSibling) throw new Error(`the ${which} button has no live region`)
      button.setAttribute("data-check-copy", which)
      const region = button.nextElementSibling
      // One callback can carry several changes. A text change's record holds the text before it,
      // so each record's new text is the next record's old one, and the last is what shows now.
      new MutationObserver((records) => {
        const at = performance.now()
        records.forEach((_record, index) => {
          const next = records[index + 1]
          noted.copyLog.push({
            which,
            text: (next?.type === "characterData" ? next.oldValue : region.textContent) ?? "",
            at,
            icon: button.querySelector("svg path")?.getAttribute("d") ?? null,
            label: button.textContent?.trim() ?? "",
          })
        })
      }).observe(region, {
        childList: true,
        characterData: true,
        characterDataOldValue: true,
        subtree: true,
      })
    }
    const writeText = (text: string) => {
      noted.copied.push(text)
      return works
        ? Promise.resolve()
        : Promise.reject(new DOMException("denied", "NotAllowedError"))
    }
    try {
      Object.assign(navigator.clipboard, { writeText })
    } catch {
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    }
    document.execCommand = () => works
  }, clipboard === "resolves")
}

/**
 * Wait until each named button shows its resting glyph and live region, and its text if given;
 * throws after `timeoutMs`, scaled for a loaded host, as the old check's poll did.
 */
function untilAtRest(
  page: Page,
  buttons: Record<string, string | null>,
  timeoutMs = 3_000,
): Promise<unknown> {
  return page.waitForFunction(
    ({ buttons, cross, checkmark }) =>
      Object.entries(buttons).every(([which, text]) => {
        const button = document.querySelector(`[data-check-copy="${which}"]`)
        const icon = button?.querySelector("svg path")?.getAttribute("d")
        return button?.nextElementSibling?.textContent === "" && icon !== cross &&
          icon !== checkmark && (text === null || button.textContent?.trim() === text)
      }),
    { buttons, cross: CROSS, checkmark: COPY_BUTTON_CHECKMARK },
    { timeout: scaleTimeout(timeoutMs) },
  )
}

const regionLog = (page: Page) => page.evaluate(() => (globalThis as unknown as Noted).copyLog)

export const specs: readonly Spec[] = [
  {
    name: "CopyButton: a CopyButton whose clipboard rejects shows a cross and announces the " +
      "failure, not a copy",
    pageId: "ui",
    run: async (page) => {
      const card = page.locator("#demo-CopyButton")
      const icon = card.getByRole("button", { name: "Copy", exact: true })
      const titled = card.getByRole("button", { name: "Copy number", exact: true })
      await titled.scrollIntoViewIfNeeded()
      // The failure shows for 1.5 s and then clears, which a loaded host can let pass between two
      // reads from here. So the page records each button the moment its region announces the
      // failure: the glyph, the label and the region change in the same render.
      await card.evaluate((root) => {
        const record: FailedRecord = { copied: [] }
        Object.assign(globalThis, { copyButtonFailed: record })
        const writeText = (text: string) => {
          record.copied.push(text)
          return Promise.reject(new DOMException("denied", "NotAllowedError"))
        }
        try {
          Object.assign(navigator.clipboard, { writeText })
        } catch {
          Object.defineProperty(navigator, "clipboard", {
            value: { writeText },
            configurable: true,
          })
        }
        // The library falls back to `execCommand("copy")`, which succeeds in headless Chromium.
        document.execCommand = () => false
        const buttons = [...root.querySelectorAll("button")]
        const watch = (which: "icon" | "titled", button: Element | undefined) => {
          const region = button?.nextElementSibling
          if (!button || region?.getAttribute("role") !== "status") return
          new MutationObserver(() => {
            if (record[which] || region.textContent !== "Couldn't copy") return
            record[which] = {
              icon: button.querySelector("svg path")?.getAttribute("d") ?? null,
              text: button.textContent?.trim() ?? "",
              region: region.textContent,
            }
          }).observe(region, { childList: true, characterData: true, subtree: true })
        }
        watch("icon", buttons.find((button) => button.getAttribute("aria-label") === "Copy"))
        watch("titled", buttons.find((button) => button.textContent?.trim() === "Copy number"))
      })
      await icon.click()
      await titled.click()
      const recorded = () =>
        page.evaluate(() =>
          (globalThis as unknown as { copyButtonFailed: FailedRecord })
            .copyButtonFailed
        )
      const both = await page.waitForFunction(() => {
        const record = (globalThis as unknown as { copyButtonFailed: FailedRecord })
          .copyButtonFailed
        return record.icon !== undefined && record.titled !== undefined
      }).then(() => true, () => false)
      const seen = await recorded()
      const failed = (reading: FailedReading | undefined, text: string | null) =>
        reading?.icon === CROSS && reading.region === "Couldn't copy" &&
        (text === null || reading.text === text)
      if (
        !both || !failed(seen.icon, null) || !failed(seen.titled, "Couldn't copy") ||
        seen.copied.length !== 2
      ) {
        throw new Error(
          `icon-only ${JSON.stringify(seen.icon ?? "never announced the failure")}, titled ` +
            `${JSON.stringify(seen.titled ?? "never announced the failure")}, clipboard asked ` +
            `for ${JSON.stringify(seen.copied)}`,
        )
      }
      return `both showed the cross and announced "Couldn't copy"; clipboard asked for ` +
        JSON.stringify(seen.copied)
    },
  },
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `CopyButton: a failed CopyButton's red label reaches 4.5:1 and its red cross 3:1, ` +
      `in ${palette}`,
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      await arm(page, "rejects")
      // Transitions off, so each computed colour is the palette's own at once.
      await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; }" })
      // The page reads each element's paint in the render that shows the failure, because the
      // failure clears on a 1.5 s timer a loaded host can outlast between two reads from here.
      // Opacity is folded into the layers: a background drawn inside an ancestor chain of opacities
      // is that colour at the product of the opacities down to its own element. That matches
      // compositing each opacity group on its own only while a group holds at most one see-through
      // layer, as every group above this card does; a faded container with two would differ.
      await page.evaluate((crossPath) => {
        const iconButton = document.querySelector(`[data-check-copy="icon"]`)!
        const titledButton = document.querySelector(`[data-check-copy="titled"]`)!
        const card = titledButton.closest("#demo-CopyButton")!
        const painted = (element: Element, colour: string): Painted => {
          const chain: Element[] = []
          for (let node: Element | null = element; node; node = node.parentElement) {
            chain.unshift(node)
          }
          let opacity = 1
          const ground: Layer[] = ["white"]
          for (const node of chain) {
            const style = getComputedStyle(node)
            opacity *= Number(style.opacity)
            ground.push([style.backgroundColor, opacity])
          }
          return { ground, text: [...ground, [colour, opacity]] }
        }
        const observer = new MutationObserver(() => {
          const label = titledButton.querySelector("span.text-danger")
          const cross = iconButton.querySelector("svg")
          if (!label || iconButton.querySelector("svg path")?.getAttribute("d") !== crossPath) {
            return
          }
          observer.disconnect()
          const labelColor = getComputedStyle(label).color
          ;(globalThis as unknown as Noted).copyContrast = {
            label: painted(label, labelColor),
            cross: painted(cross!, getComputedStyle(cross!).color),
            labelColor,
          }
        })
        observer.observe(card, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        }) // A programmatic click, so no hover restyles the buttons under the pointer.
        ;(iconButton as HTMLElement).click()
        ;(titledButton as HTMLElement).click()
      }, CROSS)
      await page.waitForFunction(() => (globalThis as unknown as Noted).copyContrast)
      const seen = (await page.evaluate(() => (globalThis as unknown as Noted).copyContrast))!
      const [labelText, labelGround, crossText, crossGround] = await paintedRgb(page, [
        seen.label.text,
        seen.label.ground,
        seen.cross.text,
        seen.cross.ground,
      ])
      const label = contrast(labelText, labelGround)
      const cross = contrast(crossText, crossGround)
      const evidence = `label ${label.toFixed(2)}:1 (${seen.labelColor}), cross ${
        cross.toFixed(2)
      }:1`
      if (label < 4.5 || cross < 3) {
        throw new Error(`${evidence} in ${palette}; wanted label >= 4.5:1 and cross >= 3:1`)
      }
      return evidence
    },
  })),
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `CopyButton: a copied CopyButton's green label reaches 4.5:1 and its green check 3:1, ` +
      `in ${palette}`,
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      await arm(page, "resolves")
      await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; }" })
      await page.evaluate((checkmarkPath) => {
        const iconButton = document.querySelector(`[data-check-copy="icon"]`)!
        const titledButton = document.querySelector(`[data-check-copy="titled"]`)!
        const card = titledButton.closest("#demo-CopyButton")!
        const painted = (element: Element, colour: string): Painted => {
          const chain: Element[] = []
          for (let node: Element | null = element; node; node = node.parentElement) {
            chain.unshift(node)
          }
          let opacity = 1
          const ground: Layer[] = ["white"]
          for (const node of chain) {
            const style = getComputedStyle(node)
            opacity *= Number(style.opacity)
            ground.push([style.backgroundColor, opacity])
          }
          return { ground, text: [...ground, [colour, opacity]] }
        }
        const observer = new MutationObserver(() => {
          const iconCheck = iconButton.querySelector("svg")
          const titledCheck = titledButton.querySelector("svg")
          if (
            iconButton.nextElementSibling?.textContent !== "Copied" ||
            titledButton.nextElementSibling?.textContent !== "Copied" ||
            iconCheck?.querySelector("path")?.getAttribute("d") !== checkmarkPath
          ) {
            return
          }
          observer.disconnect()
          const labelSpan = titledButton.querySelector("span")
          const labelTarget = labelSpan ?? titledButton
          const labelColor = getComputedStyle(labelTarget).color
          const iconColor = getComputedStyle(iconCheck!).color
          ;(globalThis as unknown as Noted).copySuccessContrast = {
            label: painted(labelTarget, labelColor),
            icon: painted(iconCheck!, iconColor),
            titledIcon: painted(titledCheck!, getComputedStyle(titledCheck!).color),
            labelColor,
            iconColor,
            hasLabelClass: labelSpan?.classList.contains("text-success") ?? false,
            hasIconClass: iconCheck!.classList.contains("text-success"),
            hasTitledIconClass: titledCheck!.classList.contains("text-success"),
          }
        })
        observer.observe(card, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true,
        })
        ;(iconButton as HTMLElement).click()
        ;(titledButton as HTMLElement).click()
      }, COPY_BUTTON_CHECKMARK)
      await page.waitForFunction(() => (globalThis as unknown as Noted).copySuccessContrast)
      const seen =
        (await page.evaluate(() => (globalThis as unknown as Noted).copySuccessContrast))!
      const [labelText, labelGround, iconText, iconGround, titledText, titledGround] =
        await paintedRgb(page, [
          seen.label.text,
          seen.label.ground,
          seen.icon.text,
          seen.icon.ground,
          seen.titledIcon.text,
          seen.titledIcon.ground,
        ])
      const label = contrast(labelText, labelGround)
      const icon = contrast(iconText, iconGround)
      const titledIcon = contrast(titledText, titledGround)
      const evidence = `label ${
        label.toFixed(2)
      }:1 (${seen.labelColor}, class=${seen.hasLabelClass}), icon ${
        icon.toFixed(2)
      }:1 (${seen.iconColor}, class=${seen.hasIconClass}), titledIcon ${
        titledIcon.toFixed(2)
      }:1 (class=${seen.hasTitledIconClass})`
      if (
        !seen.hasLabelClass || !seen.hasIconClass || !seen.hasTitledIconClass ||
        label < 4.5 || icon < 3 || titledIcon < 3
      ) {
        throw new Error(
          `${evidence} in ${palette}; wanted text-success on all three, label >= 4.5:1 and ` +
            "icons >= 3:1",
        )
      }
      return evidence
    },
  })),
  {
    name: "CopyButton: a CopyButton's failure state clears on its own after about 1.5s",
    pageId: "ui",
    run: async (page) => {
      await arm(page, "rejects")
      const { icon, titled } = demoButtons(page)
      await icon.click()
      await titled.click()
      await page.locator(`[data-check-copy="titled"] + [role="status"]`)
        .filter({ hasText: "Couldn't copy" }).waitFor()
      await untilAtRest(page, { icon: null, titled: "Copy number" })
      const shown = shownFor(await regionLog(page), "titled", "Couldn't copy")
      if (shown === null || shown < COPY_WINDOW_MS.min || shown > COPY_WINDOW_MS.max) {
        throw new Error(
          `failure shown for ${shown}ms (allowed ${COPY_WINDOW_MS.min}–${COPY_WINDOW_MS.max})`,
        )
      }
      return `failure shown for ${shown}ms`
    },
  },
  {
    name: "CopyButton: a CopyButton whose clipboard resolves shows the checkmark and Copied, " +
      "copies its text, and clears after about 1.5s",
    pageId: "ui",
    run: async (page) => {
      await arm(page, "resolves")
      await demoButtons(page).titled.click()
      await page.locator(`[data-check-copy="titled"] + [role="status"]`)
        .filter({ hasText: "Copied" }).waitFor()
      await untilAtRest(page, { titled: "Copy number" })
      const log = await regionLog(page)
      const copied = await page.evaluate(() => (globalThis as unknown as Noted).copied)
      const announced = log.find((change) => change.which === "titled" && change.text === "Copied")
      if (
        announced?.icon !== COPY_BUTTON_CHECKMARK || announced.label !== "Copied" ||
        copied.length !== 1 || copied[0] !== "INV-0007"
      ) {
        throw new Error(
          `when announced: ${JSON.stringify(announced)}, clipboard got ${JSON.stringify(copied)}`,
        )
      }
      const shown = shownFor(log, "titled", "Copied")
      if (shown === null || shown < COPY_WINDOW_MS.min || shown > COPY_WINDOW_MS.max) {
        throw new Error(
          `"Copied" shown for ${shown}ms (allowed ${COPY_WINDOW_MS.min}–${COPY_WINDOW_MS.max})`,
        )
      }
      return `copied ${JSON.stringify(copied)}, "Copied" shown for ${shown}ms`
    },
  },
  {
    name: "CopyButton: a second press empties the live region before announcing again, and " +
      "restarts the window",
    pageId: "ui",
    run: async (page) => {
      await arm(page, "rejects")
      // In the page, so the second press lands 1s after the first however loaded the host is.
      await demoButtons(page).fails.evaluate(async (button) => {
        const region = button.nextElementSibling!
        const announced = new Promise<void>((resolve) => {
          const observer = new MutationObserver(() => {
            if (region.textContent !== "Couldn't copy") return
            observer.disconnect()
            resolve()
          })
          observer.observe(region, { childList: true, characterData: true, subtree: true })
        })
        const pressed = performance.now()
        ;(button as HTMLElement).click()
        await announced
        await new Promise((done) =>
          setTimeout(done, Math.max(0, pressed + 1_000 - performance.now()))
        )
        ;(button as HTMLElement).click()
      })
      await untilAtRest(page, { fails: null }, 3_500)
      const log = (await regionLog(page)).filter((change) => change.which === "fails")
      const texts = log.map((change) => change.text)
      const first = log.find((change) => change.text === "Couldn't copy")
      const lastEmpty = log.findLast((change) => change.text === "")
      const lasted = first && lastEmpty ? Math.round(lastEmpty.at - first.at) : null
      if (
        texts.join("|") !== "Couldn't copy||Couldn't copy|" || lasted === null || lasted < 1_800
      ) {
        throw new Error(
          `region texts ${JSON.stringify(texts)}; failure shown from the first announcement ` +
            `until ${lasted}ms later (needs 1800ms or more)`,
        )
      }
      return `region texts ${JSON.stringify(texts)}, failure lasted ${lasted}ms`
    },
  },
  {
    name: "CopyButton: a slow copy that fails after a later press worked does not replace that " +
      "press's Copied",
    pageId: "ui",
    run: async (page) => {
      await arm(page, "rejects")
      const { titled } = demoButtons(page)
      await page.evaluate(() => {
        Object.assign(navigator.clipboard, {
          writeText: () =>
            new Promise((_resolve, reject) => {
              ;(globalThis as unknown as Noted).slowReject = reject
            }),
        })
        document.execCommand = () => false
      })
      await titled.click()
      await page.evaluate(() => {
        Object.assign(navigator.clipboard, { writeText: () => Promise.resolve() })
      })
      // Keep the second press's normal 1.5s reset out of this race, even on a busy host.
      await page.clock.install()
      await page.clock.pauseAt(Date.now() + 60_000)
      await titled.click()
      await page.locator(`[data-check-copy="titled"] + [role="status"]`)
        .filter({ hasText: "Copied" }).waitFor()
      await page.evaluate(() => {
        const rejectFirst = (globalThis as unknown as Noted).slowReject
        if (!rejectFirst) throw new Error("the first press's clipboard write was never held open")
        rejectFirst(new DOMException("denied", "NotAllowedError"))
      })
      // Give a stale update time to render without advancing to the reset.
      await page.clock.runFor(200)
      const after = await titled.evaluate((button) => {
        return {
          icon: button.querySelector("svg path")?.getAttribute("d") ?? null,
          text: button.textContent?.trim() ?? "",
          region: button.nextElementSibling?.textContent ?? "",
        }
      })
      if (
        after.region !== "Copied" || after.text !== "Copied" || after.icon !== COPY_BUTTON_CHECKMARK
      ) {
        throw new Error(`after the first write failed: ${JSON.stringify(after)}`)
      }
      return `after the first write failed: ${JSON.stringify(after)}`
    },
  },
]
