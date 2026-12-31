import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { render as mountRender } from "preact"
import { render } from "preact-render-to-string"
import { act } from "preact/test-utils"
import { IconMoon, IconPlus } from "@spy4x/preact-icons"
import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"
import {
  addCommandPaletteRecent,
  CommandPalette,
  type CommandPaletteOption,
  type CommandPaletteRemoteProps,
  defaultCommandPaletteLabels,
  defaultCommandPaletteMatchLabels,
  groupOptions,
  matchOption,
  matchOptions,
  rankOptions,
} from "./command-palette.tsx"
import {
  commandPaletteLeavesSubmenu,
  paletteChoice,
  paletteClick,
  paletteKey,
  paletteRowText,
  restoreTextPrompt,
} from "./command-palette-internals.ts"
import {
  addRecent,
  bestMatch,
  clearCommandPaletteRecent,
  isRecentPick,
  paletteCount,
  parseRecent,
  readRecent,
  RECENT_MAX_LENGTH,
  recentOptions,
  writeRecent,
} from "./palette-pins.ts"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { I18nContext } from "./i18n.tsx"
import ar from "./i18n/ar.ts"
import en from "./i18n/en.ts"

const option = (
  label: string,
  extra: Partial<CommandPaletteOption> = {},
): CommandPaletteOption => ({
  id: label,
  label,
  ...extra,
})

describe("rankOptions", () => {
  const options = [
    option("Data table", { detail: "Display" }),
    option("Table"),
    option("Tabs", { detail: "Navigation" }),
    option("Badge", { detail: "Tables and lists" }),
  ]

  it("ranks an equal name, then a prefix, then a contained name, then a detail", () => {
    expect(rankOptions(options, "table").map((found) => found.label)).toEqual([
      "Table",
      "Data table",
      "Badge",
    ])
    expect(rankOptions(options, "tab").map((found) => found.label)).toEqual([
      "Table",
      "Tabs",
      "Data table",
      "Badge",
    ])
  })

  it("folds case, accents and surrounding spaces", () => {
    expect(rankOptions(options, "  TÁBS ").map((found) => found.label)).toEqual(["Tabs"])
  })

  it("matches every option for an empty query, up to the limit", () => {
    expect(rankOptions(options, "")).toHaveLength(4)
    expect(rankOptions(options, "", 2).map((found) => found.label)).toEqual(["Data table", "Table"])
  })
})

describe("matchOptions", () => {
  const options = [
    option("Combobox", { detail: "Forms" }),
    option("Toast", { detail: "Feedback" }),
    option("Date picker", { aliases: ["calendar", "календарь"] }),
    option("Badge", { detail: "Tables and lists" }),
  ]
  const labels = (query: string) => matchOptions(options, query).map((found) => found.label)

  it("forgives one typo: combobx finds Combobox", () => {
    expect(labels("combobx")).toEqual(["Combobox"])
    expect(matchOption("combobx", options[0])).toBe("typo")
  })

  it("reads a query typed in the other keyboard layout: ещфые finds Toast", () => {
    expect(labels("ещфые")).toEqual(["Toast"])
    expect(matchOption("ещфые", options[1])).toBe("layout")
  })

  it("finds words in any order, and an option by an alias in either alphabet", () => {
    expect(labels("picker date")).toEqual(["Date picker"])
    expect(matchOption("picker date", options[2])).toBe("words")
    expect(labels("календ")).toEqual(["Date picker"])
    expect(matchOption("calendar", options[2])).toBe("alias")
  })

  it("lists a name match before an option whose detail alone holds the query", () => {
    const withDetail = [option("Lists", { detail: "Display" }), ...options]
    expect(matchOptions(withDetail, "list").map((found) => found.label)).toEqual([
      "Lists",
      "Badge",
    ])
    expect(matchOption("list", options[3])).toBe("detail")
  })

  it("matches every option for an empty query, up to the limit, and says no kind for it", () => {
    expect(labels("  ")).toHaveLength(4)
    expect(matchOptions(options, "", 2).map((found) => found.label)).toEqual([
      "Combobox",
      "Toast",
    ])
    expect(matchOption("", options[0])).toBeUndefined()
  })

  it("treats a query with no letter or digit as empty: every option, no kind", () => {
    for (const query of ["?", "-", "...", " . "]) {
      expect(matchOptions(options, query)).toEqual(options)
      expect(rankOptions(options, query)).toEqual(options)
      expect(matchOption(query, options[0])).toBeUndefined()
    }
  })

  it("returns nothing for an option the query does not match", () => {
    expect(labels("zzzz")).toEqual([])
    expect(matchOption("zzzz", options[0])).toBeUndefined()
  })
})

describe("groupOptions", () => {
  it("lists unheaded options first, then groups in the order they first appear", () => {
    const groups = groupOptions([
      option("Open", { group: "Actions" }),
      option("Home"),
      option("Badge", { group: "Components" }),
      option("Close", { group: "Actions" }),
    ])
    expect(groups.map((group) => [group.label, group.options.map((found) => found.label)]))
      .toEqual([
        [undefined, ["Home"]],
        ["Actions", ["Open", "Close"]],
        ["Components", ["Badge"]],
      ])
  })
})

