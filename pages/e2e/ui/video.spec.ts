import { AxeBuilder } from "@axe-core/playwright"
import type { ConsoleMessage, Locator, Page } from "playwright-core"
import { hold } from "../../checks/harness.ts"
import type { Spec } from "../runner.ts"
import { axeCleanIn } from "../axe-clean.ts"

/**
 * Ctrl-click and Shift-click on a video's play link open its `href` in a new tab or window, the
 * browser's way, and a Meta-click is left to the browser too; each leaves the card's poster in
 * place (`player` stays absent and the page stays put). What the browser does with Meta differs by
 * platform: Chromium on Linux opens the link in the same tab, no new one. So for Meta the helper
 * checks that the link did not cancel the click, then cancels it itself to keep the page. A plain
 * click afterwards still plays in place, which `played` waits for.
 */
async function modifiedClicksOpenTheLink(
  page: Page,
  link: Locator,
  player: Locator,
  href: RegExp,
  played: () => Promise<unknown>,
) {
  const before = page.url()
  for (const modifier of ["Control", "Shift", "Meta"] as const) {
    if (modifier === "Meta") {
      // Last in the bubbling order, after the link's own handler: it records whether the link
      // cancelled the click, then cancels it, so the same-tab navigation never starts.
      await page.evaluate(() =>
        globalThis.addEventListener("click", (event) => {
          ;(globalThis as unknown as { leftToBrowser: boolean }).leftToBrowser = !event
            .defaultPrevented
          event.preventDefault()
        }, { once: true })
      )
      await link.click({ modifiers: [modifier] })
      const left = await page.evaluate(() =>
        (globalThis as unknown as { leftToBrowser?: boolean }).leftToBrowser
      )
      if (left !== true) throw new Error(`Meta-click was not left to the browser: ${left}`)
    } else {
      const [opened] = await Promise.all([
        page.context().waitForEvent("page"),
        link.click({ modifiers: [modifier] }),
      ])
      // The tab's address is what the click decides; its load event is the stub page's own
      // business and, on a loaded host, can come long after.
      await opened.waitForURL(href, { waitUntil: "commit" })
      await opened.close()
    }
    if (await player.count() > 0) throw new Error(`${modifier}-click also played in place`)
    if (page.url() !== before) throw new Error(`${modifier}-click navigated to ${page.url()}`)
  }
  await link.click()
  await played()
  if (page.url() !== before) throw new Error(`the plain click navigated to ${page.url()}`)
}

/** The parts of the `DemoVideo` card a spec drives, with its poster scrolled into view and loaded. */
async function demoVideoCard(page: Page) {
  const card = page.locator("#demo-DemoVideo")
  const link = card.getByRole("link", { name: "Play video: A test pattern", exact: true })
  await link.scrollIntoViewIfNeeded()
  await link.locator("img").evaluate((image) =>
    new Promise<void>((resolve, reject) => {
      const poster = image as HTMLImageElement
      if (poster.complete && poster.naturalWidth > 0) return resolve()
      poster.addEventListener("load", () => resolve(), { once: true })
      poster.addEventListener("error", () => reject(new Error("the poster did not load")), {
        once: true,
      })
    })
  )
  return {
    card,
    link,
    video: card.locator("video"),
    /** Every request for one of the clip's files that this page made, by resource timing. */
    clipRequests: () =>
      page.evaluate(() =>
        performance.getEntriesByType("resource").map((entry) => entry.name)
          .filter((name) => /\/video-demo\/clip\./.test(name))
      ),
    /**
     * Waits until the video has started playing on its own, or throws after ten seconds with what
     * it is doing instead.
     */
    playing: () =>
      card.locator("video").evaluate((element) =>
        new Promise<void>((resolve, reject) => {
          const video = element as HTMLVideoElement
          const timer = setTimeout(() =>
            reject(
              new Error(
                `not playing: paused ${video.paused}, readyState ${video.readyState}, ` +
                  `currentTime ${video.currentTime}, hidden ${document.hidden}`,
              ),
            ), 10_000)
          const done = () => {
            if (video.paused) return
            clearTimeout(timer)
            resolve()
          }
          video.addEventListener("play", done)
          done()
        })
      ),
  }
}

/**
 * The `DemoVideo` card: nothing of the clip loads before the press; a click or a key plays it in
 * the poster's box, with sound and controls, showing the whole frame; focus moves to it; reduced
 * motion stops the loop; and with JavaScript off the link opens the clip file.
 */
