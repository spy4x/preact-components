import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { LookPicture, type LookPictureProps } from "./look-picture.tsx"

const PHOTO: LookPictureProps["photo"] = {
  alt: "A brown zip jacket, worn open",
  variants: [
    { url: "/p/zip-480.avif", width: 480, height: 640, type: "image/avif" },
    { url: "/p/zip-960.webp", width: 960, height: 1280, type: "image/webp" },
  ],
}

const VIEW_TRANSITION_CLASS =
  "[view-transition-name:attr(data-view-transition-name_type(&lt;custom-ident>),none)]"

describe("LookPicture", () => {
  it("sets a view transition name without an inline style attribute", () => {
    const html = render(<LookPicture photo={PHOTO} viewTransitionName="look-zip-brown" />)
    expect(html).not.toContain("style=")
    expect(html).toContain('data-view-transition-name="look-zip-brown"')
    expect(html).toContain(VIEW_TRANSITION_CLASS)
  })

  it("omits view transition attributes and class when the name is omitted or empty", () => {
    for (const viewTransitionName of [undefined, ""]) {
      const html = render(<LookPicture photo={PHOTO} viewTransitionName={viewTransitionName} />)
      expect(html).not.toContain("style=")
      expect(html).not.toContain("data-view-transition-name")
      expect(html).not.toContain("view-transition-name")
    }
  })
})
