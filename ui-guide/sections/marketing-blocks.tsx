/**
 * The cards of the blocks a public, server-rendered site is built from. None needs JavaScript;
 * `DemoVideo` and `YouTubeVideo` use it to play in place, and without it the play link opens the
 * clip or the video's YouTube page; `LoopVideo` uses it to play, and without it shows its still.
 * `BrandMark`, `DemoVideo`, `FaqList`, `FeatureCard`, `LoopVideo`, `ScreenTour`, `Steps`,
 * `WindowFrame` and `YouTubeVideo` are spread into the
 * Display section. `PageHero` draws the page's `<h1>`, so its card closes the UI page's last section (see
 * {@link pageHeroDemo}).
 */

import { useSignal } from "@preact/signals"
import { Bars } from "@spy4x/preact-charts/bars"
import { IconSprout } from "@spy4x/preact-icons"
import {
  Badge,
  BrandMark,
  Button,
  Checkbox,
  Cluster,
  DemoVideo,
  Explorable,
  FaqList,
  FeatureCard,
  Field,
  Input,
  LoopVideo,
  PageHero,
  RadioChips,
  ScreenTour,
  type ScreenTourStep,
  Slider,
  Steps,
  ThemePreview,
  WindowFrame,
  YouTubeVideo,
} from "@spy4x/preact-ui"
import type { DemoFragment } from "../registry.ts"

const FAQ = [
  {
    question: "Can I export my data?",
    answer: "Yes. Every record exports to CSV from the settings page, at any time.",
    id: "faq-export",
  },
  {
    question: "Is there a free plan?",
    answer: "Yes, for one person, with every feature and no time limit.",
  },
  {
    question: "Can I host it myself?",
    answer: "Yes. The source is open and runs on any server with Docker.",
  },
]

/** When the guide's posters and loops show their dark files: on a device that asks for dark. */
const DARK_MEDIA = "(prefers-color-scheme: dark)"

/**
 * The `DemoVideo` card's clip: a four-second silent test pattern `pages/build.ts` copies into
 * `video-demo/`, beside its poster and its English captions. Relative, as `form-demo/` is, so it
 * resolves under the guide's base path.
 */
const DEMO_CLIP = {
  poster: {
    src: "video-demo/poster.webp",
    width: 640,
    height: 360,
    dark: { srcset: "video-demo/poster-dark.webp", media: DARK_MEDIA },
  },
  sources: [
    { src: "video-demo/clip.webm", type: "video/webm" },
    { src: "video-demo/clip.mp4", type: "video/mp4" },
  ],
  tracks: [{ src: "video-demo/clip.vtt", srclang: "en", label: "English", default: true }],
} as const

/**
 * The `LoopVideo` card's six-second test loop, light and dark, beside the `DemoVideo` clip in
 * `video-demo/`; `pages/make-video-demo.sh` remakes it.
 */
const DEMO_LOOP = {
  poster: {
    src: "video-demo/loop-light.webp",
    width: 640,
    height: 400,
    dark: { srcset: "video-demo/loop-dark.webp", media: DARK_MEDIA },
  },
  sources: [
    { src: "video-demo/loop-light.webm", type: "video/webm" },
    { src: "video-demo/loop-light.mp4", type: "video/mp4" },
  ],
  darkSources: [
    { src: "video-demo/loop-dark.webm", type: "video/webm" },
    { src: "video-demo/loop-dark.mp4", type: "video/mp4" },
  ],
} as const

const STEPS = [
  { title: "Sign up", text: "Create an account with your email; no card needed." },
  { title: "Import", text: "Bring your records in from a CSV file." },
  { title: "Invite", text: "Add the people you work with." },
]

/**
 * A placeholder screenshot as a data URI: a header bar, a side column and two content blocks in one
 * hue, so the tour's cards need no image asset and no network. Each screen gets its own hue, so a
 * swap is visible.
 *
 * @param hue The screen's hue, `0`-`360`.
 * @param phone A phone screen's `[width, height]`, instead of a wide browser one.
 */
