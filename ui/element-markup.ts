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
 * The HTML of an icon's `<svg>` tree, byte for byte what `preact-render-to-string` writes for the
 * icons of `@spy4x/preact-icons`: null, undefined and false attributes and children left out, text
 * and attribute values escaped. It is no general renderer. Unlike `preact-render-to-string`, it
 * writes a `true` attribute as `="true"`, escapes `>` in text, closes every element (so `<br>`
 * becomes `<br></br>`, two line breaks), and passes `className` and a `style` object through
 * unconverted.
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