function demoVideoSpecs(): Spec[] {
  function missingClip404(message: ConsoleMessage): boolean {
    const page = message.page()
    return page !== null && message.args().length === 0 &&
      message.text() ===
        "Failed to load resource: the server responded with a status of 404 (Not Found)" &&
      message.location().url === new URL("video-demo/missing.webm", page.url()).href
  }

  return [
    {
      name: "DemoVideo: no video element and no request for the clip before the press; a click " +
        "plays it inline, with sound and controls, the whole frame shown, in the poster's box",
      pageId: "ui",
      run: async (page) => {
        const requested: string[] = []
        page.on("request", (request) => {
          if (/\/video-demo\/clip\./.test(request.url())) requested.push(request.url())
        })
        const { card, link, video, clipRequests, playing } = await demoVideoCard(page)
        if (await card.locator("video, video source").count() > 0) {
          throw new Error("a video element exists before the press")
        }
        const early = [...requested, ...await clipRequests()]
        if (early.length > 0) throw new Error(`requested before the press: ${early.join(", ")}`)
        const before = await link.boundingBox()

        await link.click()
        await video.and(page.locator("[controls][autoplay][playsinline]")).waitFor()
        await playing()
        const state = await video.evaluate((element) => {
          const played = element as HTMLVideoElement
          return {
            muted: played.muted,
            fit: getComputedStyle(played).objectFit,
            src: played.currentSrc,
          }
        })
        if (state.muted) throw new Error("the clip plays muted")
        if (state.fit !== "contain") {
          throw new Error(`the clip is object-fit ${state.fit}, not contain`)
        }
        if (!/\/video-demo\/clip\.webm$/.test(state.src)) {
          throw new Error(`the clip plays ${state.src}, not the first source`)
        }
        // The card's captions ship with the build: one English captions track that loads
        // (`readyState` 2), within ten seconds. Waiting ends at 2 (loaded) or 3 (failed); a
        // track still loading at the deadline is reported as it stands.
        const track = video.locator("track")
        await page.waitForFunction(
          (element) => (element as HTMLTrackElement).readyState >= 2,
          await track.elementHandle(),
          { timeout: 10_000 },
        ).catch(() => {})
        const captions = await track.evaluate((element) => {
          const track = element as HTMLTrackElement
          const played = track.parentElement as HTMLVideoElement
          return `${played.textTracks.length} ${track.track.kind} ${track.track.language} ` +
            `readyState ${track.readyState}`
        })
        if (captions !== "1 captions en readyState 2") {
          throw new Error(`the captions track is ${captions}, not 1 captions en readyState 2`)
        }
        if (!page.url().includes("#/")) throw new Error(`the click navigated to ${page.url()}`)
        const after = await video.locator("..").boundingBox()
        if (
          before === null || after === null ||
          Math.abs(before.width - after.width) > 0.5 || Math.abs(before.height - after.height) > 0.5
        ) {
          throw new Error(
            `the box moved from ${JSON.stringify(before)} to ${JSON.stringify(after)}`,
          )
        }
        return `${requested.length} clip request(s) after the press`
      },
    },
    {
      name:
        "DemoVideo: Tab reaches the play link, Enter starts the clip and focus lands on the video",
      pageId: "ui",
      run: async (page) => {
        const { link, video, playing } = await demoVideoCard(page)
        await link.focus()
        await page.keyboard.press("Shift+Tab")
        if (await link.evaluate((element) => element === document.activeElement)) {
          throw new Error("Shift+Tab left focus on the play link")
        }
        await page.keyboard.press("Tab")
        await link.and(page.locator(":focus")).waitFor()
        await page.keyboard.press("Enter")
        await video.and(page.locator(":focus")).waitFor()
        await playing()
      },
    },
    {
      // Shift+Enter, not Ctrl+Enter: the guide's Button demo takes `mod+enter` page-wide, so on
      // this page Ctrl+Enter never reaches the link. On the link both are a modified click.
      name: "DemoVideo: after Shift+Enter opens the clip in a new window, a plain click plays it " +
        "and focus lands on the video",
      pageId: "ui",
      run: async (page) => {
        const { link, video, playing } = await demoVideoCard(page)
        await link.focus()
        await page.keyboard.down("Shift")
        const [opened] = await Promise.all([
          page.context().waitForEvent("page"),
          page.keyboard.down("Enter"),
        ])
        await opened.waitForURL(/\/video-demo\/clip\.webm$/, { waitUntil: "commit" })
        await opened.close()
        // A desktop browser moves focus to the new window, so the keys' release never reaches the
        // link; headless Chromium keeps focus here, so the spec moves it off the link itself.
        await link.evaluate((element) => (element as HTMLAnchorElement).blur())
        await page.keyboard.up("Enter")
        await page.keyboard.up("Shift")
        if (await video.count() > 0) throw new Error("Shift+Enter also played in place")
        await link.click()
        await playing()
        // The effect that moves focus runs when the clip renders, before it plays.
        const focused = await page.evaluate(() => document.activeElement?.tagName ?? "none")
        if (focused !== "VIDEO") throw new Error(`focus is on ${focused}, not the video`)
      },
    },
    {
      name: "DemoVideo: keyboard focus on the play link draws a ring over the poster's edge",
      pageId: "ui",
      run: async (page) => {
        const { link } = await demoVideoCard(page)
        await page.mouse.move(0, 0)
        await link.focus()
        await page.keyboard.press("Shift+Tab")
        // A strip across the left edge, inside the box, where an inset ring is drawn. Cut from a
        // shot of the link itself, which Playwright takes in page coordinates: a box measured in
        // window coordinates went stale when the guide's smooth scroll after Shift+Tab or Tab
        // moved the page, and a clip from it fell outside the window.
        const edge = async () => {
          const shot = (await link.screenshot({ animations: "disabled" })).toString("base64")
          return page.evaluate(async (png) => {
            const bytes = Uint8Array.from(atob(png), (character) => character.charCodeAt(0))
            const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
            const scale = globalThis.devicePixelRatio
            const canvas = new OffscreenCanvas(image.width, image.height)
            const context = canvas.getContext("2d")
            if (context === null) throw new Error("no 2D canvas to read the shot")
            context.drawImage(image, 0, 0)
            const strip = context.getImageData(
              0,
              Math.round(image.height / 2 - 8 * scale),
              Math.round(4 * scale),
              Math.round(16 * scale),
            )
            return strip.data.join(",")
          }, shot)
        }
        const rest = await edge()
        await page.keyboard.press("Tab")
        await link.and(page.locator(":focus-visible")).waitFor()
        const focused = await edge()
        if (rest === focused) {
          throw new Error("the poster's edge looks the same focused and at rest")
        }
      },
    },
    {
      name: "DemoVideo: Space on the play link starts the clip without scrolling the page",
      pageId: "ui",
      run: async (page) => {
        const { link, video, playing } = await demoVideoCard(page)
        await link.focus()
        const scrolled = () => page.evaluate(() => globalThis.scrollY)
        const before = await scrolled()
        await page.keyboard.press(" ")
        await video.and(page.locator(":focus")).waitFor()
        await playing()
        const after = await scrolled()
        if (Math.abs(after - before) > 1) throw new Error(`the page scrolled ${after - before}px`)
      },
    },
    ...([false, true] as const).map((reduced): Spec => ({
      name: reduced
        ? "DemoVideo: under reduced motion the clip still plays on press, but does not loop"
        : "DemoVideo: with motion allowed the card's looping clip loops",
      pageId: "ui",
      run: async (page) => {
        if (reduced) await page.emulateMedia({ reducedMotion: "reduce" })
        const { link, video, playing } = await demoVideoCard(page)
        await link.click()
        await playing()
        const loops = await video.evaluate((element) => (element as HTMLVideoElement).loop)
        if (loops === reduced) throw new Error(`loop is ${loops}`)
      },
    })),
    {
      name: "DemoVideo: a clip whose file is missing shows the error and a link to the file in " +
        "the poster's box, with focus moved to the link",
      pageId: "ui",
      expectedConsoleError: missingClip404,
      run: async (page) => {
        const card = page.locator("#demo-DemoVideo")
        const link = card.getByRole("link", { name: "Play video: A missing clip", exact: true })
        await link.scrollIntoViewIfNeeded()
        const before = await link.boundingBox()
        await link.focus()
        await page.keyboard.press("Enter")
        const status = card.getByRole("status").filter({ hasText: "The video didn't load." })
        const file = status.getByRole("link", { name: "Open the video file", exact: true })
        await file.and(page.locator(":focus")).waitFor()
        const href = await file.getAttribute("href")
        if (href !== "video-demo/missing.webm") throw new Error(`the file link goes to ${href}`)
        if (await card.locator("video").count() > 0) {
          throw new Error("the failed video is still shown")
        }
        const after = await status.locator("..").boundingBox()
        if (
          before === null || after === null ||
          Math.abs(before.width - after.width) > 0.5 || Math.abs(before.height - after.height) > 0.5
        ) {
          throw new Error(
            `the box moved from ${JSON.stringify(before)} to ${JSON.stringify(after)}`,
          )
        }
        const { violations } = await new AxeBuilder({ page }).include("#demo-DemoVideo").analyze()
        if (violations.length > 0) throw new Error(violations.map(({ id }) => id).join(", "))
      },
    },
    ...([["Enter", "Enter"], ["Space", " "]] as const).map(([label, key]): Spec => ({
      name: `DemoVideo: holding ${label} on a missing clip's play link until the error shows ` +
        "moves focus to the link to the file",
      pageId: "ui",
      expectedConsoleError: missingClip404,
      run: async (page) => {
        const card = page.locator("#demo-DemoVideo")
        const link = card.getByRole("link", { name: "Play video: A missing clip", exact: true })
        await link.scrollIntoViewIfNeeded()
        await link.focus()
        await page.keyboard.down(key)
        const file = card.getByRole("status").getByRole("link", { name: "Open the video file" })
        await file.waitFor()
        await page.keyboard.up(key)
        const focused = await file.and(page.locator(":focus")).waitFor({ timeout: 5_000 })
          .then(() => "the file link", () => page.evaluate(() => document.activeElement?.tagName))
        if (focused !== "the file link") throw new Error(`focus is on ${focused}`)
      },
    })),
    {
      name: "DemoVideo: unmounting while Enter on the play link is still held leaves no keyup " +
        "listener on the document",
      pageId: "ui",
      run: async (page) => {
        const { card, link, video } = await demoVideoCard(page)
        // Counts the document's keyup listeners from here on: added minus removed.
        await page.evaluate(() => {
          const live = new Set<unknown>()
          ;(globalThis as unknown as { liveKeyups: Set<unknown> }).liveKeyups = live
          const add = document.addEventListener.bind(document)
          const remove = document.removeEventListener.bind(document)
          type Listener = EventListenerOrEventListenerObject
          type Options = boolean | EventListenerOptions
          document.addEventListener = (type: string, listener: Listener, options?: Options) => {
            if (type === "keyup") live.add(listener)
            add(type, listener, options)
          }
          document.removeEventListener = (type: string, listener: Listener, options?: Options) => {
            if (type === "keyup") live.delete(listener)
            remove(type, listener, options)
          }
        })
        await link.focus()
        await page.keyboard.down("Enter")
        await video.waitFor()
        // The press's own listeners, kept apart from any the next page adds.
        const pressed = await page.evaluate(() => {
          const scope = globalThis as unknown as { liveKeyups: Set<unknown>; pressed: unknown[] }
          scope.pressed = [...scope.liveKeyups]
          return scope.pressed.length
        })
        if (pressed === 0) throw new Error("the press added no keyup listener to wait for")
        await page.evaluate(() => location.hash = "#/icons")
        await card.waitFor({ state: "detached" })
        const left = await page.evaluate(() => {
          const scope = globalThis as unknown as { liveKeyups: Set<unknown>; pressed: unknown[] }
          return scope.pressed.filter((listener) => scope.liveKeyups.has(listener)).length
        })
        await page.keyboard.up("Enter")
        if (left > 0) throw new Error(`${left} of the press's keyup listeners outlived the card`)
        return `${pressed} added by the press, none left after unmount`
      },
    },
    {
      name: "DemoVideo: starting a second clip pauses the first where it was, and starting the " +
        "first from its own controls pauses the second",
      pageId: "ui",
      run: async (page) => {
        const { card, link } = await demoVideoCard(page)
        const second = card.getByRole("link", {
          name: "Play video: A second test pattern",
          exact: true,
        })
        const firstVideo = card.locator("video[aria-label='A test pattern']")
        const secondVideo = card.locator("video[aria-label='A second test pattern']")
        /**
         * Waits until the video plays and its time has moved: past `after` seconds, or, with
         * `away`, to anything but `after`, since a looping clip paused near its end wraps to 0
         * rather than passing that time.
         */
        const playedPast = (video: typeof firstVideo, after: number, away = false) =>
          video.evaluate((element, { seconds, away }) =>
            new Promise<void>((resolve, reject) => {
              const played = element as HTMLVideoElement
              const timer = setTimeout(() =>
                reject(
                  new Error(
                    `not ${away ? "away from" : "past"} ${seconds}s: paused ${played.paused}, ` +
                      `at ${played.currentTime}s`,
                  ),
                ), 10_000)
              const check = () => {
                const moved = away ? played.currentTime !== seconds : played.currentTime > seconds
                if (played.paused || !moved) return
                clearTimeout(timer)
                played.removeEventListener("timeupdate", check)
                resolve()
              }
              played.addEventListener("timeupdate", check)
              check()
            }), { seconds: after, away })
        const state = (video: typeof firstVideo) =>
          video.evaluate((element) => {
            const played = element as HTMLVideoElement
            return { paused: played.paused, time: played.currentTime }
          })

        await link.click()
        await firstVideo.waitFor()
        await playedPast(firstVideo, 0.5)
        // The clip loops every four seconds, so on a loaded host it can wrap round to 0, or sit at
        // its end, by the second press. "Where it was" is the time the pause event saw, kept on the
        // element itself, and nothing may move the clip once it is paused: a seek while paused, a
        // time that changed since the pause, or a fresh element with no pause on it fails below.
        await firstVideo.evaluate((element) => {
          const video = element as HTMLVideoElement
          video.addEventListener("pause", () => {
            video.dataset.e2ePausedAt = String(video.currentTime)
          }, { once: true })
          video.addEventListener("seeking", () => {
            if (video.paused) video.dataset.e2eSeekedPaused = String(video.currentTime)
          })
        })
        await second.scrollIntoViewIfNeeded()
        await second.click()
        await secondVideo.waitFor()
        await playedPast(secondVideo, 0)
        const first = await state(firstVideo)
        if (!first.paused) throw new Error("the first clip still plays beside the second")
        const pausedAt = Number(await firstVideo.getAttribute("data-e2e-paused-at") ?? Number.NaN)
        const seeked = await firstVideo.getAttribute("data-e2e-seeked-paused")
        if (!Number.isFinite(pausedAt)) throw new Error("the first clip sent no pause event")
        if (seeked !== null) throw new Error(`the paused first clip was moved to ${seeked}s`)
        if (Math.abs(first.time - pausedAt) > 0.01) {
          throw new Error(`the first clip paused at ${pausedAt}s and is now at ${first.time}s`)
        }

        // The video's own play, as its native controls start it, not the poster's press.
        await firstVideo.evaluate((element) => (element as HTMLVideoElement).play())
        await playedPast(firstVideo, first.time, true)
        if (!(await state(secondVideo)).paused) {
          throw new Error("the second clip still plays after the first started again")
        }
      },
    },
    {
      name: "DemoVideo: Ctrl-click and Shift-click open the clip file in a new tab, a Meta-click " +
        "is left to the browser, each leaves the poster; a plain click still plays in place",
      pageId: "ui",
      run: async (page) => {
        const { link, video, playing } = await demoVideoCard(page)
        await modifiedClicksOpenTheLink(page, link, video, /\/video-demo\/clip\.webm$/, playing)
      },
    },
    {
      name: "DemoVideo: with JavaScript off, the play link opens the clip file",
      pageId: "ui",
      run: async (page) => {
        const session = await page.context().newCDPSession(page)
        await session.send("Emulation.setScriptExecutionDisabled", { value: true })
        await page.reload()
        const link = page.locator("#demo-DemoVideo a[aria-label='Play video: A test pattern']")
        await link.scrollIntoViewIfNeeded()
        await Promise.all([page.waitForURL(/\/video-demo\/clip\.webm$/), link.click()])
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name: `DemoVideo in the ${colorScheme} palette: axe finds nothing on the card, before and ` +
        "after the press",
      pageId: "ui",
      colorScheme,
      run: async (page, operation) => {
        operation("preparing the DemoVideo card")
        const { link, video } = await demoVideoCard(page)
        await page.addStyleTag({ content: `[data-card-part="demo"] { background-image: none; }` })
        const scan = async (state: string) => {
          operation(`axe ${state}`)
          const { violations } = await new AxeBuilder({ page }).include("#demo-DemoVideo")
            .analyze()
          if (violations.length > 0) {
            throw new Error(`${state}: ${violations.map(({ id }) => id).join(", ")}`)
          }
        }
        await scan("before the press")
        operation("pressing the video link")
        await link.click()
        operation("waiting for the video")
        await video.waitFor()
        await scan("after the press")
      },
    })),
  ]
}

