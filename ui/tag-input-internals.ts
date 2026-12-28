/**
 * Small pure decisions behind `TagInput`: whether a required field is empty, whether focus left the
 * whole control, what blur should do with a draft, and how an uncommitted draft splits into tags.
 * Apart from the component so they can be tested without a browser. Not an entry point of the
 * package: an app imports `./tag-input.tsx` alone.
 *
 * @module
 */

/**
 * Whether a required `TagInput` has nothing to submit: no committed tags and no non-empty tags in
 * the draft (including comma-only text such as `","`).
 *
 * Non-blank draft text counts as present because blur and form submit commit it as a tag, so the
 * browser must not refuse a submit with "Add at least one tag" while a tag is typed in the field.
 *
 * @param required Whether the field requires at least one tag.
 * @param tagCount How many tags are already committed.
 * @param draft The text currently in the input.
 */
export function isTagInputMissing(required: boolean, tagCount: number, draft: string): boolean {
  return required && tagCount === 0 && draftToTags(draft).length === 0
}

/**
 * Whether a focus change leaves the whole `TagInput` control rather than moving inside it.
 *
 * A `relatedTarget` of `null` counts as leaving (clicking unfocusable space outside the control;
 * clicking a suggestion option prevents default on `mousedown`, so `blur` does not fire). Focus
 * moving to a chip's remove button stays inside `root`, so it closes the list without committing
 * the draft.
 *
 * @param root The control's root element, or `null` before mount.
 * @param relatedTarget The focus destination, or `null` for nowhere.
 */
export function leavesTagInput(
  root: Pick<Node, "contains"> | null,
  relatedTarget: Node | null,
): boolean {
  return relatedTarget === null || (root !== null && !root.contains(relatedTarget))
}

/** What `onBlur` should do with uncommitted draft text. */
export type BlurDraftAction = "commit" | "defer" | "none"

/**
 * Decide whether `onBlur` commits the draft immediately, defers it until after a pointer press
 * finishes, or skips committing altogether.
 *
 * A window blur (Alt+Tab) leaves `document.activeElement` on the input itself, so it skips
 * committing to avoid turning a half-typed word into a tag. A blur caused by pressing a pointer
 * button outside the control defers committing until after `click`: committing synchronously
 * between `mousedown` and `mouseup` can wrap the chips onto a new row and shift a submit button
 * out from under the pointer.
 *
 * @param leavesControl Whether focus moved outside the control (or to `null`).
 * @param isWindowBlur Whether `document.activeElement === event.currentTarget`.
 * @param pointerDown Whether a pointer button is currently pressed.
 */
export function blurDraftAction(
  leavesControl: boolean,
  isWindowBlur: boolean,
  pointerDown: boolean,
): BlurDraftAction {
  if (!leavesControl || isWindowBlur) return "none"
  return pointerDown ? "defer" : "commit"
}

/**
 * Split an uncommitted draft into trimmed, non-empty tags so blur and submit handle both a plain
 * word (`"urgent"`) and pre-hydrated comma-separated text (`"a, b"`).
 *
 * @param draft The text currently in the input.
 */
export function draftToTags(draft: string): string[] {
  return draft.split(",").map((part) => part.trim()).filter((part) => part !== "")
}