describe("CommandPalette", () => {
  const options = [option("Badge", { group: "Components", hint: "Component" }), option("Home")]

  it("draws a trigger named by its placeholder, with the first hotkey as its hint", () => {
    const html = render(<CommandPalette options={options} onSelect={() => {}} dataE2E="palette" />)
    const trigger = html.match(/<button[^>]*data-e2e="palette-open".*?<\/button>/)?.[0] ?? ""
    // The words name it, read even where a phone hides them; no aria-label leaves out the hint
    // beside them (#2019).
    expect(trigger).not.toContain("aria-label=")
    expect(trigger).toContain(
      `<span class="flex-1 text-start max-sm:sr-only">${defaultCommandPaletteLabels.placeholder}</span>`,
    )
    expect(html).toContain(`data-e2e="palette-open"`)
    expect(html).toMatch(/<kbd[^>]*>\/<\/kbd>/)
  })

  it("draws no hotkey hint and announces no hotkey when the hotkeys are turned off", () => {
    const html = render(<CommandPalette options={options} onSelect={() => {}} hotkeys={[]} />)
    // The dialog's key hints under the list are the palette's own keys, not its hotkeys.
    const trigger = html.slice(0, html.indexOf("<dialog"))
    expect(trigger).not.toContain("<kbd")
    expect(html).not.toContain("aria-keyshortcuts")
  })

  it("announces every hotkey on the trigger and shows the first as a button's hotkey hint", () => {
    const html = render(<CommandPalette options={options} onSelect={() => {}} />)
    expect(html).toMatch(/<button[^>]*\saria-keyshortcuts="\/ Control\+K"/)
    expect(html).toMatch(
      /<span class="hidden sm:contents"><span aria-hidden="true" data-hotkey-hint class="hidden pointer-fine:inline-flex"><kbd[^>]*>\/<\/kbd><\/span><\/span><\/button>/,
    )
  })

  it("draws a custom trigger from the trigger function, handed the hotkeys, in place of its own", () => {
    const html = render(
      <CommandPalette
        options={options}
        onSelect={() => {}}
        dataE2E="palette"
        trigger={({ shortcuts, hotkey }) => (
          <a href="#search" aria-keyshortcuts={shortcuts} data-hotkey={hotkey}>Search</a>
        )}
      />,
    )
    const trigger = html.slice(0, html.indexOf("<dialog"))
    expect(trigger).toBe(
      `<a href="#search" aria-keyshortcuts="/ Control+K" data-hotkey="/">Search</a>`,
    )
  })

  it("draws no trigger when the trigger function returns null, and no hotkeys with none", () => {
    let handed: unknown = "not called"
    const html = render(
      <CommandPalette
        options={options}
        onSelect={() => {}}
        hotkeys={[]}
        trigger={({ shortcuts, hotkey }) => {
          handed = [shortcuts, hotkey]
          return null
        }}
      />,
    )
    expect(html.startsWith("<dialog")).toBe(true)
    expect(handed).toEqual([undefined, undefined])
  })

  it("takes the hint's words from kbdLabels", () => {
    const html = render(
      <CommandPalette
        options={options}
        onSelect={() => {}}
        hotkeys={["mod+k"]}
        kbdLabels={{ ctrl: "Strg" }}
      />,
    )
    expect(html).toMatch(/<kbd[^>]*>Strg<\/kbd>/)
  })

  it("lists grouped options in a list group named by its heading, in a role-less list item", () => {
    const html = render(<CommandPalette options={options} onSelect={() => {}} />)
    const heading = html.match(
      /<li role="none"><ul role="group" aria-labelledby="([^"]+)"><li id="([^"]+)" role="presentation"[^>]*>Components</,
    )
    expect(heading).not.toBeNull()
    expect(heading?.[1]).toBe(heading?.[2])
    // The unheaded option comes first, so it is the first option the arrows reach.
    expect(html.indexOf(">Home<")).toBeLessThan(html.indexOf(">Badge<"))
  })

  it("makes the listbox the results' scroll box, so the box that scrolls is the combobox's popup", () => {
    const html = render(<CommandPalette options={options} onSelect={() => {}} />)
    const listbox = html.match(/<ul id="([^"]+)" role="listbox"[^>]*class="([^"]*)"/)
    expect(listbox?.[2].split(" ")).toContain("overflow-y-auto")
    expect(html).toContain(`aria-controls="${listbox?.[1]}"`)
    expect(html.match(/overflow-y-auto/g)).toHaveLength(1)
  })

  it("draws the field as a text combobox with a search keyboard, so no second clear button shows", () => {
    const html = render(<CommandPalette options={options} onSelect={() => {}} />)
    expect(html).toMatch(
      /<input type="text" inputmode="search" enterkeyhint="search" role="combobox"/,
    )
    expect(html).not.toContain(`type="search"`)
  })

  it("gives the close button a 44 px touch target below sm and 36 px from sm", () => {
    const html = render(<CommandPalette options={options} onSelect={() => {}} dataE2E="palette" />)
    const close = html.match(
      /<button type="button" aria-label="[^"]+" data-e2e="palette-close" class="([^"]*)"/,
    )
    expect(close?.[1].split(" ")).toEqual(expect.arrayContaining(["size-11", "sm:size-9"]))
  })

  it("names each result after its option's id, so another option in a row gets another id", () => {
    const html = render(
      <CommandPalette
        options={[option("Home", { id: "home page" }), option("Badge")]}
        onSelect={() => {}}
      />,
    )
    expect(html).toMatch(/<li id="[^"]+-result-home%20page" role="option"/)
    expect(html).toMatch(/<li id="[^"]+-result-Badge" role="option"/)
  })

  it("takes every word from labels", () => {
    const html = render(
      <CommandPalette
        options={[]}
        onSelect={() => {}}
        labels={{ search: "Suche", placeholder: "Suchen…", close: "Schließen", empty: "Nichts" }}
      />,
    )
    for (const word of ["Suche", "Suchen…", "Schließen", "Nichts"]) expect(html).toContain(word)
    expect(html).not.toContain(defaultCommandPaletteLabels.empty)
  })

  it("filters with the forgiving matcher by default and marks how each result matched", () => {
    const html = render(
      <CommandPalette
        options={[option("Combobox"), option("Toast")]}
        defaultQuery="combobx"
        onSelect={() => {}}
      />,
    )
    expect(html).toMatch(/<li id="[^"]+-result-Combobox" role="option"[^>]* data-match="typo"/)
    expect(html).not.toContain(">Toast<")
    // Without `showMatch` the kind stays an attribute; no word is drawn.
    expect(html).not.toContain(defaultCommandPaletteMatchLabels.typo)
  })

  it("shows how a result matched in words with showMatch, taking them from matchLabels", () => {
    const html = render(
      <CommandPalette
        options={[option("Toast")]}
        defaultQuery="ещфые"
        showMatch
        matchLabels={{ layout: "Wrong layout" }}
        onSelect={() => {}}
      />,
    )
    expect(html).toMatch(/data-match="layout"[^>]*>.*>Toast<.*>Wrong layout</)
  })

  it("draws the field trigger with its placeholder and hint at every width", () => {
    const html = render(
      <CommandPalette options={options} trigger="field" onSelect={() => {}} dataE2E="palette" />,
    )
    const trigger = html.match(
      /<button[^>]*data-e2e="palette-open" class="([^"]*)"[^>]*>(.*?)<\/button>/,
    )
    expect(trigger?.[1].split(" ")).toEqual(expect.arrayContaining(["w-full", "border-subtle"]))
    // No class switches at `sm`: the field is the same at every width.
    expect(trigger?.[1].split(" ").filter((name) => name.startsWith("sm:"))).toEqual([])
    expect(trigger?.[2]).toContain(
      `<span class="min-w-0 flex-1 truncate text-start">${defaultCommandPaletteLabels.placeholder}</span>`,
    )
    expect(trigger?.[2]).not.toContain("hidden sm:")
  })

  it("gives both triggers a 44 px touch target on a phone and the library's focus ring", () => {
    for (const shape of ["field", "button"] as const) {
      const html = render(
        <CommandPalette options={options} trigger={shape} onSelect={() => {}} dataE2E="palette" />,
      )
      const classes = html.match(/data-e2e="palette-open" class="([^"]*)"/)?.[1].split(" ")
      expect(classes, shape).toEqual(expect.arrayContaining([
        "max-sm:min-h-11",
        "focus-visible:ring-2",
        "focus-visible:ring-offset-2",
        "focus-visible:outline-hidden",
      ]))
      if (shape === "button") expect(classes).toContain("max-sm:min-w-11")
    }
  })

  it("appends the caller's class to the trigger's own, unmerged", () => {
    const html = render(
      <CommandPalette options={options} class="w-80!" onSelect={() => {}} dataE2E="palette" />,
    )
    const trigger = html.match(/data-e2e="palette-open" class="([^"]*)"/)?.[1].split(" ")
    expect(trigger?.slice(-1)).toEqual(["w-80!"])
    expect(trigger).toContain("sm:w-56")
  })

  it("refuses both data modes at once, and neither, as a type error", () => {
    const search = () => Promise.resolve(options)
    // @ts-expect-error: `options` and `search` together.
    void (<CommandPalette options={options} search={search} onSelect={() => {}} />)
    // @ts-expect-error: neither `options` nor `search`.
    void <CommandPalette onSelect={() => {}} />
    void <CommandPalette search={search} debounce={50} onSelect={() => {}} />
  })

  it("takes searchKey with search only, refusing it with options as a type error", () => {
    const search = () => Promise.resolve(options)
    // @ts-expect-error: `searchKey` re-asks `search`, which a local palette has none of.
    void <CommandPalette options={options} searchKey={1} onSelect={() => {}} />
    void <CommandPalette search={search} searchKey="v2" onSelect={() => {}} />
  })

  it("hands search a show function for an early answer, typed as the options", () => {
    const early = (_query: string, _signal: AbortSignal, show: (found: typeof options) => void) => {
      show(options)
      return Promise.resolve(options)
    }
    void <CommandPalette search={early} onSelect={() => {}} />
  })
})

