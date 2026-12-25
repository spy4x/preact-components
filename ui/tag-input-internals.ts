/**
 * Small pure decisions behind `TagInput`: whether a required field is empty, whether focus left the
 * whole control, and how an uncommitted draft splits into tags. Apart from the component so they
 * can be tested without a browser. Not an entry point of the package: an app imports
 * `./tag-input.tsx` alone.
 *
 * @module
 */

/**
 * Whether a required `TagInput` has nothing to submit: no committed tags and only blank draft text.
 *
 * Non-blank draft text counts as present because blur and form submit commit it as a tag, so the
 * browser must not refuse a submit with "Add at least one tag" while a tag is typed in the field.
 *
 * @param required Whether the field requires at least one tag.
 * @param tagCount How many tags are already committed.
 * @param draft The text currently in the input.
 */
export function isTagInputMissing(required: boolean, tagCount: number, draft: string): boolean {
  return required && tagCount === 0 && draft.trim() === ""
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

/**
 * Split an uncommitted draft into trimmed, non-empty tags so blur and submit handle both a plain
 * word (`"urgent"`) and pre-hydrated comma-separated text (`"a, b"`).
 *
 * @param draft The text currently in the input.
 */
export function draftToTags(draft: string): string[] {
  return draft.split(",").map((part) => part.trim()).filter((part) => part !== "")
}
