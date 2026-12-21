import type { Locator, Page } from "playwright-core"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"
import { beforeAndAfterHydration, withoutScripts } from "./shared.ts"

/**
 * How far, in px, the text of `card`'s code block stays from its copy button when the block is
 * scrolled all the way towards the button, with the block's wrapper set to `dir`. Negative means
 * the button covers the end of a line. The wrapper's `dir` is restored afterwards.
 */
function clearance(card: Locator, dir: "ltr" | "rtl") {
  return card.evaluate((node, dir) => {
    const wrap = node.querySelector<HTMLElement>("[data-prose-code]")
    const pre = wrap?.querySelector("pre")
    const control = wrap?.querySelector("[data-prose-copy]")
    if (!wrap || !pre || !control) throw new Error("the code card has no block or no button")
    const before = wrap.getAttribute("dir")
    wrap.dir = dir
    const button = control.getBoundingClientRect()
    const box = pre.getBoundingClientRect()
    const onRight = button.left + button.width / 2 > box.left + box.width / 2
    // Out-of-range values clamp, so this reaches the button's side whatever the block's direction.
    pre.scrollTo({ left: onRight ? pre.scrollWidth : -pre.scrollWidth })
    const text = document.createRange()
    text.selectNodeContents(pre)
    const lines = [...text.getClientRects()].filter((line) => line.width > 0)
    const gap = onRight
      ? button.left - Math.max(...lines.map((line) => line.right))
      : Math.min(...lines.map((line) => line.left)) - button.right
    pre.scrollTo({ left: 0 })
    if (before === null) wrap.removeAttribute("dir")
    else wrap.setAttribute("dir", before)
    return Math.round(gap)
  }, dir)
}

/** The first copyable code block's height and padding, and whether its button is hidden. */
function codeBlock(page: Page) {
  return page.locator(`[data-e2e="prose-code-copy"] [data-prose-code]`).first().evaluate(
    (wrap) => {
      const pre = wrap.querySelector("pre")
      const button = wrap.querySelector("[data-prose-copy]")
      if (!pre || !button) throw new Error("the copy demo has no code block or no button")
      return {
        height: Math.round(pre.getBoundingClientRect().height),
        paddingTop: getComputedStyle(pre).paddingTop,
        padding: getComputedStyle(pre).padding,
        hidden: button.hasAttribute("hidden"),
        display: getComputedStyle(button).display,
      }
    },
  )
}

/** #982: a code block keeps its room for the copy button whenever scripts run, and none without. */
const noGrowthSpecs: Spec[] = [
  {
    name: "Prose with copyCode at 390 px: a code block keeps its height when its copy button " +
      "hydrates",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const { before } = await beforeAndAfterHydration(page, () => codeBlock(page))
      if (!before.hidden) throw new Error("the copy button showed before hydration")
      await page.locator(`[data-e2e="prose-code-copy"] [data-prose-copy]:not([hidden])`).first()
        .waitFor()
      const after = await codeBlock(page)
      if (after.height !== before.height || after.padding !== before.padding) {
        throw new Error(
          `the block went from ${before.height} px (padding ${before.padding}) to ` +
            `${after.height} px (${after.padding}) when the button showed`,
        )
      }
      // The button sits beside the first line, so the block keeps its usual top padding: no
      // empty band above the code.
      if (after.paddingTop !== "16px") {
        throw new Error(`the block's top padding is ${after.paddingTop} with the button`)
      }
      return `${before.height} px tall with padding ${before.padding}, before and after`
    },
  },
  {
    name: "Prose with copyCode and JavaScript off: the copy button stays hidden and the code " +
      "block keeps its usual padding",
    pageId: "ui",
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const seen = await withoutScripts(page, codeBlock)
      if (seen.display !== "none") throw new Error(`the button is drawn as ${seen.display}`)
      if (seen.padding !== "16px") throw new Error(`the block's padding is ${seen.padding}`)
      return `button not drawn, padding ${seen.padding}`
    },
  },
]

