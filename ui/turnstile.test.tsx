import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { Turnstile, turnstileField } from "./turnstile.tsx"

const TEST_SITE_KEY = "1x00000000000000000000AA"

/** Renders a field that must exist; `turnstileField` returns `null` only for an empty key. */
function field(...args: Parameters<typeof turnstileField>): string {
  const node = turnstileField(...args)
  if (node === null) throw new Error(`turnstileField returned null for site key "${args[0]}"`)
  return render(node)
}

describe("Turnstile", () => {
  it("renders nothing without a site key, so an app with no keys works as before", () => {
    expect(render(<Turnstile />)).toBe("")
    expect(render(<Turnstile siteKey="" />)).toBe("")
  })

  it("renders a group named in English by default, with no script in the markup", () => {
    const html = render(<Turnstile siteKey={TEST_SITE_KEY} />)

    expect(html).toContain('role="group"')
    expect(html).toContain('aria-label="Bot check"')
    expect(html).not.toContain("<script")
  })

  it("takes its accessible name from the label prop", () => {
    expect(render(<Turnstile siteKey={TEST_SITE_KEY} label="Human check" />))
      .toContain('aria-label="Human check"')
  })

  it("reserves the widget's height before Cloudflare draws it, so the form does not jump", () => {
    expect(render(<Turnstile siteKey={TEST_SITE_KEY} />))
      .toMatch(/role="group"[^>]*><div class="min-h-\[65px\]"><\/div>/)
  })

  it("shows the page's error in the alert after the widget, which stays empty without one", () => {
    const html = render(<Turnstile siteKey={TEST_SITE_KEY} error="Confirm you are a person" />)

    expect(html).toMatch(/role="group"[^>]*>.*<\/div><p role="alert"[^>]*>Confirm you are a/)
    expect(render(<Turnstile siteKey={TEST_SITE_KEY} />)).toMatch(/<p role="alert"[^>]*><\/p>/)
  })
})

describe("turnstileField", () => {
  it("returns null for an empty site key", () => {
    expect(turnstileField("")).toBeNull()
  })

  it("renders a labelled cf-turnstile box with its options and one implicit script tag", () => {
    const html = field(TEST_SITE_KEY, { theme: "dark", language: "de", label: "Bot-Check" })

    expect(html).toContain('role="group"')
    expect(html).toContain('aria-label="Bot-Check"')
    expect(html).toContain("cf-turnstile ")
    expect(html).toContain(`data-sitekey="${TEST_SITE_KEY}"`)
    expect(html).toContain('data-theme="dark"')
    expect(html).toContain('data-language="de"')
    expect(html).toContain('data-size="flexible"')
    expect(html.match(/<script /g)?.length).toBe(1)
    expect(html).toContain('src="https://challenges.cloudflare.com/turnstile/v0/api.js"')
    expect(html).not.toContain("render=explicit")
  })

  it("defaults to the automatic theme and language and an English label", () => {
    const html = field(TEST_SITE_KEY)

    expect(html).toContain('data-theme="auto"')
    expect(html).toContain('data-language="auto"')
    expect(html).toContain('aria-label="Bot check"')
  })

  it("names the form in data-action only when given one, for the server to compare", () => {
    expect(field(TEST_SITE_KEY, { action: "subscribe" })).toContain('data-action="subscribe"')
    expect(field(TEST_SITE_KEY)).not.toContain("data-action")
  })

  it("sets data-callback on the cf-turnstile box when given a callback name", () => {
    expect(field(TEST_SITE_KEY, { callback: "onBotCheck" })).toMatch(
      /class="peer cf-turnstile[^"]*"[^>]*data-callback="onBotCheck"/,
    )
  })

  it("omits data-callback when callback is omitted or empty", () => {
    expect(field(TEST_SITE_KEY)).not.toContain("data-callback")
    expect(field(TEST_SITE_KEY, { callback: "" })).not.toContain("data-callback")
  })

  it("escapes a callback name into the attribute instead of breaking out of it", () => {
    const html = field(TEST_SITE_KEY, { callback: `"><script>alert(1)</script>` })

    expect(html.match(/<script/g)?.length).toBe(1)
    expect(html).toContain(`data-callback="&quot;>&lt;script>alert(1)&lt;/script>"`)
  })

  it("returns null for an empty site key even when a callback is given", () => {
    expect(turnstileField("", { callback: "onBotCheck" })).toBeNull()
  })

  it("shows the page's error in the alert after the box, which stays empty without one", () => {
    const html = field(TEST_SITE_KEY, { error: "Confirm you are a person" })

    expect(html).toMatch(
      /class="peer cf-turnstile[^>]*><\/div><p role="alert"[^>]*>Confirm you are/,
    )
    expect(field(TEST_SITE_KEY)).toMatch(/<p role="alert"[^>]*><\/p>/)
  })

  it("reserves the widget's height before Cloudflare's script draws it", () => {
    expect(field(TEST_SITE_KEY)).toContain('class="peer cf-turnstile min-h-[65px]"')
  })

  it("renders no whitespace in the box, so it is empty until Cloudflare fills it", () => {
    expect(field(TEST_SITE_KEY)).toMatch(/class="peer cf-turnstile[^>]*><\/div>/)
  })

  it("shows the load error over the empty box, only after a delay and never in the layout", () => {
    const html = field(TEST_SITE_KEY)

    expect(html).toMatch(
      /<p role="alert" class="absolute [^"]*\bhidden\b[^"]*\bpeer-empty:block\b[^"]*">The bot check did not load\. Reload the page to try again\.<\/p>/,
    )
    expect(html).toMatch(/\bstarting:invisible\b[^"]*\bdelay-5000\b/)
    expect(html).toContain('class="relative"')
  })

  it("shows the page's own load error text", () => {
    expect(field(TEST_SITE_KEY, { loadError: "Der Bot-Check wurde nicht geladen." })).toContain(
      ">Der Bot-Check wurde nicht geladen.</p>",
    )
  })

  it("escapes a site key into the attribute instead of breaking out of it", () => {
    const html = field(`"><script>alert(1)</script>`)

    expect(html.match(/<script/g)?.length).toBe(1)
  })
})
