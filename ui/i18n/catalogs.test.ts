import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { checkCatalogs } from "@spy4x/platform/universal/i18n"
import { readCatalogs } from "../../infra/scripts/i18n-stamp.ts"

const DIR = new URL("./", import.meta.url)

/** The languages the `ui` package ships, besides English. */
const SHIPPED = ["ar", "de", "es", "fr", "ja", "pt-BR", "ru", "zh-CN"]

describe("the ui catalogs", () => {
  it("translate every English key, in step with its lock", async () => {
    const { source, languages } = await readCatalogs(DIR)
    const locks: Record<string, string> = {}
    for (const language of Object.keys(languages)) {
      locks[language] = await Deno.readTextFile(new URL(`${language}.lock`, DIR)).catch(() => "")
    }
    const problems = await checkCatalogs({ source, languages, locks })
    expect(problems.map((problem) => problem.message)).toEqual([])
  })

  it("name each pager button with words that hold its visible text", async () => {
    const { source, languages } = await readCatalogs(DIR)
    const mismatches = Object.entries({ en: source, ...languages }).flatMap(([language, catalog]) =>
      ["previous", "next"].flatMap((side) => {
        const label = String(catalog[`Pagination.${side}Label`]).toLowerCase()
        const name = String(catalog[`Pagination.${side}Name`]).toLowerCase()
        return name.includes(label) ? [] : [`${language} ${side}: "${name}" lacks "${label}"`]
      })
    )
    expect(mismatches).toEqual([])
  })

  it("write Ctrl in German as Strg, as German keyboards print it", async () => {
    const { languages } = await readCatalogs(DIR)
    expect(languages.de["Kbd.ctrl"]).toBe("Strg")
  })

  it("ship every supported language", async () => {
    const { languages } = await readCatalogs(DIR)
    expect(Object.keys(languages).sort()).toEqual(SHIPPED)
  })

  it("name every zh-CN section anchor the same way", async () => {
    const { languages } = await readCatalogs(DIR)
    const zh = languages["zh-CN"]
    const anchors = Object.keys(zh).filter((key) => key.endsWith(".anchor"))
    expect(anchors.length).toBeGreaterThan(1)
    expect(new Set(anchors.map((key) => zh[key]))).toEqual(new Set(["链接到此部分"]))
  })

  it("space every zh-CN {time} off the Chinese text around it", async () => {
    const { languages } = await readCatalogs(DIR)
    const zh = languages["zh-CN"]
    const tight = Object.keys(zh).filter((key) =>
      /\p{Script=Han}\{time\}|\{time\}\p{Script=Han}/u.test(JSON.stringify(zh[key]))
    )
    expect(tight).toEqual([])
  })

  it("keep ResendButton.readyText a full sentence and ResendButton.label capitalised in every catalog", async () => {
    const { source, languages } = await readCatalogs(DIR)
    const problems = Object.entries({ en: source, ...languages }).flatMap(([language, catalog]) => {
      const readyText = String(catalog["ResendButton.readyText"])
      const label = String(catalog["ResendButton.label"])
      const found: string[] = []
      if (!/[.。]$/.test(readyText)) {
        found.push(
          `${language}: ResendButton.readyText ("${readyText}") must end as a full sentence`,
        )
      }
      const first = Array.from(label)[0] ?? ""
      if (first !== first.toUpperCase()) {
        found.push(
          `${language}: ResendButton.label ("${label}") must start in upper case as a standalone button`,
        )
      }
      return found
    })
    expect(problems).toEqual([])
  })
})
