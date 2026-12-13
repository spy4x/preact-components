import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { render } from "preact-render-to-string"
import type { ComponentChildren } from "preact"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { IconHome } from "@spy4x/preact-icons"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import uiDe from "@spy4x/preact-ui/i18n/de"
import uiEn from "@spy4x/preact-ui/i18n/en"
import { AccountMenu } from "./account-menu.tsx"
import { AppShell } from "./app-shell.tsx"
import { AuthForm } from "./auth-form.tsx"
import { Calendar, describeCalendarDay } from "./calendar.tsx"
import {
  ConflictChooser,
  type ConflictItem,
  DEFAULT_CONFLICT_CHOOSER_LABELS,
} from "./conflict-chooser.tsx"
import systemAr from "./i18n/ar.ts"
import systemDe from "./i18n/de.ts"
import systemEn from "./i18n/en.ts"
import systemEs from "./i18n/es.ts"
import systemPtBr from "./i18n/pt-BR.ts"
import systemRu from "./i18n/ru.ts"
import { DEFAULT_INSTALL_PROMPT_LABELS } from "./install-prompt.tsx"
import { DEFAULT_MAILED_CODE_STEP_LABELS } from "./mailed-code-step.tsx"
import { DEFAULT_PUSH_SETTINGS_LABELS } from "./push-settings.tsx"
import { Rail, RailEntry } from "./rail.tsx"
import { DEFAULT_SAVED_COPY_NOTICE_LABELS } from "./saved-copy-notice.tsx"
import { SettingsLayout } from "./settings-layout.tsx"
import { Shell } from "./shell.tsx"
import { SiteHeader } from "./site-header.tsx"
import { DEFAULT_SW_UPDATER_LABELS } from "./sw-updater.tsx"
import { DEFAULT_SYNC_STATUS_LABELS, SyncStatus } from "./sync-status.tsx"
import { DEFAULT_UNSENT_CHANGES_DIALOG_LABELS } from "./unsent-changes-dialog.tsx"

const FULL_ENGLISH = createTranslator({
  language: "en",
  catalogs: [{ source: uiEn }, { source: systemEn }],
})

const ARABIC = createTranslator({
  language: "ar",
  catalogs: [{ source: systemEn, translation: systemAr }],
})

const GERMAN = createTranslator({
  language: "de",
  catalogs: [{ source: uiEn, translation: uiDe }, { source: systemEn, translation: systemDe }],
})

const RUSSIAN = createTranslator({
  language: "ru",
  catalogs: [{ source: systemEn, translation: systemRu }],
})

function inGerman(children: ComponentChildren): string {
  return render(<I18nContext.Provider value={GERMAN}>{children}</I18nContext.Provider>)
}

/** The accessible names of the calendar's days, by date. */
function dayNames(html: string): Record<string, string> {
  const names: Record<string, string> = {}
  for (const match of html.matchAll(/<[^>]*data-calendar-date="([\d-]+)"[^>]*>/g)) {
    const label = match[0].match(/aria-label="([^"]*)"/)
    if (label) names[match[1]] = label[1]
  }
  return names
}

