# Design rules

The main rules of [design-language.md](./design-language.md); headings link there. Only there:
Storefront, the Component patterns table, Taste.

## [Type](./design-language.md#type)

- Geist Sans, Geist Mono for code, tabular figures in tables.
- Fonts self-hosted, no CDN.
- An app sets `--font-sans` and `--font-mono` once, in its `@theme`.
- Weights: 400 body; 500 buttons, labels, app headings; 600 marketing; 700 hero; 800 storefront.
- Arabic: Noto Sans Arabic, loaded only for Arabic letters.
- Tailwind's text sizes only, never `text-[17px]`.
- Paragraphs `max-w-lg` at most (about 65 characters), `text-pretty`; headings `text-balance`.
- Sentence case; uppercase only where the library draws it.

## [Spacing and width](./design-language.md#spacing-and-width)

- Gaps from the scale `0 px 1 2 3 4 6 8 12 16`; a component's root has no margin.
- Marketing bands are `py-12`, `py-16` from `lg`; never `py-20` or `py-24`.
- Widths: `max-w-md` a form, `2xl` reading, `5xl` app lists, `6xl` marketing.

## [Shape and surfaces](./design-language.md#shape-elevation-and-surfaces)

- Radius: the three library tokens, unchanged.
- Canvas for the page, surface for a card; shadows: raised (light only) and popover.
- No card inside a card, around a single line, or a dashed box in a card.

## [Motion](./design-language.md#motion)

- Motion only to explain a change: 150 ms hovers, 150–200 ms `ease-out`.
- No scroll reveals, parallax, bouncing, or over 300 ms.
- Honour reduced motion.

## [Icons](./design-language.md#icons)

- Only `@spy4x/preact-icons`; add missing icons there.
- Outline, `size-5` beside text, `size-4` in dense rows, `currentColor`.
- An icon has a label or an accessible name.
- Only directional glyphs mirror in RTL.

## [Colour](./design-language.md#colour-apart-from-the-brand-hue)

- Token classes (`bg-surface`), never `gray-*`, `white`, `black`.
- Status colours: the library's tokens, never the brand hue.
- Accent only for the one primary action and "current".
- Colour never carries meaning alone: add a word and an icon.

## [Dark mode](./design-language.md#dark-mode)

- Light and dark, following the system, no white flash.
- The house dark is near-black ink (`INK_CSS`), never `#000` or slate.
- A dark-only site declares `color-scheme: dark`.
- `theme-color` and the manifest background equal the canvas.

## [Layout](./design-language.md#layout-patterns)

- Apps `AppShell`; marketing `SiteHeader`, `SiteFooter`; personal site `Rail` with labels.
- Every signed-in page starts with `PageHeader`, the only page title.
- Settings with sub-pages use `SettingsLayout`.
- Daily controls on the page, rare ones in a menu; forms open when asked.

## [Screen behaviour](./design-language.md#screen-behaviour)

- The screen names its scope; the value that tells rows apart is prominent.
- Questions waiting for an answer: newest first, answered in place.
- Stepping through items one at a time wraps around; pagination stops at the ends.
- Buttons and tabs show shortcuts in tooltips. Menu and palette rows show keys.
  An app with hotkeys offers `ShortcutsDialog`, which lists every key.
- A passing message is a toast; it moves nothing and leaves in 5 s, 10 s with an action.

## [App shell](./design-language.md#app-shell)

- An app draws no chrome of its own.
- Screens never set a width; the shell's column does.
- On a phone, at most four tabs plus the account slot.

## [Components](./design-language.md#component-patterns)

- Need → component: [choose-a-component.md](./choose-a-component.md).
- Product media sits in the plain `WindowFrame`.
- Show both palettes only through `ThemePreview`.

## [Words](./design-language.md#words)

- Plain, short, sentence case: "Create note", not "Submit".
- One wording per action across an app.
- Errors say what happened and what to do; no "Oops".
- No exclamation marks; format with `Intl`.
- An empty state names what the person will get.

## [Accessibility](./design-language.md#accessibility-bar)

- WCAG 2.2 AA in both palettes: text 4.5:1, controls 3:1.
- Everything works from the keyboard with a visible focus ring.
- Touch targets at least 44 px on a phone, 36 px from `sm`.
- No sideways scroll at 320 px; works at 200 % zoom.
- Controls have labels; images alt text, or `alt=""` if decorative.
- Browser tests run axe-core in both palettes.

## [Brand](./design-language.md#what-each-app-chooses)

- An app chooses only its brand hue (personal sites: warm neutrals, a serif).
- Hue lightness 0.38–0.5, at least 30° from other apps, clear of status hues.
- The mark is a rounded square in the hue with a glyph in the accent's text colour, then the name.
