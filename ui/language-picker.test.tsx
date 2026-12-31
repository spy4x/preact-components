import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { App } from "@spy4x/preact-server"
import type { VNode } from "preact"
import en from "./i18n/en.ts"
import de from "./i18n/de.ts"
import ru from "./i18n/ru.ts"
import zhCN from "./i18n/zh-CN.ts"
import { I18nContext } from "./i18n.tsx"
import {
  LanguageButton,
  LanguageDialog,
  languageName,
  languageNameIn,
  LanguagePicker,
} from "./language-picker.tsx"

const LANGUAGES = ["en", "de", "es", "pt-BR", "ru", "ar"]

/** Each option row's opening tag, in order. */
function rows(html: string): string[] {
  return html.match(/<button[^>]*role="option"[^>]*>/g) ?? []
}

/** The `disabled` attribute, not the `disabled:` variant in a class. */
const DISABLED = /\sdisabled[\s>=]/

/** Each link's opening tag, in order. */
function links(html: string): string[] {
  return html.match(/<a [^>]*>/g) ?? []
}

function inGerman(node: VNode): string {
  const german = createTranslator({ language: "de", catalogs: [{ source: en, translation: de }] })
  return render(<I18nContext.Provider value={german}>{node}</I18nContext.Provider>)
}

describe("languageName", () => {
  it("names a language in itself, its first letter capitalised", () => {
    expect(languageName("ru")).toBe("Русский")
    expect(languageName("es")).toBe("Español")
    expect(languageName("pt-BR")).toBe("Português (Brasil)")
    expect(languageName("ar")).toBe("العربية")
  })

  it("names a Chinese region tag by its script, as Chinese readers know the language", () => {
    expect(languageName("zh-CN")).toBe("简体中文")
    expect(languageName("zh-TW")).toBe("繁體中文")
  })

  it("returns a tag Intl cannot read unchanged", () => {
    expect(languageName("not a tag")).toBe("not a tag")
  })
})

describe("languageNameIn", () => {
  it("names a language for a reader of another language", () => {
    expect(languageNameIn("ru", "en")).toBe("Russian")
    expect(languageNameIn("en", "en")).toBe("English")
  })

  it("capitalises the first letter the way the reader's language does", () => {
    expect(languageNameIn("de", "fr")).toBe("Allemand")
  })

  it("names a Chinese region tag by its script, whatever its case", () => {
    expect(languageNameIn("zh-CN", "en")).toBe("Simplified Chinese")
    expect(languageNameIn("zh-cn", "en")).toBe("Simplified Chinese")
    expect(languageNameIn("zh-TW", "en")).toBe("Traditional Chinese")
  })

  it("returns null when Intl cannot read the tag or the reader's language", () => {
    expect(languageNameIn("not a tag", "en")).toBeNull()
    expect(languageNameIn("ru", "not a tag")).toBeNull()
  })
})

describe("LanguagePicker links mode", () => {
  const html = render(
    <LanguagePicker mode="links" languages={LANGUAGES} current="de" href={(tag) => `/${tag}/`} />,
  )

  it("renders a link per language with href, hreflang, lang and dir, and no button", () => {
    const tags = links(html)
    expect(tags.length).toBe(6)
    expect(tags[3]).toContain(`href="/pt-BR/"`)
    expect(tags[3]).toContain(`hreflang="pt-BR"`)
    expect(tags[3]).toMatch(/\slang="pt-BR"/)
    expect(tags[5]).toContain(`dir="rtl"`)
    expect(html).not.toContain("<button")
    expect(html).toMatch(/^<nav aria-label="Language"/)
  })

  it("marks only the current language with aria-current page", () => {
    const current = links(html).filter((tag) => tag.includes(`aria-current="page"`))
    expect(current).toEqual([links(html)[1]])
    expect(html).toContain(">Deutsch<svg")
  })

  it("marks every other language's link aria-current false", () => {
    const others = links(html).filter((_, index) => index !== 1)
    for (const tag of others) expect(tag).toContain(`aria-current="false"`)
  })

  it("refuses links mode without href", () => {
    expect(() => render(<LanguagePicker mode="links" languages={LANGUAGES} current="en" />))
      .toThrow(`"links" mode needs href`)
  })
})

