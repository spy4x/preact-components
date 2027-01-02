import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { DecisionCard, type DecisionCardOption, type DecisionCardProps } from "./decision-card.tsx"

const OPTIONS: DecisionCardOption[] = [
  { id: "wait", label: "Wait a week" },
  { id: "ship", label: "Ship it now", description: "The fix goes out today.", recommended: true },
  { id: "drop", label: "Drop it" },
]

/** Renders a decision with the three options above, plus whatever `props` add or replace. */
function decision(props: Partial<DecisionCardProps> = {}): string {
  return render(
    <DecisionCard title="Ship the fix?" options={OPTIONS} onChoose={() => {}} {...props} />,
  )
}

/** Every `<button …>` opening tag, in document order. */
function buttonTags(html: string): string[] {
  return html.match(/<button[^>]*>/g) ?? []
}

/** The option buttons: the ones inside the options group, which holds no `<div>` of its own. */
function optionTags(html: string): string[] {
  const start = html.indexOf(`role="group" aria-labelledby=`)
  return buttonTags(html.slice(start, html.indexOf("</div>", start)))
}

/** The `class` attribute of an opening tag. */
function classOf(tag: string): string {
  return tag.match(/class="([^"]*)"/)?.[1] ?? ""
}

describe("DecisionCard", () => {
  it("draws the recommended option first, with the word Recommended in its text", () => {
    const html = decision()
    const ship = html.indexOf("Ship it now")
    expect(ship).toBeGreaterThan(-1)
    expect(ship).toBeLessThan(html.indexOf("Wait a week"))
    expect(html.indexOf("Wait a week")).toBeLessThan(html.indexOf("Drop it"))
    const recommended = html.indexOf(">Recommended<")
    expect(recommended).toBeGreaterThan(ship)
    expect(recommended).toBeLessThan(html.indexOf("Wait a week"))
  })

  it("gives every option the same classes and preselects none", () => {
    const tags = optionTags(decision())
    expect(tags.length).toBe(3)
    for (const tag of tags) {
      expect(classOf(tag)).toBe(classOf(tags[0]))
      expect(tag).not.toMatch(/\s(aria-pressed|aria-checked|aria-current|autofocus)[=\s>]/)
    }
  })

  it("numbers the first nine options 1 to 9 and gives a tenth no key", () => {
    const ten = Array.from({ length: 10 }, (_, index) => ({
      id: `o${index}`,
      label: `Option ${index}`,
    }))
    const html = decision({ options: ten })
    const tags = optionTags(html)
    expect(tags.length).toBe(10)
    tags.slice(0, 9).forEach((tag, index) => {
      expect(tag).toContain(`aria-keyshortcuts="${index + 1}"`)
    })
    expect(tags[9]).not.toContain("aria-keyshortcuts")
    expect([...html.matchAll(/data-hotkey-hint[^>]*>([^<]+)/g)].map((m) => m[1]))
      .toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "N"])
  })

  it("keeps shortcuts on the buttons and draws their hints only in tooltips", () => {
    const html = decision({ onDone: () => {} })
    expect(html).not.toContain("<kbd")
    expect(buttonTags(html).map((tag) => tag.match(/aria-keyshortcuts="([^"]+)"/)?.[1]))
      .toEqual(["1", "2", "3", "N", "E"])
    expect(html).toMatch(
      /Mark done<\/button><span[^>]*role="tooltip"[^>]*><span[^>]*><span[^>]*>E</,
    )
  })

  it("binds no key with hotkeys off", () => {
    const html = decision({ hotkeys: false, onDone: () => {} })
    expect(html).not.toContain("aria-keyshortcuts")
    expect(html).not.toContain('role="tooltip"')
    expect(html).not.toContain("data-hotkey-hint")
  })

  it("renders the context as text, never as HTML", () => {
    const html = decision({ context: `<b>bold</b> & <script>alert(1)</script>` })
    expect(html).not.toContain("<b>")
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;b>bold&lt;/b> &amp; &lt;script>")
  })

  it("folds a context past 6 lines behind More", () => {
    const html = decision({ context: "1\n2\n3\n4\n5\n6\n7" })
    expect(html).toMatch(/<p[^>]*data-folded[^>]*class="[^"]*line-clamp-6/)
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-controls="[^"]+-context"/)
    expect(html).toContain(">More<svg")
  })

  it("shows no More toggle for a context of 6 lines", () => {
    const html = decision({ context: "1\n2\n3\n4\n5\n6" })
    expect(html).not.toContain(">More<svg")
    expect(html).not.toContain("aria-controls")
  })

  it("keeps the note behind a closed disclosure on a decision", () => {
    const html = decision({ onSend: () => {} })
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Add a note or your own answer/)
    expect(html).not.toContain("<textarea")
    expect(html).not.toContain("Send own answer")
  })

  it("treats an empty defaultNote the same as omitting it", () => {
    const html = decision({ defaultNote: "", onSend: () => {} })
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Add a note or your own answer/)
    expect(html).not.toContain("<textarea")
    const todo = render(<DecisionCard title="Renew the domain" defaultNote="" onDone={() => {}} />)
    expect(todo).toMatch(/aria-expanded="false"[^>]*>Add a note/)
    expect(todo).not.toContain("<textarea")
    const question = render(
      <DecisionCard title="Which region?" defaultNote="" onSend={() => {}} />,
    )
    expect(question).toMatch(/<textarea[^>]*><\/textarea>/)
    expect(question).toMatch(/<button[^>]*\sdisabled(?:=""|\s|>)[^>]*>Send answer/)
  })

  it("opens a non-empty defaultNote with its untrimmed text and passes the trimmed note to notice", () => {
    const seen: string[] = []
    const notice = (note: string) => {
      seen.push(note)
      return note === "" ? "Empty." : `Saved: ${note}`
    }
    const withSend = decision({ defaultNote: "  keep me  ", onSend: () => {}, notice })
    expect(withSend).toMatch(
      /<button[^>]*aria-expanded="true"[^>]*aria-controls="[^"]+-note"[^>]*>Add a note or your own answer/,
    )
    expect(withSend).toMatch(/<textarea[^>]*id="[^"]+-note"[^>]*> {2}keep me {2}<\/textarea>/)
    expect(withSend).not.toMatch(/<button[^>]*\sdisabled(?:=""|\s|>)[^>]*>Send own answer/)
    expect(withSend).toContain("Send own answer")
    expect(withSend).toContain("Saved: keep me")

    const withoutSend = decision({ defaultNote: "  keep me  ", notice })
    expect(withoutSend).toMatch(/<textarea[^>]*> {2}keep me {2}<\/textarea>/)
    expect(withoutSend).toContain("Saved: keep me")

    const todo = render(
      <DecisionCard
        title="Renew the domain"
        defaultNote="  keep me  "
        onDone={() => {}}
        notice={notice}
      />,
    )
    expect(todo).toMatch(/aria-expanded="true"[^>]*>Add a note/)
    expect(todo).toMatch(/<textarea[^>]*> {2}keep me {2}<\/textarea>/)
    expect(todo).toContain("Saved: keep me")

    const question = render(
      <DecisionCard
        title="Which region?"
        defaultNote="  keep me  "
        onSend={() => {}}
        notice={notice}
      />,
    )
    expect(question).toMatch(/<textarea[^>]*> {2}keep me {2}<\/textarea>/)
    expect(question).not.toMatch(/<button[^>]*\sdisabled(?:=""|\s|>)[^>]*>Send answer/)
    expect(question).toContain("Saved: keep me")

    expect(seen).toEqual(["keep me", "keep me", "keep me", "keep me"])
  })

  it("opens a whitespace-only defaultNote while keeping send disabled and passing an empty note to notice", () => {
    const seen: string[] = []
    const notice = (note: string) => {
      seen.push(note)
      return "Empty."
    }
    const withOptions = decision({ defaultNote: "   ", onSend: () => {}, notice })
    expect(withOptions).toMatch(/aria-expanded="true"[^>]*>Add a note or your own answer/)
    expect(withOptions).toMatch(/<textarea[^>]*> {3}<\/textarea>/)
    expect(withOptions).toMatch(/<button[^>]*\sdisabled(?:=""|\s|>)[^>]*>Send own answer/)

    const question = render(
      <DecisionCard title="Which region?" defaultNote="   " onSend={() => {}} notice={notice} />,
    )
    expect(question).toMatch(/<textarea[^>]*> {3}<\/textarea>/)
    expect(question).toMatch(/<button[^>]*\sdisabled(?:=""|\s|>)[^>]*>Send answer/)

    expect(seen).toEqual(["", ""])
  })

  it("does not call onNote during initial render", () => {
    const calls: string[] = []
    const onNote = (text: string) => calls.push(text)
    decision({ onNote })
    decision({ defaultNote: "  keep me  ", onSend: () => {}, onNote })
    render(<DecisionCard title="Which region?" onSend={() => {}} onNote={onNote} />)
    expect(calls).toEqual([])
  })

  it("calls the disclosure Add a note on a decision without onSend", () => {
    expect(decision()).toMatch(/aria-expanded="false"[^>]*>Add a note<svg/)
  })

  it("shows the answer field open on a question without options", () => {
    const html = render(<DecisionCard title="Which region?" onSend={() => {}} />)
    expect(html).toMatch(/<label[^>]*for="([^"]+)-note"[^>]*>Your answer<\/label>/)
    expect(html).toMatch(/<textarea[^>]*id="[^"]+-note"/)
    expect(html).not.toContain("Add a note")
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Send answer/)
    expect(html).not.toContain(`role="group" aria-labelledby=`)
    // Disabled until text is typed, so no tooltip yet.
    expect(html).not.toContain('role="tooltip"')
  })

  it("announces the send key only once there is a note to send", () => {
    const send = (defaultNote: string) =>
      buttonTags(
        render(
          <DecisionCard title="Which region?" defaultNote={defaultNote} onSend={() => {}} />,
        ),
      )[0]
    expect(send("")).toMatch(/\sdisabled(=""|\s|>)/)
    expect(send("")).not.toContain("aria-keyshortcuts")
    expect(send("eu")).not.toMatch(/\sdisabled(=""|\s|>)/)
    expect(send("eu")).toContain('aria-keyshortcuts="Control+Enter"')
  })

  it("offers Mark done pressed with e, as the main action of a to-do", () => {
    const html = render(<DecisionCard title="Renew the domain" onDone={() => {}} />)
    const done = buttonTags(html).find((tag) => tag.includes(`aria-keyshortcuts="E"`))
    expect(done).toBeDefined()
    expect(classOf(done!)).toContain("bg-primary-fill")
    expect(html).toContain("Mark done")
    expect(html).toMatch(/aria-expanded="false"[^>]*>Add a note/)
  })

  it("disables every action while pending", () => {
    const html = decision({ pending: true, onDone: () => {} })
    const actions = buttonTags(html).filter((tag) => !tag.includes("aria-expanded"))
    expect(actions.length).toBe(4)
    for (const tag of actions) expect(tag).toMatch(/\sdisabled(=""|\s|>)/)
  })

  it("announces and hints no key on an answer disabled while pending", () => {
    const html = decision({ pending: true, onDone: () => {} })
    // Three options and Mark done announce nothing; the note toggle stays enabled and keeps N.
    expect(buttonTags(html).map((tag) => tag.match(/aria-keyshortcuts="([^"]+)"/)?.[1]))
      .toEqual([undefined, undefined, undefined, "N", undefined])
    expect(html.match(/role="tooltip"/g)?.length).toBe(1)
  })

  it("draws the question as a focusable h2 by default, and at the level asked", () => {
    expect(decision()).toMatch(
      /<h2[^>]*id="[^"]+-title"[^>]*tabindex="-1"[^>]*>Ship the fix\?<\/h2>/,
    )
    expect(decision({ headingLevel: 1 })).toMatch(/<h1[^>]*>Ship the fix\?<\/h1>/)
    expect(decision()).toMatch(/<section aria-labelledby="([^"]+)-title"/)
  })

  it("shows the kind, the position, the meta line and the notice it is given", () => {
    const html = decision({
      kind: "Decision",
      position: "Decision 1 of 36",
      meta: "Asked by the release agent",
      notice: "Kept here only.",
    })
    for (const text of ["Decision 1 of 36", "Asked by the release agent", "Kept here only."]) {
      expect(html).toContain(text)
    }
    expect(html).toMatch(/<span[^>]*>Decision<\/span>/)
  })

  it("describes every option and Mark done with the notice and leaves toggles alone", () => {
    const html = decision({
      context: "1\n2\n3\n4\n5\n6\n7",
      notice: "Kept here only.",
      onDone: () => {},
    })
    const id = html.match(/<p[^>]* id="([^"]+)"[^>]*>Kept here only\.<\/p>/)?.[1]
    expect(id).toBeDefined()
    const buttons = buttonTags(html)
    expect(buttons).toHaveLength(6)
    for (const tag of buttons) {
      if (tag.includes("aria-expanded")) expect(tag).not.toContain("aria-describedby")
      else expect(tag).toContain(`aria-describedby="${id}"`)
    }
  })

  it("calls a notice function with the empty note before anything is typed", () => {
    const notes: string[] = []
    const notice = (note: string) => {
      notes.push(note)
      return note === "" ? "Stays here." : "Files an issue."
    }
    const cards = [
      decision({ notice }),
      render(<DecisionCard title="Which region?" onSend={() => {}} notice={notice} />),
    ]
    for (const html of cards) {
      const id = html.match(/<p[^>]* id="([^"]+)"[^>]*>Stays here\.<\/p>/)?.[1]
      expect(id).toBeDefined()
      expect(buttonTags(html)[0]).toContain(`aria-describedby="${id}"`)
    }
    expect(notes).toEqual(["", ""])
  })

  it("describes a static zero but hides a zero returned by the notice function", () => {
    const html = decision({ notice: 0 })
    const id = html.match(/<p[^>]* id="([^"]+)"[^>]*>0<\/p>/)?.[1]
    expect(id).toBeDefined()
    expect(optionTags(html)[0]).toContain(`aria-describedby="${id}"`)
    expect(decision({ notice: () => 0 })).not.toContain("aria-describedby")
  })

  it("omits the notice and its references when missing or empty", () => {
    for (const empty of [undefined, null, false, ""]) {
      for (const notice of [empty, () => empty]) {
        const cards = [
          decision({ notice, onDone: () => {} }),
          render(<DecisionCard title="Which region?" onSend={() => {}} notice={notice} />),
        ]
        for (const html of cards) {
          expect(html).not.toContain("</p></section>")
          expect(html).not.toContain("aria-describedby")
        }
      }
    }
  })

  it("lets labels replace the English words", () => {
    const html = decision({
      context: "1\n2\n3\n4\n5\n6\n7",
      labels: { recommended: "Suggested", more: "Show all", addNote: "Note it" },
    })
    expect(html).toContain(">Suggested<")
    expect(html).toContain(">Show all<svg")
    expect(html).toContain(">Note it<")
  })

  it("throws for options without onChoose, and for a card with no action", () => {
    expect(() => render(<DecisionCard title="Ship?" options={OPTIONS} />)).toThrow("onChoose")
    expect(() => render(<DecisionCard title="Ship?" />)).toThrow("onSend")
  })

  it("places Add a note and Mark done on the first line for a top-actions to-do with kind and position", () => {
    const html = render(
      <DecisionCard
        title="Renew the domain"
        kind="To-do"
        position="Item 1 of 4"
        notice="Kept here only."
        actionsPlacement="top"
        onDone={() => {}}
      />,
    )
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"))
    const afterHeader = html.slice(html.indexOf("</header>"))
    const headingAt = header.indexOf("<h2")
    const toggleAt = header.indexOf(">Add a note<")
    const doneAt = header.indexOf(">Mark done<")
    const noticeId = html.match(/<p[^>]* id="([^"]+)"[^>]*>Kept here only\.<\/p>/)?.[1]

    expect(noticeId).toBeDefined()
    expect(toggleAt).toBeGreaterThan(-1)
    expect(doneAt).toBeGreaterThan(toggleAt)
    expect(doneAt).toBeLessThan(headingAt)
    expect(header).toContain("To-do")
    expect(header).toContain("Item 1 of 4")
    expect(header).toContain("ms-auto")
    expect(afterHeader).not.toContain("Add a note")
    expect(afterHeader).not.toContain("Mark done")
    expect(buttonTags(html)).toHaveLength(2)

    const [toggleTag, doneTag] = buttonTags(header)
    expect(classOf(toggleTag)).toContain("max-sm:min-h-11")
    expect(classOf(toggleTag)).not.toContain("-ms-3")
    expect(toggleTag).not.toContain("aria-describedby")
    expect(classOf(doneTag)).toContain("max-sm:min-h-11")
    expect(classOf(doneTag)).toContain("bg-primary-fill")
    expect(doneTag).toContain(`aria-describedby="${noticeId}"`)
    expect(doneTag).toContain(`aria-keyshortcuts="E"`)
  })

  it("renders a right-aligned top action row when kind and position are omitted", () => {
    const html = render(
      <DecisionCard title="Renew the domain" actionsPlacement="top" onDone={() => {}} />,
    )
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"))
    expect(header).toContain("ms-auto")
    expect(header.indexOf(">Mark done<")).toBeLessThan(header.indexOf("<h2"))
    expect(buttonTags(html)).toHaveLength(2)
  })

  it("keeps the opened note field below the context when actionsPlacement is top", () => {
    const html = render(
      <DecisionCard
        title="Renew the domain"
        context="Registrar details."
        defaultNote="  check invoice  "
        actionsPlacement="top"
        onDone={() => {}}
      />,
    )
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"))
    const afterHeader = html.slice(html.indexOf("</header>"))
    expect(header).toMatch(/aria-expanded="true"[^>]*>Add a note/)
    expect(header).toContain(">Mark done<")
    expect(header).not.toContain("<textarea")
    expect(afterHeader.indexOf("Registrar details.")).toBeLessThan(afterHeader.indexOf("<textarea"))
    expect(afterHeader).toMatch(/<textarea[^>]*> {2}check invoice {2}<\/textarea>/)
    expect(afterHeader).not.toContain("Add a note")
    expect(afterHeader).not.toContain("Mark done")
  })

  it("disables only Mark done in top placement while pending", () => {
    const html = render(
      <DecisionCard
        title="Renew the domain"
        actionsPlacement="top"
        pending
        onDone={() => {}}
      />,
    )
    const [toggleTag, doneTag] = buttonTags(html)
    expect(toggleTag).not.toMatch(/\sdisabled(=""|\s|>)/)
    expect(toggleTag).toContain(`aria-keyshortcuts="N"`)
    expect(doneTag).toMatch(/\sdisabled(=""|\s|>)/)
    expect(doneTag).not.toContain("aria-keyshortcuts")
  })

  it("keeps the bottom layout when actionsPlacement is top on a decision or question", () => {
    const withOptions = decision({ actionsPlacement: "top", onDone: () => {} })
    const optionsHeader = withOptions.slice(
      withOptions.indexOf("<header"),
      withOptions.indexOf("</header>"),
    )
    expect(optionsHeader).not.toContain("Mark done")
    expect(optionsHeader).not.toContain("Add a note")
    const optionsToggle = buttonTags(withOptions).find((tag) => tag.includes("aria-expanded"))
    expect(classOf(optionsToggle!)).toContain("-ms-3")

    const question = render(
      <DecisionCard
        title="Which region?"
        actionsPlacement="top"
        onSend={() => {}}
        onDone={() => {}}
      />,
    )
    const questionHeader = question.slice(
      question.indexOf("<header"),
      question.indexOf("</header>"),
    )
    expect(questionHeader).not.toContain("Mark done")
    expect(question.slice(question.indexOf("</header>"))).toContain(">Mark done<")
  })

  it("renders without disabling actions when guardMs is positive, zero or negative", () => {
    for (const guardMs of [undefined, -10, 0, 350]) {
      const html = render(
        <DecisionCard title="Renew the domain" guardMs={guardMs} onDone={() => {}} />,
      )
      for (const tag of buttonTags(html)) {
        expect(tag).not.toMatch(/\sdisabled(=""|\s|>)/)
      }
    }
  })
})
