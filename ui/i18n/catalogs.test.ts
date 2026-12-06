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

  it("ship every supported language", async () => {
    const { languages } = await readCatalogs(DIR)
    expect(Object.keys(languages).sort()).toEqual(SHIPPED)
  })
})
