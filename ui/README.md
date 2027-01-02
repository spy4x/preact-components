# `@spy4x/preact-ui`

Preact + Tailwind primitives extracted from earlier source applications.

## Rules this package follows

- **Props and ports, never a global store.** No component imports an app's state singleton. App
  state arrives as props; side effects (clipboard, geolocation, toasts) arrive as callbacks.
- **Tailwind classes, rendered against the theme.** Components write Tailwind utilities and the
  theme's class names (`pc-input`, `btn-input-icon`), so a page needs `theme/`'s stylesheet; a few
  glyphs come from `@spy4x/preact-icons`.
- **Server-renderable.** `document`, `navigator` and timers are touched inside effects or event
  handlers only.
- **A `class` is merged, except on the exports listed here.** Components pass a caller's `class`
  through `cn` from `@spy4x/preact-cn`, so a caller's utility replaces the component's own of the
  same group: `<Button class="px-8">` replaces the size's padding. `Button`, `buttonClasses`,
  `Input`, `Textarea`, `Select` and `EnhancedForm` merge too since #861, so a browser
  bundle that renders one of them carries `tailwind-merge`, about 28 KB minified.
  `buttonClassesJoined(variant, size, className)` from `./button-classes` builds the same list
  with `join`, so an island that styles a link as a button carries none; its `className` is
  appended, not merged. `Breadcrumbs`,
  `Combobox` (with its `inputClass` and `listboxClass`), `CommandPalette`, `CopyButton`, `DecisionCard`,
  `DemoVideo`, `DialogActions`, `Explorable`, `FactList`, `ImageGallery`, `LanguagePicker`,
  `Lightbox`, `ListField`, `LookGrid`, `LookTile`, `LoopVideo`, `MarkdownText`, `Modal`, `OrderBar`,
  `PlanCard`, `PostList`, `PricingTable`, `Prose`, `RadioChips` (its `optionsClass`), `ScreenTour`,
  `Slider`, `StoryTile`, `StruckPrice`, `ThemePreview`, `ThemeToggle`, `TldrBox`, `Toastr`,
  `UpgradePrompt` and `YouTubeVideo` use `join` instead; `ConfirmDialog` and `ShortcutsDialog` hand their `class` to
  `Modal`, `SiteSearch` hands its to `CommandPalette`, `ZoomableImages` hands its to `Lightbox`, `CurrencyField` hands its to `Combobox`, and
  `SwatchChips` passes `optionsClass` on to `RadioChips`. Their `class` is appended after their own
  classes, and replaces one of them only when it is marked important, `<Lightbox class="p-8!">`.
  Their own classes bring no `tailwind-merge`, but one that renders a `Button` or an `Input` brings
  it through that. A component whose element has no classes of its own, such as `Field`,
  `RadioChips` or `Tabs`, puts `class` there unchanged, so there is nothing to merge.
  `tailwind-merge` sees `pc-input` and the other theme classes as one opaque class
  each, so `pc-input` stays beside a caller's `h-10`, and the stylesheet's order decides which
  height applies. Every component the library renders keeps one utility per group on an
  element; `ui-guide/class-conflicts.test.tsx` holds that for every card in the guide.
- **One Preact option hook, for the refs of the components that forward one.** `./forward-ref.ts`'s
  hook, installed on Preact's shared `options` object, is what lets `Button`, `Card`, `Checkbox`,
  `Input`, `InputButton`, `Radio`, `Select` and `Textarea` forward the `ref` each is given to the
  native element it renders instead of Preact applying it to the component itself. Any subpath
  whose module graph reaches one of them loads the hook: the package root (`.`), each of those
  components' own subpaths (`./button` even when only `buttonClasses` is imported), and every
  subpath that renders one of them, directly or through another component. `@spy4x/preact-crud`
  loads it too. To check one subpath, look for `forward-ref.ts` in
  `deno info ui/<file>.tsx`. It acts only on the components it forwards refs for; nothing else in
  this package or a caller's own markup is affected.

## Ledger rows

