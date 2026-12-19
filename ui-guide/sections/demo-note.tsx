import type { ComponentChildren } from "preact"

/** Props of {@link DemoNote}. */
export interface DemoNoteProps {
  children: ComponentChildren
  /** A `data-e2e` hook, for a readout a browser check reads. */
  e2e?: string
}

/**
 * A demo's small grey caption: what the example beside it shows, or a value a port received.
 *
 * @param props See {@link DemoNoteProps}.
 */
export function DemoNote({ children, e2e }: DemoNoteProps) {
  // `dir="auto"`: the guide's English caption keeps its own direction on a right-to-left page.
  return <p dir="auto" class="text-xs text-muted" data-e2e={e2e}>{children}</p>
}
