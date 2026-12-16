import { cn } from "@spy4x/preact-cn"
import type { ComponentChildren, JSX } from "preact"

export interface EmptyStateProps {
  /** Decorative glyph. Rendered in a muted box and hidden from assistive tech. */
  icon?: ComponentChildren
  /** Headline describing what is missing. */
  title?: string
  /**
   * Level of the title's heading, `<h1>` to `<h4>`. Defaults to `3`. Pick `1` when the empty state
   * is the whole page (a 404 or a 500), so the page still has a top-level heading. The title looks
   * the same at every level: the level is the page's outline, not a size.
   */
  headingLevel?: 1 | 2 | 3 | 4
  /** Second line, usually what the caller can do about it. */
  description?: string
  /** Caller-owned control (`Button`, link, …). Rendered under the copy. */
  action?: ComponentChildren
  /**
   * Draws no box, for an empty section inside a `Card`, where a dashed box would be a box inside a
   * box: no border, no background, no maximum width, and the padding of a `CardBody`, whose place
   * it takes. Defaults to `false`, the dashed box for an empty state that stands on the page.
   */
  inset?: boolean
  class?: string
}

/*
 * Container geometry is deliberately identical to `ErrorState` — same max width, radius and
 * padding, and no outer margin: the space around it is the parent's gap — so a page can swap one
 * state for the other without a layout jump. The dashed border and the muted palette are the only
 * difference, and `LoadingSkeleton`'s card utilities supply most of them. The dashed edge is
 * `border-button`, the one border token that reaches 3:1 against both `bg-surface` and the canvas
 * in both themes (`theme/contrast.test.ts`): `border-subtle` all but vanishes on white.
 */
const box =
  "mx-auto max-w-[650px] rounded-lg border border-dashed border-button bg-surface pc-focus-offset-surface p-4 text-center"

/*
 * The `inset` container: the copy and the action centred in `CardBody`'s padding (`pc-card-body`
 * in the preset), so the empty section lines up with the card's header and footer.
 */
const insetBox = "px-4 py-6 text-center sm:p-8"

/* The same icon box `LoadingSkeleton` uses for its placeholder glyph. */
const iconBox =
  "mx-auto mb-3 inline-flex size-10 items-center justify-center rounded-xl border border-subtle bg-selected-soft text-selected"

/**
 * Empty state: the "nothing here" placeholder for a list, table or search that produced no rows,
 * with an optional icon, title, description and action.
 *
 * Every string is a prop: the component owns layout, never copy. Absent slots render nothing at
 * all, and an instance with no slot renders `null`, so the source component's baked-in product
 * sentence cannot come back through a default.
 *
 * `role="status"` on the root: an empty collection is a polite outcome a page can host twice, so an
 * `alert` role would impersonate `ErrorState`. No `aria-labelledby` either — that needs an `id`, and
 * two instances on one page would collide.
 *
 * @param props Slots and caller utilities, see {@link EmptyStateProps}.
 * @returns The placeholder, or `null` when every slot is absent.
 */
export function EmptyState(
  { icon, title, headingLevel = 3, description, action, inset = false, class: className }:
    EmptyStateProps,
): JSX.Element | null {
  const hasContent = Boolean(icon) || Boolean(title) || Boolean(description) || Boolean(action)
  if (!hasContent) return null
  const Heading = `h${headingLevel}` as "h3"

  return (
    <div role="status" class={cn(inset ? insetBox : box, className)}>
      {icon && (
        <span aria-hidden="true" class={iconBox}>
          {icon}
        </span>
      )}
      {title && (
        <Heading class="text-base font-medium text-balance text-foreground">
          {title}
        </Heading>
      )}
      {description && <p class="mt-1 text-sm text-muted">{description}</p>}
      {action && <div class="mt-4">{action}</div>}
    </div>
  )
}