describe("the system components under a translator", () => {
  it("name each calendar day by its reason in the translator's words", () => {
    const html = inGerman(
      <Calendar
        monthAnchor="2026-08-01"
        minDate="2026-08-03"
        maxDate="2026-08-20"
        today="2026-08-03"
        availableByDate={{ "2026-08-04": 3, "2026-08-05": 0 }}
      />,
    )
    const names = dayNames(html)
    // The words after the day's own label, which the calendar formats from the date.
    const dayOf = (date: string) => names[date]?.split(" – ")[1]
    expect({
      past: dayOf("2026-08-01"),
      count: dayOf("2026-08-04"),
      noneLeft: dayOf("2026-08-05"),
      after: dayOf("2026-08-21"),
    }).toEqual({
      past: "vorbei",
      count: "3 frei",
      noneLeft: "ausgebucht",
      after: "zu weit in der Zukunft",
    })
    expect(html).toContain(`aria-label="${systemDe["Calendar.nextMonth"]}: `)
  })

  it("pick the plural form of a counted day and of the unread counter", () => {
    const spanish = createTranslator({
      language: "es",
      catalogs: [{ source: systemEn, translation: systemEs }],
    })
    const html = render(
      <I18nContext.Provider value={spanish}>
        <Calendar
          monthAnchor="2026-08-01"
          minDate="2026-08-03"
          maxDate="2026-08-20"
          today="2026-08-03"
          availableByDate={{ "2026-08-04": 1, "2026-08-05": 2 }}
        />
      </I18nContext.Provider>,
    )
    const names = dayNames(html)
    expect([names["2026-08-04"]?.split(": ")[1], names["2026-08-05"]?.split(": ")[1]])
      .toEqual(["1 disponible", "2 disponibles"])
    const portuguese = createTranslator({
      language: "pt-BR",
      catalogs: [{ source: systemEn, translation: systemPtBr }],
    })
    expect([1, 3].map((count) => portuguese.t("AppShell.counter", { count })))
      .toEqual(["1 não lida", "3 não lidas"])
  })

  it("say offline alone, or offline with the waiting count, as two messages", () => {
    const inRussian = (pending: number) =>
      render(
        <I18nContext.Provider value={RUSSIAN}>
          <SyncStatus online={false} pending={pending} />
        </I18nContext.Provider>,
      )
    expect(inRussian(0)).toContain("Нет сети<")
    expect(inRussian(5)).toContain("Нет сети, 5 изменений ждут отправки")
  })

  it("explain each conflict reason in the translator's words", () => {
    const conflicts: ConflictItem[] = [
      { id: "1", label: "A", reason: "version", canKeepMine: true },
      { id: "2", label: "B", reason: "gone", canKeepMine: true },
      { id: "3", label: "C", reason: "rejected", canKeepMine: true },
    ]
    const html = inGerman(
      <ConflictChooser conflicts={conflicts} onKeepMine={() => {}} onUseTheirs={() => {}} />,
    )
    for (const reason of ["version", "gone", "rejected"] as const) {
      expect(html).toContain(systemDe[`ConflictChooser.explanation.${reason}`])
      expect(html).toContain(systemDe[`ConflictChooser.keepMine.${reason}`])
      expect(html).toContain(systemDe[`ConflictChooser.useTheirs.${reason}`])
    }
    expect(html).toContain("Andere Version übernehmen")
    const ruHtml = render(
      <I18nContext.Provider value={RUSSIAN}>
        <ConflictChooser conflicts={conflicts} onKeepMine={() => {}} onUseTheirs={() => {}} />
      </I18nContext.Provider>,
    )
    expect(ruHtml).toContain("Взять их версию")
  })

  it("name a counted rail entry in Arabic with an Arabic comma", () => {
    const railHtml = render(
      <I18nContext.Provider value={ARABIC}>
        <Rail
          items={[{ key: "inbox", label: "البريد", href: "/inbox", counter: 3 }]}
          moreTab={{ counter: 4 }}
          top={(place) =>
            place === "rail"
              ? (
                <RailEntry
                  item={{ key: "alerts", label: "التنبيهات", href: "/alerts", counter: 2 }}
                  place="rail"
                />
              )
              : null}
        >
          page
        </Rail>
      </I18nContext.Provider>,
    )
    expect(railHtml).toContain(
      `aria-label="${ARABIC.t("Rail.countedName", { label: "البريد", counter: "3" })}"`,
    )
    expect(railHtml).toContain(
      `aria-label="${ARABIC.t("Rail.countedName", { label: "التنبيهات", counter: "2" })}"`,
    )
    expect(railHtml).toContain(
      `aria-label="${
        ARABIC.t("Rail.countedName", { label: systemAr["Rail.more"], counter: "4" })
      }"`,
    )
    const plainRail = railHtml.replaceAll(/[\u2068\u2069]/g, "")
    expect(plainRail).toContain(`aria-label="البريد، 3"`)
    expect(plainRail).toContain(`aria-label="التنبيهات، 2"`)
    expect(plainRail).toContain(`aria-label="${systemAr["Rail.more"]}، 4"`)
    expect(plainRail).not.toContain(`aria-label="البريد, 3"`)

    const shellHtml = render(
      <I18nContext.Provider value={ARABIC}>
        <AppShell
          items={[{ key: "home", label: "الرئيسية", href: "/", Icon: IconHome }]}
          account={{ user: { name: "ندى" }, items: [] }}
          notifications={{ href: "/notifications", unread: 3 }}
        >
          page
        </AppShell>
      </I18nContext.Provider>,
    )
    const plainShell = shellHtml.replaceAll(/[\u2068\u2069]/g, "")
    expect(plainShell).toContain(
      `aria-label="${systemAr["AppShell.notifications"]}، ${
        ARABIC.t("AppShell.counter", { count: 3 }).replaceAll(/[\u2068\u2069]/g, "")
      }"`,
    )
  })
})