describe("LanguagePicker menu mode", () => {
  const html = render(
    <LanguagePicker mode="menu" languages={LANGUAGES} current="de" href={(tag) => `/${tag}/`} />,
  )

  it("server-renders a details of one link per language with href, hreflang and lang, and no script-only roles", () => {
    expect(html).toMatch(/^<details /)
    expect(html).toMatch(/<summary [^>]*data-e2e="language-menu"/)
    const tags = links(html)
    expect(tags.length).toBe(6)
    LANGUAGES.forEach((tag, index) => {
      expect(tags[index]).toContain(`href="/${tag}/"`)
      expect(tags[index]).toContain(`hreflang="${tag}"`)
      expect(tags[index]).toMatch(new RegExp(`\\slang="${tag}"`))
    })
    expect(html).not.toContain("<button")
    expect(html).not.toContain("role=")
  })

  it("marks only the current language's link with aria-current page", () => {
    const current = links(html).filter((tag) => tag.includes(`aria-current="page"`))
    expect(current).toEqual([links(html)[1]])
    expect(html).not.toContain(`aria-current="true"`)
  })

  it("marks every other language's link aria-current false", () => {
    const others = links(html).filter((_, index) => index !== 1)
    for (const tag of others) expect(tag).toContain(`aria-current="false"`)
  })

  it("names the trigger with the label and the current language's own name", () => {
    expect(html).toMatch(/<summary [^>]*aria-label="Language: Deutsch"/)
    expect(inGerman(
      <LanguagePicker mode="menu" languages={LANGUAGES} current="ar" href={(tag) => `/${tag}/`} />,
    )).toMatch(/<summary [^>]*aria-label="Sprache: العربية"/)
  })

  it("shows the current language's name in the trigger from xl only, in its own language", () => {
    expect(html).toMatch(
      /<summary [^>]*>(?:(?!<\/summary>).)*<span class="hidden xl:inline"><span lang="de" dir="ltr" class="notranslate">Deutsch<\/span><\/span>/,
    )
  })

  it("is a 44 px target on a phone, 36 px from sm, with 44 px rows on a phone", () => {
    expect(html).toMatch(/<summary class="[^"]*\bsize-11\b[^"]*\bsm:size-9\b/)
    for (const tag of links(html)) expect(tag).toMatch(/class="[^"]*\bmin-h-11 sm:min-h-9\b/)
  })

  it("refuses menu mode without href", () => {
    expect(() => render(<LanguagePicker mode="menu" languages={LANGUAGES} current="en" />))
      .toThrow(`"menu" mode needs href`)
  })
})

describe("LanguagePicker under preact-server's active links", () => {
  /** The page at `/fr`, rendered by `@spy4x/preact-server`, which marks links to a parent path. */
  async function onFrench(mode: "links" | "menu"): Promise<string> {
    const page = () => (
      <LanguagePicker
        mode={mode}
        languages={["en", "fr", "de"]}
        current="fr"
        href={(tag) => tag === "en" ? "/" : `/${tag}`}
      />
    )
    const app = new App().route("*", { default: page })
    return await (await app.handler()(new Request("https://example.test/fr"))).text()
  }

  for (const mode of ["links", "menu"] as const) {
    it(`marks only Français as current on /fr in ${mode} mode, not English at /`, async () => {
      const tags = links(await onFrench(mode))
      expect(tags.length).toBe(3)
      const current = tags.filter((tag) => /aria-current="(page|true)"/.test(tag))
      expect(current.length).toBe(1)
      expect(current[0]).toContain(`hreflang="fr"`)
    })
  }
})

it("describes the interface language without assuming a Formats setting", () => {
  const html = render(
    <LanguageDialog open onClose={() => {}} languages={LANGUAGES} current="en" />,
  )
  expect(html).toContain(">The language of menus, buttons and messages.</p>")
})

