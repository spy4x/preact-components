import { join } from "@spy4x/preact-cn/join"
import { useSignal } from "@preact/signals"
import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import {
  DemoVideoClip,
  type DemoVideoSource,
  type DemoVideoTrack,
  playClip,
  playOneAtATime,
} from "./demo-video-clip.tsx"
import { isPlainClick } from "./link.tsx"
import { playLinkClass, PlayMark, posterClass } from "./play-mark.tsx"
import { useLabels } from "./i18n.tsx"
import {
  aspectRef,
  type DemoVideoDarkPoster,
  type DemoVideoPoster,
  PosterPicture,
} from "./poster-picture.tsx"

export type { DemoVideoDarkPoster, DemoVideoPoster, DemoVideoSource, DemoVideoTrack }

/**
 * Props of {@link DemoVideo}. Any other attribute, such as `id` or a `data-*` attribute for
 * analytics, goes onto the play link, so a caller can count the press.
 */
export interface DemoVideoProps extends
  Omit<
    JSX.AnchorHTMLAttributes<HTMLAnchorElement>,
    | "href"
    | "class"
    | "className"
    | "style"
    | "title"
    | "children"
    | "onClick"
    | "onKeyDown"
    | "onKeyUp"
    | "aria-label"
    | "loop"
  > {
  /**
   * The still frame shown before the press, with its size so nothing shifts, and optionally its
   * dark variant.
   */
  poster: DemoVideoPoster
  /**
   * The clip's files, the preferred one first (WebM before MP4). The first is also the link a
   * reader without JavaScript follows. At least one is required.
   */
  sources: readonly DemoVideoSource[]
  /**
   * The clip's captions or other WebVTT files, one `<track>` each. Serve them from the page's own
   * origin: the browser refuses a track from another origin unless it allows CORS. Without
   * JavaScript the play link opens the bare clip file, with no captions. Defaults to none.
   */
  tracks?: readonly DemoVideoTrack[]
  /** What the clip shows. It names the play link and the video. */
  title: string
  /** Words before the title in the play link's name. Defaults to `"Play video"`. */
  playLabel?: string
  /**
   * The poster is on the first screen: it loads with `loading="eager"` and `fetchpriority="high"`.
   * Defaults to `false`, a lazy poster.
   */
  eager?: boolean
  /** Play the clip in a loop, except when the reader asks for reduced motion. */
  loop?: boolean
  /** Shown in the clip's box when no source can play. Defaults to `"The video didn't load."`. */
  errorLabel?: string
  /** The link to the first source under {@link errorLabel}. Defaults to `"Open the video file"`. */
  openFileLabel?: string
  /** Utilities for the root, appended to its own and merged with none of them. */
  class?: string
}

/** The box both the poster and the clip fill, so the swap moves nothing. */
const frameClass = "relative block w-full overflow-hidden"

/** The message that takes the clip's place when no source can play. */
const failedClass =
  "flex h-full w-full flex-col items-center justify-center gap-2 bg-canvas p-4 text-center text-sm text-foreground"

const fileLinkClass =
  "rounded-sm font-medium underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"

/** Where a {@link DemoVideo} is: the poster, the clip playing, or a clip that could not load. */
type Phase =
  | { kind: "poster" }
  | { kind: "playing"; loop: boolean }
  | { kind: "failed"; hadFocus: boolean }

/** Whether the reader asks for reduced motion. Read in a handler, so never on the server. */
function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
}

/** The English words of `DemoVideo`, each one a prop of its own. */
const DEMO_VIDEO_LABELS: Required<
  Pick<DemoVideoProps, "playLabel" | "errorLabel" | "openFileLabel">
> = {
  playLabel: "Play video",
  errorLabel: "The video didn't load.",
  openFileLabel: "Open the video file",
}

/**
 * A demo clip that costs nothing until it is asked for: a poster with a play mark, swapped for the
 * clip on press.
 *
 * The server renders the poster `<img>` inside a link to the first source, so without JavaScript
 * the link opens the clip in the browser's own player. With `poster.dark` the image is a
 * `<picture>` whose dark `<source>` shows while `poster.dark.media` matches. After hydration, a
 * click, Enter or Space on the link stays on the page and puts
 * `<video controls autoplay playsinline>` in the poster's place, at the same aspect, and focus
 * moves to the video so a keyboard reader can pause it at once. The clip plays with its sound,
 * since the press is the reader's own gesture; when the browser still refuses sound, it plays
 * muted. The video is `object-contain`, so in full screen on a screen of another aspect the whole
 * frame shows, with dark bars. No `<video>` element exists
 * before the press, so the browser fetches no video bytes. Under `prefers-reduced-motion: reduce`
 * the clip still plays, since the reader asked for it, but `loop` is ignored. One clip plays at a
 * time: when one starts, by the press or its own controls, every other `DemoVideo` on the page
 * pauses where it is, so two soundtracks never overlap. Any other attribute
 * goes onto the play link, so `data-*` analytics attributes count the press.
 *
 * When no source can play (the video, or its last `<source>`, fires `error`), the box keeps its
 * size and shows `errorLabel` with a link to the first source; focus moves to that link when it was
 * on the video, or still waited for the release of the key that pressed play.
 *
 * @param props The poster, the sources and the title, see {@link DemoVideoProps}.
 * @returns The poster link, the playing video after the press, or the message when it failed.
 * @throws When `sources` is empty: there is nothing to play or link to.
 */
