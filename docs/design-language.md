# Design language

The main rules below, one line each: [design-rules.md](./design-rules.md). Read that first; the
Storefront section, the Component patterns table and Taste are only here.

One house style for every app built on this library, so that a person who uses two of them can
tell they were made by the same hand, and can still tell at a glance which app they are in.

The rule in one sentence: **everything is shared except the brand hue** (plus, for the owner's
personal sites only, a warm neutral palette and a serif display face). Type, spacing, radius,
elevation, motion, icons, components, layouts and words are the same everywhere.

This page decides what an app looks like. The library already implements most of it: the tokens
in [`theme/README.md`](../theme/README.md), the spacing rules in [`spacing.md`](./spacing.md), and
the components in the [live guide](https://ui.antonshubin.com). Where this page
asks for something the library cannot do yet, "What the library still lacks" at the end says so.

## Why one language

The apps grew one at a time, and each one picked its own look: five accents, five font setups,
three dark palettes and card radii from 12 to 16 px. A person moving from the Seed site to the Seed
app changed font, dark palette and logo on one click. Each app also carried its own copies of
buttons, cards and menus, so a fix in the library reached some apps and not others. A shared
language fixes both: the apps feel related, and the work of making one look good is done once.

## What every app shares

### Type

- **Font: Geist Sans for all text, Geist Mono for code, numbers in tables are Geist Sans with
  tabular figures.** Geist is built for interfaces, is tight without being cold, has a matching
  mono, and ships as one variable file per family, so every weight costs nothing extra. Inter was
  the alternative; it is on every second product and gives no identity.
- **Self-hosted, never loaded from a font CDN at run time.** Variable woff2, subset to the scripts
  the app needs, `font-display: swap` with a metric-matched fallback face so the swap does not move
  the layout. Preload the sans file only. A font CDN leaks every visit to a third party, needs a
  wider Content Security Policy, and fails offline, which an offline-first app cannot accept.
- **Set it once per app**, in the app's own `@theme` block, because the library declares no font
  token ([`theme/README.md`](../theme/README.md), "Fonts"):

  ```css
  @theme {
    --font-sans: "Geist", "Geist Fallback", ui-sans-serif, system-ui, sans-serif;
    --font-mono: "Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  ```

- **Weights:** 400 body, 500 labels, buttons and in-app headings, 600 marketing headings, 700 a
  marketing hero only, 800 a storefront's display headline and a story tile's typographic cover
  only ("Storefront" below).
- **Arabic: Noto Sans Arabic, loaded only for Arabic letters.** Geist has no Arabic letters, and
  a system fallback draws them in whatever face the device has. Noto Sans Arabic is a variable
  face under the OFL with a weight axis, so 400 to 700 cost one file, and its plain, open shapes
  sit well beside Geist; IBM Plex Sans Arabic was the alternative, but it ships one file per
  weight. Self-host the Arabic subset (`noto-sans-arabic-arabic-wght-normal.woff2` from the pinned
  `@fontsource-variable/noto-sans-arabic` npm package, about 166 kB, with its `LICENSE` beside it)
  and declare it with a `unicode-range` of the Arabic blocks alone, so a page without an Arabic
  letter never downloads it. List it right after Geist, before any fallback that has Arabic
  letters of its own, and do not preload it:

  ```css
  @font-face {
    font-family: "Noto Sans Arabic";
    font-weight: 100 900;
    font-display: swap;
    src: url("/fonts/noto-sans-arabic-arabic-wght-normal.woff2") format("woff2");
    unicode-range: U+0600-06FF, U+0750-077F, U+0870-08FF, U+FB50-FDFF, U+FE70-FEFF,
      U+102E0-102FF, U+10E60-10E7F, U+10EC0-10EFF, U+1EE00-1EEFF;
  }

  @theme {
    --font-sans: "Geist", "Noto Sans Arabic", "Geist Fallback", ui-sans-serif, system-ui, sans-serif;
  }
  ```

  The range leaves out the punctuation the upstream file also covers (U+200C-200E, U+2010-2011,
  U+204F, U+2E41), which an English page can hold. Under `:lang(ar)` the preset (`theme/preset.css`)
  sets letter-spacing to 0 and every `tracking-*` step with it, because tracking pulls joined
  letters apart; gives each `text-*` size a line about a quarter rem taller, for the marks above
  and below the letters; and keeps `em`, `i` and `italic` upright, because Arabic has no italic.
  The rule needs `lang="ar"` on the page or the element, and `.theme-base` on `<body>`.

- **Japanese: lines break between phrases.** Under `:lang(ja)` the preset sets
  `word-break: auto-phrase`, so a balanced heading never splits a word across lines (#1142).
  Chromium supports it; other browsers ignore it and keep breaking between any two characters.

- **Scale.** Tailwind's own sizes only, never an arbitrary `text-[17px]`:

  | Role                                         | Phone       | From `lg`   | Weight and tracking     |
  | -------------------------------------------- | ----------- | ----------- | ----------------------- |
  | Storefront display `h1`                      | `text-6xl`  | `text-9xl`  | 800, `tracking-tighter` |
  | Storefront item name                         | `text-4xl`  | `text-4xl`  | 800, `tracking-tighter` |
  | Marketing hero `h1` (`PageHero size="home"`) | `text-4xl`  | `text-6xl`  | 700, `tracking-tight`   |
  | Marketing page `h1`                          | `text-3xl`  | `text-5xl`  | 600, `tracking-tight`   |
  | Marketing section `h2`                       | `text-2xl`  | `text-4xl`  | 600, `tracking-tight`   |
  | Public tool page `h1` (booking)              | `text-2xl`  | `text-3xl`  | 600, `tracking-tight`   |
  | App page title (`PageHeader`)                | `text-xl`   | `text-2xl`  | 500                     |
  | App section title (`Section`, card)          | `text-base` | `text-lg`   | 500                     |
  | Lead paragraph                               | `text-lg`   | `text-xl`   | 400, muted              |
  | Body                                         | `text-base` | `text-base` | 400                     |
  | Secondary, table cell                        | `text-sm`   | `text-sm`   | 400, muted where quiet  |
  | Rail and tab bar label                       | `text-xs`   | `text-xs`   | 500                     |
  | Eyebrow above a marketing `h2`               | `text-sm`   | `text-sm`   | 500, mono, accent text  |
  | Code                                         | `text-sm`   | `text-sm`   | Geist Mono 400          |

  The phone tab bar label stays at `text-xs` on purpose, since it sits under its icon in a fifth of
  the width. Five equal tabs at 360 px leave each label about 69 px: "Transactions" needs about
  80 px at `text-sm`, while at `text-xs` it needs about 69 px. Tabs share the bar equally while
  every label fits; a longer word widens its tab and narrows the others, up to 2/5 of the bar (half
  of a bar of two tabs), and only past that truncates.

- **Measure.** Paragraphs at most `max-w-lg` (512 px, about 65 characters of Geist at 16 px;
  `max-w-2xl` gives about 88). Headings use `text-balance`, paragraphs `text-pretty`.
- **Case.** Sentence case for every heading, button, label and menu item. Uppercase only for the
  tiny labels the library already draws that way (a table group), with
  `tracking-wide`.

### Spacing and width

- The library's scale and named gaps, nothing else: `0 px 1 2 3 4 6 8 12 16`
  ([`spacing.md`](./spacing.md)). Pages are built from `Page`, `Section`, `Stack`, `Cluster` and
  `Grid`; a component's root carries no margin.
- Section bands on a marketing page are `py-12` on phones and `py-16` from `lg`; a hero adds
  nothing larger. `py-20` and `py-24` are not on the scale.
- Content widths, by what the column holds:

  | Column                                | Width       |
  | ------------------------------------- | ----------- |
  | Sign-in, sign-up, a one-form page     | `max-w-md`  |
  | Reading text, such as an article body | `max-w-lg`  |
  | A settings or account page            | `max-w-2xl` |
  | Lists, tables, dashboards in an app   | `max-w-5xl` |
  | Marketing sections                    | `max-w-6xl` |

  Inputs never stretch across a wide column.

### Shape, elevation and surfaces

- **Radius: the library's three tokens, unchanged in every app.** `--radius-control` 6 px for a
  field or chip, `--radius-primary` 8 px for a button, `--radius-card` 12 px for a card, a dialog,
  a screenshot frame. Pills (`rounded-full`) for avatars, badges and toggle chips only. An app
  does not override them: radius changes how an app feels more than any colour does, so it stays
  the same everywhere. A device bezel is exempt: the phone body in `WindowFrame` is `rounded-2xl`,
  while the screen inside keeps the card radius. The phone's screen is at least 9:19, not
  fixed: a taller screenshot makes the frame taller, so its bottom line always shows.
- **Surfaces: two steps.** The page is `--color-canvas`, a card is `--color-surface` one step
  lighter, with a 1 px `--color-border-subtle` hairline. That step does most of the work a shadow
  would.
- **Shadows: two.** `--shadow-raised` on a card in the light palette only; `--shadow-popover` on a
  menu, dialog or tooltip. In the dark palette a card has no shadow (it cannot show on near-black);
  a raised frame there gets a 1 px border and an inner top highlight instead.
- **No card inside a card**, no card around a single line, no dashed box inside a card: an empty
  section inside a card is `<EmptyState inset />`, in the place of its `CardBody`.

### Motion

- **Only motion that explains a change.** Colour and border transitions on hover and focus at
  150 ms; a menu, dialog or toast enters in 150 to 200 ms with `ease-out` and leaves faster. A
  linked card may lift by 1 px on hover.
- **Never:** scroll-triggered reveals, parallax, bouncing, a spinner that holds content back for
  effect, an animation longer than 300 ms.
- **Reduced motion is honoured everywhere:** transitions and transforms sit under
  `@media (prefers-reduced-motion: no-preference)`, and so does `scroll-behavior: smooth`.

Tailwind's `duration-150` and `ease-out` express all of this; there are no motion tokens.

### Icons

- **Only `@spy4x/preact-icons`**: no emoji as icons, no second icon set, no hand-pasted SVG. An
  icon that is missing is added to the library.
- **Outline style on a 24-unit grid**, `size-5` beside text and `size-4` inside a dense row, drawn
  in `currentColor` so it takes the text colour. A filled glyph only for a selected state.
- **`size-4` in a palette row:** a `CommandPalette` row's icon is `size-4` and muted, the selected
  colour on the highlighted row; every row of its group keeps the slot, so the labels line up.
- **An icon never stands alone without a name:** a label beside it, or an accessible name on the
  icon-only button and a tooltip for sighted users.
- **Directional glyphs mirror on their own:** chevrons, side arrows, undo and redo, logout, list
  and external link flip under `dir="rtl"`; every other glyph keeps its drawing (the icons README,
  "Right to left").

### Colour, apart from the brand hue

- **Neutrals** are the library's grays: canvas, surface, three border strengths, foreground,
  muted. An app draws with the token classes (`bg-surface`, `text-muted`, `border-subtle`), never
  with a fixed `gray-*`, `white` or `black` (the theme README, "Replacing fixed colours", lists the
  swaps).
- **Status colours** are the library's danger, warning, success and info tokens in every app. Status
  colours and the brand hue stay apart, except info blue, which a brand may share (see "Clear of the
  status hues" under the hue rules).
- **The accent is for the one primary action and for "current".** One accent-filled button per
  view. Links, headings, icons and borders are not accent-coloured by default; a link is
  foreground text with an underline on hover.
- **Colour never carries meaning alone.** A status has a word and an icon too (`StatusMark`,
  `Badge` with text).

### Dark mode

- **Every product has a light and a dark palette and follows the system by default.** The choice
  (System, Light, Dark) sits in the user menu or the settings page, through the library's
  `ThemeToggle` and `createThemeStore`; `themeBootstrapScript` sets the class before the first
  paint, so a dark-mode user never sees a white flash.
- **The house dark is near-black, not slate.** Products use the library's ink surfaces
  (`INK_CSS` and `data-theme="ink"`: canvas `oklch(0.15 0.012 260)`, card `oklch(0.26 0.014 260)`)
  with their own brand hue, not the default gray-900. Never pure `#000`, never gray text that
  falls under 4.5:1.
- **A marketing site or personal site may be dark-only.** It then declares
  `color-scheme: dark`, so scrollbars, autofill and native controls match.
- `theme-color` and a web app manifest's `background_color` equal the canvas of the palette in
  use, with one `<meta name="theme-color">` per `prefers-color-scheme`.

### Layout patterns

Pick the shell by the kind of app; all of them are library components.

| Kind of app                       | Shell                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product (SPA)                     | `AppShell`: a 72 px icon rail from `md` at every desktop width, with a tooltip on each icon; the workspace switcher on top, the destinations in the middle, notifications and the account menu at the bottom. No top bar and no brand mark: the page starts with its `PageHeader`. On a phone, a bottom tab bar of at most four destinations, whose last slot (the avatar, "Account") opens a sheet with the rest.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Admin panel                       | The same `AppShell` as its product, with no switcher. An "Admin" badge in neutral gray under the avatar in the account cell, "Admin" as the phone's last tab and "Admin" in every page title keep an operator from mistaking it for the product.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Marketing site                    | `SiteHeader` (sticky through its `class` prop, one call to action on the right, a disclosure menu on phones) and `SiteFooter`. A site in more than one language puts `LanguagePicker` `mode="menu"` (a globe) in the header's actions, before the call to action.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Personal site                     | `Rail` with labels: the same zones and cells as an app's rail, in an 88 px column with wider cells and a short label under each icon, because first-time visitors do not know the icons. The portrait sits in the top slot as a `RailEntry` and links home. Navigation never carries the page's primary action: the booking or contact page is an ordinary entry in the rail's bottom zone, drawn like every other entry and never accent-filled. The current entry has the active fill, a semibold label (medium in a bottom tab) and a 3 px bar in the nav-active colour on its inner edge (the top edge on a phone). On a phone, a tab bar of four destinations plus "More" last, with no primary action; the booking entry and the pages the column does not list (Home, About) are rows of its sheet, and the footer goes in `Rail`'s `footer`. |
| Single-page tool (a status board) | A top bar with the brand mark and the page's one control (a search box), then the content column. No rail. When that bar is `SiteHeader`, its row stays site-wide (`max-w-7xl`), so on a wide screen the brand sits left of a narrower column; a width option comes once a tool needs one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

**Every signed-in page starts with `PageHeader`:** the title on the left; the one primary action
and, if needed, one "More actions" menu on the right. On a phone the title wraps to at most two
lines. The primary action keeps its icon and label. If it would leave a long title less than 160 px
on a phone, it moves with the menu to the end of the next row. Nothing else draws a page title.

**A settings page with sub-pages is `SettingsLayout`:** a 200 px sticky nav beside one section
in a `max-w-2xl` column from `md` up, the current item in the accent tint, a danger item such as
"Delete account" last after a divider in danger text. On a phone the list is the page, 44 px rows
with a chevron and a muted state ("Two-factor off"), and choosing a row shows that section alone
under a "Back to" link. Inside a section, settings are `SettingList` rows as below.

**Placement** follows how often a person needs a control: daily on the page, monthly one click
away, once or never in a menu or a "Danger zone" disclosure at the bottom. Forms open when asked,
in a `Modal` for a short form or `InlineEdit` for one value. What cannot happen is not shown. The
full set, written for the template, is in its `docs/design/ui-layout.md`, and holds for every
product.

### Screen behaviour

- **A screen says what it shows.** When a screen can show one workspace or all of them, the
  current scope is named on the screen. The value that tells rows apart, such as the project, is
  prominent and colour-coded with its name in text, never small muted text.
- **Questions that wait for an answer come newest first.** Each shows the question itself and is
  answered where it is shown, without opening another site. A work queue grouped by next step
  keeps its own order.
- **Stepping through items one at a time wraps around.** In a queue of questions or a `Lightbox`,
  Next on the last item goes to the first, and Previous on the first goes to the last.
  `Pagination`, `PrevNext` and the `j` and `k` row cursor stop at the ends.
- **Buttons and tabs show shortcuts in tooltips.** Hover or keyboard focus reveals the shortcut
  without widening the control. A menu or `CommandPalette` row shows its keys at the right edge, as does the
  palette's search trigger. An app with hotkeys offers `ShortcutsDialog`, the place where a person
  sees every key.
- **Nothing jumps.** A passing message is a toast that lies over the page, so it never moves
  another component. It leaves after about five seconds, or ten when it has an action such as
  Undo.

### App shell

Every app (every product SPA and its admin panel) uses `AppShell` and draws no chrome of its own.
An app chooses only its brand hue, its destinations and its content.

- **Rail.** 72 px (`w-18`) from `md`, `bg-surface` with a right hairline. Cells are 48 px squares
  with a 24 px icon, 4 px apart, at `--radius-primary`. The current destination is a filled rounded
  square in `--color-surface-active` (in ink, `--color-track`) with the icon in the nav-active
  colour; hover is the canvas step. Each icon has a tooltip on its right, 8 px past the rail, after
  300 ms of hover or at once on keyboard focus. Escape hides it. A control an app draws in a zone,
  such as the switcher, sits in a `RailCell` and wears `railFocusRing`, so its tooltip and ring
  match.
- **Zones.** The top holds the switcher, a 40 px tile. The middle holds the destinations and is
  the only part that scrolls on a short screen. The bottom holds the connection while it is not
  live, the bell with its unread count, and the account avatar (32 px) opening `AccountMenu`.
- **Labels variant.** An 88 px column (`w-22`) with 80 × 56 px cells, 4 px of padding inside, and
  a `text-xs` label under each icon, used on the personal site. It has no tooltips at all, a
  `RailCell`'s included. On touch-only screens, where tooltips cannot appear, the icons variant
  shows its labels too, in 64 px cells inside its 72 px column. A link a site draws in a zone,
  such as its portrait, is a `RailEntry`, so it is drawn exactly as the rail's own entries; a site
  writes no rail CSS. The portrait is 32 px (`Avatar size="sm"` as the entry's `Icon`), the size of
  the account avatar, not the switcher's 40 px tile. Its current entry adds a 3 px bar in
  `--color-nav-active` on its inner edge
  (the left edge of a cell, the top edge of a tab, "More" included) to the fill and, in the column
  and the sheet, the semibold label, because a site's dark palette can leave the fill too faint to
  find the page by; the icons variant keeps its fill-only current style. A tab's label stays medium
  when it is current, so it keeps its width and a label that fits idle is not cut off.
- **Content.** One centred column, `px-4 md:px-8`, `py-6 sm:py-8`: 48 rem by default, 64 rem for
  tables. Screens never set a width.
- **Phone.** Below `md`, a 64 px tab bar of at most four destinations plus the account slot, which
  opens a sheet with the switcher, the rest, notifications and the account menu. Tabs are equal
  while every label fits; a longer word widens its tab, up to 2/5 of the bar. Offline shows as a
  strip on top of the tab bar. The page fades into the bar through a 24 px band that takes no taps,
  so no page link sits a tap away from a tab. A page with a footer has no band: the footer ends the
  page right above the bar.
- **Counts** sit on the icon's top-right corner and read "99+" above 99.

### Component patterns

| Need                                            | Use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A form                                          | `EnhancedForm` with `Field`s in one column, labels above inputs, the hint under the control (beside a `count`, if any), the submit button last and right-aligned (full width on a phone). Pending disables it. In a dialog the buttons go in `DialogActions` (`Modal`'s `footer` draws the same row): Cancel then the submit, stacked full width on a phone with the submit at the bottom.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Field errors                                    | Under the field, tied with `aria-describedby`; focus moves to the first error. An error no field owns sits under the form, never in a toast; on a page that reloads after a submit (no JavaScript), it sits above the form and takes focus (`tabindex="-1"` with `autofocus`), so the reader sees it first. The invalid field's border turns danger, focused or not.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| An email sign-up on a public page               | `SubscribeForm`: one "Email" field and a "Subscribe" button, on one row from `sm` and stacked on a phone, at most `max-w-md`, with one muted consent line under it saying what is sent and how to stop it, and the privacy link. No checkbox. It posts without JavaScript, and the server renders the result back through `status`, `error` and `email`. A wrong address shows under the field and takes focus. A failure keeps what was typed and shows under the form, or above it with focus after a reload. Success replaces the form with "Check your inbox" and a "Use a different email" link. An address that is already subscribed gets the same "Check your inbox" answer unless the person is signed in, so the form never tells a stranger who subscribes. A honeypot field catches simple bots.                                                                                                                                                                                       |
| A list or table                                 | `DataTable` or `Table`; numbers right-aligned with tabular figures; row actions in a `MoreMenu`; archived rows behind a filter, not mixed in. On a phone, a table whose columns do not fit uses `Table`'s `stacked` mode, one card per row with each value labelled by `TableCellLabel`, rather than scrolling sideways; `stacked="lg"` keeps the cards on a tablet, for a table that does not fit there either.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Keyboard moves through a list                   | `useRowCursor`, or `DataTable`'s `cursor`: `j` and `k` highlight a row and scroll it into view, Enter opens it. One list per page listens; keys in fields or with modifiers do nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Nothing in a list yet                           | `EmptyState`: one line on what will appear here, one action that adds the first item. No paragraph of explanation. Inside a `Card`, `inset` drops the dashed box.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Something failed                                | `ErrorState` in place of the content, saying what happened and what to do, with a retry. A failed background action gets a toast with a retry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Loading                                         | Nothing for the first 300 ms, then `LoadingSkeleton` shaped like the content. `LoadingSpinner` only inside a button or a small inline area. Never a full-page spinner.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Confirmation of success                         | The change itself is the confirmation. A toast (`Toastr`) only for something that happened out of view, or that can be undone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Waiting on an e-mail                            | "Check your inbox" as the card title, the address in bold (wrapping anywhere), how long the mailed link or code works, and a `ResendButton` under it: a sentence counting down until its cooldown ends, then a ghost button, never a disabled one. "Use a different address" sits under the card. No primary button: the next step is in the mail app. With a code, the code field and Continue are the primary action.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Destructive action                              | `ConfirmDialog` naming the thing and the consequence; the danger button says the verb ("Delete note"). A password re-check uses a `Modal` with a danger submit. A destructive action beside others in a dialog footer or a menu, which then asks to confirm, is `variant="danger-ghost"`: danger text, no fill.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Settings                                        | `SettingList` and `SettingRow`, grouped by `SettingGroup`; a toggle applies at once, a text value through `InlineEdit`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Help on how a page or setting works             | `HelpPopover`: a ghost button with an info icon and a label that says what it explains ("How sorting works"), opening a centred panel with a title, the explanation and worked examples, and a close button. It works without JavaScript on the browser's `popover`; Escape and a click outside close it. Once hydrated, Tab and Shift+Tab wrap inside the open panel, as in a `Modal`. A form or a decision goes in a `Modal`; one short hint on a control is a `Tooltip`; a value that needs explaining in a `FactList` gets its `hint`.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Details and quick actions for a name in a list  | `HoverCard`: a small card that opens when a mouse rests 400 ms on the thing's name, or on `i` with the name focused. It starts with the thing's name as a title, then facts the row does not show already, then up to three ghost-button actions, none destructive. It is never the only way to an action: touch never opens it, so the row's menu has the same actions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Create or edit a record                         | Its editor page at `/<entity>/new` and `/<entity>/:id`, one component for both.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Author and date on a public page                | `PageHero`'s `author` and `updated`: one muted `text-sm` line under the buttons, "By" with the name linked to the author's page, "Updated" with the day as a `<time datetime>`. Never above the title.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A public site's home page hero                  | `PageHero size="home"`: an optional eyebrow, the `h1` at the marketing hero size (`text-4xl`, `text-6xl` from `lg`, weight 700), one lead sentence, one primary and one secondary large button, and an optional `note` such as "Free and open source." The product goes in `media`, in a plain `WindowFrame`: a `DemoVideo` the visitor starts, a muted `LoopVideo`, or a screenshot with its width and height. Media sits below the text by default and beside it from `lg` only when it is square or portrait (`mediaPlacement="side"`). Text comes first in every layout. The poster loads eagerly. Nothing in the hero animates, and nothing moves when media loads.                                                                                                                                                                                                                                                                                                                           |
| Status                                          | `Badge` with a word, or `StatusMark` with icon and word. Never a coloured dot alone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| A job or queue status                           | `StatusMark` with a job status (`running`, `done`, `failed`, `out-of-time` and the rest): each has its own shape and word, none is the brand colour, and only `running` pulses, holding still under reduced motion.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| A queue of items to answer                      | `DecisionCard`, one item at a time in a focused panel (a `Modal` on a desktop, a page on a phone): the recommended option first and marked in text, never preselected, never bigger or brighter; `1`–`9`, `n` and `e` answer from the keyboard. An answer applies at once and focus moves to the next item; Mark done has Undo in a toast, no confirmation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A long queue to answer, as a page               | Two groups ordered by whether work waits, oldest first in each. One item opens as a `DecisionCard` and every closed or answered row keeps one fixed height. Tick-off items place `Add a note` and `Mark done` on the first line (`actionsPlacement="top"`) so the button never moves with text length or note state; wrapped context is measured before paint so `More` never pops in late. A brief answer guard (`guardMs`) after opening ignores accidental double-presses without disabling controls while `n` and `More` keep working. Answered rows collapse in place with Undo on the row (not a toast), kept until the work starts, and arrivals above the open item adjust scroll before paint so the open item never moves.                                                                                                                                                                                                                                                               |
| A work queue: many rows, each with a next step  | One list grouped by each row's next step, open work first; finished groups fold into a native `<details>` whose summary shows the count. `PageHeader`'s subtitle counts what is done and left. Each row has a status `Dropdown` that applies at once, with Undo in a `Toastr` toast and no confirmation; focus then moves to the next open row. A row's error sits under it, in its `Field`, never in a toast. A row the server is still working on says so in a `role="status"` line with `IconSpinner`. `useHotkeys` moves between rows and acts on one. Reference: Seed's `libs/ui/admin-blog-sharing.tsx`.                                                                                                                                                                                                                                                                                                                                                                                     |
| Something that waits for the user on every page | `Dock`, pinned to the bottom-end corner above the tab bar, never modal and never taking focus. Collapsed, it is one button with a label and a count; expanded, a labelled region with one item at a time, such as a `DecisionCard`. Toasts stack above it and the page pads beneath it. Its single keys work only while focus is inside it, and Escape collapses it. It is hidden on the screen that already lists the same items.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| How long something took or has run              | `Elapsed`: a clock face such as `1:02:03` in a `<time>` with an ISO duration. Open-ended, it ticks each second; finished, it holds still.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A row of chips                                  | `ToggleChips` for filters an island owns, one or many pressed; `RadioChips` for one choice that must work without JavaScript; `LinkChips` for filters that are links, such as a blog's topics, with no JavaScript.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A choice among a few options                    | `SegmentedControl` for two to five short options an island owns, such as a period picker in the `PageHeader` action slot: joined segments, one tab stop, the arrow keys and Home/End choose, the chosen one filled and checked, 44 px tall on a phone. It takes an `ariaLabel`, such as "Period". More options, or a choice that must work without JavaScript, take `RadioChips`; panels take `Tabs`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A ranked list of numbers                        | `RankedBars`: the label with its bar under it, the bar's number and one to three more right-aligned in tabular figures, ranked best first by the caller. A row that filters the page is a button (`onSelect`), one that opens a record a link (`href`), either covering the row. A row may lead with a 40 px `image` and carry a muted `note` under its label. A row too thin to judge is `lowSample`, muted, with "–" for its rate. On a phone the extra numbers join the note's muted line; nothing scrolls sideways.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| A key figure and its change                     | `Kpi` in a `KpiGrid`. Its `change` line gives the trend icon and the change in words (`changeText`), muted by default; give it a `tone` only when the app knows which way is good. The value itself stays the foreground colour then, so colour never carries the verdict alone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Search                                          | `CommandPalette`, opened by `/` and ⌘K. Its trigger is the icon button on a phone and a field from `sm`; `trigger="field"` keeps the field at every width where search is the page's main control (a status board's top bar, a tool or demo page). Its default filter forgives a typo, word order, the other keyboard layout and alphabet; give each entry its `aliases`. `showMatch` only where the page teaches the search.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| A command in the palette                        | A `CommandPalette` option with `run`: an `icon`, the label, a `state` badge for a setting ("Dark"), its `kbd` shortcut from `sm` for a fine pointer. A toggle takes `keepOpen`, so the badge changes in place and is announced. A command that cannot run now stays listed, dimmed, with its `disabledReason` under the label, so people learn it exists. A destructive command opens its usual confirmation, never acts at once.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| The palette's pinned rows and key hints         | `CommandPalette` pins one row group on top: "Best match" for a command whose name or alias starts with the query, or "Recent" (with `recent`) on the empty query, each row listed once. Under the list, from `sm` and for a fine pointer only, one muted `text-xs` line with a top border shows the keys: ↑ ↓ move, Enter open, Ctrl+Enter alternative. Only ↑ ↓ move remains on a disabled row. A phone and a touch screen never get it. The result count is announced, never shown.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A search match                                  | The one house highlight: each matched run of a result's name in a `<mark>` with no fill (`bg-transparent`), the row's own text colour (`text-inherit`), `font-semibold` and an underline in that colour (`underline decoration-2 underline-offset-2`). Keeping the colour keeps text contrast on every row fill, the highlighted row's too, in both palettes. A name found by an alias stays plain. When the first result matched only through the other keyboard layout or a fixed typo, one muted `text-xs` line above the list says what was searched: Showing results for "госуслу". `CommandPalette` draws both.                                                                                                                                                                                                                                                                                                                                                                              |
| A colour                                        | `ColorField`: the 16 `COLOR_PRESETS`, Custom last with a hex field, and a live sample. Text on a colour is black or white by `readableTextColor`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Explorable figure                               | `Explorable` around the result an article lets the reader change, with `Slider`s as its controls: one title (a paragraph, so it stays out of the table of contents), one line on what to try, the result, the controls, a caption with the source. The "Interactive" line and the controls work only once the page's code runs; a `noScriptNote` says what the figure shows without it. Charts inside are `Bars` (stacked, with a reference line) or `DotPlot`, whose bands and series are named in words. One idea per figure.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| A problem inside a rendered document            | Where the reader reads the result (a preview), a warning `Notice`, not live and with no close button, in place of the part that will not show, with a "Go to line N" button; never an `ErrorState`, which is for content that failed to load. Under the editor, an `ErrorSummary` that lists every problem, each row a "Line N" button that selects the line (`selectTextareaLine`); F8 and Shift+F8 move between problems from the editor. A problem that leaves the rest intact warns at publish and never blocks it: the confirmation gains a warning `Notice` listing them, "Go to problems" as its first focus, and the primary button says "Publish anyway". Saving is never blocked.                                                                                                                                                                                                                                                                                                        |
| Search and filter a list                        | `FilterBar` under the `PageHeader`: search, filter menus, toggles, sort; active filters as removable chips and a count. Every value in the URL (`useUrlFilters`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| A dashboard                                     | The wide column. `PageHeader` with no accent-filled action, then the date range in its own row (`DateRangePicker`, kept in the address with `rangeToSearch`) with a muted line naming the exact days and the period compared with. Below it a `DashboardGrid` of `WidgetCard`s: stats share a row, a chart takes its own. In a two-column grid the first of an odd number of three or more stats is wide, so put the figure that matters most first. Each card loads, fails with "Try again" and goes empty on its own; a comparison is a neutral `changeText` line, never a colour verdict or a percentage. Reordering and hiding are a `LayoutCustomiser` dialog from "More actions", saved as each change is made, merged with `mergeLayout`; hiding from a card's menu offers Undo instead of a confirmation.                                                                                                                                                                                  |
| An article on a public page                     | The page header (breadcrumb, eyebrow, `h1`, one muted meta line: published, updated only when it moved, reading time, author), then `TldrBox` ("In short", at most five points), then the body in `Prose` from `h2` down, in a `max-w-lg` column (`Prose` alone stops at `max-w-2xl`). A code block keeps each line whole and scrolls sideways. A table of contents goes beside the body only from 1280 px and only for a long post. One call to action after the body, then "Read next".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A guide in a set of docs                        | The article layout above, with `Prose`'s `anchors` on, `DocsNav` (grouped, the guide on screen marked by a bar on the inner edge, a `<details>` below `lg`) in the left column and "On this page" in the right from 1280 px. The guide ends with its last-updated line and `PrevNext`, never an accent button.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A changelog                                     | `ChangeList`: one `h2` per month with an anchor and a muted count, what is new listed open under "New", the fixes folded under "Fixed" in a `<details>` that counts them, each change one plain sentence and its muted pull-request number. No `Timeline`, no "New" badges.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A heading a reader may link to                  | `Prose`'s `anchors`, `ChangeList`'s own, or `SectionHeading` for a heading written as elements: a "Link to this section" link beside the heading, outside it so the heading's name stays its text, shown on hover and on focus and always on a touch screen. The heading the URL names as its `:target` gets a brief `selected-soft` tint that fades out; under reduced motion the tint stays still, with no fade; every heading carries `scroll-margin-top` equal to the sticky header's height (`scroll-mt-16` under a 64 px header), so a followed link never hides it.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| A wide table in an article                      | `Prose` puts it in its own scroll region, focusable and named by its caption, else the nearest heading or `<details>` summary before it, with a number when an earlier region has the same name, so the table scrolls sideways from the keyboard too and the page never does. The first column stays in view, unless a cell spans rows or columns. Every table region is a tab stop, even one that fits, because Safari does not let a keyboard reach a scrolling box without one. In `html`, plain inline code can wrap after `_`, `/` or `.` without changing the copied text. On phones, longer segments can still break anywhere and cells keep room for about 12 characters. From `sm` a name that fits stays whole.                                                                                                                                                                                                                                                                          |
| A list of articles                              | `PostList`: per row the day, the reading time and any extra plain-text entries (`meta`, such as "For founders · With video") in one muted line, the title as the link (the whole row takes the click), two lines of description, no excerpts beyond two lines. A post's cover (`image`) keeps the shape its `width` and `height` give and is never cropped: on top, full width, in a list below 576 px (36 rem), else after the text, 224 px wide, in the card frame (radius, subtle border, surface behind it), with `alt=""` because the title names the row; a post without one stays text only, and the first-screen list loads its first cover eagerly (`eagerFirst`). Topic filters above it are link chips (`LinkChips`) with a count and the current one marked, each leading to a topic's own page or a `?topic=` URL, so the index works without JavaScript.                                                                                                                             |
| A record's details                              | `FactList`: label and value rows, the value under its label in a narrow box and in a second column once the list itself is 28rem wide, so a narrow card stacks on a wide screen too. A value that needs explaining gets a `hint` under it, never a tooltip. Times inside it are `When` or `OnDay`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Where a reader is on a long page                | `Breadcrumbs` above the `h1` (the site, the section, the page; no eyebrow beside it), and `OnThisPage` for the page's `h2`s: a sticky list in the side column from 1280 px (`openFrom="xl"`) on an article, from 1024 px on a page with its own side column, a `<details>` below that. A section the page does not draw has no entry.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A run of measured steps                         | `RunSteps`: one fixed row per step from start to end, so the layout never shifts; each row fills in with its value and a "Within budget"-style `Badge` word. Every state has its own mark and word (not started, running, done, failed, not available, stopped). The running row may carry a `Progress` under its label. The page owns one polite live region for step changes and a summary line once the run ends.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| A text with a limit                             | `Field` with `count`: "1,850 / 2,000" at the hint row's inline end from 90 % of the limit (`from`), in tabular figures, danger at the limit, tied to the control with `aria-describedby` so it is read on focus, never announced on each key. The control's `maxLength` enforces the limit; the hint shrinks and wraps, the count never does.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| A short list of lines in a form                 | `ListField` (key points, steps): one input per line, Enter adds the next, a remove button per line, "Add item" under them, and the count against `max`. For tokens such as tags, `TagInput` instead.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Files attached to a record                      | `AttachmentList` in a `Card` under the record's text, never in the page header: per row a thumbnail or file icon, the name, kind and size, and its state (a bar while uploading, Retry once failed); a ready row's Download and Remove sit in its `MoreMenu`, and Remove is confirmed. Add files with `FileInput` `appearance="button"` ("Attach files") beside the list's heading, and its drop zone while the list is empty.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A date and a time                               | `DateTimeField`: the browser's own picker, with the time zone and its offset named beside it, stored as an instant. Never a time without its zone. A date alone, or a range, is `DateRangePicker`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A checklist a reader ticks on a public page     | The server renders every item as a native checkbox with a stable English id, never renamed, whose `<label>` is the title alone; the explanation sits outside it, tied with `aria-describedby`, and each item has its own anchor link. `enhanceChecklist` keeps the ticked ids in `localStorage` (never in a URL, nothing sent) into a summary whose space is reserved: a plain count and a `Progress` bar, never a score, in the `success` tone without motion when all are ticked. A ticked title turns muted, never struck through. Clear is a ghost button shown only while something is ticked; it clears at once and becomes Undo for about 10 seconds, with focus on Undo, and a polite live region announces only the clear, the undo and "all checked".                                                                                                                                                                                                                                    |
| Stepping through periods                        | `PeriodStepper` in the page header's action slot takes `align="end"`: "This month" or "This week" first, the two arrows joined, then the period's name in a polite live region, ending the row. Aligned to the start (the default), the arrows come first and the return button last. The name sits beside the arrows when it fits, else on its own line, whole. The return button shows only while another period is on screen; otherwise it keeps its width hidden, on the side away from the aligned edge (the start side with `align="end"`), but takes no height, so nothing moves and no hole or empty line shows. `[`, `]` and `t` step, each named in its tooltip. Week and month only.                                                                                                                                                                                                                                                                                                    |
| A small whole number set at once                | `NumberStepper`: − and + around the number, which sits in a fixed-width box with tabular figures so the row never shifts, applied on every change with no Save button. A word such as "Off" may stand for 0 (`zeroLabel`), decided on the number, never on its text. The box is the one tab stop, a spinbutton: the arrows step (left and right swap in right to left), PageUp and PageDown take a larger step, Home and End go to the ends, a digit in range sets it. − and + stay out of the tab order and are disabled at the ends. Pair it with a visible label through `aria-labelledby`. A range or a fraction is `Slider`; an amount a person types is a field.                                                                                                                                                                                                                                                                                                                             |
| How much of a limit is used                     | `UsageMeter`: three rows that always keep their height, the label with "€412 of €500, 82%", the bar, and a state line ("€88 left", "Close to the limit, €18 left", "Limit reached", "€12 over"). The neutral fill is muted ink, not the brand; warning from `warnAt`, danger past the limit with a tick where it falls. A `marker` adds a tick at a second point, such as the share of the week gone, and `tone="neutral"` keeps the muted colours where nearing the limit is no warning. `Progress` is for work that finishes, not a limit.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| A plan on a pricing page                        | `PlanCard` with no `status`: a tagline, the price large with a second price line under it (never behind a toggle), a checklist, one full-width link button, small muted footnotes. A second way to pay for the same plan (`secondPrice`, such as once) sits beside the price, or below it on a narrow card, never behind a toggle, with the one button for both. The recommended plan is `highlighted`, with the only primary button; a quieter plan takes no large price, "Free" goes in its tagline. Cards in one row sit in a `Grid`, each with `subgrid`, so every action starts at the same height. No "most popular" badge. A struck-through price only for a real offer (`compare`): the current price first and strongest, the other amount after it, smaller, muted and struck, on each line it applies to. A visible line under the prices says whether the struck amount was charged before or applies once the offer ends. Never an invented price, a percentage badge or a countdown. |
| A struck price outside a plan card              | `StruckPrice` after the current price, under the same rules as a plan card's `compare`: a real offer only, and a visible line saying what the struck amount is.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

`RadioChips` draws the same chip on native radios in a `<fieldset>` named by its `<legend>`, so it
renders and switches server-side: the browser keeps the choice, arrow keys move it within one tab
stop, and page CSS can follow it through `:has(#id:checked)`. Reach for it on a marketing page or
a demo that works with JavaScript off, and inside a plain form; an island may still pass `value`
and `onChange`. Never draw a local radio look-alike.

**Product media sits in the plain frame.** A screenshot, a demo clip or a tour's screens go in
`WindowFrame variant="plain"` (`ScreenTour frame="plain"`): the card's rounded border and surface,
with no title bar. Draw the browser window, with its bar and address, only when the URL itself
matters, such as a public link the reader will type; a fake bar otherwise takes space and says
nothing. A phone screen goes in the phone frame, a command in the terminal.

**A demo with sound is `DemoVideo`; a silent loop that proves a claim is `LoopVideo`.** The visitor
starts a `DemoVideo`. A `LoopVideo` is 5 to 8 seconds, plays by itself while in view and has a
pause button, so it is content the visitor controls and the "Never: scroll-triggered reveals" rule
under Motion does not cover it.

**A product walkthrough is `ScreenTour`:** named steps as tabs beside one plain, browser or phone
frame whose screenshot swaps, the step's caption (its `alt`) and one line of text under the frame,
and "View full size" into `Lightbox`. Use it on a product or case-study page when the screens tell a
story a person picks through by name: the pages of an app, or the steps of a flow (`numbered`).
Keep it to the screens that carry the story, about three to twelve, with `group` labels past six.
A plain `ImageGallery` is better when the screenshots have no names or order worth reading, when
there are only one or two, or when the point is to browse them all at full size. One tour per
page; its line of text is the project's own words, never new claims.

`ThemePreview` is the one way to show components in both palettes on one page: a `RadioChips` pair,
Dark first and checked, over a frame that takes the chosen palette while the page keeps its own.
Use it on a page that sells or documents the library; never repaint a whole page to show light and
dark.

### Storefront

A shop's public catalog, where people look at clothes or goods on a phone and order by chat (the
owner approved the bold display headline on 2026-10-28). It is a website, so it takes
`SiteHeader` and `SiteFooter`, works without JavaScript, and keeps the house type, spacing,
tokens and both palettes. The photos carry the page; words sit beside them in big, tight type.

| Need                          | Use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One item in a list            | `LookTile`: a tall 3:4 photo as the whole card, with no border, then the name, the price set heavy in the text colour (never a coloured sticker), the sizes and the colour dots. One link, named by the item. A sold-out size is struck through and says "sold out"; the chosen size is marked in the accent.                                                                                                                                                                                                                                                                                                             |
| A list of items               | `LookGrid`: aligned columns, one on a phone, two from `md`, three from `lg`. Put a size row (`RadioChips` in a `GET` form) above it when the shop sells sizes, so a shopper picks a size once and the list shows only what fits. An empty list says so in one line, with a link that clears the filter.                                                                                                                                                                                                                                                                                                                   |
| A shop's blog posts           | `StoryTile`s in the same `LookGrid`, so a post looks like an item: a 3:4 cover with no border, then the topic as a muted label in the body font (never the accent, which is kept for ordering), the title at 600 and a muted line with the date and the reading time. One link, named by the title. A post with no cover gets a typographic one: the title at 800, bottom-left on a plain panel. The newest post is `lead`: full width on a phone, two columns with a 3:2 cover from `lg`.                                                                                                                                |
| A choice of colour            | `SwatchChips`: a swatch and the colour's written name on each chip. A size is plain `RadioChips`; for a size with none left the page passes the label struck through (`<s>L</s>` with a screen-reader "sold out") and `disabled`, since `RadioChips` only dims it.                                                                                                                                                                                                                                                                                                                                                        |
| Ordering by chat              | `OrderBar`: the message about to be sent, in a chat bubble, above the order buttons. One accent-filled order button (the main messenger), a second outlined, and a quiet "Add to list", then at most one short muted note that helps the shopper decide (a delivery promise). A sticky bar at the bottom of a phone, a sticky panel beside the photos from `lg`. On a phone the page puts it last in the main column, outside its side padding, and keeps `scroll-padding-bottom` at the bar's height (the bar sets it once scripts run; the page's CSS sets a starting value), so no focused control sits under the bar. |
| The photo grows into the item | `LookTile`'s `viewTransitionName`, with the same name on the item page's photo and `@view-transition { navigation: auto; }` on both pages. It is the one motion a storefront adds; a photo strip may also snap.                                                                                                                                                                                                                                                                                                                                                                                                           |

**Display type.** The home headline and a category's name are Geist 800 with `tracking-tighter`
and `leading-tight`, `text-6xl` on a phone and `text-9xl` from `lg`, `text-balance`; the item
page's name is `text-4xl` in the same weight. At `leading-none`, Vietnamese tone marks stacked
above a letter (`ể`, `ỗ`, `ữ`) and dots below (`ặ`, `ộ`) meet across lines at `text-9xl`, so the
line height stays at `leading-tight`. Geist's variable file draws the stacked marks at 800
(`ặ ữ ỗ`, `Ặ Ữ Ỗ` and sample headlines were checked on screen at 60 and 128 px). Only these
headlines use 800; everything else keeps the weights above.

**Colour.** The brand hue fills the primary order button, the selected size and colour, the brand
mark and the favicon, and nothing else. Photos are never filtered or recoloured, so the colour a
shopper sees is the colour that arrives.

### Words

- **Plain, short, sentence case.** "Create note", not "Submit"; "Delete group", not "Confirm".
  A button names the verb and, when it helps, the object.
- **One wording per action across an app**: the header button, the empty state and the help text
  all say "Book a free 30-minute call", never three variants.
- **Errors say what happened and what to do next**, without blame and without "Oops": "We could
  not save the note. Check your connection and try again."
- **No exclamation marks, no jokes in errors, no fake urgency.** Numbers as digits; dates, times
  and money formatted with `Intl` in the person's locale.
- An empty state talks about what the person will get, not about the system: "Your notes will
  appear here."

### Accessibility bar

WCAG 2.2 AA in both palettes, checked, not assumed:

- Text 4.5:1, large text and control boundaries 3:1, on every surface it can sit on. A field, a
  radio, a checkbox and a secondary button (`border-button`) draw their edge in `border-strong`,
  which clears 3:1; `border-control` is a lighter hairline for chrome that is not a control, such
  as a table or a code block.
- Everything works from the keyboard, focus is always visible (the library's ring, 2 px with a
  2 px gap), and focus moves on purpose after a step, a dialog or an error.
- Touch targets at least 44 px on a phone (`min-h-11`); 36 px from `sm` with a pointer.
- Nothing scrolls sideways at 320 px; the page works zoomed to 200 %.
- Every control has a label, every icon-only button an accessible name, every image a text
  alternative or `alt=""`.
- An app's browser tests run axe-core through `@axe-core/playwright` on its main screens in both
  palettes.

## What each app chooses

Three things, and only these.

### 1. A brand hue (every app)

One OKLCH hue, the app's own, from which the library derives the whole accent scale
([`theme/README.md`](../theme/README.md), "Accent"). The app sets two tokens on `:root` and nothing
else:

```css
:root {
  --color-primary: oklch(0.48 0.19 262);
  --color-accent: oklch(0.48 0.19 262); /* the same, so the dark palette follows */
}
```

Rules for picking it:

- **Lightness 0.38 to 0.5**, so a white label reads at 4.5:1 or better on the fill and the colour
  works as text on the canvas, at any hue. Keep the chroma inside sRGB at that lightness and hue,
  so the hex value and the OKLCH value name the same colour.
- **At least 30° of hue from every other app's hue**, so two apps never look alike in a tab bar.
- **Clear of the status hues**: red (about 25°), orange and amber (about 50 to 75°) and green (about
  140 to 155°). A brand that reads as "error" or "done" weakens both. Info blue (about 255 to
  265°) is the one status hue a brand may share, as pursekin does at 262°: info is neutral news,
  never a warning or a success, and it always comes with a glyph and a word (`Notice`'s info icon,
  `StatusMark`'s shape and label), so it never relies on colour alone.
- **Everything with a colour uses it:** the primary button, the brand mark, the favicon, the PWA
  icon, the selected state. No second accent hides in a dashboard or a logo.

Hues assigned (most apps have not moved to theirs yet):

| App                            | Hue                     | Light accent                       |
| ------------------------------ | ----------------------- | ---------------------------------- |
| Seed (template) and this guide | purple, 305°            | `oklch(0.381 0.176 305)` `#59168b` |
| pursekin                       | blue, 262°              | `oklch(0.48 0.19 262)` `#1853c6`   |
| oko                            | azure, 228°             | `oklch(0.5 0.095 228)` `#0a6d8e`   |
| mig                            | teal, 178°              | `oklch(0.5 0.09 178)` `#097463`    |
| caldav-tasks-web               | raspberry, 350°         | `oklch(0.5 0.19 350)` `#ab1d72`    |
| Vi shop                        | chartreuse, 105°        | `oklch(0.5 0.105 105)` `#6d6603`   |
| The owner's personal sites     | orange, 47° (see below) | `#f97316` with a dark label        |

The wheel is full: Vi shop took the last gap that keeps 30° from every hue above and from the
status hues. At 105° and lightness 0.5, sRGB holds a chroma of about 0.106, so the accent is an
olive chartreuse; its white label reads at 5.9:1. An app after this one shares a neighbour's hue
at a clearly different lightness, which is the owner's call. Add a row here in the same change
that gives an app its hue.

### 2. Neutral temperature (the owner's personal sites only)

Products use the library's cool neutrals (hue about 260). The owner's personal sites, his
freelance site and company card, use a warm near-black palette (page `#15120f`, card `#25211d`,
text `#efebe2`) and are dark-only. The warm palette says "a person", the cool one "a product";
mixing them across products would blur that line.

### 3. A display face (the owner's personal sites only)

Headings on the personal sites may be set in **Literata 600** through `--font-heading`, with body
text in Geist. Products use Geist for headings too. One sans across every product is the
strongest same-hand signal there is; the serif is reserved for the places where the owner speaks
as himself. Leads and card copy stay in the body face, so the serif marks headlines only.

The personal sites' orange is lighter than the hue rules above allow, because it was chosen for a
single bright Book button in the page body, never in navigation, on a dark page. It keeps the
near-black label (`--color-accent-foreground`) and appears on that one action only; focus and
"current" are drawn in the text colour, never in orange.

### The brand mark

Every app's mark has the same construction: a rounded square at `--radius-card`, filled with the
brand hue, holding one simple glyph in the accent's text colour (`--color-accent-foreground`),
followed by the app's name in Geist 500. The same square, without the name, is the favicon (an
SVG) and the PWA icon. The mark belongs to the favicon, the PWA icon and the public site; a
signed-in app's chrome draws none, because its sidebar starts with the workspace switcher. The
`<title>` and manifest name say the product's name, never "template".

## Taste

Taste is mostly what we leave out. Concrete pairs:

| Do                                                                                       | Don't                                                                                    |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| One accent-filled button per view; everything else quieter.                              | Accent on the button, the links, the icons and the headings at once.                     |
| Status as a short word in a quiet tint, with an icon when it matters.                    | A saturated block of red, green and blue on every row of a table.                        |
| Canvas and surface one step apart, a hairline border, no shadow in dark mode.            | A drop shadow on every card, a card inside a card, a border on every side of everything. |
| Real screenshots of the product on its marketing site, in both palettes.                 | Stock illustrations, gradient text, emoji standing in for icons.                         |
| Numbers right-aligned with tabular figures, units in muted text.                         | Centred numbers that jitter as they change.                                              |
| A skeleton shaped like the content after 300 ms.                                         | A full-page spinner, or a skeleton that flashes for 50 ms.                               |
| An empty state with one line and one action.                                             | Three paragraphs explaining why the list is empty.                                       |
| Sentence case, plain verbs, one wording per action.                                      | Title Case Buttons, "Submit", "Oops!", the same action named three ways.                 |
| Near-black dark mode with readable muted text (4.5:1).                                   | Pure black, or gray text at 3:1 because it "looks subtle".                               |
| Fonts and icons self-hosted, from the house set.                                         | Fonts from a CDN, a second icon set, a hand-drawn SVG in one place.                      |
| Rare actions in a menu; destructive ones confirmed.                                      | Every action on the page at once, a red button beside "Save".                            |
| The page works and reads without JavaScript where the app can (a marketing site always). | A blank page until the bundle loads.                                                     |

### The bar, by kind of app

What to take from each reference, not what to copy. Their markup and code are never a source
([`no-third-party-components.md`](./no-third-party-components.md)).

**Product (SPA)**

- **Linear**: restraint. One accent, near-black dark mode, keyboard first, a command palette,
  nothing on screen that is not needed now.
- **Things 3**: calm typography and spacing; small, purposeful motion; an empty state that feels
  finished.
- **Stripe Dashboard**: forms and tables that respect the reader; tabular numbers; error messages
  that say what to do.
- **Cal.com**: an open-source product that still looks crafted; a public booking page that is a
  single obvious flow.

**Admin panel**

- **Stripe Dashboard**: a detail page per record with its history; dense tables with filters
  that live in the address bar.
- **Vercel dashboard**: quiet chrome, status shown with a word and a mark, logs readable at a
  glance.
- **Supabase Studio**: an open-source admin that stays usable with thousands of rows.

**Marketing site**

- **Linear's site**: the product itself as the hero, few words, generous space.
- **Plausible**: honest copy, open prices, a page a reader can skim in a minute; the tone we want.
- **Resend**: typography and code samples carry the page; dark mode done properly.

**Personal site**

- **rauno.me**: craft in the small details; every interaction considered.
- **paco.me**: a minimal page that still has a voice.
- **brianlovin.com**: work, writing and links in one calm structure.
- **Stripe Press**: serif display type that feels editorial without being old-fashioned.

## Adopting the language in an app

1. Update to the library's latest version and import `TOKENS_CSS`, `PRESET_CSS` and `INK_CSS`.
2. Set the brand hue (two tokens) and the fonts (`@theme`); remove any copied token values and any
   `gray-*` classes the token classes replace.
3. Replace local look-alikes (buttons, fields, cards, menus, theme toggles, shells) with the
   library components; anything missing goes to the library first.
4. Put the brand mark, favicon, PWA icon, `theme-color` and manifest colours on the brand hue and
   the canvas.
5. Screenshot the main screens at 390 and 1440 px in both palettes, look at the phone ones first,
   and run axe-core on them.

An app that cannot import the library (a Go page with no build, a static HTML card) copies the
token values it uses into one block, with a comment naming this page and the library version it
copied from.

## What the library still lacks

Smallest change first, and whether it is needed now.

1. **Icons mix stroke widths.** Of the 121 glyphs, 68 draw at 2, 36 at 1.5, 9 at other widths
   and 8 are filled, so two icons side by side can look like two sets. The fix is to redraw the
   1.5 and odd ones at one width (2, the majority). **Needed with the first app that aligns,**
   because that is when the mix shows up on one screen.
2. **The filled `Badge` is a saturated block.** A quiet tint (a light fill in the tone's colour
   with the tone's text colour) is what the taste table asks for. The smallest change is to make
   the existing filled style that tint, using the `*-soft` tokens the theme already has. **Needed
   with the first app that aligns its status badges;** it changes how every app's badges look, so
   it ships as its own release.
3. **No shared font files.** Every app self-hosts its own copy of Geist. A package that ships the
   files would need JSR to serve fonts, which it does not as an export. **Not needed now:** each app
   copies the variable woff2 from the pinned `geist` npm package, with the licence beside it.
4. **No warm neutral palette.** The personal sites set their warm values themselves through the
   tokens, which works. **Not needed now;** revisit if a third site wants it.
5. **Headings draw heavier than the type scale.** The `Section` title is `text-xl` to `text-2xl`;
   the `Card` title is `text-lg` at 600. The table above asks for weight 500 and smaller section
   titles. The fix is to move those two to the table's values. **Needed with the first app that
   aligns,** in one release, because it changes every app's headings.

No motion tokens, radius options or per-app font options are needed. `CopyBlock` keeps `cn` rather
than the lighter `join`: a caller's `class` must replace its own frame, so an island with a
`CopyBlock` carries `tailwind-merge`, while its `CopyButton` joins its classes (#1490).