/**
 * The `YouTubeVideo` card, with every request to a YouTube host answered by a blank local page, so
 * the specs need no network and can count what the page asked YouTube for.
 */
async function youTubeVideoCard(page: Page) {
  const youTube: string[] = []
  await page.route(
    /^https:\/\/([a-z0-9-]+\.)*(youtube|youtube-nocookie|ytimg|googlevideo)\.com\//,
    (route) => {
      youTube.push(route.request().url())
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><html lang='en'><title>Player</title><main><h1>Player</h1></main>",
      })
    },
  )
  const card = page.locator("#demo-YouTubeVideo")
  const link = card.getByRole("link", {
    name: "Play video: Big Buck Bunny",
    exact: true,
  })
  await link.scrollIntoViewIfNeeded()
  return { card, link, youTube, player: card.locator("iframe") }
}

/**
 * Waits until the card's player holds focus. Read from `document.activeElement`: an `<iframe>` that
 * holds focus does not always match `:focus` in a headless page.
 */
async function focusInPlayer(page: Page) {
  await page.waitForFunction(() =>
    document.activeElement !== null &&
    document.activeElement === document.querySelector("#demo-YouTubeVideo iframe")
  )
}

/**
 * Serves the loop's files with byte ranges, as GitHub Pages and every CDN do. The preview server
 * answers a range request with the whole file and a 200, and Chromium cannot seek in such a
 * response, so without this no spec could see the clip keep its time.
 */