describe("CommandPalette command rows", () => {
  /** The `<li>` of the result `id` and everything inside it, from the rendered HTML. */
  const rowOf = (html: string, id: string) =>
    html.match(new RegExp(`<li id="[^"]+-result-${id}" role="option".*?</li>`))?.[0] ?? ""

  it("marks only the first result selected", () => {
    const html = render(
      <CommandPalette options={[option("One"), option("Two")]} onSelect={() => {}} />,
    )
    expect(rowOf(html, "One")).toContain('aria-selected="true"')
    expect(rowOf(html, "Two")).toContain('aria-selected="false"')
  })

  it("uses trimmed prompt text only in text mode", () => {
    expect(paletteRowText(false, " word ")).toBe("")
    expect(paletteRowText(true, "   ")).toBe("")
    expect(paletteRowText(true, " word ")).toBe("word")
  })

  it("names a row by everything it shows, in the order drawn, with no label or description", () => {
    const html = render(
      <CommandPalette
        options={[option("Theme", { detail: "Look", state: "Dark", hint: "Setting" })]}
        onSelect={() => {}}
      />,
    )
    const row = rowOf(html, "Theme")
    const id = row.match(/<li id="([^"]+)"/)?.[1]
    // A name from a part of the row left the rest of what it shows out of it (#2019).
    expect(row).not.toContain("aria-labelledby")
    expect(row).not.toContain("aria-describedby")
    expect(row.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()).toBe("Theme Look Dark Setting")
    expect(row).toMatch(new RegExp(`id="${id}-state"[^>]*><span class="truncate">Dark</span>`))
  })

  it("keeps an icon slot on every row of a group where one row has an icon", () => {
    const html = render(
      <CommandPalette
        options={[
          option("Theme", { group: "Settings", icon: IconMoon }),
          option("Language", { group: "Settings" }),
          option("Home", { group: "Pages" }),
        ]}
        onSelect={() => {}}
      />,
    )
    const slot = /<span aria-hidden="true" class="flex size-4 shrink-0[^"]*">/
    expect(rowOf(html, "Theme")).toMatch(slot)
    expect(rowOf(html, "Theme")).toContain("<svg")
    expect(rowOf(html, "Language")).toMatch(slot)
    expect(rowOf(html, "Language")).not.toContain("<svg")
    expect(rowOf(html, "Home")).not.toMatch(slot)
  })

  it("announces a row's kbd in aria-keyshortcuts and draws its keys only from sm", () => {
    const html = render(
      <CommandPalette
        options={[option("New note", { kbd: "ctrl+n", icon: IconPlus })]}
        onSelect={() => {}}
      />,
    )
    const row = rowOf(html, "New%20note")
    expect(row).toContain(`aria-keyshortcuts="Control+N"`)
    expect(row).toMatch(
      /<span class="hidden sm:contents"><span aria-hidden="true" data-hotkey-hint /,
    )
  })

  it("lists a disabled row with its reason in place of its detail, and no badge or keys", () => {
    const html = render(
      <CommandPalette
        options={[
          option("Sync now", {
            detail: "Every device",
            disabledReason: "Needs a connection",
            state: "Off",
            kbd: "ctrl+s",
          }),
        ]}
        onSelect={() => {}}
      />,
    )
    const row = rowOf(html, "Sync%20now")
    expect(row).toContain(`aria-disabled="true"`)
    expect(row).toContain(">Needs a connection<")
    for (const absent of ["Every device", ">Off<", "aria-keyshortcuts", "data-hotkey-hint"]) {
      expect(row).not.toContain(absent)
    }
    expect(row).not.toContain("hover:bg-hover")
    expect(row).toMatch(/class="line-clamp-2 [^"]*text-muted"/)
  })

  it("describes a row with children as having more options, and a row without none", () => {
    const html = render(
      <CommandPalette
        options={[option("Account", { children: [option("Profile")] }), option("Theme")]}
        onSelect={() => {}}
      />,
    )
    const row = rowOf(html, "Account")
    const id = row.match(/<li id="([^"]+)"/)?.[1]
    expect(row).toContain(`aria-describedby="${id}-more"`)
    // Hidden, so it stays out of the row's name, which is the label alone.
    expect(row).toContain(`<span id="${id}-more" hidden>Has more options</span>`)
    expect(rowOf(html, "Theme")).not.toContain("aria-describedby")
    expect(rowOf(html, "Theme")).not.toContain("Has more options")
  })

  it("puts each > of the commands hint in a left-to-right kbd, the hint's direction its own", () => {
    const html = render(
      <CommandPalette options={[option("Theme", { run: () => {} })]} onSelect={() => {}} />,
    )
    expect(html).toMatch(
      /<span id="[^"]+-hint" dir="auto" [^>]*><kbd dir="ltr" [^>]*>><\/kbd> for commands<\/span>/,
    )
  })

  it("uses the caller's words for the hint and the submenu cue", () => {
    const html = render(
      <CommandPalette
        options={[option("Konto", { children: [option("Profil")], run: () => {} })]}
        labels={{ commandsHint: "> für Befehle, > zum Filtern", hasChildren: "Mehr Optionen" }}
        onSelect={() => {}}
      />,
    )
    expect(html).toMatch(
      /<kbd dir="ltr" [^>]*>><\/kbd> für Befehle, <kbd dir="ltr" [^>]*>><\/kbd> zum Filtern/,
    )
    expect(rowOf(html, "Konto")).toContain(" hidden>Mehr Optionen</span>")
  })

  it("says a changed state as the label and the state by default", () => {
    expect(defaultCommandPaletteLabels.stateChanged("Theme", "Dark")).toBe("Theme: Dark")
  })
})

/** A `Map`-backed store, or one whose every call throws, as a full or locked store does. */
function fakeStorage(throws = false): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>()
  const guard = () => {
    if (throws) throw new DOMException("The quota has been exceeded.", "QuotaExceededError")
  }
  return {
    map,
    getItem: (key) => (guard(), map.get(key) ?? null),
    setItem: (key, value) => (guard(), void map.set(key, value)),
    removeItem: (key) => (guard(), void map.delete(key)),
  }
}

