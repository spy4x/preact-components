import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { KeyTooltip } from "./key-tooltip.tsx"

/** The text the tooltip of `keys` shows on one platform. */
function shown(keys: string, apple: boolean): string | undefined {
  const html = render(
    <KeyTooltip keys={keys} apple={apple}>
      <button type="button">Save</button>
    </KeyTooltip>,
  )
  return /data-hotkey-hint[^>]*>([^<]*)</.exec(html)?.[1]
}

describe("KeyTooltip", () => {
  it("writes the key faces the Apple way and elsewhere", () => {
    expect(shown("mod+s", true)).toBe("⌘S")
    expect(shown("mod+s", false)).toBe("Ctrl+S")
  })

  it("reads a sequence as its presses with then between them", () => {
    expect(shown("g p", false)).toBe("G then P")
  })
})