describe("LanguagePicker list mode", () => {
  it("leaves an empty list out of the tab order", () => {
    const html = render(<LanguagePicker languages={[]} current={null} autoFocus />)
    expect(html).not.toContain('tabindex="0"')
    expect(html).not.toContain("autofocus")
    expect(html).not.toContain("aria-disabled")
  })

  it("is a listbox with one tab stop, on the selected row", () => {
    const html = render(<LanguagePicker languages={LANGUAGES} current="ru" onSelect={() => {}} />)
    expect(html).toContain(`role="listbox" aria-label="Language"`)
    const options = rows(html)
    expect(options.length).toBe(6)
    expect(options.map((row) => row.includes(`aria-selected="true"`))).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
    ])
    expect(options.map((row) => row.includes(`tabindex="0"`))).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
    ])
  })

  it("starts with the Automatic row, selected when current is null, naming the device language in itself", () => {
    const html = render(
      <LanguagePicker languages={LANGUAGES} current={null} automatic="de" onSelect={() => {}} />,
    )
    const options = rows(html)
    expect(options.length).toBe(7)
    expect(options[0]).toContain(`aria-selected="true"`)
    expect(options[0]).toContain(`data-value="automatic"`)
    expect(html).toContain(
      `Automatic: <span lang="de" dir="ltr" class="notranslate">Deutsch</span>, like this device`,
    )
  })

  it("moves the selection, its check and a spinner to the pending row", () => {
    const html = render(
      <LanguagePicker languages={LANGUAGES} current="en" pending="ar" onSelect={() => {}} />,
    )
    const options = rows(html)
    expect(options[0]).toContain(`aria-selected="false"`)
    expect(options[5]).toContain(`aria-selected="true"`)
    expect(options[5]).toContain(`aria-busy="true"`)
    expect(html).toContain(`aria-live="polite" class="sr-only">Loading العربية…</p>`)
  })

  it("disables an unavailable language with the offline note, never the current one", () => {
    const html = render(
      <LanguagePicker
        languages={LANGUAGES}
        current="de"
        unavailable={["de", "ru"]}
        onSelect={() => {}}
      />,
    )
    const options = rows(html)
    expect(options[1]).not.toMatch(DISABLED)
    expect(options[4]).toMatch(DISABLED)
    expect(html.match(/Needs a connection/g)?.length).toBe(1)
  })

  it("names a failed language in an alert that describes the group", () => {
    const html = render(
      <LanguagePicker languages={LANGUAGES} current="en" failed="ru" onSelect={() => {}} />,
    )
    const described = html.match(/aria-describedby="([^"]+)"/)?.[1]
    expect(described).toBeDefined()
    expect(html).toContain(
      `<p id="${described}" role="alert" class="text-sm text-danger">Couldn't load <bdi translate="no">Русский</bdi>. Check your connection, or reload the page.</p>`,
    )
  })

  const russian = createTranslator({ language: "ru", catalogs: [{ source: en, translation: ru }] })
  const picker = { languages: LANGUAGES, current: "en", onSelect: () => {} }

  it("announces Russian loading without nesting the region in parentheses", () => {
    const html = render(
      <I18nContext.Provider value={russian}>
        <LanguagePicker {...picker} pending="pt-BR" />
      </I18nContext.Provider>,
    )
    expect(html).toContain("Загружаем язык: Português (Brasil)…")
  })

  it("names the failed language after a colon in Russian", () => {
    const html = render(
      <I18nContext.Provider value={russian}>
        <LanguagePicker {...picker} failed="pt-BR" />
      </I18nContext.Provider>,
    )
    expect(html).toContain(
      'Не получилось загрузить язык: <bdi translate="no">Português (Brasil)</bdi>. Проверьте интернет или перезагрузите страницу.',
    )
  })

  it("suggests refreshing the page in Simplified Chinese", () => {
    const chinese = createTranslator({
      language: "zh-CN",
      catalogs: [{ source: en, translation: zhCN }],
    })
    const html = render(
      <I18nContext.Provider value={chinese}>
        <LanguagePicker {...picker} failed="pt-BR" />
      </I18nContext.Provider>,
    )
    expect(html).toContain(
      '无法加载<bdi translate="no">Português (Brasil)</bdi>。请检查网络连接，或刷新页面。',
    )
  })

  it("draws rows at least 44 px tall that wrap instead of cutting the name", () => {
    const html = render(<LanguagePicker languages={LANGUAGES} current="en" onSelect={() => {}} />)
    for (const row of rows(html)) {
      expect(row).toContain("min-h-11")
      expect(row).not.toMatch(/truncate|whitespace-nowrap/)
    }
  })

  it("speaks the translator's language, and keeps each language's own name", () => {
    const html = inGerman(
      <LanguagePicker
        languages={LANGUAGES}
        current="en"
        automatic="en"
        unavailable={["es"]}
        onSelect={() => {}}
      />,
    )
    expect(html).toContain(`aria-label="Sprache"`)
    expect(html).toContain(
      `Automatisch: <span lang="en" dir="ltr" class="notranslate">English</span>, wie auf diesem Gerät`,
    )
    expect(html).toContain("Nur mit Internetverbindung")
    expect(html).toContain(`<span lang="es" dir="ltr" class="notranslate">Español</span>`)
  })

  it("keeps page translators off every language name, in the list and the links", () => {
    const list = render(<LanguagePicker languages={LANGUAGES} current="en" onSelect={() => {}} />)
    expect(list.match(/<span lang="[^"]+" dir="[a-z]+" class="notranslate">/g)?.length).toBe(6)
    const html = render(
      <LanguagePicker mode="links" languages={LANGUAGES} current="en" href={(tag) => `/${tag}/`} />,
    )
    for (const tag of links(html)) expect(tag).toMatch(/class="notranslate /)
  })
})