export function DemoVideo(
  {
    poster,
    sources,
    tracks = [],
    title,
    playLabel: playLabelProp,
    eager = false,
    loop = false,
    errorLabel: errorLabelProp,
    openFileLabel: openFileLabelProp,
    class: className,
    ...rest
  }: DemoVideoProps,
): JSX.Element {
  const { playLabel, errorLabel, openFileLabel } = useLabels(
    "DemoVideo",
    DEMO_VIDEO_LABELS,
    { playLabel: playLabelProp, errorLabel: errorLabelProp, openFileLabel: openFileLabelProp },
  )
  const first = sources[0]
  if (first === undefined) throw new Error("DemoVideo needs at least one source")
  const phase = useSignal<Phase>({ kind: "poster" })
  const video = useRef<HTMLVideoElement>(null)
  const fileLink = useRef<HTMLAnchorElement>(null)
  const current = phase.value

  // The key that pressed the link, until it is released. Focus waits for the release: the key's
  // own keyup or keypress on a focused `<video controls>` toggles playback and pauses the clip.
  const pressingKey = useRef<string | null>(null)
  // The document's keyup listener that waits for that release, while it waits.
  const release = useRef<((up: KeyboardEvent) => void) | null>(null)
  const stopWaiting = () => {
    if (release.current !== null) document.removeEventListener("keyup", release.current, true)
    release.current = null
    pressingKey.current = null
  }
  // Unmounted before the key is released, by a route change mid-press: nothing waits any more.
  useEffect(() => stopWaiting, [])

  // One clip at a time: when this clip starts, every other DemoVideo on the page pauses.
  useEffect(() => {
    if (current.kind !== "playing" || video.current === null) return
    return playOneAtATime(video.current)
  }, [current])

  useEffect(() => {
    // Started by the press, not by `autoplay` alone: Chromium pauses a video that `autoplay`
    // started once it leaves the viewport, and a page that moves under it would stop a clip asked
    // for. `playClip` plays with sound and falls back to muted when the browser refuses.
    if (current.kind === "playing" && video.current !== null) playClip(video.current)
    if (current.kind === "playing" && pressingKey.current === null) video.current?.focus()
    if (current.kind === "failed" && current.hadFocus) fileLink.current?.focus()
  }, [current])

  const aspect = aspectRef(poster)

  if (current.kind === "failed") {
    return (
      <div ref={aspect} class={join(frameClass, className)}>
        <div role="status" class={failedClass}>
          <p>{errorLabel}</p>
          <a ref={fileLink} href={first.src} class={fileLinkClass}>{openFileLabel}</a>
        </div>
      </div>
    )
  }

  if (current.kind === "playing") {
    const fail = () => {
      // A key still held on the press owns focus too: its release would have focused the video.
      const focused = pressingKey.current !== null ||
        (video.current !== null && video.current === document.activeElement)
      stopWaiting()
      phase.value = { kind: "failed", hadFocus: focused }
    }
    return (
      <div ref={aspect} class={join(frameClass, className)}>
        <DemoVideoClip
          videoRef={video}
          sources={sources}
          tracks={tracks}
          title={title}
          width={poster.width}
          height={poster.height}
          loop={current.loop}
          onFail={fail}
        />
      </div>
    )
  }

  const play = (event: Event) => {
    event.preventDefault()
    if (pressingKey.current !== null) {
      const key = pressingKey.current
      release.current = (up: KeyboardEvent) => {
        if (up.key !== key) return
        stopWaiting()
        video.current?.focus()
      }
      document.addEventListener("keyup", release.current, true)
    }
    phase.value = { kind: "playing", loop: loop && !prefersReducedMotion() }
  }

  return (
    <a
      {...rest}
      href={first.src}
      aria-label={`${playLabel}: ${title}`}
      class={join(playLinkClass, className)}
      ref={aspect}
      onClick={(event) => {
        // Ctrl, Cmd, Shift or Alt, or another button, opens the link the browser's way. Pressed
        // with Enter, the new tab can take focus before the key's release reaches the link, so
        // nothing may wait for that release.
        if (isPlainClick(event)) play(event)
        else pressingKey.current = null
      }}
      onKeyUp={() => {
        // Released on the link itself: the press did not play the clip, so nothing waits for it.
        pressingKey.current = null
      }}
      onKeyDown={(event) => {
        // A link acts on Enter alone; Space is the button's key, and this link acts as one.
        if (event.key !== "Enter" && event.key !== " ") return
        if (event.repeat) return event.preventDefault()
        pressingKey.current = event.key
        if (event.key === " ") play(event)
      }}
    >
      <PosterPicture poster={poster} eager={eager} class={posterClass} />
      <PlayMark />
    </a>
  )
}
