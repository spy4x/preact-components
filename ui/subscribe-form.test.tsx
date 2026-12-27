import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { render } from "preact-render-to-string"
import { I18nContext } from "./i18n.tsx"
import ar from "./i18n/ar.ts"
import de from "./i18n/de.ts"
import en from "./i18n/en.ts"
import {
  SUBSCRIBE_FORM_LABELS,
  SubscribeForm,
  type SubscribeFormProps,
  subscribeResult,
} from "./subscribe-form.tsx"

const GERMAN = createTranslator({ language: "de", catalogs: [{ source: en, translation: de }] })
const ARABIC = createTranslator({ language: "ar", catalogs: [{ source: en, translation: ar }] })

const html = (props: Partial<SubscribeFormProps> = {}) =>
  render(<SubscribeForm id="news" action="/subscribe" {...props} />)

/** The opening tag of the email input. */
const inputTag = (markup: string) => markup.match(/<input[^>]*name="email"[^>]*>/)?.[0] ?? ""

describe("SubscribeForm", () => {
  it("posts to action by POST and sets the email input up for an address", () => {
    const markup = html()
    expect(markup).toContain('action="/subscribe"')
    expect(markup).toContain('method="post"')
    const input = inputTag(markup)
    for (
      const attribute of [
        'type="email"',
        'id="news"',
        'autocomplete="email"',
        'inputmode="email"',
        'autocapitalize="off"',
        'spellcheck="false"',
        "required",
      ]
    ) expect(input).toContain(attribute)
    expect(input).not.toContain("aria-invalid")
    expect(input).not.toContain("autofocus")
    expect(markup).toContain(`>${SUBSCRIBE_FORM_LABELS.submit}</button>`)
  })

  it("ties a server-rendered invalid result to the field, focuses it and keeps the address", () => {
    for (const layout of ["inline", "stacked"] as const) {
      const markup = html({ status: "invalid", email: "ana@example", layout })
      const input = inputTag(markup)
      expect(input).toContain('aria-invalid="true"')
      expect(input).toContain('aria-describedby="news-error"')
      expect(input).toContain("autofocus")
      expect(input).toContain('value="ana@example"')
      expect(markup).toContain(`<p id="news-error"`)
      expect(markup).toContain(SUBSCRIBE_FORM_LABELS.invalid)
    }
  })

  it("shows the server's own message for an invalid address", () => {
    expect(html({ status: "invalid", error: "Not that one." })).toContain("Not that one.")
  })

  it("keeps the error under the whole inline row, so the button stays beside the input", () => {
    const markup = html({ status: "invalid" })
    const row = markup.indexOf("sm:flex-row")
    const button = markup.indexOf("</button>")
    expect(row).toBeGreaterThan(-1)
    expect(markup.indexOf('id="news-error"')).toBeGreaterThan(button)
  })

  it("shows no required asterisk on the one field, in either layout", () => {
    for (const layout of ["inline", "stacked"] as const) {
      expect(html({ layout })).not.toContain(">*</span>")
    }
  })

  it("stacks the field and a full-width button in the stacked layout", () => {
    const markup = html({ layout: "stacked" })
    expect(markup).not.toContain("sm:flex-row")
    expect(markup).not.toContain("sm:w-auto")
  })

  it("disables the fields, names the button Subscribing and keeps the status line for screen readers while sending", () => {
    const markup = html({ status: "sending" })
    expect(markup).toMatch(/<fieldset[^>]*disabled/)
    expect(markup).toContain(`>${SUBSCRIBE_FORM_LABELS.sending}</button>`)
    expect(markup).toMatch(/<form [^>]*class="[^"]*\[&amp;>\[role=status\]\]:sr-only/)
    expect(html()).not.toContain("[role=status]]:sr-only")
  })

  it("replaces the form with the sent message, naming the address, and a reset link", () => {
    const markup = html({ status: "sent", email: "ana@example.com" })
    expect(markup).not.toContain('name="email"')
    expect(markup).toContain(SUBSCRIBE_FORM_LABELS.sentTitle)
    expect(markup).toContain('<bdi class="font-medium text-foreground">ana@example.com</bdi>')
    // A bare `href` is `href=""`: the link reloads this page, which brings the idle form back.
    expect(markup).toMatch(/<a href(="")? [^>]*>Use a different email<\/a>/)
  })

  it("says a link was sent without naming an address it does not know", () => {
    expect(html({ status: "sent" })).toContain("We sent you a link. Open it to confirm.")
  })

  it("shows the already-subscribed message for already", () => {
    const markup = html({ status: "already", email: "ana@example.com" })
    expect(markup).toContain(SUBSCRIBE_FORM_LABELS.alreadyTitle)
    expect(markup).not.toContain(SUBSCRIBE_FORM_LABELS.sentTitle)
  })

  it("keeps the address and shows a server-rendered failure above the form, focused", () => {
    for (const props of [{}, { onSubmit: () => Promise.resolve({ status: "sent" as const }) }]) {
      const markup = html({ status: "failed", email: "ana@example.com", ...props })
      expect(inputTag(markup)).toContain('value="ana@example.com"')
      expect(inputTag(markup)).not.toContain("autofocus")
      expect(markup).not.toMatch(/<fieldset[^>]*disabled/)
      expect(markup.split(SUBSCRIBE_FORM_LABELS.failed).length).toBe(2)
      expect(markup.indexOf(SUBSCRIBE_FORM_LABELS.failed)).toBeLessThan(markup.indexOf("<input"))
      expect(markup).toMatch(
        new RegExp(`<p [^>]*tabindex="-1"[^>]*autofocus[^>]*>${SUBSCRIBE_FORM_LABELS.failed}</p>`),
      )
      expect(markup).toMatch(/<[^>]*role="status"[^>]*><\/[a-z]+>/)
    }
  })

  it("shows no failure message above the form for invalid and idle", () => {
    for (const status of ["invalid", "idle"] as const) {
      const markup = html({ status })
      expect(markup).not.toContain(SUBSCRIBE_FORM_LABELS.failed)
      expect(markup).not.toMatch(/<p [^>]*autofocus/)
    }
  })

  it("links the privacy policy only when given one, and lets consent replace the line", () => {
    expect(html()).not.toContain(SUBSCRIBE_FORM_LABELS.privacy)
    expect(html({ privacyHref: "/privacy" })).toMatch(
      /<a href="\/privacy"[^>]*>Privacy policy<\/a>/,
    )
    const own = html({ consent: <p>Mine.</p> })
    expect(own).toContain("<p>Mine.</p>")
    expect(own).not.toContain(SUBSCRIBE_FORM_LABELS.consent)
  })

  it("renders the honeypot field", () => {
    expect(html()).toContain(`name="${HONEYPOT_FIELD_NAME}"`)
  })

  it("takes the sent and already lines from the catalog, with and without the address in bold", () => {
    const german = (props: Partial<SubscribeFormProps>) =>
      render(
        <I18nContext.Provider value={GERMAN}>
          <SubscribeForm id="news" action="/subscribe" {...props} />
        </I18nContext.Provider>,
      )
    expect(german({ status: "sent", email: "ana@example.com" })).toContain(
      'Wir haben einen Link an <bdi class="font-medium text-foreground">ana@example.com</bdi> geschickt.',
    )
    expect(german({ status: "sent" })).toContain(de["SubscribeForm.sentBodyWithoutEmail"])
    expect(german({ status: "already", email: "ana@example.com" })).toContain(
      'Updates gehen bereits an <bdi class="font-medium text-foreground">ana@example.com</bdi>.',
    )
    expect(german({ status: "already" })).toContain(de["SubscribeForm.alreadyBodyWithoutEmail"])
  })

  it("sets the address in bold once in Arabic, where the translator isolates it already", () => {
    const markup = render(
      <I18nContext.Provider value={ARABIC}>
        <SubscribeForm id="news" action="/subscribe" status="sent" email="ana@example.com" />
      </I18nContext.Provider>,
    )
    expect(markup).toContain(
      `أرسلنا رابطًا إلى <bdi class="font-medium text-foreground">ana@example.com</bdi>. افتحه`,
    )
  })

  it("keeps the English lines in step with the English catalog", () => {
    const { sentBody, alreadyBody } = SUBSCRIBE_FORM_LABELS
    expect(sentBody("ana@example.com")).toBe(
      en["SubscribeForm.sentBodyWithEmail"].replace("{email}", "ana@example.com"),
    )
    expect(sentBody()).toBe(en["SubscribeForm.sentBodyWithoutEmail"])
    expect(alreadyBody("ana@example.com")).toBe(
      en["SubscribeForm.alreadyBodyWithEmail"].replace("{email}", "ana@example.com"),
    )
    expect(alreadyBody()).toBe(en["SubscribeForm.alreadyBodyWithoutEmail"])
  })

  it("lets a caller's sentBody win over the catalog", () => {
    const markup = render(
      <I18nContext.Provider value={GERMAN}>
        <SubscribeForm
          id="news"
          action="/subscribe"
          status="sent"
          email="ana@example.com"
          labels={{ sentBody: (email) => `Mine for ${email}.` }}
        />
      </I18nContext.Provider>,
    )
    expect(markup).toContain("Mine for ")
    expect(markup).not.toContain("Wir haben einen Link")
  })

  it("takes every word from labels", () => {
    const markup = html({ labels: { email: "E-Mail", submit: "Abonnieren" } })
    expect(markup).toContain(">E-Mail</label>")
    expect(markup).toContain(">Abonnieren</button>")
  })
})