async function serveLoopsWithRanges(page: Page): Promise<void> {
  await page.route(/\/video-demo\/loop-(light|dark)\.(webm|mp4)$/, async (route) => {
    const response = await route.fetch()
    const body = await response.body()
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers()["range"] ?? "")
    if (range === null) return route.fulfill({ response, body })
    const start = Number(range[1])
    const end = range[2] === "" ? body.length - 1 : Math.min(Number(range[2]), body.length - 1)
    await route.fulfill({
      status: 206,
      headers: {
        "content-type": response.headers()["content-type"] ?? "video/webm",
        "accept-ranges": "bytes",
        "content-range": `bytes ${start}-${end}/${body.length}`,
      },
      body: body.subarray(start, end + 1),
    })
  })
}

/** The working loop of the `LoopVideo` card, its button and what its clip is doing. */
function loopVideoCard(page: Page) {
  const card = page.locator("#demo-LoopVideo")
  const frame = card.locator("figure").filter({ hasText: "A six-second test loop" })
  /** The clip's state, read off the element. */
  const state = () =>
    frame.locator("video").evaluate((element) => {
      const clip = element as HTMLVideoElement
      return {
        paused: clip.paused,
        loop: clip.loop,
        time: clip.currentTime,
        src: clip.currentSrc,
        label: clip.getAttribute("aria-label"),
      }
    })
  return {
    frame,
    state,
    /** The pause/play button, under either of its names. */
    button: (label: "Pause animation" | "Play animation") =>
      frame.getByRole("button", { name: `${label}: Test loop`, exact: true }),
    /** Every request this page made for one of the loop's files, by resource timing. */
    loopRequests: () =>
      page.evaluate(() =>
        performance.getEntriesByType("resource").map((entry) => entry.name)
          .filter((name) => /\/video-demo\/loop-(light|dark)\.(webm|mp4)$/.test(name))
      ),
    /** Waits until the clip is playing and has moved past its first frame. */
    playing: () =>
      frame.locator("video").evaluate((element) =>
        new Promise<void>((resolve, reject) => {
          const clip = element as HTMLVideoElement
          const timer = setTimeout(() =>
            reject(
              new Error(
                `not playing: paused ${clip.paused}, readyState ${clip.readyState}, ` +
                  `currentTime ${clip.currentTime}`,
              ),
            ), 10_000)
          const done = () => {
            if (clip.paused || clip.currentTime === 0) return
            clearTimeout(timer)
            clip.removeEventListener("timeupdate", done)
            resolve()
          }
          clip.addEventListener("timeupdate", done)
          done()
        })
      ),
    /** Waits until the clip is paused, for at most five seconds. */
    paused: () =>
      frame.locator("video").evaluate((element) =>
        new Promise<void>((resolve, reject) => {
          const clip = element as HTMLVideoElement
          const timer = setTimeout(() => reject(new Error("the clip did not pause")), 5_000)
          const done = () => {
            if (!clip.paused) return
            clearTimeout(timer)
            resolve()
          }
          clip.addEventListener("pause", done)
          done()
        })
      ),
    /** Scrolls the page until the clip is wholly out of the viewport, above it. */
    scrollAway: () =>
      frame.evaluate((element) => {
        const box = element.getBoundingClientRect()
        globalThis.scrollBy(0, box.bottom + 40)
      }),
  }
}

