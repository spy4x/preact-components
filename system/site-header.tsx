/**
 * `SiteHeader` — a public-site top bar: a brand slot, a handful of links, an optional call-to-action
 * slot, and a menu button that collapses the links into a `<details>` disclosure on small screens.
 *
 * It is the public-site sibling of the app shell's side navigation: that one is a signed-in
 * app's frame, this one is a landing page's top bar, and both share the mobile-panel open/close
 * behaviour in `mobile-panel.ts` rather than each writing their own.
 *
 * Props and ports only: `links`, `brand` and `actions` are exactly what the caller passes in, so
 * this file writes no href, no brand text and no business copy of its own. `brand` is rendered as
 * given rather than wrapped in an anchor this component would have to invent a `href` for — the
 * caller's own link, if it wants one, is part of what it hands to `brand`.
 */

import { cn } from "@spy4x/preact-cn"
import { IconBars3, IconExternalLink, type IconProps, IconXMark } from "@spy4x/preact-icons"
import type { ComponentChildren, ComponentType, JSX } from "preact"
import { useId } from "preact/hooks"
import { barFocusOffset, useMobilePanel } from "./mobile-panel.ts"
import { dataAttributes } from "@spy4x/preact-ui/data-attributes"
import { focusLeavesMenu, MENU_GROUP } from "@spy4x/preact-ui/dropdown"
import { isPlainClick } from "@spy4x/preact-ui/link"
import { useT } from "@spy4x/preact-ui/i18n"
import { translate } from "./i18n.ts"

/**
 * One link in {@link SiteHeaderProps.links}: `label`, `href`, optional `Icon`, `external`,
 * `externalHint`, and `data-*` attributes.
 */
export interface SiteHeaderLink {
  /** Any `data-*` attribute, such as an analytics event name, put on both copies of the link. */
  [dataAttribute: `data-${string}`]: string | undefined
  /** Visible text and the link's accessible name. */
  label: string
  href: string
  /** Rendered at `size-5` beside the label, in both the desktop row and the mobile panel. */
  Icon?: ComponentType<IconProps>
  /**
   * Marks a link that leaves the site: an icon follows the label. The link still opens in the same
   * tab; whether to leave the page is the visitor's choice, not this component's.
   */
  external?: boolean
  /**
   * Words a screen reader hears after the label of an `external` link, such as
   * `"(opens example.com)"`, since the icon is hidden from it. Printed only with `external`.
   */
  externalHint?: string
}

/**
 * Optional `SiteHeader` copy overrides: mobile `menu` button label and `<nav>` accessible `nav`
 * label.
 */
export interface SiteHeaderLabels {
  /**
   * The menu button's accessible name. Defaults to `"Menu"`.
   *
   * One fixed name rather than a pair that swaps with the panel's state — see the "one accessible
   * name" decision in `system/README.md`'s `SiteHeader` section for why: a name that encodes state
   * either announces that state twice once `aria-expanded` also carries it, or, for as long as no
   * script has run, keeps announcing "closed" for a menu a visitor's own click already opened.
   */
  menu?: string
  /** `aria-label` on both `<nav>` elements — the desktop row and the mobile panel's copy of it. */
  nav?: string
}

export interface SiteHeaderProps {
  /** Any `data-*` attribute, such as an analytics event name, put on the root `<header>`. */
  [dataAttribute: `data-${string}`]: string | undefined
  /**
   * The links, in display order. Rendered once inline for large screens and once in the panel.
   * Empty or left out, the bar draws no `<nav>` and no menu button: just `brand` and `actions`, the
   * top bar of a single-page tool.
   */
  links?: readonly SiteHeaderLink[]
  /** Compared against every link's `href` to mark the current page. No link is current by default. */
  currentPath?: string
  /** The logo/name slot. Rendered exactly as given — this component adds no anchor around it. */
  brand: ComponentChildren
  /**
   * A trailing slot, e.g. a "Book a call" button. Rendered once, beside the menu button, and stays
   * visible at every width — unlike `links`, it is not re-drawn inside the panel: a caller's own
   * element can only ever be mounted once, so the panel carries the links this component itself
   * redraws from data and leaves `actions` where it already is.
   */
  actions?: ComponentChildren
  /** Content after the phone navigation, rendered once and only when there are links. */
  phoneMenuFooter?: ComponentChildren
  labels?: SiteHeaderLabels
  /** Utilities merged over the root `<header>`'s own. */
  class?: string
}

