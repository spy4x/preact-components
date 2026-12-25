/**
 * Open-listbox rows for `Combobox`. Kept outside `combobox.tsx` (and out of the package's public
 * `exports`) so closed comboboxes do not render option markup and unit tests can verify option,
 * group and Create-row markup without adding a public prop.
 *
 * @module
 */
import { join } from "@spy4x/preact-cn/join"
import { IconPlus, IconSpinner } from "@spy4x/preact-icons"
import type { ComponentChildren, JSX } from "preact"
import type { ComboboxSection } from "./combobox.tsx"
import { listboxHeadingClasses, listboxOptionClass } from "./listbox-parts.tsx"

/**
 * A section's lead precedes its members even when only a member matched the query.
 */
export function comboboxSectionRows<T>({ lead, items }: ComboboxSection<T>): T[] {
  return lead === undefined ? items : [lead, ...items]
}

/**
 * Map every item in `items` to the index of its first occurrence, so selection checks avoid
 * repeated linear scans. Rebuilt per render because callers may mutate `items` in place.
 *
 * @param items The item list, in the order it will be rendered.
 * @returns Item to the index of its first occurrence in `items`.
 */
export function itemIndex<T>(items: readonly T[]): ReadonlyMap<T, number> {
  const positions = new Map<T, number>()
  for (const [index, item] of items.entries()) {
    if (!positions.has(item)) positions.set(item, index)
  }
  return positions
}

/**
 * Index of `value` in `items`, or `-1` when it is not one of them: what `items.indexOf(value)`
 * answers, without the scan. Guards `NaN`, which `Map` matches but `indexOf` does not.
 *
 * @param positions The item index from {@link itemIndex}.
 * @param value Selected item, or `null`/`undefined` for none.
 */
export function selectionIndex<T>(
  positions: ReadonlyMap<T, number>,
  value: T | null | undefined,
): number {
  if (value === null || value === undefined || Number.isNaN(value)) return -1
  return positions.get(value) ?? -1
}

/** Props for {@link ComboboxListboxItems}. */
export interface ComboboxListboxItemsProps<T> {
  id: string
  optionId: (index: number) => string
  sections: readonly ComboboxSection<T>[]
  positions: ReadonlyMap<T, number>
  selectedIndex: number
  active: number
  creates: boolean
  creating: boolean
  createLabel: string
  getText: (item: T) => string
  isDisabled: (item: T) => boolean
  renderOption?: (item: T, state: { selected: boolean; active: boolean }) => ComponentChildren
  onSelect: (item: T) => void
  onCreate: () => void
}

/**
 * Renders the open `Combobox` popup's grouped option rows and optional trailing Create row.
 */
export function ComboboxListboxItems<T>({
  id,
  optionId,
  sections,
  positions,
  selectedIndex,
  active,
  creates,
  creating,
  createLabel,
  getText,
  isDisabled,
  renderOption,
  onSelect,
  onCreate,
}: ComboboxListboxItemsProps<T>): JSX.Element {
  const CreateIcon = creating ? IconSpinner : IconPlus
  let cursor = 0

  const renderRow = (item: T, index: number, look: { lead: boolean; indent: boolean }) => {
    // A lookup, not a scan: reading `items` per row is what made this loop quadratic.
    const selected = positions.get(item) === selectedIndex
    const isActive = index === active
    const disabled = isDisabled(item)
    return (
      <li
        key={`${index}-${getText(item)}`}
        id={optionId(index)}
        role="option"
        aria-selected={selected}
        aria-disabled={disabled || undefined}
        data-active={isActive || undefined}
        class={listboxOptionClass({ active: isActive, selected, disabled, ...look })}
        onMouseDown={(event) => event.preventDefault()}
        // No pointer handler moves the highlight. `aria-activedescendant` is where a screen
        // reader is reading, and writing it from a `mouseenter` drags that reading around
        // with a pointer its user is not holding. The row under the pointer still lights up
        // — `hover:bg-hover` in the base classes does that, in CSS, announcing nothing.
        onClick={() => {
          if (!disabled) onSelect(item)
        }}
      >
        {renderOption ? renderOption(item, { selected, active: isActive }) : getText(item)}
      </li>
    )
  }

  const sectionNodes = sections.map((section, sectionIndex) => {
    const first = cursor
    const lead = section.lead
    const sectionItems = comboboxSectionRows(section)
    cursor += sectionItems.length
    const drawn = sectionItems.map((item, offset) =>
      renderRow(item, first + offset, {
        lead: lead !== undefined && offset === 0,
        indent: lead !== undefined && offset > 0,
      })
    )
    if (!section.group) return drawn
    const headingId = `${id}-group-${sectionIndex}`
    const hasTopDivider = sectionIndex > 0
    const hasBottomDivider = sections[sectionIndex + 1] !== undefined &&
      !sections[sectionIndex + 1].group
    return (
      // `role="none"` keeps the `<li>` out of the tree, so the listbox owns the group.
      <li
        key={`group-${section.group.id}`}
        role="none"
        class={join(
          hasTopDivider && "border-t",
          hasBottomDivider && "border-b",
          (hasTopDivider || hasBottomDivider) && "border-subtle",
        ) || undefined}
      >
        <ul
          role="group"
          aria-labelledby={lead === undefined ? headingId : optionId(first)}
        >
          {lead === undefined && (
            <li id={headingId} role="presentation" class={listboxHeadingClasses}>
              {section.group.label}
            </li>
          )}
          {drawn}
        </ul>
      </li>
    )
  })

  const createIndex = cursor
  return (
    <>
      {sectionNodes}
      {creates && (
        <li
          key="create"
          id={optionId(createIndex)}
          role="option"
          aria-selected={false}
          aria-disabled={creating || undefined}
          aria-busy={creating || undefined}
          data-active={active === createIndex || undefined}
          class={listboxOptionClass({
            active: active === createIndex,
            selected: false,
            disabled: creating,
          })}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onCreate}
        >
          <CreateIcon class="size-4 shrink-0 text-muted" />
          <span class="min-w-0">{createLabel}</span>
        </li>
      )}
    </>
  )
}
