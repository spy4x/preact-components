# Changelog

Release notes per version. Only `deno task release:bump` writes this file: add a
`changelog.d/<slug>.md` file with "- " bullets when a commit subject is not enough, such as a
breaking change or upgrade step.

## 20.14.1

### Changes

- fix(system): give the offline strip a solid base (#3013)
- ci: run main's browser parts on each push (#3012)

## 20.14.0

### Changes

- feat(ui): prepare DecisionCard for a full-page queue (#3005)
- test(pages): stabilize restoreHydratedPage retry and timeout (#3003)

## 20.13.6

### Changes

- test(pages): keep SiteHeader language panel spec under deadline (#2999)
- fix(ui): skip hidden images in ZoomableImages (#2997)

## 20.13.5

### Changes

- fix(charts): match ranked link underlines to pc-link (#2994)
- fix(ui): DataTable loses its highlighted row and splits words (#2988)
- test(ui): pass plain ThemeToggleStore in island fixture
- fix(theme): use decoration-strong for pc-link underlines
- perf(ui): use join-only buttons in four components
- perf(ui): join-only buttons in four ui components
- fix(theme): darken light-mode link underlines

## 20.13.4

### Changes

- fix(ui): copy controls — one icon, visible hover and success (#2987)

## 20.13.3

### Changes

- fix(ui): keep money in order in mixed-direction text (#2972)
- test(pages): use instant scroll in DataTable wide-child specs (#2978)
- ci: batch releases every three hours (#2976)

## 20.13.2

### Changes

- fix(ui): steady windowed tables while scrolling (#2368)
- ci: build CHANGELOG.md from note files at release (#2969)
- fix(ui-guide): keep FaqList summary to one sentence
- fix(ui): highlight one question in a nested faq
- test(ui): measure sideways scroll without the scrollbar
- fix(ui): isolate right-to-left amounts
- fix(ui): keep the faq focus ring clear of the answer
- fix(ui): mark right-to-left amounts so US$ stays whole
- fix(ui): keep US$ together in Arabic amounts
- chore: claim #2958