describe("CommandPalette recent picks", () => {
  it("records a top-level pick and a text row's own pick, never a child of an entered level", () => {
    const [a, b, c] = [option("A"), option("B"), option("C")]
    expect(isRecentPick([], a)).toBe(true)
    expect(isRecentPick([a], a)).toBe(true)
    expect(isRecentPick([a], b)).toBe(false)
    expect(isRecentPick([a, b], b)).toBe(false)
    expect(isRecentPick([a, b], c)).toBe(false)
  })

  const ids = (count: number) => Array.from({ length: count }, (_, index) => `id-${index}`)

  it("reads nothing from a missing, too long, broken or non-array value", () => {
    expect(parseRecent(null)).toEqual([])
    expect(parseRecent(`["a",${'"b",'.repeat(RECENT_MAX_LENGTH)}"c"]`)).toEqual([])
    expect(parseRecent('["a"')).toEqual([])
    expect(parseRecent(`{"0":"a"}`)).toEqual([])
    expect(parseRecent(`"a"`)).toEqual([])
  })

  it("keeps the strings of a stored array, at most ten, and skips the rest", () => {
    expect(parseRecent(`["a",1,null,{"id":"b"},"c"]`)).toEqual(["a", "c"])
    expect(parseRecent(JSON.stringify(ids(12)))).toEqual(ids(10))
  })

  it("puts a pick first, drops its earlier place and keeps the last ten", () => {
    expect(addRecent(["a", "b", "c"], "b")).toEqual(["b", "a", "c"])
    expect(addRecent(ids(10), "new")).toEqual(["new", ...ids(9)])
  })

  it("lists at most five recent options, newest first, skipping ids no option has now", () => {
    const options = ids(8).map((id) => option(id))
    expect(recentOptions(["gone", "id-3", "id-1"], options).map((found) => found.id)).toEqual([
      "id-3",
      "id-1",
    ])
    expect(recentOptions(ids(8).reverse(), options).map((found) => found.id)).toEqual([
      "id-7",
      "id-6",
      "id-5",
      "id-4",
      "id-3",
    ])
  })

  it("writes, reads back and clears the picks under the palette's key", () => {
    const storage = fakeStorage()
    const open = () => storage
    writeRecent("palette", ["b", "a"], open)
    expect(storage.map.get("palette")).toBe(`["b","a"]`)
    expect(readRecent("palette", open)).toEqual(["b", "a"])
    clearCommandPaletteRecent("palette", open)
    expect(storage.map.has("palette")).toBe(false)
    expect(readRecent("palette", open)).toEqual([])
  })

  it("adds an outside pick first, moves an earlier copy of it to the front and keeps ten", () => {
    const storage = fakeStorage()
    const open = () => storage
    addCommandPaletteRecent("palette", open, "a")
    addCommandPaletteRecent("palette", open, "b")
    addCommandPaletteRecent("palette", open, "a")
    expect(readRecent("palette", open)).toEqual(["a", "b"])
    for (const id of ids(11)) addCommandPaletteRecent("palette", open, id)
    expect(readRecent("palette", open)).toEqual(ids(11).reverse().slice(0, 10))
  })

  it("adds over a corrupt stored value as if nothing were stored", () => {
    const storage = fakeStorage()
    const open = () => storage
    storage.map.set("palette", `{"0":"a"}`)
    addCommandPaletteRecent("palette", open, "b")
    expect(storage.map.get("palette")).toBe(`["b"]`)
  })

  it("lists an outside pick under Recent on the next open, before an earlier pick", () => {
    // The palette reads the ids on open (`readRecent`) and lists them with `recentOptions`.
    const storage = fakeStorage()
    const open = () => storage
    const options = ["Home", "Ann", "Bob"].map((label) => option(label))
    writeRecent("palette", addRecent(readRecent("palette", open), "Home"), open)
    addCommandPaletteRecent("palette", open, "Bob")
    addCommandPaletteRecent("palette", open, "gone")
    expect(recentOptions(readRecent("palette", open), options).map((found) => found.id))
      .toEqual(["Bob", "Home"])
  })

  it("reads nothing and throws nowhere where storage is blocked or refuses every call", () => {
    const blocked = (): KeyValueStore => {
      throw new DOMException("The operation is insecure.", "SecurityError")
    }
    const refusing = fakeStorage(true)
    for (const open of [blocked, () => refusing]) {
      expect(() => writeRecent("palette", ["a"], open)).not.toThrow()
      expect(() => addCommandPaletteRecent("palette", open, "a")).not.toThrow()
      expect(readRecent("palette", open)).toEqual([])
      expect(() => clearCommandPaletteRecent("palette", open)).not.toThrow()
    }
  })

  it("renders on a server without touching storage", () => {
    let opened = 0
    const html = render(
      <CommandPalette
        options={[option("Home")]}
        recent={{ storageKey: "palette", storage: () => (opened++, fakeStorage()) }}
        onSelect={() => {}}
      />,
    )
    expect(html).toContain(">Home<")
    expect(html).not.toContain(">Recent<")
    expect(opened).toBe(0)
  })
})