/**
 * Whether `href === currentPath` (exact match, no prefix matching).
 *
 * Exact string equality, on purpose: a prefix match would mark `/docs` current while `/docs/intro`
 * is on screen, which is right for some site structures and wrong for others, and this component has
 * no way to know which. A caller whose routes want prefix matching normalises `currentPath` (or a
 * link's `href`) before handing it in.
 */
export function isCurrentLink(href: string, currentPath: string | undefined): boolean {
  return currentPath !== undefined && href === currentPath
}

const linkClasses = "flex items-center gap-2 text-sm font-medium text-muted hover:text-foreground"
const activeLinkClasses = "text-foreground"

function SiteHeaderNavLink(
  { link, currentPath, onClick }: {
    link: SiteHeaderLink
    currentPath: string | undefined
    /**
     * Given only to the instance inside the mobile panel: a plain click closes the panel first, and
     * the link grows to a 44 px touch target.
     */
    onClick?: (event: MouseEvent) => void
  },
): JSX.Element {
  const { label, href, Icon, external, externalHint } = link
  const current = isCurrentLink(href, currentPath)

  return (
    <a
      {...dataAttributes(link)}
      href={href}
      aria-current={current ? "page" : undefined}
      class={cn(linkClasses, onClick && "min-h-11", current && activeLinkClasses)}
      onClick={onClick}
    >
      {Icon && <Icon class="size-5" />}
      {label}
      {external && <IconExternalLink class="size-4" aria-hidden="true" />}
      {external && externalHint && <span class="sr-only">{` ${externalHint}`}</span>}
    </a>
  )
}

/**
 * A public site's top bar keeps `brand` at the start and `actions` at the end at every width,
 * with `links` inline in the middle from `lg` up and behind a `<details>` menu button that appears
 * only below `lg` when there are links.
 * Start and end follow the reading direction, so they swap sides on a right-to-left page.
 * The menu button shows only below `lg`.
 *
 * **`links` is reachable with no JavaScript.** `<details>`/`<summary>` opens and closes on a native
 * click with no script running at all, so every link is reachable before hydration and with scripts
 * off — `pages/checks/system.ts` proves it by disabling script execution and pressing the button.
 * What JavaScript adds, through `useMobilePanel`, is Escape closing the panel and returning focus to
 * the button, the panel closing itself on a plain click on a link from `links` (a click with Ctrl,
 * Cmd, Shift or Alt leaves it open), and an `aria-expanded` kept
 * in step with the disclosure's own state. This component adds one more: the panel closes when focus
 * moves out of it, as when Tab passes its last link, so it never hides the focused control. None of
 * that is needed to open the panel or reach a link inside it, and Chromium already exposes the
 * disclosure's open/closed state natively regardless.
 *
 * **The panel overlays the page instead of pushing it down.** Its content is positioned
 * `absolute` against the `<header>` (`position: relative`), spanning the header's full width, so
 * opening it never changes the height of the bar above it or moves `brand` or `actions` — measured
 * in `pages/checks/system.ts` by asserting the header's own height and the brand's position are the
 * same whether the panel is open or closed.
 *
 * **`links` is redrawn from data rather than duplicated as markup.** The desktop row and the panel
 * each call the same internal link renderer over `links`, which is what lets both exist at once
 * without a caller's own vnode ever being mounted twice — `actions`, being the caller's own element
 * rather than data this component owns, is rendered exactly once for the same reason.
 *
 * **The icon swap costs no JavaScript either.** `group-open:` is a Tailwind variant compiled from
 * the `<details>` element's own `[open]` attribute, so the hamburger and the X swap in CSS the
 * moment the browser opens the disclosure, whether or not the bundle has run.
 *
 * **The two `<nav>`s never coexist in the accessibility tree.** The desktop row is `hidden` below
 * `lg` and the `<details>` is `hidden` at `lg` and up, so exactly one is ever `display`ed — the
 * other is removed from the tree entirely rather than merely hidden behind `aria-hidden`, which is
 * what keeps two landmarks sharing one `aria-label` from ever being announced at the same time.
 *
 * **One menu open at a time.** The `<details>` joins `Dropdown`'s `MENU_GROUP`, so opening it
 * closes an open `Dropdown` in `actions`, such as a `LanguagePicker` menu, and opening that closes
 * this, with or without JavaScript.
 *
 * **No links, no navigation.** With `links` empty or left out, neither `<nav>` nor the menu button
 * is drawn, since a button that opens an empty panel is a dead control: the bar is `brand` at the
 * start and `actions` at the end, a single-page tool's top bar.
 */