describe("system English defaults match system/i18n/en.ts", () => {
  it("keeps every exported DEFAULT_*_LABELS object and describeCalendarDay equal to en.ts", () => {
    const check = (
      key: keyof typeof systemEn,
      actual: string,
      values?: Record<string, unknown>,
    ) => {
      expect(actual).toBe(FULL_ENGLISH.t(key, values as Record<string, string | number>))
    }

    for (const [field, value] of Object.entries(DEFAULT_INSTALL_PROMPT_LABELS)) {
      check(`InstallPrompt.${field}` as keyof typeof systemEn, value)
    }
    for (const [field, value] of Object.entries(DEFAULT_PUSH_SETTINGS_LABELS)) {
      check(`PushSettings.${field}` as keyof typeof systemEn, value)
    }
    for (const [field, value] of Object.entries(DEFAULT_MAILED_CODE_STEP_LABELS)) {
      if (typeof value === "string") {
        check(`MailedCodeStep.${field}` as keyof typeof systemEn, value)
      }
    }
    for (const count of [1, 2]) {
      check("MailedCodeStep.expires", DEFAULT_MAILED_CODE_STEP_LABELS.expires(count), { count })
    }

    check("SavedCopyNotice.title", DEFAULT_SAVED_COPY_NOTICE_LABELS.title)
    check("SavedCopyNotice.body", DEFAULT_SAVED_COPY_NOTICE_LABELS.body("10:00"), {
      time: "10:00",
    })

    check("SWUpdater.message", DEFAULT_SW_UPDATER_LABELS.message)
    check("SWUpdater.reloadLabel", DEFAULT_SW_UPDATER_LABELS.reload)
    check("SWUpdater.dismissLabel", DEFAULT_SW_UPDATER_LABELS.dismiss)

    check("SyncStatus.synced", DEFAULT_SYNC_STATUS_LABELS.synced)
    check("SyncStatus.retry", DEFAULT_SYNC_STATUS_LABELS.retry)
    check("SyncStatus.failed", DEFAULT_SYNC_STATUS_LABELS.failed(1))
    check("SyncStatus.syncing", DEFAULT_SYNC_STATUS_LABELS.syncing(1))
    check("SyncStatus.offline", DEFAULT_SYNC_STATUS_LABELS.offline(0))
    for (const count of [1, 2]) {
      check("SyncStatus.offlineWaiting", DEFAULT_SYNC_STATUS_LABELS.offline(count), { count })
      check("SyncStatus.waiting", DEFAULT_SYNC_STATUS_LABELS.waiting(count), { count })
    }

    check("ConflictChooser.resolved", DEFAULT_CONFLICT_CHOOSER_LABELS.resolved)
    check("ConflictChooser.failed", DEFAULT_CONFLICT_CHOOSER_LABELS.failed)
    for (const count of [1, 2]) {
      check("ConflictChooser.heading", DEFAULT_CONFLICT_CHOOSER_LABELS.heading(count), { count })
    }
    for (const reason of ["version", "gone", "rejected"] as const) {
      check(
        `ConflictChooser.explanation.${reason}`,
        DEFAULT_CONFLICT_CHOOSER_LABELS.explanation[reason],
      )
      check(
        `ConflictChooser.keepMine.${reason}`,
        DEFAULT_CONFLICT_CHOOSER_LABELS.keepMine[reason],
      )
      check(
        `ConflictChooser.useTheirs.${reason}`,
        DEFAULT_CONFLICT_CHOOSER_LABELS.useTheirs[reason],
      )
    }

    for (const [field, value] of Object.entries(DEFAULT_UNSENT_CHANGES_DIALOG_LABELS)) {
      if (typeof value === "string") {
        check(`UnsentChangesDialog.${field}` as keyof typeof systemEn, value)
      }
    }
    check("UnsentChangesDialog.progress", DEFAULT_UNSENT_CHANGES_DIALOG_LABELS.progress(1, 3), {
      sent: 1,
      total: 3,
    })
    for (const count of [1, 2]) {
      check("UnsentChangesDialog.title", DEFAULT_UNSENT_CHANGES_DIALOG_LABELS.title(count), {
        count,
      })
      check(
        "UnsentChangesDialog.conflicts",
        DEFAULT_UNSENT_CHANGES_DIALOG_LABELS.conflicts(count),
        { count },
      )
      check(
        "UnsentChangesDialog.needsChoiceTitle",
        DEFAULT_UNSENT_CHANGES_DIALOG_LABELS.needsChoiceTitle(count),
        { count },
      )
      check(
        "UnsentChangesDialog.needsChoiceBody",
        DEFAULT_UNSENT_CHANGES_DIALOG_LABELS.needsChoiceBody(count),
        { count },
      )
    }

    const baseDay = {
      date: "2026-08-04",
      label: "4 Aug",
      inMonth: true,
      selected: false,
      today: false,
      disabled: true,
      availableCount: undefined,
    }
    check("Calendar.day.past", describeCalendarDay({ ...baseDay, reason: "past" }), {
      label: "4 Aug",
    })
    check("Calendar.day.after", describeCalendarDay({ ...baseDay, reason: "after" }), {
      label: "4 Aug",
    })
    check("Calendar.day.noneLeft", describeCalendarDay({ ...baseDay, reason: "none-left" }), {
      label: "4 Aug",
    })
    check("Calendar.day.unavailable", describeCalendarDay({ ...baseDay, reason: "unavailable" }), {
      label: "4 Aug",
    })
    check(
      "Calendar.day.available",
      describeCalendarDay({ ...baseDay, disabled: false, reason: null }),
      { label: "4 Aug" },
    )
    for (const count of [1, 2]) {
      check(
        "Calendar.day.availableCount",
        describeCalendarDay({ ...baseDay, disabled: false, reason: null, availableCount: count }),
        { label: "4 Aug", count },
      )
    }
  })

  it("renders the same English with the English catalog as without a provider across states", () => {
    const language = { languages: ["en"] as const, current: "en", onChange: () => {} }
    const fixtures: (() => ComponentChildren)[] = [
      () => (
        <AccountMenu
          user={{ name: "Ada" }}
          items={[]}
          language={language}
          onThemeChange={() => {}}
        />
      ),
      () => (
        <AppShell
          items={[{ key: "home", label: "Home", href: "/", Icon: IconHome }]}
          account={{
            user: { name: "Ada" },
            tag: "Admin",
            items: [],
            language,
            onThemeChange: () => {},
          }}
          notifications={{ href: "/notifications", unread: 1 }}
          connection="closed"
        >
          page
        </AppShell>
      ),
      () => (
        <AppShell
          items={[{ key: "home", label: "Home", href: "/", Icon: IconHome }]}
          account={{ user: { name: "Ada" }, items: [] }}
          notifications={{ href: "/notifications", unread: 3 }}
          connection="reconnecting"
        >
          page
        </AppShell>
      ),
      () => (
        <AppShell
          items={[{ key: "home", label: "Home", href: "/", Icon: IconHome }]}
          account={{ user: { name: "Ada" }, items: [] }}
          connection="idle"
        >
          page
        </AppShell>
      ),
      () => <AuthForm mode="sign-in" step="credentials" onModeChange={() => {}} />,
      () => <AuthForm mode="sign-up" step="credentials" onModeChange={() => {}} busy />,
      () => <AuthForm mode="sign-in" step="one-time-code" />,
      () => (
        <Calendar
          monthAnchor="2026-08-01"
          minDate="2026-08-03"
          maxDate="2026-08-20"
          today="2026-08-03"
          availableByDate={{ "2026-08-04": 1, "2026-08-05": 2, "2026-08-06": 0 }}
        />
      ),
      () => (
        <Rail
          items={[{ key: "inbox", label: "Inbox", href: "/inbox", counter: 3 }]}
          moreTab={{ counter: 2 }}
          top={() => <span />}
        >
          page
        </Rail>
      ),
      () => (
        <SettingsLayout
          title="Settings"
          href="/settings"
          sections={[{ id: "profile", label: "Profile", href: "/settings/profile" }]}
          current="profile"
        >
          body
        </SettingsLayout>
      ),
      () => (
        <Shell
          navItems={[{ name: "Home", href: "/" }]}
          brand="App"
          user={{ name: "Ada" }}
          onCollapsedChange={() => {}}
        >
          body
        </Shell>
      ),
      () => <SiteHeader brand="Site" links={[{ label: "Docs", href: "/docs" }]} />,
    ]
    for (const fixture of fixtures) {
      expect(render(<I18nContext.Provider value={FULL_ENGLISH}>{fixture()}</I18nContext.Provider>))
        .toBe(render(<>{fixture()}</>))
    }
  })
})