A line with no real columns — an outcome sentence, a price line — is not a new component. Apply
`theme/preset.css`'s own `border-subtle` token directly: `class="border-subtle flex
items-baseline justify-between gap-4 border-b py-2 last:border-b-0"` on each row, inside whatever
wraps the list (a `<ul>`, a `<div>`, `Card`'s `CardBody`). It is the same token `Table`'s own row
dividers read through `divide-subtle`, so both repaint under every palette, on markup that is not a
table because the content has no columns to be one.

## Components

Each line: the component, its subpath, then its ports and key props. A line the release added holds
a one-sentence summary until someone edits it.

<!-- generated:components:start -->

- `AttachmentList` (`attachment-list`): `id`, `items` (`{ id, name, size, type?, status, progress?, thumbnailSrc?, src?, detail?, link?, error? }[]`), `onDownload?`, `onRemove?`, `onCancel?`, `onRetry?`, `removingId?`, `focusAfterLast?`, `labels?`, `lightboxLabels?` — a ready image opens in `Lightbox`, and a polite status region announces completed and failed uploads
- `Avatar` (`avatar`): `name`, `src`, `alt`, `size`
- `AvatarGroup` (`avatar`): `items`, `max`, `label`, `size` (a `role="group"`, not a list)
- `Badge` (`badge`): `text` or `children`, `tone?` (deprecated `color`), `variant?` (deprecated `type`), `href?` (the whole pill becomes a link), `navigate?`, `data-*?` (on the `span` or the `<a>`)
- `BrandMark` (`brand-mark`): `Icon` (any icon component, such as `IconSprout`), `name` — a tile at `--radius-card` in the accent, then the name; for a public site's header
- `Breadcrumbs` (`breadcrumbs`): `items` (`{ label, href? }`; the last one without `href` is the current page, `aria-current="page"`), `label?` ("Breadcrumb"), `class?` — a named `<nav>` with an ordered list, chevrons between steps that turn around right to left
- `Button` (`button`): `variant`, `size` (`"none"` leaves sizing to `class`), `busy`, `busyLabel`, `class` (merged: a caller's utility wins), native button attrs; `href?` and `navigate?` (router port) render a link; `hotkey?`, `keyshortcuts?` (keys the app binds itself: shown and announced, never bound), `hotkeyHint?`, `kbdLabels?`
- `Card` (`card`): `children`, `class` — a bordered surface with the light-only raised shadow; forwards `ref` to its `<div>`
- `CardBody` (`card`): `children`, `class`
- `CardFooter` (`card`): `children`, `class`
- `CardHeader` (`card`): `title`, `action` and `headingLevel?` (`2`–`6`: the title becomes that heading; plain text without it), or `children`; `class`
- `ChangeList` (`change-list`): `months` (`{ id, title, added, fixed, note? }[]`, newest first; entries `{ text, number?, href? }`), `headingLevel?` (`2` default), `labels?` — new things open, fixes in a counted `<details>`, an anchor on every heading; no JavaScript
- `Checkbox` (`checkbox`): `children` (the label), `labelClass`, `shape?` (`"square"` or `"round"`), native checkbox attrs; forwards `ref`
- `Coachmark` (`coachmark`): `open`, `target` (a ref, or a CSS selector, which prefers an exposed match), `stepId?`, `title`, `children?`, `placement?` (default `"bottom"`), `onClose` (`"escape"`, `"close"` or `"goto"`), `closeLabel?`, `goToLabel?`, `footer?`, `describedBy?`, `class?`
- `Cluster` (`layout`): `gap?` (default `sm`), `align?`, `justify?`, `as?`, `class?` — a wrapping row
- `ColorField` (`color-field`): `value` (`#rrggbb` or `null`), `onChange`, `presets?` (`COLOR_PRESETS`, 16 swatches), `allowNone?`, `noneLabel?`, `legend?`, `hint?`, `error?`, `preview?(color, textColor)`, `name?` (posts the chosen hex, empty for none), `labels?` — round swatches on native radios, plus "Custom" with a colour input and a hex field
- `Combobox` (`combobox`): `items`, `value`, `onChange`, `getLabel?`, `aliasesOf?`, `filter?` (default: `searchEntries` over label and aliases), `groupOf?`, `isGroupLead?`, `onCreate?` (may return a promise), `loading?`, `loadingMessage?`, `ariaLabel?`, `aria-labelledby?`, `id?`, `required?`, `requiredMessage?`, `autoFocus?`
- `CommandPalette` (`command-palette`): `options` (filtered locally; an option may be a command with `icon`, `kbd`, `state`, `disabledReason`, `run` and `keepOpen`) or `search(query, signal, show?)` (debounced, stale calls aborted; `show(options)` lists an early answer that the final one replaces, keeping the highlighted option), `onSelect(option, { alternative, text? })` (Ctrl/⌘+Enter, a Ctrl/⌘-click or a middle click asks for the alternative, such as a new tab), `onOpenChange?(open)`, `onSearched?({ query, results, selected?, chosenPosition?, correction? })` (once per opening for a nonempty top-level query), `filter?` (default `matchOptions`: typos, word order, the other layout and alphabet, `aliases`), `trigger?` (`"button"`, `"field"`, `"icon"`, or a function drawing a trigger of its own from `CommandPaletteTrigger`), `triggerHref?` (a link until hydration), `defaultQuery?`, `showMatch?`, `matchLabels?`, `recent?` (`{ storageKey, storage }`, the recent picks; `addCommandPaletteRecent(storageKey, storage, id)` adds a pick made elsewhere, `clearCommandPaletteRecent(storageKey, storage)` forgets them), `hotkeys?`, `kbdLabels?`, `debounce?`, `searchKey?` (re-asks `search` while open), `labels?`, `dataE2E?`
- `ComparisonTable` (`comparison-table`): `caption`, `products` (first is yours, highlighted), `rows` of `{ capability, values, note?, source? }` (`"yes"`, `"partial"`, `"no"`; `source` is a `{ label, href }` link under the capability), `checkedOn`, `method`, `fit?`, `locale?`, `timeZone?`, `labels?` — scrolls inside itself, first column held; with four or more products a name longer than 5rem wraps from `sm`
- `ConfirmDialog` (`confirm-dialog`): `title`, `message?`, `onConfirm`, `onCancel`, `confirmLabel?`, `cancelLabel?`, `closeLabel?`, `tone?`, `busy?` and `busyLabel?` (no cancel while busy), `confirmDataE2E?`, `cancelDataE2E?`, `secondaryAction?` (a third button between cancel and confirm; a blank label draws none) and `busyAction?` (`"confirm"` or `"secondary"`: which button is busy)
- `CopyBlock` (`copy-block`): `text`, `singleLine?`, `textLabel?` (names `singleLine` text that overflows), `copy?` (clipboard port), `copyLabel?`, `copiedLabel?`, `failedLabel?` — built on `CopyButton`
- `CopyButton` (`copy-button`): `textToCopy` (string, or function read on click), `text?` (visible text; without it, the icon alone; deprecated `title`), `copy?` (port; `false` or a throw is a failure), `variant?` (`"outline"` or `"primary"`, for a button with `text`), `copiedLabel?`, `failedLabel?`, `data-*`, `hotkey?`
- `CurrencyField` (`currency-field`): `value` (code or `null`), `onChange`, `options` (ts-libs `currencyOptions`), `recent?`, `recentLabel?`, `id?`, `ariaLabel?` or `aria-labelledby?` (inside a `Field` its label names the input, and `ariaLabel` is left off), `required?`, `placeholder?`, `autoFocus?` (focuses with the list closed), `optionLabel?`, `optionNote?` (a muted second line under an option's name, ignored by search), `emptyMessage?`, `countMessage?`, `showClearButton?`, `clearLabel?`, `requiredMessage?`, `class?`
- `DashboardGrid` (`widget-card`): `items` (`{ id, size: "stat" | "full", content }[]`), `label`, `minStatWidth?` — consecutive stats share a row; server-rendered `minStatWidth` uses typed CSS `attr()` under `style-src 'self'`, and browsers without typed `attr()` render one column until hydration applies it via CSSOM
- `DataTable` (`data-table`): `columns`, `rows`, `rowKey`, `sort`, `onSortChange`, `caption`, `captionHidden?`, `empty?`, `paging?`, `mode?` (`"client"` default, or `"server"` with `paging.total`), `rowDataE2E?`, `windowing?` (`{ rowHeight, focusKey? }`), `cursor?` (`{ onOpen(row), enabled? }`: `j`/`k` highlight a row, Enter opens it, through `useRowCursor`), `announce?` (`true` default), `labels?` (`noResults`, `rowCount`, `pageRowCount`), `class?`
- `DateRangePicker` (`date-range-picker`): `range`, `onChange`, `timeZone`, `presets` or `withTime`, `labels?` (every key optional), `keyshortcuts?` (keys the app binds itself: the first appears in a tooltip, combinations are announced on the trigger), `kbdLabels?`, `triggerClass?` (utilities for the trigger button, merged after its defaults; `class` goes on the root), `panelClass?` (utilities for the panel, merged after its defaults, such as a sheet at the bottom on a phone), `scrimClass?` (utilities for a scrim behind the open panel; a tap on it closes the panel without reaching the page)
- `DateTimeField` (`date-time-field`): `id`, `label`, `value` (ISO instant or `null`), `onChange`, `timeZone` (IANA; the zone and its offset show beside the input), `min?`, `max?`, `hint?`, `error?`, `required?`, `disabled?`, `labels?` — a `datetime-local` read and written as an instant
- `DecisionCard` (`decision-card`): `title`, `kind?`, `position?`, `meta?`, `context?` (plain text, folded past 6 lines), `options?` (`{ id, label, description?, recommended? }[]`; recommended first, none preselected, `1`–`9`) with `onChoose(option, note)`, `onSend?(text)`, `onDone?(note)` (`e`, or `mod+enter` in the open note without `onSend`), `defaultNote?` (initial note or answer text, read on mount; non-empty opens the disclosure), `onNote?(text)` (called untrimmed on every edit, clearing included, and when pre-hydration text is picked up), `notice?` (or `(note) => notice`, redrawn as the note is typed), `pending?`, `headingLevel?` (`2` default), `autoFocus?`, `hotkeys?` (`true` default), `actionsPlacement?` (`"bottom"` default, `"top"` puts `Add a note` and `Mark done` on the first line for tick-off cards), `guardMs?` (`0` default, ignores answer clicks and hotkeys briefly after mount without disabling controls), `labels?` — one item of a queue to answer; `n` opens the note
- `DemoVideo` (`demo-video`): `poster` (`{ src, srcset?, sizes?, width, height, dark? }`), `sources` (`{ src, type }[]`, WebM first; at least one), `tracks?` (`{ src, srclang, label, kind?, default? }[]`, WebVTT captions, `kind` defaults to `captions`), `title` (names the link "Play video: {title}" and the video), `playLabel?`, `errorLabel?`, `openFileLabel?`, `eager?`, `loop?` (ignored under reduced motion), `class?`, any other attribute (`id`, `data-*`) on the play link
- `DialogActions` (`dialog-actions`): `children` (Cancel first, the submit last), `class?`, any other attribute — a dialog's button row: stacked full width on a phone with the submit at the bottom, right-aligned in one row from `sm`. `Modal`'s `footer` draws the same row
- `Dock` (`dock`): `open`, `onOpenChange(open)`, `label` (the toggle text and the region name), `count?` (a badge; the toggle is named "{label}: {count}"), `header?`, `children`, `onFocusWithinChange?(inside)`, `labels?`, `class?` — a non-modal panel pinned to the bottom-end corner, above `RailShell`'s tab bar; Escape collapses it, a page's single keys skip it (`data-hotkey-scope`), and it publishes `--pc-dock-height` for `Toastr` and the page
- `DocsNav` (`docs-nav`): `groups` (`{ title, items: { href, title }[] }[]`), `current?` (the `href` on screen, `aria-current="page"`), `labels?` — a side list from `lg`, a `<details>` below it; no JavaScript
- `Dropdown` (`dropdown`): `trigger`, `triggerLabel` or `triggerNamedByContent` (one is required), `menuLabel`, `panelHeader?` (drawn above the menu while open, such as a search field; opening focuses it), `vertical` (`"auto"` by default), `horizontal` (`"end"` by default; `"start"`, or the aliases `"left"` and `"right"`, all mirroring under `dir="rtl"`; a menu that would leave the screen moves back onto it)
- `DropdownItem` (`dropdown`): `href`, `navigate?` (a router port), `newTab?` (opens `href` in a new tab; `labels.newTab` is the hidden words), `onClick`, `type`, `disabled` (dims, drops `danger`'s red), `danger`, `class`, `hotkey?`, `hotkeyHint?`, `kbdLabels?`, `checked?`, `multiple?`, `keepOpen?` — a `role="menuitem"` out of the tab order once hydrated, a plain link or button before
- `Elapsed` (`format`): `start`, `end?` (left out or `null`: still running, ticks each second), `now?` (epoch milliseconds; given, nothing ticks), `labels?` (`duration`, `missing`), `class?` — `02:05` in a `<time datetime="PT2M5S">`
- `EmptyState` (`empty-state`): `icon?`, `title?`, `headingLevel?` (`1`–`4`, `3` default; same look at every level), `description?`, `action?`, `inset?` (no box, a card body's padding, for an empty section inside a `Card`)
- `EnhancedForm` (`enhanced-form`): `action?`, `method?`, `onSubmit?`, `sending?`/`done?`/`failed?` slots, `labels?`, `status?`, `class?` (merged) — posts natively before hydration
- `ErrorBoundary` (`error-boundary`): `onError?` (once per caught error, with `errorInfo`), `onReload?` (`location.reload()` default, read on click), `title?`, `description?`, `reloadLabel?`, `headingLevel?`, `dataE2E?`
- `ErrorState` (`error-state`): `message` (renders nothing when empty), `focusOnAppear?` (the panel takes focus when a message appears or changes), `dataE2E?`
- `ErrorSummary` (`error-summary`): `title` (names the region), `children?` (one line under it), `items` (`{ key, label, message }`: a button and its message per row), `onSelect(item, index)`, `countMessage?` (`"2 problems"`), `noneMessage?` (`"No problems left."`), `id?`, `data-*` — a warning panel listing problems, drawn while `items` is not empty, with a polite status line on the count
- `Explorable` (`explorable`): `title`, `children` (the result), `lead?`, `controls?` (in a `<fieldset>` disabled until live), `caption?` (`<figcaption>`), `live?` (default: on once hydrated), `noScriptNote?`, `interactiveLabel?`, `id?`, `class?` — a `<figure>` for an interactive figure
- `FactList` (`fact-list`): `facts` (`{ label, value, hint?, id? }[]`), `class?` — a `<dl>` of label and value rows; a long value drops under its label; no JavaScript
- `FaqList` (`faq-list`): `items` of `{ question, answer, id? }` (a link to `#id` opens that question), `headingLevel?` (`2`–`4`, `3` default), `name?` (exclusive open where supported), `class?` — native `<details>`, no JavaScript; needs 8 px of free space on each side for its highlight and focus outline, and a sticky header over it needs a `z-index`
- `FeatureCard` (`feature-card`): `id` (heading id), `title`, `children`, `Icon?`, `href?`, `linkLabel?` ("Learn more", described by the heading), `linkAttributes?` (the link's `data-*`), `target?`, `rel?` (no default), `media?` (a picture to the edges), `wide?` (two columns from `lg`), `headingLevel?` (`2`, `3`), `class?`, `data-*?` (on the root; its own `data-e2e` wins) — a feature on a public site, no JavaScript
- `Field` (`field`): `id`, `label?`, `children`, `hint?`, `error?`, `required?` (hands `required` to the control, which enforces it; the `*` also shows for a control that is `required` itself), `suffix?`, `labelFor?`
- `FileInput` (`file-input`): `id`, `accept?`, `multiple?`, `maxSize?`, `name?` (zone only), `onFiles?`, `onReject?`, `previews?`, `labels?`, `appearance?` (`"button"`: one button, no list), `buttonVariant?`, `busy?`, `busyLabel?`; inside `Field` (its own `hint?` and `error?` are deprecated; `label?` is the button's text)
- `FilterBar` (`filter-bar`): `search?` (`value`, `onChange`, `label?`, `hotkeyHint?`, `delay?`, `maxLength?`), `filters?` (menus: `id`, `label`, `options`, `value`, `onChange`, `multiple?`, `chipLabel?`, `anyLabel?`, `header?`, `searchable?`, `searchLabel?`, `noMatchesLabel?`), `dateRange?` (`id`, `range`, `onChange`, `onClear`, `timeZone`, `presets`, `label?`, `chipLabel?`), `toggles?`, `sort?`, `count?`, `onClear?`, labels — a `search` landmark with removable filter chips
- `FormatContext` (`format`): Preact context: `<FormatContext.Provider value={createFormatters(settings)}>`; `When`, `OnDay` and `useFormat()` read it; without a provider, this device's format
- `Grid` (`layout`): `gap?` (default `md`), `minColumnWidth?` (`sm`/`md`/`lg`), `as?`, `class?` — equal columns that fill the row
- `HelpPopover` (`help-popover`): `label` (the trigger's text), `title`, `children`, `closeLabel?`, `id?`, `class?`, `dataE2E?` — a ghost help button opening a native `popover` panel; Escape, a click outside and the close button close it, with no JavaScript; once hydrated, Tab and Shift+Tab wrap inside the open panel, and the Escape that closes it does not reach a `Modal` around it
- `HoverCard` (`hover-card`): `trigger` (the caller's link or button), `children` (the card), `label` (the card's name), `class?`, `dataE2E?` — facts and quick actions for a named thing in a list, in a top-layer card that opens after a mouse or pen rests 400 ms on the trigger, or on `i` with the trigger focused; touch and focus alone never open it; Escape, focus leaving and any scroll close it
- `I18nContext` (`i18n`): Preact context: `<I18nContext.Provider value={createTranslator({ language, catalogs })}>`; every component reads its words from it through `useLabels`, an app's own screens through `useT()`; without a provider, English
- `IconPicker` (`icon-picker`): `value` (an id from `@spy4x/preact-icons/registry`, or `null`), `onChange`, `icons?` (`CATEGORY_ICONS`), `allowNone?`, `noneLabel?`, `legend?`, `hint?`, `error?`, `name?`, `labels?`, `disabled?` — a search box over a grid of icon tiles on native radios; search finds names and aliases in the reader's language and in English
- `ImageGallery` (`image-gallery`): `images` (`{ src, alt, thumbSrc?, webpSrc?, width?, height? }[]`), lightbox labels, `controls?`, `layout?`, `hero?`, `lazy?`, `captions?`, `navigation?`, `navigationVariant?`, `snap?`, `slideWidth?`
- `ImportMapper` (`import-mapper`): `header` (`null` without one), `sample`, `fields` (`{ key, label, required?, numeric? }`), `value` (field key → column index or `null`), `onChange(key, column)`, `errors?`, `settings?` (`{ key, label, value, options, error? }`), `onSettingsChange?`, `preview` (`{ line, values, errors? }`), `rowCount?`, `pending?`, `labels?`, `id?` — the middle of an import screen: file settings, a column per field, a checked preview
- `Input` (`input`): native input attrs, `class` (merged); forwards `ref`; `dir="ltr"` on an e-mail, URL or password input, by `type` or `autocomplete`; `dir="auto"` on a username one
- `InputButton` (`input-button`): `icon`, `iconLabel`, `onClick?`, native input attrs; forwards `ref` to the input
- `Isolated` (`bdi`): `message` (the sentence, as a label function of the value), `value` — the value drawn in a `<bdi translate="no">`; `isolate(value)` does the same for plain text; `bidiAmount(text)` isolates a formatted right-to-left amount (keeping `US$` whole and wrapping amounts that already end in a mark)
- `Kbd` (`kbd`): `keys` (`"mod+k"`, `"g t"`) or `children`, `apple?`, `labels?`
- `InlineEdit` (`inline-edit`): `value`, `onSave(value, opened)` (may return a promise; `opened` is the value when the field opened), `editLabel?`, `inputLabel?`, `savingLabel?`, `errorMessage?`, `disabled?`, `textId?` (names a heading around it), `dataE2E?`
- `KanbanBoard` (`kanban-board`): `columns`, `items`, `renderItem`, `itemLabel`, `onMove`, `onOpen?`, `labels?`, `headingLevel?` — controlled; Move menu, touch or mouse drag, and keyboard moves
- `LayoutCustomiser` (`layout-customiser`): `open`, `onClose`, `title`, `items` (`{ id, title, hidden }[]`), `onChange(layout)`, `onReset?`, `error?`, `labels?` (`close` names the header's ✕), `sortableListLabels?` (the inner `SortableList`'s words: handle names, Move menu, instructions, announcements)
- `Lightbox` (`lightbox`): `images`, `index`, `open`, `onClose`, `onIndexChange`, `label?`, `closeLabel?`, `previousLabel?`, `nextLabel?`, `videoErrorLabel?`, `openFileLabel?`, `counterLabel?`, `controls?`, `caption?`, `renderHeaderActions?`
- `Link` (`link`): `href`, `navigate?` (router port), `class`, native anchor attrs — a real `<a>`; a plain click goes through `navigate`
- `ListField` (`list-field`): `id`, `label` (the `<legend>`), `value` (`string[]`), `onChange`, `max?`, `maxLength?`, `name?`, `placeholder?`, `hint?`, `error?`, `disabled?`, `multiline?` (each line a textarea that grows as it wraps), `labels?` — Enter adds a line, Backspace in an empty one removes it
- `LanguageButton` (`language-picker`): The `LanguageDialog` props without `open` and `onClose`, plus `buttonDataE2E?` — a ghost button with `IconGlobe` and the language in use named in itself, opening the dialog; focus returns to it on close
- `LanguageDialog` (`language-picker`): `open`, `onClose`, `languages`, `current`, `onSelect`, `pending?`, `unavailable?`, `failed?`, `automatic?`, `labels?`, `pickerLabels?` — a `Modal` holding the list; a choice applies at once and the dialog stays open
- `LanguagePicker` (`language-picker`): `languages` (tags), `current` (`null` = automatic), `mode?` (`"list"` listbox, `"links"` or `"menu"` globe dropdown), `href?` (links, menu), `onSelect?` (list), `pending?`, `unavailable?`, `failed?`, `automatic?`, `labels?` — each language by its own name; links work without JavaScript but need a network connection
- `LoadingSkeleton` (`loading-skeleton`): `rows`; `fields` draws a form's fields instead, with no card, for inside a card; the pulse stops under reduced motion
- `LoadingSpinner` (`loading-spinner`): `label`, `loadingLabel?` (hidden word without a `label`, default `"Loading"`), `size`; stands still under reduced motion
- `LookGrid` (`look-grid`): `children` (the looks), `label?` — aligned columns: one on a phone, two from `md`, three from `lg`; a child with `lead` (a lead `StoryTile`) spans two from `lg`; no JavaScript
- `LookTile` (`look-tile`): `href`, `name`, `price`, `photo` (`{ variants, alt, sizes? }`), `sizes?` (`{ label, soldOut? }[]`), `chosenSize?`, `colors?` (`{ name, color }[]`, `color` a `#rrggbb` hex drawn as an SVG fill, so a strict `style-src` allows it; any other form is left out), `soldOut?`, `viewTransitionName?`, `priority?`, `headingLevel?`, `labels?` — a 3:4 photo as the card, one link; no JavaScript
- `LoopVideo` (`loop-video`): `poster` (`{ src, srcset?, sizes?, width, height, dark? }`), `sources` and `darkSources?` (`{ src, type }[]`, WebM first), `title` (the video's name), `name` (the button says "Pause animation: {name}"), `pauseLabel?`, `playLabel?`, `eager?` (a first-screen poster), `buttonPlacement?` (`"over"`, the default, or `"below"` the clip), `class?` — a silent loop that plays while half of it is in view
- `MarkdownText` (`markdown-text`): `text` (untrusted Markdown, such as a model's answer), `inline?` (a `span` with inline formatting and line breaks only, for a one-line slot), `renderText?` (renders each plain-text run, never code: the one way to add a link, for a pattern the app trusts), `class?` — paragraphs, bullet and numbered lists nested up to three levels, fenced code blocks that scroll sideways, heading lines as semibold paragraphs, `**strong**`, `*em*` and `` `code` ``; everything else, HTML and links included, shows as the text written, never as markup; paragraphs, items and the inline root take `dir="auto"`; parsing is linear in the text's length; no JavaScript
- `Modal` (`modal`): `open?` or `defaultOpen?`, `onClose?`, `title?` or `ariaLabel?`, `children`, `footer?` (laid out as `DialogActions`), `cancelLabel?`
- `MoneyDisplay` (`money-display`): `amount` (smallest unit), `currency`, `locale?` (default: the region of `FormatContext`), `decimals?`, `tone?` (`"plain"`, `"negative"`, `"signed"`), `colorNegative?` (deprecated), `class?`
- `MoneyInput` (`money-input`): `value` (smallest unit or `null`), `onChange`, `currency`, `currencies?` and `onCurrencyChange?` (turns the unit into a picker button opening a `CurrencyField` popover), `recentCurrencies?`, `currencyLabel?`, `locale?` (default: the region of `FormatContext`), `decimals?`, `min?`, `max?`, `name?`, `id?`, `invalidMessage?`, `tooLargeMessage?`, `rangeMessage?`, `decimalsMessage?`, `required?`, `autoFocus?`, `class?` (the bordered box)
- `MoreMenu` (`page-header`): `label` (required: the trigger shows three dots), `children` (`DropdownItem`s), `dataE2E?`
- `Notice` (`notice`): `tone?` (`info` default, `warning`, `success`, `danger`), `title?`, `children` (the body), `action?`, `urgent?` (`role="alert"`), `live?` (default `true`: `role="status"`; `false`: no role unless `urgent`), `keepRegion?` (default `false`: keeps an empty `sr-only` live region mounted while empty, unless `live` is `false` and not `urgent`), `onDismiss?`, `dismissLabel?`, `data-*`; renders nothing when empty unless `keepRegion` keeps a live region
- `NumberStepper` (`number-stepper`): `value`, `onChange`, `max`, `min?` (default `0`), `step?` (default `1`), `largeStep?`, `zeroLabel?` (a word such as "Off" for `0`), `disabled?`, `locale?`, `label?` or `aria-labelledby?` (one is needed), `aria-describedby?`, `labels?`, `id?`, `class?` — "− 3 +" for a small whole number applied as it changes; a `role="spinbutton"` that owns the keys (arrows, PageUp and PageDown, Home, End, a digit)
- `OnboardingChecklist` (`onboarding-checklist`): `steps` (`{ id, title, description?, done, action? }`; done comes from the app), `onDismiss?`, `title?`, `headingRef?`, `progressLabel?`, `dismissLabel?`, `finishLabel?`, `completeMessage?`, `actionVariant?` (`primary` default, `secondary`)
- `OnDay` (`format`): `at` (a `Date`, epoch milliseconds or ISO string), `labels?` (`missing`, `title`), `class?` — the day in the `FormatContext` format, in a `<time datetime>`
- `OnOffButtons` (`on-off-buttons`): `value`, `amount`, `onChange` (deprecated `onSwitch`), `ariaLabel?` (the pair's accessible name; deprecated `label`); each half has `aria-pressed`
- `OnThisPage` (`on-this-page`): `links` (`{ label, href }` plus any anchor attribute, such as `data-*`), `label?` ("On this page"), `openFrom?` (`lg` default, `xl`) — a named `<nav>`: a sticky list in a side column from `openFrom`, a `<details>` below it; nothing for an empty list
- `OrderBar` (`order-bar`): `message`, `actions` (one or two `{ label, shortLabel?, icon?, href?, name?, value?, attributes? }`), `secondary?`, `status?`, `note?`, `form?`, `labels?` — sticky bar on a phone, sticky panel from `lg`; links or submit buttons
- `Page` (`layout`): `as?`, `class?` — the content column: max width, page gutter, `xl` between sections
- `PageAction` (`page-header`): `label` (always its name), `Icon`, `href?` (a link) or `onClick?`, `navigate?`, `variant?`, `disabled?`, `dataE2E?`; icon and label at every width; `hotkey?`, `keyshortcuts?` (shown and announced, never bound)
- `PageHeader` (`page-header`): `title` (two lines on a phone, one from `sm`, then an ellipsis), `headingLevel?` (1–6), `heading?` (in place of the title; truncates itself), `subtitle?` (wraps in full, never cut), `mark?`, `back?` + `navigate?`, `action?`, `menu?` + `menuLabel?`, `menuDataE2E?`, `titleDataE2E?`, `subtitleDataE2E?`
- `PageHero` (`page-hero`): `title` (the page's `<h1>`), `eyebrow?`, `lead?`, `children?` (buttons), `author?` (`name`, `href?`), `updated?` (`YYYY-MM-DD`, a `<time datetime>` counted in UTC), `note?` (a caveat under the byline), `labels?` (`by`, `updated`), `size?` (`"page"` or `"home"`, the marketing hero `h1`), `media?` (product media after the text), `mediaPlacement?` (`"below"` or `"side"` from `lg`), `class?` (the band's background) — the top band of a public page, with a quiet byline under the buttons, or a home page hero with the product's media, no JavaScript
- `PageTitle` (`page-title`): deprecated, use `PageHeader`; removed in the next major. `children`, `headingLevel?` (default 1), `class`
- `Pagination` (`pagination`): `page`, `pageCount`, `onChange`, `label`, `previousLabel`, `nextLabel`, `previousName?`, `nextName?` (the two buttons' accessible names, `"Previous page"` / `"Next page"`), `pageLabel`
- `PasswordInput` (`password-input`): native input attrs except `type`, `labels?` (`show`, `hide`; English in `defaultPasswordInputLabels`), `toggleDataE2E?` — an `Input` with an eye button that shows and hides the password; the button is `type="button"`, named "Show password" or "Hide password" for what a press does, and never submits
- `PeriodStepper` (`period-stepper`): `period`, `onChange`, `now`, `timeZone`, `options?` (first weekday), `labels?`, `locale?`, `currentHotkey?`, `singleKeys?`, `align?` (`"start"` or `"end"`, the side it is aligned to) — steps through weeks or months with `[`, `]` and `t`; the period maths is `@spy4x/time/period`
- `PlanCard` (`billing`): `planName`, `highlighted?`, `showRecommendation?`, `status?` (`SubscriptionStatusValue`), `price?`, `secondPrice?` (`{ price, notes? }`, a second way to pay for the same plan), `compare?` (`PlanComparison`: `{ price?, priceNote?, label, showLabel?, note }`, amounts struck out after the two price lines), `periodEnd?`, `cancelAtPeriodEnd?`, `manageAction?` (a form posts there), `onSubmit?`, `pending?`, `locale?`, `timeZone?` (default `"UTC"`), `labels?`
- `PostList` (`post-list`): `posts` (`{ href, title, description?, publishedAt, readMinutes?, meta?, lang?, dir?, image? }[]`; `meta` adds plain-text entries to the muted line; `lang` sets the title's and description's language, `dir="auto"` unless `dir` is given; `image` is a decorative `{ src, width, height, srcset?, sizes? }` cover, uncropped in its own shape, above the text in a narrow list and 224 px wide beside it once the list itself is at least 576 px (36 rem) wide), `headingLevel?` (`2` default), `label?`, `labels?`, `eagerFirst?` (the first cover loads eagerly) — the whole row is the link's target; dates in UTC; no JavaScript
- `PrevNext` (`prev-next`): `previous?`, `next?` (`{ href, title }`), `labels?` — two whole-card links at a guide's end, next on the end side; no JavaScript
- `PricingTable` (`billing`): `plans` (`PricingPlan[]`, smallest-unit amounts, `unit?`, `chooseAttributes?` for that plan's "Choose" button's `data-*`), `onChoose?`, `pending?`, `action?`, `fieldName?` (default `"planId"`), `defaultInterval?`, `locale?`, `labels?`, `data-*?` (on the root) — one posting form per plan
- `Progress` (`progress`): `value`, `max`, and a name: `label` with `id` (a caption), or `ariaLabel` (no caption)
- `Prose` (`prose`): `html` (already safe rendered Markdown) or `children`, `as?` (`"div"`/`"article"`), `anchors?` (a link beside each `h2` and `h3` with an `id`), `copyCode?` (a hidden copy button beside each `<pre>`, wired by `ProseCodeCopy`), `labels?`, `class?` — article type from the tokens, at most `max-w-2xl` wide (about 88 characters; a `max-w-lg` column around it gives about 65); each table of `html` in a focusable scroll region named by its caption, else the nearest heading or `<details>` summary before it, else `labels.table`, with a number from the second region of the same name ("Limits 2"), its first column staying in view unless a cell spans rows or columns; code blocks scroll sideways and are Tab stops; code, inline or in a block, reads left to right on a right-to-left page unless it names its own `dir`; no JavaScript
- `ProseCodeCopy` (`prose-copy`): `copy?` (clipboard port) — renders nothing; reveals and wires the copy buttons of `Prose` with `copyCode`, as a Fresh page's one island
- `QuickAdd` (`quick-add`): `onAdd` (gets the parsed line; a returned promise that rejects keeps the line), `zone?`, `now?`, `label?`, `placeholder?`, `hint?` (text or a function of the parsed line), `busy?`, `labels?`, `dueLabel?`, `dataE2E?` — a one-line "add" field with a live preview of what it understood
- `Radio` (`radio`): `children` (the label), `labelClass`, native radio attrs; forwards `ref`
- `RadioChips` (`radio-chips`): `legend`, `name`, `options` (`id?`, `inputAttributes?` each), `defaultValue?` or `value?`, `onChange?`, `hideLegend?`, `hint?` — `ToggleChips`' look on native radios; works without JavaScript
- `RadioGroup` (`radio`): `legend`, `name`, `options`, `defaultValue?` or `value?`, `onChange?`, `required?` (on every radio)
- `ResendButton` (`resend-button`): `onResend`, `readyAt?` (ms since the epoch), `busy?`, `label?`, `busyLabel?`, `waitingText?` (seconds → text), `readyText?`, `sentText?` — the "Not there?" line under "Check your inbox": a countdown sentence out of live regions, then a ghost button; focus goes to a status line after a resend
- `RunSteps` (`run-steps`): `steps` (`{ id, label, state, hint?, value?, verdict?, progress?, detail? }`; state is `pending`, `running`, `done`, `failed`, `unavailable` or `stopped`), `labels?` (the state words), `aria-labelledby?` — a fixed list of a run's steps that fills in as it goes
- `SegmentedControl` (`segmented-control`): `options` (`{ value, label }`), `value`, `onChange`, `ariaLabel` (required); a radio group with one tab stop, arrows and Home/End choose
- `Rich` (`i18n`): `parts` (from `useT().parts(key, values)`), `tags?` (a renderer per tag, given its text) — a translated sentence with spans the caller draws; a message or a value never becomes markup
- `Section` (`layout`): `title?`, `description?`, `headingLevel?` (2–4), `action?` (controls beside the heading), `as?` (`section`/`article`/`aside`/`div`), `class?`
- `SectionHeading` (`section-heading`): `children`, `id` (the heading's), `targetId?` (where the anchor links, default `id`; give that element `scroll-mt-16`), `headingLevel?` (`2`–`4`, default 2, `Prose`'s sizes), `labels?`, `class?` (merged) — a heading with `Prose`'s "Link to this section" anchor beside it; no JavaScript
- `Select` (`input`): `options`, `placeholder?`, native select attrs; forwards `ref`
- `ScreenTour` (`screen-tour`): `steps` (`{ id, label, text?, group?, image: { src, alt, width, height, srcset?, sizes? } }[]`), `frame` (`"plain"`, `"browser"`, `"phone"`), `browserUrl?`, `numbered?`, `fetchPriority?`, `lazy?`, `onSelect?`, labels, `class?` — tabs beside a framed screenshot that swaps
- `SettingGroup` (`setting-row`): `title` (its `h2`), `description?`, `children`, `dataE2E?`
- `SettingList` (`setting-row`): `children` (`SettingRow`s) — a card with a rule between rows
- `SettingRow` (`setting-row`): `label`, `value`, `action?` (stays beside the text on a phone), `stack?` (below `sm`, the action goes on its own line under the text, at the start; for a wide control), `dataE2E?`
- `ShortcutsDialog` (`shortcuts-dialog`): `open`, `onClose`, `shortcuts`, `title?`, `closeLabel?`, `defaultGroup?`, `apple?`, `kbdLabels?`
- `SiteSearch` (`site-search`): `fetch` (the page's `fetch`, a port), `src?` (default `/search.json`, a serialised `@spy4x/search` index), `commands?`, `groupOrder?`, `labels?`, `onSearched?({ query, results, chosenPosition?, chosenKind?, correction? })`, `trigger?` (`"field"` or `"icon"`), `searchPage?` (the search page's address up to `q=`, default `/search?q=`), `hotkeys?`, `kbdLabels?`, `dataE2E?`, `class?` — a website's search, built on `CommandPalette`; a link to `searchPage` until hydration; `openSiteSearch(query?)` opens it from elsewhere on the page through `SITE_SEARCH_OPEN_EVENT`, and `SITE_SEARCH_BUSY_EVENT` reports when an open starts or stops waiting for the palette (all exported from `@spy4x/preact-ui/site-search`)
- `Slider` (`slider`): `label`, `value`, `min?`, `max?`, `step?`, `onInput?(value)`, `format?`, `valueText?` (`aria-valuetext`), `marks?` (at most two `{ value, label }`), `hint?`, `disabled?`, `id?`, `name?` — a native `<input type="range">`
- `SortableList` (`sortable-list`): `items` (`{ id }[]`), `renderItem`, `itemLabel`, `onMove(from, to)`, `labels?`, `class?` — controlled; drag a handle (touch or mouse), use its Move menu, or use the keyboard
- `Stack` (`layout`): `gap?` (default `md`), `as?`, `class?` — a column
- `StatusMark` (`status-mark`): `status` (a project's `ready`/`in-use`/`beta`/`wip`/`paused`/`archived`/`known-issue`/`outcome`/`live`/`offline`, or a job's `running`/`done`/`parked`/`blocked`/`waiting`/`failed`/`out-of-time`/`out-of-budget`/`out-of-turns`/`stopped`/`queued`/`claimed`; `running` pulses, and holds still under reduced motion), `label?` — a sibling of `Badge`, which has no shape
- `Steps` (`steps`): `items` of `{ title, text? }`, `headingLevel?` (`3` or `4`, `3` default), `orientation?` (`"horizontal"` from `lg` up), `class?` — an `<ol>` numbered by a CSS counter
- `StoryTile` (`story-tile`): `href`, `title`, `publishedAt`, `topic?`, `readMinutes?`, `cover?` (`{ variants, alt, sizes? }`), `lead?`, `priority?`, `viewTransitionName?`, `headingLevel?`, `navigate?`, `labels?` — a 3:4 cover (or the title on a panel) as the card, one link; dates in UTC; no JavaScript
- `StruckPrice` (`billing`): `amount` (formatted by the caller), `label` (spoken before it), `showLabel?`, `class?` — a regular amount struck out after a lower one, as `PlanCard`'s `compare` draws it, for a price outside that card
- `SubscribeForm` (`subscribe-form`): `id`, `action`, `onSubmit?` (resolves to `{ status, error? }`), `status?` (`idle`/`sending`/`sent`/`invalid`/`failed`/`already`), `email?`, `error?`, `layout?` (`"inline"` default, or `"stacked"`), `privacyHref?`, `consent?`, `labels?`, `class?` — an email sign-up that posts without JavaScript, with a honeypot
- `SwatchChips` (`swatch-chips`): `legend`, `name`, `options` (`{ value, name, color, disabled?, id? }[]`), `defaultValue?` or `value?`, `onChange?` — `RadioChips` with a colour swatch before each name; works without JavaScript
- `Table` (`table`): `headerSlot`, `bodySlots`, `bodyKeys?` (one identity per row; position when omitted), `footerSlot`, `caption?`, `captionClass?`, `rowDataE2E`, `rowProps?` (props per body row, such as `useRowCursor`'s), `stacked?` (below `sm`, or below `lg` with `"lg"`, one card per row instead of a sideways scroll; label each value with `TableCellLabel`)
- `TableCellLabel` (`table`): `children` — a column's name before a value in a stacked `Table`'s phone card; hidden from `sm` up (`lg` with `stacked="lg"`) and from screen readers, which read the header
- `Tabs` (`tabs`): `tabs`, `active`, `onChange`, `lazy`, `scroll?`, `hotkey` per tab, `hotkeyHint?`, `kbdLabels?`
- `TagInput` (`tag-input`): `value`, `onChange`, `suggestions?`, `ariaLabel?`, a `Field` around it (its own `label?` and `error?` are deprecated), `required?`, `requiredMessage?`, `disabled?`, `removeLabel?` — several tags typed or picked, each a removable chip
- `Textarea` (`input`): native textarea attrs, `class`; forwards `ref`
- `ThemePreview` (`theme-preview`): `children` (the frame's slot), `defaultTheme?` (`dark`), `labels?`, `name?`, `hideLegend?`, `class?`, `frameClass?`, `inputAttributes?` (per radio, by value) — a Dark / Light `RadioChips` pair over a frame drawn in that palette; needs `theme-preview.css`
- `ThemeToggle` (`theme-toggle`): `store` (a `createThemeStore()` from `@spy4x/preact-signals/theme`), `labels?`, `hintForMs?` — one icon button cycling auto, light and dark; `hotkey?`
- `Timeline` (`timeline`): `items` (`{ id, title, at, when, description?, tone?, dataE2E? }[]`), `label?`, `empty?`, `live?`, `following?`, `onFollowingChange?`, `labels?` — an ordered list of events joined by a line; `live` follows new events like a log view
- `TldrBox` (`tldr-box`): `items`, `title?` ("In short"), `headingLevel?` (`2` default), `id?`, `class?` — a named `<section>` in a hairline box; nothing for no items
- `Toastr` (`toastr`): `toasts` (each may carry an `action`, with its own `dataE2E`), `onDismiss`, `corner`, `label`, `dismissLabel`, `dataE2E`; Alt+T focuses the last toast in `toasts`, Escape hands focus back
- `ToggleChips` (`toggle-chips`): `options`, `value`, `onChange`, `mode?` (`multiple`/`single`), `ariaLabel?` (deprecated `label`), `tone?` (deprecated `color`) — pressable `Badge`-look chips with `aria-pressed`
- `LinkChips` (`link-chips`): `options` (`{ href, label, count?, current? }[]`), `ariaLabel`, `countUnit?`, `class?` — a `<nav>` of link chips for a server-rendered filter, plain links without JavaScript; the current one has `aria-current="page"`; scrolls focused and current chips clear of the phone fade when hydrated or paired with `LinkChipsScroll`
- `LinkChipsScroll` (`link-chips-scroll`): renders nothing; wires every server-rendered `LinkChips` row on the page through `enhanceLinkChips`, as a tiny island under a strict CSP
- `MenuEscape` (`menu-escape`): renders nothing; Escape closes the open server-rendered menu that holds focus, and so does focus leaving it, as a tiny island under a strict CSP
- `Turnstile` (`turnstile`): `siteKey?` (empty renders nothing), `onToken?(token | null)`, `resetKey?`, `theme?` (`auto`/`light`/`dark`), `language?`, `action?`, `error?`, `label?`, `loadError?`, `failedMessage?`, `expiredMessage?`, `class?` — Cloudflare's bot check for a public form; `turnstileField(siteKey, options?)` is the server-rendered form
- `ToggleField` (`toggle-field`): `id`, `label`, `value`, `onChange` (deprecated `onToggle`), `description?`, `error?`, `name?` (handed to the switch)
- `ToggleSwitch` (`toggle-switch`): `value`, `onChange` (deprecated `onToggle`), `disabled`, `ariaLabel` (deprecated `label`), `aria-invalid?`, `name?` (posts `name=on` through a hidden input while on and enabled, nothing otherwise, like a checkbox); no `required`: a switch is never empty
- `Tooltip` (`tooltip`): `content`, `ariaLabel` (deprecated `label`), `placement`, `focusable`
- `Tour` (`tour`): `steps` (`{ id, target, title, body?, placement? }`), `open`, `index`, `onIndexChange`, `onClose` (`"done"`, `"skip"`, `"escape"` or `"goto"`), `nextLabel?`, `backLabel?`, `skipLabel?`, `doneLabel?`, `stepLabel?`, `closeLabel?`, `goToLabel?`
- `UpgradePrompt` (`billing`): `href`, `navigate?` (router port), `labels?` (`title`, `message`, `action`) — draws no box, so it sits inside a card
- `UnsavedGuard` (`unsaved-guard`): `when`, `navigate` (router port), `owns(url)` (which addresses the router handles), `onDiscard?`, `labels?`, `leaveGuard?` (guards navigation started from code) — asks before leaving with unsaved changes, by a link, from code, by Back or Forward, or by closing the tab
- `UsageMeter` (`usage-meter`): `used`, `limit`, `format`, `label`, `warnAt?` (80), `labels?`, `locale?`, `marker?` (`{ at, label }`), `tone?` (`"status"`, `"neutral"`) — the figures, a bar and a line saying what is left or how far over; `role="meter"`
- `VirtualList` (`virtual-list`): `items`, `estimates`, `renderItem`, `listRef?` — a page-scrolling list with variable row heights
- `When` (`format`): `at`, `now?` (epoch milliseconds; default the time of the render, so an app that renders on the server passes the same `now` to the server and the browser render, or the two can disagree by a minute), `labels?` (`relative`, `missing`, `title`), `class?` — `3 days ago` in a `<time datetime>` titled with the exact instant
- `WidgetCard` (`widget-card`): `title`, `status` (`loading`/`error`/`empty`/`ready`), `size?`, `loadingLabel`, `caption?`, `menu?`, `href?`, `errorMessage?`, `onRetry?`, `emptyLabel?`, `skeletonDelay?`
- `WidgetStat` (`widget-card`): `value`, `valueLabel?`, `sizeBy?`, `lines?`
- `WindowFrame` (`window-frame`): `variant` (`"plain"`, `"browser"`, `"terminal"`, `"phone"`), `title?` (address or terminal title; names the terminal's output), `children`, `caption?` (a `<figcaption>`), `class?`
- `YouTubeVideo` (`youtube-video`): `videoId`, `poster` (`{ src, srcset?, sizes?, width, height }`, the caller's own file), `title` (names the link "Play video: {title}" and the player), `playLabel?`, `eager?`, `class?`, any other attribute (`id`, `data-*`) on the play link — YouTube's player only after the press
- `ZoomableImages` (`zoomable-images`): `containerSelector?`, `imageSelector?`, `fallbackAlt?`, `zoomLabel?`, `previousLabel?`, `nextLabel?`, `onOpen?`

<!-- generated:components:end -->

## Usage

```tsx
import { Badge, Button, Toastr, ToggleSwitch } from "@spy4x/preact-ui"
// or one component at a time, so the barrel does not pull in the rest
import { Badge } from "@spy4x/preact-ui/badge"
```

Wiring side effects through ports, so the package stays app-agnostic:

```tsx
<ToggleSwitch value={archived} onChange={(next) => settings.archive.set(next)} />

<CopyButton textToCopy={invoice.id} copy={(text) => app.clipboard.copy(text)} />

<Toastr toasts={app.toast.list.value} onDismiss={app.toast.remove} />

<Tabs
  active={section.value}
  onChange={(id) => section.set(id)}
  tabs={[
    { id: "metrics", label: "Metrics", content: <MetricsList /> },
    { id: "logs", label: "Logs", content: <LogList />, disabled: !canReadLogs },
  ]}
/>
```

`Tabs` is controlled — `active` in, `onChange` out, no selection state of its own — and it is not a
router, so the caller wires it to whatever state it uses. By default every panel is rendered and the
inactive ones are `hidden` (attribute plus utility), which keeps each `aria-controls` resolving and
every panel in the accessibility tree; `lazy` renders only the active panel and drops `aria-controls`
from the tabs whose panel it omitted. Ids are derived from each `TabItem.id` (`${id}-tab`,
`${id}-panel`) and never generated, so keep them unique per document. Left/Right move between tabs
and Home/End jump to the ends; Up/Down stay with the page. The decision table is the exported
`nextTabIndex`. The tab row wraps onto a second line when it runs out of room; `scroll` keeps it on
one line that scrolls sideways instead, with room for the focus ring of the end tabs and a fade on
the edge that hides tabs. A selected tab under a fade or out of sight is scrolled to the centre of
the row, so a neighbour shows past it.

An app's first load needs no component of its own. `LoadingSpinner` already centres itself in a
flex column, so giving it the window's height and the page's colour makes it the whole screen:

```tsx
if (!app.ready.value) {
  return <LoadingSpinner size="lg" label="Loading your workspace…" class="min-h-dvh bg-canvas" />
}
```

`min-h-dvh` follows a phone's collapsing address bar, and the spinner sits in the normal flow, so
a toast or dialog raised during the load stays on top of it.

`Toastr` auto-dismisses each toast after `toast.duration` milliseconds (default
`defaultToastDuration`, which is 5000; `0` keeps it until dismissed) and reports it through
`onDismiss` — the caller owns the stack. `createToastStore` in `@spy4x/preact-signals` writes
that same `duration` field, so the wiring above needs no adapter. The id needs none either: the
exported `ToastId` (`string | number`) is the type of `ToastItem.id`, the id `onDismiss` is called
with, and the id that store's `remove` takes.

A toast carries an `id`, a `body`, and optionally a `type`, a `title`, a `duration` and a
`dismissLabel`, and a `dataE2E` that the component puts on that toast's own element as `data-e2e`,
so a test can wait for one message rather than for any text in the stack. The component renders the
variant's glyph, the `title` in bold above the `body` when there is one, and a dismiss button; the
title sits inside the toast's live element, so a screen reader hears it with the body. The component
invents no title: a hand-built toast without one renders none, and neither does an empty one.
`createToastStore` always writes one — the caller's, or its kind's default (`"Info"`, `"Success"`,
`"Error"`, `"Warning"`, overridable through its `titles` option) — so a store-fed toast always shows
a heading. Until [#207](https://github.com/spy4x/preact-components/issues/207) the store wrote it
and this component dropped it.

By default the stack sits at the bottom on phones, above the tab bar and dock, and at the top end
from `sm` up (top right in English, top left in Arabic). Set `corner` to keep one placement at every
width. The corners are `"top-left"`, `"top-right"`, `"bottom-left"` and `"bottom-right"`, with
2rem gutters. In a window narrower than `sm`
(640 px) a corner only picks the top or the bottom: the stack spans the width, 1rem from the left,
the right and that edge, so a toast is centred and never leaves a narrow phone's screen. The dismiss
button is a `TOUCH_TARGET`, 44 px each way on a phone and 36 px from `sm` up, around its 16 px
cross. Below `sm` the stack keeps its width cap even with `class="left-4 right-auto"`, so long
messages still leave room for both gutters. To override an offset or width at every breakpoint,
mark the utility important. For example, `class="top-20!"` puts the stack under a header on a phone
and on a desktop alike. The toasts keep the order of
`toasts` in every corner, and each one slides in from its corner's side unless the reader prefers
reduced motion.

**The stack is always in the document, an empty one included.** It renders as a named region marked
`aria-live="polite"` whether or not it holds a toast, which is what lets a screen reader announce a
toast that arrives later: an area created together with its first message is commonly not announced
at all, because the reader sees a new subtree rather than a change to one it is watching. An empty
stack has no children, no padding and no minimum height, so it paints nothing and costs no layout —
positioned `fixed` it is out of flow, and a caller that overrides that to `static` gets a
zero-height box. What it does cost is one named landmark on every page that mounts it, so mount one
stack per page rather than one per view.

Inside that polite area an error toast additionally carries `role="alert"`, which interrupts;
every other variant carries `role="status"`. Both roles imply `aria-atomic`, so a reader announces
the whole toast rather than the one text node that changed.

The timer pauses while the pointer is over the stack, focus is inside it or a modal dialog blocks
it. A toast that arrives behind a modal gets its full time after the last blocking dialog closes.
An existing toast resumes with its remaining time once all three conditions clear. The
pointer leaving does not resume a toast that focus is still inside, nor focus leaving one the
pointer still rests on. Moving focus _within_ the stack, from a link in a toast's body to its
dismiss control, does not resume it. Raising a toast's `duration` while it is on screen is the one
thing that refills the budget rather than continuing it, which is how a caller extends a toast it
has already shown.

Alt+T, pressed anywhere on the page while the stack holds a toast, moves focus to the action
button of the last toast in `toasts` (the newest in `createToastStore`'s order), or to its dismiss
control when the action is absent or has already run. The shortcut skips buttons in the message.
After use, the action stays disabled until the toast leaves. Focus inside the stack holds every timer.
The region announces the shortcut in `aria-keyshortcuts="Alt+T"`. The physical key is read
(`event.code`), so Option+T works on a Mac, and a press with Ctrl, Command or Shift held, one a
page handler already cancelled, or one typed while an input method composes is left alone. Escape
inside the stack returns focus to the element it came from and dismisses nothing; the timers resume
once focus has left. Alt+T with an empty stack, and Escape with nothing to return to, stay
uncancelled for the page's own handlers. The press is taken in a text field too, so while a toast
is on screen Option+T on a Mac moves focus instead of typing "†".

A toast can carry one `action`, a `ToastAction` of `{ label, onAction, dataE2E? }`, for "Note
deleted. Undo". It renders as a real `<button>` named by its visible label alone, on its own line
under the body and before the dismiss control, so Tab reaches it first, a long label wraps instead
of pushing the dismiss control off a phone's screen, and a screen reader hears the message and the
label once when the toast arrives. The button is a touch target (`TOUCH_TARGET`): at least 44 px
tall and wide on a phone, 36 px from `sm` up. `dataE2E` on the action becomes `data-e2e` on that
button, so a test presses `[data-e2e="note-undo"]` whatever the label says; without it the button
carries no such attribute. Pressing it, by pointer, Enter or Space, runs `onAction` once and then dismisses
the toast through `onDismiss`, even when `onAction` throws; a second press that lands before the
stack re-renders does nothing. An async `onAction`'s rejection is not caught. Dismissing a toast
through its action or its dismiss control while focus is inside it returns focus to the element it
came from, unless the action moved focus itself or that element has left the page. A toast with
an action and no `duration` of its own stays `defaultToastActionDuration` (10000 ms) instead of
5000, so there is time to read it and reach the button, and like every toast
it holds while the pointer or focus is on it. To keep an action toast until somebody dismisses it,
pass `duration: 0`, which suits an Undo that someone may need long after it appeared. Not
`Infinity`: the browser turns that delay into `0` and dismisses the toast at once (the table under
`resolveDuration`). `createToastStore` carries a message's `action` onto
its entry, so `toast.info({ body: "Note deleted", action: { label: "Undo", onAction: restore } })`
is the whole call.

`duration` is not validated, and `resolveDuration` documents what each odd value does. The short
version: pass `0`, a positive number of milliseconds up to 2,147,483,647, or nothing. A negative
number and `Infinity` both dismiss the toast at once, because the browser runs either as a zero
delay, and so does anything above 2,147,483,647 ms (about 24.8 days), because browsers hold a
timer's delay as a 32-bit signed integer. `NaN` starts no timer and so keeps the toast like `0`
does.

**This component owns the dismiss timer, and the store it is wired to owns none.** The pause can
only hold a timer this component runs, so `createToastStore` from `@spy4x/preact-signals`
schedules nothing: it holds the list, and `onDismiss` calls its `remove`. The side that can see a
pointer resting on a toast is the side that should be timing it, which is why the timer lives here
rather than there.

It used to be the other way round in both halves, and both were quiet. The store scheduled a
removal per toast, so a store-fed toast was taken away on the store's own schedule whatever the
pointer was doing and the pause reached nothing
([#175](https://github.com/spy4x/preact-components/issues/175)); and the store wrote the delay
under a field called `timeout` that this component never read, so both clocks ran and a toast lived
whichever was **shorter** — a delay longer than five seconds was cut down to five, and a delay of
`0`, documented as keeping the toast until somebody dismisses it, lost it after five
([#174](https://github.com/spy4x/preact-components/issues/174)). One field name, `duration`, on
both sides now; the store no longer reads `timeout`.

An application that renders toasts some other way gets no auto-dismiss from that store and
schedules its own removals — two lines, in `signals/README.md`. There is deliberately no opt-in
timer there, because a second clock for this one to disagree with is the defect wearing a different
coat.

Every string the stack shows is a prop with an English default: `label` names the region
(`"Notifications"`), `dismissLabel` names every dismiss control (`"Dismiss"`), and one toast can
name its own with `ToastItem.dismissLabel`, which is worth doing when several are on screen and
"Dismiss" three times over says nothing about which is which. The `data-e2e` attribute is rendered
only when `dataE2E` is passed, so a consumer's markup carries a test hook only when that consumer
asked for one.

```tsx
<Toastr
  toasts={app.toast.list.value}
  onDismiss={app.toast.remove}
  label="Benachrichtigungen"
  dismissLabel="Ausblenden"
/>
```

## Badge

A badge holds a text label (`text`, typed by `BadgeProps`) or element content (`children`, typed
by `BadgeElementProps`), never both; a badge with neither, or with both, is a type error. Element
content — a `StatusMark` beside a word, say — gets a `gap-1` between its parts, which a class of
your own overrides:

```tsx
<Badge tone="neutral" href="https://ci.example.com/my-repo">
  <span>CI</span>
  <StatusMark status="ready" label="Passing" />
</Badge>
```

`href` makes the whole pill one link: it renders an `<a>` with the focus ring the other focusable
components draw, and the pill's content is the link's accessible name. That is the shape of a CI
pill, where the pill is one target. For a pill with a link inside it, leave `href` out and pass the
`<a>` among the children instead. A badge without `href` renders the same `<span>`, with the same
classes, as before element content existed.

`tone` names what a badge says, in the tone names `Notice`, `Progress` and `Timeline` use, and
`variant` says whether it is filled or outlined. `color` and `type`, the old names, still work and
are deprecated; `tone` and `variant` win when both are given. `BADGE_TONE_OF_COLOR` maps each old
colour to its tone: `red` is `danger`, `orange` `warning`, `green` `success`, `gray` `neutral`,
`blue` `info`, `purple` `primary` and `purpleNav` `primaryStrong`.

## Button

`busy` is for the time between a press and the end of the work it started: a payment being
confirmed, a form being saved. The button shows a spinner, which stands still under reduced motion, sets `aria-busy="true"` and
`aria-disabled="true"`, and cancels every press, so its `onClick` does not run again and a submit
button does not send its form a second time. It does not set `disabled`, because a disabled button
drops focus to the page and a keyboard user who pressed Enter would lose their place. `busyLabel`
replaces the children while busy; an icon button shows the spinner instead of its icon and keeps its
`aria-label`.

```tsx
<Button type="submit" busy={saving.value} busyLabel="Confirming…">Confirm</Button>
```

Given `href`, `Button` renders an `<a>` with the classes the same `variant`, `size` and `class`
give a `<button>`, focus ring included, so an app whose actions are links does not copy the
button's classes onto an anchor of its own. Its props are `ButtonLinkProps`, a separate interface,
so an interface that extends `ButtonProps` is untouched; `ButtonOverloads` is the type of `Button`
with both call shapes. A `navigate` port follows the rule `Link` runs: a plain click calls
`navigate(href)` and the browser does not navigate, and a click with Ctrl, Meta, Shift or Alt, a
middle click, another `target`, a `download` or a link to another origin stays the browser's. A
link has no `busy`.

A disabled link has no `disabled` attribute to set, so `disabled` renders the `<a>` without `href`,
with `role="link"` and `aria-disabled="true"`, dimmed like a disabled button. With no `href` it
leaves the tab order and a click goes nowhere, as a disabled `<button>` does, and a screen reader
still reads it as an unavailable link.

`size="none"` sets no padding, gap, text size or minimum height (and no box size on the `icon`
variant), so the caller sizes the button through `class`. Every other size sets a minimum height
that every variant shares: at least 44 px below the `sm` breakpoint, and 32, 36 and 40 px for
`sm`, `md` and `lg` from `sm` up. Text `sm` buttons also carry `min-w-11` (44 px minimum width at
all widths, replaced by a caller's `min-w-*`), and icon `sm` buttons are 44 px on a phone and 32 px
from `sm` up.

```tsx
<Button href="/reports" navigate={router.navigate}>Reports</Button>
<Button href="/book" variant="outline" size="none" class="px-6 py-3 text-lg">Book a call</Button>
```

## Dropdown

It opens without JavaScript. The server renders a `<details>` whose `<summary>` is the trigger, so
before hydration, or with scripts off, a click, Enter or Space opens the panel, Tab walks its items,
and links and form posts inside it work. Hydration swaps that for the menu button before the
browser paints: the hydrated markup, keyboard handling and roles are the menu's alone. A panel the
visitor opened before hydration stays open, with focus on its first item or its checked choice, and a trigger that had
focus keeps it. The fallback has no Escape and no arrow keys, and it does not close when focus or a
click leaves it. So it announces no menu either: until its `Dropdown` hydrates, the panel
has no `role="menu"`, `aria-orientation` or `menuLabel` name, and a `DropdownItem` is a plain link
or button with no `role="menuitem"`, in the tab order, because Tab is the only key that reaches it
before then. Hydration puts the roles and the name back and takes the items out of the tab order.
An item a caller renders by hand keeps whatever role and `tabindex` it sets. For an item that
posts, wrap a `DropdownItem` with `type="submit"` in a `<form role="none">`, as `Shell`'s form-post
item does: it follows the same rule and posts with or without JavaScript. A page that never hydrates
its menus gets Escape, and menus that close when focus leaves them, by rendering `MenuEscape` once
(its section is below).

One menu is open at a time. The fallback `<details>` carries `name="pc-menu"`, `MENU_GROUP`, the
exclusive group `SiteHeader`'s mobile menu joins too, so the browser closes the others as one
opens, with no JavaScript. A hydrated `Dropdown` closes the group's open members as it opens, and a
press outside closes it. A `Dropdown` nested inside another's items leaves its parent open: its
fallback joins no group. Once hydrated, a `Dropdown` also leaves open any member around it, such as
that mobile menu; its fallback there still closes that member. Pass `scrimClasses` when the panel acts as a sheet (such as a phone sheet
below `sm`) to draw a backdrop element behind the open panel whose tap closes the menu without
reaching the page underneath; left out, an outside press still reaches its target. `MENU_GROUP` is exported for any other `<details>` menu that should join.
`focusLeavesMenu(menu, next)` tells such a menu, from a `focusout` event's `relatedTarget`, whether
focus moved out of it and it should close. It is `false` when focus goes to no element (another
window), to an element around the menu, or into a modal dialog above the menu.

`vertical` defaults to `"auto"`, which prefers down. The menu flips up only when it does not fit
below its trigger but fits above it, as for the last row of a long table. When it fits neither
way it opens down and scrolls the page just enough to show itself, so near the top of a short
window it never runs off the top over the page's header; a downward menu that runs past the bottom
of the viewport scrolls the page the same way. Both subtract `scroll-padding-bottom` so menus clear
fixed bottom bars such as `RailShell`'s phone tab bar.
It is measured each time the menu opens, before the browser draws it, so an upward menu is never
drawn downward first. The server renders it downward, which is where a menu without JavaScript
would open. `"up"` and `"down"` fix the direction. It measures against the viewport only, and once
per opening: a menu clipped by a scrolling container, such as a modal's body, can still be cut off,
and scrolling while the menu is open does not flip it. An upward panel carries `data-opens-up`, so
`panelClasses` that place the panel themselves can follow the flip.

`dropdownOpensUp(trigger, panelHeight, viewportHeight)` is that decision on its own, a pure function
of the trigger's `top` and `bottom`, the panel's height and the unobstructed viewport bottom. It opens up when
the panel and its 8px gap do not fit below and do fit above.

A menu is at most the screen's width less 32 px. One that would run past a side of the screen,
such as a `"start"` menu near the end of a phone's row, moves sideways back onto it, 16 px from the
edge, before it is drawn; `dropdownShiftX(panel, viewportWidth)` is that shift on its own. Without
JavaScript the menu cannot move, so only the width cap holds.

`DropdownItem` given `checked` is one choice of a set: a `menuitemradio` with a check, and choosing
it closes the menu. Add `multiple` for a set where any number can be on, such as tags: the item is
a `menuitemcheckbox`, draws a box (filled, with a check, when on) and leaves the menu open, so the
reader can pick several in one visit. `keepOpen` leaves the menu open for any other item, such as a
mode switch drawn above the choices. The arrow keys reach all three kinds, and skip an item that is
not drawn at the current width. Opening the menu focuses its checked `menuitemradio`, so the
keyboard starts on the current choice; a menu with none drawn, or with only checked boxes, opens on
its first item. Rows are 44 px tall below `sm`, a touch target, and 36 px from `sm` up. Before
hydration a
`multiple` item is a plain button with `aria-pressed`.

## FilterBar

Search, filter menus, one-tap toggles and a sort over a list, with the active filters as removable
chips and a result count. It is controlled and pure: every value is a prop and every change goes
out through that control's `onChange`, so the caller keeps the values where it likes, usually in
the URL with `useUrlFilters` from `@spy4x/preact-signals`.

- The bar is a `search` landmark named by `label`. The search field is a labelled
  `type="search"` input; while it holds text a "Clear search" button empties it and hands focus
  back to the field. `hotkeyHint` shows a key the app already binds (such as `/`) while the field
  is empty, and announces it in `aria-keyshortcuts`; the bar binds no key itself. For a list the
  server searches, `delay` (such as `300` ms) calls `onChange` once the typing pauses, and at once
  on Enter or the clear button. Delayed search keeps edits made before hydration. While composing
  a word, Enter belongs to the input method. Only the finished text starts a search.
- Each menu is a `Dropdown` with a chip trigger that shows its `label`. While something is
  chosen the trigger adds a count badge ("Tags 2") and the chips' soft tint with an outline, so it
  keeps its width and never takes the accent fill of the page's primary button; its accessible
  name names the choice: "Tags: Design", "Tags: 3", or the menu's `activeLabel`. A `multiple` menu draws boxes and stays
  open; a single one closes on a choice, and `anyLabel` adds a first item that clears it. `header`
  is drawn above the choices and a divider: give it `DropdownItem`s with `checked` and `keepOpen`,
  so the arrow keys reach them, inside a `role="group"`; or give `headerLabel` (such as "Show
  notes with"), and the bar draws it as a visible heading over the items and wraps them in the
  group it names. On a phone a `multiple` menu ends with a "Done" item (`doneLabel`) that closes
  the sheet; from `sm` up it is not drawn and the arrow keys skip it.
- A `searchable` menu opens with a labelled search field on top (`searchLabel`, "Search" by
  default), under the sheet's title on a phone, and outside the menu role, which may hold only
  items. Typing narrows the options by name with `matchesQuery`, as `Combobox` does: case and
  accents do not count ("cafe" finds "Café"), each query word must start a word of the label, in
  any order, and a word of four letters or more may carry one typo. `header` stays; `anyLabel`
  hides while the field holds text (so Arrow Down reaches the first match) and returns when the
  query is empty.
  With nothing left, a muted "No matches" line (`noMatchesLabel`) is announced. Opening focuses the
  field; Arrow Down reaches the first item, Home and End stay in the field, Escape closes the menu
  and hands focus back to the trigger. The query empties when the menu closes. A chosen option the
  query hides still counts in the trigger and its chip. A single menu closes on a choice; a
  `multiple` one stays open with its query.
- `dateRange` adds a `DateRangePicker` after the menus, on a chip trigger that shows its `label`
  ("Dates" by default) and takes the active tint while a range is set, opening as a sheet on a
  phone. A set range adds a chip ("Dates: 2026-05-01 → 2026-05-07", or `chipLabel` and
  `formatRange`) whose remove ("Remove the Dates: 2026-05-01 → 2026-05-07 filter") calls `onClear`.
  The range sits in a Unicode isolate (`isolate`), so in a right-to-left language it stays whole
  and left to right after the label.
- Toggles are one `ToggleChips` group named by `togglesLabel`. The sort menu sits at the end,
  pushed right from `sm` up, with its `label` ("Sort by") always in its name and shown from `sm` up
  unless the trigger names a direction. An option with `directions` ("Newest first" / "Oldest
  first"), with `direction` and `onDirectionChange` given, adds an "Order" group under the orders;
  the trigger then shows "Title, Z–A" from `sm` up and "Title" with an up or down arrow on a phone.
  While any option has directions, the menu stays open on a pick and ends with "Done" on a phone.
  The caller sets each order's starting direction.
- Under the bar, every active filter is a chip ("Tag: Design") whose remove button ("Remove the
  Design filter") takes that one filter away and moves focus to the chip that took its place, or to
  the search field when it was the last. "Clear filters" clears every menu, toggle and date range
  (through `onClear` when given, else through each menu's and toggle's `onChange` and the date
  range's `onClear` in turn, one render apart, so an `onChange` that spreads the state its render
  saw keeps every change) and moves focus the same way. Search and sort are not filters, so it
  leaves them. `count` sits at the end of that row, in a polite live region.
- From `sm` up the search field and every control share one row that wraps, with the search field
  first, and the chips wrap under it. On a phone the field has its own row, the controls scroll
  sideways on theirs and the chips on theirs, each row fading out at an edge that hides more (the
  fade lifts while a menu is open), every control is 44 px tall, and a menu opens as a sheet fixed to the bottom of the screen, with a
  visible title, 44 px items and a scrim whose tap closes the sheet without activating the page behind it, because a panel hanging from a scrolling row would be clipped. From `sm` up, outside presses keep click-through.

`activeFilterChips(filters, toggles, dateRange?)` returns the chips the bar draws, each with its `label`,
`valueLabel` and a `remove()` that calls the right `onChange`. `filterTriggerLabel(menu)` returns
a menu trigger's accessible name.

```tsx
const { filters: f } = useUrlFilters({
  q: { signal: useSignal(""), urlParam: "q", initialValue: "" },
  tags: { signal: useSignal(""), urlParam: "tags", initialValue: "" },
})

<FilterBar
  search={{ value: f.q.value, onChange: (q) => f.q.value = q, label: "Search notes" }}
  filters={[{
    id: "tags",
    label: "Tags",
    chipLabel: "Tag",
    multiple: true,
    options: tagOptions,
    value: f.tags.value === "" ? [] : f.tags.value.split(","),
    onChange: (next) => f.tags.value = next.join(","),
  }]}
  count={`${shown.length} notes`}
/>
```

## Tooltip

A supplementary hint on a trigger, revealed by hover and by keyboard focus, anchored with CSS. When
it is revealed, a hint that would run past the left or right edge of the screen slides back inside
it with an 8 px gutter. If a scrolling cell would clip the hint, it opens in the browser's top
layer. Scrolling the trigger away from that position or resizing the window dismisses it.
Two rules go together and the component holds both: **a hint can be dismissed**, and **a hint can be
pointed at**. Escape hides it and drops `aria-describedby` without moving focus, and it comes back on
the next hover or focus; the surface takes pointer events and the gap between trigger and hint is the
surface's own padding, so a pointer can travel onto the hint and rest there while it is read. A hint
that cannot be dismissed covers what somebody was reading, and one that cannot be hovered cannot be
read at all by anyone magnifying the screen.

`ariaLabel` (deprecated `label`) is the trigger's own accessible name, required, and the hint is only ever its description. By default
the trigger is a `<button>`, because `aria-label` on an element with no role is not guaranteed to
reach the accessibility tree at all. `focusable={false}` is for a trigger whose children are already
interactive: the wrapper becomes a `role="group"` around that control, which keeps one tab stop for
one control and gives the name an element the tree keeps. After hydration the first focusable
element inside the group carries `aria-describedby`, so a screen reader hears the hint on the
control it is focused on.

`placement` takes `"top"` (the default), `"bottom"`, `"end"` or `"start"`. `"end"` opens toward the
end of the line, to the right in a left-to-right page and to the left in a right-to-left one;
`"right"` and `"left"` are the old names of `"end"` and `"start"` and mirror the same way.

```tsx
<Tooltip content="Supplements the trigger" ariaLabel="Total revenue" placement="end">
  <span>Revenue</span>
</Tooltip>
```

While a hint is on screen its box — the bridge to the trigger included — sits over whatever is behind
it and takes the clicks that would have gone there. It is inert again the moment the hint is hidden.
The hint stays up for `:focus-visible`, including a text field clicked for editing. A tap that
focuses the trigger also shows the hint until blur or Escape. Clicking a button with a mouse
leaves only hover holding the hint. Moving away hides it, and Escape reaches the dialog
even while the pointer is still there. Tailwind's named `group-hover/tooltip` means hovering a
caller's own `.group` around the trigger reveals nothing. Tailwind compiles every
hover style inside `@media (hover: hover)`: on a device that reports no hover-capable pointer the
hint is reached by focus only, which is the right behaviour on a touch screen. The browser checks
drive both paths: one moves a real pointer onto the trigger and asserts the hint appears and then
goes away again, and another asserts the hit testing that lets the pointer travel onto the hint and
rest there.

## ColorField

A colour choice for things a person tells apart by colour, such as tags and groups. Round 32 px
swatches with a 44 px touch area sit on native radios in a `<fieldset>`, so the group is one tab
stop, the arrow keys move the choice and Space checks it. The checked swatch shows a check in the
text colour that reads on it. `COLOR_PRESETS` are the 16 default swatches, a grey and 15 hues. Black
or white text from `readableTextColor` reaches 4.5:1 on any colour, presets and custom ones
alike. `allowNone` adds a first "No colour" swatch that sends `null`.

The last swatch, "Pick a custom colour", shows a native colour input and a "Hex code" field. A
picked colour reaches `onChange` at once, a typed one once it is a full `#rrggbb` (sent in lower
case); anything else shows "Enter # and 6 characters, such as #59168b." when the field loses focus.
`preview(color, textColor)` draws the caller's own sample under the swatches, given the colour and
black or white from `readableTextColor` in `@spy4x/platform/universal/color`, which also has the
`isHexColor` check and the arktype `hexColor` a server validator uses.

## Combobox

`disabled` locks the field, closes the list and ignores pending Create results. To disable only
some options, use `isItemDisabled`. Pass a decorative icon as `start` to show it beside the
selection. It disappears when the field is empty or searching.

Every string it shows is a prop with an English default: `placeholder` (`"Choose…"`), `emptyMessage`
(`"No matches"`), `countMessage` (`"1 match"` / `"12 matches"`), `loadingMessage` (`"Loading…"`) and
`clearLabel` (`"Clear selection"`).

**Search.** Without `filter`, the field ranks `items` with `searchEntries` from
`@spy4x/platform/universal/text`: the words of the query in any order, each at the start of a word,
one typo in a longer word, the other keyboard layout (`щге уфештп` finds "Eating out"), and the
words `aliasesOf(item)` returns. Best matches come first; equal ones keep the order of `items`. A
caller's own `filter` replaces all of this, and the groups below still apply to what it returns.

**Groups.** `groupOf(item)` puts items under a named `role="group"`. When `isGroupLead(item)` marks
an item as its group's own, such as a parent category, that option is the group's heading and is
drawn once, so it can be chosen; a group with no lead gets a muted heading that is not an option,
and the arrow keys skip it. A closed field shows a member as `Eating out (Food)`.
`comboboxSections(visible, all, groupOf, isGroupLead)` is the same split for a caller that draws its
own list.

**Create.** With `onCreate`, a query that names no item adds a last row, `Create “Gym”` (`createLabel`),
which is highlighted when nothing else matches, so Enter creates. `onCreate(query)` may return the
new item, which is then chosen, or a promise of it: the row shows a spinner until it settles, and a
failure shows `createErrorMessage` under the field and keeps the query. Picking another item,
clearing, typing or disabling the field while the promise is pending cancels it so a late answer
never overrides the field, and a settled create calls the latest `onChange`.

Enter and Escape pressed while an input method is still composing a word neither select an option
nor close the list: the key belongs to the input method. The list is not filtered while the word is
being composed either: it keeps the options of the text from before, and is filtered once, when
the word is finished. Plain typing filters on every keystroke. `onQueryChange` still fires for every step of the
word, because a caller that controls `query` has to keep the field's text, so a server search
driven by it sees the unfinished text.

**One live region, rendered with the field and never taken away.** Every combobox renders a single
`role="status"` element with `aria-live="polite"` and `aria-atomic="true"` on every render, the
server render included, and it is empty until the field has been used. Answers are put into it and
taken out of it; it is never created along with one. This is the library-wide rule that `Toastr`
here and `SWUpdater` in `system/` also follow, and the reason is the same in all three: assistive
technology announces a _change_ to a region it is already watching, and commonly says nothing at all
about a region that arrives with its message already inside it.

**What goes into it, and when.** Three answers, and none is given before it is asked:

| The field                                    | What the region holds |
| -------------------------------------------- | --------------------- |
| rendered, never opened, never typed in       | nothing               |
| opened, no query                             | nothing               |
| a query, and options left                    | `countMessage(count)` |
| a query — or an open list — and nothing left | `emptyMessage`        |
| a query — or an open list — while `loading`  | `loadingMessage`      |

**While the caller is fetching, the field does not say "No matches".** A search that fetches options
per keystroke holds an empty list for the length of every fetch, and an empty list then is not an
answer: saying "No matches" would be a claim the results contradict a moment later, spoken on every
keystroke. Pass `loading` while the fetch is in flight and the region holds `loadingMessage` in place
of both the empty message and the count; set it back to `false` when the options land, and the region
changes to the count or to the empty message, in the same element.

The count answers typing, which is the one thing a screen-reader user otherwise gets no feedback
about: the rows are on screen for anyone who can see them, so the count is `sr-only` and nobody else
meets it. Opening the list is answered by the list — a reader announces the expanded listbox and the
highlighted row — so a count repeated on every open would be noise over the top of it. The empty
message keeps the wider rule it already had: it is the answer to a question, and opening the field
asks one. A field nobody has touched, one whose options are still arriving over the network for
instance, says nothing at all rather than claiming there is nothing to match. When those options land
while the popup is open, the message goes and the first usable row takes the highlight, so `Enter`
picks something without an arrow key first: a list that arrives with nothing highlighted tells a
screen reader that nothing arrived.

**It is written once.** The empty message is the visible paragraph, rendered inside the region rather
than copied into a hidden twin beside it, so the words on screen and the words announced cannot drift
apart and a reader browsing the page does not meet the same sentence twice.

**What it costs a host: nothing.** The region carries no class, no padding, no border and no minimum
height, so it is zero pixels tall while it is empty — and it is a child of the component's own root,
which is a plain block container, rather than a sibling of the field in the host's layout. A parent
that holds a whole combobox is therefore charged for one combobox-shaped box either way. Measured in
Chromium against a clone of the shipped field, in a column of two 24px paragraphs, taking the region
out and putting it back: **0px in every one of block flow, block flow with `space-y-4`, a `flex`
column with `gap-4`, a `flex` column with `space-y-4`, a `grid` with `gap-4`, and a `grid` with
`space-y-4`**. That is the one thing that differs from `SWUpdater`, whose region _is_ its whole
output and therefore lands directly in the host's container, where a `flex` or `grid` gap does charge
16px for it. What an always-present region costs everywhere is one more node in the accessibility
tree, and here that is one per field rather than one per page — the trade [#186] weighed and took.

**The input is described by the region while the empty message is in it, and never while the count
is.** The two sentences the region can hold are different kinds of thing. "No matches" is a standing
fact about the field, true for as long as it is on screen, and a live region announces a _change_ and
says nothing at all when focus arrives — so without a description, somebody tabbing into a
server-filtered field that was rendered with a query matching nothing would be told about the field
and nothing about the message on its face. `aria-describedby` therefore points at the region exactly
while `answersEmpty` holds. A count is not a fact about the field but about the last keystroke, and a
description is re-read every time the input is announced, so "12 matches" would be spoken as part of
the field's identity long after the number was true, and in the one moment it is new it would be both
described and announced. A query that matches nothing never carries a count, so while the input is
described the region's text is the empty message and nothing else.

Measured in Chromium through the DevTools protocol, which is the tree a reader reads rather than the
markup: the input's accessible description is `""` on an untouched field, `""` while the region holds
a count, the empty message once the query matches nothing, still the empty message on the closed
field that query was abandoned on, and `""` again once the field is cleared.

**A known limit of that.** A combobox closed by a click outside it, or by focus moving away, keeps
its draft query — only `Escape` and choosing an option drop it — so a field that has a selection can
close showing that selection while its region still holds the answer to the query that was abandoned.
Nothing is spoken, because nothing changed, but a reader browsing the page meets a count, or a "no
matches", that does not describe what the field is showing. This is not new: the same shape applied to
the empty message before the region was made permanent.

**No screen reader has been run against this repository.** What is demonstrated is markup and the
order in which the DOM changes — the region is in the page first, and the message arrives as a
mutation of that same element. `pages/checks/ui.ts` parks a reference to the region and a
`MutationObserver` on it while it is empty, so a check cannot pass by finding a region that turned up
carrying its text. That is not a demonstration that any particular screen reader speaks.

[#186]: https://github.com/spy4x/preact-components/issues/186

The highlight belongs to the keyboard: the arrow keys move it, the popup scrolls to keep it on screen
— `block: "nearest"`, so a row already in view does not move the list at all — and no pointer handler
writes `aria-activedescendant`, so a screen reader's reading position does not follow a mouse
somebody else is holding. The row under the pointer is still painted, in CSS.

**The highlight never outlives its row.** A list can shrink under an open popup — options withdrawn
by a caller that re-fetches them, twenty-seven rows replaced by three — and a highlight left where it
was would point `aria-activedescendant` at an element the page no longer holds. It is clamped to the
list on screen, so it is dropped for as long as the list is too short to hold it: shrink the list and
the highlight goes, grow it back and it returns to the row it was on. Only the value every reader
takes is clamped; the position itself is kept, because a list that comes back is the same list.

**Inside `Field`** the input takes the field's `id`, `aria-describedby` (kept beside the empty
message's own), `aria-invalid` and `required`, so a message under the field is read when the input
takes focus. `required` means an item is chosen. With none, the browser refuses the form's submit
and shows `requiredMessage` (`"Choose an option"`), and the input says `aria-required`. It is not the
native `required` attribute, which a typed query that chose nothing would satisfy. A `value` that is
not among `items` shows as an empty field and is refused like one; items are compared by identity,
so an object `value` must be the very object that is in `items`.

## DateRangePicker

A preset list and a custom from/to panel, controlled: `range` in, `onChange` out. `timeZone` is
required because the server's zone is not the visitor's, and the clock is either injected through
`now` or read inside a click handler, never during render. The `DateRange` type and the calendar
arithmetic behind the presets (`parseIsoDate`, `addDays`, `startOfMonth` and the rest) come from
`@spy4x/time` in spy4x/ts-libs; import them from there.

**Every string the panel shows has an English default, so `labels` and every key in it are
optional.** A caller who says nothing gets `"Date range"`, `"Any dates"`, `"From"`, `"To"`,
`"Apply"` and `"Cancel"`; a caller who needs one word changed passes that one word and keeps the
rest. A key passed as `undefined` falls back the same way an omitted one does. The one string with
no default is a preset's own `label`, which arrives with the preset: the caller decides both which
presets to offer and how to word each of them for its audience.

```tsx
<DateRangePicker
  range={range.value}
  onChange={(next) => range.value = next}
  timeZone="Europe/Paris"
  presets={[
    { preset: "last-7-days", label: "Sieben Tage" },
    { preset: "custom", label: "Eigener Zeitraum" },
  ]}
  labels={{ placeholder: "Alle Daten", apply: "Übernehmen" }}
/>
```

**Focus follows the panel**, which is the difference between a keyboard user keeping their place and
losing it. Opening moves focus to the pressed preset — so a reader announces the choice the panel
opens on — or to the first preset when nothing is pressed, or to the panel itself when there are no
presets at all. The move happens in an effect rather than in the click handler, because the panel is
rendered with the `hidden` attribute and Chromium refuses to focus anything inside a `display: none`
subtree: a `focus()` call in the same tick as the state change fires no focus event at all.

A close the person drove **from inside** the panel hands focus back to the trigger: choosing a
preset, Apply, Cancel, pressing the trigger a second time, and Escape. In each of those the next
render hides the element their focus is on, so something has to move it, and the trigger is where
they came from.

A close driven from **outside** it does not, and there are three. A click outside leaves focus on
whatever was clicked, because the person has just put it there deliberately. Focus leaving the
component — a Tab out of the panel — closes it and leaves focus where the Tab went, the way
`Dropdown` closes; an unapplied custom range is discarded, as Cancel discards it. Focus moving
between the panel's own controls, into a date field and its native picker, or back to the trigger
closes nothing. And Escape is a return only when focus was still inside the component as the key
was pressed: focus can fall to the page itself with the panel still open — a scripted blur, a
focused control that vanished — and pulling it onto the trigger from there would move the person
somewhere they did not go.

In a table cell that scrolls, the panel opens in the browser's top layer, so the cell cannot clip it.
Scrolling the trigger away or resizing the window then closes the panel, and focus that was inside
goes back to the trigger.

All ten of those close paths are driven in a real browser: the five that return focus and the three
that must not in `pages/checks/ui.ts`, with the move that opens the panel, and the scroll and the
resize in `pages/e2e/ui/date-range-picker.spec.ts`.

`Custom…` is marked pressed while the custom fields are the live choice — the button was activated,
either field was typed into, or the caller's `selectedPreset` is `"custom"` — and stops being
pressed when another preset takes over or the draft is cancelled. It reads that state from the same
signal the fields write, so what a screen reader announces and what the panel shows cannot disagree.

### `withTime`

Off by default, and off changes nothing: the markup and the behaviour described above are exactly
what this component had before `withTime` existed — `date-range-picker.test.tsx` pins a byte-for-byte
snapshot of the day-only render to prove it, taken before `withTime` was added. `DateRangePickerProps`
keeps naming the exact shape it always has; it only grows one new optional field, `withTime?: false`,
that every caller from before this option existed already satisfies by not setting it, so a wrapper
typed `Omit<DateRangePickerProps, "timeZone">` or a bare `props.presets` read keeps compiling
unchanged. `DateRangePicker` itself takes the wider `AnyDateRangePickerProps`, which also allows
`DateRangePickerTimeProps` — the shape below.

With `withTime` on, `range` and `onChange` carry a `DateTimeRange` instead of a `DateRange` — the
same `from`/`to` shape, a `YYYY-MM-DDTHH:mm` wall time in the picker's `timeZone` rather than a bare
calendar date, `to` inclusive the same way `DateRange`'s is. The two date fields become
`datetime-local` fields, and there is no `presets` prop in this mode: the panel shows exactly two
built-in presets, `"Last hour"` and `"Last 24 hours"` — English by default, overridden through
`labels.lastHour` and `labels.last24Hours` like every other string here — plus the custom From/To
fields, which are always present rather than gated behind a `"custom"` entry the caller opts into,
since typing a value or picking one of the two presets is the only way to reach a timed range at all.

```tsx
<DateRangePicker
  withTime
  range={range.value}
  onChange={(next) => {
    range.value = next
    query({ after: next.fromInstant, before: next.toInstant })
  }}
  timeZone="Europe/Berlin"
/>
```

#### Exact instants, and the hour that happens twice

A wall-clock string cannot say which of a repeated hour it means: on the night a zone puts its
clocks back, `2026-10-25T02:30` happens twice in `Europe/Berlin`, and a caller that converts it
itself gets whichever instant its date library defaults to — so a "Last 24 hours" range could query
23 or 25 hours, and "Last hour" none. So every range `onChange` hands back in this mode is an
`ExactDateTimeRange`: the same two strings, plus `fromInstant` and `toInstant`, the exact moments
they mean as UTC ISO 8601 strings (`2026-10-25T01:30:00.000Z`). Query by those. Both instant fields
are optional on `DateTimeRange` itself, so a `range` passed in without them is still valid.

What changed for a caller that reads only `from` and `to`:

- A typed time the clocks skip comes back rewritten to the time it is read as — `02:30` on
  Berlin's spring-forward night reaches `onChange` as `03:30` — where it used to come back as typed.
- A year below 100 (`0050-06-01T10:00`) keeps Apply disabled, where it used to be applied:
  `resolveWallClock` does not resolve years below 100. No note says so.
- A range whose ends read `02:50 … 02:10` on a fall-back night can now be applied, once the person
  sets To to its second pass (the first 02:50 through the second 02:10, twenty real minutes); the
  string rule used to refuse it.
- The range `onChange` receives, and the one `rangeForTimePreset` returns, carry two more keys, so a
  deep-equality comparison against a bare `{ from, to }` object no longer matches.

Every other time comes back exactly as typed.

- **A preset** knows its instants exactly: `"last-hour"` and `"last-24-hours"` are always one and
  twenty-four real hours apart, across both clock changes.
- **A typed time the clocks repeat** makes the field ask which one is meant: a radio pair under it,
  "First, before the clocks go back" and "Second, after the clocks go back", each followed by its UTC
  offset. The first is chosen until the person picks the second. A `range` passed in with its
  instants reopens on the pass they name.
- **A typed time the clocks skip** is read forward by the length of the gap — Berlin's nonexistent
  `2026-03-29T02:30` is read as `03:30`, the moment a clock that had not jumped would have called
  `02:30`, Temporal's `"compatible"` rule — and a note under the field says so. Apply still works,
  and the range it hands back says `03:30` in the string as well as the instant, so the two never
  disagree.
- **Order is by instant.** Apply stays disabled until both ends resolve and `fromInstant` is not
  after `toInstant`, so the first-pass `02:50` through the second-pass `02:10` is a valid
  twenty-minute range, and the second-pass `02:30` through the first-pass `02:45` is not. When both
  ends resolve and are out of order — a skipped `02:30` read as `03:30` with To at `03:10`, say — a
  note above Apply says "The From date is after the To date. Change one of them to apply."
- **Tied to its field.** Each field's `aria-describedby` names its skipped-time note or its radio
  group whenever one is shown, and the order note too while it shows; Apply is described by the
  order note. Each radio group is named by its field's label and its legend ("From This time happens
  twice that day"), so the two groups can be told apart.

The five strings have English defaults and are overridden through `labels`: `repeatedTime` (the
radio pair's legend), `earlierOccurrence`, `laterOccurrence`, `skippedTime`, a function handed the
`YYYY-MM-DDTHH:mm` value the skipped time is read as, and `outOfOrder`.

The calculations live in `@spy4x/time/date-range` and use `resolveWallClock` from `@spy4x/time/tz`:

- `resolveDateTime(value, timeZone)` says whether a wall-clock value happens once, never or twice
  (`WallClockKind` from `@spy4x/time/tz`), with its instant, the later instant of a repeated time,
  and what a skipped time is read as.
- `exactDateTimeRange(range, timeZone, occurrences?)` resolves a whole range to an
  `ExactDateTimeRange`, taking `"earlier"` or `"later"` for each end (default `"earlier"`), and
  throws for a malformed end or a range whose instants are out of order.
- `occurrenceOf(value, instant, timeZone)` is its inverse for one end: `"later"` when the instant is
  the second pass of a repeated time, `"earlier"` otherwise.
- `isValidDateTimeRange(range)` orders by `fromInstant`/`toInstant` when the range carries both, and
  by the strings, as it always has, when it does not.

A picker's choice in the page's address (`date-range-search`), one format for every page:

- `rangeFromSearch(search, { now, timeZone, defaultPreset, presets? })` reads `?range=<preset>` or
  `?from=YYYY-MM-DD&to=YYYY-MM-DD` and answers `{ preset, range }`; an unknown preset, a reversed or
  malformed range, or a preset the page does not offer reads as `defaultPreset`. A custom range of
  any length is accepted, so a page that queries by it caps the span itself.
- `rangeToSearch(search, choice, defaultPreset)` writes the choice into a copy of `search`, every
  other parameter kept, and leaves the default preset out of the address.

`DateRangePicker`'s `onChange` gets the preset as its second argument (`"custom"` from the panel),
so a caller keeps the person's choice instead of guessing it with `presetForRange`.

Focus in a dashboard: "Try again" moves focus to its `WidgetCard` (a named group with
`tabindex="-1"`), where it stays when the data arrives. A card that a caller hides from its own menu
unmounts with the menu, so the caller moves focus to the next card's heading, or the previous one
when it was the last.

Dashboard helpers beside `WidgetCard` and `LayoutCustomiser`:

- `dashboardRows(items)` groups widgets into rows the way `DashboardGrid` draws them.
- `mergeLayout(saved, available)` makes a stored layout valid for the parts that exist now: unknown,
  repeated and malformed entries dropped, new parts added at the end and shown.
- `setLayoutHidden(layout, id, hidden)` and `moveLayoutEntry(layout, from, to)` are the two changes
  a person makes; a `from` that is not an index inside the layout leaves an unchanged copy.
  `defaultLayoutCustomiserLabels` holds the dialog's English words.

`rangeForTimePreset` and `presetForTimeRange` are the two presets' own maths — plain functions of an
injected `now` and `timeZone`, the same convention `rangeForPreset` and `presetForRange` follow. Both
subtract a fixed number of _real_ milliseconds from `now` before reading the wall clock, and
`rangeForTimePreset` returns the instants with the strings. Read as strings alone, a preset on the
day a zone falls back still converts wrong the way it always did — `rangeForTimePreset`'s own doc
lists the 0-, 2-, 23- and 25-hour cases, and the tests in `@spy4x/time` pin each beside the exact
duration its instants give.

`to` is inclusive at the minute named, the same convention `DateRange`'s is at the day, and this
library truncates seconds — so a `"last-hour"` window covers 61 minutes end to end, not 60: the whole
of the `to` minute is included, not just its first instant.

The focus contract above is not re-implemented for this mode — `DateRangePicker`'s open/close
signals, `closePanel` and the effect that moves focus are the exact same code `withTime` runs
through, untouched by it. `pages/checks/ui.ts` still proves it holds there rather than assuming so:
opening moves focus in, every close driven from inside (both time presets, Apply, Cancel, Escape and
a second press on the trigger) hands focus back to the trigger, and both closes driven from outside
leave it alone — driven against the `withTime` card directly, the same way the day-only proof above
is driven against its own.

## DemoVideo

A short demo clip that costs nothing until a reader asks for it. The server renders the poster
`<img>`, with its `width` and `height`, inside a link to the first of `sources`, and draws a round
play mark over it. Without JavaScript the link opens the clip in the browser's own player.

After hydration, a click, Enter or Space on the link stays on the page and swaps the poster for
`<video controls autoplay playsinline preload="auto">`, one `<source>` per entry of `sources`,
in the same box: the box keeps the poster's aspect, so nothing below it moves. Focus moves to the
video, so a keyboard reader can pause it at once. The clip plays with its sound, since the press
is the reader's own gesture; when the browser still refuses sound, it mutes the clip and plays
again, so it always starts. The video is `object-contain` on a dark fill: in full screen on a
screen of another aspect, the whole frame shows with dark bars, captions at the edges included.
No `<video>` element exists before the press, so the browser requests no video bytes. Under
`prefers-reduced-motion: reduce` the clip still plays, since the reader asked for it, but `loop` is
ignored.

One clip plays at a time. When a clip starts, by the press or by its own controls (its `play`
event), every other `DemoVideo` on the page pauses where it is, so two soundtracks never overlap.

`tracks` gives a clip with a voice-over its captions: one `<track>` per WebVTT file, after the
sources, with `kind="captions"` unless `kind` says otherwise and `default` on the track to show at
once. Serve the files from the page's own origin, since the browser refuses a track from another
origin without CORS. Without JavaScript the link opens the bare clip file, which shows no captions.

The link is named `"Play video: {title}"` (`playLabel` replaces the first two words) and the video
`title`. The poster is decorative, `alt=""` and `aria-hidden="true"`, since the link carries the
name. The poster is lazy unless `eager` makes it `loading="eager"` with `fetchpriority="high"`,
for a clip on the first screen. `class` is joined, not merged, so an island that renders the
component carries no `tailwind-merge`. Any other attribute, such as `id` or a `data-*` analytics
attribute, goes onto the play link, so a caller can count the press. It fits inside `WindowFrame`,
whose `plain` variant suits it best.

When no source can play (the video, or its last `<source>`, fires `error`), the box keeps its size
and shows `errorLabel` ("The video didn't load.") with a link, `openFileLabel` ("Open the video
file"), to the first source, in a `role="status"` region. Focus moves to that link when it was on
the video.

`poster.dark` (`{ srcset, media }`) adds the poster's dark file: the image becomes a `<picture>`
whose dark `<source>` shows while `media` matches, so a dark page never shows a light still.
`YouTubeVideo` takes the same poster.

```tsx
<DemoVideo
  title="Creating an invoice"
  poster={{ src: "/demo.webp", width: 1280, height: 720 }}
  sources={[
    { src: "/demo.webm", type: "video/webm" },
    { src: "/demo.mp4", type: "video/mp4" },
  ]}
/>
```

## LoopVideo

A silent loop, five to eight seconds long, that proves a claim on a public page, such as "the
other window updates by itself". The server renders the poster: an `<img>` with its `width` and
`height`, or a `<picture>` whose dark `<source>` shows while `poster.dark.media` matches. Without
JavaScript the still stays, named by `title`, so the page still says something true.

After hydration a `<video muted loop playsinline preload="none">` lies over the poster, invisible
until it has a frame, so nothing moves when it takes the poster's place and no video byte loads
before it is in view. It plays while at least half of it is on screen (an `IntersectionObserver`)
and pauses when it leaves, so several loops on one page each play only while seen. With
`darkSources`, the dark files play while `poster.dark.media` matches; when the theme changes, the
clip loads the other files and keeps its position. `darkSources` need `poster.dark`, which holds
that query.

One 44 px round button on the scrim, 12 px in from the bottom and the inline end (the left in a
right-to-left page), pauses and plays the clip, and so does a click on the clip. It is named
`"Pause animation: {name}"` or `"Play animation: {name}"` (`pauseLabel` and `playLabel` replace
the first words), and shows the same words in a hint on hover and focus, which Escape hides. A
pause by the visitor holds for the rest of the visit, also when the clip scrolls back into view;
nothing is stored. Under `prefers-reduced-motion: reduce` the clip never starts by itself: a press
plays it once, and it stops on its last frame. When no source can play, the poster stays and the
button goes away.

A full-bleed clip has content in every corner, which the button would hide. With
`buttonPlacement="below"` the root is a column instead: the clip's box, then a row 8 px under it
that holds the button at its inline end, in the library's `icon` button look at 44 px. The server
renders the row at its 44 px height, empty, so the button's arrival after hydration moves nothing;
the row stays empty when no source can play. The name, the hint and Escape work as over the clip.

The poster is lazy unless `eager` makes it load at once with
`fetchpriority="high"`, for a loop on the first screen such as a home hero's. `class` is joined,
not merged. It fits inside `WindowFrame variant="plain"`.

```tsx
<LoopVideo
  name="Realtime sync"
  title="A note saved in one window appears in the other within a second."
  poster={{
    src: "/realtime-light.webp",
    width: 1440,
    height: 900,
    dark: { srcset: "/realtime-dark.webp", media: "(prefers-color-scheme: dark)" },
  }}
  sources={[{ src: "/realtime-light.webm", type: "video/webm" }]}
  darkSources={[{ src: "/realtime-dark.webm", type: "video/webm" }]}
/>
```

## YouTubeVideo

A YouTube video that asks YouTube for nothing until a reader presses it. The server renders the
caller's own poster `<img>`, with its `width` and `height`, inside a link to the video's watch page
on youtube.com, and draws the same round play mark as `DemoVideo` over it. Without JavaScript the
link opens the video on YouTube.

After hydration, a click, Enter or Space on the link stays on the page and swaps the poster for an
`<iframe>` of `https://www.youtube-nocookie.com/embed/{videoId}?autoplay=1`, titled `title`, in the
same box: the box keeps the poster's aspect, so nothing below it moves. Focus moves into the player,
so a keyboard reader can pause it at once. Space acts on its release, as on a button, so the key
never reaches the player. The poster is the caller's file, so a site can host it itself and needs
no image origin of YouTube's.

The link is named `"Play video: {title}"` (`playLabel` replaces the first two words). The poster is
decorative, `alt=""` and `aria-hidden="true"`. The poster is lazy unless `eager` makes it
`loading="eager"` with `fetchpriority="high"`, for a video on the first screen. `class` is joined,
not merged. Any other attribute, such as a `data-*` analytics attribute, goes onto the play link.

A page that shows it needs `frame-src https://www.youtube-nocookie.com` in its
Content-Security-Policy. YouTube's player refuses an embed that sends no referrer, so the iframe
sets its own `referrerpolicy="strict-origin-when-cross-origin"`: a page-wide `no-referrer` does not
break it.

`videoId` must be 11 letters, digits, `-` or `_`, the `v` of the watch URL. Anything else, such as
an empty string or a full URL, throws, so a typo fails at render instead of linking nowhere.

```tsx
<YouTubeVideo
  videoId="aqz-KE-bpKQ"
  title="Big Buck Bunny"
  poster={{ src: "/img/big-buck-bunny-poster.webp", width: 1280, height: 720 }}
/>
```

## ScreenTour

A product walkthrough for a product or case-study page: named steps as tabs beside one plain,
browser or phone frame (the same chrome `WindowFrame` draws) whose screenshot swaps when a step is
picked. Under the frame go the step's caption, which is its image's `alt`, its `text`, and a "View
full size" link.

The tabs are a column from 1024 px and, below it, a row that scrolls inside itself, so a phone page
never scrolls sideways. The tab list is one Tab stop: Left/Right and Up/Down move and select (the
list is a column on a wide screen and a row on a narrow one), and Home/End jump. The decision table
is the exported `nextStepIndex`, built on `Tabs`' `nextTabIndex`. `group` labels a run of steps in
the column; each tab of the run keeps its own name and takes the label as its description
(`aria-describedby`). `numbered` draws 1, 2, 3 in
front of the names, for steps a person follows in order.

The server renders the first step selected and every step's caption and text. Where scripts run
(`@media (scripting: enabled)`) the server markup already shows only the selected step's text, so
hydration moves nothing; under `scripting: none` every text shows in a column, and "View full size"
is a link to the image. Once hydrated, the link opens `Lightbox`, whose Previous and Next move the
tour with it. A panel that is not selected leaves the Tab order, and a panel fading in is visible
from its first frame, so a Tab right after an arrow key lands on the new step's panel. From 1024 px the phone frame is 16 rem wide. Only the first screenshot is in the HTML, and so is the only one that loads with the page (unless `lazy`);
another loads the first time its step is picked. Screenshots and texts share one grid cell each, so
the tour keeps the height of its tallest text and nothing below it moves on a switch; they
cross-fade in 150 ms, and switch at once under `prefers-reduced-motion: reduce`. No `fetchpriority`
is set unless `fetchPriority` asks, because only the page knows whether the tour is its main image.
`lazy` gives the first screenshot `loading="lazy"`, for a tour below the page's first screen, so it
does not compete with the page's real first image; another screenshot never gets `loading`, since a
person has just asked for it. `lazy` with `fetchPriority="high"` makes little sense, but both are
set as given. `onSelect` gets the step's `id` on every pick by a person (a click, a key or the lightbox), never on
the first render: wire it to analytics. A step with a blank `alt` throws, since its caption would be
empty, and so does an empty `steps`.

```tsx
<ScreenTour
  frame="browser"
  browserUrl="app.example.com"
  onSelect={(id) => track("tour", { step: id })}
  steps={[
    {
      id: "tour-dashboard",
      label: "Dashboard",
      text: "Every device on one map, with its state.",
      image: {
        src: "/dashboard.webp",
        alt: "The dashboard, a map of devices",
        width: 1280,
        height: 800,
      },
    },
    {
      id: "tour-alerts",
      label: "Alerts",
      image: {
        src: "/alerts.webp",
        alt: "The alerts list, newest first",
        width: 1280,
        height: 800,
      },
    },
  ]}
/>
```

## Prose, TldrBox and PostList

The blocks of a blog, all plain markup and CSS, so a server-rendered page shows them with no
JavaScript. `Prose` puts the theme's `pc-prose` class on one wrapper and sets the article's HTML
inside it; that HTML must already be safe (rendered from Markdown with raw HTML stripped and links
limited to safe schemes), because `Prose` styles and never cleans. Start the body at `h2`: the page
draws the `h1`.

```tsx
<PageHero eyebrow={post.topic} title={post.title} />
<TldrBox items={post.tldr} />
<Prose as="article" html={post.html} />
<PostList posts={next} label="Read next" headingLevel={3} />
```

`PostList` reads each `publishedAt` as its UTC day, through the nearest `FormatContext`, so a post
shows the same date to every reader and on the server.

A post's `meta` adds plain-text entries to its muted line after the reading time, such as "For
founders" or "With video"; pass them in the page's language, as the date is.

A post with an `image` gets a cover, shown whole in the shape its `width` and `height` give: full
width above its text in a narrow list, 224 px wide beside it once the list itself is at least
576 px (36 rem) wide, whatever the screen's width, so a "Read next" list in a narrow column stacks.
`sizes` reads the screen, not the list, so pick it for where your list sits. It is decorative (`alt=""`), since the title already names the row, and every cover loads lazily
unless the list is on the first screen and passes `eagerFirst`, which loads the first one at once.

A docs site adds `anchors` to `Prose`, so every `h2` and `h3` gets a "Link to this section" link,
puts `DocsNav` beside the body, and ends each guide with `PrevNext`. A changelog draws its months
with `ChangeList`. A page that is not one article, such as a feature page, gives each section's
heading the same anchor with `SectionHeading`. All of them are plain markup and native `<details>`.

`copyCode` gives every code block a copy button, rendered `hidden` so a page without JavaScript
shows no dead control. One island reveals and wires them all: a file in `islands/` re-exports
`ProseCodeCopy` (`export { ProseCodeCopy as default } from "@spy4x/preact-ui/prose-copy"`), and
the page renders it once as `<CodeCopy />`. It ships Preact and the clipboard helper only, about
14 KB minified.

```tsx
<DocsNav groups={guides} current={`/docs/${slug}`} />
<Prose as="article" html={doc.html} anchors copyCode />
<CodeCopy />
<PrevNext previous={before} next={after} />
<ChangeList months={months} labels={{ pullRequest: (n) => `Pull request ${n} on GitHub` }} />
<SectionHeading id="pricing">Pricing</SectionHeading>
```

## Storefront: LookTile, StoryTile, LookGrid, SwatchChips and OrderBar

The patterns of a shop's catalog that takes orders by chat ("Storefront" in
`docs/design-language.md`). `LookTile`, `StoryTile`, `LookGrid` and `SwatchChips` are plain markup
and CSS, and `OrderBar`'s actions are links or submit buttons, so the catalog works with no
JavaScript.

```tsx
<LookGrid label="New in">
  {items.map((item, index) => (
    <LookTile
      key={item.id}
      href={item.href}
      name={item.name}
      price={item.price}
      photo={{ variants: item.photoVariants, alt: item.photoAlt }}
      sizes={item.sizes}
      chosenSize={size}
      viewTransitionName={`look-${item.id}`}
      priority={index === 0}
    />
  ))}
</LookGrid>

<form id="order" method="post" action="/order">
  <SwatchChips legend="Colour" name="colour" options={colours} defaultValue={colour} />
  <RadioChips legend="Size" name="size" options={sizes} defaultValue={size} />
</form>
<OrderBar
  form="order"
  message={message}
  actions={[
    { label: "Order on Telegram", shortLabel: "Telegram", href: telegramLink },
    { label: "Order on Zalo", shortLabel: "Zalo", name: "via", value: "zalo" },
  ]}
  secondary={{ label: "Add to list", icon: <IconPlus />, name: "add", value: item.id }}
  note="Same-day delivery in Da Nang if you order before 16:00."
/>
```

A photo's `variants` are what `responsiveImage` of `@spy4x/platform/universal/srcset` takes: the
widths it is stored at, cropped to 3:4. For the photo to grow from the tile into the item page,
give the item page's photo the tile's `viewTransitionName` and put
`@view-transition { navigation: auto; }` in both pages' CSS. Before hydration, or with scripts off,
`viewTransitionName` depends on browser support for typed CSS `attr()` (so strict `style-src 'self'`
works without inline styles); browsers without typed `attr()` apply the name on hydration.

A shop's blog lists its posts as `StoryTile`s in the same `LookGrid`, so a post looks like an item.
Mark the newest one `lead`: from `lg` it spans two columns with a 3:2 cover. A post with no cover
gets its title, large, on a plain panel. The date and the reading time use `PostList`'s words.

```tsx
<LookGrid label="Stories">
  {posts.map((post, index) => (
    <StoryTile
      key={post.id}
      href={post.href}
      title={post.title}
      topic={post.topic}
      publishedAt={post.publishedAt}
      readMinutes={post.readMinutes}
      cover={post.cover && { variants: post.cover.variants, alt: "" }}
      lead={index === 0}
      priority={index === 0}
    />
  ))}
</LookGrid>
```

What the page does for `OrderBar` on a phone, below `lg`:

- Put it last in the main column, outside the page's side padding, so the bar spans the screen,
  and not inside an element that scrolls on its own: it sticks to the page's scroll.
- Leave room under the controls above it. Once scripts run, while the bar is stuck to the bottom
  of the screen and focus is in its form (the `form` it names, else the form or the element around
  it), the bar sets the page's `scroll-padding-bottom` to its own height and scrolls the focused
  control above it. Focus elsewhere leaves the page as it was. For a page that also works without
  scripts, set a starting value in the page's CSS, about the bar's height:
  `@media (width < 64rem) { html { scroll-padding-bottom: 14rem; } }`.

## ListField and DateTimeField

`ListField` edits a short list of lines (a post's key points): Enter in a line adds the next one
instead of submitting the form, Backspace in an empty line other than the first removes it, and a
removed line hands focus to the line that took its place. `DateTimeField` edits one instant in a
named zone: the person types the wall clock of `timeZone`, the field shows that zone and its offset
beside the input, and `onChange` receives `toISOString()`. A time a clock change skips moves
forward by the gap; a repeated one is the earlier of the two.

## VirtualList

Give each item a unique, stable string `key` and a `kind` of `"heading"` or `"row"`. Replace
the array when filtering or reordering. Supply positive estimated heights in pixels. The list
measures rendered items and keeps the section heading and focused row mounted. Render semantic
headings and a keyboard stop in each interactive row so native Tab can move between rows.
A visible row is drawn again only when its item object, `renderItem` or a signal it reads changes,
so replace an item instead of mutating it.

```tsx
const list = useRef<VirtualListHandle>(null)
return (
  <VirtualList
    items={items}
    estimates={{ heading: 36, row: 64 }}
    listRef={list}
    renderItem={(item) =>
      item.kind === "heading" ? <h2>{item.title}</h2> : <a href={item.href}>{item.title}</a>}
  />
)
```

Call `list.current?.scrollToKey(key)` after mount to bring an item into view. Missing keys do
nothing. To move focus too, focus the control in its ref callback when it mounts.

## Timeline

`Timeline` lists events as an ordered list with an accessible name (`label`, `"Timeline"` by
default): a dot per entry on a line that joins them, the title and its time, and an optional
description. The dots and the line are hidden from assistive tech, so a tone (`neutral`,
`success`, `warning`, `danger`) never carries meaning alone. Each time is a `<time>` whose
`dateTime` is the entry's `at` and whose text is the caller's `when`, such as "3 days ago" or a date
from `formatTime` in `@spy4x/platform/universal/time`. An empty list renders `empty` instead.

```tsx
<Timeline
  label="Activity"
  items={[
    {
      id: 2,
      title: "Blocked",
      at: "2026-03-04T10:15:00Z",
      when: "today",
      tone: "danger",
      description: "By Sam",
    },
    { id: 1, title: "Signed in", at: "2026-03-03T08:00:00Z", when: "yesterday" },
  ]}
/>
```

`live` follows a stream, such as a running job's steps: pass `items` oldest first and append new
ones. A toolbar above the list says "Following", with a dot that pulses only when motion is
allowed, or "Paused", beside a Pause or Follow button. While following with the end of the list on
screen, a new entry scrolls into view (at once under reduced motion). With the end off screen, or
paused, nothing moves: a sticky "3 new events" button counts what arrived and jumps to the newest
without resuming. It sits 1 rem above the bottom of the scroll area, and above `RailShell`'s phone
tab bar by the theme's `--pc-tab-bar-room`. An entry is new when its `id` was not in the previous
`items`, so keeping only the latest entries counts right. One polite live region says "3 new
events" for everything that arrives within `TIMELINE_ANNOUNCE_MS` (3 seconds). `following` with
`onFollowingChange` hands the state to the caller, such as a `.` hotkey; following again jumps to
the newest. The words are `labels` (`TimelineLiveLabels`).

```tsx
const following = useSignal(true)
<Timeline
  live
  label="Build run"
  items={steps.value}
  following={following.value}
  onFollowingChange={(next) => following.value = next}
/>
```

## Pagination

Page numbers with the long runs collapsed, plus previous and next. Controlled: `page` is rendered as
given (clamped into `1…pageCount`) and every request leaves through `onChange`. `pageCount={0}`
renders nothing at all, so a list that found no rows needs no special case at the call site, and
`pageCount={1}` renders the one page and no controls: a list with a single page has nowhere to go,
and two dead tab stops on it would cost every reader who tabs past them something and gain nobody
anything.

**From two pages up, Previous and Next are always rendered, and carry `aria-disabled="true"` where
they cannot act.** Both obvious alternatives lose the keyboard user's place at the exact moment they
reach the end,
which is while they are pressing the control: unmounting it destroys the element under their focus,
and setting the native `disabled` attribute on a focused button takes focus off it — measured in the
headless Chromium this repository drives, where `document.activeElement` went from the button to
`<body>` on the line that set the attribute. Chromium's accessibility tree reports the control as
disabled for either spelling, so nothing is given up. What `aria-disabled` does not do is stop the
press — a real Space press still fires a click on such a button — so each handler checks the end it
guards before calling `onChange`. The controls do mount and unmount as `pageCount` crosses between
one and two, which is the caller's data changing rather than a step the reader took inside the
control, so nobody's focus is on one at that moment.

**The window keeps two pages on each side of the current one.** The first and last page are always
shown, the window slides back inside the range rather than shrinking when it reaches an end, and a
`…` always stands for at least two pages: where a mark would have hidden a single page, that page is
written out instead, because the mark takes the same room and says less. `pageRange(page, pageCount)`
is that rule on its own, exported and unit-tested; a range of up to seven pages is listed in full.
What bounds the collapsed form is the two-page rule: at most nine items, being the five-page window plus, at
each end, either that end's page and a `…` or the two pages the window swallowed in place of that
`…`. The unit suite walks every page of every total up to sixty, so nine is a measured ceiling rather than an estimate — and it checks that nine is reached, because a
bound nobody reaches is a bound nobody has tested.

```
pageRange(5, 10)   1 2 3 4 5 6 7 … 10
pageRange(15, 30)  1 … 13 14 15 16 17 … 30
pageRange(30, 30)  1 … 26 27 28 29 30
```

Every string is a prop with an English default: `label` names the `nav` landmark (`"Pagination"`),
`previousLabel` and `nextLabel` are the two controls' text (`"Previous"`, `"Next"`), `previousName`
and `nextName` their accessible names (`"Previous page"`, `"Next page"`), and `pageLabel` names one
page number. Each name must contain its control's text, so a person who speaks the text can still
press the control; pass a label without its name and the control's text names it. The short text
keeps the pager on one row on a phone, while a screen reader hears what the control moves to.
`pageLabel` is a function of the number rather than a string, because a translation needs the
number and where it falls in the sentence is the translator's business.

```tsx
<Pagination
  page={page.value}
  pageCount={24}
  onChange={(next) => page.value = next}
  label="Rechnungsseiten"
  previousLabel="Zurück"
  nextLabel="Weiter"
  pageLabel={(number) => `Seite ${number}`}
/>
```

## DataTable

`Table`'s markup joined to `@spy4x/platform/universal/sort`'s sort rules: a sortable,
optionally paged table with no sort state of its own.

```tsx
import { DataTable } from "@spy4x/preact-ui/data-table"
import type { SortRule } from "@spy4x/platform/universal/sort"

const sort = useSignal<SortRule<"date" | "merchant" | "amount">[]>([])

<DataTable
  caption="Invoices"
  columns={[
    { key: "date", header: "Date", sortable: true },
    { key: "merchant", header: "Merchant", sortable: true },
    {
      key: "amount",
      header: "Amount",
      sortable: true,
      align: "right",
      render: (row) => formatMoney(row.amount),
    },
  ]}
  rows={invoices}
  rowKey={(row) => row.id}
  sort={sort.value}
  onSortChange={(next) => sort.value = next}
/>
```

**The caller owns `sort` — and `paging.page` when paging is on — the same way an app owns any
other filter, so either can live in a signal, `useState`, or a URL parameter through
`parseSort`/`serializeSort`.** `DataTable` reads that state, applies it with `sortRows` and a
plain slice, and writes the next value back through `onSortChange`/`paging.onChange`; it holds
none of its own. This is a deliberate split from `Pagination`, which only renders controls and
leaves slicing to the caller: `DataTable` already holds the full row set and the rules to apply to
it, so it is the one place that can do both without asking every caller to duplicate the pairing —
which is what one source application this component was extracted from was already doing by hand,
in two places.

`pages/src/data-table-sort.tsx` demonstrates the URL half in a real browser, bound through
`useUrlFilters` next to that hook's own demo, `pages/src/url-filters.tsx`: pressing a header adds
`?sort=` to the address, and a press of Back removes it again along with the sort. It lives in
`pages/src` rather than as a catalogue card because a card writing to `location` would be writing
to whatever host application embeds the catalogue, the same reason `useUrlFilters` itself is
demonstrated there.

**Two modes: `DataTable` sorts and pages, or a server already did.** `mode` picks one, and it is a
prop rather than something guessed from the rows, because it changes what `rows` means. Server mode is
the answer to [#235](https://github.com/spy4x/preact-components/issues/235), which found client
mode the only one.

- **Client mode** — the default, `mode` left out or `"client"`. `rows` is the complete, unsorted
  set: `DataTable` sorts it with `sortRows` and slices out the current page itself, sizing the pager
  from `rows.length`. `paging` is `{ page, pageSize, onChange }`, and a `total` there is a type
  error, since it would mean server mode was intended.
- **Server mode** — `mode="server"`. Something else — a server, a database query — already sorted
  and paged the rows, so `rows` is exactly the current page and is rendered as given: no `sortRows`,
  whose locale-aware collation need not match the server's, and no slice. `paging` adds `total`, the
  size of the whole set, which is the only way to size a pager from one page in hand; leaving it out
  is a type error. `sort` still drives `aria-sort` and the header glyphs, and a header press still
  calls `onSortChange` through `toggleSort` — that call, and `paging.onChange`, are the caller's
  signal to fetch the next slice. `rowKey` keys and stamps rows the same way in both modes.

```tsx
const response = useInvoicePage(sort.value, page.value) // your fetch: { rows, total }

<DataTable
  mode="server"
  caption="Invoices"
  columns={columns}
  rows={response.rows}
  rowKey={(row) => row.id}
  sort={sort.value}
  onSortChange={(next) => {
    sort.value = next
    page.value = 1
  }}
  paging={{
    page: page.value,
    pageSize: 25,
    total: response.total,
    onChange: (next) => page.value = next,
  }}
/>
```

The catalogue card shows both side by side; its server-mode table asks a stand-in server that
orders text by code unit, so "eBay refund" sorts after every capitalised name, which a client-side
re-sort would undo. `pages/checks/ui.ts` drives that table's header and pager by real key presses.
The pager's labels (`label`, `previousLabel`, `nextLabel`, `previousName`, `nextName`, `pageLabel`)
default to English in both
modes and pass straight through to `Pagination`.

**Every sortable header is a real `<button>`**, so Tab, Space and Enter all reach it —
`pages/checks/ui.ts` proves a real click, Space and Enter on this header in client mode, and
Enter and Space in server mode. Pressing it calls `toggleSort`, which cycles that column through
ascending → descending → off and, if the column was not already part of `sort`, appends it as the
_least significant_ rule rather than replacing what was there. That is the whole of how a
multi-column sort is built: there is no modifier key, a keyboard user just Tabs to a second
sortable header and presses Space, and removes it again by cycling that same header back off.

**`aria-sort` carries the state; the chevron beside a header's text is decorative.** A column's
`<th>` carries `aria-sort="ascending"` or `"descending"` only while that column is part of `sort`
— a column not in `sort` carries no `aria-sort` attribute at all, never `"none"`. The chevron is
`aria-hidden`, so a screen reader is never told anything the attribute did not already say; it
only points a sighted reader the way `aria-sort` already points a screen reader.

**The table's name is a required `caption`.** It is the one string only the caller knows, so there
is no English default; `captionHidden` keeps it for assistive tech while hiding it visually
(`sr-only`) rather than leaving the table unnamed. `Table` gained an optional `caption`/
`captionClass` pair for this — omitted, it renders nothing, so every existing `Table` caller is
unaffected.

**`empty` replaces the table, outside any scroll area**, when `rows` is empty, defaulting to
`<EmptyState title="No rows to show" />`. Drawing it in place of the scrolling table keeps its
message whole on narrow screens and avoids a header-only table with no data cells.

**Announcements.** Unless `announce={false}` is passed, a visually hidden polite status region stays
mounted below the content and announces row-count, empty-result (`"No results"`) and multi-page
updates (`"N rows, page P of M"`) after the initial render. Sorting alone does not announce a count
change. Pass `labels` (`noResults`, `rowCount`, `pageRowCount`) to override the wording, or read
the `DataTable.*` catalog keys. Pass `announce={false}` when a wrapper already announces changes.

**`rowKey` is each row's identity.** `DataTable` hands it to `Table` as `bodyKeys`, so every
`<tr>` is keyed by the row it shows rather than by its position: a sort or a page turn moves the
row's DOM element, and whatever a cell holds — a ticked checkbox, a half-typed input, focus, a
component's own state — goes with the row instead of staying behind to describe whichever row lands
in its old place. `pages/checks/ui.ts` proves it on the catalogue card's Flag column, whose
checkboxes are deliberately uncontrolled. Keys must be distinct across `rows`. The same key is
stamped as `data-row-key` on each row's first cell, exported as `rowKeyAttribute`, so a page or a
browser check can point at a specific row without depending on its rendered text. To use this
attribute, choose keys that differ as text. The number `1` and the string `"1"` keep separate row
state but both produce `data-row-key="1"`.

**Windowing long pages.** Pass `windowing={{ rowHeight: 64, focusKey: firstNewId.value }}` to
build cells only near the viewport. After measuring the viewport, the table buffers about 80% of
its height beyond each edge. The headers and initial rows set the column widths. Longer text
wraps as you scroll, and oversized content scrolls inside its cell. The table measures rows
as they appear, using `rowHeight` (a positive pixel estimate) for unseen rows. It follows the
nearest vertical scroll area or the page. Rows on screen stay in place while rows above them are
measured. The cursor still covers the whole ordered page.
The focused row and its neighbours stay mounted. Keep edits in caller state because other rows
can unmount. Omit `windowing` to render the entire page.

For an explicit append, change `focusKey` to the first new row's key with the rows update.
The table reveals that row and focuses its first link, or the row itself if it has no link.
An unknown key does nothing. Leave the key unchanged for automatic updates to preserve focus.

**Paging is optional and minimal**: `page`, `pageSize` and `onChange` — plus `total` in server
mode — mirroring `Pagination`'s own prop names because most of them pass straight through to it. In
client mode `DataTable` computes `pageCount` from the full, sorted row count and slices the visible
page itself; in server mode it computes `pageCount` from `total` and slices nothing. The pager is
hidden while everything fits on one page, except on a server `page` past 1, where it is the way
back to page 1. Omit `paging` entirely for every row on one page. `page` is clamped into `1…pageCount` the same way `Pagination` clamps its own, before
it is used for the pager and, in client mode, the slice — a page a filter has shrunk past, or `0` or a negative
number, renders the nearest real page instead of an empty body beside a pager that disagrees with
it.

**A column is one of two shapes, and the types keep them exclusive.** A data column reads a row
field: `key` (one of the row type's own string keys), `header`, and optionally `sortable`, `align`
and `render`. `key` is also this column's identity, so it is what `sort` and `toggleSort` key by,
and only a data column can carry `sortable` or `aria-sort` at all. A display column has no field of
its own — an actions column, say — and takes `id`, `header`, `render` (required, since there is no
field to fall back to) and optionally `align`; it is never sortable and never carries `aria-sort`,
because there is no row field for a header press to toggle. `DataTableDataColumn` declares
`id?: never` and `DataTableDisplayColumn` declares `sortable?: never`/`key?: never`, so a column
carrying properties from both shapes — `{ id, sortable: true }` on a display column, or `{ key, id
}` on one meant to be a data column — fails `deno check` rather than compiling into the bug the
split exists to prevent: an earlier version let a display column reuse a data column's `key` for
its own identity, structurally undetected, and a header sorted by that field then read as sorted on
both columns, `aria-sort` coming from the key alone rather than from which shape the column was.
What the types do not, and cannot, check is that every column's own `id` or `key` is a distinct
_value_ from every other column's — that is documented, the ordinary "give a list of keyed things
distinct keys" rule, and nothing enforces it.

## EnhancedForm

A real `<form action method>` that posts on its own before hydration, or whenever `onSubmit` is
left out, and calls `onSubmit(formData)` in the background once one is given, keeping the page in
place. `formData` includes the pressed submit button's `name` and `value`, as a native post does.
`method` defaults to `"post"` unconditionally — the same decision `system/`'s `AuthForm`
makes — so a submit in the gap before hydration finishes never puts a field's value in the address
bar; `action` is never defaulted, since an endpoint is always the caller's to name.

While a background submit is outstanding, `children` sits inside a disabled `<fieldset>` (or the
`sending` slot replaces it, when given); `done`/`failed` replace it once the promise settles.
Omitting `done`/`failed` keeps `children` on screen, re-enabled, so a caller that wants a retry gets
one without any extra wiring. A given `failed` unmounts the fields, so every value the caller does
not hold is lost, and a form that keeps its own state stays `"failed"` until the page reloads; to
offer a retry with it, drive `status` and keep the fields' values in your own state, as the guide's
"Try again" demo does. A second click, or a `form.requestSubmit()`, while a submit is
outstanding does nothing: a ref checked synchronously, before either branch of the submit handler
runs, catches what the disabled fieldset has not repainted yet. The sending state always ends — on
success, on a rejection, on a synchronous throw from `onSubmit`, and on a `pageshow` with
`persisted: true`, which is what a promise abandoned in the back/forward cache would otherwise leave
stuck forever. A submit's own id is bumped on that reset too, so if the abandoned promise settles
later anyway, the stale `.then`/`.catch` finds its id no longer current and does nothing rather than
overwriting a newer submit already in progress.

If the current `onSubmit` throws or rejects, the status becomes `"failed"`. The app's global
`error` listener receives a fresh `Error("EnhancedForm submission failed")` through `reportError`.
Without `reportError`, the form logs that same diagnostic with `console.error`. The form never
forwards the callback's error or its cause, which could contain submitted values.

`onSubmit(data)` holds only what controls post under a `name`. Given a `name`, these post their
value: `Input`, `Textarea`, `Select`, `PasswordInput`, `Checkbox`, `Radio`, `RadioGroup`,
`RadioChips`, `SwatchChips`, `Slider`, `IconPicker`, `FileInput` (in its drop-zone look only;
`appearance="button"` posts no file), `ListField` (one entry per line), `MoneyInput` (the amount
in the smallest unit), `ToggleSwitch` and `ToggleField` (`"on"` while on and enabled, nothing
while off or disabled), and `ColorField` (the chosen `#rrggbb` in lower case, or empty when none
is chosen). These have no `name` and post nothing, so read their values from your own state:
`TagInput`, `Combobox`, `CurrencyField`, `DateTimeField`, `DateRangePicker`, `NumberStepper`,
`OnOffButtons`, `SegmentedControl` and `ToggleChips`.

The result is announced through one `role="status"` region, present and empty from the first
render — the same rule `Toastr` and `AuthForm` follow. The slot sits in a wrapper of its own:
without it, Preact's unkeyed child diffing can match the region's `<p>` against a text-carrying
`done`/`failed` slot's own `<p>` by type alone, patching the already-being-watched region into the
slot's content and creating a _new_ region node that reaches the document already holding its
message — exactly what an always-present region exists to avoid. The region hides itself
(`sr-only`) from sighted users whenever the current status has a slot of its own on screen at all,
whatever that slot's own copy says, so a caller whose `done` copy repeats the region's own default
is not shown the same sentence twice; a status with no slot of its own — the default disabled
`<fieldset>`, or an un-slotted `"failed"` — still shows the region, since nothing else
on screen carries the message then. While the status is `"failed"` the region's text is drawn
with `text-danger` rather than `text-muted`, and the region carries the `enhanced-form-error` class
for an app that wants to style the failure text itself. Focus moves to text the visitor can see —
the shown slot's wrapper, so the next Tab reaches the slot's own link or button, else the region
when it is on screen — only when both hold, and only once per submit: focus was inside this form
the moment the visitor submitted — a real click or keypress on the submit button leaves it there,
a `form.requestSubmit()` called from outside the form, or a submit that started while focus was
already elsewhere, does not — and the browser has since dropped focus to `<body>`, which is what
disabling the fieldset for `"sending"` does. A region hidden from sighted people (`sr-only`, a
caller's class such as `SubscribeForm`'s while sending, or an empty region) never takes focus; the
next status recovers it instead. The moment that recovery happens, the first condition is cleared, so a
visitor who then clicks on plain text — landing on `<body>` again — and moves on to reading
something else is not pulled back a second time once the same submit later reaches `done` or
`failed`. A submit nobody focused, or a visitor who has moved focus somewhere specific of their
own accord, is never pulled back at all.

A caller that already tracks the submit passes `status` (`"idle"`, `"sending"`, `"done"` or
`"failed"`), and the form renders from that value instead of its own: the fieldset, the slots, the
region and the focus recovery all follow it, and `onSubmit` is still called on every submit the
form accepts. Moving `status` on is then the caller's job, including after a back/forward-cache
restore, which the form cannot reset for it. The busy guard holds in this mode too: a submit is
refused while the caller's `status` reads `"sending"`, as well as while the promise `onSubmit`
returned is outstanding, so a caller whose `onSubmit` returns at once is still guarded. An empty
string for a key of `labels` makes the region say nothing in that status, and
`labels={{ sending: "", done: "", failed: "" }}` silences it entirely, for a caller whose own text
— the server's error, say — is the only message. The region still renders, empty, and does not
take focus when the visitor's submit button is disabled under them.

An empty required control says so in the app's language rather than the browser's. The browser's
own check stays on, but when it reports a control whose value is missing and whose component set
no message of its own (`TagInput`, `Combobox`, `MoneyInput` and `ColorField` do), the form gives it
the catalog's `requiredField` ("Fill in this field."), `requiredCheckbox` ("Check this box to
continue.") or `requiredChoice` ("Choose an option.", for a radio group or a `<select>`) through
`setCustomValidity`. The next `input` or `click` in the form, a submit button's click included,
clears every message it set, so the next submit checks again and a value set in code with no event
(`FileInput`'s drop) never stays blocked by a stale message. Each is a `labels` key; `""` keeps the
browser's own message.

A form built on this can carry a honeypot from `honeypot`: `honeypotInput(name?, label?)` renders
an off-screen field simple bots fill in (its old name, `honeypotField`, stays as a deprecated alias
until the next major). Its server half comes from
`@spy4x/platform/universal/honeypot`: `HONEYPOT_FIELD_NAME` (`hp-field`, deliberately not a word a
browser's own autofill heuristics reach for) names the field and is `name`'s default, and
`honeypotFilled(formData)` reads it back, in the page or in the handler a no-JavaScript post
reaches. A submit whose honeypot carries a value should resolve as if it had succeeded, because telling a bot it was
caught only teaches it which field to leave alone next time.

A honeypot stops simple bots only. A public form that mails a typed address also takes a bot check
from `turnstile`, Cloudflare Turnstile's page half. Cloudflare's widget adds a hidden
`cf-turnstile-response` field to the form, so the post carries its token; the server must verify
that token with Cloudflare's siteverify before it sends anything.

- `Turnstile` is for a page with JavaScript. An effect loads Cloudflare's script once per page and
  renders the widget in a group named "Bot check". `onToken` gets the token, and `null` when it
  expires (the widget then resets itself), fails or resets. Change `resetKey` to reset it after a
  submit the server refused. An empty `siteKey` renders nothing and loads nothing, so an app without
  keys works as before. A script that does not load shows `loadError` as an alert.
  - The group keeps the widget's height (65 px, Cloudflare's documented size) before the script
    draws it, so the form below does not jump.
  - The problem line under the widget is an alert that stays in the page, empty and with no height
    until something goes wrong. It says so after an error (`failedMessage`), and after an expiry
    the widget did not renew within 3 seconds (`expiredMessage`). A new token or a `resetKey`
    change empties it. The page's own `error`, such as the server's refusal of the last submit,
    takes that line instead, so a refusal is never shown on another field.
  - A new `theme`, `language` or `action` draws the widget again and calls `onToken(null)`, since
    the old widget's token is gone.
  - `action` names the form; siteverify returns it, so the server can refuse a token solved on
    another form. A new `theme` draws the widget again, so passing the page's theme follows its
    theme switch.
- `turnstileField(siteKey, { theme?, language?, action?, callback?, error?, label?, loadError? })`
  is for a server-rendered page: the `cf-turnstile` box, a problem line for `error`, and Cloudflare's
  script tag, which renders the widget and refreshes an expired token itself. `callback` names a
  global function Cloudflare calls with the token once the check passes (`data-callback`), omitted
  when empty. A box still empty after 5 seconds, because the script was blocked, shows `loadError`
  over it, in CSS alone. Each call brings its own script tag, so a page carries at most one. It
  returns `null` for an empty site key.

Cloudflare's test site keys work on any host: `1x00000000000000000000AA` always passes,
`2x00000000000000000000AB` always fails and `3x00000000000000000000FF` forces an interactive
challenge. A page with a Content Security Policy allows `https://challenges.cloudflare.com` in both
`script-src` and `frame-src`
([Cloudflare's CSP reference](https://developers.cloudflare.com/turnstile/reference/content-security-policy/)).

## SubscribeForm

An email sign-up for a public page, built from `EnhancedForm`, `Field`, `Input`, `Button` and
`honeypotInput`. It posts to `action` without JavaScript. The handler validates, checks
`honeypotFilled`, and renders the same page back with `status`, `error` and `email`: on `invalid`
or `failed` it answers 422 or 503 without a redirect, because the typed address must survive and
must never go into a URL; on `sent` or `already` it may redirect (303) back to the page. A
`failed` the server renders shows above the form and takes focus. With `onSubmit`, the result
shows in place: `invalid` puts its message under the field and focus on the input, `failed` shows
under the form keeping the address, and `sent` and `already` replace the form with a message and
a "Use a different email" link that brings the form back with the address in it. A filled
honeypot resolves as `sent` without calling `onSubmit`. While sending, only the button says
"Subscribing…" on screen; the status line says it to a screen reader. A keyboard user who
submitted lands on the shown message after `sent` or `already`, and the next Tab reaches "Use a
different email", at least 44 px tall on a phone. The one field carries no required asterisk,
since nothing in the form is optional.

Answer `sent` for an address that is already subscribed unless the person has proved they own it
(signed in): `already` would tell a stranger who subscribes. The caller owns the endpoint, the rate
limit, the confirmation email and the heading the form sits under.

## Lightbox

`Lightbox` is the one dialog `ImageGallery`'s thumbnail strip and `ZoomableImages`
both open — issue #140's "one lightbox, two ways in". `images`, `index`, `open`,
`onClose` and `onIndexChange` are the caller's own state; the component owns nothing but the
dialog's open/close lifecycle and which key or button moved the position.

**Built on a native `<dialog>`, not `Modal`.** The issue asked for `Modal` underneath it, so focus
handling would be written once, and two things about `Modal` said no instead. `Modal` wraps
`children` in a fixed `<div class="px-6 py-4">` with no prop that reaches it, which fights a
full-bleed image before anything else does. The one that actually rules it out: `Modal` renders no
ref to its `<dialog>`, so nothing outside it can attach a listener straight to the dialog element —
which is exactly what Left and Right need, since they must work only while the lightbox is open. A
listener on `Modal`'s own children would only ever see a key that bubbled up from whatever is
focused inside it, one step removed from the dialog itself for no reason a caller of `Modal`
controls. A native `<dialog>` with its own `ref` has neither problem. What does carry over from
`Modal` is reuse, not composition: the `shouldRetargetFocus`/`restoreFocus` pair in
`ui/modal-internals.ts`, the same one it uses for its own focus restore.

**Left and Right are attached once, on mount, directly on the `<dialog>` element**, reading `open`,
the current position and the total from a ref updated every render — the same shape
`ui/tooltip.tsx`'s Escape listener uses. This is the defensive shape that `pages/README.md`,
"Writing a browser check", asks for; it is not fixing a race this component was measured to
have. A listener gated on `open` instead, registered in an effect keyed to it alongside the
`showModal()` effect, was measured to
work too: both effects commit in the same batch, so a key pressed in the same task as the opening
click still finds a listener. Escape itself needs no listener: this dialog never refuses a close, so
`<dialog>`'s own Escape handling and its `close` event are the whole mechanism, and the `close`
event is also where focus is restored. When the caller closes the dialog itself, by setting `open`
to `false` or by unmounting it, `onClose` is not called and focus still goes back to the trigger.

**The counter is visible, not only announced.** `counterLabel` decides its wording — an English
default, `` (position, total) => `${position} of ${total}` ``, and an override prop, the same
policy every other user-visible string in this package follows. Its own chip and the previous/next
buttons appear and disappear together, both gated on more than one image being in the sequence.

**The live region is always present**, inside the dialog whether it is open or not, and announces
the new image's description together with its position — `"A hero shot — 3 of 8"` — not the
position alone, since a reader arrowing through the sequence needs to know what changed as well as
where they now are.

**An image whose description is genuinely empty is dropped from `images`.** `alt` is required in
`LightboxImage`'s type; `describedImages` drops one whose `alt` is empty after trimming before
either caller renders anything with it, so the same image is missing from `ImageGallery`'s strip and
from `Lightbox`'s own sequence — and `open` is refused the same way when nothing survives the
filter, rather than showing an empty modal with no close control. Silent, not warned: `alt` is
already required by the type, so an empty one only reaches this component through a caller that
bypassed the type system to produce it, and nothing else in this package calls `console.warn` for a
value its own type already disallows. **This is not the same claim as "an image with no `alt`
attribute is refused everywhere."** `ZoomableImages` substitutes its own `fallbackAlt` (default
`"Image"`) for a missing `alt` first, exactly as it did before `Lightbox` existed, so a zoomable
image with no `alt` attribute still opens there, named `"Image"` — and, new here, shown as a visible
caption. Only a caller who also sets `fallbackAlt=""` turns that substitution off; only then can
content mode produce a genuinely empty description, and only then does it get the same refusal
`ImageGallery` and `Lightbox` apply to their own `images` prop.

**`controls="below"` moves the counter and previous/next into one row under the image and its
caption**; the default, `"overlay"`, floats them over the image as before. In the row layout the
image is positioned inside the box the row leaves, so `max-h-full` has a height to resolve
against and a 780×1688 image fits a 1440×900 window, `<picture>` or not.

**An image with `webpSrc` renders inside a `<picture>`**, with that as its `image/webp` source and
`src` as the fallback.

**An item with `kind: "video"` renders a `<video controls playsinline preload="metadata">`** (with a
`<source>` when `mimeType` is set, or `src` directly), optional `poster`, and pauses whenever the
index changes or the dialog closes. If loading fails, it shows `videoErrorLabel` and a direct
`openFileLabel` link, resetting when `src` or `index` changes. Swipes starting in the bottom 56 px
scrub bar (`VIDEO_SCRUB_BAR_PX`, checked by `isInVideoScrubBar`) are ignored, and `ArrowLeft`/
`ArrowRight` pass through when focus is on `<video>`. **`renderHeaderActions`** places optional
controls at the top-start edge opposite Close.

**`label` can name the dialog after the image it shows.** A string (default `"Image viewer"`) names
every image the same; a function, `(image, position, total) => string`, is called for the open
image, so `label={(image) => image.alt}` names the dialog `"Screenshot 2 of 7"` and renames it on
Previous and Next. **`caption={false}` leaves out the visible caption** in both layouts, for a page
that already shows each image's description beside it; the `alt` still names the image and is still
announced with the counter.

**A sideways swipe on a touch screen pages**, like Left and Right: leftward for the next image,
rightward for the previous. One finger, at least `SWIPE_MIN_PX` (50) CSS pixels sideways and more
sideways than vertical; a pinch or a vertical drag does nothing. `swipeStep(dx, dy)` is that rule as a pure function: `1` for the next image, `-1` for the
previous, `0` for no swipe.

**Every control against an edge clears the phone's safe area**: it sits at
`max(1rem, env(safe-area-inset-*))` from that edge. That is the old `1rem` wherever the inset is
zero, and clears a 47px notch on a phone turned sideways on a page whose viewport meta carries
`viewport-fit=cover`.

## ZoomableImages

`ZoomableImages` makes the images inside every container `containerSelector` matches zoomable,
opening the shared `Lightbox` — the
same dialog `ImageGallery` opens on a thumbnail (see the `Lightbox` section above). It was
`system/`'s `ImageLightbox` until #355 moved it here, next to the dialog it opens. It renders
nothing but that empty dialog, so a reader without JavaScript loses only the zoom. The layer is
delegated to the container: one listener instead of one per image, images that arrive after
hydration still work, and cleanup is complete. Previous and next page through the container's other
zoomable images, snapshotted at the moment one opens; an image that arrives afterward becomes
zoomable but is not spliced into a sequence already being viewed. An image with no `alt` attribute
is unchanged from before `Lightbox` existed: it still opens, named by `fallbackAlt` (default
`"Image"`), and is now also shown as a visible caption — new here, since the old dialog had none.
Only a caller who sets `fallbackAlt=""` turns the substitution off, and only then can an image
genuinely have no description; that image is then refused the way `ImageGallery`'s own `images` prop
is, and refused early — never marked a zoom control in the first place, so it keeps no Tab stop and
no name it cannot act on, and a click on it inside a link still follows the link.

**A zoomable image behaves like a button**, because that is what it has become. The component
gives every image it marks a tab stop, a button's role and a name saying what activating it does,
and both Enter and Space open the lightbox. Space is cancelled with them, exactly as a real button
cancels it, so the page does not scroll away under a reader who has just pressed it. A click and an
Enter press are cancelled too, which is what lets an image inside a link open the lightbox instead
of following the link. A link whose only content is the image leaves the Tab order, so the item is
one Tab stop; a link that also holds text or another picture, such as a card with a heading, stays
reachable, and so does a link whose `tabindex` the page set itself.

The defaults name no particular kind of page: the container is `[data-lightbox]`, an attribute the
host puts where it wants the zoom layer, and an image with no `alt` is described as `Image`. What
the component puts on the host's images it takes off again when it unmounts.

**An image can open a different file than the one it shows.** A crop of a screenshot that carries
`data-lightbox-src="full.png"` opens the full screenshot instead of its own `src`;
`data-lightbox-webp` adds a WebP of that file and `data-lightbox-alt` describes it, used as the
caption and in the image's accessible name. Without `data-lightbox-alt` the crop's own `alt` is
used. Both are read only next to a non-blank `data-lightbox-src`, and previous and next still page
through the container's images in DOM order, each opening its own file. An image without the
attribute opens itself as before.

- **It uses event delegation, not per-image listeners.** The source attached one
  listener per image and never removed them; delegation also survives images that appear after
  hydration. Escape needs no listener of its own: `<dialog>` closes natively and the `close` event
  clears the state, so the dialog and the state cannot disagree. A `MutationObserver` keeps the tab
  stops in step with images that arrive later, which delegation alone cannot do — a tab stop is an
  attribute on the image itself.
- **The lightbox image is positioned inside the dialog, not stretched across it.** A child that
  fills the dialog is a backdrop no click can ever land on, which is how the documented
  "click outside to close" went years without being true.

`resolveImage` (click target → lightbox image), `collectSequence` and `zoomableAlt` are the pure
decisions behind it, exported for a test to drive with a stub instead of a DOM.

## ImageGallery

A strip of real `<button>` thumbnails, one per image, that opens `Lightbox` on the one pressed — the
other way into the shared dialog; `ZoomableImages` is the first. Each thumbnail's accessible name is
the image's own `alt`, carried by the button through `aria-label`; the `<img>` inside it is
`alt=""`, decorative, so a screen reader is not given the same name twice. `thumbSrc` is the
thumbnail's own image source and defaults to `src` — the full image — when a caller has one size for
both.

`images` is filtered through `describedImages` once, and the filtered list is what both the strip
and `Lightbox` receive, so an index computed against the strip's own thumbnails always lands on the
same image inside the dialog — the two never run the filter separately over two different starting
arrays, which is what let them disagree in `ZoomableImages`'s own version of this bug before it was
fixed there (see the `Lightbox` section above).

`layout` chooses how the images sit. The default, `"grid"`, is the wrapping grid of small square
thumbnails described above. `"strip"` is a hero or case-study row: one line of large, uncropped
images, each most of the row's width, that scrolls sideways and snaps each image's start to the
row's start (CSS scroll snapping, no script). The strip shows each image's full `src`; `thumbSrc` is
for the grid. Every image is still a real button, so Tab moves through them and scrolls the focused
one fully into view, and Enter or Space opens it in `Lightbox`. The row has no smooth scrolling, so
there is no motion for the reduced-motion preference to stop. The props are a union on `layout`
(`ImageGalleryGridProps | ImageGalleryStripProps`): the nine strip-only props (`hero`, `lazy`, `captions`,
`navigation`, `navigationVariant`, `snap`, `slideWidth`, `stripPreviousLabel`, `stripNextLabel`)
are a type error on a grid instead of being ignored there.

Give each strip image its intrinsic pixel size in `width` and `height`. The strip renders both on
the `<img>`, so the browser reserves the image's height before it loads and nothing below a hero
strip jumps down as the images arrive. Without them, the row has no height until the images load.
The grid ignores both: its thumbnails are fixed-size squares. Every strip image after the first
carries `loading="lazy"`, so only the image a reader sees first loads up front.

```tsx
<ImageGallery
  layout="strip"
  images={[{ src: shot, alt: "The dashboard", width: 1600, height: 900 }]}
/>
```

Six more props shape the strip, and the grid ignores all of them. Each defaults to off, and a strip
that sets none renders exactly what it did before they existed.

- `hero` is for a strip that is the page's hero. Its first image loads with `loading="eager"` and
  `fetchpriority="high"`, often the page's largest paint; every later one with `loading="lazy"` and
  `decoding="async"`.
- `lazy` is for a strip below the page's own first media, such as a separate hero image. Every image
  in it loads with `loading="lazy"`, the first included, and none carries `fetchpriority`, so the
  strip does not compete with that hero for bandwidth. `hero` wins when both are set.
- `captions` shows each image's `alt` under it, in a `<figcaption>`. The image then carries the same
  `alt`, which names its button, and the button drops its `aria-label`: the visible caption and the
  button's accessible name are the same text.
- `navigation` adds a counter under the row, worded by `counterLabel` (`"2 of 5"` by default, the
  lightbox's own wording), which follows the slide in view. Beside it, Previous and Next, named by
  `previousLabel` and `nextLabel`, move the counter by exactly one slide and scroll the row to that
  slide; when several slides fit and the row has reached its end, only the counter moves. They
  render only while the row is wider than its box, and the browser measures that again whenever the
  row or a slide changes size. At the first and the last slide a button stays focusable and is
  marked `aria-disabled`, so focus is not lost.
- `snap="center"` snaps each slide to the row's centre instead of its start.
- `slideWidth="orientation"` sizes each slide by its own image: about a third of a wide row when the
  image's `width` and `height` say it is portrait, so a phone screenshot does not fill the column,
  and the wide slide for a landscape or square one. An image without both takes the first image's
  width, so a strip that gives only its first image sizes keeps one width throughout.

With `navigation`, the row carries `data-gallery-strip` and the counter `data-gallery-counter`,
stable hooks for an app's own tests and styles. `stripPreviousLabel` and `stripNextLabel` name the
row's buttons apart from the lightbox's (`"Previous screenshot"` on the page, `"Previous image"` in
the dialog); they default to `previousLabel` and `nextLabel`. `label` and `lightboxCaption` are
passed to the lightbox as its `label` and `caption`.

`navigationVariant` sets how Previous and Next look. `"outline"`, the default, fills them with the
surface colour behind a control border. `"ghost"` is `Button`'s ghost variant with the same border:
transparent, for a page whose other secondary buttons are transparent, and filled on hover like
every other button. Both class lists come from `stripNavigationClasses`, and every class in them is
already in `COMPONENT_CLASSES`, so an app's `@source inline(...)` needs nothing new.

An image's `webpSrc` is used by the strip as well as the lightbox: the strip image renders inside a
`<picture>` with a WebP `<source>` and `src` as its fallback. The grid's small thumbnail stays a
plain `<img>`.

```tsx
<ImageGallery
  layout="strip"
  hero
  captions
  navigation
  snap="center"
  counterLabel={(position, total) => `${position} / ${total}`}
  images={[{ src: shot, webpSrc: shotWebp, alt: "The dashboard", width: 1600, height: 900 }]}
/>
```

## ImportMapper

`ImportMapper` asks which column of a file holds each field, then shows the first rows as the app
read them. It never reads the file: the app parses it, passes the header, the first rows and its
settings in as strings, and re-reads on `onSettingsChange` while `pending` is true. Every cell is
text, so `<b>x</b>` or `=SUM(A1)` shows as written.

- A field's select has the id `${id}-${field.key}` and a setting's `${id}-setting-${setting.key}`,
  so a page can focus the first one with an error. `id` defaults to `useId()`.
- A required field left on "Not in this file" shows "Choose the column that holds this."; an entry
  in `errors` replaces it, and a field error that appears later is announced in the status line.
  A column chosen for two fields gets a muted note under both.
- A setting with an `error` opens the preview with its message and a button to its select.
- Rows with `errors` are listed in an `ErrorSummary` above the preview, rows with the same message
  as one "Line N and K more" item; its button moves focus to the first row. After 300 ms of
  `pending` the preview body becomes skeleton bars.
- "No problems in these N rows." shows only when no row, field or setting has an error.
- `defaultImportMapperLabels` holds the English words `labels` overrides.

```tsx
<ImportMapper
  header={header}
  sample={rows.slice(0, 5)}
  fields={[{ key: "date", label: "Date", required: true }, {
    key: "amount",
    label: "Amount",
    numeric: true,
  }]}
  value={map}
  onChange={(key, column) => setMap({ ...map, [key]: column })}
  preview={preview}
  rowCount={rows.length}
/>
```

## MoneyDisplay and MoneyInput

Money in this convention is a whole number in a currency's smallest unit — `1250` means `€12.50`.
`MoneyDisplay` renders one as text; `MoneyInput` is a text field that turns typed text back into
one. Both go through `@spy4x/platform/universal/money`, whose two rules matter for any caller that
formats or parses money by hand: never assume two decimal places — the yen (`JPY`) has none, the
Kuwaiti dinar (`KWD`) has three, both read from `Intl` rather than a hard-coded table — and never
round a typed amount that has more fraction digits than the currency allows; it is refused, the same
way `"1.005"` for a two-decimal currency is refused rather than guessed at as `100` or `101` cents. A
grouping mark is accepted only where `Intl` itself would place one for that locale, or not at all —
never stripped wherever it stands, which is what let `"12.50"` typed in a German field (where `.` is
the grouping mark, not the decimal mark) silently become €1,250.00. In space-grouped locales
(`fr-FR`, `ru-RU`), ASCII space and no-break spaces (`\u00A0`, `\u202F`) are accepted at `Intl`
group boundaries, while misplaced spaces such as `"1 2"` are refused.

Both format in the person's region, not the interface language: without a `locale` prop they use
`useFormat().locale`, the region format the app gives `FormatContext`, so an English interface in a
German region shows `1.234,56 €`, the same way its dates read. `decimals` gives a code the ISO table
lacks its own, such as `8` for `BTC`.

`MoneyDisplay` is a `<span>` holding a `<bdi>` with tabular figures — this is text, not a control, so it carries
no role or label of its own. `tone="negative"` colours a negative amount with the danger token;
`tone="signed"` adds a `+` to income in the success colour and keeps the minus sign of spending in
the danger colour, and zero gets neither. `colorNegative` still works as `tone="negative"`. Every
other style is the caller's `class`. In a right-to-left region its text also carries the invisible
marks of `bidiAmount` (`@spy4x/preact-ui/bdi`), so Arabic shows `US$` whole; the `<bdi>` keeps a
left-to-right amount's sign and a right-to-left amount's trailing text in place in mixed-direction
text.

`MoneyInput` shows the currency code inside its bordered box, after the amount, tied to the input by
`aria-describedby` with a hidden "Currency: Euro" when `Intl` knows the name. `class` styles
that box. Passing both a non-empty `currencies` list and `onCurrencyChange` turns the unit into a
button that opens a `CurrencyField` popover (without a clear button, using `recentCurrencies` and
`currencyLabel`) and derives default `decimals` from the matching currency option when `decimals`
is omitted. Choosing a currency closes the popover, returns focus to the unit button, leaves the
smallest-unit integer unchanged (no exchange rate is applied), reformats the amount text, and
clears any standing error. An amount with more decimals than the currency takes is refused with its own message,
"EUR takes up to 2 decimal places" or "JPY takes whole amounts only"; `decimalsMessage` replaces it.
An amount past `Number.MAX_SAFE_INTEGER` in the smallest unit is refused with "This amount is too
large", even when `max` would refuse it too; `tooLargeMessage` replaces it.

In a table cell that scrolls, the currency popover opens in the browser's top layer, so the cell
cannot clip it. Scrolling the field away or resizing the window then closes the popover, and focus
that was inside goes back to the unit button.

`MoneyInput` keeps the typed text as local, purely visual state — the same allowance `Input`'s own
draft state has — synced from `value`/`currency`/`locale`/`decimals` only while the field is not focused, so a
value the caller pushes in from outside is reflected but a keystroke never races a stale render.
Text that does not parse (a letter, a second decimal mark, more fraction digits than the currency
allows) or a parsed amount outside `min`/`max` leaves `value` exactly where it was and shows a
message — `invalidMessage` or `rangeMessage` — in a `role="status"` live region that is rendered,
empty, from the very first render, the same shape `Combobox`'s own status region uses and for the
same reason: a region that arrives with its message already inside it is commonly not announced at
all, only a _change_ to a region already being watched is. `inputmode="decimal"` brings up the
numeric keyboard on a phone.

While that message stands, the visible control's own `setCustomValidity` is set to it, so a real
form submit is refused by the browser — the same way a missing `required` value is. The message
shows under the field in the small red text of a `Field` error, and the browser's own bubble is
held back so the two never overlap; because cancelling `invalid` also stops the browser from
focusing the first invalid control, focus moves to the field (when it is the first invalid control
in its form, or has no form) so its message is read again. The typed text and the message both stay exactly as they are when the
field loses focus with a message standing: blur does not silently revert to the last committed
amount and drop the message, which would otherwise let someone tab past a rejected entry and never
learn it was thrown away. Blur only reformats the shown text, to `locale`'s canonical form, when the
last edit resolved cleanly.

The visible `<input>` has no `name`, so it never posts anything of its own. Pass `name` for a
second, `type="hidden"` input that carries the smallest-unit integer instead (empty string for a
`null` value), which is what a server reads back — the same shape `ui/honeypot.tsx`'s field uses
for a plain HTML form's own posted data. That hidden input starts out `disabled`, so it is left out
of `FormData` entirely, until a mount effect has resolved whatever text is already sitting in the
visible field: Preact does not overwrite an input's `value` while hydrating, so text typed before
the bundle ran survives untouched in the DOM, and without this step a form submitted in that gap
would post the server-rendered amount rather than what the visitor actually typed. Once that effect
has run — value, message and validity all applied the same way a real keystroke would resolve them
— the hidden input re-enables. A form submitted before the effect runs posts no amount at all,
never a stale one; a form submitted right after posts what was actually typed, or is blocked by
`setCustomValidity` if that text did not parse. A `disabled` field keeps its hidden input disabled
after mount too, so it posts nothing, the same as a native disabled input.

`required` puts the native attribute on the visible field, so the browser refuses a submit while it
is empty; `aria-invalid` marks it for a reason of the caller's. `Field` sets both, from its own
`required` and `error`.

## Translations

Every word a component shows comes from the package's catalog, `@spy4x/preact-ui/i18n/<language>`,
in `ar`, `de`, `en`, `es`, `pt-BR` and `ru`. Each key is `<Component>.<field>`, the field of the
component's `labels` prop or its label prop: `Pagination.nextLabel`. An app builds one translator
with `createTranslator` from `@spy4x/platform/universal/i18n`, the library's catalog first and its
own after it, and provides it once with `I18nContext`:

```tsx
import uiDe from "@spy4x/preact-ui/i18n/de"
import uiEn from "@spy4x/preact-ui/i18n/en"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createTranslator } from "@spy4x/platform/universal/i18n"

const translator = createTranslator({
  language: "de",
  catalogs: [{ source: uiEn, translation: uiDe }, { source: appEn, translation: appDe }],
})

<I18nContext.Provider value={translator}>
  <div lang={translator.language} dir={translator.dir}>{app}</div>
</I18nContext.Provider>
```

Dates and numbers outside a message follow `FormatContext`, not the language, so an app provides
both: `I18nContext` for the words and `FormatContext` for the person's region format and zone.
Without a provider every component renders the English it always has. A word passed as a prop
still wins over the catalog, and a translator that lacks the library's catalog leaves each word at
its English default rather than showing the key. Numbers inside a message are written in the
translator's number format (`1.234` in German). `When` says its distance in the translator's
language (`vor 3 Tagen`), and in its old English words when that language is English. The
layout mirrors for right-to-left languages: the components follow the `dir` the app sets on the
page.

`Rich` draws a translated sentence whose spans the caller renders, such as a link inside it. Every
part is text: a message or a value never becomes markup, and an `href` comes only from the `tags`
the caller passes. Translating the catalogs, and stamping their locks, is in the repository's
`TRANSLATING.md`.

`Isolated` (`@spy4x/preact-ui/bdi`) keeps a value, such as a name the person typed, in its own
direction inside a translated sentence, so a Latin file name in an Arabic sentence stays whole and
its punctuation stays at its end. Its `<bdi>` is `translate="no"`, so a browser's page translation
leaves the value alone. `isolate(value)` does the same for text that cannot hold markup,
such as an `aria-label`:

```tsx
import { isolate, Isolated } from "@spy4x/preact-ui/bdi"

<Isolated message={(name) => `Delete ${name}?`} value={file.name} />
<button aria-label={`Remove ${isolate(file.name)}`}>×</button>
```

`bidiAmount(text)` adds the invisible marks an amount needs on a right-to-left page, where a plain
one shows `US$ -54.20` as `$-54.20 US`, and isolates right-to-left amounts that already end in a
direction mark (such as Arabic `ج.م.`) without adding extra marks. `MoneyDisplay`, `MoneyInput`'s
range messages and `PlanCard`'s `price`, `priceNote` and `secondPrice.price` use it already; call
it for an amount inside a sentence or a label: text beside the amount keeps its place. Left-to-right
amounts come back as they are. Keep the marks out of text that is copied, compared or put in an
input:

```tsx
import { formatMoney } from "@spy4x/platform/universal/money"
import { bidiAmount } from "@spy4x/preact-ui/bdi"

<button aria-label={`حذف ${bidiAmount(formatMoney(-5420, "USD", "ar"))}`}>×</button>
```

## When and OnDay

An app shows every date through one formatter: `Formatters` from `@spy4x/time/format`, built
by `createFormatters(settings)` from the person's region format, time zone and clock. An app
provides it once, around everything, with `FormatContext`; `When` and `OnDay` read it, and so does
any other component through `useFormat()`. Without a provider the formatter is this device's own
region format and zone. A server's zone is rarely the reader's, so a page rendered on the server and
hydrated in a browser provides the same formatter on both sides, or the two texts differ.

```tsx
import { createFormatters } from "@spy4x/time/format"
import { FormatContext, OnDay, When } from "@spy4x/preact-ui/format"

<FormatContext.Provider value={createFormatters({ locale: "de-DE", timeZone: "Europe/Berlin" })}>
  <When at={note.updatedAt} />
  <OnDay at={invoice.issuedAt} />
</FormatContext.Provider>
```

`When` shows the distance from now, `3 days ago`; `OnDay` shows the calendar day, `17 Oct 2026`.
Both render a `<time>` whose `datetime` is the instant in ISO form and whose `title` is the exact
instant to the second in the person's zone, so hovering answers "when exactly". A missing or
unreadable date renders `labels.missing` (`-`) in a plain `<span>`, with no `<time>`.

The distance is English (`a moment ago`, `3 days ago`, from `WHEN_LABELS.relative`; a future
moment reads `in 3 hours`, `tomorrow`) without an `I18nContext` provider and under an English one. Under a provider of another language it is
`Intl`'s words in that language (`vor 3 Tagen`), in the person's zone. The region format alone
never changes the language. `labels.relative(at, now)` replaces the distance text.
`now` fixes the present for a render whose text must not depend on the clock (a test, a demo).

`Elapsed` shows how long something has run, `02:05` or `1:02:03`, in a `<time>` whose `datetime`
is the ISO duration (`PT2M5S`). Without an `end` (or with `end={null}`) it ticks once a second, from
an effect, so the server draws the time of the render and the browser carries on; give `now` for
text that must not move. A start after the end counts as no time.

```tsx
<StatusMark status="running" /> <Elapsed start={job.startedAt} />
<StatusMark status="done" /> <Elapsed start={job.startedAt} end={job.endedAt} />
```

## FileInput

A real `<input type="file">`, hidden with `sr-only` rather than `display: none`, so it keeps the
keyboard behaviour, the screen-reader story and the plain form post the browser already gives a file
input for free. The visible drop zone is a `<div>` around it, not a second `<label>`: the one label
this component renders (from `label`) carries the only explicit `for`, so there is exactly one
accessible name, the same guarantee `Field` documents for its own element-child clone. Clicking
anywhere in the drop zone forwards to the input through a ref; Tab reaching the input and a real
Space or Enter press open the file chooser with no extra wiring at all, because the browser already
does that for a focused, undisabled file input regardless of how small it is drawn. Since the
`sr-only` input's own `:focus-visible` paints nothing visible, the drop zone reads that state off its
descendant with `has-[:focus-visible]:ring-*` and rings itself instead, so a sighted keyboard user
still sees where focus is.

A drop writes its files onto the real input, through a fresh `DataTransfer` — the one documented way
to set a file input's `FileList` from script — so a plain `<form>` post carries a dropped file the
same way it carries one chosen through the native picker. `accept` is matched the way the browser
matches it: an extension (`.png`), a MIME type (`image/png`) or a MIME wildcard (`image/*`), any one
of a comma-separated list. `maxSize` is a byte comparison. Either refusal is reported through
`onReject` and rendered into a `role="status"` paragraph that is present, empty, on every render —
the same shape `EnhancedForm`'s status region has — so a screen reader has something to listen to
before the first refusal happens, and cleared-then-set so a second identical refusal still reaches
it.

Chosen files are listed, each with a remove button named after the file it removes
(`labels.removeFile`, defaulting to `` `Remove ${name}` ``); removing one rewrites the input's
`FileList` the same way a drop does. Each remove button is a 44 px target. After a removal through
it, focus moves to the next file's remove button, else the previous file's, else the file input
(`useFocusAfterRemoval`); a new choice that replaces files moves nothing. `previews` (default `true`) renders an image file's
`URL.createObjectURL` thumbnail next to it, or an image icon when the browser cannot decode the
file; the preview is revoked the instant its file leaves the list, and every preview still
outstanding is revoked on unmount.

Wrap `FileInput` in `Field`: `Field` is the only labelled wrapper. `FileInput`'s own `hint`
and `error` still render this major but are deprecated, and go in the next; its `label` is for
`appearance="button"`, where it is the button's text. It works nested inside
`Field` unmodified: the native `<input type="file">` is a
labelable element, so `Field`'s ordinary element-child clone (`id`, `aria-describedby`,
`aria-invalid`) applies the same way it does to a plain `<input>`.

```tsx
<Field id={id} label="Attachments" hint="Up to 2 MB each" error={error}>
  <FileInput id={id} accept="image/*" onFiles={(files) => …} />
</Field>
```

Omit `label`, `hint` and `error` on `FileInput` itself when nesting it this way — `Field` already
renders the one visible label the association needs, and `FileInput` would otherwise render a
second one for the same control. `FileInput` reads `Field`'s cloned `aria-describedby` through its
own `"aria-describedby"` prop and folds it in alongside its own rejection-region id, and reads
`Field`'s cloned `aria-invalid` (a JS boolean, not the string `"true"`) through its own
`"aria-invalid"` prop, so either source marking the control invalid is enough.

Without `multiple`, the native picker already limits a click-driven choice to one file, so only a
drop of several at once can offer more than the single slot allows — it keeps only the first and
refuses the rest with reason `"too-many"` (`labels.tooMany`), reported through `onReject` and
announced the same way a `maxSize`/`accept` refusal is, rather than silently dropped.

It does not upload — sending the chosen files is the caller's own form post or `fetch` call.

`appearance="button"` draws one `Button` instead of the zone, for a caller that keeps the files
itself, such as an attachment list that uploads each choice at once or a profile picture's "Change".
It opens the same chooser and runs the same `classifyFiles` checks, keeps no list, and hands each
choice to `onFiles` (the accepted files of that choice, only when there are any) and `onReject`. The
button keeps the 44 px touch target on a phone. Inside a `Field`, `id` is the button's, so `Field`'s
label names the button, which still shows its own text. The input is hidden and out of the tab
order, under the id `${id}-input`; `id` names the button. The input is emptied after every choice,
so choosing the same file again still counts. The button's text is `label`, else `labels.browse`;
`busy` and `busyLabel` show an upload in progress, and a busy button opens nothing. `name`, `hint`,
`error`, `required` and `previews` do nothing in this mode (the emptied input posts no file), and it shows no refusal text: word the refusals
from `onReject`.

```tsx
<FileInput
  id="attach"
  appearance="button"
  label="Attach files"
  accept="image/*,application/pdf"
  maxSize={2 * 1024 * 1024}
  multiple
  onFiles={upload}
  onReject={showRefusals}
/>
```

## AttachmentList

The files attached to a record, one row each: a 40 px thumbnail (`thumbnailSrc`) or an icon tile,
the name (two lines at most, broken anywhere), and a line that says where the file stands.

| `status`      | The row shows                                                | Its action                   |
| ------------- | ------------------------------------------------------------ | ---------------------------- |
| `"uploading"` | a `Progress` bar and "Uploading, 45%" (`progress`, 0 to 100) | cancel (`onCancel`)          |
| `"waiting"`   | "Waiting to upload"                                          | remove (`onRemove`)          |
| `"checking"`  | an indeterminate bar and "Checking…"                         | none                         |
| `"failed"`    | "Upload failed." in the danger tone, or the item's `error`   | Retry (`onRetry`) and remove |
| `"ready"`     | kind, size and `detail`: "Image · 820 KB · Maya Chen"        | a `MoreMenu` when needed     |

Set a file's `link` to `{ label, href, navigate? }` to put a related page between Download and
Remove, or show it alone. As with `DropdownItem`, plain same-origin clicks use `navigate` when
supplied. Without any actions the row has no menu.

A ready image with a `src` opens in `Lightbox`, which pages through every ready image of the list in
order (`attachmentImages`). A change to `items` while it is open keeps it on the same image; when
that image leaves the list or stops being a ready image, it closes, and focus moves as after a
removal (below), or into the file's row when the file stayed. A ready file's name calls
`onDownload`. That open or download target
covers the tile, the name and the meta line, and is described by the meta line, so a row has at most
two tab stops. The name is cut to two lines and carries the whole of it in a `title`. When the
control that holds focus goes because its row changed state (Retry gives way to "Checking…", Cancel
to a finished upload), focus stays in the row: on its first control, else on the row itself until a
control comes back. Every callback left out takes its control with it: a read-only page passes
`onDownload` alone. The list uploads, downloads and removes nothing; ask before a removal in the
caller (`ConfirmDialog`), and pass `removingId` while it runs: when that row leaves `items`, focus
moves to the next row's action (`useFocusAfterRemoval`), and after the last row to
`focusAfterLast()`. An empty `items` draws no card or list, so the caller draws its own empty state,
such as a `FileInput` drop zone, while keeping the visually hidden polite status region mounted.
After the initial render it announces completed (`"{name} uploaded."`) and failed
(`"{name}: {reason}"`) uploads, leaves the text alone during progress ticks, and clears a stale
failure once retried or removed. Every word comes from the catalog (`AttachmentList.*`, the kind
words `kindImage`, `kindPdf` and `kindFile`, and `uploading` with `uploadingUnknown` for no
percentage); `labels` overrides any of them, and `ATTACHMENT_LIST_LABELS` holds the English. The
lightbox's own words go in `lightboxLabels`.

```tsx
<AttachmentList
  id="note-files"
  items={files}
  removingId={removingId}
  focusAfterLast={() => attachButton.current}
  onDownload={download}
  onRemove={confirmRemove}
  onCancel={cancelUpload}
  onRetry={retryUpload}
/>
```

## Keyboard shortcuts

`useHotkeys(bindings, options)` (subpath `hotkeys`) listens for `keydown` on `document` while the
component that calls it is mounted. A binding is `{ keys, handler }`, with an optional
`description` and `group` for `ShortcutsDialog`. `keys` takes one key press or a sequence of them.
A press is a single key (`"?"`, `"/"`), a key with modifiers (`"shift+n"`, `"mod+k"`) or a named
key (`"esc"`, `"up"`). `mod` is Command on Apple platforms and Control elsewhere; the platform is
read when the listener is attached, or given as `options.apple`. A sequence is written with spaces
between its presses, `"g i"`: the second key must follow within a second, and a sequence never
fires in a field, inside an open dialog or a menu, or while a modal dialog is open. A completed
sequence wins over a binding of its last key. A single key that is also a sequence's first key wins over
that sequence, which then never fires (`g` beside `g i`): give each sequence its own first key.

A symbol typed with AltGr, such as `@` on a German keyboard, still runs a binding for that
symbol: the hook asks the browser whether AltGr is held, so a real Control+Alt chord on a keyboard
without AltGr runs only a binding that names Control and Alt.

Key presses in a text field, a select or editable content are left alone, and so are presses
inside an open dialog or a menu and while a modal dialog is open, unless a binding sets `inFields`
or `inDialogs`. A closed `<dialog>` does not count, so a shortcut pressed while focus is still in
one that Escape just closed reaches the page. A matched press has its default action cancelled
unless the binding sets `preventDefault: false`. `options.enabled` switches every binding off at once. A key press an input
method has taken, such as the Enter that confirms a word typed in Japanese, runs no binding.

```tsx
const [open, setOpen] = useState(false)
const bindings = [
  { keys: "?", description: "Show keyboard shortcuts", handler: () => setOpen(true) },
  { keys: "mod+k", description: "Search", group: "Navigation", handler: openSearch },
]
useHotkeys(bindings)

<ShortcutsDialog open={open} onClose={() => setOpen(false)} shortcuts={bindings} />
```

`pickHotkey(bindings, press, apple)` is the hook's decision on its own: the first binding whose
combination matches a key press and that may fire where the press landed. It skips sequences.
`createHotkeyListener(bindings, apple)` is the whole `keydown` listener the hook attaches,
sequences included, for a caller that attaches it elsewhere.

A page must let a reader turn single-key shortcuts off (WCAG 2.1.4). `isSingleKey(keys)` says
whether a combination or sequence is one: every press types a character, so Control, Command, Alt
and named keys such as Escape, Enter, Tab or the arrows are not.
`activeShortcuts(shortcuts, singleKeys)` drops those while the switch is off; pass the result to
both `useHotkeys` and `ShortcutsDialog`, so the dialog lists only keys that work.

`Kbd` draws a combination as nested `<kbd>` elements: ⌘K on Apple platforms, Ctrl + K elsewhere.
A sequence, written as its presses separated by whitespace (`"g t"`), draws each press that way with
the word "then" between them, so it is read "G then T"; `labels.then` changes the word.
Write the `+` key in a sequence as `plus` (`"g plus"`): `"g +"` reads as an unfinished combination.
The `+` key draws as a "Plus" cap outside Apple platforms, so it reads "Ctrl + Plus", not "Ctrl +
+"; on Apple platforms it is the glyph `+`, named Plus. `labels.plus` changes the word.
The server and the first browser render draw Ctrl, and an effect switches to ⌘ on an Apple
platform, unless `apple` says which. A glyph such as ⌘ is hidden from screen readers and followed
by its name in visually hidden text. `keyFaces(keys, apple, labels)` returns the text and the name
of each key of one combination `Kbd` draws, `sequenceSteps(keys)` splits a sequence into the
presses `Kbd` draws, and `KBD_LABELS` holds the English words it uses, which `labels` overrides one
by one.

`ShortcutsDialog` lists shortcuts under group headings, built on `Modal`.
A row without `keys` lists only what it does, such as a command a command palette runs, and a
row's `detail` is a second, muted line under the description, such as the other words that find
that command. `groupShortcuts(shortcuts, defaultGroup)` is its grouping on its own: groups in the
order they first appear, shortcuts without a description left out. `activeShortcuts` keeps rows
without keys.

### A hotkey on a button

`Button`, `Tabs` (per tab), `CopyButton`, `ThemeToggle`, `PageAction` and `DropdownItem` take a
`hotkey` prop in the same syntax. Pressing the key clicks the button while it is mounted, enabled and shown. A plain key
pressed in a text field types instead; a combination holding Control, Command or `mod`
(`"mod+enter"`, `"mod+s"`) fires there too, because it types no text. A field's own editing chords
stay with the field: `mod+a`, `mod+c`, `mod+v`, `mod+x`, `mod+z` and `mod+y`, with or without Shift,
select, copy, paste, cut, undo and redo there, and click the button only when pressed outside a
field. A press outside a dialog that holds the button does nothing, as does any press outside an
open modal dialog. Holding a key down clicks once: its repeats are cancelled and click nothing. When
two buttons share a key, the one whose listener was registered first (usually the one mounted first)
clicks and the other does nothing; a disabled button passes the key on, so the next button with that
key clicks. The button gets `aria-keyshortcuts` (a `Button` only while enabled and not busy), and a
tooltip shows the key on hover and on keyboard focus where the main pointer is fine (a mouse or a
trackpad). Buttons and tabs show the key in a tooltip to keep their labels compact. Menu items show
it inside the row. The tooltip is passive: a click passes through it, and Escape hides it
and still reaches a dialog around the button. It is hidden while the page or a box around the button
scrolls, and back when the scroll ends if the button is in view. A button with a shortcut sits in a
`display: contents` wrapper, so a parent's direct-child styles (`space-y-*`, `divide-*`) do not
reach it; space such a row with `gap`.
`hotkeyHint={false}` turns the tooltip off, an icon-only button has none unless `hotkeyHint` asks,
and `kbdLabels` changes its words. A button you already wrap in a `Tooltip` needs
`hotkeyHint={false}`, or it shows two.

A `DropdownItem`'s key works while its menu is closed too, because a menu that shows a key beside an
item teaches the reader to press it without opening the menu. A closed menu's items are not
rendered, so the key asks whether the menu's trigger is shown instead: it does nothing while the
trigger is hidden. It clicks the item, so a link item follows its link (through `navigate` when
given), a submit item posts its form, and a disabled item passes the key on. Its hint sits at the
item's right edge.

Give a `hotkey` only to a menu that appears once on the page. Every copy of a menu listens for its
keys, and the copy mounted first wins, by the shared-key rule above. So when the same `Dropdown`
repeats on every row of a list, the key acts on the first row whose trigger is shown, even while
another row's menu is open: an Edit key edits the wrong row. Leave `hotkey` off such a menu, and
bind a key to the selected row with `useHotkeys` instead.

```tsx
<Button hotkey="n" onClick={addNote}>New note</Button>
<Button hotkey="mod+enter" type="submit">Send</Button>
```

To list these keys in `ShortcutsDialog`, keep one array of `Shortcut` rows and pass each row's
`keys` to its button's `hotkey`. The components register nowhere: a shared registry would be the
ambient global state the component rules forbid.

`ariaKeyShortcuts(keys, apple)` writes a combination in the syntax `aria-keyshortcuts` takes:
`"mod+k"` becomes `"Control+K"`, or `"Meta+K"` on an Apple platform, `"shift+space"` becomes
`"Shift+Space"`. `ariaKeyShortcutList(keys, apple)` writes a list of them, separated by spaces, for
a control several keys reach; it leaves out a sequence such as `"g i"`, since the attribute has no
syntax for one, and returns `undefined` when nothing is left. `useHotkeyClick(keys, options)` binds
a key to any element of your own: it returns the ref to put on it. `clickByHotkey(element, event)`
is the rule both use on a key press: it clicks the element and cancels the press only when the
element is connected, enabled, not inert, rendered, and inside the open dialog the press landed in
(or inside the open modal dialog, when one is open).
`clickByHotkey(element, event, shown)` asks whether `shown` is rendered instead, for an element
hidden until it is wanted, such as a closed menu's item, whose trigger is `shown`;
`hotkeyClickBinding(keys, element, shown)` takes it as a function too.
`hotkeyClickBinding(keys, element)` is the `useHotkeys` binding behind both, for a component that
binds several elements in one `useHotkeys` call, as `Tabs` does.
`hotkeyActionBinding(keys, action, home)` is its sibling with nothing to click: it runs `action` by
the same field rules, wherever the press lands outside a dialog or inside the one holding `home`,
whether or not anything is rendered. `firesInFields(keys)` is its rule
for text fields, which `CommandPalette` shares: a combination with Control, Command or `mod` fires
while the reader types, one with only Alt does not (Option types a character on a Mac), and the
field keeps its editing chords (`mod` with A, C, V, X, Z or Y). `useApplePlatform(apple)` answers
whether `mod` means Command, reading the platform in an effect so the server render and the first
browser render agree; `Kbd` and the `hotkey` prop use it.

The parser and the matcher are framework-free and come from `@spy4x/platform/browser/hotkeys`
in spy4x/ts-libs, which also documents the keyboard-layout and AltGr rules.

## CommandPalette

`CommandPalette` is a search button and the dialog it opens: one field and a list of results.
The arrow keys move through the results, Home and End jump to either end, Enter picks the
highlighted one, and Escape, the close button or a click on the backdrop closes the dialog with
focus back on the element that had it before the palette opened: the button after a click, the
field or control it was opened from with a hotkey or `open`. If that element cannot take focus
or nothing had focus, the palette tries the button, then gives up focus to the page. The
button's words, which a phone hides but still reads, are its accessible name; the `"icon"` shape,
which shows none, has an `aria-label`. `/` and `mod+k` (⌘K on Apple platforms, Ctrl+K elsewhere) open it
directly (`hotkeyActionBinding`), whatever trigger is drawn: a custom one, none, or the button
while it is hidden. The button announces them all in `aria-keyshortcuts` and shows the first inside
it, or in the icon's tooltip, only where the main pointer is fine; `kbdLabels` changes its
words. `hotkeys` names other keys, and `[]` turns them off. Inside a dialog they open the palette
only when that dialog holds its trigger, and while a modal dialog is open they wait. Two palettes
bound to the same keys on one page: the first mounted opens, so give the other `hotkeys={[]}`.
While the reader types in a text field, the rule is `firesInFields`, the
same one a button's `hotkey` follows: a combination with Control, Command or `mod` still opens the
palette; a plain key such as `/` or an Alt combination does not, since both type text; and the
field keeps its editing chords (`mod` with A, C, V, X, Z or Y). The default leaves Ctrl+K alone on a
Mac, where it deletes to the end of the line; a caller who lists `ctrl+k` takes it from every
field. The page behind does not scroll while the palette is open (a page already locked, by an open
`Modal` or by an app's own CSS class, stays as it is), and the highlighted result is scrolled
into view as it moves: the listbox is the box that scrolls, so focus stays in the field. On a
phone the button is an icon, the dialog fills the screen, and the close button and every result
row are at least 44 px tall. A long label stops at two lines and a long `detail` at one.

`trigger="field"` draws the field-shaped button at every width, phones included, with the
placeholder and the hotkey hint, as wide as its container. It is still a button: Tab reaches it and
Enter or Space opens the palette. A printable key typed on it opens the palette with that key in
the field and the caret after it, as a real field would take it; a key that is one of `hotkeys`
opens it the hotkey's way. `defaultQuery` is the query the field holds each time the palette opens,
with the caret after it, so the reader refines it.

`trigger` can also be a function, called on every render with a `CommandPaletteTrigger`:
`open(query?)`, `ref`, `shortcuts` and `hotkey`. It draws a trigger of its own, such as an app
shell's search button or a "Search for this" button on a 404 page, or returns `null` to draw none.
`open()` opens the palette with `defaultQuery` and `open("x")` with "x" typed, the caret after
either. Focus goes back on close to the element that had it before; put `ref` on the
element so focus comes to it when the opener cannot take focus or none had it. Give the element `aria-haspopup="dialog"` and
`aria-keyshortcuts={shortcuts}`, and show `hotkey` with `Kbd` if you want a hint.

```tsx
<CommandPalette
  options={options}
  onSelect={(option) => run(option.id)}
  trigger={({ open, ref, shortcuts }) => (
    <Button
      ref={ref}
      aria-haspopup="dialog"
      aria-keyshortcuts={shortcuts}
      onClick={() => open()}
    >
      Search
    </Button>
  )}
/>
```

The trigger's `class` is appended after its own classes and not merged into them, so a bundle that
renders the palette carries no `tailwind-merge`. To replace one of the trigger's own utilities,
such as its width, mark the replacement important: `class="w-80!"`.

While an input method is still composing a word, the results stay those of the text from before
and no `search` is asked; they follow once the word is finished. Enter and Escape pressed to
confirm or cancel the word neither pick a result nor close the dialog.

It takes its results one of two ways, never both:

- `options`: the palette filters the list itself as the reader types. Its default `filter` is
  `matchOptions(options, query, limit)`, built on `matchEntry` from
  `@spy4x/platform/universal/text`. It ignores case, accents and word order, and each query word
  only has to start a word of the label or of one of the option's `aliases`. A word of four letters
  or more may carry one typo, and a query typed in the other keyboard layout (ЙЦУКЕН and QWERTY) or
  the other alphabet (Cyrillic and Latin) is read too: "combobx" finds Combobox, "ещфые" finds
  Toast. Options whose `detail` alone holds the query come last. Pass `filter` to rank
  differently; `rankOptions(options, query, limit)` is the plain substring ranking the palette used
  before. Both return 50 options unless `limit` says otherwise. With no `filter`, or with one of
  these two passed itself, the palette lists the first 50 matches, submenus included, and when there
  are more a line under the list says so, `showingSome(shown, total)`: "Showing 50 of 120. Type to
  narrow." Any other `filter`, a wrapper around these two included, lists what it returns with no
  such line, since the palette cannot know what it left out. A `search` answer has no line either.
- `search(query, signal)`: the palette calls it with the empty query when it opens and then after
  each pause in typing (`debounce`, 200 ms by default). A newer query or a close aborts `signal`,
  and the stale answer is ignored even when the function does not listen to it. While a call runs
  the previous results stay listed, so the list does not blink on every keystroke; once the reader
  has waited 300 ms, "Searching…" shows beside the field (on a phone, on the field's lower edge, so
  the field keeps its width; in the list, when it is empty) and is announced; the rows neither move
  nor fade. Enter pressed while a call runs waits for its answer and picks the first row it lists,
  never a row of the previous query; until then the arrow keys, Home, End, PageUp and PageDown do
  nothing. A rejection says the search failed.
- `search(query, signal, show)`: `show(options)` lists an early answer for the same query at once,
  such as the commands that match, before the server's results arrive; the promise's answer then
  replaces it. A later answer for the same query keeps the highlighted option, found by its `id`,
  and falls back to the first row only when that option is gone; a new query starts on the first
  row. Once an early answer is listed, Enter picks the highlighted row at once, while "Searching…"
  may still show for the rest. A `show` after the promise settled, or from a stale call, is
  ignored, and a rejection keeps the early rows, with the error beside the field (on a phone, on its lower edge). The palette does not read ">" in
  this mode: listing only the commands for it is `search`'s job. The "> for commands" hint shows on
  the empty query whenever the listed answer holds an option with `run`, except while "Searching…" or the error shows beside the field.
- `searchKey`: when the data `search` reads changes, such as a group that loads after the palette
  opened, change `searchKey`. While the palette is open it calls `search` again at once for the
  top-level query, with no debounce. When the rows already listed answer that query, they count as
  an early answer: the highlighted option is kept by its `id` and Enter picks from them. Rows of an
  earlier query still waiting for its answer do not, as after any keystroke. A change while it is
  closed does nothing, since opening searches anyway.

An option is `{ id, label, detail?, hint?, group?, aliases? }`, and `onSelect` receives the same
object, so it can carry whatever the app needs, such as an `href`. Every result row carries how the
query matched it in `data-match`, whichever filter or `search` listed it: `exact`, `prefix`,
`words`, `alias`, `layout`, `translit`, `typo`, or `detail` when only the `detail` holds the query
(`CommandPaletteMatchKind`). `showMatch` also says it in words beside the result, such as "Typo
fixed" or "Other keyboard layout"; `defaultCommandPaletteMatchLabels` holds them and `matchLabels`
overrides them. `matchOption(query, option)` is that kind for one option. The characters of a
label the query matched are underlined in bold, in a `<mark>` that keeps the row's colour, unless
an alias matched. When the first listed result matched only once the query was read in the other
keyboard layout or with a typo fixed, a muted line above the list says how it was read:
`showingResultsFor(query)`, "Showing results for “госуслу”" for "ujcecke". Both follow `matchEntry`
on the listed options, so a custom `filter` or `search` gets them too. Options with a `group` are listed under a
heading per group; `groupOptions(options)` is that grouping on its own: the unheaded options first,
then each group in the order it first appears. `defaultCommandPaletteLabels` holds the English
words, which `labels` overrides one by one.

An option can be a command. `run` is called on Enter or a click in place of `onSelect`, after the
palette closes. With `keepOpen` the palette stays open instead: re-render with the option's new
`state` and its badge changes in place, and the status region says `stateChanged(label, state)`
("Theme: Dark") once the state has really changed. The list is filtered again on that render; the
default filter never reads `state`, so the order and the highlighted row stay put, while a custom
`filter` that reads `state` can move them. `icon` is an icon component drawn at `size-4` before the label;
when one row of a group has one, every row of that group keeps the space. `state` is one short word
in a grey badge. `kbd` is the command's shortcut, one combination as `useHotkeys` takes it: the row
shows its keys from `sm` for a fine pointer and announces it in `aria-keyshortcuts`, and the caller
binds it. `disabledReason` keeps the row listed, dimmed and `aria-disabled`, with the reason in place
of its `detail` and no badge or keys; the arrow keys still stop on it, and Enter or a click runs
nothing, keeps the palette open and says the reason. Tab does the same on a disabled submenu or
text prompt. A row's accessible name is everything it
shows, in the order drawn: its label, detail or reason, match words, state and hint, so it matches
what a sighted reader sees. A destructive command opens its usual
confirmation, never acts at once.

A row with `children` shows a chevron, and a screen reader hears it described by
`labels.hasChildren` ("Has more options"), outside its name. A `takesText` row's text mode shows
`labels.textPlaceholder` ("Type here…") in the field; Enter with nothing typed shows and says
`labels.textNeeded` ("Type the text first."), again on each Enter, until the next keystroke, and
the row's `hint` hides once text is typed. Each ">" of `labels.commandsHint` is drawn left to right, so it never mirrors
in a right-to-left label, and the hint takes the direction of its own words.

The first enabled command whose label or one of whose `aliases` starts with the query is pinned on
top under "Best match" (`labels.bestMatch`), moved out of its own group so it is listed once: "dark"
pins a Theme command whose alias is "dark mode". A command with a `disabledReason` is skipped, so
Enter on the pinned row always runs something; when every candidate is disabled, nothing is pinned.
With `recent={{ storageKey, storage: () => localStorage }}`, the palette keeps the
last 10 top-level picks under `storageKey` and lists up to 5 of them under "Recent"
(`labels.recent`) on the empty query, newest first, skipping any id no option has now. Storage is a
port, as the library's components never reach for `localStorage` themselves; it is called when the
palette opens and on a pick, never during a render, so the palette renders on a server. Storage
that throws (blocked, full) or holds something else (over 8,192 characters, not a JSON array) only
means nothing is remembered. `clearCommandPaletteRecent(storageKey, storage)` forgets the picks:
call it on sign-out, so the next person on the device does not see them.
`addCommandPaletteRecent(storageKey, storage, id)` adds a pick made outside the palette, such as a
record opened from a list: the next open lists it first under "Recent" once an option with that id
is in the answer, an earlier copy of it moved to the front and ten kept.

Once typing pauses for 250 ms, a polite live region says how many results are listed,
`results(count)` ("5 results", "1 result"), or for a cut list the `showingSome` sentence shown under
it; no result is said by `empty`, as before. From `sm`, for
a fine pointer, a line under the list shows the keys: ↑ ↓ move, Enter open, and Ctrl+Enter (⌘Enter on
a Mac) the alternative pick, in the words of `keysMove`, `keysOpen` and `keysAlternative`. While a
disabled row is highlighted, the line shows only ↑ ↓ move. It is
hidden from screen readers, which know a listbox's keys, and left out when nothing is listed.

`onSelect` gets a second argument, `{ alternative, text? }`: `alternative` is `true` when the
reader pressed Ctrl+Enter (⌘Enter on Apple platforms), clicked with Ctrl or ⌘ held, or
middle-clicked, so a caller that opens a page can open it in a new tab. When `onSelect` moves focus,
such as to a heading on the page, focus stays there rather than going back.
`onOpenChange(open)` is called with `true` as the palette opens and `false` once it has closed.
`trigger="icon"` is the icon button at every width, for a tight spot; a tooltip below it shows its
placeholder and its first hotkey on hover and on focus, since a magnifier alone names nothing to a
sighted reader. A screen reader hears the button's name and `aria-keyshortcuts` once: the tooltip
names no group and describes nothing. A failed `search` shows its error in the danger colour, apart
from the muted "Nothing matches.". `triggerHref` makes the trigger a link to that address, drawn the same, until the
page hydrates, so a reader without JavaScript reaches a search page.

```tsx
<CommandPalette
  search={(query, signal) => fetch(`/api/search?q=${query}`, { signal }).then((r) => r.json())}
  onSelect={(option, { alternative }) => alternative ? open(option.href) : navigate(option.href)}
/>
```

## SiteSearch

`SiteSearch` is a website's search: a field-shaped button that reads the site's words, such as
"Search posts, projects, services…", with the Ctrl/⌘+K hint at the end, and the `CommandPalette`
it opens. A site supplies only its index and its commands.

- **The index.** `src` (default `/search.json`) is `JSON.stringify` of an `@spy4x/search` index
  the site builds on the server with `createIndex`; the browser only loads it with `loadIndex`.
  `fetch` is the page's own `fetch`, passed in as a port, since no component of this library talks
  to the network by itself. The payload is checked by `@spy4x/search`'s `loadIndex`, and an entry whose `href` is neither a `mailto:` address nor
  on the page's own origin (`javascript:`, `data:`, another site) is never listed.
- **Loading.** A page loads only the trigger and the hotkey listener up front. The palette's code,
  `CommandPalette` and the index code with it, loads with `import()` when the pointer reaches the
  trigger, when it takes focus, or on the first click, hotkey or key typed on it; that opening
  happens once the code has loaded, with the keys typed meanwhile in the field. While an explicit
  open waits (never on hover or focus prefetch), the trigger keeps its size and stays enabled, sets
  `aria-busy="true"`, swaps its magnifier for a spinner, and dispatches `SITE_SEARCH_BUSY_EVENT`
  (`"site-search:busy"`, exported from `@spy4x/preact-ui/site-search`) on `document` with `detail`
  set to `true`, then `false` when it opens, cancels, fails or unmounts. While waiting, printable
  keys and spaces append, `Backspace` drops the last Unicode code point (a no-op when empty),
  `Enter` (with any modifier) is swallowed without changing the query or activating the focused
  element, plain `Escape` cancels the open, and IME composition events are ignored. If the code
  fails to load, an opening goes to the search page (the `searchPage` prop, default `/search?q=`)
  with what was typed. The index is fetched as the
  palette's code loads, then kept. A failed fetch shows "Search couldn't load. Check your
  connection and type again." in the danger colour, and the next keystroke fetches again, as does
  the pointer or focus coming back onto the trigger; moving inside the open palette does not. Two
  entries with the same `href` and no `id` stay two rows. Each query lists at most ten
  entries, then the `commands` it matches; an empty query lists every command, and a query
  starting with ">" lists only the commands, as the "> for commands" hint beside the field says.
- **Opening from the page.** `openSiteSearch(query?)` opens the palette with `query` in its field
  from anywhere on the page, such as a 404 page's "Search the site" button in another island: it
  dispatches a cancelable `SITE_SEARCH_OPEN_EVENT` on `document`, which the first mounted
  `SiteSearch` takes, and opens the way a click does, replacing keys typed while the palette loads.
  Closing it gives focus back to the element that had it, such as that button. It returns `false` when no `SiteSearch` took it, and on the server.
- **Opening a result.** An entry opens with `location.assign`, or in a new tab on the palette's
  alternative (Ctrl/⌘+Enter, a Ctrl/⌘-click, a middle click). An entry that is a heading on the
  current page sets the hash and focuses the heading (`tabindex="-1"`), so the `:target` tint
  shows it; a hash that is not valid percent-encoding, such as `#100%`, names the heading as
  written. A command runs its `run`.
- **Without JavaScript.** Until the page hydrates, the trigger is a plain link to the `searchPage`
  prop, `/search?q=` (`SITE_SEARCH_PAGE`) by default, which the site serves with the
  `searchPage(index, query)` function. A site that serves its search page per language passes its
  own, such as `/de/search?q=`.
- **On the server.** Both helpers take the index the palette loads and skip the same entries it
  does. `searchPage(index, query, { labels?, suggestions? })` renders the `/search?q=` results: a
  list of links with each entry's detail or snippet, `empty(query)` ("Nothing for “query”") with
  `suggestions` under "Try instead" when nothing matches, and nothing for an empty query, so the
  page shows only its own search form. Its defaults are in `defaultSearchPageLabels`.
  `notFoundMatches(index, pathname, limit = 3)` reads a 404's path as words, each forgiving one
  typo, and returns the entries that match the most of them, never the one at that path, for the
  page's "Maybe you were looking for" block. Only the first 200 characters of a query or path, and
  eight words of a path, are searched.
- **Words.** `labels` overrides the words one by one: `empty(query)` ("Nothing for “query”") and
  `error`, whose defaults are in `defaultSiteSearchLabels`, and `placeholder` (also the trigger's
  text), `loading`, `search`, `close` and `stateChanged`, whose defaults are `CommandPalette`'s. `groupOrder` lists groups first, in its order. `trigger="icon"` is a magnifier
  for tight spots, with a tooltip that shows its name and hotkey. `hotkeys` defaults to
  `["mod+k", "/"]`: Ctrl/⌘+K comes first, so it is the hint the trigger shows. No pulsing or pop-up hints.
- **`onSearched`.** Called exactly once per palette session, when a result or command is chosen or
  the palette closes, with `{ query, results, chosenPosition, chosenKind, correction }`: the last
  query trimmed and cut to 64 characters, how many rows it listed, the chosen row's place from 1
  and whether it was a `"result"` or a `"command"`, and `"layout"` or `"typo"` when the index read
  the query corrected. The component sends nothing itself. A site that forwards it to its analytics
  says so on its privacy page, and sends no user id with it.

```tsx
<SiteSearch
  fetch={fetch}
  labels={{ placeholder: "Search posts, projects, services…" }}
  groupOrder={["Pages", "Posts"]}
  commands={[{ id: "theme", label: "Toggle theme", group: "Commands", run: toggleTheme }]}
  onSearched={(event) => umami?.track("search", event)}
/>
```

## InlineEdit

Pressing the value opens a text field in its place with the whole value selected. Enter saves,
and so does moving focus away; Escape cancels and puts the old value back. Focus returns to the
value's button when the field closes while it has focus, and stays where the user moved it when a
blur saved. Comparisons use the value the field was opened with, not the live `value` prop, so an
outside change while the field is open does not save the old text on blur or Enter; the field
closes on the new value instead. `onSave(value, opened)` receives the trimmed new text and that
opening value as its second argument, so an app can send it as the expected value; existing
one-argument callbacks keep working. While a promise returned by `onSave` runs, the field is
read-only and `aria-busy`; a rejected promise keeps the field open with the typed text, its first
opening value, and the `errorMessage` under it.

Removing the component while its field is open saves nothing, even in Chromium, which fires `blur`
on a focused field that leaves the page: the typed text is dropped. Turning `disabled` on while the
field is open cancels the edit the way Escape does, unless a save is already running. Enter and
Escape pressed while an input method is still composing a word do not save or cancel.

`inlineEditCommit(draft, value)` is the save rule on its own: the trimmed draft, or `null` when it
is empty or matches the opening value `value` once trimmed, in which case the field closes without
calling `onSave`.

## QuickAdd

One text field and an add button for putting items into a list one after another. The line is read
by `parseQuickAdd` (`@spy4x/platform/universal/quick-add`): `#tag`, `@context`, a date (`tomorrow`,
`friday`, `2026-03-14`), a time (`3pm`) and a priority (`!high`) are taken out of the title. Each
recognised part shows as a badge under the field on every keystroke. A polite live region reads the
same words out once the typing has paused for `QUICK_ADD_ANNOUNCE_PAUSE_MS` (600 ms), so a screen
reader hears "Tag work" once and not every letter of it.

Enter or the button calls `onAdd` with the parsed line, empties the field and keeps focus in it. A
line that leaves no title, such as `#work !high`, adds nothing: the `noTitle` message shows under
the field and the live region speaks it. While it shows, the field is `aria-invalid` and its
`aria-describedby` names the message before the hint, so a screen reader that comes back to the
field hears why nothing was added. Focus goes back to the field, and the next keystroke clears the
message. A blank line adds nothing and shows no message; focus still goes to the field. While
`busy`, the field is read-only, the button is off, and a send adds nothing and keeps the typed
text.

`onAdd` may return a promise, such as the request that saves the item. Until it settles the form
acts as if `busy`, so a second Enter adds nothing. Resolved, the field empties; rejected, the typed
line stays so a failed save can be tried again. Either way, focus returns to the field only when it
is still inside the form or was lost to the page body, leaving focus alone if the person moved to
another control. The rejection is caught, so no unhandled rejection is raised; show the error
message yourself.

`zone` is the IANA time zone "tomorrow" and "3pm" are read in; it defaults to the device's own.
`now` is the clock, for a test to fix. Every string is a prop with an English default: `label`
(the field's accessible name), `placeholder`, `hint`, and `labels`, which overrides any of
`defaultQuickAddLabels` (`submit`, `recognised`, `noTitle`, and one function per kind of badge:
`tag`, `context`, `due`, `priority`). `dueLabel(date, now, zone)` words the due day. The default
says "Today", "Tomorrow" or "Yesterday" for a viewer in `zone` and a short day such as `Mon 5 Jan`
otherwise, through `relativeDayLabel` of `@spy4x/time`. The time is always shown as typed, because
that is what `onAdd` receives.

```tsx
<QuickAdd
  label="New note"
  placeholder="Add a note"
  hint="Added to Inbox"
  busy={saving.value}
  onAdd={(parsed) => createNote(parsed.title, parsed.tags, parsed.due)}
/>
```

## TagInput

A text field that collects several tags. Enter or a comma adds the typed text as a tag, trimmed;
a tag the list already holds, in any case or Unicode encoding, is not added twice. Backspace in the empty field removes
the last tag. A Backspace held down clears the typed text and stops there: the key's repeats remove
no tag, and the next fresh press does. Pasting `"a, b, c"` adds `a` and `b` and leaves `c` in the field.

The suggestion list is `Combobox`'s: the same roles, states, option rows and arrow keys, with rows
44 px tall. Chosen tags are left out of it. Typing does not highlight a suggestion, so Enter adds what was typed unless an
arrow key chose a suggestion first. Escape on an open list closes it and drops the typed text, as in
`Combobox`; with no list showing, Escape leaves the text alone. Text still in the field when focus
leaves the text field outside the control or the surrounding form submits is added as a tag; blank text is discarded.
As in `Combobox`, the suggestions wait for a word an input method is still composing, and a comma
inside it adds no tag until the word is finished.

Put the visible label and the error on a `Field` around it, as with any control. `TagInput`'s own
`label` and `error` still render this major but are deprecated, and go in the next.

Each chip's remove button is named `"Remove tag <name>"` and is 44 px square, and so is the text
field's height. After a removal focus goes back to the text field. Additions, removals and refused
duplicates are announced through one polite live region rendered with the field, the same message
twice in a row included. Every string is a
prop with an English default: `placeholder`, `removeLabel`, `tagsLabel`, `suggestionsLabel`,
`addedMessage`, `removedMessage` and `duplicateMessage`.

Inside `Field`, leave `label` and `error` out: `Field` renders both, and its wiring sets the field's
`id`, `aria-describedby`, `aria-invalid` and `required`.

`required` means at least one tag. With none, the browser refuses the form's submit and shows
`requiredMessage` (`"Add at least one tag"`), and the field says `aria-required`. It is not the
native `required` attribute: that looks at the text field, which is empty whenever the tags are
chips, so it would block a form that has tags.

## RadioChips

One choice drawn as `ToggleChips` chips, on native radios: a `<fieldset>` named by its `<legend>`,
and per option a `<label>` around a visually hidden `<input type="radio">`. The checked chip takes
the pressed chip's accent fill and check from `:checked`, and the focus ring from `:focus-visible`,
so the markup works server-rendered with JavaScript off. `defaultValue` checks an option in that
markup; an island can pass `value` and `onChange` instead. An option's `id` lets page CSS read
`:has(#id:checked)`, and its `inputAttributes` (analytics `data-*`, say) go on the radio. A `hint`
sits under the legend, stays visible with `hideLegend`, and describes the group through
`aria-describedby`; `""`, `true` and `false` render none, as in `Field`.

## LanguagePicker, LanguageDialog and LanguageButton

Every language is named in itself, from `Intl.DisplayNames`, with its first letter capitalised the
way that language does it ("русский" becomes "Русский") and `lang` and `dir` on the name, so a
person who landed in a language they cannot read still finds their own.

`mode="list"` is a listbox for an app: one tab stop, on the chosen row until focus moves. The arrow
keys move focus only, wrapping at the ends and skipping disabled rows (Left and Right swap in a
right-to-left page), Home and End go to the ends, and Enter, Space or a click chooses, so walking
the list never switches the interface through every language on the way. `onSelect` gets
the tag, or `null` for the "Automatic" row that `automatic` (the device's language) adds first.
While the app loads a language, `pending` puts a spinner on its row and a live region says
"Loading …"; once `current` changes, the region says the new language's name in that language.
`unavailable` disables languages that cannot load now, with "Needs a connection" under each, and
`failed` names one that could not load under the list. Rows are at least 44 px and wrap.
If every row is disabled, Tab and dialog autofocus land on the list itself.

`mode="links"` is a `<nav>` of plain `<a href hreflang lang>` links, `href(tag)` giving each
address, with `aria-current="page"` on the current one and `aria-current="false"` on the others,
so a framework that marks links to a parent section (`/` is one of `/fr`) leaves them alone: a
website's footer, working with JavaScript off. Following a link needs a network connection.

`mode="menu"` is a `Dropdown` of the same links for a website's header. Below `sm` its panel spans
the nearest positioned ancestor 16 px in from each side, so inside a small `relative` wrapper it
shrinks to that wrapper's width less 32 px. Give the wrapper no `relative`, or make the bar itself
the positioned ancestor, as `SiteHeader`'s bar is.

`LanguageDialog` puts the list in a `Modal`. A choice applies at once and the dialog stays open in
the new language, so a wrong tap is undone with one more; Done closes it. It opens with focus on
the chosen row, which keeps focus through every switch. `AccountMenu` (`system/`) opens it from its
`language` item.

`LanguageButton` is the switch for a signed-out header: a ghost button with `IconGlobe` and the
language in use (`current`, else `automatic`) named in itself, that opens `LanguageDialog` with the
props it is given and returns focus to itself when the dialog closes. A screen reader hears the
dialog's title before the name ("Language Deutsch"); with neither `current` nor `automatic` the
title is shown instead. `buttonDataE2E` names the button for tests; `dataE2E` stays the dialog's.

## ThemePreview

A Dark / Light `RadioChips` pair, dark by default, over a frame whose children are a slot. The app
imports `@spy4x/preact-theme`'s `theme-preview.css`, which declares the checked palette's tokens on
the frame alone through `:has()`, so it switches with JavaScript off and the page around it keeps
its own palette. The preset's `dark` variant follows the frame too, so everything inside it, `dark:`
utilities included, is drawn in the frame's palette. More in the theme README, "Theme preview".
`inputAttributes` adds attributes to each radio by its value, such as an analytics event:
`{ light: { "data-umami-event": "theme-light" } }`; the radio's own `data-preview-theme` wins over
one of the same name.

## ToggleChips

Each chip is a `button` with `aria-pressed`, inside a `role="group"` named by `ariaLabel`. A
pressed chip is a filled badge in `tone`, an unpressed one a grey outlined badge. An option with
its own `color` (`#rrggbb`, such as a tag's) is filled with it when pressed, in black or white text,
and shows it as a dot before its text when not. The unpressed dot, and a pressed chip of a light
colour (black text), are edged with the strong border, so a light colour shows on a light surface.
In `mode="single"`,
pressing another chip moves the selection and pressing the pressed chip clears it to `null`.

A pressed chip's check lies over its top end corner and takes no width, and a coloured chip keeps
its dot when pressed, drawn in the text colour, so pressing a chip moves no chip of the row. On a
phone every chip is at least 44 px square with 8 px side padding and 4 px between chips, so seven
weekday chips ("Mon" to "Sun") fit one 358 px row, a 390 px phone's content width; from `sm` the
padding is 12 px, 16 px at the check's end, with 8 px between chips.

`toggleChipSelection(options, selected, pressed)` is the multiple-mode press on its own: it adds or
removes `pressed` and returns the selection in the order of `options`.

`badgeClasses(tone, variant, className)` is `Badge`'s class list without the element, which is how
the chips share `Badge`'s palette. It still takes an old colour name in place of a tone.

## LinkChips

A filter a server renders, such as a blog index's topics: each chip is an `<a>`, so it works
without JavaScript. Pick `ToggleChips` instead when an island owns the filter's state.

```tsx
<LinkChips
  ariaLabel="Topics"
  countUnit={(n) => n === 1 ? " post" : " posts"}
  options={[
    { href: "/blog", label: "All", count: 24 },
    { href: "/blog/topics/ai-and-mcp", label: "AI and MCP", count: 9, current: true },
  ]}
/>
```

The row is a `<nav>` named by `ariaLabel`, the chips a list. The current chip has
`aria-current="page"`, `ToggleChips`' pressed fill and the semibold weight; every other chip has
`aria-current="false"` and the unpressed look. A `count` follows the label in tabular figures
(muted on the other chips), and `countUnit(count)` follows it as visually hidden text, so a screen
reader says "AI and MCP 9 posts". A count of `0` shows; no `count`, no number and no unit. `href`
and `label` are rendered as given.

Chips are 44 px tall below 640 px, where the row stays on one line, scrolls sideways inside itself
and fades its inline-end edge with a CSS mask (flipped in right-to-left); the page never scrolls
sideways. From 640 px the row wraps.

When hydrated, `LinkChips` wires its row through `enhanceLinkChips` so keyboard Tab onto a partly
hidden chip scrolls it clear of the fade and focus-ring padding (in both left-to-right and
right-to-left layouts), and a page whose current chip sits off screen loads with it in view without
scrolling the page. On a server-rendered page that does not hydrate `LinkChips` itself, re-export
`LinkChipsScroll` from `@spy4x/preact-ui/link-chips-scroll` as a tiny island (no inline `<script>`,
so it works under `script-src 'self'`) or call `enhanceLinkChips()`. Without JavaScript the chips
stay plain links.

## KanbanBoard

A board of columns whose cards move between and within the columns. It is controlled: `items` in,
one `onMove({ itemId, fromColumn, fromIndex, toColumn, toIndex })` out, and the board never
reorders the caller's data. `toIndex` counts the target column without the moved card, so `0` is the
top and the column's remaining length is the bottom. Within a column, cards show in the order of
`items`.

```tsx
<KanbanBoard
  columns={[{ id: "todo", title: "To do" }, { id: "done", title: "Done" }]}
  items={tasks.value}
  renderItem={(task) => task.title}
  itemLabel={(task) => task.title}
  onMove={(move) => tasks.value = moveKanbanItem(tasks.value, move)}
  onOpen={(task) => openEditor(task)}
/>
```

- **Move menu**: every card that can move (more than one column, or more than one card in its
  column) carries an always-visible Move menu button beside the card handle. It offers Move up and
  Move down within a multi-card column (disabling the first and last ends), a divider when other
  columns exist, and Move to each other column (placing the card at index `0`). Choosing an item
  clears any keyboard pick-up, calls `onMove` without firing `onOpen`, announces `labels.moved`,
  and keeps focus on the moved card's Move button. A single-column, single-card board omits the
  menu (and omits `aria-describedby` when `onOpen` is also absent).
- **Touch and mouse**: pointer events, no drag library, on the same mechanism as `SortableList`. A
  mouse drag starts once the pointer moves a few pixels. A finger rests on a card for a quarter of
  a second first, so a finger that moves at once still scrolls the page and the board; once the
  card lifts, the page stays still under it and a long press opens no browser menu. The dragged
  card follows the pointer, drawn above the page so the board never clips it, while its place
  stays dimmed; a line marks where it will land, and an empty column takes a drop.
  Near the board's left or right edge the board scrolls sideways, and near the top or bottom of the
  scrolling area the area scrolls. Released off the board, or on Escape or a touch the browser
  cancels, the card goes back. The click that ends a drag does not open the card.
- **Keyboard**: every card is a tab stop with `aria-pressed` (`"true"` while picked up or dragged,
  `"false"` at rest). Space or Enter picks it up; the arrow keys move it (Left
  and Right between columns, Up and Down within one); Space or Enter drops it, and Escape puts it
  back. Moving focus away while holding a card, with Tab or a click elsewhere, also
  puts it back. Focus stays on the card after the drop, once
  the caller's `items` show it in its new column.
- **Announcements**: a polite live region (`role="status"`, as `SortableList` uses) says when a
  card is picked up, each move, the drop and a cancel, by any input.
  `labels` overrides any of them and the visible strings (including optional `moveMenu`, `moveUp`,
  `moveDown` and `moveTo`); `itemLabel` names a card in them and is
  required, because only the caller knows what a card is called.
- The columns are a list named by `labels.board`, each column a list named by its heading; the
  board scrolls sideways when the columns do not fit, rather than squeezing them.
- **Opening a card**: pass `onOpen(item)`. A click that is not a drag opens the card, and Enter
  opens it while Space still picks it up; the instructions a card is described by say so
  (`labels.instructionsWithOpen`). Without `onOpen`, Enter picks a card up like Space, and a
  synthetic click (`detail === 0`) picks it up or drops it while a plain mouse click does nothing.
- **A move the caller refuses**: the board shows the card where `items` puts it. Focus stays on
  the dropped card until it arrives in its new column or the reader moves focus somewhere else;
  the board never pulls focus back after that.
- **Live updates**: when `columns` or `items` change under a held card, so that any card or column
  is added, removed, moved or reordered, the hold ends with no `onMove`. The card shows where
  `items` puts it and the cancel is announced; a held card that is gone is announced by nothing.
- A card's body comes from `renderItem`, inside the card's own focusable control, so keep buttons
  and links out of it. The Move menu is rendered as a sibling of that control inside the card's
  `<li>`, so no interactive element is nested inside `role="button"`.

Helpers:

- `moveKanbanItem(items, move)` applies a reported move to an array of items and returns a new
  array: the item takes `toColumn` and the `toIndex`-th place in it, and the rest keep their order.
- `nextKanbanSlot(key, from, lengths)` is the arrow-key map on its own: where a picked-up card goes
  for a key, given each column's length without it.
- `defaultKanbanLabels` holds the English strings `labels` overrides.

## SortableList

A vertical list whose items a reader reorders by dragging a handle, on a touch screen or with a
mouse, through each row's Move menu, or from the keyboard. It is controlled: `items` in, one
`onMove(from, to)` out, and the list never reorders the caller's data. `from` is the item's index
before the move and `to` its index after it.

```tsx
<SortableList
  items={tasks.value}
  renderItem={(task) => task.title}
  itemLabel={(task) => task.title}
  onMove={(from, to) => {
    const next = [...tasks.value]
    next.splice(to, 0, ...next.splice(from, 1))
    tasks.value = next
  }}
/>
```

- **Touch and mouse**: pointer events, no drag library. A drag starts only on an item's handle,
  the one element with `touch-action: none`, so a finger anywhere else on the list scrolls the page
  as usual. While an item is held, it follows the pointer and the other rows slide out of its way;
  near the top or bottom of the scrolling area (the nearest scrolling ancestor, or the page) the
  area scrolls. Escape, or a touch the browser cancels, puts the item back. A long press on a
  handle opens no browser menu.
- **Move menu**: lists with two or more items show an always-visible Move menu (`Move up` and
  `Move down`, with boundary moves disabled) for single-pointer reordering without dragging. Focus
  stays on the row's Move trigger after a reorder or Escape.
- **Keyboard**: each handle is a button and a tab stop. Space or Enter picks the item up, the arrow
  keys move it, Space or Enter drops it, and Escape puts it back. Moving focus away while holding
  an item, with Tab or a click elsewhere, also puts it back. Focus stays on the handle after a
  drop or a cancel, by any input. A held handle has `aria-pressed="true"`.
- **Screen readers**: a reader's default reading mode may keep the arrow keys for itself, so they
  never reach the page. Pressing the handle there (a click with no pointer) picks the item up and
  pressing it again drops it; the reader then needs its focus or forms mode for the arrows to move
  the item.
- **Announcements**: a polite live region says when an item is picked up, each new position, the
  drop and a cancel. Each handle is named `Reorder <item>` and is a 44 px target. `labels`
  overrides any of these strings (including `moveMenu`, `moveUp` and `moveDown`); `itemLabel` names
  an item in them and is required, because only the caller knows what an item is called.
- `renderItem` draws the body beside the handle, so it may hold its own buttons and links.
- A held item is put back when the caller changes the list's order or membership mid-move.

Helpers, exported for a caller that builds its own drag surface on the same rules:

- `sortableTarget(boxes, from, center)` is the drop rule: the index a held item takes from where
  its middle is, given every row's `{ top, height }` measured at pick-up.
- `sortableOffsets(boxes, from, to)` is the layout rule: how far each row shifts while the item at
  `from` is shown at `to`.
- `edgeScrollStep(y, top, bottom)` is the edge auto-scroll speed for one animation frame.
- `defaultSortableListLabels` holds the English strings `labels` overrides.

## ThemeToggle

One icon button for the theme preference, on the app's own `createThemeStore()`: the app creates
the store, calls `attach()` in an effect, and hands it over. The prop is typed by shape,
`ThemeToggleStore` (`preference`, `actual`, `cycle()`), because this package imports no store; a
`createThemeStore()` result fits it as it is. A click calls `cycle()`, so the order
is the store's: auto, then the opposite of the device, then the device's own theme, then auto again
(a dark device goes auto → light → dark → auto). The icon shows the preference — `IconThemeAuto`,
`IconSun` or `IconMoon` — and the accessible name says it, with the device's theme while on auto:
"Theme: auto (dark)". Three states are more than `aria-pressed` can carry, so the name changes
instead.

The click back to auto often changes nothing on screen, so it shows an "Auto mode" hint under the
button for `hintForMs` (2000 by default). The hint is the text of a polite live region rendered from
the start, because a region inserted together with its text is often not announced. It sits out of
the flow and takes no pointer events, so nothing moves and the button keeps focus. A click away from
auto while the hint is up hides it at once, and the next switch to auto shows it again with a fresh
timer. The hint sits under the button with their end edges aligned; when that would put it past
either edge of the viewport, as with a button at the start of a row on a phone, it slides sideways
to stay 8 px inside.

`defaultThemeToggleLabels` holds the English words: the four accessible names (`autoLight`,
`autoDark`, `light`, `dark`) and the hint. Pass any of them in `labels` to replace them.

```tsx
const theme = createThemeStore()
useEffect(() => theme.attach(), [])

<ThemeToggle store={theme} labels={{ hint: "Automatisch" }} />
```

## ErrorBoundary, ErrorState or a danger Notice

Three components show that something failed. Pick by who expected the failure and how much of the
page it takes:

- **`ErrorBoundary`** wraps a whole view or app and catches what nobody expected: a render that
  throws. It replaces the broken view with a reload screen (`role="alert"`), and hands the error to
  `onError` once, with Preact's `errorInfo`, for your reporter. The default Reload button
  loads the page again; after an `onReload` port runs, the boundary clears its error and renders
  the view again, so a port that refetches or resets state recovers it in place. It catches only in the browser:
  Preact's server renderer runs no error boundary, so a throw during a server render still throws.
- **`ErrorState`** shows an expected failure where its result would have been: the request behind a
  list or a report failed, and you have a message to say so. It renders nothing for an empty
  message, so the error value can go straight in. With `focusOnAppear` it takes focus when the
  message appears: use that for a refusal that belongs to no field, inside the dialog that asked or
  under the row it is about, so a keyboard or screen reader user lands on it.
- **`Notice` with `tone="danger"`** is a page-wide banner about a problem the reader must act on,
  with a title, a body and usually an action, such as a payment that failed. Add `urgent` when it
  appears while the reader is on the page.

```tsx
<ErrorBoundary onError={reportError} headingLevel={1} dataE2E="render-error">
  <App />
</ErrorBoundary>
```

## UnsavedGuard

`UnsavedGuard` asks before a person leaves a page with changes they have not saved. While `when` is
`true`, closing or reloading the tab gets the browser's own question (`beforeunload`), and a plain
click on an in-app link opens a `ConfirmDialog`: "Leave" calls `onDiscard` and then `navigate` with
the link's path, query and hash, and "Stay" closes the dialog. Its listeners exist only while `when`
is `true`, and go when it turns `false` or the guard unmounts.

A click is held back only when the browser would follow the link in this tab, to a page the app's
router handles: the main button, no modifier key, no `target` but `_self`, no `download`, the same
origin, an address `owns` accepts, and not a jump to a fragment of this same page (`href="#"`
counts as one). Everything else is the browser's. A same-origin link `owns` rejects, such as a
server-rendered page, is left to the browser, which asks through `beforeunload`.

The guard listens in the capture phase on `document`, so it decides before the link's own click
handler, or any ancestor's, has run. The only earlier cancellation it sees is a capture listener on
`window`, and a link it holds back never reaches its own handler. Mark an in-page action link
`data-unsaved-ok`, such as "Load the latest version" inside the form itself, and it is never held
back.

```tsx
<UnsavedGuard
  when={draft.value !== saved.value}
  navigate={(href) => setLocation(href)}
  owns={(url) => /^\/(notes|groups)(\/|$)/.test(url.pathname)}
  onDiscard={() => draft.value = saved.value}
/>
```

### Back and Forward

The browser's Back and Forward buttons, and `history.back()`, `forward()` and `go()`, get the same
dialog, with no prop and no wiring. The guard does not cancel the step; it puts the address back.
When a step inside the app would leave the page (the path or the query changes), the guard at once
adds a history entry with the page's own address and state on top of the entry the person went to. The app's router looks at
the address after that and finds the form's page, so the form stays mounted with its text. "Leave"
calls `onDiscard` and steps back from the new entry, which is where the person was going, however
many entries away and in either direction. "Stay" closes the dialog. `navigate` and `owns` play no
part in this. Cancelling the step, with the Navigation API's `navigate` event, is the other design
and is not built here.

What it cannot do:

- After "Stay" the form is on the new entry. The entries that were ahead of the one the person
  went to are gone, and that one is now one step back. After a Forward, that is the page that was
  ahead: Back reaches it.
- It needs the Navigation API (`window.navigation`), whose `currententrychange` event comes before
  the router's `popstate`. In a browser without it (Safari before 26.2, Firefox before 147), Back
  and Forward leave at once and the changes are lost.
- After "Stay" chosen with Escape, the toolbar's Back pressed again before any click in the page
  skips, in Chromium, every entry of the app, the guard's included, and goes to the page the tab
  showed before the app: only the browser's own `beforeunload` question asks then. After a click
  on "Stay", the second Back is held and asked again. Cancelling the step with the `navigate` event
  would not help: in a test page, Chromium sent that second Back as not cancelable, so it could not
  be stopped.
- On Chrome for Android (tried in Chrome 145), the system Back does not close the dialog. Pressed
  while the dialog is open, even right after a tap in the page, it skips every entry of the app in
  the same way, so only the browser's own `beforeunload` question asks: "Cancel" there keeps the
  dialog and the changes. Tapping "Stay" and then pressing Back holds the step and asks again.
- Two forms with changes on one page must share one `leaveGuard`: then one dialog asks for both.
  Without it each guard holds the step on its own, and "Leave" in the first dialog is asked again
  by the second.
- A step to another document (another site, a server-rendered page, the page the tab showed before
  the app) unloads this one, so it gets the browser's own question through `beforeunload`, not the
  dialog.
- A step that changes only the fragment is not held, as a link to a fragment of the same page is
  not. A router that keeps its route in the fragment gets no question on Back.

### Navigation started from code

A sidebar button or a keyboard shortcut changes the route from code, so there is no link click to
hold back. Create one `LeaveGuard` for the app, give it to the guard as `leaveGuard`, and send
those navigations through it:

```tsx
// leave-guard.ts, once for the app
export const leaveGuard = createLeaveGuard()

// the page with the form
<UnsavedGuard when={dirty} navigate={setLocation} owns={owns} leaveGuard={leaveGuard} />

// a sidebar button, a shortcut, a redirect
leaveGuard.navigate(() => setLocation("/lists"))
```

While `when` is `true`, `leaveGuard.navigate(go)` opens the same dialog as a link click: "Leave"
calls `onDiscard` and then `go`, and "Stay" drops `go` and gives the focus back to the element that
had it when the dialog opened: the button that was pressed, or the field a shortcut was typed in.
While `when` is `false`, or with no `UnsavedGuard` on the page, `go` runs at once. A second call
while the dialog is open replaces the first `go`; there is never a second dialog, and "Leave" runs
only the newest. The guard knows no router: `go` is the app's own navigation, whatever it takes.

If the changes are saved while the dialog is open, so `when` turns `false` behind it, the dialog
closes and the navigation it was asking about runs: the link that was clicked is followed, `go` is
called, or the Back or Forward step is taken. `onDiscard` is not called, because nothing is
discarded. With two forms that share a `LeaveGuard`, that happens when the last of them is saved.
A guard that unmounts while `when` is still `true` drops the navigation instead.

One page with two dirty forms that share a `LeaveGuard` still shows one dialog: the `UnsavedGuard`
that became dirty first draws it, and "Leave" calls every dirty guard's `onDiscard` before
navigating.

## OnboardingChecklist

A card of first steps for a new user. The app owns every fact: each step's `done` comes from the
app's own data, and Dismiss is the `onDismiss` port, which the app persists wherever it likes. The
checklist stores nothing.

```tsx
<OnboardingChecklist
  steps={[
    { id: "profile", title: "Fill in your profile", done: user.hasProfile },
    {
      id: "project",
      title: "Create a project",
      done: projects.length > 0,
      action: { label: "Create a project", href: "/projects/new", navigate },
    },
    {
      id: "invite",
      title: "Invite a teammate",
      done: members.length > 1,
      action: { label: "Invite a teammate", onClick: openInvite },
    },
  ]}
  onDismiss={() => settings.hideOnboarding()}
/>
```

An empty `steps` list renders nothing, so a list the app is still loading never shows the finished
state.

The first step that is not done is the next one: it carries `aria-current="step"`, its ring holds a
dot, and its action is the card's one primary control, in the footer. While consecutive actions are
buttons that control is the same element, so when a press completes a step in place, focus stays on
it and it offers the next step. When the control changes element (a button, then a link), focus
moves to the new one; when the footer goes away (the next step has no action), focus moves to the
card's heading. Neither happens once the user has moved focus elsewhere or clicked away. A step
whose button opens a dialog should close that dialog before it marks the step done: the dialog
returns focus to the control that opened it, and once the step is done that control may have
become a link or gone, so focus falls to the page. Once every step is done the control becomes
Finish, which calls `onDismiss`, and a status region announces `completeMessage`. After `onDismiss`
the app stops rendering the card and moves focus somewhere sensible, since the control that had it
is gone.

To move focus to the card itself, such as when a tour ends or the card comes back, pass a
`headingRef` and call `headingRef.current?.focus()`: the checklist points the ref at its heading,
which can take focus.

## Tour and Coachmark

`Coachmark` is one hint beside one control; `Tour` walks a list of them with the step count, Skip,
Back and Next (Done on the last step). The app owns `open` and `index`, so it can also move the
tour on when the user does what a step asks, and it decides whether a finished tour shows again.

```tsx
<Tour
  steps={[
    { id: "search", target: "#search", title: "Search everything", body: "Find anything." },
    { id: "new", target: newButton, title: "Start a project", placement: "right" },
  ]}
  open={open.value}
  index={index.value}
  onIndexChange={(next) => index.value = next}
  onClose={() => open.value = false}
/>
```

The surface is a `popover="manual"` element in the top layer. It sits beside its target, centred on
it, and flips to the opposite side when the asked one has no room; only that one other side is
tried. The whole of it stays inside the window with an 8 px gutter: beside a target near an edge or
a corner it shifts along the target instead of running past the edge, and when neither side has room
it moves over the target. Its place is measured in script on every animation frame while it is
shown, the same way in every browser, so it follows a scroll, a resize, a target that moves and a
step whose text grows; on a fast scroll it can trail its target by a frame. Below 640 px wide, and
when the target is missing or cannot be shown, the step is a sheet along the bottom edge, and a
missing target logs a warning. A selector that matches several elements prefers an exposed match,
one inside the window that is not covered or clipped out of sight. With none exposed, it keeps a
visible match to scroll to. So a control the page draws twice, in a rail on a wide screen and a tab
bar on a narrow one, is found where it shows; an element with no box or under `visibility: hidden`
is not visible. While a step is shown its target has an outline and `aria-describedby` pointing at
the step's text; each goes back to what it was afterwards. If the target disappears or becomes
hidden, the outline and description move to another visible match, even if it appears later. If
another element covers the target or a container clips it completely, they move to an exposed
match, if there is one. Go to checks
again before activating the control and stays disabled while that control is disabled. If Go to
disappears while focused, focus moves to the heading. A returning target leaves focus in place.

It is not modal: Tab is not trapped and the page stays usable. Opening focuses the heading, and so
does every new step. `Tour` passes the step's unique id as `stepId` so two steps can share the same
heading and target. The last control, Go to, focuses the target and clicks it, so a link is
followed and a button opens what it opens, then asks to close with `"goto"`. Escape asks to close,
unless a modal dialog is open or the key came from inside a dialog, so Escape in a `Modal` the step
opened closes only that dialog. On close, focus returns to where it was when the tour opened,
unless the user has already moved it somewhere else; after Go to it stays where the click put it. The step's dialog is described by
its text and, in `Tour`, its step count, so a screen reader announces both.

The step is a `role="dialog"`, so while focus is inside it the page's `useHotkeys` bindings do not
fire unless a binding sets `inDialogs`. They fire again once focus leaves the step: Tab moves on to
the page, and Go to closes the step.

Each step scrolls its target into view if it is off-screen or fully covered, for example by a
sticky header. If a smooth scroll is already running when the step opens, it checks again when
the glide ends. Any wheel, touch, pointer or key input disarms that re-check, as do four idle
frames. Scrolling the target off-screen afterwards leaves the step as a sheet.

## Billing

`PricingTable`, `PlanCard` and `UpgradePrompt` take everything as props and fetch nothing, so they
work with any provider. `SubscriptionStatus` has the same six members and numbers as
`SubscriptionStatus` in `@spy4x/billing` (spy4x/ts-libs), from `Trialing` as 1 to `Paused` as 6,
and `BillingInterval`'s `Month` and `Year` match its `BillingPeriod`'s `Monthly` and `Yearly`.
`status` and `interval` also take the plain numbers, so an app passes a same-valued enum of its
own, or that package's, without a cast. Amounts are integers
in the currency's smallest unit, formatted with `formatMoney` from `@spy4x/platform`. A whole price
prints without cents ("€9", not "€9.00"); any other keeps them ("€9.99"). An amount that is not
a safe integer (`12.5`, `NaN`) throws during render, with an error that names the plan.

`PricingTable` lists each price as its own plan: a plan sold monthly and yearly is two entries with
two IDs, and a plan with no `interval` (a free plan) shows under both. Every "Choose" is a
`<form method="post">` that carries the plan's ID in a hidden `planId` field, so a choice works
before any script runs; `onChoose` takes the submit over once one does. When the plans have both
intervals, a monthly/yearly toggle sits above them. It is a pair of native radio buttons, so Tab
reaches it and the arrow keys move it, and a CSS `:has(:checked)` rule hides the other interval's
plans, so it works with no script too. The checked option shows a check icon and bolder text, so
the choice does not rest on its fill. The highlighted plan is raised and labelled "Most popular" in
words, right after its heading. A plan with a `unit` (`"member"`, in the caller's language) says
what one price buys: "€9 per member / month" in place of "€9 per month".

`PlanCard` shows the current plan, its status in words, and a date line chosen by status ("Renews
on", "Ends on", "Trial ends on", "Ended on"). A past-due or incomplete plan shows a warning sentence
beside a warning icon, so the state does not rest on colour. A paused plan shows "Paused" in its
pill and no warning. "Manage billing" is a form that posts to `manageAction`, the app's route that
opens the provider's portal, until `onSubmit` takes it over once a script runs. The date is shown in UTC unless
`timeZone` says otherwise, so the server and the browser print the same day.

On a `highlighted` card, `showRecommendation` adds “Recommended” under the plan name.
Translate it with `labels.recommendation`. For a real offer, `compare` strikes out the other amount
after `price` and `priceNote`. Set `compare.showLabel` to display the spoken label before each
struck amount. The same option is available as `showLabel` on `StruckPrice`. The comparison’s `note`
says whether that amount was charged before or applies once the offer ends. With `secondPrice`,
the note sits under both options, so name the one it describes, such as "The monthly plan renews
at $4 a month." A price outside the card, such as a line on a settings screen, strikes its regular
amount with `StruckPrice` and says in a visible line of its own what that amount is.

Both forms are `EnhancedForm`s. While the app is still working on a submit (opening checkout or the
portal), it passes `pending`: the form is disabled, its button shows a spinner, and a second submit
is refused, with or without a script. While a promise returned from `onChoose` or `onSubmit` is
outstanding, the form refuses another submit too, though it stays enabled. A screen reader hears
the `pending` label ("Setting up your plan…" in `PricingTable`, "One moment…" in `PlanCard`) from
the form the visitor submitted. A callback that returns
at once leaves focus on the button the visitor pressed, and when `pending` ends, focus the wait had
parked on the form goes back to its button.

A callback that throws or rejects is not swallowed: the error goes to the global `reportError`, so
it reaches the console and the app's `error` listener, and the form shows and announces the `failed`
label ("Something went wrong. Try again.") under its button until the next submit. In
`PricingTable`, only the latest choice can show a failure. It names the plan and billing period,
if any, and describes that plan's Choose button. While the billing switch hides the plan, the
message appears below the switch instead. Choosing any plan clears it.

The app owns `pending`, so the app clears it when the browser restores the page from its
back/forward cache. Otherwise a visitor who comes Back from checkout finds every "Choose" still
waiting:

```ts
addEventListener("pageshow", (event) => {
  if (event.persisted) checkoutPending.value = false
})
```

`UpgradePrompt` is a short message and a link, in place of a feature the plan does not include.

Each component's English words are in `defaultPricingTableLabels`, `defaultPlanCardLabels` and
`defaultUpgradePromptLabels`; pass any of them in `labels` to replace them. The per-interval and
per-status words (`intervals`, `per`, `status`) merge key by key over the English ones, so a caller
may pass one word alone, and a status with no word shows no pill rather than an empty one. A
plan's per-unit text comes from `perUnit`, a function of the unit and the interval, so a
translation can order the words its own way; it replaces `per` for that plan. Each
"Choose" button's accessible name is `choose` and the plan's name unless `chooseName` says
otherwise, for a language that orders them differently. The date lines are functions of the
formatted date, so a translation can put the date where its language needs it.

```tsx
<PricingTable
  plans={plans}
  action="/billing/checkout"
  onChoose={(plan) => checkout(plan.id)}
  pending={checkoutPending}
/>
<PlanCard
  planName="Pro"
  status={SubscriptionStatus.PastDue}
  periodEnd={subscription.currentPeriodEnd}
  manageAction="/billing/portal"
  pending={portalPending}
/>
<UpgradePrompt href="/pricing" labels={{ message: "Exports come with the Pro plan." }} />
```

## Helpers

The pure functions and constants behind the components, each importable from the component's own
subpath; most are exported from the package root too. Most exist so a rule can be unit-tested
without a browser; the ones a caller has a use for say when. A line that says a helper is exported
for the package's own components and tests means exactly that: nothing outside this package should
build on it.

### AttachmentList (`./attachment-list`)

- `attachmentAnnouncement(previous, items, words)` builds the polite status message after a render
  changes `items`: newly failed files (including newly added failed ones) and existing files that
  finished and became `"ready"`, `""` when a failed file clears without another announcement, or
  `null` to leave the existing text untouched across progress ticks.
- `attachmentImages(items)` lists the files an `AttachmentList`'s lightbox shows, in order: the
  ready images with a `src`, each named by its file name. Use it to open the lightbox at the same
  position from a control of your own.
- `ATTACHMENT_LIST_LABELS` holds the list's English words; spread it to override a few.

### Avatar (`./avatar`)

- `avatarFace({ src, failed, name })` picks which face an `Avatar` shows: `"image"` while `src` is
  set and has not failed, else `"initials"` when `name` yields one, else `"icon"`. Use it to match
  the same fallback chain in markup of your own.
- `groupSplit(total, max)` splits a member count into `{ visible, overflow }`: how many avatars an
  `AvatarGroup` draws and how many it counts behind its `+N` chip. The two always add up to the
  total, and a negative or non-finite argument counts as `0`.
- `groupLabel(label, total)` is an `AvatarGroup`'s accessible name, `"<label> (<total>)"`, with
  `"Avatars"` standing in for a blank label.
- `failedAfterSrcChange(previous, current, failed)` is exported for the package's own components and
  tests: it keeps an avatar's "image failed" flag only while `src` stays the same URL.

### Billing (`./billing`)

- `BillingInterval` (`Month`, `Year`) is how often a plan bills.
- `SubscriptionStatus` (`Trialing`, `Active`, `PastDue`, `Canceled`, `Incomplete`, `Paused`) is where a
  subscription stands, numbered from 1.
- `BillingIntervalValue` and `SubscriptionStatusValue` are the types `interval` and `status` take:
  the enum or its plain numbers, so another package's same-valued enum passes without a cast.
- `defaultPricingTableLabels`, `defaultPlanCardLabels` and `defaultUpgradePromptLabels` are the
  English words of each component; a translation replaces any of them through `labels`.

### ComparisonTable (`./comparison-table`)

- `defaultComparisonTableLabels` holds the English words of a `ComparisonTable`: the three value
  labels and what each means in the legend, the column and "Ours" words, the method and fit terms
  and the "Checked on" sentence. A translation replaces any of them through `labels`.
- `ComparisonSource` is a row's optional `source`: `{ label, href }`, the page its facts were
  checked against. It is linked under the capability and its note, underlined, in the same tab;
  `label` is the link's whole text, so name whose page it is and when it was read. A row without
  one renders as before.

### ConfirmDialog (`./confirm-dialog`)

- `labelOr(label, fallback)` returns the trimmed label, or `fallback` when the label is missing or
  blank. It is how `ConfirmDialog` resolves its button labels, and a host app can resolve its own
  translated strings the same way.
- `CONFIRM_LABEL` (`"Confirm"`) and `CANCEL_LABEL` (`"Cancel"`) are the English defaults for the
  confirming and cancelling actions. The cross in the corner is named by `closeLabel` (`"Close"`),
  never by the cancel label, so no two buttons of the dialog share a name; it is left out when a
  footer button already has that name.
- `confirmVariant(tone)` maps a dialog's tone to its confirm button's variant: `"danger"` for a
  destructive decision, `"primary"` otherwise. Use it to give the button that opens the dialog the
  same variant.
- `hasQuestion(body)` is exported for the package's own components and tests: it decides whether the
  dialog's body has content to point `aria-describedby` at, looking through lists and fragments
  (including precompiled JSX fragments) for anything that renders.

### Modal (`./modal`)

The title row and the button row are a `<header>` and a `<footer>` with `role="none"`: a `Modal`
opened from a page's `<header>` (`LanguageButton`, an account button) sits inside that banner, and a
landmark there would be a nested banner or contentinfo (axe's `landmark-banner-is-top-level`).

- `backdropDismissesByDefault` is `true`: a click on the backdrop dismisses a `Modal` whose
  `closeOnBackdrop` is left out.
- From the package root (`@spy4x/preact-ui`), not `./modal`: `clientWidthWithoutScrollbar(host)`,
  `scrollLockPadding(before, locked)` and `applyScrollLock(document, padding, lockBody?)` are the
  scroll lock in three steps: measure the layout width with the scrollbar hidden, turn the two
  widths into the right padding that keeps the page from shifting, then lock scrolling and get back
  a `release()` that restores the previous inline styles. `body`'s own `overflow` is locked only
  when `body` is the scrolling element (or there is none) or `lockBody` is `true` for a body that
  scrolls itself. Use them to lock some other document behind an overlay of your own.
- `acquireScrollLock()` holds the page's scroll lock that `Modal` and `CommandPalette` share and
  returns a `release()`. It counts its holders: the first locks the page, unless an app's own class
  or style already does, and the last to release restores the page's styles, in whatever order the
  overlays close. Call it when an overlay of your own opens on the page, and release it when that
  overlay closes. Releasing one holder twice counts once.
- The decision helpers behind `Modal` and `Lightbox` (the backdrop hit-test, which event carries
  Escape on a platform, whether a `document` Escape targets the modal, scrolling-body attributes,
  Tab wrapping inside an open dialog, where focus goes back to on close, the title's id) live in
  `ui/modal-internals.ts`, which is not an entry point: they change without a major.

### Combobox (`./combobox`)

- `fold(value)` folds text for searching: accents are removed and the text is lower-cased, so
  `"São"` and `"sao"` fold alike, whatever the host locale. It is `fold` from
  `@spy4x/platform/universal/text`, re-exported: marks after Latin, Greek and Cyrillic letters go,
  while vowel signs in Devanagari, Thai and similar scripts stay, so `"का"` does not find `"कि"`.
  Hangul syllables and kana compare as whole composed characters, so a half-typed syllable such as
  `"하"` does not find `"한국"`, and `"か"` does not find `"が"`.
- `matchesQuery(item, query, getLabel)` answers whether an item's folded text contains the folded,
  trimmed query; an empty query matches everything. `filterItems(items, query, getLabel)` keeps the
  matching items in their original order. Use them to filter a list the way `Combobox` does.
- `defaultGetLabel(item)` is `String(item)`, the text rule `Combobox` uses when no `getLabel` is
  given; a `getLabel` of your own can fall back to it.
- `nextComboboxState(state, key, count, isDisabled?)` says what that key does to the highlight
  and the open state, wrapping at both ends and skipping each index `isDisabled` marks, and
  `comboboxKeyAction(key, state, count, isDisabled?)` adds whether to call `preventDefault()` and
  which option `Enter` selects, never a disabled one. Together they are the whole keyboard
  table, for a search field that should behave like a `Combobox`; `CommandPalette` uses them. The
  key is a `ComboboxKey`: the event's `key`, with `"Alt+"` in front for Alt with an arrow.
- `listboxContent`, `activeDescendant`, `comboboxListboxId` and `comboboxOptionId` are exported for
  the package's own components and tests: the empty message and the ids the ARIA attributes point
  at. Where the highlight starts, when a focus change closes the popup, which prop names the input
  and which key an event is live in `ui/combobox-internals.ts`, which is not an entry point.

### Data attributes (`./data-attributes`)

- `dataAttributes(props)` picks the `data-*` keys out of an object, such as a component's props, so
  a component spreads a caller's analytics or test hooks onto its root and nothing else. `Badge`,
  `FeatureCard`, `PricingTable`, `SiteHeader` and `SiteFooter` use it.

### DataTable (`./data-table`)

- `dataTableAnnouncement(total, page, pageCount, words)` formats the polite status message for a
  `DataTable` after its rows or page change: `words.noResults` when `total <= 0`,
  `words.pageRowCount(total, page, pageCount)` when paged across multiple pages, else
  `words.rowCount(total)`.

### DateRangePicker (`./date-range`)

Import the date and time range helpers and types from `@spy4x/time/date-range`.
Their re-exports from `@spy4x/preact-ui` and `@spy4x/preact-ui/date-range` are deprecated
and will be removed in the next major release.

- `dateRangePresets` lists every date preset in its presentation order: the single days and rolling
  day counts (`"today"` to `"last-90-days"`), then `"last-12-months"`, then the calendar periods
  (`"this-week"` to `"last-year"`), then `"custom"`. `timeRangePresets` lists the two time presets,
  `"last-hour"` then `"last-24-hours"`. They carry no labels: build a picker's option list from them
  and word each option yourself.
- `rangeForPreset` and `presetForRange` take `firstWeekday` (1 Monday to 7 Sunday, default 1) for
  the two week presets; pass the same one to both, and to `DateRangePicker`, so a Sunday-start week
  the picker applied is still recognised as "This week".

### Dropdown (`./dropdown`)

- `nextMenuIndex(key, current, count)` is the menu's arrow-key map: the index focus moves to for
  `ArrowDown`, `ArrowUp`, `Home` or `End`, wrapping at both ends, or `undefined` for any other key
  and for an empty menu.

### EnhancedForm (`./enhanced-form`)

- `enhancedFormMessage(status, labels)` is exported for the package's own components and tests: the
  live region's text for each status, and `""` while idle.

### Field (`./field`)

- `labelTarget(labelFor, id)` is exported for the package's own components and tests: the `for`
  value of a `Field`'s label, and it throws on a `labelFor` that is neither a boolean nor a
  non-empty id.

### FileInput (`./file-input`)

- `matchesAccept(file, accept)` answers whether a file matches an `accept` list of extensions
  (`.png`), MIME types (`image/png`) and MIME wildcards (`image/*`), ignoring case; an empty list
  matches everything. Use it to check a dropped file the way the browser's chooser would.
- Which offered files a `FileInput` keeps, and the English defaults of its message labels, live in
  `ui/file-input-internals.ts`, which is not an entry point.

### FilterBar (`./filter-bar`)

- `nextToClear(filters, toggles, last?, dateRange?)` is exported for the package's own components
  and tests: the control the default "Clear filters" clears next, the first menu with a value, in
  order, then a set date range, then the first pressed toggle, or `null` when nothing is on or when
  `last` is still on.

### I18n (`./i18n`)

- `ENGLISH` is the translator every component reads without an `I18nContext` provider. It knows
  no key, so each component shows the English written in its own code, and an island bundles only
  its own words.
- `useT()` returns the nearest `I18nContext` translator, for an app's own screens
  (`useT().t("notes.empty")`); called outside a render it returns `ENGLISH`.
- `useLabels(name, defaults, labels?, params?)` is how a component reads its words: each field of
  `defaults` from `labels`, else from the catalog key `<name>.<field>`, else from `defaults`.
  `params` names the arguments of a field that is a function. `labelsFrom(translator, …)` is the
  same for a given translator, outside a component.
- `translate(translator, key, english, values?)` returns one `ui` message, or `english` when the
  translator lacks the key; a component calls it for a word that is not a field of its labels.
- Each language subpath, `./i18n/de` and the rest, has one `default` export: that language's
  catalog, to pass to `createTranslator`.

### Format (`./format`)

- `FormatContext` is the Preact context holding the `Formatters` every date text reads; its value
  without a provider is `createFormatters()`, this device's region format and zone.
- `useFormat()` returns the nearest `FormatContext` value, for a component that writes a date
  itself (`useFormat().dateTime(at)`).
- `WHEN_LABELS` holds the English words `When` and `OnDay` use: `missing`, `title` and `relative`.
- `ELAPSED_LABELS` holds the words of `Elapsed`: `missing` (`-`) and `duration(milliseconds, language)`,
  the clock face `Intl.DurationFormat` writes in that language (`02:05`, `1:02:03`).

### DateTimeField (`./date-time-field`)

- `DATE_TIME_FIELD_LABELS` holds the English words of `DateTimeField`: `zone`, the line that names
  the time zone.

### ListField (`./list-field`)

- `LIST_FIELD_LABELS` holds the English words of `ListField`: `item`, `remove`, `add` and `count`.

### PostList (`./post-list`)

- `POST_LIST_LABELS` holds the English words of `PostList`: `readTime`.

### Prose (`./prose`)

- `PROSE_LABELS` holds the English words `Prose` adds: `anchor`, `table`, and the copy button's
  `copy`, `copied` and `copyFailed`.

### ProseCodeCopy (`./prose-copy`)

- `enhanceCodeCopy(root, copy)` reveals and wires every copy button `Prose` drew with `copyCode`
  inside `root` (default `document`), once each, and returns a function that hides and unwires
  them; `ProseCodeCopy` calls it on mount.

### LinkChipsScroll (`./link-chips-scroll`)

- `enhanceLinkChips(root)` wires every `LinkChips` row (`ul[data-link-chips]`) inside `root`
  (default `document`), once each, so keyboard focus (`:focus-visible`) on a partly hidden chip and
  an off-screen current chip (`aria-current="page"`) on load both scroll the row sideways clear of
  the fade and focus-ring padding without scrolling the page. Returns a function that unwires the
  rows it wired; `LinkChips` and `LinkChipsScroll` call it on mount.

### MenuEscape (`./menu-escape`)

A page that renders `Dropdown`, `LanguagePicker` with `mode="menu"` or `SiteHeader` on the server and
never hydrates them has menus that Escape does not close and that stay open, over the page, when Tab
moves past their last item. Re-export `MenuEscape` from a file in `islands/`
and render it once per page: Escape then closes the open menu that holds focus and moves focus to its
summary. Escape does nothing while focus is outside the menu, and a dialog opened over a menu closes
alone. The menu also closes when focus moves out of it, by Tab, Shift+Tab or a click on another
control, and focus stays where it went. It stays open when the person switches to another window and
while a dialog above it has focus. A hydrated menu closes on Escape and when focus leaves it by
itself. `MenuEscape` adds no arrow keys and no close on an outside press that takes no focus.

### Checklist (`./checklist`)

- `enhanceChecklist(root, { key, storage, onChange })` wires the checkboxes a server rendered inside
  `root` into a checklist whose ticks survive a reload: it restores and saves the ticked ids under
  `key` in the `storage` port (a page passes `() => localStorage`), follows other tabs through the `storage`
  event, counts per `data-checklist-section` and reports `{ checked, total, bySection, storageOk }`
  to `onChange` on start and after each change. It returns the function that unwires it, carrying
  `clear()` (returns the ids it unticked) and `restore(ids)`, enough for Clear with Undo. It never
  draws anything, so the boxes keep their native semantics.

### SectionHeading (`./section-heading`)

- `SECTION_HEADING_LABELS` holds the English words of `SectionHeading`: `anchor`.

### DocsNav (`./docs-nav`)

- `DOCS_NAV_LABELS` holds the English words of `DocsNav`: `label`, `summary` and `summaryNone`.

### PrevNext (`./prev-next`)

- `PREV_NEXT_LABELS` holds the English words of `PrevNext`: `label`, `previous` and `next`.

### ChangeList (`./change-list`)

- `CHANGE_LIST_LABELS` holds the English words of `ChangeList`: `added`, `fixed`, `changes`,
  `fixes`, `pullRequest` and `anchor`.

### LookTile (`./look-tile`)

- `LOOK_TILE_LABELS` holds the English words of `LookTile`: `sizes`, `colors`, `sizeSoldOut`,
  `chosenSize` and `soldOut`.

### OrderBar (`./order-bar`)

- `ORDER_BAR_LABELS` holds the English words of `OrderBar`: `region` and `message`.
- `bindScrollRoom(bar, scope, page)` is exported for the package's own components and tests: it
  listens on `page` (a `ScrollRoomPage`, `window` in a browser) for focus in `scope` and keeps a focused
  control above the bar while the bar is stuck to the bottom of a phone's screen. It returns the
  unbind, which removes its listeners. The page's own `scroll-padding-bottom` is saved once per
  page when the first bar sets its height, and put back when the last bar lets go: on focus outside
  its form, when the screen turns wider than a phone, or on unbind. A bar that set nothing leaves
  the padding alone, so padding the page changes itself stays.

### ImageGallery (`./image-gallery`)

- `thumbnailKey(images, index)` is exported for the package's own components and tests: a
  thumbnail's render key, its `src` plus how many times that `src` appeared earlier in the list.
- `stripSlideExtent(slide, box, offset, rightToLeft)`, `stripTargets(layout)` and
  `stripPositionFor(scroll, targets, current)` are exported for the package's own components and
  tests: a slide's start and width from the row's start edge, the scroll target that shows each
  slide at its snap point, and the slide a strip's counter names after a scroll the strip did not
  cause (the current one while the row is at its target, else the nearest).
- `stripNavigationClasses(variant)` is the full class list of the strip's Previous/Next buttons for
  a `navigationVariant` (`StripNavigationVariant`, `"outline"` by default). An app that lists the
  classes this library renders, for its stylesheet or a test that each one has a rule, imports it
  instead of copying the string.

### Lightbox (`./lightbox`)

- `wrapIndex(index, total, delta)` moves `delta` steps through `total` items and wraps at either
  end; a `total` of `0` or less answers `0`.
- `counterText(position, total)` is the counter's English wording, `"3 of 8"`. The counter itself
  defaults to the `Lightbox.counterLabel` catalog entry, and the `counterLabel` prop replaces it.
- `isInVideoScrubBar(rect, clientX, clientY)` checks whether a touch point sits in the bottom
  `VIDEO_SCRUB_BAR_PX` (`56`) pixels of a `<video>` element's box.

### CurrencyField (`./currency-field`)

- `filterCurrencies(options, query, recent)` is the list `CurrencyField` shows for a query: the
  `recent` codes first, once each, while nothing is typed; the option whose code is the query first, then
  those whose symbol it is in any case (`R$` → BRL), then the rest as `searchEntries` ranks them,
  the most traded currency first among equal matches (`dollar` → USD); for a query of symbols
  only, the options with that symbol.

### MoneyInput (`./money-input`)

- `editableText(value, currency, locale, decimals)` formats an amount in the currency's smallest unit as the
  text a person edits: digits and the decimal mark of `locale`, the currency's number of decimals,
  no symbol and no grouping. `null` gives `""`.
- `resolveMoneyInputEdit(text, currency, locale, bounds, invalidMessage, rangeMessage, options)` is exported
  for the package's own components and tests: the value and message one edit of a `MoneyInput`
  produces.

### LanguagePicker (`./language-picker`)

- `languageName(tag)` is a language's name in that language, first letter capitalised for it:
  `"Русский"` for `"ru"`; a tag `Intl` cannot read comes back unchanged.
- `languageNameIn(tag, inLanguage)` is a language's name for a reader of `inLanguage`, capitalised
  for that reader: `"Russian"` for `("ru", "en")`; `null` when `Intl` cannot read either tag.

### Link (`./link`)

- `isPlainClick(event)` says whether a click is one the page may take over: the primary button
  with no Ctrl, Meta, Shift or Alt. A middle click never counts. It is the same rule `Shell` applies.
- `followLinkClick(event, { href, navigate, target, download })` is the rule `Link` runs on every
  click: when `navigate` is given, the click is plain, nothing earlier cancelled it, `target` is
  none, `""` or `_self`, there is no `download`, and `href` resolves to the page's own origin
  (against `document.baseURI`; an address that does not parse, `mailto:` and `tel:` never do), it
  cancels the browser's navigation, calls `navigate(href)` and returns `true`; otherwise it does
  nothing and returns `false`. Call it from the click handler of an anchor of your own — a button
  drawn as a link, say — to give it the same behaviour.

### NumberStepper (`./number-stepper`)

- `numberStepperLabels` is the stepper's English words, the same as the `NumberStepper.*` keys of
  `i18n/en.ts`.
- `numberStepperKey(key, value, range, rtl)` is the number a key press on a `NumberStepper` moves
  `value` to inside `range` (`{ min, max, step, largeStep }`), or `undefined` for a key it leaves
  alone: the arrows step (Left and Right swapped when `rtl`), PageUp and PageDown take
  `largeStep`, Home and End go to the ends, and a digit sets that number when it is in range. It
  rounds `min` up and `max` down, rounds `step` to a whole number of at least 1, and keeps
  `largeStep` (optional; a tenth of the range by default) at least `step`. A `value` that is not
  finite counts as `min`, and a range whose bounds are not finite or whose `min` is above `max`
  returns `undefined` for every key.

### PageHero (`./page-hero`)

- `PAGE_HERO_LABELS` holds the English words of `PageHero`'s meta line: `by` and `updated`.

### Pagination (`./pagination`)

- `pageRange(page, pageCount)` collapses a page range into the items a pagination control
  renders: `{ page }` for a number and `{ gap: "gap" }` for a `…`. A range of up to seven pages is
  listed in full; a longer one keeps the first page, the last page and the current page with its
  neighbours. Use it to draw pagination in markup of your own.

### PeriodStepper (`./period-stepper`)

- `periodStepperLabels` is the stepper's English words, one set per unit, the same as the
  `PeriodStepper.*` keys of `i18n/en.ts`.

### Progress (`./progress`)

- `clampProgress(value, max)` clamps a reading into `0…max` (`max` defaults to `100`) and returns it
  with its fraction of `max`; both are `null` when the reading cannot be measured (a missing or
  `NaN` value, or a `max` that is not a finite number above `0`).
- `progressWidthPercent(fraction)` turns a fraction into a percentage to one decimal place, fit for
  `width: <n>%`; `null` gives `0`.
- `formatProgressPercent(fraction)` formats a fraction as a whole percentage for display, rounded
  down so a bar that is not full never reads `100%`.

### Slider (`./slider`)

- `sliderFraction(value, min, max)` is where a value sits along a `Slider`'s track, from `0` to
  `1`, clamped; a range with no width or a non-finite bound gives `0`.

### ScreenTour (`./screen-tour`)

- `nextStepIndex(key, current, count)` is the step a key press on a `ScreenTour` tab moves to:
  `nextTabIndex` with Up and Down stepping like Left and Right, wrapping at both ends, and
  `undefined` for a key the tour does not own.

### SubscribeForm (`./subscribe-form`)

- `subscribeResult(data, onSubmit)` is what `SubscribeForm` asks on submit: `{ status: "sent" }`
  for a filled honeypot without calling `onSubmit`, `{ status: "failed" }` for a rejection or a
  throw, after reporting it, and otherwise what `onSubmit` resolved to.
- `SUBSCRIBE_FORM_LABELS` are the English words. The catalogs translate every one, the sent and
  already lines through `SubscribeForm.sentBodyWithEmail` and `…WithoutEmail` (the same for
  `alreadyBody`); `labels` replaces any of them.

### TagInput (`./tag-input`)

- `addTags(tags, texts)` adds typed texts to a tag list: trimmed, blanks skipped, and a text the
  list already holds in any case left out and reported in `duplicates`.
- `splitTagText(text)` splits a field's text at commas into finished tags and the unfinished rest.
- `tagSuggestions(suggestions, tags, query)` is the suggestion list for a query: matching ones, as
  `Combobox` matches, minus the chosen tags, each spelling once.
- `tagInputKeyAction(event, state, count, text)` is the field's whole key table: `Combobox`'s arrow
  keys, plus Enter and comma adding a tag and Backspace removing the last one.

### Textarea lines (`./textarea-line`)

- `selectTextareaLine(textarea, line)` focuses a textarea, selects its 1-based line and scrolls the
  line to the middle using the textarea's own wrapping rules. Use it from an `ErrorSummary` row
  or a "next problem" key to take the reader to a problem on a line.
- `textLineRange(text, line)` is the `[start, end]` offsets of a 1-based line, its line break left
  out; a line out of range is the nearest one.

### Touch target (`./touch-target`)

- `TOUCH_TARGET` is the class list that gives a small button a 44 px touch target on a phone and
  the library's own 36 px from `sm` up. `PageHeader`, `PageAction` and `MoreMenu` use it; add it to
  the `class` of any other small button a thumb has to hit, such as a settings row's Edit.
  `./page-header` re-exports it too.
- `TOUCH_HEIGHT` is only the height of that target, for a control that keeps its own width and
  alignment: a text link on its own line, a `<summary>`, a checkbox label. An inline link or label
  also needs `inline-flex items-center`. Use `TOUCH_TARGET` for a small button with centred content.

### UnsavedGuard (`./unsaved-guard`)

- `guardedHref(click, link, here, owns)` is the rule `UnsavedGuard` applies to a click: the in-app
  address to hold back, as path, query and hash, or `null` when the browser or the link should
  handle the click. `UnsavedClick` and `UnsavedLink` are the fields it reads.
- `defaultUnsavedGuardLabels` holds the dialog's English words; `labels` replaces any of them, and
  its `close` names the cross in the dialog's corner (`"Close"`).
- `createLeaveGuard()` makes the `LeaveGuard` an app shares between its `UnsavedGuard` (the
  `leaveGuard` prop) and the code that navigates. `leaveGuard.navigate(go)` runs `go` at once when
  nothing is unsaved and asks first otherwise. `navigate` is its only member; `UnsavedGuard`
  throws for a `leaveGuard` that `createLeaveGuard()` did not return.

### UsageMeter (`./usage-meter`)

- `usageReading(used, limit, warnAt?)` is the meter's arithmetic without the markup: the state
  (`"under"`, `"near"`, `"reached"`, `"over"`), the percentage rounded down, what is left or over,
  the fill's width and where the limit's tick sits.
- `usageMeterLabels` is the meter's English words, the same as the `UsageMeter.*` keys of
  `i18n/en.ts`.

### useSucceeded (`./use-succeeded`)

- `useSucceeded(pending, failed, onDone)` runs `onDone` once when an action ends well: when
  `pending` goes from `true` to `false` while `failed` is falsy. Use it to close a dialog or clear a
  field after a save. Mounting with `pending` already `false` does not run it, a failure does not,
  and clearing the failure later does not either. `failed` takes a boolean, a message or an `Error`;
  any truthy value is a failure. A signal is a type error: pass its `.value`. A new `onDone` on
  every render does not run it again.
  Set `failed` in the same update that turns `pending` false, never later: a failure that arrives a
  render afterwards finds a success already counted. An action that starts and ends inside one
  batched update never runs it, because the hook never sees `pending` as `true`.

The `Button` card's "Save" demo uses it.

### useFreshError (`./use-fresh-error`)

- `useFreshError(error, pending)` returns `[shown, opened]`, so a dialog opened again does not start
  on the last refusal. Call `opened()` in the handler that opens the dialog: the error that is there
  then comes back as `null` until the next attempt starts (`pending` turns `true`). After that
  every error is shown, including one with the same text as the hidden one. Errors are compared
  with `Object.is`; `undefined` counts as none. Call the hook in the component that outlives the
  dialog, such as the row that opens it.

### useFocusAfterRemoval (`./use-focus-after-removal`)

- `useFocusAfterRemoval(list, ids, removingId, options?)` keeps focus on the page when a row
  leaves a list because its own removal went through. Without it the row's button goes with the
  row and focus falls to the page's body. `list` is a ref to the element whose children are the
  rows (a `<ul>`, a `<tbody>`), `ids` their ids in the order drawn, and `removingId` the id whose
  removal is running, else `null`. When that id leaves `ids`, focus moves to the row that took its
  place, else the nearest later row, else the nearest earlier one, else `options.fallback()`.
  If the original position was unknown, the search starts at the first row.
  `options.earlier: false` skips the earlier rows for the fallback. `options.target(row)` picks the
  control of a row; by default it is the row's first enabled button, link or field. A row whose
  control does not take focus, such as a button that is not shown, is passed over. A row that
  leaves for another reason moves nothing, and neither does a removal that was refused. Render a
  row's confirmation dialog inside the row, so that it leaves with it.
  Take the row out of `ids` in the same update that clears `removingId`, or earlier, while the
  removal still runs; never later. When `removingId` clears first and the list is loaded again a
  render afterwards, the hook has stopped waiting and focus falls to the body. A row that leaves
  early moves focus once, when it leaves, and the end of its request moves nothing more. Focus the
  person moved to another control meanwhile is left where it is: the hook moves it only when it is
  lost, on the body or on an element that left the page.
- `useFocusFallback(container, fallback)` keeps focus on the page when the focused control inside
  `container` leaves it, or the whole container leaves: when focus was inside before a render and
  is on the body after it, it focuses `fallback()`, in a layout effect so focus never rests on the
  body. Focus the person moved elsewhere is left alone, and `fallback()` may return `null` to move
  nothing. On unmount with focus inside, it focuses `fallback()` unless that is inside the leaving container, also when the container was first drawn after the mount. `InstallPrompt`, `PushSettings`, `SyncStatus` and `ConflictChooser` in
  `@spy4x/preact-system` use it.

A row that confirms its removal in a dialog uses all three with `ConfirmDialog` and `ErrorState`:

```tsx
function Row({ member, pending, error, onRemove }: RowProps) {
  const [asking, setAsking] = useState(false)
  useSucceeded(pending, error, () => setAsking(false))
  const [shown, opened] = useFreshError(error, pending)
  return (
    <li>
      {member.name}
      <Button
        onClick={() => {
          opened()
          setAsking(true)
        }}
      >
        Remove
      </Button>
      {asking && (
        <ConfirmDialog
          title={`Remove ${member.name}?`}
          confirmLabel="Remove"
          tone="danger"
          busy={pending}
          onConfirm={() => onRemove(member.id)}
          onCancel={() => setAsking(false)}
        >
          <p>They lose access right away.</p>
          <ErrorState focusOnAppear message={shown} />
        </ConfirmDialog>
      )}
    </li>
  )
}

// In the list: `removingId` is the id whose removal is running, else `null`.
const list = useRef<HTMLUListElement>(null)
useFocusAfterRemoval(list, members.map((member) => member.id), removingId, {
  fallback: () => inviteButton.current,
})
```

### useFocusOnError (`./use-focus-on-error`)

- `useFocusOnError<T>(error)` returns a ref, and moves focus to its element each time a new truthy
  `error` arrives, so a failed submit lands on the field the error is about, or on the message
  (give it `tabIndex={-1}`). Mounting with an error focuses too. An error equal to the last one
  (`!==`, so a message with the same text) moves nothing: clear it while the next attempt runs if a
  repeat must take focus again. `T` defaults to `HTMLInputElement`, so the ref goes straight onto
  an `<input>`.

### useRowCursor (`./row-cursor`)

- `useRowCursor({ count, rowKeys?, onOpen, enabled? })` is a keyboard cursor over a list of rows: `j`
  highlights the next row and `k` the one before, scrolling it into view, and Enter calls
  `onOpen(index)`. It returns `{ index, moveTo, rowProps }`. Spread `rowProps(index)` on each row for
  its `aria-current`, highlight and ref. `moveTo(index)` highlights and scrolls to a row without
  opening it or moving focus, even with keys disabled. It ignores non-integer and out-of-range
  indexes. From no highlight, both keys start on the first row. The cursor stops at either end,
  and an empty list ignores the keys. The keys match the physical key too, so they work on a
  Cyrillic layout, and do nothing with a
  modifier, in a text field or inside a dialog; Enter on a link or a button stays with it. Only
  one list on a page should listen: give the others `enabled: false`. `DataTable`'s `cursor` uses
  it. With `rowKeys`, each row's stable, distinct key in list order, the highlight follows its row
  when the list changes. When that row leaves the list, Enter opens nothing until a row is picked
  again.
- `stepRowCursor(from, step, count)` is where the cursor lands: `step` rows from `from`, held to
  the ends; from no row (`-1`) on the first row, and in an empty list on none (`-1`).
- `rowCursorClass` is the highlighted row's look, a selected background inside a selected
  outline, which `rowProps` already sets.

```tsx
const cursor = useRowCursor({
  count: jobs.length,
  rowKeys: jobs.map((job) => job.id),
  onOpen: (index) => open(jobs[index]),
})
<ul>{jobs.map((job, index) => <li key={job.id} {...cursor.rowProps(index)}>{job.name}</li>)}</ul>
```

### useFocusOnChange (`./use-focus-on-change`)

- `useFocusOnChange<T>(value)` returns a ref, and moves focus to its element whenever `value`
  differs (`!==`) from the value the component mounted with, such as the step of a flow, so
  focus goes on to the next step's first control or heading. Mounting moves nothing, so a page that
  opens on a later step keeps focus where the browser put it, and a change back to the mounted
  value moves nothing either.

The `EnhancedForm` card's "Focus on error and on a step change" demo uses both. For example, in
a two-step form:

```tsx
const step = sent ? "sent" : "ask"
const field = useFocusOnError(error)
const outcome = useFocusOnChange<HTMLParagraphElement>(step)
```

## Tests

`deno task test` from the repo root. Tests render each component with
`preact-render-to-string` and assert on the real markup: palette selection, variant swap, utility
merge order, `aria` wiring, null returns and prop passthrough. `preact-render-to-string` is pinned
in this package's `deno.json` because the root import map has no renderer.

## Not in this package

`MetricsList` and the higher-level selectors (`CurrencySelector`, `DateRangeSelector`,
`AccountSelector`) stay app-side for now — `MetricsList` is theme-coupled and belongs with the
charts work. `DeletionValidation` belongs with the CRUD package. `DateTimeFilter`'s time-of-day
mode is `DateRangePicker`'s `withTime` option; nothing app-side answering to that name is
extracted here.

Removed in #352 because another component already covers each one: `CiStatusPill` (a `Badge` with a
colour per status), `ConfidenceMeter` (`Progress`), `FactCard` (`Card` around a `<dl>`),
`GeoButton` (a `Button` whose `onClick` calls `requestGeolocation` from
`@spy4x/platform/browser/geolocation`),
`ExportButton` (a `Button` that calls `@spy4x/platform`'s CSV writer and download helper),
`NewsletterForm` (shipped again as `SubscribeForm` in #1510) and `ContactForm` (`EnhancedForm`
with `Field`, `Input` and `Button`),
`SkeletonText`, `SkeletonTable`, `SkeletonCards` and `SkeletonStatus` (`LoadingSkeleton`),
`LoadingScreen` (`LoadingSpinner` with its `label`, centred), and vertical `Tabs`. `MarginNote` went
because only one site's articles used it. #420 asked for `LoadingScreen` back for an app's first
load; that need is met by the `LoadingSpinner` recipe above rather than by a second name for it.

`InstallBox`, `CopyableText` and `CopyableTextBody` became one component, `CopyBlock`, in #353: each
was a box of text with a `CopyButton` beside it. `CopyBlock` never clips its text: it wraps inside
the box, or, with `singleLine`, scrolls sideways inside it. This is a breaking change:

- `InstallBox`'s `command` is `CopyBlock`'s `text`. Its button label defaulted to "Copy command";
  `CopyBlock`'s defaults to "Copy", so pass `copyLabel="Copy command"` to keep it.
- `CopyableText`'s `text`, `copy`, `copyLabel`, `copiedLabel`, `copiedForMs` and `class` keep their
  names. `truncate` and `title` are gone: the text is never cut off, so there is nothing to reveal.
- `CopyableText` sat inline; `CopyBlock` is a block. For a value inside a sentence, use
  `singleLine` or a plain `CopyButton`.
- The `./install-box` and `./copyable-text` subpaths are gone; import from `./copy-block`.
