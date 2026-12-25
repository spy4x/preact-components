import { IconAlertTriangle } from "@spy4x/preact-icons"
import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { useLabels } from "@spy4x/preact-ui/i18n"
import type { DeletionDependency } from "./types.ts"

/** What {@link DeletionValidation} takes: what blocks an archive, and how to word it. */
export interface DeletionValidationProps {
  /** Entities blocking the archive. An empty list renders nothing visible. */
  dependencies: DeletionDependency[]
  /** Model name used in the sentence, for example `"Region"`. */
  model: string
  /** Heading above the list. Defaults to `Archive these first, then you can archive this <model>:`. */
  label?: string
  /**
   * Level of the heading above the list, `3` by default. Pick the level under the section the block
   * sits in, so the page's heading order skips none: `CrudEditor` passes one below its own title.
   */
  headingLevel?: 2 | 3 | 4 | 5 | 6
}

/**
 * The list of entities that block a soft delete.
 *
 * A row can only be archived once everything pointing at it has been archived, and the store hands
 * back what still points at it. The block scrolls itself into view, because the checkbox that
 * produced it sits in the form footer and the answer appears under the form. It reads
 * `prefers-reduced-motion: reduce` on each scroll and jumps with `behavior: "instant"` when
 * reduced motion is requested, or uses `behavior: "smooth"` otherwise.
 *
 * **Scrolling stays in this component rather than becoming a port.** It reacts to one thing only —
 * a new, non-empty dependency list — and every caller wants the same outcome: bring the reason an
 * archive was refused in front of the person who just tried it. A port would only make every caller
 * write the same `scrollIntoView` call back in, for no caller-specific behaviour to control. The
 * effect is keyed on the list's content, not its identity or a plain render, so a re-render that
 * rebuilds an equal, still non-empty list (a keystroke elsewhere, a timer) never moves the page.
 * In full: a first render with a non-empty list scrolls; a later render whose non-empty list has
 * different content scrolls; a later render that replaces one non-empty list with an *equal* one,
 * without the list ever going empty in between, does not; and a render that replaces an *empty*
 * list with a non-empty one scrolls again, however many times that happens — which is what makes a
 * second blocked archive attempt scroll for `CrudEditor` below, since unchecking its archive
 * checkbox empties `dependencies` and rechecking it refills the list straight away.
 *
 * **The `role="alert"` region is rendered on every render, empty until there is something to say** —
 * the pattern `ui/`'s toasts and combobox use, and `system/`'s `AuthForm` for its own assertive
 * region. A region created already holding its text is not reliably announced by assistive
 * technology; a region that starts empty and is later filled is. Empty, this element carries no
 * class and no visible box of its own, but it is now always rendered — where the whole component
 * used to render nothing at all, it is on the page as a zero-height node even with an empty list.
 * A flex or grid parent with a `gap` gives this zero-height node a gap of its own, so a caller
 * wraps it to take it out of the flow while it is empty — `CrudEditor` does, see #279.
 */
export function DeletionValidation(
  { dependencies, model, label, headingLevel = 3 }: DeletionValidationProps,
): JSX.Element {
  const Heading = `h${headingLevel}` as const
  const { heading } = useLabels(
    "DeletionValidation",
    {
      heading: (model: string) => `Archive these first, then you can archive this ${model}:`,
    },
    undefined,
    { heading: ["model"] },
  )
  const block = useRef<HTMLDivElement>(null)
  const lastScrolledFor = useRef<string | null>(null)
  const hasDependencies = dependencies.length > 0

  // No dependency array: this must run on every render so it can tell a render with the same
  // content from one with new content. It scrolls only when the serialized list differs from the
  // one it last scrolled for, so a re-render with an equal (even freshly built) list is a no-op.
  useEffect(() => {
    if (!hasDependencies) {
      lastScrolledFor.current = null
      return
    }
    const signature = JSON.stringify(dependencies)
    if (signature !== lastScrolledFor.current) {
      lastScrolledFor.current = signature
      const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
        false
      block.current?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth" })
    }
  })

  return (
    <div
      ref={block}
      class={hasDependencies
        ? "rounded-primary bg-surface p-4 border border-danger text-danger"
        : undefined}
      role="alert"
    >
      {hasDependencies && (
        <div class="flex">
          <div class="shrink-0">
            <IconAlertTriangle class="size-5" />
          </div>
          <div class="ms-3">
            <Heading class="text-sm font-medium">
              {label ?? heading(model)}
            </Heading>
            <div class="mt-2 text-sm max-w-xl">
              <ul role="list" class="list-disc space-y-1 ps-4">
                {dependencies.map((dependency) => (
                  <li key={dependency.kind}>
                    <div>{dependency.kind}:</div>
                    <div class="my-2 ms-4 space-x-2">
                      {dependency.values.map((item) => (
                        <div key={item.url} class="inline-block">
                          <a class="pc-link text-primary" href={item.url}>{item.title}</a>
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