describe("CommandPalette best match", () => {
  const theme = option("Theme", { group: "Settings", aliases: ["dark mode"], run: () => {} })
  const options = [
    option("Dark patterns", { group: "Articles" }),
    option("Darken", { group: "Commands", run: () => {} }),
    theme,
  ]

  it("picks the first command whose label or alias starts with the query, ignoring case", () => {
    expect(bestMatch(options, "DARK")?.label).toBe("Darken")
    expect(bestMatch([options[0], theme], "dark")?.label).toBe("Theme")
    expect(bestMatch([options[0], theme], "Thè")?.label).toBe("Theme")
  })

  it("ignores spaces, tabs and new lines around the query", () => {
    expect(bestMatch(options, "  dark  ")?.label).toBe("Darken")
    expect(bestMatch(options, "\tdark\n")?.label).toBe("Darken")
  })

  it("picks none for an empty query, a plain option or a name that only contains the query", () => {
    expect(bestMatch(options, " ")).toBeUndefined()
    expect(bestMatch([options[0]], "dark")).toBeUndefined()
    expect(bestMatch([theme], "mode")).toBeUndefined()
  })

  it("picks none for a query with no letter or digit, even a command's alias", () => {
    const help = option("Help", { aliases: ["?"], run: () => {} })
    expect(bestMatch([help], "?")).toBeUndefined()
    expect(bestMatch([help], " ? ")).toBeUndefined()
  })

  it("pins the best match on top under its heading and lists it there only", () => {
    const html = render(
      <CommandPalette options={[options[0], theme]} defaultQuery="dark" onSelect={() => {}} />,
    )
    const headings = [...html.matchAll(/role="presentation"[^>]*>([^<]+)</g)].map((m) => m[1])
    expect(headings).toEqual(["Best match", "Articles"])
    expect(html.match(/<li id="[^"]+-result-Theme"/g)?.length).toBe(1)
  })

  const syncNow = option("Sync now", { run: () => {}, disabledReason: "Needs a connection" })
  const signOut = option("Sign out", { run: () => {} })

  it("skips a disabled command and pins the next enabled one", () => {
    expect(bestMatch([syncNow, signOut], "s")?.label).toBe("Sign out")
    const html = render(
      <CommandPalette options={[syncNow, signOut]} defaultQuery="s" onSelect={() => {}} />,
    )
    const pinned = html.match(/>Best match<.*?<\/ul>/)?.[0] ?? ""
    expect(pinned).toContain("-result-Sign%20out")
    expect(pinned).not.toContain("-result-Sync%20now")
  })

  it("picks none when every matching command is disabled", () => {
    expect(bestMatch([syncNow], "s")).toBeUndefined()
  })

  it("pins nothing when no command starts with the query", () => {
    const html = render(
      <CommandPalette options={[options[0], theme]} defaultQuery="patt" onSelect={() => {}} />,
    )
    expect(html).not.toContain(">Best match<")
  })

  it("lists for punctuation alone what the empty query lists, and only commands after a >", () => {
    const rows = (query: string) => {
      const html = render(
        <CommandPalette options={[options[0], theme]} defaultQuery={query} onSelect={() => {}} />,
      )
      return [...html.matchAll(/<li id="[^"]+-result-([^"]+)"/g)].map((m) => m[1])
    }
    expect(rows("?")).toEqual(["Dark%20patterns", "Theme"])
    expect(rows("?")).toEqual(rows(""))
    expect(rows(">?")).toEqual(["Theme"])
  })
})

describe("CommandPalette count and key hints", () => {
  it("counts one result and many by default", () => {
    expect(defaultCommandPaletteLabels.results(1)).toBe("1 result")
    expect(defaultCommandPaletteLabels.results(5)).toBe("5 results")
  })

  it("says a count only with no status line and at least one counted row", () => {
    const { results } = defaultCommandPaletteLabels
    expect(paletteCount(`Searching…`, 3, results)).toBe("")
    expect(paletteCount(`Couldn't search. Try again.`, 3, results)).toBe("")
    expect(paletteCount("", null, results)).toBe("")
    expect(paletteCount("", 0, results)).toBe("")
    expect(paletteCount("", 1, results)).toBe("1 result")
    expect(paletteCount("", 5, results)).toBe("5 results")
  })

  it("keeps the count region empty until typing pauses", () => {
    const html = render(
      <CommandPalette options={[option("Home")]} dataE2E="palette" onSelect={() => {}} />,
    )
    expect(html).toMatch(/<p role="status" data-e2e="palette-count" class="sr-only"><\/p>/)
  })

  it("draws the key hints hidden from screen readers, from sm for a fine pointer only", () => {
    const html = render(
      <CommandPalette
        options={[option("Home")]}
        dataE2E="palette"
        labels={{ keysMove: "bouger", keysOpen: "ouvrir", keysAlternative: "autre" }}
        onSelect={() => {}}
      />,
    )
    const keys = html.match(/<div aria-hidden="true" data-e2e="palette-keys".*?<\/div>/)?.[0] ?? ""
    expect(keys).toMatch(/class="hidden [^"]* sm:pointer-fine:flex"/)
    for (const word of [">bouger<", ">ouvrir<", ">autre<", "Down arrow", "Ctrl"]) {
      expect(keys).toContain(word)
    }
  })

  it("shows only the move hint even when the disabled reason is empty", () => {
    const html = render(
      <CommandPalette
        options={[{ ...option("Home"), disabledReason: "" }]}
        labels={{ keysMove: "bouger", keysOpen: "ouvrir", keysAlternative: "autre" }}
        onSelect={() => {}}
      />,
    )
    expect(html).toContain(">bouger<")
    expect(html).not.toContain(">ouvrir<")
    expect(html).not.toContain(">autre<")
  })

  it("leaves the key hints out when nothing is listed", () => {
    const palette = (query: string) =>
      render(
        <CommandPalette
          options={[option("Home")]}
          dataE2E="palette"
          defaultQuery={query}
          onSelect={() => {}}
        />,
      )
    expect(palette("zzzz")).not.toContain(`data-e2e="palette-keys"`)
    expect(palette("ho")).toContain(`data-e2e="palette-keys"`)
  })
})

describe("CommandPalette match highlight and correction line", () => {
  const datePicker = option("Date picker", {
    id: "date-picker",
    detail: "Forms",
    aliases: ["calendar", "календарь"],
  })
  const palette = (
    options: CommandPaletteOption[],
    query: string,
    labels?: Parameters<typeof CommandPalette>[0]["labels"],
  ) =>
    render(
      <CommandPalette
        options={options}
        defaultQuery={query}
        dataE2E="palette"
        labels={labels}
        onSelect={() => {}}
      />,
    )
  /** The text of every `<mark>` in `html`, in order. */
  const marks = (html: string) => [...html.matchAll(/<mark[^>]*>(.*?)<\/mark>/g)].map((m) => m[1])
  /** The correction line's markup, or `undefined` when it is not drawn. */
  const correctionHtml = (html: string) =>
    html.match(/<p data-e2e="palette-corrected"[^>]*>(.*?)<\/p>/)?.[1]
  /** The correction line's text, tags stripped, or `undefined` when it is not drawn. */
  const correction = (html: string) => correctionHtml(html)?.replace(/<[^>]+>/g, "")
  /** The text of a row's label, tags stripped: what its accessible name reads. */
  const labelText = (html: string, id: string) =>
    html.match(new RegExp(`id="[^"]+-result-${id}-label"[^>]*>(.*?)</span>`))?.[1]
      .replace(/<[^>]+>/g, "")

  it("marks each run of the label the query matched, keeping the label's case", () => {
    const html = palette([datePicker], "date pi")
    expect(marks(html)).toEqual(["Date", "pi"])
    expect(labelText(html, "date-picker")).toBe("Date picker")
    expect(html).toMatch(
      /<mark class="bg-transparent text-inherit font-semibold underline decoration-2 underline-offset-2">Date<\/mark>/,
    )
  })

  it("draws no mark and no correction line for an empty query", () => {
    const html = palette([datePicker, option("ГосУслуги")], "")
    expect(marks(html)).toEqual([])
    expect(correction(html)).toBeUndefined()
  })

  it("draws the label plain when an alias matched", () => {
    const html = palette([datePicker], "calendar")
    expect(html).toContain(`data-match="alias"`)
    expect(marks(html)).toEqual([])
    expect(labelText(html, "date-picker")).toBe("Date picker")
  })

  it("says the query was read in the other layout: ujcecke shows results for госуслу", () => {
    const html = palette([option("ГосУслуги"), datePicker], "ujcecke")
    expect(html).toContain(`data-match="layout"`)
    expect(marks(html)).toEqual(["ГосУслу"])
    expect(correction(html)).toBe("Showing results for “госуслу”")
  })

  it("says the query was read with its typo fixed: combobx shows results for combobox", () => {
    const html = palette([option("Combobox")], "combobx")
    expect(html).toContain(`data-match="typo"`)
    expect(correction(html)).toBe("Showing results for “combobox”")
  })

  it("marks the prefix of an exact or prefix match and draws no correction line", () => {
    const html = palette([datePicker], "date")
    expect(marks(html)).toEqual(["Date"])
    expect(correction(html)).toBeUndefined()
  })

  it("takes the correction line's words from labels", () => {
    const html = palette([option("ГосУслуги")], "ujcecke", {
      showingResultsFor: (query) => `Результаты по запросу «${query}»`,
    })
    expect(correction(html)).toBe("Результаты по запросу «госуслу»")
    // A caller's own words do not isolate the query: the line does.
    expect(correctionHtml(html)).toContain(`«<bdi translate="no">госуслу</bdi>»`)
  })

  it("draws the read query in its own direction in the translated line: пшею reads as git in Arabic", () => {
    const arabic = createTranslator({ language: "ar", catalogs: [{ source: en, translation: ar }] })
    const html = render(
      <I18nContext.Provider value={arabic}>
        <CommandPalette
          options={[option("git.")]}
          defaultQuery="пшею"
          dataE2E="palette"
          onSelect={() => {}}
        />
      </I18nContext.Provider>,
    )
    expect(html).toContain(`data-match="layout"`)
    expect(html).toMatch(/<p data-e2e="palette-corrected" dir="auto"/)
    expect(correctionHtml(html)).toBe(`عرض نتائج «\u2068<bdi translate="no">git</bdi>\u2069»`)
  })

  it("draws no mark and no correction line when only the detail holds the query", () => {
    const html = palette([datePicker], "forms")
    expect(html).toContain(`data-match="detail"`)
    expect(marks(html)).toEqual([])
    expect(correction(html)).toBeUndefined()
  })
})

describe("CommandPalette cut list", () => {
  /** `count` options: the first 60 are invoices and commands, the first 3 are overdue. */
  const many = (count: number) =>
    Array.from(
      { length: count },
      (_, at) =>
        option(`${at < 60 ? "Invoice" : "Receipt"} ${1001 + at}`, {
          ...at < 60 ? { run: () => {} } : {},
          ...at < 3 ? { detail: "overdue" } : {},
        }),
    )

  const drawn = (props: Partial<Parameters<typeof CommandPalette>[0]>, count = 120) => {
    const html = render(
      <CommandPalette
        {...{
          options: many(count),
          onSelect: () => {},
          dataE2E: "palette",
          ...props,
        } as Parameters<
          typeof CommandPalette
        >[0]}
      />,
    )
    return {
      rows: html.match(/role="option"/g)?.length ?? 0,
      line: html.match(/<p data-e2e="palette-cut"[^>]*>([^<]*)<\/p>/)?.[1],
    }
  }
  const says = (shown: number, total: number) => `Showing ${shown} of ${total}. Type to narrow.`

  const cases: {
    name: string
    count?: number
    props?: Partial<Parameters<typeof CommandPalette>[0]>
    rows: number
    line?: string
  }[] = [
    { name: "no option", count: 0, rows: 0 },
    { name: "exactly 50", count: 50, rows: 50 },
    { name: "51", count: 51, rows: 50, line: says(50, 51) },
    { name: "120 on the empty query", rows: 50, line: says(50, 120) },
    {
      name: "a query that matches 60",
      props: { defaultQuery: "invoice" },
      rows: 50,
      line: says(50, 60),
    },
    { name: "a query that matches 3", props: { defaultQuery: "overdue" }, rows: 3 },
    {
      name: "rankOptions as filter",
      props: { filter: rankOptions },
      rows: 50,
      line: says(50, 120),
    },
    {
      name: "rankOptions as filter with a query that matches 60",
      props: { filter: rankOptions, defaultQuery: "invoice" },
      rows: 50,
      line: says(50, 60),
    },
    {
      name: "matchOptions as filter",
      props: { filter: matchOptions },
      rows: 50,
      line: says(50, 120),
    },
    { name: "60 commands after a >", props: { defaultQuery: ">" }, rows: 50, line: says(50, 60) },
    {
      name: "a custom filter that returns 60",
      props: { filter: (all) => all.slice(0, 60) },
      rows: 60,
    },
    {
      name: "a custom filter around matchOptions",
      props: { filter: (all, query) => matchOptions(all, query) },
      rows: 50,
    },
  ]
  for (const { name, count, props = {}, rows, line } of cases) {
    it(`lists ${rows} rows and says ${line ? "how many there are" : "no line"}: ${name}`, () => {
      expect(drawn(props, count)).toEqual({ rows, line })
    })
  }

  it("takes the line's words from labels", () => {
    const labels = { showingSome: (shown: number, total: number) => `${shown} sur ${total}` }
    expect(drawn({ labels }).line).toBe("50 sur 120")
  })

  it("says the line in Arabic with both numbers", () => {
    const arabic = createTranslator({ language: "ar", catalogs: [{ source: en, translation: ar }] })
    const html = render(
      <I18nContext.Provider value={arabic}>
        <CommandPalette options={many(120)} dataE2E="palette" onSelect={() => {}} />
      </I18nContext.Provider>,
    )
    expect(html.match(/<p data-e2e="palette-cut"[^>]*>([^<]*)<\/p>/)?.[1]).toBe(
      "المعروض \u206850\u2069 من أصل \u2068120\u2069. اكتب لتضييق النتائج.",
    )
  })

  it("keeps both built-in filters at 50 results when called without a limit", () => {
    for (const filter of [matchOptions, rankOptions]) {
      expect(filter(many(120), "")).toHaveLength(50)
      expect(filter(many(120), "10")).toHaveLength(50)
    }
  })
})

class StubNode extends EventTarget {
  childNodes: StubNode[] = []
  parentNode: StubNode | null = null
  attrs = new Map<string, string>()
  style: Record<string, string> = {}
  data = ""
  nodeValue = ""
  open = false
  onclick = null
  onauxclick = null
  oninput = null
  onkeydown = null
  onclose = null
  getRootNode(): StubNode {
    return this.parentNode?.getRootNode() ?? this
  }
  value = ""
  showModal() {
    this.open = true
  }
  close() {
    this.open = false
  }
  setSelectionRange() {}
  localName: string
  tagName: string
  constructor(readonly nodeType: number, tag: string) {
    super()
    this.localName = tag.toLowerCase()
    this.tagName = tag.toUpperCase()
  }
  get firstChild(): StubNode | null {
    return this.childNodes[0] ?? null
  }
  get lastChild(): StubNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null
  }
  get nextSibling(): StubNode | null {
    if (!this.parentNode) return null
    const i = this.parentNode.childNodes.indexOf(this)
    return i >= 0 ? this.parentNode.childNodes[i + 1] ?? null : null
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, String(value))
  }
  removeAttribute(name: string) {
    this.attrs.delete(name)
  }
  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null
  }
  insertBefore(child: StubNode, before: StubNode | null): StubNode {
    if (child.parentNode) child.parentNode.removeChild(child)
    child.parentNode = this
    const at = before ? this.childNodes.indexOf(before) : -1
    if (at >= 0) this.childNodes.splice(at, 0, child)
    else this.childNodes.push(child)
    return child
  }
  appendChild(child: StubNode): StubNode {
    return this.insertBefore(child, null)
  }
  removeChild(child: StubNode): StubNode {
    const at = this.childNodes.indexOf(child)
    if (at >= 0) this.childNodes.splice(at, 1)
    child.parentNode = null
    return child
  }
  contains(node: StubNode | null): boolean {
    if (node === this) return true
    return this.childNodes.some((child) => child.contains(node))
  }
  get textContent(): string {
    return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join("")
  }
  set textContent(value: string) {
    this.childNodes = value ? [new StubNode(3, "#text")] : []
    if (this.childNodes[0]) this.childNodes[0].data = value
  }
  findByAttr(name: string, value: string): StubNode | null {
    if (this.attrs.get(name) === value) return this
    for (const child of this.childNodes) {
      const found = child.findByAttr(name, value)
      if (found) return found
    }
    return null
  }
  querySelector(): StubNode | null {
    return null
  }
  scrollIntoView() {}
  focus() {}
  blur() {}
}