export function SiteHeader(props: SiteHeaderProps): JSX.Element {
  const { links = [], currentPath, brand, actions, phoneMenuFooter, labels, class: className } =
    props
  const hasLinks = links.length > 0
  const translator = useT()
  const menuLabel = labels?.menu ?? translate(translator, "SiteHeader.menu", "Menu")
  const navLabel = labels?.nav ?? translate(translator, "SiteHeader.nav", "Main navigation")
  const panelId = useId()

  const { open, detailsRef, triggerRef, handleToggle, close } = useMobilePanel()

  return (
    <header
      {...dataAttributes(props)}
      class={cn(
        "relative border-b border-subtle bg-surface dark:bg-canvas print:hidden",
        barFocusOffset,
        className,
      )}
    >
      <div class="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
        <div class="flex items-center gap-2">{brand}</div>

        {hasLinks && (
          <nav aria-label={navLabel} class="hidden lg:flex lg:items-center lg:gap-6">
            {links.map((link, index) => (
              <SiteHeaderNavLink
                key={`${index}-${link.href}`}
                link={link}
                currentPath={currentPath}
              />
            ))}
          </nav>
        )}

        <div class="flex items-center gap-3">
          {actions}

          {hasLinks && (
            <details
              ref={detailsRef}
              class="group lg:hidden"
              name={MENU_GROUP}
              onToggle={handleToggle}
              onFocusOut={({ currentTarget, relatedTarget }) => {
                if (currentTarget.open && focusLeavesMenu(currentTarget, relatedTarget)) {
                  close(false)
                }
              }}
            >
              <summary
                ref={triggerRef}
                aria-expanded={open}
                aria-controls={panelId}
                aria-label={menuLabel}
                class="flex size-11 cursor-pointer list-none items-center justify-center rounded-md text-muted hover:bg-hover focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus focus-visible:outline-hidden sm:size-9 [&::-webkit-details-marker]:hidden"
                data-e2e="site-header-menu-button"
              >
                <IconBars3 class="size-6 group-open:hidden" aria-hidden="true" />
                <IconXMark class="hidden size-6 group-open:block" aria-hidden="true" />
              </summary>

              <div
                id={panelId}
                class={cn(
                  "absolute inset-x-0 top-full z-10 border-b border-subtle bg-surface px-4 py-4 shadow-popover dark:bg-canvas sm:px-6",
                  phoneMenuFooter != null &&
                    "max-h-[calc(100dvh-100%)] overflow-y-auto scroll-py-4",
                )}
                data-e2e="site-header-panel"
              >
                <nav aria-label={navLabel} class="flex flex-col gap-3">
                  {links.map((link, index) => (
                    <SiteHeaderNavLink
                      key={`${index}-${link.href}`}
                      link={link}
                      currentPath={currentPath}
                      onClick={(event) => {
                        if (isPlainClick(event)) close(false)
                      }}
                    />
                  ))}
                </nav>
                {phoneMenuFooter}
              </div>
            </details>
          )}
        </div>
      </div>
    </header>
  )
}