describe("LanguageButton", () => {
  /** The button's own markup: the closed dialog after it is left out. */
  const button = (html: string) => html.slice(0, html.indexOf("</button>") + 9)

  it("shows a globe and the language in use, named in itself with lang, dir and notranslate", () => {
    const html = button(render(<LanguageButton languages={LANGUAGES} current="ar" />))
    expect(html).toMatch(/^<button [^>]*aria-haspopup="dialog"[^>]*data-e2e="language-button"/)
    expect(html).toContain(`<svg`)
    expect(html).toContain(
      `<span class="sr-only">Language</span> <span lang="ar" dir="rtl" class="notranslate">العربية</span>`,
    )
  })

  it("is a 44 px touch target on a phone, 36 px with a pointer", () => {
    const html = button(render(<LanguageButton languages={LANGUAGES} current="en" />))
    expect(html).toMatch(/^<button [^>]*class="[^"]*\bmin-h-11 sm:min-h-9\b/)
  })

  it("shows the device's language while current follows it", () => {
    const html = button(
      render(<LanguageButton languages={LANGUAGES} current={null} automatic="ru" />),
    )
    expect(html).toContain(`<span lang="ru" dir="ltr" class="notranslate">Русский</span>`)
  })

  it("shows the dialog's title, visibly, when no language is known", () => {
    const html = button(render(<LanguageButton languages={LANGUAGES} current={null} />))
    expect(html).not.toContain("sr-only")
    expect(html).toMatch(/<\/svg>Language<\/button>$/)
  })

  it("reads the dialog's title from the catalog, and takes the caller's over it", () => {
    expect(button(inGerman(<LanguageButton languages={LANGUAGES} current="en" />))).toContain(
      `<span class="sr-only">Sprache</span>`,
    )
    const html = render(
      <LanguageButton languages={LANGUAGES} current="en" labels={{ title: "Interface" }} />,
    )
    expect(button(html)).toContain(`<span class="sr-only">Interface</span>`)
  })

  it("renders no dialog until opened, and takes buttonDataE2E on the button", () => {
    const html = render(
      <LanguageButton languages={LANGUAGES} current="en" buttonDataE2E="public-language" />,
    )
    expect(button(html)).toContain(`data-e2e="public-language"`)
    expect(html).toBe(button(html))
  })
})
