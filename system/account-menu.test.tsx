import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { options, type VNode } from "preact"
import { render } from "preact-render-to-string"
import { AccountMenu, type AccountMenuItem } from "./account-menu.tsx"

const user = { name: "Ada Lovelace", email: "ada@example.com" }

/**
 * Render the menu with a recording `navigate` port, then plainly left-click the `<a>` whose `href`
 * is `href`, on a page at `https://app.example.com/home`. A server render has no click, so the
 * handler is taken from the anchor's props as Preact creates it. Reports what `navigate` got and
 * whether the click cancelled the browser's own navigation.
 */
function clickLink(
  href: string,
  props: { items?: AccountMenuItem[]; signOut?: AccountMenuItem },
): { calls: string[]; cancelled: boolean } {
  const calls: string[] = []
  let handler: ((event: unknown) => void) | undefined
  const before = options.vnode
  options.vnode = (vnode: VNode) => {
    const given = vnode.props as { href?: string; onClick?: (event: unknown) => void }
    if (vnode.type === "a" && given.href === href) handler = given.onClick
    before?.(vnode)
  }
  try {
    render(<AccountMenu user={user} navigate={(to) => calls.push(to)} {...props} />)
  } finally {
    options.vnode = before
  }
  if (!handler) throw new Error(`the menu rendered no link to ${href}`)
  const event = {
    button: 0,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    preventDefault() {
      event.defaultPrevented = true
    },
  }
  const location = Object.getOwnPropertyDescriptor(globalThis, "location")
  Object.defineProperty(globalThis, "location", {
    value: new URL("https://app.example.com/home"),
    configurable: true,
  })
  try {
    handler(event)
  } finally {
    if (location) Object.defineProperty(globalThis, "location", location)
    else delete (globalThis as { location?: unknown }).location
  }
  return { calls, cancelled: event.defaultPrevented }
}

/** The trigger's opening tag, found by its `data-e2e`. */
function triggerTag(html: string, e2e = "account-menu-button"): string {
  return html.match(new RegExp(`<[a-z]+[^>]*data-e2e="${e2e}"[^>]*>`))?.[0] ?? ""
}

/** The trigger's markup up to its close, found by its `data-e2e`. */
function trigger(html: string, e2e = "account-menu-button"): string {
  const start = html.indexOf(`data-e2e="${e2e}"`)
  return html.slice(start, html.indexOf("</summary>", start))
}

