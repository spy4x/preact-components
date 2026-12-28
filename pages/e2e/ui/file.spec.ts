import type { Locator, Page } from "playwright-core"
import { Buffer } from "node:buffer"
import { hold } from "../../checks/harness.ts"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { beforeAndAfterHydration } from "./shared.ts"

/** One file for a file chooser, `size` bytes of zeros. */
function chosenFile(name: string, mimeType: string, size = 16) {
  return { name, mimeType, buffer: Buffer.alloc(size) }
}

/** Clicks `button`, which must open the browser's file chooser, and chooses `files` there. */
async function chooseThrough(
  page: Page,
  button: Locator,
  files: ReturnType<typeof chosenFile>[],
): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button.click()])
  await chooser.setFiles(files)
}

/**
 * `FileInput`'s button appearance and `AttachmentList`: the button that opens the chooser and keeps
 * no list, and the list of a record's files it feeds.
 */
function fileSpecs(): Spec[] {
  const list = (page: Page) => page.locator("#demo-AttachmentList")
  const last = (page: Page, text: string) =>
    list(page).locator(`[data-e2e="attachments-last"]`).filter({ hasText: `Last action: ${text}` })
      .waitFor()
  const focused = (page: Page, target: Locator) => target.and(page.locator(":focus")).waitFor()
  /**
   * Pauses the page's clock, so the demo's 600 ms Retry check ends only when the spec moves the
   * clock: on a loaded host the spec could otherwise miss the checking state. Installed in the
   * open page, no reload: the demo and Preact look their timers up when they set them.
   */
  const pauseClock = async (page: Page) => {
    await page.clock.install()
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000))
  }
  return [
    {
      name:
        "FileInput button: one choice reaches onFiles (accepted) and onReject (refused), and no list is drawn",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-FileInput")
        const button = card.getByRole("button", { name: "Attach files", exact: true })
        await chooseThrough(page, button, [
          chosenFile("a.png", "image/png"),
          chosenFile("big.pdf", "application/pdf", 3 * 1024 * 1024),
          chosenFile("clip.gif", "image/gif"),
        ])
        await card.locator(`[data-e2e="file-input-button-chosen"]`)
          .filter({ hasText: /^last choice: a\.png$/ }).waitFor()
        await card.locator(`[data-e2e="file-input-button-refused"]`)
          .filter({ hasText: /^refused: big\.pdf \(too-large\), clip\.gif \(wrong-type\)$/ })
          .waitFor()
        const listed = await card.getByRole("button", { name: "Remove a.png" }).count()
        if (listed !== 0) throw new Error("the button appearance drew a list of chosen files")
      },
    },
    {
      name: "FileInput: an image the browser cannot decode shows the file icon, not a broken image",
      pageId: "ui",
      run: async (page) => {
        // Zeros typed as PNG: the preview URL exists, but the browser cannot draw it.
        await page.locator("#guide-file-input").setInputFiles(chosenFile("a.png", "image/png"))
        const row = page.locator("#demo-FileInput li", { hasText: "a.png" })
        await row.locator(`[data-e2e="file-input-icon"] > svg`).waitFor()
        const images = await row.locator("img").count()
        if (images !== 0) throw new Error("the row still draws the undecodable image")
      },
    },
    ...([
      ["the next file's", "b.png", "c.png"],
      ["the previous file's, when the last one goes,", "c.png", "b.png"],
    ] as const).map(([where, removed, next]): Spec => ({
      name: `FileInput: Enter on a file's remove button moves focus to ${where} remove button`,
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-FileInput")
        await page.locator("#guide-file-input").setInputFiles(
          ["a.png", "b.png", "c.png"].map((name) => chosenFile(name, "image/png")),
        )
        await card.getByRole("button", { name: `Remove ${removed}` }).focus()
        await page.keyboard.press("Enter")
        await card.getByRole("button", { name: `Remove ${removed}` }).waitFor({ state: "detached" })
        await focused(page, card.getByRole("button", { name: `Remove ${next}` }))
      },
    })),
    {
      name: "FileInput: Enter on the only file's remove button moves focus to the file input",
      pageId: "ui",
      run: async (page) => {
        const input = page.locator("#guide-file-input")
        await input.setInputFiles(chosenFile("a.png", "image/png"))
        const remove = page.locator("#demo-FileInput").getByRole("button", { name: "Remove a.png" })
        await remove.focus()
        await page.keyboard.press("Enter")
        await remove.waitFor({ state: "detached" })
        await focused(page, input)
      },
    },
    {
      name: "FileInput: a new choice that replaces the chosen file moves no focus",
      pageId: "ui",
      run: async (page) => {
        const input = page.locator("#guide-file-input-single")
        const card = page.locator("#demo-FileInput")
        await input.setInputFiles(chosenFile("a.png", "image/png"))
        await card.getByRole("button", { name: "Remove a.png" }).focus()
        await input.setInputFiles(chosenFile("b.png", "image/png"))
        await card.getByRole("button", { name: "Remove b.png" }).waitFor()
        // Long enough for Preact's effects to run, so a wrongly moved focus would have landed.
        await hold(500)
        const active = await page.evaluate(() =>
          document.activeElement === document.body
            ? "body"
            : document.activeElement?.outerHTML.slice(0, 120)
        )
        if (active !== "body") throw new Error(`the replacement moved focus to ${active}`)
      },
    },
    {
      name: "FileInput: at 390 px a file's remove button is a 44 px target inside its row",
      pageId: "ui",
      run: async (page) => {
        await page.setViewportSize({ width: 390, height: 844 })
        await page.locator("#guide-file-input").setInputFiles(
          chosenFile("a-long-name-for-a-holiday-photo-from-the-beach.png", "image/png"),
        )
        const row = page.locator("#demo-FileInput li").first()
        const remove = row.getByRole("button")
        await remove.waitFor()
        const [box, rowBox] = await Promise.all([remove.boundingBox(), row.boundingBox()])
        if (!box || !rowBox) throw new Error("the row or its remove button has no box")
        if (box.width < 44 || box.height < 44) {
          throw new Error(`the remove button is ${box.width}×${box.height} px, under 44×44`)
        }
        if (box.x < rowBox.x || box.x + box.width > rowBox.x + rowBox.width) {
          throw new Error("the remove button overflows its row")
        }
      },
    },
    {
      name: "FileInput: a file chosen through the browser shows its size in its row",
      pageId: "ui",
      run: async (page) => {
        await page.locator("#guide-file-input")
          .setInputFiles(chosenFile("size.png", "image/png", 1536))
        const row = page.locator("#demo-FileInput li", { hasText: "size.png" })
        // `formatBytes(1536, "en")`: the guide speaks English.
        await row.getByText("1.5 KB", { exact: true }).waitFor()
      },
    },
    {
      name:
        "FileInput: files chosen before hydration reach onFiles and onReject, sync input.files, and merge with a later choice",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-FileInput")
        const input = page.locator("#guide-file-input")
        let picked = false
        await beforeAndAfterHydration(page, async () => {
          if (picked) return
          picked = true
          await input.setInputFiles([
            chosenFile("early.png", "image/png"),
            chosenFile("bad.gif", "image/gif"),
          ])
        })
        await card.locator(`[data-e2e="file-input-chosen"]`)
          .filter({ hasText: /^chosen: early\.png$/ }).waitFor()
        await card.locator(`[data-e2e="file-input-refused"]`)
          .filter({ hasText: /^refused: bad\.gif \(wrong-type\)$/ }).waitFor()
        await card.locator("li", { hasText: "early.png" }).waitFor()
        const synced = await input.evaluate((el: HTMLInputElement) =>
          Array.from(el.files ?? [], (f) => f.name)
        )
        if (synced.join(",") !== "early.png") {
          throw new Error(`expected input.files to hold only early.png, got ${synced.join(",")}`)
        }
        await input.setInputFiles(chosenFile("second.png", "image/png"))
        await card.locator(`[data-e2e="file-input-chosen"]`)
          .filter({ hasText: /^chosen: early\.png, second\.png$/ }).waitFor()
        await card.locator("li", { hasText: "early.png" }).waitFor()
        await card.locator("li", { hasText: "second.png" }).waitFor()
      },
    },
    {
      name:
        "FileInput: resetting its enclosing form empties the file list and input.files, clears a refusal, and calls onFiles([]) only when non-empty",
      pageId: "ui",
      run: async (page) => {
        const input = page.locator("#guide-file-input-form")
        const form = page.locator("#demo-FileInput form", { has: input })
        const rejection = form.locator("#guide-file-input-form-rejection")
        const onFilesNote = form.locator(`[data-e2e="file-input-form-onfiles"]`)
        const expectOnFiles = async (expected: string) => {
          const actual = (await onFilesNote.textContent())?.trim() ?? ""
          if (actual !== expected) {
            throw new Error(`expected onFiles note "${expected}", got "${actual}"`)
          }
        }
        // Resetting while already empty must not call onFiles (checked once report.pdf arrives).
        await form.evaluate((el: HTMLFormElement) => el.reset())

        await input.setInputFiles(chosenFile("report.pdf", "application/pdf"))
        const row = form.locator("li", { hasText: "report.pdf" })
        await row.waitFor()
        await expectOnFiles("calls: 1, files: report.pdf")
        const before = await input.evaluate((el: HTMLInputElement) => el.files?.length ?? -1)
        if (before !== 1) throw new Error(`expected 1 file before reset, got ${before}`)

        // A rejected file on a non-empty single-file picker keeps report.pdf and shows a refusal.
        await input.setInputFiles(chosenFile("bad.gif", "image/gif"))
        await rejection.filter({ hasText: /bad\.gif/ }).waitFor()
        await expectOnFiles("calls: 2, files: report.pdf")

        await form.evaluate((el: HTMLFormElement) => el.reset())
        await row.waitFor({ state: "detached" })
        await expectOnFiles("calls: 3, files: none")
        const clearedRejection = await rejection.textContent()
        if (clearedRejection !== "") {
          throw new Error(`expected refusal to clear on reset, got "${clearedRejection}"`)
        }
        const after = await input.evaluate((el: HTMLInputElement) => el.files?.length ?? -1)
        if (after !== 0) throw new Error(`expected 0 files after reset, got ${after}`)
        const lists = await form.locator("ul").count()
        if (lists !== 0) throw new Error(`expected no file list after reset, got ${lists}`)

        // A refusal on an empty picker also clears on reset, without calling onFiles again.
        await input.setInputFiles(chosenFile("bad.gif", "image/gif"))
        await rejection.filter({ hasText: /bad\.gif/ }).waitFor()
        await expectOnFiles("calls: 4, files: none")
        await form.evaluate((el: HTMLFormElement) => el.reset())
        await rejection.filter({ hasText: /^$/ }).waitFor({ state: "attached" })
        await expectOnFiles("calls: 4, files: none")
      },
    },
    {
      name:
        "AttachmentList: Attach files adds every choice and empties its input, so the same file can come again",
      pageId: "ui",
      run: async (page) => {
        const button = list(page).getByRole("button", { name: "Attach files", exact: true })
        await chooseThrough(page, button, [chosenFile("notes.pdf", "application/pdf")])
        await last(page, "attached notes.pdf")
        // A real chooser fires no `change` for the file the input already holds; Playwright's
        // `setFiles` fires one anyway, so the emptied input is what this reads.
        const held = await page.locator("#guide-attachments-attach-input")
          .evaluate((input: HTMLInputElement) => `${input.files?.length ?? 0}:${input.value}`)
        if (held !== "0:") {
          throw new Error(`the input still holds a file after the choice (${held})`)
        }
        await chooseThrough(page, button, [chosenFile("notes.pdf", "application/pdf")])
        await list(page).getByRole("button", { name: "Remove notes.pdf" }).nth(1).waitFor()
        await list(page).getByText("9 of 10").waitFor()
      },
    },
    {
      name:
        "AttachmentList: Tab reaches a row's open button then its menu, each with a visible focus ring",
      pageId: "ui",
      run: async (page) => {
        const attach = list(page).getByRole("button", { name: "Attach files", exact: true })
        const open = list(page).getByRole("button", { name: "Open tickets.png" })
        const menu = list(page).getByRole("button", { name: "Actions for tickets.png" })
        await attach.focus()
        await page.keyboard.press("Tab")
        await focused(page, open)
        const ring = await open.evaluate((element) => getComputedStyle(element).boxShadow)
        if (ring === "none") throw new Error("the open button shows no focus ring")
        await page.keyboard.press("Tab")
        await focused(page, menu)
        const menuRing = await menu.evaluate((element) => getComputedStyle(element).boxShadow)
        if (menuRing === "none") throw new Error("the row's menu shows no focus ring")
      },
    },
    {
      name:
        "AttachmentList: with forced colours Tab to a row's open button, menu and checking row shows an outline on each",
      pageId: "ui",
      run: async (page) => {
        await pauseClock(page)
        await page.emulateMedia({ forcedColors: "active" })
        const attach = list(page).getByRole("button", { name: "Attach files", exact: true })
        const open = list(page).getByRole("button", { name: "Open tickets.png" })
        const menu = list(page).getByRole("button", { name: "Actions for tickets.png" })
        const outline = (locator: Locator) =>
          locator.evaluate((element) => {
            const style = getComputedStyle(element)
            return {
              style: style.outlineStyle,
              width: style.outlineWidth,
              color: style.outlineColor,
            }
          })
        const expectOutline = (
          name: string,
          measured: Awaited<ReturnType<typeof outline>>,
        ) => {
          if (
            measured.style === "none" ||
            parseFloat(measured.width) <= 0 ||
            measured.color === "transparent" ||
            measured.color === "rgba(0, 0, 0, 0)"
          ) {
            throw new Error(
              `${name} outline is ${measured.style} ${measured.width} ${measured.color}`,
            )
          }
        }
        await attach.focus()
        await page.keyboard.press("Tab")
        await focused(page, open)
        const openOutline = await outline(open)
        expectOutline("open button", openOutline)
        await page.keyboard.press("Tab")
        await focused(page, menu)
        const menuOutline = await outline(menu)
        expectOutline("row menu", menuOutline)

        const scanRow = list(page).locator(`[data-e2e="attachment-row"]`, { hasText: "scan.pdf" })
        await list(page).getByRole("button", { name: "Remove receipt.pdf" }).focus()
        await page.keyboard.press("Tab")
        await focused(page, scanRow.getByRole("button", { name: "Retry scan.pdf", exact: true }))
        await page.keyboard.press("Enter")
        await scanRow.getByText("Checking…").waitFor()
        await focused(page, scanRow)
        const rowOutline = await outline(scanRow)
        expectOutline("row", rowOutline)
        return `open ${openOutline.width} ${openOutline.style}, menu ${menuOutline.width} ${menuOutline.style}, row ${rowOutline.width} ${rowOutline.style}`
      },
    },
    {
      name:
        "AttachmentList: a ready image opens in the lightbox, Right pages to the next image, Escape returns focus",
      pageId: "ui",
      run: async (page) => {
        const open = list(page).getByRole("button", { name: "Open tickets.png" })
        await open.click()
        const dialog = page.locator("dialog[open]")
        await dialog.getByText("tickets.png", { exact: true }).waitFor()
        await dialog.getByText("1 of 2", { exact: true }).waitFor()
        await page.keyboard.press("ArrowRight")
        await dialog.getByText("beach.jpg", { exact: true }).waitFor()
        await page.keyboard.press("Escape")
        await dialog.waitFor({ state: "detached" })
        await focused(page, open)
      },
    },
    {
      name: "AttachmentList: a thumbnail that fails to load gives way to the file icon",
      pageId: "ui",
      run: async (page) => {
        const row = list(page).locator(`[data-e2e="attachment-row"]`, { hasText: "tickets.png" })
        const thumbnail = row.locator("img")
        // The thumbnail loads lazily: off screen, a new source is not even tried.
        await thumbnail.scrollIntoViewIfNeeded()
        // An image that cannot be decoded fails in the browser itself, with no request to answer.
        await thumbnail.evaluate((img: HTMLImageElement) => {
          img.src = "data:image/png;base64,AA=="
        })
        await thumbnail.waitFor({ state: "detached" })
        await row.locator(`[data-e2e="attachment-icon"] > svg`).waitFor()
      },
    },
    {
      name: "AttachmentList: a thumbnail broken before hydration shows the file icon once " +
        "hydrated, and an off-screen lazy one that never loaded keeps its image",
      pageId: "ui",
      run: async (page) => {
        const row = (name: string) =>
          list(page).locator(`[data-e2e="attachment-row"]`, { hasText: name })
        let lazy = ""
        await beforeAndAfterHydration(page, async () => {
          if (lazy !== "") return
          // The card sits far below the fold, so its lazy thumbnails have not started loading.
          lazy = await row("beach.jpg").locator("img").evaluate((img: HTMLImageElement) =>
            `complete ${img.complete}, naturalWidth ${img.naturalWidth}`
          )
          if (lazy.endsWith("naturalWidth 0") === false) {
            throw new Error(`beach.jpg's lazy thumbnail loaded before hydration (${lazy})`)
          }
          // Eager, so it fails where it is, without scrolling beach.jpg into loading too. With the
          // scripts held back, nothing listens for `error` yet.
          const thumbnail = row("tickets.png").locator("img")
          await thumbnail.evaluate((img: HTMLImageElement) => {
            img.loading = "eager"
            img.src = "data:image/png;base64,AA=="
          })
          const failed = await thumbnail.evaluate((img: HTMLImageElement) =>
            img.decode().then(() => false, () => img.complete && img.naturalWidth === 0)
          )
          if (!failed) throw new Error("the undecodable thumbnail did not fail before hydration")
        })
        await row("tickets.png").locator("img").waitFor({ state: "detached" })
        await row("tickets.png").locator(`[data-e2e="attachment-icon"] > svg`).waitFor()
        const kept = await row("beach.jpg").locator("img").count()
        if (kept !== 1) throw new Error("an off-screen lazy thumbnail was taken for a broken one")
        return `beach.jpg before hydration: ${lazy}`
      },
    },
    {
      name: "AttachmentList: Escape returns focus and Enter follows the file link",
      pageId: "ui",
      run: async (page) => {
        const menu = list(page).getByRole("button", { name: "Actions for tickets.png" })
        for (const key of ["Escape", "Enter"]) {
          await menu.press("Enter")
          await focused(page, page.getByRole("menuitem", { name: "Download" }))
          await page.keyboard.press("ArrowDown")
          const label = await page.locator(":focus").textContent()
          if (label !== "View Lightbox example") throw new Error(`ArrowDown reached ${label}`)
          await page.keyboard.press(key)
          if (key === "Escape") await focused(page, menu)
        }
        await page.locator("#demo-Lightbox[data-deep-link]").waitFor()
      },
    },
    {
      name: "AttachmentList: Download in a ready row's menu calls onDownload with that file",
      pageId: "ui",
      run: async (page) => {
        await list(page).getByRole("button", { name: "Actions for beach.jpg" }).click()
        await page.getByRole("menuitem", { name: "Download" }).click()
        await last(page, "downloaded beach.jpg")
      },
    },
    {
      name:
        "AttachmentList: removing a ready file from its menu moves focus to the next row's action",
      pageId: "ui",
      run: async (page) => {
        await list(page).getByRole("button", { name: "Actions for tickets.png" }).click()
        await page.getByRole("menuitem", { name: "Remove" }).click()
        await last(page, "removed tickets.png")
        await list(page).getByRole("button", { name: "Open tickets.png" })
          .waitFor({ state: "detached" })
        await focused(
          page,
          list(page).getByRole("button", {
            name: "Actions for booking-confirmation-hotel-ribeira-porto-three-nights.pdf",
          }),
        )
      },
    },
    {
      name: "AttachmentList: Retry on a failed file shows it checking, then ready with its size",
      pageId: "ui",
      run: async (page) => {
        await pauseClock(page)
        const row = list(page).locator(`[data-e2e="attachment-row"]`, { hasText: "scan.pdf" })
        await row.getByText("Upload failed.").waitFor()
        await row.getByRole("button", { name: "Retry scan.pdf", exact: true }).click()
        await row.getByText("Checking…").waitFor()
        await row.getByRole("progressbar", { name: "Checking scan.pdf" }).waitFor()
        await page.clock.runFor(600)
        await row.getByText("PDF · 640 KB").waitFor()
        await row.getByRole("button", { name: "Actions for scan.pdf" }).waitFor()
      },
    },
    {
      name:
        "AttachmentList: Retry from the keyboard keeps focus in its row while checking and after it is ready",
      pageId: "ui",
      run: async (page) => {
        await pauseClock(page)
        const row = list(page).locator(`[data-e2e="attachment-row"]`, { hasText: "scan.pdf" })
        const focusInRow = () =>
          row.evaluate((element) =>
            element.contains(document.activeElement) && document.activeElement !== document.body
          )
        await list(page).getByRole("button", { name: "Remove receipt.pdf" }).focus()
        await page.keyboard.press("Tab")
        await focused(page, row.getByRole("button", { name: "Retry scan.pdf", exact: true }))
        await page.keyboard.press("Enter")
        await row.getByText("Checking…").waitFor()
        if (!await focusInRow()) throw new Error("focus left the row while it was checking")
        await page.clock.runFor(600)
        await row.getByText("PDF · 640 KB").waitFor()
        // Preact runs effects after a frame or a 35 ms timer, and the paused clock holds both.
        await page.clock.runFor(100)
        await focused(page, row.getByRole("button", { name: "Download scan.pdf" }))
      },
    },
    {
      name: "AttachmentList: live region starts empty and announces completed and failed uploads",
      pageId: "ui",
      run: async (page) => {
        await pauseClock(page)
        const status = list(page).locator(`[data-e2e="attachment-list-status"]`)
        await status.waitFor({ state: "attached" })
        const initial = await status.textContent()
        if (initial !== "") {
          throw new Error(`expected empty live region on load, got ${JSON.stringify(initial)}`)
        }
        const row = list(page).locator(`[data-e2e="attachment-row"]`, { hasText: "scan.pdf" })
        await row.getByRole("button", { name: "Retry scan.pdf", exact: true }).click()
        await row.getByText("Checking…").waitFor()
        await page.clock.runFor(100)
        const duringCheck = await status.textContent()
        if (duringCheck !== "") {
          throw new Error(
            `expected empty live region while checking, got ${JSON.stringify(duringCheck)}`,
          )
        }
        await page.clock.runFor(600)
        await status.filter({ hasText: /^scan\.pdf uploaded\.$/ }).waitFor()
        await list(page).getByRole("button", { name: "Simulate failed upload", exact: true })
          .click()
        await page.clock.runFor(100)
        await status.filter({ hasText: /^map\.jpg: Connection lost\.$/ }).waitFor()
      },
    },
    ...(["light", "dark"] as const).map((palette): Spec => ({
      name:
        `FileInput and AttachmentList: axe finds no violation, their text's contrast included, ${palette}`,
      pageId: "ui",
      colorScheme: palette,
      run: async (page) => {
        await list(page).waitFor()
        await page.addStyleTag({ content: `[data-card-part="demo"] { background-image: none; }` })
        return await axeCleanIn(page, ["#demo-AttachmentList", "#demo-FileInput"])
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...fileSpecs(),
]
