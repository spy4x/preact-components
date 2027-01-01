/**
 * The cards of the blocks a blog, a docs site, a changelog and a record's detail page are read
 * in: `Prose` (with `ProseCodeCopy`, which wires its code blocks' copy buttons), `MarkdownText`,
 * `TldrBox`, `PostList`, `LinkChips` (with `LinkChipsScroll`, which keeps focused and current
 * chips clear of the phone fade), `MenuEscape`, `DocsNav`, `PrevNext`, `ChangeList`,
 * `SectionHeading` and `FactList`. None needs JavaScript; `ProseCodeCopy`, `LinkChipsScroll` and
 * `MenuEscape` add it to a page that has some. They are spread into the Display section.
 */

import {
  ChangeList,
  DocsNav,
  FactList,
  LanguagePicker,
  LinkChips,
  LinkChipsScroll,
  MarkdownText,
  MenuEscape,
  PostList,
  PrevNext,
  Prose,
  ProseCodeCopy,
  SectionHeading,
  TldrBox,
} from "@spy4x/preact-ui"
import { SiteHeader } from "@spy4x/preact-system/site-header"
import type { DemoFragment } from "../registry.ts"

/** A short article, as a Markdown renderer hands it over: plain elements, no classes. */
const ARTICLE = `<p>A background job is work the server does after it has answered: an email, a
report, a clean-up. This post shows how to add one, with <a href="#demo-Prose">a worked example</a>
and the <code>enqueueJob</code> call.</p>
<h2 id="guide-prose-why">Why not do it in the request</h2>
<p>The person waits for the slowest step, and a crash halfway loses the work. A job is
<strong>written down first</strong> and run after, so a retry picks it up.</p>
<ul>
<li>It runs once the transaction that queued it commits.</li>
<li>It retries with a growing pause, up to twenty times.
<ul><li>Each failure keeps its error type.</li></ul></li>
</ul>
<h3 id="guide-prose-how">Queue it in the same transaction</h3>
<pre><code>await enqueueJob(tx, "blog.publish", post.id, { at: post.publishAt })</code></pre>
<blockquote><p>A job that sends email may send it twice if it partly ran before.</p></blockquote>
<h3 id="guide-prose-alerts">Set <code>JOB_FAILURE_WEBHOOK_URL</code></h3>
<p>Choose where to send an alert when a job runs out of retries.</p>
<h4 id="guide-prose-limits">Limits</h4>
<table><thead><tr><th>Setting</th><th align="right">Default</th><th align="center">Where it is set</th><th>What it changes</th></tr></thead>
<tbody><tr><td>Attempts</td><td align="right">20</td><td align="center"><code>JOB_ATTEMPTS</code></td><td>How often a failed run is tried again</td></tr><tr><td>Kept after it finished</td><td align="right">7 days</td><td align="center"><code>JOB_KEEP_DAYS</code></td><td>When a finished run leaves the Jobs page</td></tr><tr><td>Alert sent to</td><td align="right"><code>https://hooks.example.com/jobs/failed</code></td><td align="center"><code>JOB_FAILURE_WEBHOOK_URL</code></td><td>Where a run that failed for good is reported</td></tr></tbody></table>
<h4 id="guide-prose-files">Files</h4>
<table><thead><tr><th>File</th><th>What it holds</th></tr></thead>
<tbody><tr><td><code>apps/api/features/jobs/transports.test.ts</code></td><td>The tests of the HTTP and WebSocket routes that queue and rerun a job</td></tr><tr><td><code>apps/api/features/jobs/repository.ts</code></td><td>The queries that claim, finish and retry a run</td></tr></tbody></table>
<h4 id="guide-prose-runs">Runs per month</h4>
<table><thead><tr><th>Job</th><th>May</th><th>Jun</th><th>Jul</th><th>Aug</th><th>Sep</th><th>Oct</th></tr></thead>
<tbody><tr><td>Email</td><td>1,204</td><td>1,318</td><td>1,277</td><td>1,402</td><td>1,511</td><td>1,630</td></tr><tr><td>Report</td><td>31</td><td>30</td><td>31</td><td>31</td><td>30</td><td><a href="https://status.example.com/jobs/report" target="_blank" rel="noopener">31<span class="sr-only"> (opens in a new tab)</span></a></td></tr></tbody></table>
<ol><li>Define the job.</li><li>Queue it.</li></ol>
<hr>
<p>That is all it takes.</p>`

