import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { MailedCodeStep } from "./mailed-code-step.tsx"

const noop = () => {}

/** The step rendered to a string, with the given props over a minimal set. */
function html(props: Partial<Parameters<typeof MailedCodeStep>[0]> = {}): string {
  return render(
    <MailedCodeStep
      sentence="We sent a code to ana@example.com."
      onSubmit={noop}
      onResend={noop}
      onChangeEmail={noop}
      {...props}
    />,
  )
}

/** The code `<input>`'s opening tag, or `""`. */
function codeInput(markup: string): string {
  return markup.match(/<input[^>]*data-e2e="mailed-code-step-code"[^>]*>/)?.[0] ?? ""
}

describe("MailedCodeStep", () => {
  it("draws a code field that takes any characters and no length limit", () => {
    const input = codeInput(html())
    expect(input).toContain('autocomplete="one-time-code"')
    expect(input).toContain('autocapitalize="off"')
    expect(input).toContain('autocorrect="off"')
    expect(input).toContain('spellcheck="false"')
    expect(input).toContain('inputmode="text"')
    expect(input).toContain("font-mono")
    expect(input).toContain("text-lg")
    expect(input).not.toContain("maxlength")
  })

  it("posts its form, so the code never lands in the address bar before the script runs", () => {
    expect(html()).toMatch(/<form[^>]*method="post"/)
  })

  it("says how long the code works only when minutes is given, one minute in the singular", () => {
    expect(html()).not.toContain("The code works for")
    expect(html({ minutes: 15 })).toContain(
      "We sent a code to ana@example.com. The code works for 15 minutes.",
    )
    expect(html({ minutes: 1 })).toContain("The code works for 1 minute.")
  })

  const spam = "Not there? Check your spam folder."
  for (
    const [name, props, hint] of [
      ["by default", {}, spam],
      ["with partial labels", { labels: { title: "Look" } }, spam],
      ["with an override", { labels: { spam: "Check junk mail." } }, "Check junk mail."],
    ] as const
  ) {
    it(`describes the code field with the spam hint ${name}`, () => {
      const markup = html(props)
      const id = codeInput(markup).match(/aria-describedby="([^"]+)"/)?.[1]
      expect(markup).toMatch(new RegExp(`id="${id}"[^>]*>${RegExp.escape(hint)}<`))
      expect(markup.split(spam).length).toBe(hint === spam ? 2 : 1)
    })
  }

  it("omits the hint when spam is empty", () => {
    const markup = html({ labels: { spam: "" } })
    expect(codeInput(markup)).not.toContain("aria-describedby")
    expect(markup).not.toContain(spam)
  })

  it("shows the hint only once while counting down to a resend", () => {
    const markup = html({ readyAt: Date.now() + 60_000 })
    expect(markup.split(spam)).toHaveLength(2)
    expect(markup).toMatch(/>You can send it again in \d+ seconds\.</)
  })

  it("uses the caller's countdown while the spam hint is hidden", () => {
    const markup = html({
      readyAt: Date.now() + 60_000,
      labels: { spam: "", waiting: (seconds) => `Wait ${seconds}s.` },
    })
    expect(markup).toMatch(/>Wait \d+s\.</)
    expect(markup).not.toContain(spam)
  })

  it("describes a refused code with the error and hint and marks it invalid", () => {
    const markup = html({ error: "That code is wrong." })
    const input = codeInput(markup)
    expect(input).toContain('aria-invalid="true"')
    const ids = input.match(/aria-describedby="([^"]+)"/)?.[1].split(" ")
    expect(ids?.map((id) => markup.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))?.[1]))
      .toEqual(["That code is wrong.", spam])
  })

  it("orders the controls code, Continue, Send a new code, Use a different one", () => {
    const markup = html()
    const at = (text: string) => markup.indexOf(text)
    expect(at("mailed-code-step-code")).toBeGreaterThan(-1)
    expect(at("mailed-code-step-code")).toBeLessThan(at("mailed-code-step-submit"))
    expect(at("mailed-code-step-submit")).toBeLessThan(at("Send a new code"))
    expect(at("Send a new code")).toBeLessThan(at("mailed-code-step-change-email"))
  })

  it("draws the step in a card, with the change-email line centred under it", () => {
    const markup = html()
    const card = markup.match(/<div class="pc-card[^"]*"/)?.[0] ?? ""
    expect(card).not.toBe("")
    const cardAt = markup.indexOf(card)
    const lineAt = markup.indexOf('<p class="text-center')
    expect(lineAt).toBeGreaterThan(cardAt)
    // The line comes after the card closes: everything up to it is the card's own markup.
    const between = markup.slice(cardAt, lineAt)
    expect(between.split("<div").length).toBe(between.split("</div>").length)
    expect(markup.slice(lineAt)).toContain("mailed-code-step-change-email")
  })

  it("draws the heading at the level asked for, 2 by default", () => {
    expect(html()).toMatch(/<h2[^>]*>Check your inbox<\/h2>/)
    expect(html({ headingLevel: 1 })).toMatch(/<h1[^>]*>Check your inbox<\/h1>/)
  })

  it("takes every word from labels", () => {
    const markup = html({
      minutes: 2,
      labels: { title: "Look", submit: "Go", expires: (n) => `${n} min.` },
    })
    expect(markup).toContain(">Look<")
    expect(markup).toContain(">Go<")
    expect(markup).toContain("2 min.")
  })
})
