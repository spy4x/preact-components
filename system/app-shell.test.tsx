import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Fragment, h, options, type VNode } from "preact"
import { render } from "preact-render-to-string"
import { IconHome } from "@spy4x/preact-icons"
import { AppShell, type AppShellItem, type AppShellProps } from "./app-shell.tsx"

/** `count` destinations keyed `i1`…, each a link to `/i1`…. */
function itemsOf(count: number): AppShellItem[] {
  return Array.from({ length: count }, (_, index) => ({
    key: `i${index + 1}`,
    label: `Item ${index + 1}`,
    href: `/i${index + 1}`,
    Icon: IconHome,
  }))
}

const user = { name: "Ada Lovelace", email: "ada@example.com" }

/** An app's shell with the given props over a signed-in person and three destinations. */
function shell(props: Partial<AppShellProps> = {}): string {
  return render(
    <AppShell
      items={itemsOf(3)}
      account={{
        user,
        items: [{ label: "Profile", href: "/profile" }],
        onThemeChange: () => {},
        signOut: { label: "Sign out", action: "/sign-out" },
      }}
      notifications={{ href: "/notifications", unread: 3 }}
      {...props}
    >
      <p>page body</p>
    </AppShell>,
  )
}

/** The markup from the element carrying this `data-e2e` up to the next close of `tag`. */
function region(html: string, e2e: string, tag: string): string {
  const start = html.indexOf(`data-e2e="${e2e}"`)
  if (start < 0) return ""
  return html.slice(start, html.indexOf(`</${tag}>`, start))
}

/** The markup of the element carrying this `data-e2e`, up to its last matching close. */
function whole(html: string, e2e: string, tag: string): string {
  const start = html.indexOf(`data-e2e="${e2e}"`)
  if (start < 0) return ""
  return html.slice(start, html.lastIndexOf(`</${tag}>`))
}

/** The class list of the rail's account menu panel, for a person with this header row. */
function accountPanelClasses(header: Partial<AppShellProps["account"]>): string {
  const html = shell({ account: { user, ...header } })
  const panels = [...html.matchAll(/class="([^"]*start-\[calc\(100%\+1\.25rem\)\][^"]*)"/g)]
  if (panels.length !== 1) throw new Error(`expected one account panel, found ${panels.length}`)
  return ` ${panels[0][1]} `
}