function tourScreen(hue: number, phone?: [number, number]): string {
  const [width, height] = phone ?? [1280, 800]
  const block = (x: number, y: number, w: number, h: number, light: number) =>
    `<rect x='${x}' y='${y}' width='${w}' height='${h}' rx='12' fill='hsl(${hue} 60% ${light}%)'/>`
  const body = phone
    ? block(24, 120, width - 48, 220, 80) + block(24, 364, width - 48, 120, 88) +
      block(24, 508, width - 48, 120, 88)
    : block(32, 96, 240, 672, 88) + block(304, 96, 944, 360, 80) + block(304, 488, 456, 280, 88) +
      block(792, 488, 456, 280, 88)
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'>` +
    `<rect width='${width}' height='${height}' fill='hsl(${hue} 60% 96%)'/>` +
    `<rect width='${width}' height='${phone ? 96 : 64}' fill='hsl(${hue} 60% 45%)'/>${body}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** The browser tour: four pages of an operations app, in two groups. */
const TOUR_PAGES: ScreenTourStep[] = [
  {
    id: "guide-tour-dashboard",
    label: "Dashboard",
    group: "Monitor",
    text: "Every device on one map, with its state.",
    image: {
      src: tourScreen(220),
      alt: "The dashboard, a map of devices",
      width: 1280,
      height: 800,
    },
  },
  {
    id: "guide-tour-alerts",
    label: "Alerts",
    group: "Monitor",
    text: "Failures raise an alert by push, chat or email.",
    image: { src: tourScreen(0), alt: "The alerts list, newest first", width: 1280, height: 800 },
  },
  {
    id: "guide-tour-schedules",
    label: "Schedules",
    group: "Automate",
    text: "Time-of-day rules, sensor triggers and manual overrides.",
    image: { src: tourScreen(140), alt: "The schedules calendar", width: 1280, height: 800 },
  },
  {
    id: "guide-tour-users",
    label: "Users",
    group: "Access",
    image: { src: tourScreen(280), alt: "The users table with roles", width: 1280, height: 800 },
  },
]

/**
 * The phone tour: three steps a person follows in order, with a shot shorter than the phone's 9:19,
 * a 9:19 one and a taller one, each of which shows whole. The tallest comes last, so the phone
 * keeping its height from the start shows.
 */
const TOUR_STEPS: ScreenTourStep[] = [
  {
    id: "guide-tour-pick",
    label: "Pick a template",
    image: {
      src: tourScreen(30, [390, 781]),
      alt: "A list of templates",
      width: 390,
      height: 781,
    },
  },
  {
    id: "guide-tour-record",
    label: "Record",
    text: "One scene at a time, with the script on screen.",
    image: {
      src: tourScreen(190, [360, 760]),
      alt: "The camera with a script",
      width: 360,
      height: 760,
    },
  },
  {
    id: "guide-tour-watch",
    label: "Watch",
    image: {
      src: tourScreen(320, [390, 844]),
      alt: "The finished clip playing",
      width: 390,
      height: 844,
    },
  },
]

/** Both tours, with the last step `onSelect` reported, as a page's analytics would see it. */
function ScreenTourDemo() {
  const picked = useSignal<{ id: string; calls: number } | null>(null)
  return (
    <div class="flex flex-col gap-12">
      <ScreenTour
        steps={TOUR_PAGES}
        frame="plain"
        label="Pages of the app"
        onSelect={(id) => {
          picked.value = { id, calls: (picked.value?.calls ?? 0) + 1 }
        }}
      />
      <ScreenTour steps={TOUR_STEPS} frame="phone" numbered label="Steps to a clip" />
      <p class="text-sm text-muted" data-e2e="screen-tour-picked">
        {picked.value === null
          ? "onSelect: not called yet"
          : `onSelect: ${picked.value.id}, ${picked.value.calls} ${
            picked.value.calls === 1 ? "call" : "calls"
          }`}
      </p>
    </div>
  )
}

/** Whole numbers with thousands separators, the same on every machine. */
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })

/**
 * What 100 a month grows to over `years` at 6% a year, less a yearly `fee` in percent. Monthly
 * compounding; plain arithmetic, so the server and the browser print the same numbers.
 */
function savingsAfter(years: number, fee: number): number {
  const monthly = (0.06 - fee / 100) / 12
  let total = 0
  for (let month = 0; month < years * 12; month++) total = (total + 100) * (1 + monthly)
  return Math.round(total)
}

/**
 * An article's interactive figure: two sliders change a fee and a horizon, and a `Bars` chart and
 * a sentence show what the fee takes. `live` is left out, so the frame turns live on hydration.
 */
function ExplorableDemo() {
  const fee = useSignal(1)
  const years = useSignal(25)
  const without = savingsAfter(years.value, 0)
  const withFee = savingsAfter(years.value, fee.value)
  const paidIn = years.value * 1200
  return (
    <Explorable
      id="explorable-fee"
      title="What a yearly fee takes from your savings"
      lead="Change the fee and the horizon; the bars show where 100 a month ends up."
      caption="Assumes 6% a year before fees, compounded monthly. An illustration, not advice."
      noScriptNote="The controls need JavaScript; without it, the figure shows a 1% fee over 25 years."
      controls={
        <>
          <Slider
            label="Yearly fee"
            value={fee.value}
            min={0}
            max={3}
            step={0.1}
            onInput={(next) => fee.value = next}
            format={(value) => `${value.toFixed(1)}%`}
            valueText={(value) => `${value.toFixed(1)} percent`}
            marks={[{ value: 0.2, label: "Index fund" }, { value: 2, label: "Managed fund" }]}
          />
          <Slider
            label="Years"
            value={years.value}
            min={5}
            max={40}
            onInput={(next) => years.value = next}
          />
        </>
      }
    >
      <div class="flex flex-col gap-4">
        <p class="text-sm text-foreground">
          The fee costs <strong class="tabular-nums">{whole.format(without - withFee)}</strong> over
          {" "}
          {years.value} years.
        </p>
        <Bars
          data={[
            // A no-break space keeps each two-word label on one line beside its bar.
            { label: "No\u00a0fee", value: without },
            { label: `${fee.value.toFixed(1)}%\u00a0fee`, value: withFee },
          ]}
          valueFormat={(value) => whole.format(value)}
          reference={{ value: paidIn, label: "Paid in" }}
          ariaLabel="Savings at the end"
        />
      </div>
    </Explorable>
  )
}

export const marketingBlockDemos: DemoFragment = {
  BrandMark: {
    summary:
      "A product's mark: one glyph in a tile at the card radius, filled with the brand hue, then the product's name.",
    wide: false,
    props: [
      {
        name: "Icon",
        type: "ComponentType<IconProps>",
        description: "The glyph in the tile, any icon of `@spy4x/preact-icons`.",
      },
      { name: "name", type: "string", description: "The product's name, printed after the tile." },
    ],
    snippet: `<a href="/" class="rounded-md">
  <BrandMark Icon={IconSprout} name="Acme" />
</a>`,
    render: () => (
      <a href="#demo-BrandMark" class="inline-flex rounded-md">
        <BrandMark Icon={IconSprout} name="Acme" />
      </a>
    ),
  },
  DemoVideo: {
    summary:
      "A demo clip that costs nothing until it is pressed: a poster with a play button, swapped for an inline video with sound and controls, one clip at a time.",
    wide: false,
    props: [
      {
        name: "poster",
        type: "{ src, srcset?, sizes?, width, height, dark? }",
        description:
          "The still frame shown before the press; its size keeps the box still. `dark: { srcset, media }` draws a `<picture>` whose dark file shows while `media` matches.",
      },
      {
        name: "sources",
        type: "{ src, type }[]",
        description:
          "The clip's files, WebM before MP4. The first is where the link goes without JavaScript.",
      },
      {
        name: "tracks",
        type: "{ src, srclang, label, kind?, default? }[]",
        default: "[]",
        description:
          "WebVTT captions, one `<track>` each; `kind` defaults to `captions`. Serve them from the page's origin. Without JavaScript the link opens the clip with no captions.",
      },
      {
        name: "title",
        type: "string",
        description: "What the clip shows. It names the play link and the video.",
      },
      {
        name: "playLabel",
        type: "string",
        default: `"Play video"`,
        description: "Words before the title in the play link's name.",
      },
      {
        name: "eager",
        type: "boolean",
        default: "false",
        description: "Load the poster at once, at high priority, for a clip on the first screen.",
      },
      {
        name: "loop",
        type: "boolean",
        default: "false",
        description: "Play in a loop, except when the reader asks for reduced motion.",
      },
      {
        name: "errorLabel",
        type: "string",
        default: `"The video didn't load."`,
        description: "Shown in the clip's box, with a link to the file, when no source can play.",
      },
      {
        name: "openFileLabel",
        type: "string",
        default: `"Open the video file"`,
        description: "The link to the first source under `errorLabel`.",
      },
      {
        name: "class",
        type: "string",
        description: "Utilities for the root, joined after its own.",
      },
      {
        name: "...rest",
        type: "anchor attributes",
        description:
          "Any other attribute, such as `id` or `data-*` for analytics, on the play link.",
      },
    ],
    snippet: `<WindowFrame variant="plain">
  <DemoVideo
    title="Creating an invoice"
    poster={{ src: "/demo.webp", width: 1280, height: 720 }}
    sources={[
      { src: "/demo.webm", type: "video/webm" },
      { src: "/demo.mp4", type: "video/mp4" },
    ]}
    tracks={[{ src: "/demo.en.vtt", srclang: "en", label: "English", default: true }]}
    data-umami-event="play-demo"
  />
</WindowFrame>`,
    render: () => (
      <div class="grid gap-6">
        <WindowFrame variant="plain" caption="A four-second test clip, with English captions">
          <DemoVideo
            title="A test pattern"
            poster={DEMO_CLIP.poster}
            sources={DEMO_CLIP.sources}
            tracks={DEMO_CLIP.tracks}
            loop
          />
        </WindowFrame>
        <WindowFrame
          variant="plain"
          caption="A second clip: starting one pauses the other"
        >
          <DemoVideo
            title="A second test pattern"
            poster={DEMO_CLIP.poster}
            sources={DEMO_CLIP.sources}
          />
        </WindowFrame>
        <WindowFrame
          variant="plain"
          caption="A clip whose file is missing: press it to see the error state"
        >
          <DemoVideo
            title="A missing clip"
            poster={DEMO_CLIP.poster}
            sources={[{ src: "video-demo/missing.webm", type: "video/webm" }]}
          />
        </WindowFrame>
      </div>
    ),
  },
  LoopVideo: {
    summary:
      "A silent loop that proves a claim: a themed still on the server, a muted clip that plays while half of it is in view, and a pause button whose pause lasts the visit.",
    wide: false,
    props: [
      {
        name: "poster",
        type: "{ src, srcset?, sizes?, width, height, dark? }",
        description:
          "The still: rendered on the server, shown until the clip has a frame, and kept when it cannot play. `dark: { srcset, media }` is its dark file and the query that picks it.",
      },
      {
        name: "sources",
        type: "{ src, type }[]",
        description: "The clip's files in the light theme, WebM before MP4.",
      },
      {
        name: "darkSources",
        type: "{ src, type }[]",
        description:
          "The clip's files in the dark theme, played while `poster.dark.media` matches; a theme change keeps the position.",
      },
      { name: "title", type: "string", description: "What the clip shows: the video's name." },
      {
        name: "name",
        type: "string",
        description:
          "A short name; the button says `Pause animation: {name}` or `Play animation: {name}`.",
      },
      {
        name: "pauseLabel",
        type: "string",
        default: `"Pause animation"`,
        description: "The button's first words while the clip plays.",
      },
      {
        name: "playLabel",
        type: "string",
        default: `"Play animation"`,
        description: "The button's first words while it is stopped.",
      },
      {
        name: "eager",
        type: "boolean",
        default: "false",
        description: "Load the poster at once, at high priority, for a loop on the first screen.",
      },
      {
        name: "buttonPlacement",
        type: `"over" | "below"`,
        default: `"over"`,
        description:
          "Where the button sits: over the clip's bottom-end corner, or below it, at the end of a 44 px row, for a full-bleed clip with content in every corner.",
      },
      {
        name: "class",
        type: "string",
        description: "Utilities for the root, joined after its own.",
      },
    ],
    snippet: `<WindowFrame variant="plain">
  <LoopVideo
    name="Realtime sync"
    title="A note saved in one window appears in the other within a second."
    poster={{
      src: "/realtime-light.webp",
      width: 1440,
      height: 900,
      dark: { srcset: "/realtime-dark.webp", media: "(prefers-color-scheme: dark)" },
    }}
    sources={[
      { src: "/realtime-light.webm", type: "video/webm" },
      { src: "/realtime-light.mp4", type: "video/mp4" },
    ]}
    darkSources={[
      { src: "/realtime-dark.webm", type: "video/webm" },
      { src: "/realtime-dark.mp4", type: "video/mp4" },
    ]}
  />
</WindowFrame>`,
    render: () => (
      <div class="grid gap-6">
        <WindowFrame variant="plain" caption="A six-second test loop, light and dark">
          <LoopVideo
            name="Test loop"
            title="A square crosses a card while a bar fills under it."
            poster={DEMO_LOOP.poster}
            sources={DEMO_LOOP.sources}
            darkSources={DEMO_LOOP.darkSources}
          />
        </WindowFrame>
        <WindowFrame
          variant="plain"
          caption={`buttonPlacement="below": the button sits under the clip, off its corners`}
        >
          <LoopVideo
            name="Loop with the button below"
            title="The same square and bar, with the button under the clip."
            poster={DEMO_LOOP.poster}
            sources={DEMO_LOOP.sources}
            darkSources={DEMO_LOOP.darkSources}
            buttonPlacement="below"
          />
        </WindowFrame>
        <WindowFrame
          variant="plain"
          caption="A loop no browser can play: the still stays and the button goes away"
        >
          {/* A type no browser plays: it fails at once, and asks the server for nothing. */}
          <LoopVideo
            name="Unplayable loop"
            title="A loop that cannot play."
            poster={DEMO_LOOP.poster}
            sources={[{ src: "video-demo/unplayable-loop.webm", type: "video/x-unplayable" }]}
          />
        </WindowFrame>
      </div>
    ),
  },
  YouTubeVideo: {
    summary:
      "A YouTube video that asks YouTube for nothing until it is pressed: the caller's own poster with a play button, swapped for the youtube-nocookie.com player.",
    wide: false,
    props: [
      { name: "videoId", type: "string", description: "The video's YouTube id." },
      {
        name: "poster",
        type: "{ src, srcset?, sizes?, width, height }",
        description:
          "The caller's own still, shown before the press; its size keeps the box still.",
      },
      {
        name: "title",
        type: "string",
        description: "What the video shows; the link is named `Play video: {title}`.",
      },
      {
        name: "eager",
        type: "boolean",
        default: "false",
        description: "Load the poster at once, at high priority, for a video on the first screen.",
      },
      {
        name: "...rest",
        type: "anchor attributes",
        description:
          "Any other attribute, such as `id` or `data-*` for analytics, on the play link.",
      },
    ],
    snippet: `<WindowFrame variant="plain">
  <YouTubeVideo
    videoId="aqz-KE-bpKQ"
    title="Big Buck Bunny"
    poster={{ src: "/big-buck-bunny.webp", width: 1280, height: 720 }}
    data-umami-event="play-video"
  />
</WindowFrame>`,
    render: () => (
      <WindowFrame variant="plain" caption="The player loads from YouTube only on press">
        <YouTubeVideo
          videoId="aqz-KE-bpKQ"
          title="Big Buck Bunny"
          poster={DEMO_CLIP.poster}
        />
      </WindowFrame>
    ),
  },
  FaqList: {
    summary:
      "Questions and answers as native disclosures that open with no JavaScript. The list needs 8 px of free space on each side for its highlight and focus outline, and a header that stays in view on scroll needs a `z-index`.",
    wide: true,
    props: [
      {
        name: "items",
        type: "{ question, answer, id? }[]",
        description:
          "The questions; a link to an `id` opens that question, scrolls to it and highlights it.",
      },
      {
        name: "headingLevel",
        type: "2 | 3 | 4",
        default: "3",
        description: "The level of each question's heading.",
      },
      {
        name: "name",
        type: "string",
        description: "Groups the questions so opening one closes the others, where supported.",
      },
    ],
    snippet: `<FaqList
  name="faq"
  items={[
    { question: "Can I export my data?", answer: "Yes, as CSV.", id: "faq-export" },
    { question: "Is there a free plan?", answer: "Yes, for one person." },
  ]}
/>`,
    render: () => <FaqList items={FAQ} name="guide-faq" />,
  },
  FeatureCard: {
    summary:
      "One feature of a product on its public site: an icon, a heading, a line of text, a link the heading describes and an optional picture to the card's edges.",
    wide: true,
    props: [
      { name: "id", type: "string", description: "The heading's id; it labels the card." },
      { name: "title", type: "string", description: "The feature's name, the card's heading." },
      { name: "children", type: "ComponentChildren", description: "A line or two on the feature." },
      { name: "Icon", type: "ComponentType<IconProps>", description: "A glyph in an accent tile." },
      { name: "href", type: "string", description: "Where the link goes; left out, no link." },
      {
        name: "target",
        type: "string",
        description: 'The link\'s `target`, such as `"_blank"`. Ignored without `href`.',
      },
      {
        name: "rel",
        type: "string",
        description:
          'The link\'s `rel`, such as `"noopener"`; none by default. Ignored without `href`.',
      },
      {
        name: "linkAttributes",
        type: "Record<`data-${string}`, string>",
        description: "`data-*` attributes for the link, such as an analytics event name.",
      },
      {
        name: "data-*",
        type: "string",
        description:
          'Any `data-*` attribute on the card\'s root; its own `data-e2e="feature-card"` wins.',
      },
      {
        name: "linkLabel",
        type: "string",
        default: `"Learn more"`,
        description:
          "The heading describes the link. Its arrow follows the last word when the text wraps.",
      },
      { name: "media", type: "ComponentChildren", description: "A picture under the text." },
      {
        name: "wide",
        type: "boolean",
        default: "false",
        description: "Spans two columns of the grid from `lg`.",
      },
      {
        name: "headingLevel",
        type: "2 | 3",
        default: "3",
        description: "The level of the heading.",
      },
    ],
    snippet: `<div class="grid gap-6 lg:grid-cols-3">
  <FeatureCard id="feature-sync" title="Works offline" Icon={IconSprout} href="/features#sync">
    Every record is on your device and syncs when you are back online.
  </FeatureCard>
  <FeatureCard
    id="feature-admin"
    title="An admin panel"
    href="/features#admin"
    wide
    media={<img src="/admin.png" alt="The admin panel's list of users" />}
  >
    Every feature has its operator view on a host of its own.
  </FeatureCard>
  <FeatureCard
    id="feature-source"
    title="Open source"
    href="https://github.com/acme/app"
    target="_blank"
    rel="noopener"
    linkAttributes={{ "data-event": "feature-source" }}
    data-section="features"
  >
    Read the code, run it yourself or send a fix.
  </FeatureCard>
</div>`,
    render: () => (
      <div class="grid gap-6 lg:grid-cols-3">
        <FeatureCard
          id="guide-feature-sync"
          title="Works offline"
          Icon={IconSprout}
          href="#demo-FeatureCard"
        >
          Every record is on your device and syncs when you are back online.
        </FeatureCard>
        <FeatureCard
          id="guide-feature-admin"
          title="An admin panel"
          href="#demo-FeatureCard"
          wide
          media={
            <div class="flex h-32 items-center justify-center text-sm text-muted">
              Your screenshot
            </div>
          }
        >
          Every feature has its operator view on a host of its own.
        </FeatureCard>
      </div>
    ),
  },
  Steps: {
    summary:
      "A numbered how-it-works list, each number drawn by CSS in an accent circle and the steps joined by a thin line.",
    wide: true,
    props: [
      { name: "items", type: "{ title, text? }[]", description: "The steps, in order." },
      {
        name: "headingLevel",
        type: "3 | 4",
        default: "3",
        description: "The level of each step's heading.",
      },
      {
        name: "orientation",
        type: `"vertical" | "horizontal"`,
        default: `"vertical"`,
        description: "`horizontal` puts the steps in a row from `lg` up; they stack below it.",
      },
    ],
    snippet: `<Steps
  orientation="horizontal"
  items={[
    { title: "Sign up", text: "Create an account with your email." },
    { title: "Import", text: "Bring your records in from a CSV file." },
    { title: "Invite", text: "Add the people you work with." },
  ]}
/>`,
    render: () => <Steps items={STEPS} orientation="horizontal" />,
  },
  Explorable: {
    summary:
      "A frame for an interactive figure in an article: a title kept out of the table of contents, the result, its controls and a caption; the controls stay disabled until the page's code runs.",
    wide: true,
    props: [
      { name: "title", type: "string", description: "The figure's name, set as a paragraph." },
      { name: "lead", type: "ComponentChildren", description: "One line on what to try." },
      {
        name: "children",
        type: "ComponentChildren",
        description: "The result the controls change.",
      },
      {
        name: "controls",
        type: "ComponentChildren",
        description: "The controls, in a `<fieldset>` that is disabled until the figure is live.",
      },
      {
        name: "caption",
        type: "ComponentChildren",
        description: "The `<figcaption>`, left-aligned under everything.",
      },
      {
        name: "live",
        type: "boolean",
        default: "true once hydrated",
        description: "Whether the controls work; the Interactive line shows only while they do.",
      },
      {
        name: "noScriptNote",
        type: "ComponentChildren",
        description: "Shown inside `<noscript>`: what the figure shows without scripts.",
      },
    ],
    snippet: `<Explorable
  title="What a yearly fee takes from your savings"
  lead="Change the fee; the bars show where 100 a month ends up."
  caption="Assumes 6% a year before fees."
  controls={<Slider label="Yearly fee" value={fee.value} onInput={(next) => fee.value = next} />}
>
  <Bars data={rows} reference={{ value: paidIn, label: "Paid in" }} />
</Explorable>`,
    render: () => <ExplorableDemo />,
  },
  ThemePreview: {
    summary:
      "A frame that shows real components in the library's dark or light palette, switched by a Dark / Light pair that works without JavaScript.",
    wide: true,
    props: [
      {
        name: "children",
        type: "ComponentChildren",
        description: "What the frame shows, drawn in the checked palette.",
      },
      {
        name: "defaultTheme",
        type: `"dark" | "light"`,
        default: `"dark"`,
        description: "The palette checked in the server markup.",
      },
      {
        name: "labels",
        type: "{ legend?, dark?, light? }",
        default: `"Theme", "Dark", "Light"`,
        description: "The switch's words.",
      },
      {
        name: "name / hideLegend / class / frameClass",
        type: "string / boolean / string / string",
        description:
          "The radios' name (generated by default), a screen-reader-only legend, and utilities.",
      },
      {
        name: "inputAttributes",
        type: `Partial<Record<"dark" | "light", Record<string, string>>>`,
        description:
          "Extra attributes on each radio, such as an analytics event; the radio's own `data-preview-theme` wins.",
      },
    ],
    snippet: `// The app's stylesheet imports the palettes after tokens.css:
// @import "@spy4x/preact-theme/theme-preview.css";
<ThemePreview>
  <Button variant="primary">Save</Button>
  <Badge text="Live" tone="success" variant="outline" class="bg-success-soft" />
</ThemePreview>`,
    render: () => (
      <ThemePreview name="ui-guide-theme-preview">
        <div class="flex flex-col gap-4">
          <div class="flex flex-wrap items-center gap-3">
            <Button variant="primary" class="transition-none">Save</Button>
            <Button variant="secondary" class="transition-none">Cancel</Button>
            <Badge text="Live" tone="success" variant="outline" class="bg-success-soft" />
          </div>
          <Field id="theme-preview-email" label="Email">
            <Input type="email" placeholder="you@example.com" />
          </Field>
          <Checkbox>Send me the changelog</Checkbox>
        </div>
      </ThemePreview>
    ),
  },
  ScreenTour: {
    summary:
      "A product walkthrough: named steps as tabs beside one browser or phone frame whose screenshot swaps, with a caption, a line of text and View full size.",
    wide: true,
    props: [
      {
        name: "steps",
        type: "{ id, label, text?, group?, image: { src, alt, width, height, srcset?, sizes? } }[]",
        description:
          "The steps in order. `alt` is also the caption; `group` labels a run of steps in the column.",
      },
      {
        name: "frame",
        type: `"plain" | "browser" | "phone"`,
        description:
          "The frame drawn around the screenshot: `plain` for product screens, `browser` when the address matters.",
      },
      { name: "browserUrl", type: "string", description: "The address in the browser's bar." },
      {
        name: "numbered",
        type: "boolean",
        default: "false",
        description: "Number the tabs, for steps a person follows in order.",
      },
      {
        name: "fetchPriority",
        type: `"high" | "low" | "auto"`,
        description: "Set on the first screenshot, when the tour is the page's main image.",
      },
      {
        name: "lazy",
        type: "boolean",
        default: "false",
        description: "Load the first screenshot lazily, for a tour below the page's first screen.",
      },
      {
        name: "onSelect",
        type: "(id: string) => void",
        description: "Called with the step a person picks, never on the first render.",
      },
      {
        name: "label",
        type: "string",
        default: `"Screens"`,
        description: "The tab list's accessible name.",
      },
      {
        name: "viewFullSizeLabel",
        type: "string",
        default: `"View full size"`,
        description: "The words of the link that opens the screenshot in the lightbox.",
      },
      {
        name: "viewFullSizeClass",
        type: "string",
        description:
          "Extra utilities for View full size, appended after its secondary-button classes and not merged, for an app's own button look. A trailing `!` replaces one of its own: `rounded-full!`.",
      },
      {
        name: "closeLabel",
        type: "string",
        default: `"Close"`,
        description:
          "The lightbox's close control; `previousLabel`, `nextLabel` and `counterLabel` too.",
      },
    ],
    snippet: `<ScreenTour
  frame="plain"
  onSelect={(id) => track("tour", { step: id })}
  steps={[
    {
      id: "tour-dashboard",
      label: "Dashboard",
      group: "Monitor",
      text: "Every device on one map, with its state.",
      image: { src: "/dashboard.webp", alt: "The dashboard, a map of devices", width: 1280, height: 800 },
    },
    {
      id: "tour-alerts",
      label: "Alerts",
      group: "Monitor",
      image: { src: "/alerts.webp", alt: "The alerts list, newest first", width: 1280, height: 800 },
    },
  ]}
/>
<ScreenTour frame="phone" numbered steps={steps} viewFullSizeClass="rounded-full!" />`,
    render: () => <ScreenTourDemo />,
  },
  WindowFrame: {
    summary:
      "A plain frame, a browser window, a terminal or a phone drawn around a screenshot or a snippet, with an optional caption.",
    wide: true,
    props: [
      {
        name: "variant",
        type: `"plain" | "browser" | "terminal" | "phone"`,
        description:
          "The frame drawn around the content: `plain` for product media, `browser` when the address matters; the terminal is dark in both themes.",
      },
      {
        name: "title",
        type: "string",
        description:
          "The browser's address or the terminal's title; it also names the terminal's output.",
      },
      { name: "caption", type: "ComponentChildren", description: "The figure's caption." },
    ],
    snippet: `<WindowFrame variant="plain" caption="The dashboard">
  <img src="/dashboard.png" alt="The dashboard with this month's totals" />
</WindowFrame>
<WindowFrame variant="browser" title="app.example.com/pricing">
  <img src="/pricing.png" alt="The pricing page" />
</WindowFrame>
<WindowFrame variant="terminal" title="Install">
  {"$ docker compose up -d"}
</WindowFrame>
<WindowFrame variant="phone">
  <img src="/phone.png" alt="The app on a phone" />
</WindowFrame>`,
    render: () => (
      <div class="grid gap-6 lg:grid-cols-2">
        <WindowFrame variant="plain" caption="A plain frame, for product media">
          <div class="flex h-32 items-center justify-center text-sm text-muted">
            Your screenshot
          </div>
        </WindowFrame>
        <WindowFrame variant="browser" title="app.example.com" caption="A browser window">
          <div class="flex h-32 items-center justify-center text-sm text-muted">
            Your screenshot
          </div>
        </WindowFrame>
        <WindowFrame variant="terminal" title="Install" caption="A terminal, dark in both themes">
          {"$ curl -fsSL https://example.com/install.sh | sh -s -- --version 1.0.0\nInstalled in /usr/local/bin"}
        </WindowFrame>
        <WindowFrame variant="phone" caption="A phone" class="max-w-48">
          <div class="flex h-full items-center justify-center text-sm text-muted">
            Your screenshot
          </div>
        </WindowFrame>
      </div>
    ),
  },
}

/**
 * The `PageHero` card, kept apart from {@link marketingBlockDemos} because of where it must sit.
 *
 * The hero's title is the page's `<h1>`, as on a site's own page. Every card title is an `<h3>`, so
 * a card after this one would follow an `<h1>` with an `<h3>`, and axe's `heading-order` rule fails
 * on that skipped level. The registry puts this card last on the UI page, where the next heading is
 * the page's own `<h2>`. The page and home heroes share the card, behind a switch, so the page
 * never draws two `<h1>`s.
 */
export const pageHeroDemo: DemoFragment = {
  PageHero: {
    summary:
      "The top band of a public page: an eyebrow, the page's heading, a lead, its buttons and a quiet byline with the updated day, in the marketing column, or with `size=\"home\"` a home page hero with the product's media below the text, or beside it when the media is square or portrait.",
    wide: true,
    props: [
      { name: "title", type: "ComponentChildren", description: "The page's `<h1>`." },
      { name: "eyebrow", type: "ComponentChildren", description: "A short line above the title." },
      { name: "lead", type: "ComponentChildren", description: "One or two sentences under it." },
      { name: "children", type: "ComponentChildren", description: "The page's buttons." },
      {
        name: "author",
        type: "{ name: string; href?: string }",
        description: "Who wrote the page, linked when `href` is given, in the meta line.",
      },
      {
        name: "updated",
        type: "string",
        description:
          "The day the page last changed, `YYYY-MM-DD`, as a `<time datetime>` in the meta line.",
      },
      {
        name: "note",
        type: "ComponentChildren",
        description: "A short caveat right under the meta line, in the same quiet text.",
      },
      {
        name: "labels",
        type: "Partial<PageHeroLabels>",
        description: "The meta line's words: `by` (`By`) and `updated` (`Updated`).",
      },
      {
        name: "size",
        type: `"page" | "home"`,
        default: `"page"`,
        description:
          "`home` sets the title at the marketing hero size, weight 700, and spaces the text wider, for a home page.",
      },
      {
        name: "media",
        type: "ComponentChildren",
        description:
          "Product media after the text: a plain `WindowFrame` holding a `DemoVideo`, a `LoopVideo` or an `<img>` with its width and height. Load its poster eagerly.",
      },
      {
        name: "mediaPlacement",
        type: `"below" | "side"`,
        default: `"below"`,
        description:
          "Below the text, or beside it from `lg` for square or portrait media; always below on a phone.",
      },
      { name: "class", type: "string", description: "The band's background, such as a glow." },
    ],
    snippet: `<PageHero
  eyebrow="Pricing"
  title="One price per seat"
  lead="Every feature on every plan. Pay monthly, cancel any time."
  author={{ name: "Anton Shubin", href: "/about" }}
  updated="2026-10-19"
  note="Prices in euros, before VAT."
>
  <Button href="/sign-up">Start free</Button>
</PageHero>

<PageHero
  size="home"
  title="Every record in one calm place"
  lead="Track, share and export your records, from any device."
  note="Free and open source. No card needed."
  media={
    <WindowFrame variant="plain">
      <DemoVideo eager title="A tour of the app" poster={poster} sources={sources} />
    </WindowFrame>
  }
>
  <Cluster>
    <Button href="/sign-up" size="lg">Start free</Button>
    <Button href="#demo" variant="secondary" size="lg">Watch the demo</Button>
  </Cluster>
</PageHero>`,
    render: () => <PageHeroDemo />,
  },
}

