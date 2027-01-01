import { cn } from "@spy4x/preact-cn"
import { IconChevronDown } from "@spy4x/preact-icons"
import type { ComponentChildren, JSX } from "preact"

/** One question of a {@link FaqList}. */
export interface FaqItem {
  /** The question, shown in the summary as a heading. */
  question: string
  /** The answer, shown below the question once it is open. */
  answer: ComponentChildren
  /** Set inside the answer, so a link to `#id` opens the question, scrolls to it and highlights it. */
  id?: string
}

/** Props of {@link FaqList}. */
export interface FaqListProps {
  /** The questions, in order. */
  items: readonly FaqItem[]
  /** Level of each question's heading, `<h2>` to `<h4>`. Defaults to `3`; it is the page's outline, not a size. */
  headingLevel?: 2 | 3 | 4
  /**
   * Set as `name` on every `<details>`, so opening one closes the others in a browser that supports
   * exclusive groups. Left out, each question opens on its own.
   */
  name?: string
  class?: string
}

const item = "group/faq relative"

/**
 * On the row and the answer: 8 px of room on each side for the focus ring and the highlight, which
 * reach past the list so the text stays in line with what is around it.
 */
const part = "-mx-2 px-2 [details:has(:target)>&]:bg-selected-soft"

/** At the top of the question, so the browser scrolls there and not to the answer. */
const target = "absolute top-0 scroll-mt-16"

const summary =
  "flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-foreground " +
  "[&::-webkit-details-marker]:hidden focus-visible:outline-hidden focus-visible:ring-2 " +
  "focus-visible:ring-inset focus-visible:ring-focus"

const chevron =
  "size-5 text-muted motion-safe:transition-transform motion-safe:duration-200 group-open/faq:rotate-180"

/**
 * Questions and answers as native `<details>` disclosures: they open and close with no
 * JavaScript, so the list works on a server-rendered page with scripts off.
 *
 * Each question is a heading inside its `<summary>`, so it is in the page's outline. The browser's
 * marker is hidden and a chevron, hidden from assistive tech, turns when the question is open. A
 * question whose `id` is the URL's fragment is open and highlighted, with scripts off too: the `id`
 * sits inside the answer, and a browser opens a closed `<details>` to show the fragment's element.
 *
 * @param props The questions and options, see {@link FaqListProps}.
 * @returns The list of disclosures.
 */
export function FaqList(
  { items, headingLevel = 3, name, class: className }: FaqListProps,
): JSX.Element {
  const Heading = `h${headingLevel}` as "h3"
  return (
    <div class={cn("divide-y divide-subtle border-y border-subtle", className)}>
      {items.map((entry) => (
        <details
          key={entry.id ?? entry.question}
          class={item}
          {...(name ? { name } : {})}
        >
          <summary class={cn(part, summary)}>
            <Heading class="text-base font-medium">{entry.question}</Heading>
            <IconChevronDown class={chevron} />
          </summary>
          <div class={cn(part, "pb-4 text-sm text-muted")}>
            {entry.id && <span id={entry.id} class={target} />}
            {entry.answer}
          </div>
        </details>
      ))}
    </div>
  )
}
