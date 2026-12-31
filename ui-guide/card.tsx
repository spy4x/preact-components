/**
 * One catalogue card, and the banner a partial registry shows.
 *
 * The shell (`shell.tsx`) lays these out a page at a time; a card is the same wherever it lands, and
 * its `id="demo-<Name>"` is what every deep link and every browser check addresses.
 */

import { cn } from "@spy4x/preact-cn"
import { IconChevronRight } from "@spy4x/preact-icons"
import { CopyButton, Notice } from "@spy4x/preact-ui"
import { type ComponentChildren, Fragment, type JSX } from "preact"
import { MarkdownText } from "@spy4x/preact-ui/markdown-text"
import { ArabicStage } from "./arabic-stage.tsx"
import type { DemoProp } from "./registry.ts"

/** Every word a card prints of its own. Each has an English default ({@link DEFAULT_CARD_LABELS}). */
export interface DemoCardLabels {
  /** The code row's disclosure. Defaults to `"Code"`. */
  code: string
  /** The props summary's caption. Defaults to `"Props"`. */
  props: string
  /** The accessible name of a class card's list of classes. Defaults to `"Classes"`. */
  classes: string
  /** The props summary's first column, for a screen reader. Defaults to `"Prop"`. */
  propName: string
  /** The props summary's second column. Defaults to `"Type and default"`. */
  propType: string
  /** The props summary's third column. Defaults to `"What it does"`. */
  propDescription: string
  /** The copy control's name. Defaults to `"Copy the <label> snippet"`. */
  copySnippet: (label: string) => string
  /**
   * The snippet's name, announced when the keyboard reaches it to scroll it. Defaults to
   * `"<label> snippet"`.
   */
  snippet?: (label: string) => string
}

/** The card's English words. */
export const DEFAULT_CARD_LABELS: Required<DemoCardLabels> = {
  code: "Code",
  props: "Props",
  classes: "Classes",
  propName: "Prop",
  propType: "Type and default",
  propDescription: "What it does",
  copySnippet: (label) => `Copy the ${label} snippet`,
  snippet: (label) => `${label} snippet`,
}

/**
 * A snippet's `<pre>`: a named Tab stop with a focus ring, so a line wider than a phone's column
 * can be scrolled from the keyboard. Always, not only while it overflows: measuring it needs a
 * resize observer per card for one Tab stop, the trade `Prose` makes for its code blocks too.
 */
const SNIPPET_STOP_CLASS =
  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus"

/** Props of one catalogue card: its identity, the port, and the live example as children. */
export interface DemoCardProps {
  /** Card id, and the name of the component for a component card. */
  name: string
  /**
   * The card's name as the copy control reads it: `<Name />` for a component card, the card's own
   * title for a class card.
   */
  label: string
  /** The copy control's name. Defaults to `labels.copySnippet(label)`. */
  copyLabel?: string
  /** Overrides for the card's own words. */
  labels?: Partial<DemoCardLabels>
  /** The visible heading. Defaults to {@link DemoCardProps.label}; a component card passes its name. */
  title?: string
  /** One plain sentence on what it is for, in inline Markdown (`MarkdownText`). */
  summary: string
  /** The description as JSX, shown instead of {@link DemoCardProps.summary}. */
  description?: ComponentChildren
  /** The JSX the code block prints and the copy button puts on the clipboard. */
  snippet: string
  /** Classes the card applies; a class card renders them as chips. */
  classes?: string[]
  /**
   * `true` for a card that takes the content column's full width, `false` for one that shares a
   * row, left out for a card whose section has not said (the grid then widens it when its demo
   * holds a table or a menu). Written to `data-card-size` as `wide`, `normal` or `auto`.
   */
  wide?: boolean
  /** The props summary under the demo. */
  props?: readonly DemoProp[]
  /**
   * The element id, `demo-<name>` by default. Only a card that is not a catalogue entry — the
   * overview's example — passes another, so it is not counted or addressed as one.
   */
  anchorId?: string
  /** Clipboard port, forwarded to the copy button. */
  copy?: (text: string) => void | Promise<void>
  /**
   * Level of the card's heading. Defaults to `3`, under a section's `<h2>`; a card that sits
   * straight under the page's `<h1>`, as the icon gallery does, passes `2`.
   */
  headingLevel?: 2 | 3
  /** Extra classes on the card: the shell's column span. */
  class?: string
  /** The live example. */
  children: ComponentChildren
}