/** The media the home hero demo can hold. */
const HERO_MEDIA = {
  clip: () => (
    <WindowFrame variant="plain">
      <DemoVideo
        eager
        title="A test pattern"
        poster={DEMO_CLIP.poster}
        sources={DEMO_CLIP.sources}
      />
    </WindowFrame>
  ),
  loop: () => (
    <WindowFrame variant="plain">
      <LoopVideo
        eager
        name="Test loop"
        title="A square crosses a card while a bar fills under it."
        poster={DEMO_LOOP.poster}
        sources={DEMO_LOOP.sources}
        darkSources={DEMO_LOOP.darkSources}
      />
    </WindowFrame>
  ),
  image: () => (
    <WindowFrame variant="plain">
      <img
        src={DEMO_CLIP.poster.src}
        width={DEMO_CLIP.poster.width}
        height={DEMO_CLIP.poster.height}
        alt="A test pattern of colour bars."
        loading="eager"
        fetchpriority="high"
        class="block h-auto w-full"
      />
    </WindowFrame>
  ),
  portrait: () => (
    <WindowFrame variant="plain">
      <img
        src="video-demo/portrait.webp"
        width={288}
        height={360}
        alt="A tall crop of the colour bars test pattern."
        loading="eager"
        fetchpriority="high"
        class="block h-auto w-full"
      />
    </WindowFrame>
  ),
}

