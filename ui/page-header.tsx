import type { ComponentChildren, ComponentType, JSX } from "preact"
import { IconArrowLeft, IconEllipsisVertical, type IconProps } from "@spy4x/preact-icons"
import { Button, buttonClasses, type ButtonVariant } from "./button.tsx"
import { Dropdown } from "./dropdown.tsx"
import type { HotkeyProps } from "./hotkeys.ts"
import { TOUCH_TARGET } from "./touch-target.ts"
import { useLabels } from "./i18n.tsx"

export { TOUCH_TARGET }

/** What {@link PageHeader} takes. */
export interface PageHeaderProps {
  /**
   * The page's heading. On a phone it wraps to at most two lines, from `sm` up it keeps to one; a
   * longer one ends in an ellipsis, and the full text is its tooltip.
   */
  title: string
  /**
   * Level of the heading, `<h1>` to `<h6>`. Defaults to `1`. Pick another when the page already
   * has its `<h1>`; the look stays the same.
   */
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6
  /**
   * Drawn inside the heading in place of `title`, such as a field that renames in place. PageHeader does
   * not truncate it: give it `min-w-0` and truncate inside, as `InlineEdit` does.
   */
  heading?: ComponentChildren
  /**
   * Quiet text under the title, such as what the page is for. Unlike the title it is never cut: it
   * wraps in full at every width, and a long word breaks rather than overflows.
   */
  subtitle?: ComponentChildren
  /** A small picture before the title, such as a group's mark. Decoration: name it in `title`. */
  mark?: ComponentChildren
  /** A link back to the parent page, drawn as an arrow before the title. `label` is its name. */
  back?: { href: string; label: string }
  /** Follows `back` without a page load: the app's router. Left out, the link loads the page. */
  navigate?: (href: string) => void
  /** The page's one primary action, usually a {@link PageAction}. */
  action?: ComponentChildren
  /**
   * The page's supplementary actions, as `DropdownItem`s. Given, they sit behind one "More
   * actions" button (three dots) after the primary action.
   */
  menu?: ComponentChildren
  /** The overflow button's accessible name. Defaults to `"More actions"`. */
  menuLabel?: string
  /** `data-e2e` of the overflow button. */
  menuDataE2E?: string
  /** `data-e2e` of the heading. */
  titleDataE2E?: string
  /** `data-e2e` of the subtitle. */
  subtitleDataE2E?: string
}

/** The English words of `PageHeader`, each one a prop of its own. */
const PAGE_HEADER_LABELS: Required<Pick<PageHeaderProps, "menuLabel">> = {
  menuLabel: "More actions",
}

/**
 * The header a page starts with: an optional back arrow, the title (and a subtitle) at the start,
 * the primary action and an optional "More actions" menu at the end.
 *
 * The title takes up to two lines on a phone and one from `sm` up, ending in an ellipsis if cut.
 * The actions move together to the end of a new row when they would leave a long title less than
 * 160 px on a phone, or any title less than 64 px from `sm` up.
 * The subtitle is never cut: it wraps in full under the title at every width, and the back arrow,
 * the mark and any actions beside the title stay centred on its first line.
 * With the `heading` slot set, the row centres its items on the whole column instead, as before.
 * The root carries no margin: the space under it is the parent's gap.
 *
 * @param props See {@link PageHeaderProps}.
 */
