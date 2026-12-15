import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { DemoVideo, type DemoVideoProps } from "./demo-video.tsx"
import { DemoVideoClip, type DemoVideoTrack, playClip, playOneAtATime } from "./demo-video-clip.tsx"

const PROPS: DemoVideoProps = {
  title: "Creating an invoice",
  poster: { src: "/demo.webp", width: 1280, height: 720 },
  sources: [
    { src: "/demo.webm", type: "video/webm" },
    { src: "/demo.mp4", type: "video/mp4" },
  ],
}

describe("DemoVideo", () => {
  it("renders the poster inside a link to the first source, with no video element", () => {
    const html = render(<DemoVideo {...PROPS} />)
    expect(html).toMatch(/^<a href="\/demo\.webm" aria-label="Play video: Creating an invoice"/)
    expect(html).toContain('src="/demo.webp"')
    expect(html).not.toContain("<video")
    expect(html).not.toContain("<source")
    expect(html).not.toContain("/demo.mp4")
  })

  it("sizes the box by the poster's width and height, with no style attribute a strict CSP blocks", () => {
    const html = render(<DemoVideo {...PROPS} />)
    expect(html).toMatch(/<img [^>]*width="1280" height="720"/)
    expect(html).not.toMatch(/\sstyle=/)
  })

  it("loads the poster lazily by default and eagerly, at high priority, with eager", () => {
    const lazy = render(<DemoVideo {...PROPS} />)
    expect(lazy).toContain('loading="lazy"')
    expect(lazy).not.toContain("fetchpriority")
    const eager = render(<DemoVideo {...PROPS} eager />)
    expect(eager).toContain('loading="eager"')
    expect(eager).toContain('fetchpriority="high"')
  })

  it("passes the poster's srcset and sizes to the image", () => {
    const html = render(
      <DemoVideo
        {...PROPS}
        poster={{ ...PROPS.poster, srcset: "/demo-640.webp 640w", sizes: "100vw" }}
      />,
    )
    expect(html).toMatch(/<img [^>]*srcset="\/demo-640\.webp 640w" sizes="100vw"/)
  })

  it("draws a picture with a dark source when the poster has a dark variant", () => {
    const html = render(
      <DemoVideo
        {...PROPS}
        poster={{
          ...PROPS.poster,
          sizes: "100vw",
          dark: { srcset: "/demo-dark.webp", media: "(prefers-color-scheme: dark)" },
        }}
      />,
    )
    expect(html).toContain(
      '<picture class="contents"><source media="(prefers-color-scheme: dark)" ' +
        'srcset="/demo-dark.webp" sizes="100vw"/><img src="/demo.webp"',
    )
  })

  it("draws the poster as a plain img without a dark variant", () => {
    const html = render(<DemoVideo {...PROPS} />)
    expect(html).not.toContain("<picture")
    expect(html).not.toContain("<source")
  })

  it("hides the play mark and the decorative poster from assistive tech", () => {
    const html = render(<DemoVideo {...PROPS} />)
    expect(html).toMatch(/<img [^>]* alt(?:="")? aria-hidden="true" /)
    expect(html).toMatch(/<span aria-hidden="true"[^>]*><span [^>]*rounded-full bg-scrim/)
  })

  it("words the link's name with playLabel", () => {
    expect(render(<DemoVideo {...PROPS} playLabel="Watch" />)).toContain(
      'aria-label="Watch: Creating an invoice"',
    )
  })

  it("appends the caller's class after its own", () => {
    expect(render(<DemoVideo {...PROPS} class="rounded-lg" />)).toMatch(
      /^<a [^>]*class="relative block w-full overflow-hidden group [^"]* rounded-lg"/,
    )
  })

  it("puts the caller's other attributes, such as analytics data attributes, on the play link", () => {
    const html = render(
      <DemoVideo
        {...PROPS}
        id="intro-clip"
        data-umami-event="play-demo"
        data-umami-event-item="seed"
      />,
    )
    expect(html).toMatch(
      /^<a id="intro-clip" data-umami-event="play-demo" data-umami-event-item="seed" href="\/demo\.webm"/,
    )
  })

  it("throws without a source", () => {
    expect(() => render(<DemoVideo {...PROPS} sources={[]} />)).toThrow(
      "DemoVideo needs at least one source",
    )
  })

  describe("the playing clip", () => {
    const clip = () =>
      render(
        <DemoVideoClip
          videoRef={{ current: null }}
          sources={PROPS.sources}
          tracks={[]}
          title={PROPS.title}
          width={1280}
          height={720}
          loop={false}
          onFail={() => {}}
        />,
      )

    it("shows the whole frame, so full screen adds bars instead of cutting the clip", () => {
      const html = clip()
      expect(html).toMatch(/^<video [^>]*class="[^"]*\bobject-contain\b/)
      expect(html).not.toContain("object-cover")
    })

    it("is not muted, so the clip plays with its sound", () => {
      expect(clip()).not.toMatch(/^<video [^>]*\bmuted\b/)
    })

    describe("caption tracks", () => {
      const withTracks = (tracks: readonly DemoVideoTrack[]) =>
        render(
          <DemoVideoClip
            videoRef={{ current: null }}
            sources={PROPS.sources}
            tracks={tracks}
            title={PROPS.title}
            width={1280}
            height={720}
            loop={false}
            onFail={() => {}}
          />,
        )
      const ENGLISH = { src: "/en.vtt", srclang: "en", label: "English" }

      it("renders no track element without tracks", () => {
        expect(withTracks([])).not.toContain("<track")
      })

      it("renders one track per entry, in order, after the last source", () => {
        const html = withTracks([ENGLISH, { src: "/de.vtt", srclang: "de", label: "Deutsch" }])
        expect(html).toMatch(
          /<source [^>]*src="\/demo\.mp4"[^>]*\/><track [^>]*src="\/en\.vtt"[^>]*\/><track [^>]*src="\/de\.vtt"[^>]*\/><\/video>$/,
        )
        expect(html).toMatch(/<track [^>]*srclang="en" label="English"/)
        expect(html).toMatch(/<track [^>]*srclang="de" label="Deutsch"/)
      })

      it("writes kind captions when kind is omitted, not the HTML default subtitles", () => {
        expect(withTracks([ENGLISH])).toMatch(/<track [^>]*kind="captions"/)
      })

      it("writes the given kind", () => {
        expect(withTracks([{ ...ENGLISH, kind: "subtitles" }])).toMatch(
          /<track [^>]*kind="subtitles"/,
        )
      })

      it("marks a track default when default is true", () => {
        expect(withTracks([{ ...ENGLISH, default: true }])).toMatch(/<track [^>]*\bdefault\b/)
      })

      it("writes no default attribute when default is omitted or false", () => {
        expect(withTracks([ENGLISH])).not.toMatch(/<track [^>]*\bdefault\b/)
        expect(withTracks([{ ...ENGLISH, default: false }])).not.toMatch(
          /<track [^>]*\bdefault\b/,
        )
      })
    })
  })

  it("keeps tracks off the play link before the press", () => {
    const html = render(
      <DemoVideo {...PROPS} tracks={[{ src: "/en.vtt", srclang: "en", label: "English" }]} />,
    )
    expect(html).not.toContain("tracks")
    expect(html).not.toContain("/en.vtt")
  })

  describe("playClip", () => {
    it("plays with sound when the browser allows it", async () => {
      const calls: boolean[] = []
      const video = {
        muted: false,
        play() {
          calls.push(this.muted)
          return Promise.resolve()
        },
      }
      await playClip(video)
      expect(calls).toEqual([false])
      expect(video.muted).toBe(false)
    })

    it("mutes the clip and plays again when the browser refuses sound", async () => {
      const calls: boolean[] = []
      const video = {
        muted: false,
        play() {
          calls.push(this.muted)
          return this.muted
            ? Promise.resolve()
            : Promise.reject(new DOMException("", "NotAllowedError"))
        },
      }
      await playClip(video)
      expect(calls).toEqual([false, true])
      expect(video.muted).toBe(true)
    })

    it("leaves the clip unmuted and paused when a pause cancels its play", async () => {
      const calls: boolean[] = []
      const video = {
        muted: false,
        play() {
          calls.push(this.muted)
          return Promise.reject(new DOMException("", "AbortError"))
        },
      }
      await playClip(video)
      expect(calls).toEqual([false])
      expect(video.muted).toBe(false)
    })

    it("settles without throwing when even the muted play is refused", async () => {
      const video = {
        muted: false,
        play: () => Promise.reject(new DOMException("", "NotAllowedError")),
      }
      await playClip(video)
      expect(video.muted).toBe(true)
    })
  })

  describe("playOneAtATime", () => {
    /** A clip that keeps a position, which `pause()` must leave alone. */
    class FakeClip extends EventTarget {
      paused = false
      currentTime = 0
      play() {
        this.paused = false
        this.dispatchEvent(new Event("play"))
      }
      pause() {
        this.paused = true
      }
    }

    it("pauses the playing clip, at its position, when another one starts", () => {
      const first = new FakeClip()
      const second = new FakeClip()
      const forgetFirst = playOneAtATime(first)
      const forgetSecond = playOneAtATime(second)
      try {
        first.play()
        first.currentTime = 2.5
        second.play()
        expect(first.paused).toBe(true)
        expect(first.currentTime).toBe(2.5)
        expect(second.paused).toBe(false)
        first.play()
        expect(second.paused).toBe(true)
        expect(first.paused).toBe(false)
      } finally {
        forgetFirst()
        forgetSecond()
      }
    })

    it("leaves a removed clip alone, and a removed clip pauses no one", () => {
      const kept = new FakeClip()
      const removed = new FakeClip()
      const forgetKept = playOneAtATime(kept)
      playOneAtATime(removed)()
      try {
        removed.play()
        expect(kept.paused).toBe(false)
        kept.play()
        expect(removed.paused).toBe(false)
      } finally {
        forgetKept()
      }
    })
  })
})
