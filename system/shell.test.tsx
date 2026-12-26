import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { options } from "preact"
import { render } from "preact-render-to-string"
import { IconBars3 } from "@spy4x/preact-icons"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { AccountMenu } from "./account-menu.tsx"
import { Shell, type ShellNavItem, type ShellUser } from "./shell.tsx"

const navItems: ShellNavItem[] = [
  { name: "Dashboard", href: "/dashboard" },
  { name: "Reports", href: "/reports", Icon: IconBars3, counter: 3 },
]

const user: ShellUser = { name: "Ada Lovelace", email: "ada@example.com" }

/** One attribute's value off an already-extracted tag, or `undefined`. */
function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`${name}="([^"]*)"`))?.[1]
}

/** Every `<a href="…">…</a>` for one `href`, whole tag included — an item appears twice (sidebar
 * and drawer), so a test that cares about one instance reads this list rather than assuming a count. */
function linksTo(html: string, href: string): string[] {
  return [...html.matchAll(new RegExp(`<a[^>]*href="${href}"[^>]*>.*?</a>`, "g"))].map((m) => m[0])
}

describe("Shell", () => {
  it("renders every nav item's href, once in the sidebar and once in the drawer", () => {
    const html = render(<Shell navItems={navItems} brand="Acme" user={null}>page</Shell>)
    expect(linksTo(html, "/dashboard")).toHaveLength(2)
    expect(linksTo(html, "/reports")).toHaveLength(2)
  })

  it("marks the item matching currentPath as the current page, and no other", () => {
    const html = render(
      <Shell navItems={navItems} brand="Acme" user={null} currentPath="/reports">page</Shell>,
    )
    for (const tag of linksTo(html, "/reports")) expect(tag).toContain('aria-current="page"')
    for (const tag of linksTo(html, "/dashboard")) expect(tag).not.toContain("aria-current")
  })

  it("renders an item's icon and counter badge, once in each copy", () => {
    const html = render(<Shell navItems={navItems} brand="Acme" user={null}>page</Shell>)
    for (const tag of linksTo(html, "/reports")) {
      expect(tag).toContain("<svg")
      expect(tag).toContain(">3<")
    }
    for (const tag of linksTo(html, "/dashboard")) {
      expect(tag).not.toContain("<svg")
    }
  })

  it("omits the counter badge for zero, a negative number, or no counter at all", () => {
    const html = render(
      <Shell
        navItems={[
          { name: "Zero", href: "/zero", counter: 0 },
          { name: "Negative", href: "/negative", counter: -1 },
          { name: "None", href: "/none" },
        ]}
        brand="Acme"
        user={null}
      >
        page
      </Shell>,
    )
    expect(html).not.toMatch(/>0<\/span>/)
    expect(html).not.toMatch(/>-1<\/span>/)
  })

  it("renders a nav item with no href as a heading, and its children beneath it", () => {
    const html = render(
      <Shell
        navItems={[{ name: "Settings", children: [{ name: "Billing", href: "/billing" }] }]}
        brand="Acme"
        user={null}
      >
        page
      </Shell>,
    )
    expect(html).toContain(">Settings<")
    expect(html).not.toMatch(/<a[^>]*>[^<]*Settings/)
    expect(linksTo(html, "/billing")).toHaveLength(2)
  })

  it("renders brand and status exactly once each, with no anchor of the component's own", () => {
    const html = render(
      <Shell
        navItems={navItems}
        brand={<span data-e2e="my-brand">Acme</span>}
        status={<span data-e2e="my-status">Online</span>}
        user={null}
      >
        page
      </Shell>,
    )
    expect([...html.matchAll(/data-e2e="my-brand"/g)]).toHaveLength(1)
    expect([...html.matchAll(/data-e2e="my-status"/g)]).toHaveLength(1)
    expect(html).not.toMatch(/<a[^>]*>\s*<span data-e2e="my-brand"/)
  })

  it("renders no user menu when user is null", () => {
    const html = render(<Shell navItems={navItems} brand="Acme" user={null}>page</Shell>)
    expect(html).not.toContain("shell-user-menu-button")
  })

  it("renders the user menu, named from the user's own name, when a user is given", () => {
    const html = render(
      <Shell navItems={navItems} brand="Acme" user={user}>page</Shell>,
    )
    expect(html).toContain("shell-user-menu-button")
    expect(html).toContain("Ada Lovelace")
  })

  it("aligns the user menu to logical end", () => {
    let horizontal: unknown
    const previous = options.vnode
    options.vnode = (vnode) => {
      if (vnode.type === AccountMenu) {
        horizontal = (vnode.props as Record<string, unknown>).horizontal
      }
      previous?.(vnode)
    }
    let html: string
    try {
      html = render(<Shell navItems={navItems} brand="Acme" user={user}>page</Shell>)
    } finally {
      options.vnode = previous
    }
    const menuHtml = html.slice(html.indexOf('data-e2e="shell-user-menu-button"'))
    const panelClasses = (menuHtml.match(/<div[^>]*class="([^"]*shadow-popover[^"]*)"/)?.[1] ?? "")
      .split(/\s+/)
    expect(horizontal).toBe("end")
    expect(panelClasses).toContain("end-0")
    expect(panelClasses).not.toContain("start-0")
  })

  it("draws the user menu trigger as the avatar alone, without the e-mail", () => {
    const html = render(<Shell navItems={navItems} brand="Acme" user={user}>page</Shell>)
    const start = html.indexOf('data-e2e="shell-user-menu-button"')
    const end = html.indexOf("</summary>", start)
    expect(start).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(start)
    const trigger = html.slice(start, end)
    expect(trigger).toContain("AL")
    expect(trigger).not.toContain(user.email)
    expect(trigger).not.toContain("<svg")
  })

  it("names the hydrated user menu by labels.userMenu, or Account menu by default", () => {
    // The name is `Dropdown`'s `menuLabel`, which a string render never prints (#537), so this
    // reads the prop the menu receives.
    const menuLabel = (labels?: { userMenu: string }) => {
      let found: unknown
      const previous = options.vnode
      options.vnode = (vnode) => {
        const props = vnode.props as Record<string, unknown>
        if (props.triggerDataE2E === `shell-user-menu-button`) found = props.menuLabel
        previous?.(vnode)
      }
      try {
        render(<Shell navItems={navItems} brand="Acme" user={user} labels={labels}>page</Shell>)
      } finally {
        options.vnode = previous
      }
      return found
    }
    expect(menuLabel()).toBe(`Account menu`)
    expect(menuLabel({ userMenu: `Menu du compte` })).toBe(`Menu du compte`)
  })

  it("renders every user menu item", () => {
    const html = render(
      <Shell
        navItems={navItems}
        brand="Acme"
        user={user}
        userMenuItems={[{ label: "Profile", href: "/profile" }, { label: "Sign out" }]}
      >
        page
      </Shell>,
    )
    expect(html).toContain(">Profile<")
    expect(html).toContain(">Sign out<")
    expect(html).toMatch(/<a[^>]*href="\/profile"[^>]*>Profile<\/a>/)
    expect(html).toMatch(/<button[^>]*>Sign out<\/button>/)
  })

  it("puts a user menu item's dataE2E on the rendered item", () => {
    const html = render(
      <Shell
        navItems={navItems}
        brand="Acme"
        user={user}
        userMenuItems={[{ label: "Profile", href: "/profile", dataE2E: "profile" }, {
          label: "Sign out",
          dataE2E: "signout",
        }]}
      >
        page
      </Shell>,
    )
    expect(html).toMatch(/<a[^>]*data-e2e="profile"[^>]*>Profile<\/a>/)
    expect(html).toMatch(/<button[^>]*data-e2e="signout"[^>]*>Sign out<\/button>/)
  })

  it("renders an action item as a role-less post form whose submit button Tab reaches before hydration (#535)", () => {
    const html = render(
      <Shell
        navItems={navItems}
        brand="Acme"
        user={user}
        userMenuItems={[{ label: "Sign out", action: "/sign-out", dataE2E: "signout" }]}
      >
        page
      </Shell>,
    )
    const form = html.match(/<form[^>]*>.*?<\/form>/)?.[0] ?? ""
    const formTag = form.match(/<form[^>]*>/)?.[0] ?? ""
    expect(attr(formTag, "method")).toBe("post")
    expect(attr(formTag, "action")).toBe("/sign-out")
    expect(attr(formTag, "role")).toBe("none")
    const button = form.match(/<button[^>]*>Sign out<\/button>/)?.[0] ?? ""
    expect(attr(button, "type")).toBe("submit")
    expect(attr(button, "data-e2e")).toBe("signout")
    // The server renders `Dropdown`'s no-JavaScript fallback, where no arrow key works: the button
    // is a plain one, in the tab order. Its menu role and `tabindex="-1"` come with hydration,
    // which `pages/checks/system.ts` proves in a browser.
    expect(attr(button, "role")).toBeUndefined()
    expect(attr(button, "tabindex")).toBeUndefined()
    // The form sits inside the fallback's panel, which carries no menu role either (#537).
    const details = html.match(/<details[^>]*>(?:(?!<\/details>).)*?<form.*?<\/details>/)?.[0] ?? ""
    expect(details).toContain(form)
    expect(details).not.toContain('role="menu')
  })

  it("draws the form item with the same classes as a DropdownItem button", () => {
    const shell = render(
      <Shell
        navItems={navItems}
        brand="Acme"
        user={user}
        userMenuItems={[{ label: "Sign out", action: "/sign-out" }]}
      >
        page
      </Shell>,
    )
    const formButton = shell.match(/<form[^>]*>(<button[^>]*>)/)?.[1] ?? ""
    const dropdownButton = render(<DropdownItem>Sign out</DropdownItem>)
      .match(/<button[^>]*>/)?.[0] ?? ""
    expect(attr(formButton, "class")).toBeTruthy()
    expect(attr(formButton, "class")).toBe(attr(dropdownButton, "class"))
  })

  it("prefers action over href, posting rather than linking", () => {
    const html = render(
      <Shell
        navItems={navItems}
        brand="Acme"
        user={user}
        userMenuItems={[{ label: "Sign out", action: "/sign-out", href: "/elsewhere" }]}
      >
        page
      </Shell>,
    )
    expect(html).toMatch(/<form[^>]*action="\/sign-out"/)
    expect(html).not.toContain("/elsewhere")
  })

  it("sets the focus-ring gap in the header to the header's colour in each palette", () => {
    const html = render(<Shell brand="Acme" user={null} navItems={navItems}>Page</Shell>)
    const header = html.match(/<header class="([^"]*)" data-e2e="shell-header">/)?.[1] ?? ""
    expect(header).toContain("pc-focus-offset-surface")
    expect(header).toContain("dark:[--color-focus-offset:var(--color-canvas)]")
  })

  it("puts the skip link before any other link, targeting a focusable #shell content id", () => {
    const html = render(<Shell navItems={navItems} brand="Acme" user={null}>the page</Shell>)
    const skipLink = html.match(/<a[^>]*data-e2e="shell-skip-link"[^>]*>[^<]*<\/a>/)?.[0] ?? ""
    expect(skipLink).toBeTruthy()
    const firstAnchor = html.match(/<a[^>]*>/)?.[0] ?? ""
    expect(skipLink.startsWith(firstAnchor)).toBe(true)
    const href = attr(skipLink, "href") ?? ""
    expect(href.startsWith("#")).toBe(true)
    const targetId = href.slice(1)
    const mainTag = html.match(/<main[^>]*>/)?.[0] ?? ""
    expect(attr(mainTag, "id")).toBe(targetId)
    expect(attr(mainTag, "tabindex")).toBe("-1")
    expect(html).toContain("the page")
  })

  it("names the mobile menu button by labels.menu, or Menu by default", () => {
    const menuButton = (labels?: { menu: string }) => {
      const html = render(
        <Shell navItems={navItems} brand="Acme" user={null} labels={labels}>page</Shell>,
      )
      return html.match(/<summary[^>]*data-e2e="shell-menu-button"[^>]*>/)?.[0] ?? ""
    }
    expect(attr(menuButton(), "aria-label")).toBe("Menu")
    expect(attr(menuButton({ menu: "Ouvrir le menu" }), "aria-label")).toBe("Ouvrir le menu")
  })

  it("takes a labels override for every string it prints", () => {
    const html = render(
      <Shell
        navItems={navItems}
        brand="Acme"
        user={user}
        onCollapsedChange={() => {}}
        labels={{
          menu: "Ouvrir le menu",
          nav: "Navigation principale",
          skipToContent: "Aller au contenu",
          userMenu: "Menu du compte",
          sidebarToggle: "Afficher le panneau",
        }}
      >
        page
      </Shell>,
    )
    expect(html).toContain("Ouvrir le menu")
    expect(html).toContain("Navigation principale")
    expect(html).toContain("Aller au contenu")
    // `userMenu` names the hydrated menu panel only: the no-JavaScript fallback's panel is not a
    // menu, so it carries no name (#537). The hydrated name is proven in a browser by "after
    // hydration Shell's open user menu panel is a menu named by labels.userMenu" in
    // `pages/checks/system.ts`, with the default label.
    expect(html).toContain('aria-label="Afficher le panneau"')
    expect(html).not.toContain("Toggle sidebar")
    expect(html).not.toContain("Skip to content")
    expect(html).not.toContain("Main navigation")
    expect(html).not.toContain("Account menu")
  })

  it("prints no visible text beyond the caller's own brand, nav items, status and children", () => {
    const html = render(
      <Shell
        navItems={[{ name: "Zzyzx", href: "/zzyzx" }]}
        brand={<span>Qwerty Corp</span>}
        status={<span>Frobnicate</span>}
        user={null}
      >
        <span>Widget content</span>
      </Shell>,
    )
    // "Skip to content" is the component's own fixed default text (see the labels-override test
    // above for proof it is not hard-coded past being overridable), so it is expected here too.
    const words = new Set(
      html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean),
    )
    expect(words).toEqual(
      new Set([
        "Qwerty",
        "Corp",
        "Zzyzx",
        "Frobnicate",
        "Widget",
        "content",
        "Skip",
        "to",
      ]),
    )
  })

  it("draws an item's action beside its link, never inside it, named by its label", () => {
    const opened: string[] = []
    const html = render(
      <Shell
        navItems={[{
          name: "Projects",
          href: "/projects",
          action: { label: "New project", onClick: () => opened.push("new") },
        }]}
        brand="Acme"
        user={null}
      >
        page
      </Shell>,
    )
    const actions = [
      ...html.matchAll(/<button[^>]*data-e2e="shell-nav-action"[^>]*>/g),
    ].map((m) => m[0])
    expect(actions).toHaveLength(2)
    for (const tag of actions) {
      expect(attr(tag, "aria-label")).toBe("New project")
      expect(attr(tag, "type")).toBe("button")
    }
    for (const link of linksTo(html, "/projects")) {
      expect(link).not.toContain("shell-nav-action")
      expect(link).not.toContain("<button")
    }
  })

  it("draws an action with an href as a link of its own", () => {
    const html = render(
      <Shell
        navItems={[{
          name: "Projects",
          href: "/projects",
          action: { label: "New project", href: "/projects/new", dataE2E: "new-project" },
        }]}
        brand="Acme"
        user={null}
      >
        page
      </Shell>,
    )
    const links = linksTo(html, "/projects/new")
    expect(links).toHaveLength(2)
    for (const link of links) {
      expect(attr(link, "aria-label")).toBe("New project")
      expect(attr(link, "data-e2e")).toBe("new-project")
    }
  })

  it("draws sidebarTop and sidebarBottom in the sidebar and in the drawer, naming each place", () => {
    const html = render(
      <Shell
        navItems={navItems}
        brand="Acme"
        user={null}
        sidebarTop={(place) => <span data-e2e={`top-${place}`}>switcher</span>}
        sidebarBottom={(place) => <span data-e2e={`bottom-${place}`}>filters</span>}
      >
        page
      </Shell>,
    )
    const sidebar = html.slice(html.indexOf('data-e2e="shell-sidebar"'))
    const drawer = html.slice(
      html.indexOf('data-e2e="shell-panel"'),
      html.indexOf('data-e2e="shell-sidebar"'),
    )
    expect(drawer).toContain('data-e2e="top-drawer"')
    expect(drawer).toContain('data-e2e="bottom-drawer"')
    expect(sidebar).toContain('data-e2e="top-sidebar"')
    expect(sidebar).toContain('data-e2e="bottom-sidebar"')
    for (const part of [drawer, sidebar]) {
      const nav = part.indexOf("<nav")
      expect(part.indexOf('data-e2e="top-')).toBeLessThan(nav)
      expect(part.indexOf('data-e2e="bottom-')).toBeGreaterThan(part.indexOf("</nav>"))
    }
  })

  it("draws no collapse button when onCollapsedChange is not given", () => {
    const html = render(<Shell navItems={navItems} brand="Acme" user={null}>page</Shell>)
    expect(html).not.toContain("shell-sidebar-toggle")
  })

  it("draws the collapse button with aria-expanded, controlling the desktop sidebar", () => {
    for (const collapsed of [false, true]) {
      const html = render(
        <Shell
          navItems={navItems}
          brand="Acme"
          user={null}
          collapsed={collapsed}
          onCollapsedChange={() => {}}
        >
          page
        </Shell>,
      )
      const button = html.match(/<button[^>]*data-e2e="shell-sidebar-toggle"[^>]*>/)?.[0] ?? ""
      expect(attr(button, "aria-label")).toBe("Toggle sidebar")
      expect(attr(button, "aria-expanded")).toBe(String(!collapsed))
      const aside = html.match(/<aside[^>]*>/)?.[0] ?? ""
      expect(attr(aside, "id")).toBe(attr(button, "aria-controls"))
      expect(attr(aside, "class")?.split(" ").includes("lg:flex")).toBe(!collapsed)
    }
  })

  it("merges a caller's class onto the root element without losing its own", () => {
    const html = render(
      <Shell navItems={navItems} brand="Acme" user={null} class="bg-red-500">page</Shell>,
    )
    const rootTag = html.match(/<div class="[^"]*">/)?.[0] ?? ""
    expect(rootTag).toContain("bg-red-500")
    expect(rootTag).toContain("min-h-screen")
  })
})