describe("AppShell", () => {
  for (
    const [item, bell, path, selected, state] of [
      ["/settings", "/settings/news", "/settings/news", "bell", "page"],
      ["/settings", "/settings/news", "/settings/news/1", "bell", "true"],
      ["/settings/news", "/settings", "/settings/news", "item", "page"],
      ["/settings/news", "/settings", "/settings/news/1", "item", "true"],
      ["/", "/news", "/other", "neither", "false"],
    ]
  ) {
    it(`marks ${selected} for ${path} across the column, tabs and sheet (bell at ${bell})`, () => {
      const html = shell({
        items: [{ ...itemsOf(1)[0], href: item }],
        notifications: { href: bell },
        currentPath: path,
      })
      for (const [key, href] of [["item", item], ["bell", bell]]) {
        const tags = html.match(new RegExp(`<a [^>]*href="${href}"[^>]*>`, "g")) ?? []
        expect(tags).toHaveLength(2)
        for (const tag of tags) {
          expect(tag).toContain(`aria-current="${selected === key ? state : "false"}"`)
        }
      }
    })
  }

  for (const key of ["i2", "notifications"]) {
    it(`keeps an explicit destination key "${key}" ahead of a bell section`, () => {
      const html = shell({
        items: [{ ...itemsOf(1)[0], key }],
        currentKey: key,
        currentPath: "/notifications/1",
      })
      expect(html.match(/<a href="\/i1" aria-current="page"/g)).toHaveLength(2)
      expect(html.match(/<a href="\/notifications" aria-current="false"/g)).toHaveLength(2)
    })
  }

  it("keeps the current destination without a bell", () => {
    const html = shell({ notifications: undefined, currentPath: "/i1/1" })
    expect(html.match(/<a href="\/i1" aria-current="true"/g)).toHaveLength(2)
  })

  it("names the bell with its unread count and hides the badge", () => {
    const column = whole(shell(), "rail-shell-column", "aside")
    expect(column).toContain('aria-label="Notifications, 3 unread"')
    expect(column).toMatch(/aria-hidden="true" data-e2e="rail-shell-counter">3</)
  })

  it("names the account button by the person and their e-mail and draws no tag in a product", () => {
    const html = shell()
    expect(html).toContain('aria-label="Account: Ada Lovelace (ada@example.com)"')
    const anonymous = shell({ account: { user: { name: "Ada Lovelace" } } })
    expect(anonymous).toContain('aria-label="Account: Ada Lovelace"')
    expect(html).not.toContain(">Admin<")
    const tabbar = region(html, "rail-shell-tabbar", "nav")
    expect(tabbar).toContain(">Account<")
  })

  it("marks the admin with a neutral badge, the tab's and the sheet's word, and the name", () => {
    const html = shell({ account: { user, tag: "Admin" } })
    expect(html).toContain('aria-label="Account: Ada Lovelace (ada@example.com), Admin"')
    const account = region(html, "app-shell-account", "button")
    expect(account).toMatch(/<span class="[^"]*bg-track[^"]*">Admin<\/span>/)
    expect(account).toContain("min-h-14")
    expect(region(html, "rail-shell-more", "button")).toContain(">Admin<")
    expect(region(html, "rail-shell-dialog", "h2")).toContain(">Admin")
    expect(region(html, "app-shell-sheet-account-header", "div")).not.toBe("")
    expect(whole(html, "app-shell-sheet-account", "dialog")).toMatch(/bg-track[^"]*">Admin</)
    expect(html).not.toMatch(/bg-selected[^"]*">Admin</)
  })

  it("links the account header to headerHref in the rail's menu and in the phone sheet", () => {
    const html = shell({ account: { user, headerHref: "/profile/account" } })
    expect(html).toMatch(/<a [^>]*href="\/profile\/account"[^>]*data-e2e="account-menu-header"/)
    expect(html).toMatch(
      /<a [^>]*href="\/profile\/account"[^>]*data-e2e="app-shell-sheet-account-header"/,
    )
    const plain = shell()
    expect(plain).toMatch(/<div [^>]*data-e2e="app-shell-sheet-account-header"/)
    expect(plain).not.toContain('href="/profile/account"')
  })

  it("ends the phone sheet's linked name row with a chevron, and only a linked one", () => {
    const chevron = 'd="m9 18 6-6-6-6"'
    const linked = shell({ account: { user, headerHref: "/profile/account" } })
    expect(region(linked, "app-shell-sheet-account-header", "a")).toContain(chevron)
    expect(region(shell(), "app-shell-sheet-account-header", "div")).not.toContain(chevron)
  })

  it("heads the switcher in the phone sheet with Workspace, or labels.switcher, and not in the rail", () => {
    const switcher = (place: string) => <p>{`switcher in ${place}`}</p>
    const html = shell({ switcher })
    const top = region(html, "rail-shell-overlay-top", "div")
    expect(top).toMatch(
      /<div role="group" aria-labelledby="([^"]+)"><h3 id="\1" class="px-3 pt-2 pb-1 text-xs font-medium text-muted">Workspace<\/h3><p>switcher in sheet<\/p>/,
    )
    const column = whole(html, "rail-shell-column", "aside")
    expect(column).toContain("<p>switcher in rail</p>")
    expect(column).not.toContain(">Workspace<")
    const named = shell({ switcher, labels: { switcher: "Team" } })
    expect(region(named, "rail-shell-overlay-top", "div")).toMatch(/<h3 [^>]*>Team<\/h3>/)
    expect(named).not.toContain(">Workspace<")
  })

  it("draws no switcher heading in the sheet when the switcher has nothing for it", () => {
    const html = shell({ switcher: (place) => place === "rail" ? <p>tile</p> : null })
    expect(html).toContain("<p>tile</p>")
    expect(html).not.toContain('data-e2e="rail-shell-overlay-top"')
    expect(html).not.toContain(">Workspace<")
    for (const empty of [h(Fragment, null), h(Fragment, null, false, [h(Fragment, null)])]) {
      const fragment = shell({ switcher: (place) => place === "rail" ? <p>tile</p> : empty })
      expect(fragment).not.toContain('data-e2e="rail-shell-overlay-top"')
      expect(fragment).not.toContain(">Workspace<")
    }
  })

  it("lets the phone sheet header's e-mail break at its parts", () => {
    const html = shell({ account: { user: { name: "Ada", email: "ada.lovelace@example.com" } } })
    expect(region(html, "app-shell-sheet-account-header", "div")).toContain(
      "<span>ada</span><wbr/><span>.lovelace@</span><wbr/><span>example</span><wbr/><span>.com</span>",
    )
  })

  it("keeps one live region outside the rail, present and empty with no connection", () => {
    const quiet = shell()
    expect(quiet.match(/data-e2e="shell-ws-status"/g)).toHaveLength(1)
    expect(quiet).toContain(
      '<span class="sr-only" role="status" data-e2e="shell-ws-status"></span>',
    )
    expect(quiet.indexOf("shell-ws-status")).toBeLessThan(quiet.indexOf("<aside"))
    const live = shell({ connection: "reconnecting" })
    expect(live).toContain('data-e2e="shell-ws-status">Reconnecting…</span>')
  })

  it("draws the connection cell and the phone strip only while the connection is news", () => {
    for (const connection of ["idle", "closed", "reconnecting"] as const) {
      const html = shell({ connection })
      expect(html).toContain('data-e2e="app-shell-connection"')
      expect(html).toContain('data-e2e="app-shell-offline-strip"')
    }
    for (const connection of ["open", "connecting"] as const) {
      const html = shell({ connection })
      expect(html).not.toContain("app-shell-connection")
      expect(html).not.toContain("app-shell-offline-strip")
    }
  })

  it("wraps the phone offline strip in a bare bg-surface container only while the connection is news", () => {
    for (const connection of ["idle", "closed", "reconnecting"] as const) {
      const html = shell({ connection })
      const dock = html.slice(html.indexOf('data-e2e="rail-shell-dock"'))
      expect(dock).toMatch(/<div class="bg-surface"><div [^>]*data-e2e="app-shell-offline-strip"/)
    }
    for (const connection of ["open", "connecting", undefined] as const) {
      const html = shell({ connection })
      const dock = html.slice(html.indexOf('data-e2e="rail-shell-dock"'))
      expect(dock).not.toContain("app-shell-offline-strip")
      expect(dock.slice(0, dock.indexOf("<nav"))).not.toContain('class="bg-surface"')
    }
  })

  it("gives the connection cell's word its own direction, so a long one is cut at its end", () => {
    expect(shell({ connection: "reconnecting" }))
      .toMatch(/<span class="[^"]*" dir="auto">Reconnecting…<\/span>/)
  })

  it("orders the bottom zone: connection, bell, account", () => {
    const bottom = whole(shell({ connection: "idle" }), "rail-shell-bottom", "aside")
    const connection = bottom.indexOf("app-shell-connection")
    const bell = bottom.indexOf('href="/notifications"')
    const account = bottom.indexOf("app-shell-account")
    expect(connection).toBeGreaterThan(-1)
    expect(connection).toBeLessThan(bell)
    expect(bell).toBeLessThan(account)
  })

  it("centres the page in a 48 rem column, or 64 rem when wide, with the banner first", () => {
    const html = shell({ banner: <p>verify your e-mail</p> })
    const content = region(html, "app-shell-content", "main")
    expect(html).toMatch(/class="mx-auto w-full max-w-3xl" data-e2e="app-shell-content"/)
    expect(content.indexOf("verify your e-mail")).toBeLessThan(content.indexOf("page body"))
    expect(shell({ width: "wide" })).toMatch(/max-w-5xl" data-e2e="app-shell-content"/)
  })

  it("puts four destinations in the phone bar and the rest in the sheet, account last", () => {
    const html = shell({ items: itemsOf(5) })
    const tabbar = region(html, "rail-shell-tabbar", "nav")
    const tabs = [...tabbar.matchAll(/href="([^"]+)"/g)].map((m) => m[1])
    expect(tabs).toEqual(["/i1", "/i2", "/i3", "/i4"])
    expect(tabbar).toContain('aria-label="Account, 3 unread"')
    const sheet = whole(html, "rail-shell-dialog", "dialog")
    const order = ["/i5", "/notifications", "app-shell-sheet-account-header", "/profile"]
      .map((mark) => sheet.indexOf(mark))
    for (const index of order) expect(index).toBeGreaterThan(-1)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(sheet.indexOf("app-shell-sheet-theme")).toBeGreaterThan(sheet.indexOf("/profile"))
    expect(sheet.indexOf(">Sign out<")).toBeGreaterThan(sheet.indexOf("app-shell-sheet-theme"))
  })

  it("draws a hairline right before Sign out in the sheet, as the desktop menu does", () => {
    const sheet = whole(shell(), "app-shell-sheet-account", "dialog")
    expect(sheet).toMatch(
      /<div role="separator" class="[^"]*border-t[^"]*"><\/div>(<[^>]*>)*Sign out</,
    )
  })

  it("offers the theme in the sheet as a radio group, and closes the sheet on sign out", () => {
    const sheet = whole(shell(), "app-shell-sheet-account", "dialog")
    expect(sheet).toMatch(/role="radiogroup"[^>]*data-e2e="app-shell-sheet-theme"/)
    expect(sheet).toMatch(/<input type="radio"[^>]* checked[^>]*data-e2e="app-shell-theme-system"/)
    expect(sheet).toMatch(
      /<input type="radio"(?![^>]* checked)[^>]*data-e2e="app-shell-theme-dark"/,
    )
    expect(sheet).toMatch(/<button type="submit"[^>]*data-rail-close[^>]*>Sign out</)
  })

  it("passes account.language to the rail's menu and draws the same Language row in the sheet", () => {
    const language = { languages: ["en", "ar"], current: "ar", onSelect: () => {} }
    const html = shell({ account: { user, items: [{ label: "Profile" }], language } })
    const name =
      `<span class="notranslate ms-auto ps-4 text-muted" lang="ar" dir="rtl">العربية</span>`
    expect(html).toMatch(
      new RegExp(`data-e2e="account-menu-language"[^>]*>(?:(?!</button>).)*Language</span>${name}`),
    )
    const sheet = whole(html, "app-shell-sheet-account", "dialog")
    expect(sheet).toMatch(
      new RegExp(
        `<button type="button"[^>]*data-rail-close[^>]*data-e2e="app-shell-sheet-language">(?:(?!</button>).)*<span>Language</span>${name}</button>`,
      ),
    )
    expect(sheet.indexOf("app-shell-sheet-language")).toBeGreaterThan(sheet.indexOf(">Profile<"))
  })

  it("draws no Language row without account.language", () => {
    const html = shell()
    expect(html).not.toContain("account-menu-language")
    expect(html).not.toContain("app-shell-sheet-language")
  })

  it("announces an account item's keyshortcuts in the sheet and hints the first on a fine pointer", () => {
    const html = shell({
      account: {
        user,
        items: [
          { label: "Profile", href: "/profile" },
          { label: "Keyboard shortcuts", onClick: () => {}, keyshortcuts: ["?"] },
        ],
      },
    })
    const sheet = whole(html, "app-shell-sheet-account", "dialog")
    expect(sheet).toMatch(
      /<button type="button"[^>]*aria-keyshortcuts="\?"[^>]*>Keyboard shortcuts<span aria-hidden="true" data-account-key-hint class="ms-auto hidden pointer-fine:inline-flex"><kbd[^>]*>\?<\/kbd>/,
    )
    expect(sheet).toMatch(/<a href="\/profile"(?![^>]*aria-keyshortcuts)[^>]*>Profile<\/a>/)
  })

  it("leaves a plain click on a reload account item to the browser in the menu and the sheet", () => {
    const calls: string[] = []
    const handlers: ((event: unknown) => void)[] = []
    const before = options.vnode
    options.vnode = (vnode: VNode) => {
      const given = vnode.props as { href?: string; onClick?: (event: unknown) => void }
      if (vnode.type === "a" && given.href === "/export" && given.onClick) {
        handlers.push(given.onClick)
      }
      before?.(vnode)
    }
    try {
      shell({
        navigate: (href) => calls.push(href),
        account: { user, items: [{ label: "Export", href: "/export", reload: true }] },
      })
    } finally {
      options.vnode = before
    }
    // One link in the rail's AccountMenu, one row in the phone sheet's account section.
    expect(handlers.length).toBe(2)
    const location = Object.getOwnPropertyDescriptor(globalThis, "location")
    Object.defineProperty(globalThis, "location", {
      value: new URL("https://app.example.com/home"),
      configurable: true,
    })
    try {
      for (const handler of handlers) {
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
        handler(event)
        expect(event.defaultPrevented).toBe(false)
      }
    } finally {
      if (location) Object.defineProperty(globalThis, "location", location)
      else delete (globalThis as { location?: unknown }).location
    }
    expect(calls).toEqual([])
  })

  it("shows an account item's key sequence in the menu and the sheet and announces none of it", () => {
    const html = shell({
      account: { user, items: [{ label: "Transactions", href: "/tx", keyshortcuts: ["g x"] }] },
    })
    expect(html).not.toContain("aria-keyshortcuts")
    const sheet = whole(html, "app-shell-sheet-account", "dialog")
    expect(sheet).toMatch(
      /Transactions<span aria-hidden="true" data-account-key-hint[^>]*><kbd[^>]*><kbd[^>]*>G<\/kbd> then <kbd[^>]*>X<\/kbd>/,
    )
    expect(html).toMatch(
      /Transactions<span aria-hidden="true" data-hotkey-hint[^>]*><kbd[^>]*><kbd[^>]*>G<\/kbd> then <kbd[^>]*>X<\/kbd>/,
    )
  })

  it("announces the bell's single keys in the rail and the sheet and shows its first key in the tooltip", () => {
    const html = shell({
      notifications: { href: "/notifications", keyshortcuts: ["g i", "mod+i"] },
    })
    const column = whole(html, "rail-shell-column", "aside")
    expect(column).toMatch(/<a href="\/notifications"[^>]*aria-keyshortcuts="Control\+I"/)
    expect(column).toContain(">Notifications (G then I)<")
    const sequence = shell({ notifications: { href: "/notifications", keyshortcuts: ["g i"] } })
    expect(sequence).not.toContain("aria-keyshortcuts")
    expect(sequence).toContain(">Notifications (G then I)<")
    const relabelled = shell({
      notifications: { href: "/notifications", keyshortcuts: ["shift+i"] },
      labels: { kbd: { shift: "Umschalt" } },
    })
    expect(relabelled).toContain(">Notifications (Umschalt+I)<")
    const sheet = whole(html, "rail-shell-dialog", "dialog")
    expect(sheet).toMatch(/<a href="\/notifications"[^>]*aria-keyshortcuts="Control\+I"/)
    const plain = shell()
    expect(plain).not.toContain("aria-keyshortcuts")
    expect(whole(plain, "rail-shell-column", "aside")).toContain(">Notifications<")
  })

  it("announces the header's single keys in the menu and the sheet and shows its first key before the chevron", () => {
    const html = shell({
      account: { user, headerHref: "/profile", headerKeyshortcuts: ["g p", "mod+p"] },
    })
    expect(html).toMatch(
      /<a [^>]*href="\/profile"[^>]*aria-keyshortcuts="Control\+P"[^>]*data-e2e="account-menu-header"/,
    )
    expect(region(html, "account-menu-header", "a")).toMatch(
      /data-hotkey-hint[^>]*><kbd[^>]*><kbd[^>]*>G<\/kbd> then <kbd[^>]*>P<\/kbd>/,
    )
    const header = region(html, "app-shell-sheet-account-header", "a")
    expect(html).toMatch(
      /<a href="\/profile"[^>]*aria-keyshortcuts="Control\+P"[^>]*data-e2e="app-shell-sheet-account-header"/,
    )
    expect(header).toMatch(
      /data-account-key-hint class="ms-auto hidden pointer-fine:inline-flex"><kbd[^>]*><kbd[^>]*>G<\/kbd> then <kbd[^>]*>P<\/kbd><\/kbd><\/span><svg[^>]*><path d="m9 18 6-6-6-6"/,
    )
    const sequence = shell({
      account: { user, headerHref: "/profile", headerKeyshortcuts: ["g p"] },
    })
    expect(sequence).not.toContain("aria-keyshortcuts")
    expect(region(sequence, "account-menu-header", "a")).toContain("data-hotkey-hint")
    const plain = shell({ account: { user, headerHref: "/profile" } })
    expect(plain).not.toContain("aria-keyshortcuts")
    expect(plain).not.toContain("data-account-key-hint")
    expect(region(plain, "account-menu-header", "a")).not.toContain("data-hotkey-hint")
  })

  it("lets the account menu grow past 240 px when the linked header row shows keys", () => {
    const panel = accountPanelClasses({ headerHref: "/profile", headerKeyshortcuts: ["g p"] })
    expect(panel).toContain("min-w-60")
    expect(panel).toContain("max-w-md")
    expect(panel).not.toContain("max-w-80")
    expect(panel).not.toContain(" w-60")
  })

  it("lets the account menu grow from 240 to 320 px without keys", () => {
    const panel = accountPanelClasses({})
    expect(panel).toContain("min-w-60")
    expect(panel).toContain("max-w-80")
    expect(panel).not.toContain("max-w-md")
    expect(panel).not.toContain(" w-60")
  })

  it("caps the account menu at 320 px with an empty list of keys", () => {
    const panel = accountPanelClasses({ headerHref: "/profile", headerKeyshortcuts: [] })
    expect(panel).toContain("min-w-60")
    expect(panel).toContain("max-w-80")
    expect(panel).not.toContain("max-w-md")
    expect(panel).not.toContain(" w-60")
  })

  it("caps the account menu at 320 px when keys have no header link to show them", () => {
    const panel = accountPanelClasses({ headerKeyshortcuts: ["g p"] })
    expect(panel).toContain("min-w-60")
    expect(panel).toContain("max-w-80")
    expect(panel).not.toContain("max-w-md")
    expect(panel).not.toContain(" w-60")
  })

  it("draws a plain placeholder and no menu while the person is unknown", () => {
    const html = shell({ account: {} })
    expect(html).toContain('data-e2e="app-shell-account-pending"')
    expect(html).toContain("starting:opacity-0")
    expect(html).not.toContain('app-shell-account"')
    expect(html).not.toContain("account-menu-button")
  })

  it("draws no brand mark and no top bar", () => {
    const html = shell()
    expect(html).not.toContain("<header")
    expect(html).not.toContain('data-e2e="rail-shell-top"')
  })

  it("prints the caller's words in place of every default", () => {
    const html = shell({
      connection: "closed",
      labels: {
        account: "Compte",
        notifications: "Avis",
        counter: (count) => `${count} non lus`,
        connection: { closed: "Hors ligne" },
        accountTrigger: (name) => `Compte : ${name}`,
        skipToContent: "Aller au contenu",
      },
    })
    expect(html).toContain('aria-label="Avis, 3 non lus"')
    expect(html).toContain('aria-label="Compte : Ada Lovelace"')
    expect(html).toContain(">Compte<")
    expect(html).toContain('data-e2e="shell-ws-status">Hors ligne</span>')
    expect(html).toContain(">Aller au contenu</a>")
    for (const word of ["Notifications", "unread", "Offline", ">Account<"]) {
      expect(html).not.toContain(word)
    }
  })

  it("draws a busy account row in the sheet with a spinner, busy and unavailable, keeping the sheet open", () => {
    const html = shell({
      account: {
        user,
        items: [{ label: "Export", href: "/export", busy: true }],
        signOut: { label: "Sign out", action: "/sign-out", busy: true },
      },
    })
    const sheet = whole(html, "app-shell-sheet-account", "dialog")
    const busyRow = (tag: string, label: string) =>
      new RegExp(
        `<${tag}(?=[^>]*aria-busy="true")(?=[^>]*aria-disabled="true")(?=[^>]*data-keep-open)(?![^>]*data-rail-close)(?![^>]* disabled)[^>]*><svg[^>]*aria-hidden="true"[^>]*animate-spin[^>]*>(?:(?!</svg>).)*</svg>${label}</${tag}>`,
      )
    expect(sheet).toMatch(busyRow("a", "Export"))
    expect(sheet).toMatch(busyRow("button", "Sign out"))
  })

  it("keeps the sheet open on a press of an account row given busy false, drawn without a spinner", () => {
    const html = shell({
      account: {
        user,
        items: [{ label: "Export", href: "/export", busy: false }],
        signOut: { label: "Sign out", action: "/sign-out", busy: false },
      },
    })
    const sheet = whole(html, "app-shell-sheet-account", "dialog")
    expect(sheet).toMatch(/<a href="\/export"(?![^>]*aria-busy)[^>]*data-keep-open[^>]*>Export</)
    expect(sheet).toMatch(
      /<button type="submit"(?![^>]*aria-busy)(?![^>]*data-rail-close)[^>]*data-keep-open[^>]*>Sign out</,
    )
  })

  it("leaves account rows without busy as they were: closing the sheet, never keeping it open", () => {
    const sheet = whole(shell(), "app-shell-sheet-account", "dialog")
    expect(sheet).not.toContain("data-keep-open")
    expect(sheet).not.toContain("aria-busy")
  })

  it("ignores a click on a busy account link or button in the menu and the sheet", () => {
    for (const busyItem of [{ href: "/export" }, {}]) {
      const { cancelled, calls } = clickAccountItem({ ...busyItem, busy: true })
      expect({ cancelled, calls }).toEqual({ cancelled: [true, true], calls: [] })
    }
  })

  it("runs a click on an account button given busy false in the menu and the sheet", () => {
    expect(clickAccountItem({ busy: false }).calls).toEqual(["onClick", "onClick"])
  })
})

/**
 * Render the shell with one account item labelled "Export" over `item`, which records its
 * `onClick` and `navigate` calls, then plainly left-click it in the rail's menu and in the phone
 * sheet, on a page at `https://app.example.com/home`. A server render has no click, so each
 * handler is taken from the control's props as Preact creates it.
 */
function clickAccountItem(
  item: { href?: string; busy?: boolean },
): { cancelled: boolean[]; calls: string[] } {
  const calls: string[] = []
  const handlers: ((event: unknown) => void)[] = []
  const before = options.vnode
  options.vnode = (vnode: VNode) => {
    const given = vnode.props as { "data-e2e"?: string; onClick?: (event: unknown) => void }
    if (given["data-e2e"] === "export-item" && given.onClick) handlers.push(given.onClick)
    before?.(vnode)
  }
  try {
    shell({
      navigate: (href) => calls.push(`navigate ${href}`),
      account: {
        user,
        items: [{
          label: "Export",
          ...item,
          onClick: () => calls.push("onClick"),
          dataE2E: "export-item",
        }],
      },
    })
  } finally {
    options.vnode = before
  }
  // One item in the rail's AccountMenu, one row in the phone sheet's account section.
  if (handlers.length !== 2) throw new Error(`expected 2 Export controls, found ${handlers.length}`)
  const location = Object.getOwnPropertyDescriptor(globalThis, "location")
  Object.defineProperty(globalThis, "location", {
    value: new URL("https://app.example.com/home"),
    configurable: true,
  })
  const cancelled: boolean[] = []
  try {
    for (const handler of handlers) {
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
      handler(event)
      cancelled.push(event.defaultPrevented)
    }
  } finally {
    if (location) Object.defineProperty(globalThis, "location", location)
    else delete (globalThis as { location?: unknown }).location
  }
  return { cancelled, calls }
}
