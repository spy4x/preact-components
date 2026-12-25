/**
 * Three small pages outside the catalogue that show the preset's language rules: `type-demo/` in
 * Arabic, right to left (#876); `type-demo/latin.html`, the same page in English with no Arabic
 * letter; and `type-demo/japanese.html`, whose balanced heading wraps onto two lines (#1142). All
 * load the catalogue's stylesheet, so they use the real `@font-face` of `styles.css` and the real
 * `:lang(ar)` and `:lang(ja)` rules of `theme/preset.css`. `e2e/theme.spec.ts` proves the Arabic page
 * draws in the Arabic face with the rule applied, that the English page never downloads that face,
 * and that the Japanese heading breaks between phrases, never inside a word.
 *
 * The catalogue itself cannot prove the second half: its prerendered document holds every page at
 * once, Arabic words among them, so it downloads the face on every first load.
 */

import { FAVICON } from "./site.ts"

/** Where `build.ts` writes the pages, under the artefact root. */
export const TYPE_DEMO_DIRECTORY = "type-demo"

/** The words of one page, in its language. */
interface TypePageText {
  lang: string
  dir: "ltr" | "rtl"
  title: string
  /** The heading's classes beyond its size, weight and tracking. */
  headingClass?: string
  heading: string
  body: string
  emphasis: string
  slanted: string
}

const ARABIC: TypePageText = {
  lang: "ar",
  dir: "rtl",
  title: "الخط العربي",
  heading: "مرحبًا بك في التطبيق",
  body: "هذا نص تجريبي يعرض الخط العربي بارتفاع سطر أكبر قليلًا، ومن دون تباعد بين الحروف.",
  emphasis: "نص مؤكد",
  slanted: "نص بخط مائل",
}

/**
 * The same page in English. The hyphen, en dash, ZWNJ (U+200C) and ZWJ (U+200D) are on purpose:
 * U+200C, U+200D and U+2010 are in the range the upstream package gives its Arabic file, and the
 * page proves they no longer download the face.
 */
const ENGLISH: TypePageText = {
  lang: "en",
  dir: "ltr",
  title: "Arabic type, English page",
  heading: "Welcome to the app",
  body:
    "A sample text with no Arabic letter in it: a hyphen‐like mark – a dash, a zero\u200Cwidth non-joiner and a zero\u200Dwidth joiner.",
  emphasis: "Emphasised text",
  slanted: "Slanted text",
}

/**
 * The Japanese page. The heading is the one #1142 reported, in a box narrow enough to wrap it onto
 * two balanced lines; without `word-break: auto-phrase` the break falls inside `もう`. In Chromium
 * both held at every width tried from 320px to 420px, so `max-w-sm` (384px) leaves room for another
 * fallback font.
 */
const JAPANESE: TypePageText = {
  lang: "ja",
  dir: "ltr",
  title: "日本語の改行",
  headingClass: "max-w-sm text-balance",
  heading: "SaaSの土台は、もうできています。",
  body: "見出しは単語の途中ではなく、文節の区切りで改行されます。",
  emphasis: "強調したテキスト",
  slanted: "斜体のテキスト",
}

const PAGES = { ar: ARABIC, en: ENGLISH, ja: JAPANESE }

/**
 * Render one of the three pages.
 *
 * @param cssHref Href of the compiled stylesheet, already base-prefixed.
 * @param language `ar` for the Arabic page, `en` for the English one, `ja` for the Japanese one.
 * @returns The document.
 */
export function renderTypePage(cssHref: string, language: keyof typeof PAGES): string {
  const text = PAGES[language]
  return `<!DOCTYPE html>
<html lang="${text.lang}" dir="${text.dir}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>${text.title}</title>
    <link rel="icon" href="${FAVICON}">
    <link rel="stylesheet" href="${cssHref}">
  </head>
  <body class="theme-base">
    <main class="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <h1 class="${
    ["text-4xl font-semibold tracking-tight", text.headingClass].filter(Boolean).join(" ")
  }" data-e2e="type-heading">${text.heading}</h1>
      <p class="text-base" data-e2e="type-body">${text.body}</p>
      <p class="text-sm">
        <em data-e2e="type-emphasis">${text.emphasis}</em> ·
        <span class="italic" data-e2e="type-slanted">${text.slanted}</span>
      </p>
    </main>
  </body>
</html>
`
}