/**
 * One hero at a time, page or home, so the guide page keeps a single `<h1>`. The media sets the
 * home hero's placement, as `docs/design-language.md` advises: the portrait screenshot sits beside
 * the text, and every landscape one below it, where a wide frame keeps its size.
 */
function PageHeroDemo() {
  const size = useSignal<"page" | "home">("page")
  const media = useSignal<keyof typeof HERO_MEDIA>("clip")
  return (
    <div class="flex flex-col gap-6">
      <Cluster gap="md">
        <RadioChips
          legend="Hero"
          name="page-hero-size"
          value={size.value}
          onChange={(value) => size.value = value === "home" ? "home" : "page"}
          options={[{ value: "page", label: "Page" }, { value: "home", label: "Home" }]}
        />
        {size.value === "home" && (
          <RadioChips
            legend="Media"
            name="page-hero-media"
            value={media.value}
            onChange={(value) =>
              media.value = value === "loop" || value === "image" || value === "portrait"
                ? value
                : "clip"}
            options={[
              { value: "clip", label: "Demo video" },
              { value: "loop", label: "Loop" },
              { value: "image", label: "Screenshot" },
              { value: "portrait", label: "Portrait screenshot" },
            ]}
          />
        )}
      </Cluster>
      {size.value === "home"
        ? (
          <PageHero
            size="home"
            eyebrow="Product"
            title="Every record in one calm place"
            lead="Track, share and export your records, from any device, with no setup."
            note="Free and open source. No card needed."
            media={HERO_MEDIA[media.value]()}
            mediaPlacement={media.value === "portrait" ? "side" : "below"}
          >
            <Cluster>
              <Button href="#demo-PageHero" size="lg">Start free</Button>
              <Button href="#demo-PageHero" variant="secondary" size="lg">
                Watch the demo
              </Button>
            </Cluster>
          </PageHero>
        )
        : (
          <PageHero
            eyebrow="Pricing"
            title="One price per seat"
            lead="Every feature on every plan. Pay monthly, cancel any time."
            author={{ name: "Anton Shubin", href: "#demo-PageHero" }}
            updated="2026-10-19"
            note="Prices in euros, before VAT."
          >
            <div>
              <Button href="#demo-PageHero">Start free</Button>
            </div>
          </PageHero>
        )}
    </div>
  )
}