/** A guide's setup steps: two commands in one block, which its copy button copies as they read. */
const SETUP = `<p>Add the package, then start the app:</p>
<pre><code>deno add jsr:@spy4x/preact-ui
deno task dev --port=8000 --watch=static/,routes/ --env-file=.env.local
</code></pre>`

/** A flat 16:9 cover in one colour, so the card needs no image file. */
const COVER = {
  src:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1600' height='900'%3E%3Crect width='1600' height='900' fill='%2394a3b8'/%3E%3C/svg%3E",
  width: 1600,
  height: 900,
  sizes: "(min-width: 640px) 224px, calc(100vw - 32px)",
}

/** A flat 1000×420 cover, wider than 16:9, which the list shows whole. */
const WIDE_COVER = {
  src:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1000' height='420'%3E%3Crect width='1000' height='420' fill='%2364748b'/%3E%3C/svg%3E",
  width: 1000,
  height: 420,
  sizes: "(min-width: 640px) 224px, calc(100vw - 32px)",
}

/** A blog's topics, enough of them to scroll sideways on a phone, "AI and MCP" the one shown. */
const TOPICS = [
  { href: "#demo-LinkChips-all", label: "All", count: 24 },
  { href: "#demo-LinkChips-ai", label: "AI and MCP", count: 9, current: true },
  { href: "#demo-LinkChips-web", label: "Web standards", count: 6 },
  { href: "#demo-LinkChips-hosting", label: "Self-hosting", count: 4 },
  { href: "#demo-LinkChips-freelance", label: "Freelancing", count: 3 },
  { href: "#demo-LinkChips-design", label: "Design", count: 1 },
  { href: "#demo-LinkChips-scars", label: "Scars", count: 0 },
]

/** Same topics with a current chip beyond a phone's first screen width, to prove scroll on load. */
const TOPICS_LATE_CURRENT = TOPICS.map((topic) => ({
  ...topic,
  current: topic.label === "Design",
}))

const POSTS = [
  {
    href: "#demo-PostList",
    title: "Background jobs you can see and run again",
    description:
      "A Jobs page in the admin panel lists every run, its attempts and its last error, and runs a failed one again with one click.",
    publishedAt: "2026-10-23T09:00:00.000Z",
    readMinutes: 6,
    meta: ["For founders", "With video"],
    lang: "en",
    image: COVER,
  },
  {
    href: "#demo-PostList",
    title: "Write once, publish on a schedule",
    description: "Posts are written in the admin panel and go live at the time you pick.",
    publishedAt: "2026-10-02T09:00:00.000Z",
    readMinutes: 4,
    lang: "en",
    image: WIDE_COVER,
  },
  {
    href: "#demo-PostList",
    title: "Retries that wait longer each time",
    description: "A failed job waits a little longer before every new attempt.",
    publishedAt: "2026-09-18T09:00:00.000Z",
    readMinutes: 3,
    lang: "en",
  },
]

/** A typical model answer: a heading line, strong text, nested lists, inline code and a block. */
const ANSWER = `## Why the build is slow

The test step takes **about 40 minutes**, mostly in two places:

1. Browser tests run one at a time:
   - each starts a *fresh* browser
   - the slowest file waits on a 30 s timeout
2. The cache key changes on every run, so \`deno install\` downloads everything again.

Run them in parallel and fetch the cache once:

\`\`\`sh
deno test --parallel
curl -fsSL https://example.com/a/very/long/address/that/scrolls/inside/the/block/instead/of/widening/the/page
\`\`\`

A long address wraps: https://example.com/reports/2026/12/07/a-long-path-with-no-spaces-at-all`

/** Hostile input: every tag and link shows as the characters written. */
const HOSTILE = `<script>alert(1)</script>
<img src=x onerror=alert(1)>
[click](javascript:alert(1))
snake_case_name and 2 * 3 * 4 stay as written.`

/** An answer in Arabic: each paragraph and item reads right to left, markers on the right. */
const ARABIC = `الخطوات:

- شغّل **الاختبارات** أولاً
- ثم راجع \`src/\``