describe("subscribeResult", () => {
  const form = (honeypot = "") => {
    const data = new FormData()
    data.set("email", "ana@example.com")
    data.set(HONEYPOT_FIELD_NAME, honeypot)
    return data
  }
  const quiet = async (run: () => Promise<unknown>) => {
    const report = globalThis.reportError
    globalThis.reportError = () => {}
    try {
      return await run()
    } finally {
      globalThis.reportError = report
    }
  }

  it("answers sent for a filled honeypot without calling onSubmit", async () => {
    let calls = 0
    const result = await subscribeResult(form("bot"), () => {
      calls++
      return Promise.resolve({ status: "failed" })
    })
    expect(result).toEqual({ status: "sent" })
    expect(calls).toBe(0)
  })

  it("passes on what onSubmit resolved to", async () => {
    const result = await subscribeResult(
      form(),
      () => Promise.resolve({ status: "invalid", error: "No." }),
    )
    expect(result).toEqual({ status: "invalid", error: "No." })
  })

  it("answers failed for a rejected promise, a thrown error and a result with no status", async () => {
    const rejects = () => Promise.reject(new Error("down"))
    const throws = () => {
      throw new Error("down")
    }
    const empty = () => Promise.resolve(undefined as never)
    for (const onSubmit of [rejects, throws, empty]) {
      expect(await quiet(() => subscribeResult(form(), onSubmit))).toEqual({ status: "failed" })
    }
  })
})