/**
 * The `LoopVideo` card: nothing loads before the clip is in view; in view it plays, out of view it
 * pauses; the button pauses it by keyboard and that pause holds; dark pages play the dark files and
 * a theme change keeps the time; reduced motion never autoplays; a missing file keeps the still.
 */
function loopVideoSpecs(): Spec[] {
  return [
    {
      name: "LoopVideo: no request for the loop before it is in view; in view it plays the light " +
        "files in a loop, and scrolled out of view it pauses",
      pageId: "ui",
      run: async (page) => {
        const { frame, state, loopRequests, playing, paused, scrollAway } = loopVideoCard(page)
        await frame.locator("video").waitFor({ state: "attached" })
        const box = await frame.boundingBox()
        const viewport = page.viewportSize()
        if (box === null || viewport === null || box.y < viewport.height) {
          throw new Error(`the loop starts in view at ${box?.y}, so the spec proves nothing`)
        }
        const early = await loopRequests()
        if (early.length > 0) {
          throw new Error(`requested before it was in view: ${early.join(", ")}`)
        }
        if (!(await state()).paused) throw new Error("the clip plays out of view")

        await frame.scrollIntoViewIfNeeded()
        await playing()
        const shown = await state()
        if (!shown.loop) throw new Error("the clip does not loop")
        if (!/\/video-demo\/loop-light\.webm$/.test(shown.src)) {
          throw new Error(`the clip plays ${shown.src}, not the light WebM`)
        }
        await scrollAway()
        await paused()
        return `${(await loopRequests()).length} loop request(s) once in view`
      },
    },
    {
      name: "LoopVideo: Tab reaches the 44 px button, Enter pauses the clip and renames the " +
        "button, the pause holds when the clip scrolls out and back in, Escape hides the hint, " +
        "and Space plays it again",
      pageId: "ui",
      run: async (page) => {
        const { frame, button, state, playing, paused, scrollAway } = loopVideoCard(page)
        await frame.scrollIntoViewIfNeeded()
        await playing()
        const pause = button("Pause animation")
        await pause.focus()
        await page.keyboard.press("Shift+Tab")
        await page.keyboard.press("Tab")
        await pause.and(page.locator(":focus-visible")).waitFor()
        const size = await pause.boundingBox()
        if (size === null || size.width < 44 || size.height < 44) {
          throw new Error(`the button is ${size?.width}x${size?.height} px`)
        }
        const hint = frame.locator(`[aria-hidden="true"]`).filter({
          hasText: "Pause animation: Test loop",
        })
        await hint.waitFor({ state: "visible" })
        await page.keyboard.press("Escape")
        await hint.waitFor({ state: "hidden" })

        await page.keyboard.press("Enter")
        await paused()
        const play = button("Play animation")
        await play.and(page.locator(":focus")).waitFor()
        const held = (await state()).time
        await scrollAway()
        await frame.scrollIntoViewIfNeeded()
        // The observer has had time to call for play if it were going to.
        await hold(1_000)
        const after = await state()
        if (!after.paused || after.time !== held) {
          throw new Error(`the pause did not hold: paused ${after.paused}, ${held} → ${after.time}`)
        }
        await play.focus()
        await page.keyboard.press(" ")
        await playing()
        await button("Pause animation").waitFor()
      },
    },
    {
      name:
        "LoopVideo on a dark page: the dark files play, and a switch to light loads the light " +
        "files at the same time and keeps playing",
      pageId: "ui",
      colorScheme: "dark",
      run: async (page) => {
        await serveLoopsWithRanges(page)
        const { frame, state, playing } = loopVideoCard(page)
        await frame.scrollIntoViewIfNeeded()
        await playing()
        const dark = await state()
        if (!/\/video-demo\/loop-dark\.webm$/.test(dark.src)) {
          throw new Error(`a dark page plays ${dark.src}`)
        }
        type Seek = { atLoad: number; time: number; duration: number; paused: boolean }
        type Watched = typeof globalThis & { e2eLightSeek?: Seek }
        // The kept position is the clip's time when the component calls `load()` for the light
        // files, not a time read before the theme changes: a slow render can delay that call for
        // seconds, long enough for the six-second loop to wrap, and the clip rightly resumes from
        // where it is then. The light files' seek to it is read in its own `seeked` callback,
        // before playback moves the time on. Both listeners go in before the switch, and the
        // switch waits until the clip is a second in, so the position to keep is not the start.
        await frame.locator("video").evaluate((element) =>
          new Promise<void>((resolve) => {
            const clip = element as HTMLVideoElement
            const load = clip.load.bind(clip)
            let atLoad: number | undefined
            clip.load = () => {
              atLoad = clip.currentTime
              load()
            }
            clip.addEventListener("seeked", function seeked() {
              if (atLoad === undefined || !/loop-light\.webm$/.test(clip.currentSrc)) return
              clip.removeEventListener("seeked", seeked)
              const { currentTime: time, duration, paused } = clip
              const seek = { atLoad, time, duration, paused }
              ;(globalThis as Watched).e2eLightSeek = seek
            })
            const secondIn = () => {
              if (clip.currentTime < 1) return
              clip.removeEventListener("timeupdate", secondIn)
              resolve()
            }
            clip.addEventListener("timeupdate", secondIn)
            secondIn()
          })
        )
        await page.emulateMedia({ colorScheme: "light" })
        const light = await (await page.waitForFunction(() => (globalThis as Watched).e2eLightSeek))
          .jsonValue() as Seek
        if (light.paused) throw new Error("the clip stopped on the theme change")
        // Forward along the loop: a clip that was at its very end resumes from the start. Playback
        // can begin before the seek ends, so the light files may land a little past the kept time;
        // a lost position starts them over, most of a loop away.
        const ahead = (light.time - light.atLoad + light.duration) % light.duration
        if (ahead > 1) {
          throw new Error(`the clip went back from ${light.atLoad}s to ${light.time}s`)
        }
      },
    },
    {
      name:
        "LoopVideo under reduced motion: in view it does not start; the button plays it once, " +
        "without a loop",
      pageId: "ui",
      run: async (page) => {
        await page.emulateMedia({ reducedMotion: "reduce" })
        await page.reload()
        await page.locator(`html[data-hydrated="true"]`).waitFor()
        const { frame, button, state, loopRequests, playing } = loopVideoCard(page)
        await frame.scrollIntoViewIfNeeded()
        const play = button("Play animation")
        await play.waitFor()
        await hold(1_000)
        if (!(await state()).paused) throw new Error("the clip started by itself")
        const early = await loopRequests()
        if (early.length > 0) throw new Error(`requested before the press: ${early.join(", ")}`)
        await play.click()
        await playing()
        if ((await state()).loop) throw new Error("the clip loops under reduced motion")
      },
    },
    {
      name: "LoopVideo: a loop no browser can play keeps its still, named by the title, and " +
        "draws no button",
      pageId: "ui",
      run: async (page) => {
        const frame = page.locator("#demo-LoopVideo figure").filter({
          hasText: "no browser can play",
        })
        await frame.scrollIntoViewIfNeeded()
        await frame.getByRole("img", { name: "A loop that cannot play.", exact: true }).waitFor()
        await frame.locator("video").waitFor({ state: "detached" })
        if (await frame.getByRole("button").count() > 0) {
          throw new Error("the failed loop still draws its button")
        }
      },
    },
    {
      name: "LoopVideo with its button below: at 343 and 600 px, left to right and right to " +
        "left, the 44 px button sits under the clip at its inline end; Tab focuses it, Escape " +
        "hides its hint, axe finds no violation, and a failed clip keeps the empty row",
      pageId: "ui",
      run: async (page) => {
        const card = page.locator("#demo-LoopVideo")
        const frame = card.locator("figure").filter({ hasText: `buttonPlacement="below"` })
        const clip = frame.locator("video")
        const root = frame.locator("div:has(> div > picture)")
        const button = frame.getByRole("button", {
          name: /^(Pause|Play) animation: Loop with the button below$/,
        })
        await frame.scrollIntoViewIfNeeded()
        await button.waitFor()
        const seen: string[] = []
        for (const dir of ["ltr", "rtl"]) {
          await card.evaluate((element, value) => element.setAttribute("dir", value), dir)
          for (const width of [343, 600]) {
            // The loop's root takes the width, and its figure is lifted to the viewport's top
            // corner, on the page's background, so no card or column clips it.
            await root.evaluate((element, px) => {
              ;(element as HTMLElement).style.width = `${px}px`
              const figure = (element.closest("figure") as HTMLElement).style
              figure.position = "fixed"
              figure.insetBlockStart = "0"
              figure.insetInlineStart = "0"
              figure.width = "max-content"
              figure.zIndex = "100"
              figure.padding = "16px"
              figure.background = getComputedStyle(document.body).backgroundColor
            }, width)
            const box = await clip.boundingBox()
            const at = await button.boundingBox()
            if (box === null || at === null) throw new Error("the clip or its button has no box")
            if (Math.round(box.width) !== width) {
              throw new Error(`the clip is ${box.width} px wide, not ${width}`)
            }
            if (at.y < box.y + box.height) {
              throw new Error(`${dir} ${width}: the button's top ${at.y} is over the clip`)
            }
            const end = dir === "ltr" ? box.x + box.width - (at.x + at.width) : at.x - box.x
            if (Math.abs(end - 8) > 1) {
              throw new Error(`${dir} ${width}: the button is ${end} px from the clip's end, not 8`)
            }
            if (at.width < 44 || at.height < 44) {
              throw new Error(`the button is ${at.width}x${at.height} px`)
            }
            seen.push(`${dir} ${width}: button top ${at.y - box.y - box.height} px under the clip`)
          }
        }
        await card.evaluate((element) => element.removeAttribute("dir"))
        await root.evaluate((element) => {
          element.removeAttribute("style")
          element.closest("figure")?.removeAttribute("style")
        })
        await frame.scrollIntoViewIfNeeded()

        await button.focus()
        await page.keyboard.press("Shift+Tab")
        await page.keyboard.press("Tab")
        await button.and(page.locator(":focus-visible")).waitFor()
        const hint = frame.locator(`[aria-hidden="true"]`).filter({
          hasText: "animation: Loop with the button below",
        })
        await hint.waitFor({ state: "visible" })
        await page.keyboard.press("Escape")
        await hint.waitFor({ state: "hidden" })
        const axe = await axeCleanIn(page, ["#demo-LoopVideo"])

        // The row: the sibling after the clip's box, which holds the poster.
        const row = frame.locator("div:has(> picture) + div")
        const rowBox = await row.boundingBox()
        await clip.evaluate((element) => element.dispatchEvent(new Event("error")))
        await clip.waitFor({ state: "detached" })
        if (await frame.getByRole("button").count() > 0) {
          throw new Error("the failed loop still draws its button")
        }
        const failedBox = await row.boundingBox()
        if (
          rowBox === null || failedBox === null || failedBox.height !== rowBox.height ||
          rowBox.height < 44
        ) {
          throw new Error(`the row went from ${rowBox?.height} to ${failedBox?.height} px`)
        }
        return `${seen.join("; ")}; ${axe}`
      },
    },
    ...(["light", "dark"] as const).map((colorScheme): Spec => ({
      name: `LoopVideo: axe finds no violation on the playing and the failed loop, ${colorScheme}`,
      pageId: "ui",
      colorScheme,
      run: async (page) => {
        const { frame, playing } = loopVideoCard(page)
        await frame.scrollIntoViewIfNeeded()
        await playing()
        await page.locator("#demo-LoopVideo figure").filter({ hasText: "no browser can play" })
          .locator("video").waitFor({ state: "detached" })
        return await axeCleanIn(page, ["#demo-LoopVideo"])
      },
    })),
  ]
}