/** A one-line slot's text, with a line break the inline mode keeps. */
const INLINE = "Inline: **3 files** changed in `src/`\nsecond line"

export const contentBlockDemos: DemoFragment = {
  Prose: {
    summary:
      "The type of an article: rendered Markdown set from the design tokens at most about 88 characters a line (about 65 in a 512 px column), with no JavaScript, its code on the surface colour inside a control's border so it stands off the page.",
    wide: true,
    props: [
      {
        name: "html",
        type: "string",
        description:
          "Rendered article HTML, set as `innerHTML`. It must already be safe. Plain inline code can wrap after underscores, slashes and dots without changing the copied text. As you scroll a wide table sideways, the first column stays in view unless the table has merged cells or only one column.",
      },
      {
        name: "children",
        type: "ComponentChildren",
        description: "The article as elements, when there is no `html`.",
      },
      {
        name: "as",
        type: `"div" | "article"`,
        default: `"div"`,
        description: "The wrapping element.",
      },
      {
        name: "anchors",
        type: "boolean",
        default: "false",
        description:
          "A “Link to this section” link beside every `h2` and `h3` with an `id`, shown on hover and on focus. Tables always scroll in their own focusable region, named by their caption, else the nearest heading or `<details>` summary before them, numbered when a name repeats. A shaded edge shows where more columns are out of view.",
      },
      {
        name: "copyCode",
        type: "boolean",
        default: "false",
        description:
          "A copy button in every code block's corner, rendered `hidden` until `ProseCodeCopy` or `enhanceCodeCopy` wires it, so a page without JavaScript shows none. Code blocks always keep their lines and scroll sideways.",
      },
      {
        name: "labels",
        type: "{ anchor?, table?, copy?, copied?, copyFailed? }",
        description:
          `The anchor's name, the name of a table region with no caption, heading or summary before it, and the copy button's name and announcements.`,
      },
    ],
    snippet: `<Prose as="article" html={renderedMarkdown} anchors copyCode />`,
    render: () => (
      <>
        <Prose html={ARTICLE} anchors copyCode />
        <ProseCodeCopy />
      </>
    ),
  },
  ProseCodeCopy: {
    summary:
      "Wires the copy buttons `Prose` draws with `copyCode`: renders nothing, so a Fresh app makes it the page's one island.",
    wide: false,
    props: [
      {
        name: "copy",
        type: "(text: string) => void | boolean | Promise<void | boolean>",
        description:
          "Clipboard port; `false`, a throw or a rejection is a failed copy. Left out, the browser clipboard.",
      },
    ],
    snippet: `// islands/code-copy.tsx
export { ProseCodeCopy as default } from "@spy4x/preact-ui/prose-copy"

// a route
import CodeCopy from "../islands/code-copy.tsx"
<Prose html={guide.html} copyCode />
<CodeCopy />`,
    render: () => (
      <div data-e2e="prose-code-copy">
        <Prose html={SETUP} copyCode />
        <ProseCodeCopy />
      </div>
    ),
  },
  MarkdownText: {
    summary:
      "Untrusted Markdown, such as a model's answer, rendered from a small subset — paragraphs, lists, code, strong and emphasis — as elements, never as HTML: a tag or a link in the text shows as the characters written.",
    wide: true,
    props: [
      {
        name: "text",
        type: "string",
        description:
          "The source, untrusted. Everything outside the subset, HTML and `[links](…)` included, shows as written.",
      },
      {
        name: "inline",
        type: "boolean",
        default: "false",
        description:
          "Inline formatting only, in a `span`, with line breaks kept: for a one-line slot such as a title.",
      },
      {
        name: "renderText",
        type: "(text: string) => ComponentChildren",
        description:
          "Renders each plain-text run, never code: the one way to add a link, for a pattern the app trusts.",
      },
    ],
    snippet: `<MarkdownText text={answer} />
<MarkdownText text={title} inline />`,
    render: () => (
      <div class="grid gap-6 md:grid-cols-2">
        <div class="min-w-0" data-e2e="markdown-text-answer">
          <MarkdownText text={ANSWER} />
        </div>
        <div class="flex min-w-0 flex-col gap-4">
          <div data-e2e="markdown-text-hostile">
            <MarkdownText text={HOSTILE} />
          </div>
          <div lang="ar" data-e2e="markdown-text-arabic">
            <MarkdownText text={ARABIC} />
          </div>
          <p class="text-sm text-muted" data-e2e="markdown-text-inline">
            <MarkdownText text={INLINE} inline />
          </p>
        </div>
      </div>
    ),
  },
  TldrBox: {
    summary:
      "The few points a reader takes from an article, in a hairline box headed “In short”, before the body.",
    wide: false,
    props: [
      {
        name: "items",
        type: "ComponentChildren[]",
        description: "The points, one sentence each. An empty list renders nothing.",
      },
      {
        name: "title",
        type: "ComponentChildren",
        default: `"In short"`,
        description: "The heading.",
      },
      {
        name: "headingLevel / id",
        type: "2 | 3 | 4 / string",
        default: "2 / generated",
        description: "The heading's level and its `id`, which names the section.",
      },
    ],
    snippet: `<TldrBox items={post.tldr} />`,
    render: () => (
      <TldrBox
        headingLevel={4}
        items={[
          "A job is written down first and run after, so a crash loses nothing.",
          "Failed runs retry on their own, and the admin can run one again.",
          "Repeating jobs follow a cron schedule in UTC.",
        ]}
      />
    ),
  },
  PostList: {
    summary:
      "A blog's index or its “Read next”: each post's day, reading time and extra entries, its title as a link, two lines of description and an optional cover.",
    wide: true,
    props: [
      {
        name: "posts",
        type:
          "{ href, title, description?, publishedAt, readMinutes?, meta?, lang?, dir?, image? }[]",
        description:
          'The posts, newest first. `publishedAt` is shown as its UTC day. An empty list renders nothing. `meta` (`string[]`) adds plain-text entries to the muted line after the reading time, in the page\'s language, such as "For founders". `lang` marks the title and description, such as an English post on an Arabic page, with `dir="auto"` unless `dir` is given. `image` (`{ src, width, height, srcset?, sizes? }`) is a decorative cover shown whole in the shape its `width` and `height` give, never cropped: full width above the text in a narrow list, 224 px wide beside it once the list itself is at least 576 px (36 rem) wide; a post without one stays text only.',
      },
      {
        name: "eagerFirst",
        type: "boolean",
        default: "false",
        description:
          'The list is on the first screen: the first cover loads with `loading="eager"` and `fetchpriority="high"`, the rest lazily.',
      },
      {
        name: "headingLevel / label",
        type: "2 | 3 | 4 / string",
        default: "2",
        description: "Each title's heading level, and the list's accessible name.",
      },
      {
        name: "labels",
        type: "{ readTime? }",
        description: `The reading time's words, "6 min read" by default.`,
      },
    ],
    snippet: `<PostList posts={posts.map((post) => ({ ...post, lang: "en" }))} />`,
    render: () => <PostList posts={POSTS} headingLevel={4} label="Recent posts" />,
  },
  LinkChips: {
    summary:
      "A blog index's topic filter as a row of link chips, each with a count and the current one marked; plain links without JavaScript, progressively enhanced to keep focused and current chips clear of the phone fade.",
    wide: true,
    props: [
      {
        name: "options",
        type: "{ href, label, count?, current? }[]",
        description:
          'One link per chip, `href` and `label` as given. `count` follows the label in tabular figures; `0` shows. The `current` chip has `aria-current="page"`, the pressed fill and the semibold weight; the others `aria-current="false"`.',
      },
      {
        name: "ariaLabel",
        type: "string",
        description: "The `<nav>`'s accessible name, such as “Topics”. Required.",
      },
      {
        name: "countUnit",
        type: "(count: number) => string",
        description:
          "Visually hidden text after a count, chosen from the number, so a screen reader says “AI and MCP 9 posts”. Left out, the count is read alone.",
      },
    ],
    snippet: `<LinkChips
  ariaLabel="Topics"
  countUnit={(n) => n === 1 ? " post" : " posts"}
  options={topics.map((topic) => ({
    href: \`/blog/topics/\${topic.slug}\`,
    label: topic.name,
    count: topic.posts,
    current: topic.slug === currentSlug,
  }))}
/>`,
    render: () => (
      <LinkChips
        ariaLabel="Topics"
        countUnit={(n) => n === 1 ? " post" : " posts"}
        options={TOPICS}
      />
    ),
  },
  LinkChipsScroll: {
    summary:
      "Wires server-rendered `LinkChips` rows so Tab onto a partly hidden chip and an off-screen current chip scroll clear of the phone fade: renders nothing, so a server-rendered page makes it a tiny island.",
    wide: true,
    props: [],
    snippet: `// islands/link-chips-scroll.tsx
export { LinkChipsScroll as default } from "@spy4x/preact-ui/link-chips-scroll"

// a route
import LinkChipsScroll from "../islands/link-chips-scroll.tsx"
<LinkChips ariaLabel="Topics" options={topics} />
<LinkChipsScroll />`,
    render: () => (
      <div data-e2e="link-chips-scroll">
        <LinkChips
          ariaLabel="Topics with off-screen current"
          countUnit={(n) => n === 1 ? " post" : " posts"}
          options={TOPICS_LATE_CURRENT}
        />
        <LinkChipsScroll />
      </div>
    ),
  },
  MenuEscape: {
    summary:
      "Escape closes the open server-rendered menu that holds focus, a `Dropdown`, a `LanguagePicker` menu or `SiteHeader`'s phone menu, and the menu also closes when focus leaves it: renders nothing, so a page that never hydrates them makes it a tiny island.",
    wide: true,
    props: [],
    snippet: `// islands/menu-escape.tsx
export { MenuEscape as default } from "@spy4x/preact-ui/menu-escape"

// the page's frame
import MenuEscape from "../islands/menu-escape.tsx"
<SiteHeader brand="Acme" links={links} actions={<LanguagePicker mode="menu" {...languages} />} />
<MenuEscape />`,
    render: () => (
      <div data-e2e="menu-escape">
        <SiteHeader
          brand={<span class="text-lg font-semibold text-foreground">Acme</span>}
          links={[
            { label: "Product", href: "/product" },
            { label: "Pricing", href: "/pricing" },
          ]}
          labels={{ nav: "Navigation closed by Escape" }}
          actions={
            <LanguagePicker
              mode="menu"
              languages={["en", "de", "fr", "ar"]}
              current="de"
              href={(tag) => `#language-${tag}`}
            />
          }
        />
        <MenuEscape />
      </div>
    ),
  },
  DocsNav: {
    summary:
      "The side list of a set of guides, grouped, with the guide on screen marked; a <details> below lg.",
    wide: false,
    props: [
      {
        name: "groups",
        type: "{ title, items: { href, title }[] }[]",
        description:
          "The groups and their guides, in reading order. An empty list renders nothing.",
      },
      {
        name: "current",
        type: "string",
        description:
          'The `href` of the guide on screen: `aria-current="page"`, the bar on the inner edge, and the folded summary\'s title.',
      },
      {
        name: "labels",
        type: "{ label?, summary?, summaryNone? }",
        description: `The landmark's name ("Docs") and the folded summary ("Guides: {title}").`,
      },
    ],
    snippet: `<DocsNav groups={groups} current="/docs/deploy" />`,
    render: () => (
      <DocsNav
        current="#demo-DocsNav-deploy"
        groups={[
          {
            title: "Use",
            items: [
              { href: "#demo-DocsNav-apps", title: "The three apps" },
              { href: "#demo-DocsNav-deploy", title: "Deploy and operate" },
              { href: "#demo-DocsNav-guests", title: "Guest accounts" },
            ],
          },
          {
            title: "Build",
            items: [
              { href: "#demo-DocsNav-development", title: "Development" },
              { href: "#demo-DocsNav-feature", title: "Adding a feature" },
            ],
          },
        ]}
      />
    ),
  },
  PrevNext: {
    summary:
      "Two cards at the end of a guide, the previous one and the next one, each a whole-card link.",
    wide: true,
    props: [
      {
        name: "previous / next",
        type: "{ href, title }",
        description:
          "The neighbours. Either may be left out; the next card stays on the end side. Neither, nothing renders.",
      },
      {
        name: "labels",
        type: "{ label?, previous?, next? }",
        description: `The landmark's name and the line over each title, "Previous" and "Next".`,
      },
    ],
    snippet: `<PrevNext previous={{ href: "/docs/apps", title: "The three apps" }} next={next} />`,
    render: () => (
      <PrevNext
        previous={{ href: "#demo-PrevNext", title: "The three apps" }}
        next={{ href: "#demo-PrevNext", title: "Guest accounts" }}
      />
    ),
  },
  ChangeList: {
    summary:
      "What changed, month by month: new things listed, fixes folded in a <details> that counts them, each with its pull request.",
    wide: true,
    props: [
      {
        name: "months",
        type: "{ id, title, added, fixed, note? }[]",
        description:
          "The months, newest first; `added` and `fixed` are `{ text, number?, href? }[]`. An empty list renders nothing.",
      },
      {
        name: "headingLevel",
        type: "2 | 3",
        default: "2",
        description: "The month's heading level; New and Fixed sit one below.",
      },
      {
        name: "labels",
        type: "{ added?, fixed?, changes?, fixes?, pullRequest?, anchor? }",
        description: `The words shown, such as "Pull request 612" for each number link.`,
      },
    ],
    snippet: `<ChangeList months={months} />`,
    render: () => (
      <ChangeList
        headingLevel={3}
        months={[
          {
            id: "guide-changes-2026-10",
            title: "October 2026",
            added: [
              { text: "People can sign in with a passkey.", number: 612, href: "#demo-ChangeList" },
              {
                text: "The admin panel lists every background job and runs a failed one again.",
                number: 609,
                href: "#demo-ChangeList",
              },
            ],
            fixed: [
              { text: "The menu closes on Escape.", number: 611, href: "#demo-ChangeList" },
              { text: "A long name wraps on a phone.", number: 607, href: "#demo-ChangeList" },
            ],
          },
        ]}
      />
    ),
  },
  SectionHeading: {
    summary:
      "A heading written as elements with Prose's “Link to this section” anchor beside it, for a page that is not one article.",
    wide: false,
    props: [
      {
        name: "children",
        type: "ComponentChildren",
        description: "The heading's text.",
      },
      {
        name: "id",
        type: "string",
        description:
          "The heading's own `id`, such as the one its section's `aria-labelledby` names.",
      },
      {
        name: "targetId",
        type: "string",
        default: "id",
        description:
          "The `id` the anchor links to, when not the heading's. Give that element `scroll-mt-16`, as the heading has, so a sticky header does not cover it.",
      },
      {
        name: "headingLevel",
        type: "2 | 3 | 4",
        default: "2",
        description: "The heading's level; each is drawn at Prose's size for it.",
      },
      {
        name: "labels",
        type: "{ anchor? }",
        description: "The anchor's name.",
      },
      {
        name: "class",
        type: "string",
        description: "Utilities on the heading, merged after the defaults.",
      },
    ],
    snippet: `<section aria-labelledby="pricing">
  <SectionHeading id="pricing">Pricing</SectionHeading>
  …
</section>`,
    render: () => (
      <section aria-labelledby="guide-section-heading" class="flex flex-col gap-3">
        <SectionHeading id="guide-section-heading">Pricing</SectionHeading>
        <p class="text-pretty">
          One plan, free while you host it yourself.{" "}
          <a href="#demo-SectionHeading" class="underline">Compare plans</a>
        </p>
      </section>
    ),
  },
  FactList: {
    summary:
      "Labels and their values, such as a record's details, as a description list: stacked in a narrow box, two columns once the list is 28rem wide.",
    wide: true,
    props: [
      {
        name: "facts",
        type: "{ label, value, hint?, id? }[]",
        description:
          "The rows in reading order. A `hint` is a muted line under the value; `id` is the row's key and `data-e2e`.",
      },
    ],
    snippet: `<FactList
  facts={[
    { label: "Status", value: "Failed" },
    { label: "Attempts", value: "20 of 20" },
    { label: "Waiting to retry", value: "No" },
    { label: "Last error", value: "TimeoutError", hint: "The error type only." },
  ]}
/>`,
    render: () => (
      <FactList
        facts={[
          { label: "Job", value: "Password reset email" },
          { label: "Status", value: "Failed" },
          { label: "Attempts", value: "20 of 20" },
          { label: "Waiting to retry", value: "No" },
          {
            label: "Last error",
            value: "TimeoutError",
            hint: "The error type only. The message is not stored.",
          },
          { label: "Kind", value: "auth.password-reset-mail-with-a-long-name" },
        ]}
      />
    ),
  },
}
