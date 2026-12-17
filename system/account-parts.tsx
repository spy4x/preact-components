/**
 * The parts `AccountMenu` and `AppShell`'s phone sheet share: the role badge, the identity row
 * (avatar, name, e-mail, badge), the language row's content and the renderer of one account
 * item. Internal to this package, so it is not in the package's exports; `account-menu.tsx`
 * re-exports `AccountTag`.
 *
 * @module
 */

import { cn } from "@spy4x/preact-cn"
import { IconGlobe } from "@spy4x/preact-icons"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Badge } from "@spy4x/preact-ui/badge"
import { languageName } from "@spy4x/preact-ui/language-picker"
import { textDirection } from "@spy4x/platform/universal/i18n"
import type { ComponentChildren, ComponentType, JSX } from "preact"
import type { AccountMenuItem, AccountMenuLanguage, AccountMenuUser } from "./account-menu.tsx"

/** The neutral role badge `AccountMenuProps.tag` draws. */
export function AccountTag({ tag }: { tag: string }): JSX.Element {
  return (
    <Badge
      text={tag}
      tone="neutral"
      class="rounded-[var(--radius-control,0.375rem)] px-1 py-0 leading-4"
    />
  )
}

/**
 * Who is signed in, on one row: the decorative avatar (`alt=""`, as the name is printed beside it),
 * then the name with the tag after it, and the e-mail under them. A fragment, so the caller's own
 * flex row (a trigger, a menu header, the sheet's header) lays it out. With `wrap`, as in a menu's
 * or the sheet's header, a long e-mail breaks onto more lines instead of ending in an ellipsis,
 * so the whole address can be read: after the `@` and before each dot, or inside a part only when
 * that part alone is wider than the column. A left-to-right run keeps a line's leading dot before
 * its part in a right-to-left language. A trigger keeps it on one line.
 */
export function AccountIdentity(
  { user, tag, wrap = false }: { user: AccountMenuUser; tag?: string; wrap?: boolean },
): JSX.Element {
  return (
    <>
      <Avatar name={user.name} src={user.avatarUrl} size="sm" alt="" />
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="flex min-w-0 items-center gap-2">
          <span class="truncate text-sm font-medium text-foreground">{user.name}</span>
          {tag && <AccountTag tag={tag} />}
        </span>
        {user.email && (
          <span class={cn("text-xs text-muted", wrap ? "break-words" : "truncate")}>
            {wrap
              ? (
                <span dir="ltr">
                  {user.email.split(/(?<=@)|(?=\.)/).flatMap((part, index) =>
                    index === 0 ? part : [<wbr key={index} />, part]
                  )}
                </span>
              )
              : user.email}
          </span>
        )}
      </span>
    </>
  )
}

/**
 * The language row's content: `IconGlobe`, the label, and the language in use (`current`, else
 * `automatic`) at the row's end, named in itself with its own `lang` and `dir`. A fragment, so the
 * menu item or the sheet row around it lays it out.
 */
export function AccountLanguage(
  { label, language }: { label: string; language: AccountMenuLanguage },
): JSX.Element {
  const inUse = language.current ?? language.automatic
  return (
    <>
      <IconGlobe class="size-4" aria-hidden="true" />
      <span>{label}</span>
      {inUse && (
        <span class="notranslate ms-auto ps-4 text-muted" lang={inUse} dir={textDirection(inUse)}>
          {languageName(inUse)}
        </span>
      )}
    </>
  )
}

/** What {@link AccountEntry} hands its control: a link, a submit button or a plain button. */
export interface AccountControlProps {
  href?: string
  navigate?: (href: string) => void
  onClick?: () => void
  type?: "button" | "submit"
  /** The item's {@link AccountMenuItem.keyshortcuts}, to announce and show; never bound. */
  keyshortcuts?: readonly string[]
  /** The item's {@link AccountMenuItem.busy}: a spinner, busy and unavailable, presses ignored. */
  busy?: boolean
  /** The press leaves the menu or the sheet open: the item was given `busy`, true or false. */
  keepOpen?: boolean
  dataE2E?: string
  children: ComponentChildren
}

/**
 * One account item: a form post when it has an `action`, the given control as a link or a button
 * otherwise. The menu's control is `DropdownItem`, the sheet's a row of its own. A link with
 * `reload` gets no `navigate`, so its click loads the page.
 *
 * The form carries `role="none"`, so the accessibility tree keeps the submit button as the item
 * itself, the way `Dropdown` expects its items to sit in a wrapper with no role of its own.
 * The post needs no client code; once hydrated, an `onClick` cancels it and runs instead.
 */
export function AccountEntry(
  { item, navigate, Control }: {
    item: AccountMenuItem
    navigate?: (href: string) => void
    Control: ComponentType<AccountControlProps>
  },
): JSX.Element {
  const { label, href, action, method = "post", onClick, reload, keyshortcuts, busy, dataE2E } =
    item
  const keepOpen = busy !== undefined
  if (action === undefined) {
    return (
      <Control
        href={href}
        navigate={reload ? undefined : navigate}
        onClick={onClick}
        keyshortcuts={keyshortcuts}
        busy={busy}
        keepOpen={keepOpen}
        dataE2E={dataE2E}
      >
        {label}
      </Control>
    )
  }
  return (
    <form
      method={method}
      action={action}
      role="none"
      onSubmit={(event) => {
        // A busy item's click is cancelled already; this also stops `requestSubmit()`.
        if (busy) return event.preventDefault()
        if (!onClick) return
        event.preventDefault()
        onClick()
      }}
    >
      <Control
        type="submit"
        keyshortcuts={keyshortcuts}
        busy={busy}
        keepOpen={keepOpen}
        dataE2E={dataE2E}
      >
        {label}
      </Control>
    </form>
  )
}