export function PageHeader(
  {
    title,
    headingLevel = 1,
    heading,
    subtitle,
    mark,
    back,
    navigate,
    action,
    menu,
    menuLabel: menuLabelProp,
    menuDataE2E,
    titleDataE2E,
    subtitleDataE2E,
  }: PageHeaderProps,
): JSX.Element {
  const { menuLabel } = useLabels(
    "PageHeader",
    PAGE_HEADER_LABELS,
    { menuLabel: menuLabelProp },
  )
  const Heading = `h${headingLevel}` as "h1"
  // A heading slot (an `InlineEdit`) is a control's height itself, so its row centres as before.
  const slot = heading !== undefined
  const lineUp = !slot && (back || action || menu) ? LINE_UP_WITH_CONTROLS : ""
  return (
    <header
      class={`flex min-w-0 flex-wrap ${slot ? "items-center" : "items-start"} gap-3 ${TITLE_LINE}`}
      data-e2e="page-header"
    >
      {back && (
        <Button
          href={back.href}
          navigate={navigate}
          variant="icon"
          size="md"
          aria-label={back.label}
          class={`-ms-2 ${TOUCH_TARGET}`}
          data-e2e="page-back"
        >
          <IconArrowLeft class="size-5" aria-hidden="true" />
        </Button>
      )}
      {mark && <div class={`flex h-(--title-line) shrink-0 items-center ${lineUp}`}>{mark}</div>}
      <div class={`min-w-0 grow sm:basis-16 ${lineUp}`}>
        {
          /* On a phone this column asks for the width of its words, at most 160 px, so the actions
            wrap before a long title gets less and a short one keeps them beside it. `min-w-full`
            counts as 0 for that request, then beats `max-w-40` and fills the column. The subtitle's `w-0` keeps it out of
            the request the same way. */
        }
        <div class="flex min-w-full max-w-40 sm:max-w-none flex-col gap-1 [text-align:left] [text-align-last:left] [&:dir(rtl)]:[text-align:right] [&:dir(rtl)]:[text-align-last:right]">
          {
            /* The plain title is cut short in its own span: clipping on the heading would clip the
              focus ring of whatever the heading slot puts there. `dir="auto"` gives the span the
              direction of its own words and `text-start` lines its lines up with their start, so a
              long Latin title in an Arabic page keeps its start and loses its end to the ellipsis.
              Chromium draws the two-line clamp's ellipsis just past the last line's end: a line
              pushed against its end edge, as aligning it to the page's start does when the words
              run the other way, leaves no room there and the ellipsis is clipped away. A page change
              focuses the heading, so it is only as wide as what it holds, title or slot, and its
              focus ring hugs the words: `self-start` sets it at the page's start, left or right, and
              `max-w-full` caps it at the column, so a long title still fills the column and is cut.
              This column's `text-align-last` sets the last line of a title that wraps uncut at the
              page's start; the clamp's last visible line is not the text's last, so it keeps its
              own start. The subtitle is never cut, so it has no ellipsis to keep in view: the
              column's `text-align`, a side rather than a start, sets every one of its lines at the
              page's start, as `text-align-last` sets its last. (`match-parent` would say the same,
              but Chromium ignores it unprefixed.) The header lines its items up at the top, so a
              long subtitle never pushes the controls down; with controls, the column and the mark
              move down until the title's first line is centred on them. A `heading` slot is a
              control's height itself: that row centres its items and takes no margin. */
          }
          <Heading
            class="min-w-0 max-w-full self-start text-xl font-medium text-foreground sm:text-2xl"
            title={title}
            data-e2e={titleDataE2E}
          >
            {heading ?? <span dir="auto" class={OWN_DIRECTION}>{title}</span>}
          </Heading>
          {subtitle && (
            <p
              dir="auto"
              class={`${WRAPS_IN_FULL} w-0 min-w-full text-sm text-muted sm:w-auto`}
              data-e2e={subtitleDataE2E}
            >
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {(action || menu) && (
        <div class="flex shrink-0 ms-auto max-w-full items-center gap-2">
          {action}
          {menu && <MoreMenu label={menuLabel} dataE2E={menuDataE2E}>{menu}</MoreMenu>}
        </div>
      )}
    </header>
  )
}

/** What {@link MoreMenu} takes. */
export interface MoreMenuProps {
  /**
   * The button's accessible name and the menu's, such as `"More actions"` or
   * `` `Actions for ${name}` `` on a row. Required: the button shows only three dots.
   */
  label: string
  /** `data-e2e` of the button. */
  dataE2E?: string
  /** The menu's `DropdownItem`s. */
  children: ComponentChildren
}

/**
 * The title's text in its own direction, set from its own start and cut short at its own end with
 * an ellipsis: at most two lines on a phone, where a long word breaks rather than overflows, and
 * one line from `sm` up, where `white-space: nowrap` leaves the clamp nothing to clamp. Its last
 * line follows the header column's `text-align-last`, the page's start: the second line of a title
 * that runs against the page's direction and fits in two lines uncut lines up with the page, as a
 * short title's heading does by sitting at the column's start.
 */
const OWN_DIRECTION = "line-clamp-2 break-words text-start sm:block sm:truncate"

/**
 * The subtitle's text, never cut: it wraps in full and a long word breaks rather than overflows.
 * Every line starts at the page's start, whichever way its own words run, through the column's
 * `text-align`, which it inherits as a side, not as its own start.
 */
const WRAPS_IN_FULL = "break-words"

/**
 * `--title-line`: the height of one line of the title, from the same theme values as its
 * `text-xl sm:text-2xl`, so it follows a script's taller lines, as Arabic's are. The mark sits in
 * a box this tall, centred on the title's first line.
 */
const TITLE_LINE = "[--title-line:calc(var(--text-xl)*var(--text-xl--line-height))] " +
  "sm:[--title-line:calc(var(--text-2xl)*var(--text-2xl--line-height))]"

/**
 * Moves the title column and the mark down by half of what the controls (a 44 px touch target on
 * a phone, 36 px from `sm` up, as `TOUCH_TARGET` sets) stand taller than the title's 28 px or
 * 32 px first line, on the spacing scale, so that line is centred on them to within 1 px. Only a
 * header with controls takes it: one without keeps the height of its text.
 */
const LINE_UP_WITH_CONTROLS = "mt-2 sm:mt-px"

/**
 * A three-dots button that opens a menu of `DropdownItem`s: the overflow menu of a page header or
 * of one row in a list. It is a {@link Dropdown} with an icon trigger of the phone touch size.
 *
 * @param props See {@link MoreMenuProps}.
 */
export function MoreMenu({ label, dataE2E, children }: MoreMenuProps): JSX.Element {
  return (
    <Dropdown
      triggerLabel={label}
      menuLabel={label}
      triggerDataE2E={dataE2E}
      triggerClasses={buttonClasses("icon", "md", TOUCH_TARGET)}
      trigger={<IconEllipsisVertical class="size-5" aria-hidden="true" />}
    >
      {children}
    </Dropdown>
  )
}

/** What {@link PageAction} takes: `href` makes it a link, otherwise it is a button. */
export interface PageActionProps extends HotkeyProps {
  /** Visible at every width and used as the accessible name. */
  label: string
  /** Decorative icon beside the label. */
  Icon: ComponentType<IconProps>
  /** Makes the action a link to this address. */
  href?: string
  /** Follows `href` without a page load: the app's router. */
  navigate?: (href: string) => void
  /** Runs on a press of the button form. */
  onClick?: () => void
  /** The button's look. Defaults to `"primary"`. */
  variant?: ButtonVariant
  disabled?: boolean
  /** `data-e2e` of the link or button. */
  dataE2E?: string
  /** Keys the app binds itself, shown and announced only; see `ButtonProps.keyshortcuts`. */
  keyshortcuts?: readonly string[]
}

/**
 * A page header's primary action, with an icon and a visible label at every width.
 *
 * Long labels wrap inside the button or link.
 *
 * @param props See {@link PageActionProps}.
 */
export function PageAction(
  {
    label,
    Icon,
    href,
    navigate,
    onClick,
    variant = "primary",
    disabled,
    dataE2E,
    hotkey,
    hotkeyHint,
    kbdLabels,
    keyshortcuts,
  }: PageActionProps,
): JSX.Element {
  const keys = { hotkey, hotkeyHint, kbdLabels, keyshortcuts }
  const content = (
    <>
      <Icon class="size-5 shrink-0" aria-hidden="true" />
      <span class="wrap-anywhere">{label}</span>
    </>
  )
  return href !== undefined
    ? (
      <Button
        href={href}
        navigate={navigate}
        variant={variant}
        disabled={disabled}
        class={TOUCH_TARGET}
        data-e2e={dataE2E}
        {...keys}
      >
        {content}
      </Button>
    )
    : (
      <Button
        type="button"
        variant={variant}
        onClick={onClick}
        disabled={disabled}
        class={TOUCH_TARGET}
        data-e2e={dataE2E}
        {...keys}
      >
        {content}
      </Button>
    )
}