describe("mounted CommandPalette", () => {
  let host: StubNode
  const globals: { document?: unknown; getComputedStyle?: unknown } = globalThis
  const { document, getComputedStyle } = globals
  beforeEach(() => {
    const doc = Object.assign(new EventTarget(), {
      documentElement: new StubNode(1, "html"),
      body: new StubNode(1, "body"),
      activeElement: null as StubNode | null,
      createElement: (tag: string) => new StubNode(1, tag),
      createElementNS: (_ns: string, tag: string) => new StubNode(1, tag),
      createTextNode: (text: string) => {
        const node = new StubNode(3, "#text")
        node.data = text
        node.nodeValue = text
        return node
      },
      getElementById: () => null,
    })
    Object.assign(globalThis, { document: doc, getComputedStyle: () => ({ overflowY: "hidden" }) })
    host = new StubNode(1, "div")
  })
  afterEach(() => {
    act(() => mountRender(null, host as unknown as Element))
    if (document === undefined) delete globals.document
    else globals.document = document
    if (getComputedStyle === undefined) delete globals.getComputedStyle
    else globals.getComputedStyle = getComputedStyle
  })

  /** Exercise real input, keyboard and delayed dialog close events. */
  function palette(
    options: CommandPaletteOption[],
    search?: CommandPaletteRemoteProps<CommandPaletteOption>["search"],
    observe = true,
  ) {
    const reports: unknown[] = []
    const picks: string[] = []
    const source = search ? { search, debounce: 0 } : { options }
    act(() => {
      mountRender(
        <CommandPalette
          {...source}
          dataE2E="test"
          onSelect={(item) => picks.push(item.id)}
          onSearched={observe ? (event) => reports.push(event) : undefined}
        />,
        host as unknown as Element,
      )
    })
    const input = host.findByAttr("role", "combobox")!
    const dialog = host.findByAttr("data-e2e", "test")!
    const open = () =>
      act(() => {
        host.findByAttr("data-e2e", "test-open")!.dispatchEvent(new Event("click"))
      })
    const type = (text: string) =>
      act(() => {
        input.value = text
        input.dispatchEvent(new Event("input"))
      })
    const key = (key: string) =>
      act(() => {
        input.dispatchEvent(Object.assign(new Event("keydown"), { key }))
      })
    const close = () =>
      act(() => {
        dialog.close()
        dialog.dispatchEvent(new Event("close"))
      })
    open()
    return { open, type, key, close, reports, picks }
  }

  it("still selects without a search callback", () => {
    const p = palette([option("Apple")], undefined, false)
    p.type("app")
    p.key("Enter")
    p.close()
    expect(p.picks).toEqual(["Apple"])
  })

  it("reports the grouped position once before a pick closes", () => {
    const items = [
      option("Red A", { group: "A" }),
      option("Red B", { group: "B" }),
      option("Red C", { group: "A" }),
    ]
    const p = palette(items)
    p.type("Red")
    p.key("ArrowDown")
    p.key("Enter")
    expect(p.picks).toEqual(["Red C"])
    expect(p.reports).toEqual([{ query: "Red", results: 3, selected: items[2], chosenPosition: 2 }])
    p.close()
    expect(p.reports).toHaveLength(1)
  })

  it("reports a kept-open command once even when run twice", () => {
    let runs = 0
    const item = option("Toggle", { run: () => runs++, keepOpen: true })
    const p = palette([item])
    p.type("tog")
    p.key("Enter")
    p.key("Enter")
    expect(runs).toBe(2)
    expect(p.reports).toEqual([{ query: "tog", results: 1, selected: item, chosenPosition: 1 }])
    p.close()
    expect(p.reports).toHaveLength(1)
  })

  it("counts trimmed dismissals including no matches and ignores clear and blank", () => {
    const p = palette([option("Apple")])
    for (const text of [" app ", "none", "", "  ", "app"]) {
      p.type("app")
      p.type(text)
      p.close()
      p.close()
      p.open()
    }
    expect(p.reports).toEqual([{ query: "app", results: 1 }, { query: "none", results: 0 }, {
      query: "app",
      results: 1,
    }])
  })

  it("reports only the root query when a text command runs", () => {
    const item = option("Send", { takesText: true, run: () => {} })
    const p = palette([item])
    p.type("send")
    p.key("Enter")
    p.type("private draft")
    p.key("Enter")
    p.close()
    expect(p.reports).toEqual([{ query: "send", results: 1, selected: item, chosenPosition: 1 }])
  })

  for (const inside of [{ takesText: true, run: () => {} }, { children: [option("Child")] }]) {
    it(`reports only the root query when ${Object.keys(inside)[0]} is dismissed`, () => {
      const p = palette([option("Send", inside), option("Send later")])
      p.type("send")
      p.key("Tab")
      p.type("private draft")
      p.close()
      expect(p.reports).toEqual([{ query: "send", results: 2 }])
    })
  }

  it("reports nothing when Enter meets a disabled row", () => {
    const p = palette([option("Apple", { disabledReason: "Sold out" })])
    p.type("app")
    p.key("Enter")
    expect(p.reports).toEqual([])
    p.close()
    expect(p.reports).toEqual([{ query: "app", results: 1 }])
  })

  it("counts the early answer a rejected search leaves listed", async () => {
    const started = Promise.withResolvers<void>()
    const answer = Promise.withResolvers<CommandPaletteOption[]>()
    const p = palette([], (_query, _signal, show) => {
      show([option("One"), option("Two")])
      started.resolve()
      return answer.promise
    })
    p.type("next")
    await act(async () => {
      await started.promise
      answer.reject(new Error("no answer"))
      await answer.promise.catch(() => {})
    })
    p.close()
    expect(p.reports).toEqual([{ query: "next", results: 2 }])
  })

  it("includes the correction shown for the first result", () => {
    const p = palette([option("Combobox"), option("Toast")])
    p.type("combobx")
    p.close()
    p.open()
    p.type("ещфые")
    p.close()
    expect(p.reports).toEqual([
      { query: "combobx", results: 1, correction: "typo" },
      { query: "ещфые", results: 1, correction: "layout" },
    ])
  })

  for (const action of ["dismiss", "click", "auxclick"]) {
    it(`reports a pending search after ${action} on the previous answer`, async () => {
      const old = option("Old", { children: [option("Child")] })
      const started = Promise.withResolvers<void>()
      const answer = Promise.withResolvers<CommandPaletteOption[]>()
      const p = palette([], () => {
        started.resolve()
        return answer.promise
      })
      await started.promise
      await act(async () => {
        answer.resolve([option("First"), old])
        await answer.promise
      })
      p.type("next")
      p.key("ArrowDown")
      p.key("Tab")
      if (action === "dismiss") {
        p.type("private")
        p.close()
        expect(p.reports).toEqual([{ query: "next", results: 0 }])
      } else {
        p.type("chi")
        act(() => {
          host.findByAttr("role", "option")!.dispatchEvent(
            Object.assign(new Event(action), { button: action === "click" ? 0 : 1 }),
          )
        })
        expect(p.picks).toEqual(["Child"])
        expect(p.reports).toEqual([{ query: "next", results: 2, selected: old, chosenPosition: 2 }])
      }
    })
  }

  it("counts an early answer received inside a previous result's submenu", async () => {
    const started = Promise.withResolvers<void>()
    const next = Promise.withResolvers<void>()
    const answer = Promise.withResolvers<CommandPaletteOption[]>()
    const p = palette([], (query, _signal, show) => {
      if (query) {
        show([option("One"), option("Two")])
        next.resolve()
      } else {
        show([option("Old", { children: [option("Child")] })])
        started.resolve()
      }
      return answer.promise
    })
    await act(async () => await started.promise)
    p.type("next")
    p.key("Tab")
    await act(async () => await next.promise)
    p.close()
    expect(p.reports).toEqual([{ query: "next", results: 2 }])
  })

  for (const early of [false, true]) {
    it(`reports the ${early ? "early" : "final"} submenu answer after a waiting Enter`, async () => {
      const fresh = option("Fresh", { children: [option("Child")] })
      const started = Promise.withResolvers<void>()
      const answer = Promise.withResolvers<CommandPaletteOption[]>()
      const p = palette([], (_query, _signal, show) => {
        if (early) show([fresh])
        started.resolve()
        return answer.promise
      })
      p.type("next")
      p.key("Enter")
      await act(async () => {
        await started.promise
        if (!early) {
          answer.resolve([fresh])
          await answer.promise
        }
      })
      expect(p.reports).toEqual([])
      p.key("Enter")
      expect(p.picks).toEqual(["Child"])
      expect(p.reports).toEqual([{ query: "next", results: 1, selected: fresh, chosenPosition: 1 }])
    })
  }

  it("discards pending rows and late answers across openings", async () => {
    let started = Promise.withResolvers<void>()
    let answer = Promise.withResolvers<CommandPaletteOption[]>()
    const p = palette([], () => {
      started.resolve()
      return answer.promise
    })
    await started.promise
    await act(async () => {
      answer.resolve([option("Old")])
      await answer.promise
    })
    started = Promise.withResolvers<void>()
    answer = Promise.withResolvers<CommandPaletteOption[]>()
    p.type("next")
    await started.promise
    p.close()
    const stale = answer
    started = Promise.withResolvers<void>()
    answer = Promise.withResolvers<CommandPaletteOption[]>()
    p.open()
    p.type("new")
    await started.promise
    await act(async () => {
      answer.reject(new Error("no answer"))
      await answer.promise.catch(() => {})
    })
    await act(async () => {
      stale.resolve([option("Late")])
      await stale.promise
    })
    p.close()
    expect(p.reports).toEqual([{ query: "next", results: 0 }, { query: "new", results: 0 }])
  })

  it("skips filter on re-render and highlight moves when inputs are unchanged", () => {
    const items = [option("Alpha"), option("Beta"), option("Gamma")]
    let filterCalls = 0
    const customFilter = (all: readonly CommandPaletteOption[], q: string) => {
      filterCalls++
      return all.filter((item) => item.label.toLowerCase().includes(q.toLowerCase()))
    }
    const draw = (
      opts: readonly CommandPaletteOption[],
      extra: { labels?: { bestMatch?: string } } = {},
    ) => {
      act(() => {
        mountRender(
          <CommandPalette
            options={opts}
            filter={customFilter}
            onSelect={() => {}}
            {...extra}
          />,
          host as unknown as Element,
        )
      })
    }
    draw(items)
    expect(filterCalls).toBe(1)

    // Unchanged inputs on parent re-render.
    draw(items)
    expect(filterCalls).toBe(1)

    // Moving the highlight inside the palette must not re-run the filter.
    const input = host.findByAttr("role", "combobox")
    expect(input).not.toBeNull()
    act(() => {
      input!.dispatchEvent(
        Object.assign(new Event("keydown", { cancelable: true }), {
          key: "ArrowDown",
          ctrlKey: false,
          metaKey: false,
          altKey: false,
        }),
      )
    })
    expect(filterCalls).toBe(1)

    // New options reference (e.g. keepOpen state change) recomputes.
    draw([...items])
    expect(filterCalls).toBe(2)

    // Changed label ref recomputes.
    draw([...items], { labels: { bestMatch: "Top pick" } })
    expect(filterCalls).toBe(3)
  })
})