/**
 * One demo: its name and one sentence, the live example on a quiet canvas, an optional props
 * summary, and the code behind it.
 *
 * The card is one surface. The demo's canvas is a band across it, the page's own colour showing
 * through, so there is never a bordered box inside a bordered box. The copy button is pinned to the
 * code row rather than put inside its `summary`: a button inside a summary toggles the disclosure as
 * well as copying, and the snippet has to be copyable without opening it. `copyLabel` is the
 * accessible name and the tooltip, so the control is not one of forty identical "Copy" buttons to a
 * screen reader.
 *
 * No hook runs here, so a test can call it as a function and read the tree it returns.
 *
 * @param props See {@link DemoCardProps}.
 */
export function DemoCard(
  {
    name,
    label,
    copyLabel,
    labels: labelOverrides,
    title,
    summary,
    description,
    snippet,
    classes,
    wide,
    props,
    anchorId,
    copy,
    headingLevel = 3,
    class: className,
    children,
  }: DemoCardProps,
): JSX.Element {
  const labels = { ...DEFAULT_CARD_LABELS, ...labelOverrides }
  const Heading = `h${headingLevel}` as "h3"
  return (
    <article
      id={anchorId ?? `demo-${name}`}
      data-card-size={wide ? "wide" : wide === false ? "normal" : "auto"}
      class={cn(
        "flex min-w-0 scroll-mt-16 flex-col rounded-xl border border-subtle bg-surface shadow-sm",
        // The deep-link mark the shell sets on the card a demo route names. The accent scale, not
        // the primary: in the dark palette the primary is near-black chrome no one can see.
        "data-[deep-link]:outline-2 data-[deep-link]:outline-offset-2 data-[deep-link]:outline-solid",
        "data-[deep-link]:outline-accent-600 dark:data-[deep-link]:outline-accent-400",
        // A search pick focuses the card. Its ring, in `Button`'s colour, is an outline just inside
        // the card's edge, in place of the deep-link mark: the content column clips anything outside
        // a card that fills it, and an inset ring is painted under the preview's background.
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid",
        "focus-visible:outline-(--color-ring) data-[deep-link]:focus-visible:-outline-offset-2",
        "data-[deep-link]:focus-visible:outline-(--color-ring)",
        className,
      )}
    >
      {
        /* `dir="auto"` on the title, the summary and each props sentence, each on its own: the
        guide's English text keeps its direction on a right-to-left page, so a sentence ends with its
        full stop on the right, while a translated Arabic one still runs right to left. The demo
        stage and the class chips keep the page's. */
      }
      <header class="flex flex-col gap-1 p-4 sm:p-6" data-card-part="header">
        <Heading
          dir="auto"
          class="text-base font-semibold [overflow-wrap:anywhere] text-foreground"
        >
          {title ?? label}
        </Heading>
        {
          /* `anywhere`: a long identifier in a sentence wraps inside the card on a phone rather
          than pushing the card, and the page, wider than the screen. */
        }
        {
          /* A `div`, not a `p`: a JSX description may hold a list, and a list inside a paragraph
          is invalid HTML the browser repairs into a different tree than the one hydration meets. */
        }
        <div dir="auto" class="text-sm [overflow-wrap:anywhere] text-muted">
          {description ?? <MarkdownText inline text={summary} />}
        </div>
        {classes && classes.length > 0
          ? (
            <ul class="flex flex-wrap gap-1 pt-1" aria-label={labels.classes}>
              {classes.map((className) => (
                <li key={className}>
                  <code class="rounded-md bg-accent-50 px-1 font-mono text-xs text-accent-800 dark:bg-accent-950/60 dark:text-accent-200">
                    .{className}
                  </code>
                </li>
              ))}
            </ul>
          )
          : null}
      </header>
      <ArabicStage
        class={cn(
          "min-w-0 flex-1 border-y border-subtle bg-canvas p-4 sm:p-6",
          // A dot grid, the quiet canvas a demo sits on. A background, not a border: the demo is
          // never boxed twice.
          "bg-[radial-gradient(var(--color-border-subtle)_1px,transparent_1px)] bg-size-[16px_16px]",
        )}
      >
        {children}
      </ArabicStage>
      {props && props.length > 0 ? <PropsSummary props={props} labels={labels} /> : null}
      <div class="relative" data-e2e="usage">
        <details class="group/code min-w-0">
          <summary class="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-muted select-none hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--color-ring) sm:px-6 [&::-webkit-details-marker]:hidden">
            <IconChevronRight class="size-4 shrink-0 transition-transform group-open/code:rotate-90 group-open/code:[&:dir(rtl)]:-rotate-90" />
            {labels.code}
          </summary>
          <pre
            dir="ltr"
            role="group"
            aria-label={labels.snippet(label)}
            tabIndex={0}
            class={cn(
              "mx-4 mb-4 overflow-x-auto rounded-lg bg-scrim-strong p-4 text-xs leading-relaxed text-scrim-foreground sm:mx-6 sm:mb-6",
              SNIPPET_STOP_CLASS,
            )}
          >
            <code>{snippet}</code>
          </pre>
        </details>
        <CopyButton
          textToCopy={snippet}
          copy={copy}
          copyLabel={copyLabel ?? labels.copySnippet(label)}
          class="absolute top-1 end-2 sm:end-4"
        />
      </div>
    </article>
  )
}