describe("AccountMenu", () => {
  it("draws the full trigger with a decorative avatar, the name and the e-mail", () => {
    const html = render(<AccountMenu user={user} />)
    const content = trigger(html)
    expect(content).toContain(">Ada Lovelace<")
    expect(content).toContain(">ada@example.com<")
    expect(content).toMatch(/alt=""|aria-hidden="true"/)
  })

  it("lets the header's e-mail break only after the @ and before each dot, each part its own element, keeping its text", () => {
    /** The header's e-mail span for this address: its classes and its inner markup. */
    const header = (email: string) => {
      const html = render(<AccountMenu user={{ name: "Ada", email }} headerHref="/me" />)
      const start = html.indexOf('data-e2e="account-menu-header"')
      const span = html.slice(start).match(
        /<span class="([^"]*text-muted[^"]*)">((?:<span>[^<]*<\/span>|<wbr\/>)*)<\/span>/,
      )
      if (!span) throw new Error(`no e-mail in the header for ${email}`)
      return { classes: ` ${span[1]} `, inner: span[2] }
    }
    const long = header("alexandra.konstantinopoulou@customer-success.example.com")
    expect(long.inner).toBe(
      "<span>alexandra</span><wbr/><span>.konstantinopoulou@</span><wbr/>" +
        "<span>customer-success</span><wbr/><span>.example</span><wbr/><span>.com</span>",
    )
    expect(long.inner.replace(/<wbr\/>|<\/?span>/g, "")).toBe(
      "alexandra.konstantinopoulou@customer-success.example.com",
    )
    expect(long.classes).toContain(" break-words ")
    expect(long.classes).not.toContain("break-all")
    expect(header("ada@localhost").inner).toBe("<span>ada@</span><wbr/><span>localhost</span>")
    expect(header("ada.example").inner).toBe("<span>ada</span><wbr/><span>.example</span>")
    expect(header("ada").inner).toBe("<span>ada</span>")
  })

  it("keeps the trigger's e-mail on one line, truncated, with no break points", () => {
    const email = "alexandra.konstantinopoulou@customer-success.example.com"
    const content = trigger(render(<AccountMenu user={{ name: "Ada", email }} />))
    expect(content).toMatch(new RegExp(`<span class="[^"]*\\btruncate\\b[^"]*">${email}</span>`))
    expect(content).not.toContain("<wbr")
  })

  it("draws the avatar alone, named by the person, with display avatar", () => {
    const html = render(<AccountMenu user={user} display="avatar" />)
    const content = trigger(html)
    expect(content).not.toContain(">Ada Lovelace<")
    expect(content).not.toContain("ada@example.com")
    expect(content).toContain("Ada Lovelace")
  })

  it("names the trigger by labels.trigger when given", () => {
    const html = render(<AccountMenu user={user} labels={{ trigger: "Account: Ada" }} />)
    expect(html).toContain('aria-label="Account: Ada"')
  })

  it("lists the caller's items, then the theme choice, then sign out after a divider", () => {
    const html = render(
      <AccountMenu
        user={user}
        items={[{ label: "Profile", href: "/profile" }]}
        onThemeChange={() => undefined}
        signOut={{ label: "Sign out", action: "/sign-out" }}
      />,
    )
    const profile = html.indexOf(">Profile<")
    const theme = html.indexOf('data-e2e="account-menu-theme"')
    const separator = html.indexOf('role="separator"')
    const signOut = html.indexOf(">Sign out<")
    expect(profile).toBeGreaterThan(-1)
    expect(theme).toBeGreaterThan(profile)
    expect(separator).toBeGreaterThan(theme)
    expect(signOut).toBeGreaterThan(separator)
    expect(html).toMatch(/<form method="post" action="\/sign-out" role="none">/)
  })

  it("announces an item's keyshortcuts and shows the first at its right", () => {
    const html = render(
      <AccountMenu
        user={user}
        items={[
          { label: "Profile", href: "/profile" },
          { label: "Keyboard shortcuts", onClick: () => undefined, keyshortcuts: ["?"] },
        ]}
      />,
    )
    expect(html).toMatch(
      /<button[^>]*aria-keyshortcuts="\?"[^>]*>Keyboard shortcuts<span aria-hidden="true" data-hotkey-hint[^>]*><kbd[^>]*>\?<\/kbd>/,
    )
    expect(html.match(/aria-keyshortcuts/g)?.length).toBe(1)
  })

  it("shows an item's key sequence at its right and announces none of it", () => {
    const html = render(
      <AccountMenu
        user={user}
        items={[{ label: "Transactions", href: "/tx", keyshortcuts: ["g x"] }]}
      />,
    )
    expect(html).not.toContain("aria-keyshortcuts")
    expect(html).toMatch(
      /Transactions<span aria-hidden="true" data-hotkey-hint[^>]*><kbd[^>]*><kbd[^>]*>G<\/kbd> then <kbd[^>]*>X<\/kbd>/,
    )
  })

  // Before hydration `DropdownItem` is a plain button, where the choice is `aria-current`; the
  // hydrated `menuitemradio` with `aria-checked` is proven in `pages/e2e/system.spec.ts`.
  it("marks only the current theme in a group named by its heading", () => {
    const html = render(<AccountMenu user={user} theme="dark" onThemeChange={() => undefined} />)
    expect(html).toContain('role="group" aria-label="Theme"')
    const item = (value: string) =>
      html.match(new RegExp(`<[a-z]+[^>]*data-e2e="account-menu-theme-${value}"[^>]*>`))?.[0] ??
        ""
    expect(item("dark")).toContain('aria-current="true"')
    expect(item("light")).not.toContain("aria-current")
    expect(item("system")).not.toContain("aria-current")
  })

  it("puts the Language item after the caller's items and before the theme, naming the language in use in itself", () => {
    const html = render(
      <AccountMenu
        user={user}
        items={[{ label: "Profile", href: "/profile" }]}
        language={{ languages: ["en", "ru"], current: "ru", onSelect: () => undefined }}
        onThemeChange={() => undefined}
      />,
    )
    const profile = html.indexOf(">Profile<")
    const item = html.indexOf('data-e2e="account-menu-language"')
    const theme = html.indexOf('data-e2e="account-menu-theme"')
    expect(item).toBeGreaterThan(profile)
    expect(theme).toBeGreaterThan(item)
    const row = html.slice(item, html.indexOf("</button>", item))
    expect(row).toContain("<span>Language</span>")
    expect(row).toContain(
      `<span class="notranslate ms-auto ps-4 text-muted" lang="ru" dir="ltr">Русский</span>`,
    )
    // The dialog is closed until the item is chosen.
    expect(html).not.toContain("<dialog")
  })

  it("names the device language on the Language item while the language is automatic", () => {
    const html = render(
      <AccountMenu
        user={user}
        language={{ languages: ["en", "ar"], current: null, automatic: "ar" }}
      />,
    )
    expect(html).toContain(`lang="ar" dir="rtl">العربية</span>`)
  })

  it("draws no Language item without language", () => {
    const html = render(<AccountMenu user={user} />)
    expect(html).not.toContain('data-e2e="account-menu-language"')
  })

  it("draws no theme choice and no sign out when their props are left out", () => {
    const html = render(<AccountMenu user={user} />)
    expect(html).not.toContain('data-e2e="account-menu-theme"')
    expect(html).not.toContain('role="separator"')
  })

  it("prints the caller's theme words in place of the defaults", () => {
    const html = render(
      <AccountMenu
        user={user}
        onThemeChange={() => undefined}
        labels={{ theme: "Thème", system: "Système", light: "Clair", dark: "Sombre" }}
      />,
    )
    expect(html).toContain('aria-label="Thème"')
    for (const word of ["Système", "Clair", "Sombre"]) expect(html).toContain(`>${word}<`)
    for (const word of [">System<", ">Light<", ">Dark<", '"Theme"']) {
      expect(html).not.toContain(word)
    }
  })

  it("puts the caller's data-e2e on the trigger and scopes the menu's own hooks with it", () => {
    const html = render(
      <AccountMenu
        user={user}
        header
        language={{ languages: ["en", "de"], current: "en", onSelect: () => undefined }}
        onThemeChange={() => undefined}
        dataE2E="sidebar-account"
      />,
    )
    expect(triggerTag(html, "sidebar-account")).not.toEqual("")
    expect(html).toContain('data-e2e="sidebar-account-header"')
    expect(html).toContain('data-e2e="sidebar-account-language"')
    expect(html).toContain('data-e2e="sidebar-account-theme"')
    for (const value of ["system", "light", "dark"]) {
      expect(html).toContain(`data-e2e="sidebar-account-theme-${value}"`)
    }
    expect(html).not.toContain('data-e2e="account-menu-')
  })

  it("strips a trailing -button from dataE2E when scoping the menu's own hooks", () => {
    const html = render(
      <AccountMenu
        user={user}
        headerHref="/profile"
        language={{ languages: ["en", "de"], current: "en", onSelect: () => undefined }}
        onThemeChange={() => undefined}
        dataE2E="shell-user-menu-button"
      />,
    )
    expect(triggerTag(html, "shell-user-menu-button")).not.toEqual("")
    expect(html).toContain('data-e2e="shell-user-menu-header"')
    expect(html).toContain('data-e2e="shell-user-menu-language"')
    expect(html).toContain('data-e2e="shell-user-menu-theme"')
    for (const value of ["system", "light", "dark"]) {
      expect(html).toContain(`data-e2e="shell-user-menu-theme-${value}"`)
    }
  })

  it("draws the tag as a neutral gray badge under the avatar, inside the trigger's name", () => {
    const html = render(<AccountMenu user={user} display="avatar" tag="Admin" />)
    const content = trigger(html)
    expect(content).toMatch(/<span class="[^"]*bg-track[^"]*">Admin<\/span>/)
    expect(content).not.toMatch(/bg-selected|bg-accent/)
    expect(content.indexOf("Ada Lovelace")).toBeLessThan(content.indexOf(">Admin<"))
  })

  it("draws a hidden header row with the name, the e-mail and the tag only when asked", () => {
    const withHeader = render(<AccountMenu user={user} tag="Admin" header />)
    const start = withHeader.indexOf('data-e2e="account-menu-header"')
    expect(start).toBeGreaterThan(-1)
    const row = withHeader.slice(
      withHeader.lastIndexOf("<div", start),
      withHeader.indexOf("</div>", start),
    )
    expect(row.slice(0, row.indexOf(">"))).toContain('aria-hidden="true"')
    expect(row).toContain(">ada@</span><wbr/><span>example</span><wbr/><span>.com<")
    expect(row).toContain(">Admin<")
    expect(render(<AccountMenu user={user} />)).not.toContain("account-menu-header")
  })

  it("makes the header row the first item, a link to headerHref named by its text", () => {
    const html = render(
      <AccountMenu
        user={user}
        tag="Admin"
        headerHref="/profile"
        items={[{ label: "Settings", href: "/settings" }]}
      />,
    )
    const opening = html.match(/<[a-z]+[^>]*data-e2e="account-menu-header"[^>]*>/)?.[0] ?? ""
    expect(opening.startsWith("<a ")).toBe(true)
    expect(opening).toContain('href="/profile"')
    expect(opening).not.toContain("aria-hidden")
    const start = html.indexOf('data-e2e="account-menu-header"')
    const row = html.slice(start, html.indexOf("</a>", start))
    expect(row).toContain(">Ada Lovelace<")
    expect(row).toContain(">ada@</span><wbr/><span>example</span><wbr/><span>.com<")
    expect(row).toContain(">Admin<")
    expect(start).toBeLessThan(html.indexOf(">Settings<"))
  })

  it("draws the linked header even without the header prop, and only one header with it", () => {
    expect(render(<AccountMenu user={user} headerHref="/profile" />))
      .toMatch(/<a [^>]*data-e2e="account-menu-header"/)
    const both = render(<AccountMenu user={user} header headerHref="/profile" />)
    expect(both.match(/data-e2e="account-menu-header"/g)?.length).toBe(1)
    expect(both).not.toMatch(/<div[^>]*aria-hidden="true"[^>]*data-e2e="account-menu-header"/)
  })

  it("announces the linked header's single keys and shows its first key, a sequence too, at its right", () => {
    const html = render(
      <AccountMenu user={user} headerHref="/profile" headerKeyshortcuts={["g p", "mod+p"]} />,
    )
    expect(html).toMatch(
      /<a [^>]*aria-keyshortcuts="Control\+P"[^>]*data-e2e="account-menu-header"[^>]*>[^]*?<span aria-hidden="true" data-hotkey-hint[^>]*><kbd[^>]*><kbd[^>]*>G<\/kbd> then <kbd[^>]*>P<\/kbd><\/kbd><\/span><\/a>/,
    )
    const sequence = render(
      <AccountMenu user={user} headerHref="/profile" headerKeyshortcuts={["g p"]} />,
    )
    expect(sequence).not.toContain("aria-keyshortcuts")
    expect(sequence).toContain("data-hotkey-hint")
    const plain = render(<AccountMenu user={user} headerHref="/profile" />)
    expect(plain).not.toContain("aria-keyshortcuts")
    expect(plain).not.toContain("data-hotkey-hint")
    const unlinked = render(<AccountMenu user={user} header headerKeyshortcuts={["g p"]} />)
    expect(unlinked).not.toContain("aria-keyshortcuts")
    expect(unlinked).not.toContain("data-hotkey-hint")
  })

  it("routes a plain click on a link item through navigate and cancels the page load", () => {
    const result = clickLink("/profile", { items: [{ label: "Profile", href: "/profile" }] })
    expect(result).toEqual({ calls: ["/profile"], cancelled: true })
  })

  it("leaves a plain click on a reload link item to the browser, past navigate", () => {
    const items = [{ label: "Export", href: "/export", reload: true }]
    expect(clickLink("/export", { items })).toEqual({ calls: [], cancelled: false })
  })

  it("leaves a plain click on a reload sign-out link to the browser, past navigate", () => {
    const signOut = { label: "Sign out", href: "/sign-out", reload: true }
    expect(clickLink("/sign-out", { signOut })).toEqual({ calls: [], cancelled: false })
  })

  it("merges the caller's trigger and panel classes over its own", () => {
    const html = render(
      <AccountMenu
        user={user}
        display="avatar"
        triggerClasses="size-12 caller-trigger"
        panelClasses="left-[calc(100%+1.25rem)] bottom-0"
      />,
    )
    expect(triggerTag(html)).toContain("caller-trigger")
    expect(html).toContain("left-[calc(100%+1.25rem)]")
    expect(html).not.toMatch(/class="[^"]*bottom-full[^"]*left-\[calc/)
  })

  it("draws a busy item with a spinner, busy and unavailable, keeping the menu open and its name", () => {
    const html = render(
      <AccountMenu
        user={user}
        items={[{ label: "Export", onClick: () => undefined, busy: true, keyshortcuts: ["e"] }]}
        signOut={{ label: "Sign out", action: "/sign-out", busy: true }}
      />,
    )
    for (const label of ["Export", "Sign out"]) {
      expect(html).toMatch(
        new RegExp(
          `<button[^>]*aria-busy="true" aria-disabled="true"[^>]*data-keep-open[^>]*><svg[^>]*aria-hidden="true"[^>]*animate-spin[^>]*>(?:(?!</svg>).)*</svg>${label}<`,
        ),
      )
    }
    expect(html).toMatch(/>Export<span aria-hidden="true" data-hotkey-hint[^>]*><kbd[^>]*>E</)
  })

  it("keeps the menu open on press for an item given busy false, drawn without a spinner", () => {
    const html = render(
      <AccountMenu
        user={user}
        items={[{ label: "Export", onClick: () => undefined, busy: false }]}
      />,
    )
    expect(html).toMatch(/<button(?![^>]*aria-busy)[^>]*data-keep-open[^>]*>Export</)
  })

  it("leaves an item without busy as it was: the press closes the menu", () => {
    const html = render(
      <AccountMenu
        user={user}
        items={[{ label: "Export", onClick: () => undefined }]}
        signOut={{ label: "Sign out", action: "/sign-out" }}
      />,
    )
    expect(html).not.toContain("data-keep-open")
    expect(html).not.toContain("aria-busy")
  })

  it("posts nothing and runs nothing on submit while a form item is busy", () => {
    let runs = 0
    const onClick = () => runs++
    expect(submitSignOut({ label: "Sign out", action: "/sign-out", onClick, busy: true }))
      .toBe(true)
    expect(submitSignOut({ label: "Sign out", action: "/sign-out", busy: true })).toBe(true)
    expect(runs).toBe(0)
  })

  it("runs onClick in place of the post, or posts, when a form item is not busy", () => {
    let runs = 0
    const onClick = () => runs++
    expect(submitSignOut({ label: "Sign out", action: "/sign-out", onClick, busy: false }))
      .toBe(true)
    expect(runs).toBe(1)
    expect(submitSignOut({ label: "Sign out", action: "/sign-out", busy: false })).toBe(false)
  })

  it("defaults horizontal to start, accepts start and end, and keeps left and right as aliases", () => {
    const panelClasses = (html: string): string[] =>
      (html.match(/<div[^>]*class="([^"]*shadow-popover[^"]*)"/)?.[1] ?? "").split(/\s+/)
    const omitted = render(<AccountMenu user={user} />)
    const start = render(<AccountMenu user={user} horizontal="start" />)
    const end = render(<AccountMenu user={user} horizontal="end" />)
    const left = render(<AccountMenu user={user} horizontal="left" />)
    const right = render(<AccountMenu user={user} horizontal="right" />)
    expect(panelClasses(omitted)).toContain("start-0")
    expect(panelClasses(omitted)).not.toContain("end-0")
    expect(omitted).toBe(start)
    expect(panelClasses(end)).toContain("end-0")
    expect(panelClasses(end)).not.toContain("start-0")
    expect(left).toBe(start)
    expect(right).toBe(end)
  })
})

/**
 * Render the menu with `signOut` and submit its form once. A server render has no submit, so the
 * handler is taken from the form's props as Preact creates it. Reports whether the submit cancelled
 * the browser's own post.
 */
function submitSignOut(signOut: AccountMenuItem): boolean {
  let handler: ((event: unknown) => void) | undefined
  const before = options.vnode
  options.vnode = (vnode: VNode) => {
    if (vnode.type === "form") handler = (vnode.props as { onSubmit?: () => void }).onSubmit
    before?.(vnode)
  }
  try {
    render(<AccountMenu user={user} signOut={signOut} />)
  } finally {
    options.vnode = before
  }
  if (!handler) throw new Error("the menu rendered no form for signOut")
  let cancelled = false
  handler({ preventDefault: () => cancelled = true })
  return cancelled
}
