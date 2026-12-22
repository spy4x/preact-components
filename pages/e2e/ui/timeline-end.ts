/** Run in the page so Playwright can wait for the same end state as the live timeline. */
export function observeTimelineEnd(box: {
  querySelector(selector: string): Element | null
  dataset: DOMStringMap
}): void {
  const end = box.querySelector("[data-timeline-end]")
  if (!end) throw new Error("the live timeline has no end marker")
  new IntersectionObserver((entries) => {
    // A batch can start hidden and end visible with no further notification.
    const entry = entries[entries.length - 1]
    box.dataset.e2eEnd = entry.isIntersecting ? "in" : "out"
  }).observe(end)
}