/** The props summary: one row per prop, its type, its default and one sentence. */
function PropsSummary(
  { props, labels }: { props: readonly DemoProp[]; labels: Required<DemoCardLabels> },
): JSX.Element {
  return (
    <div
      class="@container overflow-x-auto border-b border-subtle px-4 py-4 sm:px-6"
      data-card-part="props-summary"
    >
      {
        /* Below 28rem of card width (a phone, or a half-width card at 1024 px) a row turns into a
        two-column grid: name and type on the first line, the sentence under them at full width, so
        the sentence never shrinks to a word per line. The name takes at most half the row, so a long
        one wraps rather than leaving its type no room.
        Names and types wrap with `break-word`, not `anywhere`: `anywhere` lets a word break
        when the table asks the cell for its narrowest size, so a wide table whose sentences are
        long squeezed `text` into `tex`/`t`. `break-word` breaks a word only when it cannot fit a
        line on its own. In the two-column grid `min-w-0` lets the name's column shrink below its
        longest word, so a name longer than half the row still wraps at the half.
        `bg-transparent`: the preset paints a table in the dark palette with the surface colour
        (`theme/preset.css`, "Chrome the popup is painted by"), which would box the summary. */
      }
      <table class="w-full bg-transparent text-start text-sm">
        <caption class="pb-2 text-start text-xs font-semibold tracking-wide text-muted uppercase">
          {labels.props}
        </caption>
        <thead class="sr-only">
          <tr>
            <th scope="col">{labels.propName}</th>
            <th scope="col">{labels.propType}</th>
            <th scope="col">{labels.propDescription}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-subtle">
          {props.map((prop) => (
            <tr
              key={prop.name}
              class="align-top @max-md:grid @max-md:grid-cols-[fit-content(50%)_minmax(0,1fr)]"
            >
              <th
                scope="row"
                class="py-2 pe-4 font-mono text-xs font-semibold break-words text-foreground @max-md:min-w-0"
              >
                <NameWithBreaks name={prop.name} />
              </th>
              <td class="py-2 pe-4 font-mono text-xs break-words text-accent-800 @max-md:min-w-0 @max-md:pe-0 dark:text-accent-200">
                {/* Code reads left to right in any page; `dir` isolates it from an Arabic one. */}
                <span dir="ltr">{prop.type}</span>
                {prop.default === undefined
                  ? null
                  : (
                    <span dir="ltr" class="block text-muted [text-align:match-parent]">
                      = {prop.default}
                    </span>
                  )}
              </td>
              <td dir="auto" class="py-2 text-muted @max-md:col-span-2 @max-md:pt-0">
                <MarkdownText inline text={prop.description} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * A prop name with a `<wbr>` before every camel-case hump, so a name too long for its column wraps
 * where a reader sees a word end (`conflict`/`Removed`/`Message`) rather than mid-word. A
 * hyphenated word (`aria-labelledby`) stays on one line: the browser would break it after the
 * hyphen.
 *
 * @param props The name.
 */
function NameWithBreaks({ name }: { name: string }): JSX.Element {
  const parts = name.split(/(?<=[a-z0-9])(?=[A-Z])/)
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 ? <wbr /> : null}
          {part.split(/(\s+)/).map((word, at) =>
            word.includes("-") ? <span key={at} class="whitespace-nowrap">{word}</span> : word
          )}
        </Fragment>
      ))}
    </>
  )
}

/**
 * Banner listing components the catalogue means to demonstrate and this registry does not carry.
 *
 * A complete registry renders nothing, so a healthy catalogue never shows it. When the guide is
 * handed a partial registry the gap is stated at the top of the page rather than being invisible.
 */
export function MissingDemoBanner({ names }: { names: string[] }) {
  return (
    <Notice
      tone="danger"
      urgent
      data-e2e="ui-guide-missing-demos"
      title={`${names.length} ${
        names.length === 1 ? "card is" : "cards are"
      } missing from this registry`}
    >
      <p class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        The catalogue lists {names.length === 1 ? "it" : "them"}{" "}
        and the registry this guide was rendered with does not carry{" "}
        {names.length === 1 ? "it" : "them"}:{" "}
        {names.map((name) => <code key={name} class="font-mono">{name}</code>)}
      </p>
    </Notice>
  )
}