describe("CommandPalette keyboard", () => {
  const leaf = option("Open")
  const menu = option("More", { children: [leaf] })
  const text = option("New", { takesText: true })
  const flat = [menu, text, leaf, option("Next")]
  const state = {
    flat,
    groups: groupOptions(flat),
    active: 0,
    activeIndex: 0,
    level: undefined,
    value: "",
    waiting: false,
    busy: false,
    early: false,
  }
  const key = (key: string, mods: Partial<KeyboardEvent> = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    keyCode: 0,
    ...mods,
  })

  it("leaves composition and unrelated keys alone and goes back from an empty submenu", () => {
    expect(paletteKey(key("Escape", { isComposing: true }), state)).toBeUndefined()
    expect(paletteKey(key("Enter", { keyCode: 229 }), state)).toBeUndefined()
    expect(paletteKey(key("a"), state)).toBeUndefined()
    expect(paletteKey(key("Escape"), state)).toBe("close")
    const child = { ...state, level: menu }
    expect(paletteKey(key("Backspace"), child)).toBe("back")
    expect(paletteKey(key("Backspace"), { ...child, value: "a" })).toBeUndefined()
  })

  it("takes forward Tab only into a new submenu or text prompt", () => {
    const tab = key("Tab")
    expect(paletteKey(tab, state)).toEqual({ select: 0, alternative: false })
    expect(paletteKey(tab, { ...state, active: 1 })).toEqual({ select: 1, alternative: false })
    expect(paletteKey(tab, { ...state, active: 1, level: text })).toBeUndefined()
    expect(paletteKey(tab, { ...state, active: 2 })).toBeUndefined()
    expect(paletteKey(tab, { ...state, active: -1 })).toBeUndefined()
    for (const mod of ["shiftKey", "ctrlKey", "metaKey", "altKey"]) {
      expect(paletteKey(key("Tab", { [mod]: true }), state)).toBeUndefined()
    }
  })

  it("locks movement only while a pick waits for its answer", () => {
    for (const name of ["ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]) {
      expect(paletteKey(key(name), { ...state, waiting: true })).toBe("hold")
    }
    expect(paletteKey(key("ArrowDown"), { ...state, busy: true })).toBe(1)
    expect(paletteKey(key("Escape"), { ...state, waiting: true })).toBe("close")
  })

  it("pages to group starts and stops at both ends, even with no groups", () => {
    const groups = groupOptions([
      menu,
      text,
      { ...leaf, group: "A" },
      option("Next", { group: "B" }),
    ])
    const page = (name: string, active: number) =>
      paletteKey(key(name), { ...state, groups, active })
    expect(page("PageDown", -1)).toBe(0)
    expect(page("PageDown", 1)).toBe(2)
    expect(page("PageDown", 3)).toBe(3)
    expect(page("PageUp", 3)).toBe(2)
    expect(page("PageUp", 1)).toBe(0)
    expect(paletteKey(key("PageUp", { ctrlKey: true }), state)).toBeUndefined()
    expect(paletteKey(key("PageDown"), { ...state, groups: [], active: -1 })).toBe("hold")
  })

  it("defers Enter until this query has rows and preserves the alternative pick", () => {
    for (const mods of [{}, { ctrlKey: true }, { metaKey: true }]) {
      const enter = key("Enter", mods)
      const alternative = "ctrlKey" in mods || "metaKey" in mods
      const busy = { ...state, busy: true, activeIndex: 2, active: 2 }
      expect(paletteKey(enter, busy)).toEqual({ alternative })
      expect(paletteKey(enter, { ...busy, early: true })).toEqual({ select: 2, alternative })
      expect(paletteKey(enter, state)).toEqual({ select: 0, alternative })
    }
  })
})

