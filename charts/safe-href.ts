/** Schemes a chart may link to; a relative URL resolves against an `https:` base. */
const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"])

/**
 * Whether `href` is a relative URL, a `#fragment`, or an `http:`, `https:` or `mailto:` URL, so a
 * chart can put it into a link. Any other scheme, such as `javascript:` or `data:`, an empty value
 * and a value that does not parse are refused, and the chart draws that item without a link.
 */
export function isSafeHref(href: string | undefined): href is string {
  if (!href) return false
  try {
    return SAFE_PROTOCOLS.has(new URL(href, "https://example.invalid").protocol)
  } catch {
    return false
  }
}