/**
 * The `YouTubeVideo` card: nothing goes to YouTube before the press; a click, Enter or Space puts
 * the nocookie player in the poster's box with focus inside it, and the page does not scroll.
 */
function youTubeVideoSpecs(): Spec[] {
  const embed = "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?autoplay=1"
  return [
    {
      name: "YouTubeVideo: no request to YouTube and no iframe before the press; a click puts " +
        "the titled nocookie player in the poster's box and moves focus into it",
      pageId: "ui",
      run: async (page) => {
        const { card, link, youTube, player } = await youTubeVideoCard(page)
        if (await card.locator("iframe").count() > 0) throw new Error("an iframe exists early")
        if (youTube.length > 0) throw new Error(`requested early: ${youTube.join(", ")}`)
        const href = await link.getAttribute("href")
        if (href !== "https://www.youtube.com/watch?v=aqz-KE-bpKQ") {
          throw new Error(`the link goes to ${href}`)
        }
        const before = await link.boundingBox()
        await link.click()
        await focusInPlayer(page)
        const src = await player.getAttribute("src")
        if (src !== embed) throw new Error(`the player loads ${src}`)
        const referrer = await player.getAttribute("referrerpolicy")
        if (referrer !== "strict-origin-when-cross-origin") {
          throw new Error(`the player's referrerpolicy is ${referrer}`)
        }
        const title = await player.getAttribute("title")
        if (title !== "Big Buck Bunny") {
          throw new Error(`the player is titled ${title}`)
        }
        if (!page.url().includes("#/")) throw new Error(`the click navigated to ${page.url()}`)
        const after = await player.boundingBox()
        if (
          before === null || after === null ||
          Math.abs(before.width - after.width) > 0.5 || Math.abs(before.height - after.height) > 0.5
        ) {
          throw new Error(
            `the box moved from ${JSON.stringify(before)} to ${JSON.stringify(after)}`,
          )
        }
        const { violations } = await new AxeBuilder({ page }).include("#demo-YouTubeVideo")
          .analyze()
        if (violations.length > 0) throw new Error(violations.map(({ id }) => id).join(", "))
      },
    },
    {
      // The spec does not let the browser open the new tab. Playwright's routes miss the first
      // request of a tab the browser opens on its own, so that tab loaded the real YouTube, and
      // the spec failed whenever YouTube was slow or out of reach (#1544). It checks instead that
      // the card leaves these clicks to the browser, which opens a link in a new tab for them.
      name: "YouTubeVideo: Ctrl-click and Shift-click leave the watch page link to the browser " +
        "and leave the poster; a plain click still starts the player in place",
      pageId: "ui",
      run: async (page) => {
        const { link, player } = await youTubeVideoCard(page)
        const href = await link.getAttribute("href")
        if (href !== "https://www.youtube.com/watch?v=aqz-KE-bpKQ") {
          throw new Error(`the play link goes to ${href}`)
        }
        // Runs after the card's own click handler: records whether the card cancelled the
        // browser's action, then cancels it, so no tab opens.
        await page.evaluate(() => {
          const cancelled: boolean[] = []
          Object.assign(globalThis, { linkClicks: cancelled })
          globalThis.addEventListener("click", (event) => {
            // Read from the event's path, which the browser fixed when the click began: a click
            // that plays has already swapped the link for the player, so it has left the card.
            const path = event.composedPath()
            const inCard = path.some((node) =>
              node instanceof Element && node.id === "demo-YouTubeVideo"
            )
            if (!inCard || !path.some((node) => node instanceof HTMLAnchorElement)) return
            cancelled.push(event.defaultPrevented)
            event.preventDefault()
          })
        })
        const clicks = () =>
          page.evaluate(() => (globalThis as unknown as { linkClicks: boolean[] }).linkClicks)
        const before = page.url()
        for (const [index, modifier] of (["Control", "Shift"] as const).entries()) {
          await link.click({ modifiers: [modifier] })
          const seen = await clicks()
          if (seen.length !== index + 1) {
            throw new Error(`the ${modifier}-click never reached the page`)
          }
          if (seen[index]) throw new Error(`the card took the ${modifier}-click itself`)
          if (await player.count() > 0) throw new Error(`${modifier}-click also played in place`)
          if (page.url() !== before) throw new Error(`${modifier}-click navigated to ${page.url()}`)
        }
        await link.click()
        await focusInPlayer(page)
        if ((await clicks())[2] !== true) throw new Error("the card left the plain click alone")
      },
    },
    ...(["Enter", " "] as const).map((key): Spec => ({
      name: `YouTubeVideo: ${key === " " ? "Space" : "Enter"} on the focused play link starts ` +
        "the player, with focus inside it and the page not scrolled",
      pageId: "ui",
      run: async (page) => {
        const { link } = await youTubeVideoCard(page)
        await link.focus()
        const scrolled = () => page.evaluate(() => globalThis.scrollY)
        const before = await scrolled()
        await page.keyboard.press(key)
        await focusInPlayer(page)
        const after = await scrolled()
        if (Math.abs(after - before) > 1) throw new Error(`the page scrolled ${after - before}px`)
      },
    })),
  ]
}

export const specs: readonly Spec[] = [
  ...demoVideoSpecs(),
  ...loopVideoSpecs(),
  ...youTubeVideoSpecs(),
]
