// Not exported from the package: `Prose` writes its copy button's icons as an HTML string with it,
// so an app that bundles `Prose` for the browser does not carry `preact-render-to-string` (#1174).
import type { ComponentChildren, VNode } from "preact"

/** `text` escaped for an HTML text node or a double-quoted attribute. */
function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(
    /"/g,
    "&quot;",
  )
}

/**
 * The HTML of a tree of plain elements, such as an icon's `<svg>`, written as
 * `preact-render-to-string` writes it: every element closed explicitly, null, undefined and false
 * attributes and children left out, text and attribute values escaped.
 *
 * @param node An element, text, nothing, or an array of them.
 * @returns The HTML.
 * @throws When the tree holds a component, which this does not call.
 */
export function elementMarkup(node: ComponentChildren): string {
  if (node === null || node === undefined || typeof node === "boolean") return ""
  if (typeof node !== "object") return escape(String(node))
  if (Array.isArray(node)) return node.map(elementMarkup).join("")
  const { type, props } = node as VNode<{ children?: ComponentChildren }>
  if (typeof type !== "string") {
    throw new Error("elementMarkup writes plain elements only, not components")
  }
  const { children, ...attributes } = props
  let tag = `<${type}`
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== null && value !== undefined && value !== false) {
      tag += ` ${name}="${escape(String(value))}"`
    }
  }
  return `${tag}>${elementMarkup(children)}</${type}>`
}