/** Sample the paint behind the cells, comparing each edge with the plain centre of the same row. */
async function checkEdges(region: Locator, left: boolean, right: boolean) {
  // Returning from the next table can leave the sampled row behind the guide's sticky header.
  await region.evaluate((box) => box.scrollIntoView({ block: "center", behavior: "instant" }))
  const png = (await region.screenshot({ animations: "disabled" })).toString("base64")
  const differences = await region.page().evaluate(async (png) => {
    const image = new Image()
    image.src = "data:image/png;base64," + png
    await image.decode()
    const canvas = document.createElement("canvas")
    canvas.width = image.width
    canvas.height = 1
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("no canvas for the table edges")
    ctx.drawImage(image, 0, -10)
    const row = ctx.getImageData(0, 0, image.width, 1).data
    const centre = Math.floor(image.width / 2) * 4
    return [2, image.width - 3].map((x) =>
      Math.max(...[0, 1, 2].map((c) => Math.abs(row[x * 4 + c] - row[centre + c])))
    )
  }, png)
  if ((differences[0] > 5) !== left || (differences[1] > 5) !== right) {
    throw new Error(`expected shade left=${left}, right=${right}, RGB differences ${differences}`)
  }
}

export const specs: readonly Spec[] = [
  ...noGrowthSpecs,
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name:
      `Prose picture links, ${colorScheme}: Tab rings the image, hover dims it, text stays inline`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      const article = page.locator("#demo-Prose .pc-prose").first()
      await article.evaluate(async (node) => {
        const src = "data:image/svg+xml," +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600">' +
              '<rect width="100%" height="100%" fill="teal"/></svg>',
          )
        node.innerHTML = `<p><a href="#text">Text</a>
          <a href="#icon">More <svg aria-hidden="true" width="16" height="16"></svg></a>
          <a href="#inline"><img class="inline" src="${src}" width="16" alt="">Read</a>
          <a href="#badge"><img class="inline-block" src="${src}" width="16" alt="">Badge</a>
          <a href="#mixed"><img src="${src}" width="16" alt=""><span>Details</span></a></p>
          <p><a href="#small"><img src="${src}" width="160" alt="Preview"></a></p>
          <p><a href="#wide"><img src="${src}" alt="Full view"></a></p>`
        await Promise.all(Array.from(node.querySelectorAll("img"), (image) => image.decode()))
      })
      const text = article.locator("p:first-child a")
      if (
        await text.evaluateAll((links) =>
          links.length !== 5 || links.some((a) => getComputedStyle(a).display !== "inline")
        )
      ) {
        throw new Error("a link with text left the line")
      }
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        await text.last().focus()
        for (const size of ["small", "wide"]) {
          await page.keyboard.press("Tab")
          const link = article.locator(`a[href="#${size}"]:focus-visible`)
          await link.evaluate((a, size) => {
            const image = a.querySelector("img")!
            const box = a.getBoundingClientRect()
            const picture = image.getBoundingClientRect()
            const style = getComputedStyle(a)
            const expected = size === "small" ? 160 : a.parentElement!.getBoundingClientRect().width
            if (
              a.getClientRects().length !== 1 || box.x !== picture.x || box.y !== picture.y ||
              box.height !== picture.height || box.width !== expected ||
              box.width !== picture.width ||
              style.borderRadius !== getComputedStyle(image).borderRadius ||
              !style.boxShadow.includes("0px 0px 0px 4px")
            ) {
              throw new Error(
                `focus ring ${box.width}×${box.height} around ${picture.width}×${picture.height}: ${style.boxShadow}`,
              )
            }
          }, size)
          await link.hover()
          if (await link.locator("img").evaluate((img) => getComputedStyle(img).opacity === "1")) {
            throw new Error("hovering the picture link gives no cue")
          }
        }
      }
      await axeCleanIn(page, "#demo-Prose .pc-prose p")
    },
  })),
  ...(["light", "dark"] as const).map((colorScheme): Spec => ({
    name:
      `Prose tables at 390 px, ${colorScheme}: only edges hiding columns are shaded in LTR and RTL`,
    pageId: "ui",
    colorScheme,
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const regions = page.locator("#demo-Prose [data-prose-table]")
      const wide = regions.and(page.getByRole("region", { name: "Limits", exact: true }))
      const fit = regions.and(page.getByRole("region", { name: "Files", exact: true }))
      await wide.getByText("https://hooks.example.com/jobs/failed").waitFor()
      await page.evaluate(() => document.fonts.ready)
      // Keep the real widths, but remove text, rules and chips from the pixel samples.
      await regions.locator("tr").evaluateAll((rows) => {
        for (const row of rows) row.style.visibility = "hidden"
      })
      if (await fit.evaluate((box) => box.scrollWidth > box.clientWidth)) {
        throw new Error("the Files table does not fit")
      }
      for (const dir of ["ltr", "rtl"]) {
        const rtl = dir === "rtl"
        const end = await wide.evaluate((box, dir) => {
          box.setAttribute("dir", dir)
          box.scrollLeft = 0
          return (box.scrollWidth - box.clientWidth) * (dir === "rtl" ? -1 : 1)
        }, dir)
        if (Math.abs(end) < 64) throw new Error(`only ${end}px to scroll in ${dir}`)
        await checkEdges(wide, rtl, !rtl)
        await wide.evaluate((box, end) => box.scrollLeft = end / 2, end)
        await checkEdges(wide, true, true)
        await checkEdges(fit, false, false)
        await wide.evaluate((box, end) => box.scrollLeft = end, end)
        await checkEdges(wide, !rtl, rtl)
      }
      await wide.evaluate((box) => {
        box.style.minHeight = "32px"
        box.replaceChildren()
      })
      await checkEdges(wide, false, false)
    },
  })),
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Prose on a phone, ${palette}: inline code wraps at underscores without changing the ` +
      "selection or pushing a heading link off screen",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const article = page.locator("#demo-Prose .pc-prose").first()
      await page.evaluate(() => document.fonts.ready)
      const code = article.locator("td code").filter({ hasText: "JOB_KEEP_DAYS" })
      const lines = await code.evaluate((node) => {
        const range = document.createRange()
        range.selectNodeContents(node)
        const selection = document.getSelection()!
        selection.removeAllRanges()
        selection.addRange(range)
        const copied = selection.toString()
        selection.removeAllRanges()
        if (copied !== "JOB_KEEP_DAYS") throw new Error(`selected "${copied}"`)
        const rows = new Map<number, string>()
        for (const text of node.childNodes) {
          if (!(text instanceof Text)) continue
          for (let i = 0; i < text.length; i++) {
            range.setStart(text, i)
            range.setEnd(text, i + 1)
            const top = range.getBoundingClientRect().top
            rows.set(top, (rows.get(top) ?? "") + text.data[i])
          }
        }
        return [...rows.values()]
      })
      if (lines.join("|") !== "JOB_KEEP_|DAYS") throw new Error(`code lines: ${lines}`)

      await page.setViewportSize({ width: 360, height: 844 })
      const link = article.locator('a[href="#guide-prose-alerts"]')
      await link.focus()
      const box = await link.boundingBox()
      if (!box || box.x < 0 || box.x + box.width > 360) throw new Error("heading link off screen")
      await axeCleanIn(page, "#guide-prose-alerts, a[href='#guide-prose-alerts']")
    },
  })),
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Prose on a 390 px phone, ${palette}: a long code line keeps its words whole and ` +
      "scrolls inside the block, inline code and the block stand off the canvas, and axe finds " +
      "nothing",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 })
      const article = page.locator("#demo-Prose .pc-prose").first()
      const block = article.locator("pre").first()
      const inline = article.locator("p > code").first()
      await block.scrollIntoViewIfNeeded()
      const seen = await article.evaluate((node) => {
        const pre = node.querySelector("pre")
        const code = node.querySelector("p > code")
        if (!pre || !code) return null
        const probe = document.createElement("span")
        probe.style.backgroundColor = "var(--color-canvas)"
        node.append(probe)
        const canvas = getComputedStyle(probe).backgroundColor
        probe.remove()
        const style = getComputedStyle(pre)
        const content = pre.clientHeight - parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom)
        return {
          canvas,
          whiteSpace: style.whiteSpace,
          scrolls: pre.scrollWidth > pre.clientWidth,
          lines: Math.round(content / parseFloat(style.lineHeight)),
          block: style.backgroundColor,
          chip: getComputedStyle(code).backgroundColor,
          chipBorder: getComputedStyle(code).borderTopWidth,
        }
      })
      if (!seen) throw new Error("the Prose demo has no code block or no inline code")
      if (seen.whiteSpace !== "pre" || seen.lines !== 1) {
        throw new Error(
          `the one-line block wraps: white-space ${seen.whiteSpace}, ${seen.lines} lines`,
        )
      }
      if (!seen.scrolls) throw new Error("the long line does not scroll inside its block")
      if (seen.block === seen.canvas) {
        throw new Error(`the block is the canvas colour ${seen.canvas}`)
      }
      if (seen.chip === seen.canvas || seen.chipBorder === "0px") {
        throw new Error(
          `inline code is ${seen.chip} with a ${seen.chipBorder} border on ${seen.canvas}`,
        )
      }
      await inline.waitFor()
      // The article without its tables: at this width their far cells sit scrolled out of their
      // region, where axe cannot read a colour; the table regions have their own specs.
      await axeCleanIn(page, "#demo-Prose .pc-prose > :not([data-prose-table])")
      return `block ${seen.block}, chip ${seen.chip}, canvas ${seen.canvas}, one line that scrolls`
    },
  })),
  ...(["light", "dark"] as const).map((palette): Spec => ({
    name: `Prose with copyCode, ${palette}: Tab goes from a code block to its named copy button, ` +
      "which shows a focus ring, copies the block's text without its final newline and " +
      "announces it, and a long line scrolls inside the block and ends clear of the button",
    pageId: "ui",
    colorScheme: palette,
    run: async (page) => {
      const card = page.locator(`[data-e2e="prose-code-copy"]`)
      const block = card.locator("pre")
      const button = card.getByRole("button", { name: "Copy", exact: true })
      const status = card.locator("[data-prose-copy-status]")
      // The guide's two commands, without the newline the Markdown renderer ends a block with,
      // so a pasted command waits for Enter.
      const text = "deno add jsr:@spy4x/preact-ui\n" +
        "deno task dev --port=8000 --watch=static/,routes/ --env-file=.env.local"
      // The clipboard is replaced, so the spec reads what reached it and decides whether it works.
      await page.evaluate(() => {
        const state = globalThis as { __copyWorks?: boolean; __copied?: string[] }
        state.__copyWorks = true
        state.__copied = []
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: (copied: string) => {
              state.__copied?.push(copied)
              return state.__copyWorks ? Promise.resolve() : Promise.reject(new Error("denied"))
            },
          },
        })
        document.execCommand = () => false
      })
      await button.waitFor()

      const wide = await block.evaluate((pre) => {
        const style = getComputedStyle(pre)
        const content = pre.clientHeight - parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom)
        return {
          scrolls: pre.scrollWidth > pre.clientWidth,
          lines: Math.round(content / parseFloat(style.lineHeight)),
        }
      })
      if (!wide.scrolls) throw new Error("the long line does not scroll inside its block")
      if (wide.lines !== 2) throw new Error(`two commands take ${wide.lines} lines: one wrapped`)
      // The button sits beside the first line. A long line may scroll under it, but scrolled all
      // the way towards the button, its text ends clear of it, on a left-to-right page and on a
      // right-to-left one, where the button moves to the left while the code still reads left
      // to right.
      const gaps = {
        "left-to-right": await clearance(card, "ltr"),
        "right-to-left": await clearance(card, "rtl"),
      }
      for (const [dir, gap] of Object.entries(gaps)) {
        if (!(gap >= 0)) {
          throw new Error(`on a ${dir} page the copy button covers the scrolled text by ${-gap} px`)
        }
      }

      await block.focus()
      await page.keyboard.press("Tab")
      await button.and(page.locator(":focus")).waitFor()
      const ring = await button.evaluate((element) => getComputedStyle(element).boxShadow)
      if (ring === "none") throw new Error("the copy button shows no focus ring")

      await page.keyboard.press("Enter")
      await status.filter({ hasText: /^Copied$/ }).waitFor()
      const copied = await page.evaluate(() => (globalThis as { __copied?: string[] }).__copied)
      if (JSON.stringify(copied) !== JSON.stringify([text])) {
        throw new Error(`the clipboard got ${JSON.stringify(copied)}`)
      }

      await page.evaluate(() => (globalThis as { __copyWorks?: boolean }).__copyWorks = false)
      await page.keyboard.press("Enter")
      await status.filter({ hasText: /^Couldn't copy$/ }).waitFor()
      await axeCleanIn(page, `[data-e2e="prose-code-copy"]`)
      return `ring ${ring}, ${wide.lines} lines tall, scrolled text ${gaps["left-to-right"]} px ` +
        `clear of the button, ${gaps["right-to-left"]} px on a right-to-left page`
    },
  })),
]