describe("CommandPalette picks", () => {
  const text = option("New", { takesText: true })
  const menu = option("More", { children: [] })
  const run = () => {}

  it("ignores a missing row and explains disabled rows before entering a level", () => {
    expect(paletteChoice(undefined, undefined, "", false, false)).toBeUndefined()
    expect(paletteChoice({ ...menu, disabledReason: "Offline" }, undefined, "", false, false))
      .toEqual({ notice: "Offline" })
    expect(paletteChoice(menu, undefined, "", false, false)).toBe("enter")
    expect(paletteChoice(text, undefined, "find", false, false)).toBe("enter")
  })

  it("prompts again on blank text and restores only the same open empty prompt", () => {
    expect(paletteChoice(text, text, "  ", false, false)).toEqual({ repeat: false })
    expect(paletteChoice(text, text, "", true, false)).toEqual({ repeat: true })
    expect(restoreTextPrompt(true, text, text, "  ")).toBe(true)
    expect(restoreTextPrompt(false, text, text, "")).toBe(false)
    expect(restoreTextPrompt(true, undefined, text, "")).toBe(false)
    expect(restoreTextPrompt(true, text, text, "a")).toBe(false)
  })

  it("trims text only for a text pick and keeps open only commands with a run callback", () => {
    expect(paletteChoice(text, text, "  note  ", false, true)).toEqual({
      action: "select",
      details: { alternative: true, text: "note" },
    })
    for (
      const [props, action] of [
        [{ run, keepOpen: true }, "keep"],
        [{ run }, "run"],
        [{ keepOpen: true }, "select"],
      ] as const
    ) {
      expect(paletteChoice(option("Open", props), undefined, "find", false, false))
        .toEqual({ action, details: { alternative: false } })
    }
  })

  it("picks the alternative on Ctrl, Meta or middle click and ignores right click", () => {
    const click = { type: "click", button: 0, ctrlKey: false, metaKey: false }
    expect(paletteClick(click)).toBe(false)
    expect(paletteClick({ ...click, ctrlKey: true })).toBe(true)
    expect(paletteClick({ ...click, metaKey: true })).toBe(true)
    expect(paletteClick({ ...click, type: "auxclick", button: 1 })).toBe(true)
    expect(paletteClick({ ...click, type: "auxclick", button: 2 })).toBeUndefined()
  })
})

describe("commandPaletteLeavesSubmenu", () => {
  const key = (name: string) => ({ key: name, altKey: false, ctrlKey: false, metaKey: false })

  it("leaves an empty submenu on a plain non-repeat Backspace", () => {
    expect(commandPaletteLeavesSubmenu(key("Backspace"), "", true)).toBe(true)
    expect(commandPaletteLeavesSubmenu(key("Backspace"), "a", true)).toBe(false)
    expect(commandPaletteLeavesSubmenu(key("Backspace"), "", false)).toBe(false)
    expect(commandPaletteLeavesSubmenu(key("Delete"), "", true)).toBe(false)
  })

  it("stays in the submenu on repeated or modified Backspace", () => {
    expect(commandPaletteLeavesSubmenu({ ...key("Backspace"), repeat: true }, "", true)).toBe(false)
    expect(commandPaletteLeavesSubmenu({ ...key("Backspace"), altKey: true }, "", true)).toBe(false)
    expect(commandPaletteLeavesSubmenu({ ...key("Backspace"), ctrlKey: true }, "", true)).toBe(
      false,
    )
    expect(commandPaletteLeavesSubmenu({ ...key("Backspace"), metaKey: true }, "", true)).toBe(
      false,
    )
  })
})
