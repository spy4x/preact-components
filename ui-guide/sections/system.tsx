/**
 * The System section: every one of the package's components, live.
 *
 * Two of them are platform integration, and their cards are reduced on purpose:
 *
 * - **`SEOHead` returns `<title>`, `<meta>` and `<link>` tags.** Rendered inside a card it would put
 *   a second `<title>` into the document body, and the browser reads the first `<title>` anywhere
 *   as `document.title`, which would rename the host app's page. The card shows `seoHeadTags`, the
 *   exported data the component maps over, instead.
 * - **`SWUpdater` renders an empty live region until a waiting worker is found.** Its card has three
 *   parts: the component mounted against a container that exists only in this page (so the empty
 *   region is there from page load and nothing is registered with the browser); `watchForUpdate`
 *   run on a fake registration in each branch; and the component against a real worker, which only
 *   a visitor's press installs, because this catalogue is published. That worker (`sw-demo/sw.js`)
 *   has no `fetch` handler, no cache and no `clients.claim()`, and its scope is a directory below
 *   this page, so this page is never controlled by it.
 *
 * Every date is injected: the calendars take `today` and `timeZone` as props and are pinned to
 * `2026-03-10` in `UTC`. The two calendar owners that refuse or answer late count what they were
 * asked and what they did, because "the month did not change" is otherwise indistinguishable from a
 * key press that never arrived.
 *
 * The `data-e2e` hooks throughout are what `pages/checks/system.ts` drives in a real browser.
 */

import {
  IconAlertTriangle,
  IconBell,
  IconBookOpen,
  IconBriefcase,
  IconCalendar,
  IconChartPie,
  IconCheckCircle,
  IconCog6Tooth,
  IconCreditCard,
  IconDocumentText,
  IconFlag,
  IconFolder,
  IconGlobe,
  IconHome,
  IconMail,
  IconPencilSquare,
  IconSearch,
  IconShieldCheck,
  IconUsers,
  IconWrench,
} from "@spy4x/preact-icons"
import {
  AuthForm,
  type AuthFormError,
  type AuthMode,
  type AuthStep,
} from "@spy4x/preact-system/auth-form"
import { Calendar } from "@spy4x/preact-system/calendar"
import type { PageHead } from "@spy4x/preact-system/head"
import { seoHeadTags } from "@spy4x/preact-system/seo-head"
import {
  AccountMenu,
  type AccountMenuItem,
  type AccountMenuTheme,
} from "@spy4x/preact-system/account-menu"
import {
  RailShell,
  type RailShellItem,
  type RailShellSidebarPlace,
} from "@spy4x/preact-system/rail-shell"
import {
  Rail,
  RailCell,
  RailEntry,
  railFocusRing,
  type RailItem,
  type RailPlace,
  type RailVariant,
} from "@spy4x/preact-system/rail"
import {
  AppShell,
  type AppShellConnection,
  type AppShellItem,
} from "@spy4x/preact-system/app-shell"
import { Shell } from "@spy4x/preact-system/shell"
import { SiteFooter } from "@spy4x/preact-system/site-footer"
import { SiteHeader } from "@spy4x/preact-system/site-header"
import { LanguagePicker } from "@spy4x/preact-ui/language-picker"
import { Checkbox } from "@spy4x/preact-ui/checkbox"
import { readStateInit, StateInit } from "@spy4x/preact-system/state-init"
import {
  type ContainerLike,
  type RegistrationLike,
  SWUpdater,
  watchForUpdate,
  type WorkerLike,
} from "@spy4x/preact-system/sw-updater"
import { ConflictChooser, type ConflictItem } from "@spy4x/preact-system/conflict-chooser"
import { InstallPrompt } from "@spy4x/preact-system/install-prompt"
import { MailedCodeStep } from "@spy4x/preact-system/mailed-code-step"
import { SyncStatus } from "@spy4x/preact-system/sync-status"
import { SavedCopyNotice } from "@spy4x/preact-system/saved-copy-notice"
import {
  UnsentChangesDialog,
  type UnsentChangesState,
} from "@spy4x/preact-system/unsent-changes-dialog"
import { createInstallPrompt, type InstallPromptEvent } from "@spy4x/preact-signals/install-prompt"
import {
  Avatar,
  Button,
  Cluster,
  Dropdown,
  DropdownItem,
  Field,
  Grid,
  Modal,
  Select,
  Stack,
  Timeline,
  type TimelineItem,
} from "@spy4x/preact-ui"
import { makeStorage } from "@spy4x/platform/browser/storage"
import { batch, type ReadonlySignal, useSignal } from "@preact/signals"
import { createHotkeyListener } from "@spy4x/preact-ui/hotkeys"
import { type } from "arktype"
import type { ComponentChildren } from "preact"
import { useEffect, useRef } from "preact/hooks"
import type { DemoFragment } from "../registry.ts"
import { DEMO_LANGUAGES, InDemoLanguage, useDemoLanguage } from "./language-demo.tsx"

/** One captioned part of a card whose demo shows several things side by side. */
function Part({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <Stack gap="sm">
      <h4 class="text-xs font-semibold text-muted">{title}</h4>
      {children}
    </Stack>
  )
}

/** The muted line of text a demo prints its state or its instructions in. */
const NOTE = "text-xs text-muted"

/**
 * A page head with every optional tag populated, so the card shows the whole set, not a subset.
 *
 * The canonical address carries a fragment on purpose: the tag set below is the proof that one is
 * dropped before it is published, and that the `BreadcrumbList` identifier ends up with a single
 * `#` rather than two.
 */
const pageHead: PageHead = {
  title: "Blue widget — Acme",
  description: "Specifications, prices and reviews for the blue widget.",
  canonical: "https://example.com/products/widgets/12#reviews",
  ogImage: "https://example.com/og/widgets.png",
  imageAlt: "A blue widget on a desk",
  imageWidth: 1200,
  imageHeight: 630,
  ogType: "article",
  siteName: "Acme",
  twitterSite: "@acme",
  twitterCreator: "@jane",
  locale: "en_GB",
  alternates: [{
    lang: "ru",
    url: "https://example.com/ru/products/widgets/12",
    ogLocale: "ru_RU",
  }],
  jsonLd: [{ "@type": "Organization", name: "Acme" }],
  crumbs: [
    { name: "Home", href: "/" },
    { name: "Widgets", href: "/products/widgets" },
    { name: "Blue widget" },
  ],
}

/**
 * The tag set as the text a reader can compare against the usage block.
 *
 * `JSON.stringify` on `HeadTag`s rather than on arbitrary props: the helper returns
 * `{ tag, attrs, text? }` records in document order, so this is the component's own data shown
 * without pretending the host page's head is being managed.
 */
function SeoHeadTagList() {
  return (
    <Stack gap="sm">
      <p class={NOTE}>
        {seoHeadTags(pageHead).length} tags, in document order: the array{" "}
        <code>&lt;SEOHead /&gt;</code> renders.
      </p>
      <pre
        class="max-h-72 overflow-auto font-mono text-xs text-foreground"
        role="group"
        aria-label="The tags SEOHead renders"
        tabindex={0}
        data-e2e="seo-head-tags"
      >
        <code>{JSON.stringify(seoHeadTags(pageHead), null, 2)}</code>
      </pre>
    </Stack>
  )
}

/** A worker that reports the state the watcher asks about. */
function fakeWorker(state: string): WorkerLike {
  return {
    state,
    postMessage: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }
}

/** A registration double carrying one handler per event type, so the card can fire them by hand. */
function fakeRegistration(init: {
  waiting?: WorkerLike | null
  installing?: WorkerLike | null
} = {}): RegistrationLike & { fire(type: string): void } {
  const handlers = new Map<string, Array<() => void>>()
  const registration = {
    waiting: init.waiting ?? null,
    installing: init.installing ?? null,
    addEventListener: (type: string, listener: () => void) => {
      handlers.set(type, [...(handlers.get(type) ?? []), listener])
    },
    removeEventListener: (type: string, listener: () => void) => {
      handlers.set(type, (handlers.get(type) ?? []).filter((entry) => entry !== listener))
    },
    fire: (type: string) => {
      for (const listener of handlers.get(type) ?? []) listener()
    },
  }
  return registration
}

/**
 * A worker double that really dispatches `statechange` to whoever listened for it.
 *
 * {@link fakeWorker} ignores its listeners, which is enough for a scenario that only reads
 * `state`. The card below needs the other half: `watchForUpdate` subscribes to the installing
 * worker and reports the update from that event, so a double that swallows the subscription can
 * never produce an update at all.
 */
function scriptedWorker(state: string): WorkerLike & { emit(type: string): void } {
  const handlers = new Map<string, Array<() => void>>()
  return {
    state,
    postMessage: () => {},
    addEventListener: (type: string, listener: () => void) => {
      handlers.set(type, [...(handlers.get(type) ?? []), listener])
    },
    removeEventListener: (type: string, listener: () => void) => {
      handlers.set(type, (handlers.get(type) ?? []).filter((entry) => entry !== listener))
    },
    emit: (type: string) => {
      for (const listener of handlers.get(type) ?? []) listener()
    },
  }
}

/** A container the card owns, plus the button that makes an update ready inside it. */
interface QuietRig {
  /** Handed to `SWUpdater` as its `container` prop, so `navigator` is never consulted. */
  container: ContainerLike
  /** Run one complete install → installed cycle, which is what reports an update. */
  announce(): void
  /**
   * Fire the last announced worker's events again, `updatefound` and `statechange` both.
   *
   * No browser does this today, and that is why it is a button: the watcher reports each waiting
   * worker once, so a repeat of the same worker's events must not bring back a bar the visitor
   * dismissed for it. Returns whether there was a worker to repeat.
   */
  repeat(): boolean
}

/**
 * A service-worker container that exists only in this page.
 *
 * Nothing here reaches the browser's own registry: `register` answers with a registration object
 * the card built, so mounting `SWUpdater` against it installs no worker and leaves no state behind
 * when the visitor navigates away. That is what makes it safe to mount this one on page load,
 * which the live demo further down deliberately is not — and being mounted on page load is the
 * only way to show the thing this card is about, a live region that is already in the page before
 * there is anything to announce.
 *
 * `controller` is set, because a registration with nothing controlling the page is a *first*
 * install and `watchForUpdate` stays silent through those on purpose.
 */
function quietRig(): QuietRig {
  const registration = fakeRegistration()
  let last: ReturnType<typeof scriptedWorker> | undefined
  return {
    container: {
      controller: {},
      register: () => Promise.resolve(registration),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    announce: () => {
      const worker = scriptedWorker("installing")
      last = worker
      registration.installing = worker
      registration.fire("updatefound")
      worker.state = "installed"
      worker.emit("statechange")
    },
    repeat: () => {
      if (!last) return false
      registration.installing = last
      registration.fire("updatefound")
      last.emit("statechange")
      return true
    },
  }
}

/** The message this card announces. Not the component's English default, on purpose. */
const QUIET_MESSAGE = "A newer catalogue build is ready"

/**
 * The live region before, during and after there is something to say.
 *
 * This is the card for the component's contract rather than for its plumbing. `SWUpdater` is
 * mounted here from page load, against a container that exists only in this page, so the empty
 * live region it always renders can be seen — and measured — with nothing waiting anywhere. The
 * button then runs a whole install cycle through `watchForUpdate`, which is what puts the message
 * *into* the region that was already there, rather than putting a region carrying a message into
 * the page. That difference is the whole reason the component is shaped this way, and it is not
 * visible: the region is an empty element, and what proves the message arrived as a
 * change to it is `pages/checks/system.ts`, which parks a reference to the element and a
 * `MutationObserver` on it before pressing the button.
 *
 * The bar is laid out `static` here so it sits inside the card. Shipped, it is `fixed` across the
 * top of the window, which the live demo below shows; inside the card it can be compared against
 * an empty region that reserves no height at all.
 *
 * Dismissing it and pressing the button again is the other half of the contract: the message has
 * to leave the region and arrive again, because a visitor who put one version away still has to
 * be told about the next one. The second button is the limit of that: it fires the same worker's
 * events a second time, and a dismissed bar stays dismissed, because the watcher reports each
 * waiting worker once.
 */
function SwUpdaterQuietDemo() {
  const announcements = useSignal(0)
  const repeats = useSignal(0)
  const reloads = useSignal(0)
  const rig = useRef<QuietRig | null>(null)
  rig.current ??= quietRig()

  return (
    <div data-e2e="sw-quiet">
      <Stack gap="sm">
        <p class={NOTE}>
          Mounted now with nothing waiting, it renders an empty live region. The first button makes
          an update ready inside that same element; the second fires that update's events again,
          which leaves a dismissed bar dismissed. Dismiss returns focus to the control you came
          from, or to the live region if that control can no longer take focus.
        </p>
        <Cluster>
          <Button
            variant="outline"
            size="sm"
            data-e2e="sw-quiet-announce"
            onClick={() => {
              rig.current?.announce()
              announcements.value++
            }}
          >
            Make an update ready
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-e2e="sw-quiet-repeat"
            onClick={() => {
              if (rig.current?.repeat()) repeats.value++
            }}
          >
            Repeat that update's events
          </Button>
          <span class={NOTE}>
            announced <span data-e2e="sw-quiet-count">{announcements.value}</span> times, repeated
            {" "}
            <span data-e2e="sw-quiet-repeats">{repeats.value}</span> times, reload port called{" "}
            <span data-e2e="sw-quiet-reloads">{reloads.value}</span> times
          </span>
        </Cluster>
      </Stack>
      {/* Block flow on purpose: in a flex or grid parent the empty region would still cost a gap. */}
      <SWUpdater
        container={rig.current.container}
        labels={{ message: QUIET_MESSAGE }}
        reload={() => reloads.value++}
        class="static mt-4 shadow-none"
      />
    </div>
  )
}

/** A container whose registration waits for a button, which makes it succeed or fail. */
interface HandlersRig {
  /** Handed to `SWUpdater` as its `container` prop. */
  container: ContainerLike
  /** Let the registration succeed, then run one install cycle, which reports an update. */
  succeed(): void
  /** Let the registration fail. */
  fail(): void
}

/** Build a {@link HandlersRig}. Only the first of `succeed` and `fail` does anything. */
function handlersRig(): HandlersRig {
  const registration = fakeRegistration()
  let settle: ((ok: boolean) => void) | undefined
  const registered = new Promise<RegistrationLike>((resolve, reject) => {
    settle = (ok) =>
      ok ? resolve(registration) : reject(new Error("The demo's registration failed"))
  })
  const once = (ok: boolean) => {
    const run = settle
    settle = undefined
    run?.(ok)
    return Boolean(run)
  }
  return {
    container: {
      controller: {},
      register: () => registered,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    succeed: () => {
      if (!once(true)) return
      // `SWUpdater` subscribed to the registration first, so it is watching by the time this runs.
      void registered.then(() => {
        const worker = scriptedWorker("installing")
        registration.installing = worker
        registration.fire("updatefound")
        worker.state = "installed"
        worker.emit("statechange")
      })
    },
    fail: () => void once(false),
  }
}

/**
 * `SWUpdater` whose `onUpdate` and `onError` change after it mounted.
 *
 * Its registration waits for a button. "Use the second handlers" passes new callbacks first, and
 * the line beside the buttons names the handler that ran, so a component still calling the
 * callbacks of its first render shows "first".
 */
function SwUpdaterHandlersDemo() {
  const second = useSignal(false)
  const ran = useSignal("no handler yet")
  const rig = useRef<HandlersRig | null>(null)
  rig.current ??= handlersRig()
  const handler = second.value ? "second" : "first"

  return (
    <div data-e2e="sw-handlers">
      <Cluster>
        <Button
          variant="outline"
          size="sm"
          data-e2e="sw-handlers-swap"
          aria-pressed={second.value}
          onClick={() => (second.value = true)}
        >
          Use the second handlers
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="sw-handlers-succeed"
          onClick={() => rig.current?.succeed()}
        >
          Register, then make an update ready
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="sw-handlers-fail"
          onClick={() => rig.current?.fail()}
        >
          Fail the registration
        </Button>
        <span class={NOTE} data-e2e="sw-handlers-ran">{ran.value}</span>
      </Cluster>
      <SWUpdater
        container={rig.current.container}
        onUpdate={() => (ran.value = `onUpdate: ${handler}`)}
        onError={() => (ran.value = `onError: ${handler}`)}
        class="static mt-4 shadow-none"
      />
    </div>
  )
}

/** One scenario of {@link SwUpdaterDemo}: what it is called, and what it does. */
interface UpdateScenario {
  /** `data-scenario` of its button and of the log lines it writes. */
  id: string
  /** The button's text. */
  button: string
  /** The log's name for it. */
  label: string
  /** Build a registration, watch it with the real function, and play the events a browser would. */
  run: (onUpdate: () => void) => void
}

/**
 * The three branches `watchForUpdate` decides between, each played the way a browser plays it.
 *
 * The two install scenarios run the whole cycle — `updatefound`, then the installing worker's own
 * `statechange` once it is `installed` — through {@link scriptedWorker}, whose listeners really
 * run. A worker that swallowed the subscription would leave both silent, and the two would print
 * the same word although only one of them is a first install.
 */
const UPDATE_SCENARIOS: UpdateScenario[] = [
  {
    id: "waiting",
    button: "A worker is already waiting",
    label: "worker already waiting",
    run: (onUpdate) => {
      watchForUpdate(fakeRegistration({ waiting: fakeWorker("installed") }), {
        hasController: () => true,
        onUpdate,
      })
    },
  },
  {
    id: "first-install",
    button: "First install",
    label: "first install (no controller)",
    run: (onUpdate) => installCycle(false, onUpdate),
  },
  {
    id: "controlled",
    button: "Update while controlled",
    label: "update while controlled",
    run: (onUpdate) => installCycle(true, onUpdate),
  },
]

/** One install cycle on a fresh registration, with or without a worker controlling the page. */
function installCycle(controlled: boolean, onUpdate: () => void): void {
  const registration = fakeRegistration()
  watchForUpdate(registration, { hasController: () => controlled, onUpdate })
  const worker = scriptedWorker("installing")
  registration.installing = worker
  registration.fire("updatefound")
  worker.state = "installed"
  worker.emit("statechange")
}

/**
 * `watchForUpdate` driven through its waiting and install paths, with no browser and no service
 * worker.
 *
 * The demo's whole point is that this is *not* a mock of the component: it is the exact function
 * `SWUpdater` calls in its effect, given the same inputs a browser would give it, so the branch
 * that decides "first install, say nothing" versus "update waiting, show the bar" is executed here
 * rather than described. A worker already waiting and an update while controlled report; a first
 * install stays silent. `pages/checks/system.ts` presses all three and reads the log.
 */
function SwUpdaterDemo() {
  const log = useSignal<{ id: string; line: string }[]>([])

  const play = (scenario: UpdateScenario) => {
    let reports = 0
    scenario.run(() => reports++)
    const outcome = reports === 0
      ? "silent"
      : reports === 1
      ? "update reported"
      : `update reported ${reports} times`
    log.value = [...log.value, { id: scenario.id, line: `${scenario.label}: ${outcome}` }]
  }

  return (
    <Stack gap="sm">
      <Cluster>
        {UPDATE_SCENARIOS.map((scenario) => (
          <Button
            key={scenario.id}
            variant="outline"
            size="sm"
            data-e2e="sw-scenario"
            data-scenario={scenario.id}
            onClick={() => play(scenario)}
          >
            {scenario.button}
          </Button>
        ))}
      </Cluster>
      {log.value.length > 0
        ? (
          <ul data-e2e="sw-scenario-log" class="space-y-1 text-xs text-muted">
            {log.value.map((entry, index) => (
              <li key={index} data-scenario={entry.id}>{entry.line}</li>
            ))}
          </ul>
        )
        : (
          <p class={NOTE}>
            Each button runs the real function against a registration it builds on the spot.
          </p>
        )}
    </Stack>
  )
}

/** Where the demo worker is served from, relative to whatever path this guide is mounted at. */
const DEMO_SCOPE = "sw-demo/"
/** The demo worker's script, without its version marker. */
const DEMO_SCRIPT = "sw-demo/sw.js"

/** Resolve a demo asset against the page, so the card works under any base path. */
function demoUrl(path: string): string {
  return new URL(path, globalThis.location.href).href
}

/**
 * Poll until `read` returns something, or give up.
 *
 * Service-worker state machines advance on their own schedule — `active`, `waiting` and
 * `controller` all appear a beat after the promise that led to them resolves — so the card waits
 * for the state rather than assuming it.
 */
async function waitFor<T>(read: () => T | null | undefined, timeoutMs = 10_000): Promise<T | null> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = read()
    if (value) return value
    await new Promise((done) => setTimeout(done, 50))
  }
  return null
}

/**
 * `SWUpdater` against a real service worker, staged by the visitor.
 *
 * **Nothing here happens on page load.** This catalogue is a published site, and a worker installed
 * by merely opening a page would sit in real visitors' browsers; the button is the consent. What it
 * installs is `sw-demo/sw.js`, which has no `fetch` handler, opens no cache and never calls
 * `clients.claim()`, scoped to `sw-demo/` — a directory below this page, so this page is never
 * controlled by it.
 *
 * Producing the state `SWUpdater` exists for takes a real update cycle, which is the rest of what
 * the button does:
 *
 * 1. register the script with `?v=1` and wait for it to activate;
 * 2. load `sw-demo/` in a hidden frame, which that worker then controls — a new worker stays
 *    *waiting* only while the one it replaces still controls a page, and this page is not in scope;
 * 3. register the same script with `?v=2`. A different URL is a different script, so the browser
 *    installs it, and it waits behind version 1.
 *
 * Only then is `<SWUpdater>` mounted, pointed at `?v=2`. It finds the waiting worker through
 * `navigator.serviceWorker` for itself — the card passes it no container — and shows the bar.
 * Reload posts the skip-waiting message to that worker, which is what hands over. The reload port
 * is replaced by a counter, because a guide that reloaded itself would be unreadable.
 */
function SwUpdaterLiveDemo() {
  const log = useSignal<string[]>([])
  const scriptUrl = useSignal<string | null>(null)
  const scopeUrl = useSignal("")
  const reloads = useSignal(0)
  const busy = useSignal(false)
  const frame = useRef<HTMLIFrameElement | null>(null)

  const note = (line: string) => log.value = [...log.value, line]

  const stageUpdate = async () => {
    if (busy.value) return
    busy.value = true
    log.value = []
    try {
      const container = globalThis.navigator?.serviceWorker
      if (!container) {
        note("This browser has no service workers, so there is nothing to demonstrate.")
        return
      }

      const scope = demoUrl(DEMO_SCOPE)
      const first = await container.register(demoUrl(`${DEMO_SCRIPT}?v=1`), { scope })
      note(`Registered version 1 at ${new URL(scope).pathname}.`)
      if (!await waitFor(() => first.active)) {
        note("Version 1 never activated — stopping here rather than claiming an update.")
        return
      }
      note("Version 1 is active. It controls nothing yet, and never controls this page.")

      const created = document.createElement("iframe")
      created.title = "A page inside the demo worker's scope"
      created.src = scope
      created.style.cssText = "position:absolute;left:-9999px;width:0;height:0;border:0"
      document.body.appendChild(created)
      frame.current?.remove()
      frame.current = created
      await new Promise((done) => created.addEventListener("load", done, { once: true }))
      const controlled = await waitFor(() =>
        created.contentWindow?.navigator.serviceWorker.controller
      )
      note(
        controlled
          ? "A hidden frame inside the scope is now controlled by version 1."
          : "The hidden frame was not controlled — version 2 will activate instead of waiting.",
      )

      const second = await container.register(demoUrl(`${DEMO_SCRIPT}?v=2`), { scope })
      const waiting = await waitFor(() => second.waiting)
      if (!waiting) {
        note("Version 2 took over immediately, so nothing is waiting and there is no bar to show.")
        return
      }

      note("Version 2 is installed and waiting. <SWUpdater> mounts below and finds it itself.")
      scopeUrl.value = scope
      scriptUrl.value = demoUrl(`${DEMO_SCRIPT}?v=2`)
    } catch (error) {
      note(`The demo could not stage an update: ${error}`)
    } finally {
      busy.value = false
    }
  }

  const reset = async () => {
    scriptUrl.value = null
    reloads.value = 0
    frame.current?.remove()
    frame.current = null
    const container = globalThis.navigator?.serviceWorker
    const registration = await container?.getRegistration(demoUrl(DEMO_SCOPE))
    if (registration) await registration.unregister()
    log.value = ["Reset: this page has no service worker registered any more."]
  }

  return (
    <Stack gap="sm">
      <Cluster>
        <Button variant="outline" size="sm" data-e2e="sw-install" onClick={stageUpdate}>
          Install a worker and stage an update
        </Button>
        <Button variant="outline" size="sm" data-e2e="sw-reset" onClick={reset}>
          Unregister and reset
        </Button>
        <span class={NOTE}>
          reload port called <span data-e2e="sw-reloads">{reloads.value}</span> times
        </span>
      </Cluster>
      <ul class="space-y-1 text-xs text-muted" data-e2e="sw-log">
        {log.value.map((line, index) => <li key={index}>{line}</li>)}
      </ul>
      <div data-e2e="sw-mount">
        {scriptUrl.value
          ? (
            <SWUpdater
              scriptUrl={scriptUrl.value}
              scope={scopeUrl.value}
              reload={() => reloads.value++}
              onDismiss={() => note("The visitor dismissed the bar.")}
              onError={(error) => note(`Registration failed: ${error}`)}
            />
          )
          : null}
        <p class={NOTE}>
          {scriptUrl.value
            ? "<SWUpdater> is mounted. Its bar is the orange one at the top of the window."
            : "<SWUpdater> is not mounted: it registers a worker, so it waits for the button."}
        </p>
      </div>
    </Stack>
  )
}

/**
 * The same grid with both ports supplied, which is the shape its keyboard needs.
 *
 * `onSelectDate` is what turns every cell from an `<a>` into a `<button>`; `onSelectMonth` is what
 * Page Up and Page Down call, so the month this card shows is state it owns rather than a constant.
 * The horizon is a whole year for the same reason: a month arrow with nothing to show is inert, and
 * paging is only demonstrable where there is a month to page to.
 */
function CalendarInteractiveDemo() {
  const picked = useSignal("nothing picked")
  const month = useSignal("2026-03-01")

  return (
    <Stack gap="sm" data-e2e="calendar-interactive">
      <Calendar
        monthAnchor={month.value}
        minDate="2026-01-01"
        maxDate="2026-12-31"
        today="2026-03-10"
        timeZone="UTC"
        availableByDate={{ "2026-03-11": 6, "2026-03-12": 3, "2026-03-18": 2, "2026-04-14": 5 }}
        selectedDate={picked.value}
        onSelectDate={(date) => picked.value = date}
        onSelectMonth={(anchor) => month.value = anchor}
      />
      <p class={NOTE}>
        onSelectDate: <span data-e2e="calendar-picked">{picked.value}</span> · onSelectMonth:{" "}
        <span data-e2e="calendar-month">{month.value}</span>
      </p>
      <p class={NOTE}>
        The cells before the 1st and after the last day are blank: a month shows no date of a
        neighbouring month.
      </p>
      <p class={NOTE}>
        Tab once to reach the grid; the arrow keys, Home, End, Page Up and Page Down move inside it.
      </p>
      <Cluster>
        <Button
          variant="outline"
          size="sm"
          data-e2e="calendar-go-to"
          onClick={() => {
            // The owner moving the month itself, the way a host "go to date" control would: the
            // grid's Tab stop follows the selection, whatever arrow was clicked before.
            month.value = "2026-03-01"
            picked.value = "2026-03-05"
          }}
        >
          Go to 5 March
        </Button>
      </Cluster>
    </Stack>
  )
}

/**
 * A controlled calendar whose owner is asked for a month and declines to draw it.
 *
 * `monthAnchor` is a constant here, and that constant *is* the refusal: the callback is supplied,
 * so Page Up, Page Down and both month arrows really do ask, and March is what the owner keeps
 * showing whatever they ask for. It is the shape a caller ends up with whenever the month is
 * clamped to a range the reader may not leave, and the reason it has a card is that the calendar's
 * answer to it is a focus move nothing else on this page demonstrates: the press changes neither
 * the month nor where the reader is standing.
 *
 * Both counters are on screen because a refusal is otherwise indistinguishable from a key press
 * that never arrived. The reset control is an ordinary button outside the calendar, which is also
 * what a reader — or a check — needs in order to move the focus out of the grid while a request
 * is outstanding and watch the calendar leave it alone.
 */
function CalendarRefusingDemo() {
  const asked = useSignal("nothing yet")
  const refused = useSignal(0)
  const picked = useSignal<string | null>(null)

  return (
    <Stack gap="sm" data-e2e="calendar-refused">
      <Calendar
        monthAnchor="2026-03-01"
        minDate="2026-01-01"
        maxDate="2026-12-31"
        today="2026-03-10"
        timeZone="UTC"
        availableByDate={{ "2026-03-11": 6, "2026-03-19": 4, "2026-03-25": 2 }}
        selectedDate={picked.value}
        onSelectDate={(date) => picked.value = date}
        onSelectMonth={(anchor) => {
          // The whole demo: the request is recorded and then not acted on. `monthAnchor` above is a
          // constant, so nothing here could change the month even if it wanted to.
          asked.value = anchor
          refused.value = refused.value + 1
        }}
      />
      <p class={NOTE}>
        Last month asked for:{" "}
        <span data-e2e="calendar-refused-asked">{asked.value}</span>; requests refused:{" "}
        <span data-e2e="calendar-refused-count">{refused.value}</span>.
      </p>
      <p class={NOTE}>
        Focus a day and press Page Down: the count rises, the grid stays on March, and the focus
        stays on your day. Click a month arrow from a day instead and the focus stays on the arrow,
        while Tab back into the grid still lands on your day — until the owner selects another day.
      </p>
      <Cluster>
        <Button
          variant="outline"
          size="sm"
          data-e2e="calendar-refused-reset"
          onClick={() => {
            asked.value = "nothing yet"
            refused.value = 0
          }}
        >
          Reset the count
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="calendar-refused-select"
          onClick={() => picked.value = "2026-03-25"}
        >
          Select 25 March
        </Button>
      </Cluster>
    </Stack>
  )
}

/**
 * How long this card's slower owner waits before it answers, in milliseconds.
 *
 * `pages/checks/system.ts` races this number: it presses Page Down, then scrolls the page and reads
 * the reader's day in the next round trip, and that read has to land before the answer does.
 * Under `stress-ng --cpu 0` on all sixteen cores that read ran 65 to 72ms after the key went
 * down (the check prints the figure every run); the check must also survive an extra
 * 350ms pause. It was 300ms, which a 350ms pause alone overran. 1000ms leaves about 580ms
 * past both, eight measured round trips, and is still plainly "late" to a person pressing the key.
 */
const LATE_ANSWER_MS = 1000

/** The two ways the card below can be late, as a reader picks them. */
const LATE_MODES = [
  { id: "timer", label: `A timer, ${LATE_ANSWER_MS} ms` },
  { id: "microtask", label: "A microtask" },
]

/**
 * A controlled calendar whose owner draws the month it was asked for, but not straight away.
 *
 * This is the shape of every owner that checks something before it answers — a fetch for the new
 * month's availability is the ordinary case — reduced to something deterministic that needs no
 * network. It is here because the calendar cannot tell a slow yes from a no at the moment it has
 * to decide: a refusal is judged by the render that follows the call, so this owner is read as a
 * refusal first and the reader is put back on their day, and the press is finished when the month
 * finally arrives. Both counters are on screen because that two-step answer is otherwise
 * invisible, and because a check needs to know the month really was asked for.
 *
 * The two kinds of lateness are both offered because they are not the same for a reader holding a
 * key down. An owner that answers on a microtask has answered before the next key press is
 * delivered, so two presses move two months. An owner slower than the reader's fingers has not,
 * so the second press is made against the month still on screen and asks for the same month again:
 * two presses, both of them answered, one month. The same difference shows up in a Page Down
 * followed by a Page Up: the quick owner brings the reader back to the month they started on, and
 * the slow one leaves them a month before it. Neither loses a press, and both counters are here
 * so a reader can see which of the two they are looking at.
 */
function CalendarLateDemo() {
  const month = useSignal("2026-03-01")
  const asked = useSignal("nothing yet")
  const answered = useSignal(0)
  const picked = useSignal<string | null>(null)
  const mode = useSignal("timer")

  return (
    <Stack gap="sm" data-e2e="calendar-late" data-answer-ms={LATE_ANSWER_MS}>
      <Cluster>
        {LATE_MODES.map(({ id, label }) => (
          <Button
            key={id}
            variant={mode.value === id ? "primary" : "outline"}
            size="sm"
            data-e2e={`calendar-late-mode-${id}`}
            onClick={() => mode.value = id}
          >
            {label}
          </Button>
        ))}
      </Cluster>
      <Calendar
        monthAnchor={month.value}
        minDate="2026-01-01"
        maxDate="2026-12-31"
        today="2026-03-10"
        timeZone="UTC"
        availableByDate={{ "2026-03-19": 4, "2026-04-19": 3, "2026-02-19": 5 }}
        selectedDate={picked.value}
        onSelectDate={(date) => picked.value = date}
        onSelectMonth={(anchor) => {
          asked.value = anchor
          // The whole demo: the month asked for is drawn, but not in the render this call is part
          // of, which is the only render in which the calendar can read the answer as a yes.
          const draw = () => {
            month.value = anchor
            answered.value = answered.value + 1
          }
          if (mode.value === "microtask") queueMicrotask(draw)
          else setTimeout(draw, LATE_ANSWER_MS)
        }}
      />
      <p class={NOTE}>
        Answers by <span data-e2e="calendar-late-mode">{mode.value}</span>. Last month asked for:
        {" "}
        <span data-e2e="calendar-late-asked">{asked.value}</span>; answers drawn:{" "}
        <span data-e2e="calendar-late-answered">{answered.value}</span>; showing:{" "}
        <span data-e2e="calendar-late-month">{month.value}</span>.
      </p>
      <p class={NOTE}>
        Focus a day and press Page Down: the month changes a moment later and the focus follows it
        to the same day number.
      </p>
    </Stack>
  )
}

/** The locales this card offers, as a reader picks them. */
const CALENDAR_LOCALES = [
  { tag: "en-GB", label: "English (UK)" },
  { tag: "en-US", label: "English (US)" },
  { tag: "ar-EG", label: "Arabic (Egypt)" },
]

/**
 * The same month in three locales, because two things about a calendar are the locale's to decide.
 *
 * It is also the card's link-mode calendar: no `onSelectDate`, so every cell is a link, and its
 * availability puts every kind of cell on screen at once — selected, low, none left, and closed.
 *
 * The week starts on Monday in the United Kingdom, on Sunday in the United States and on Saturday
 * in Egypt, so the columns move under the same dates; and the headers are whatever `Intl`
 * abbreviates a weekday to, which is why they are not cut to a fixed number of characters — every
 * Arabic weekday opens with the same two.
 */
function CalendarLocaleDemo() {
  const locale = useSignal("en-GB")

  return (
    <Stack gap="sm" data-e2e="calendar-locale">
      <Cluster>
        {CALENDAR_LOCALES.map(({ tag, label }) => (
          <Button
            key={tag}
            variant="outline"
            size="sm"
            data-e2e={`calendar-locale-${tag}`}
            onClick={() => locale.value = tag}
          >
            {label}
          </Button>
        ))}
      </Cluster>
      <Calendar
        locale={locale.value}
        monthAnchor="2026-03-01"
        minDate="2026-03-01"
        maxDate="2026-04-30"
        today="2026-03-10"
        timeZone="UTC"
        availableByDate={{
          "2026-03-10": 7,
          "2026-03-11": 6,
          "2026-03-12": 3,
          "2026-03-13": 0,
          "2026-03-14": 18,
          "2026-03-18": 2,
          "2026-04-02": 9,
        }}
        selectedDate="2026-03-12"
      />
      <p class={NOTE}>
        locale: <span data-e2e="calendar-locale-tag">{locale.value}</span>
      </p>
    </Stack>
  )
}

/**
 * A British calendar whose week starts on Sunday, the way a reader who chose Sunday in their
 * preferences sees it: the locale still writes the names and the dates, `firstWeekday` moves the
 * columns, and Home and End move along the same Sunday-to-Saturday week.
 */
function CalendarFirstWeekdayDemo() {
  const picked = useSignal<string | null>(null)

  return (
    <Stack gap="sm" data-e2e="calendar-first-weekday">
      <Calendar
        locale="en-GB"
        firstWeekday={7}
        monthAnchor="2026-08-01"
        minDate="2026-08-01"
        maxDate="2026-08-31"
        today="2026-08-05"
        timeZone="UTC"
        availableByDate={{ "2026-08-04": 5, "2026-08-05": 2, "2026-08-06": 8, "2026-08-12": 3 }}
        selectedDate={picked.value}
        onSelectDate={(date) => picked.value = date}
      />
      <p class={NOTE}>
        locale: en-GB · firstWeekday: 7. Home and End go to that Sunday and that Saturday.
      </p>
    </Stack>
  )
}

/**
 * Two real, simultaneously mounted instances — the card a password manager, or
 * `pages/checks/system.ts`, reads. Each one gets its own real `<form>`, its own `<label for>`
 * pairing and, because `AuthForm` derives every id from `useId()`, its own ids: two instances on
 * one page is the one thing a single-instance card could never prove either way.
 */
function AuthFormAutofillDemo() {
  return (
    <Grid minColumnWidth="md" gap="lg" data-e2e="auth-form-autofill">
      <AuthForm mode="sign-in" step="credentials" action="/auth/sign-in" onSignIn={() => {}} />
      <AuthForm mode="sign-up" step="credentials" action="/auth/sign-up" onSignUp={() => {}} />
    </Grid>
  )
}

/**
 * One instance whose inputs post as `username`, `pass` and `otp`, the names an API's schema
 * might use. A credentials submit moves it to the code step, and the line below the form shows what
 * each callback received — the login and the code as typed, the password only by its length — so a
 * check can prove the renamed fields still reach the callbacks once the page has hydrated.
 */
function AuthFormNamesDemo() {
  const step = useSignal<AuthStep>("credentials")
  const login = useSignal("")
  const passwordLength = useSignal(0)
  const code = useSignal("")

  return (
    <Stack gap="sm" class="max-w-sm" data-e2e="auth-form-names-demo">
      <AuthForm
        mode="sign-in"
        step={step.value}
        names={{ login: "username", password: "pass", code: "otp" }}
        ariaLabel="Sign in, custom field names"
        action="/auth/sign-in"
        onSignIn={(credentials) => {
          login.value = credentials.login
          passwordLength.value = credentials.password.length
          step.value = "one-time-code"
        }}
        onOneTimeCode={(received) => code.value = received}
      />
      <p class={NOTE}>
        login: <span data-e2e="auth-form-names-login">{login.value}</span>, password length:{" "}
        <span data-e2e="auth-form-names-password-length">{passwordLength.value}</span>, code:{" "}
        <span data-e2e="auth-form-names-code">{code.value}</span>
      </p>
    </Stack>
  )
}

/**
 * One instance whose mode switch is a link to the other mode's page, so it works before the page's
 * script has loaded. Once hydrated, a plain click calls `onModeChange` instead of navigating, and
 * the line below counts those calls; a Ctrl- or Meta-click is the browser's.
 */
function AuthFormModeLinkDemo() {
  const mode = useSignal<AuthMode>("sign-in")
  const switches = useSignal(0)

  return (
    <Stack gap="sm" class="max-w-sm" data-e2e="auth-form-mode-link-demo">
      <AuthForm
        mode={mode.value}
        step="credentials"
        action={`/auth/${mode.value}`}
        modeHrefs={{ "sign-in": "/auth/sign-in", "sign-up": "/auth/sign-up" }}
        ariaLabel="Sign in or sign up, mode link"
        onModeChange={(next) => {
          mode.value = next
          switches.value += 1
        }}
      />
      <p class={NOTE}>
        onModeChange calls: <span data-e2e="auth-form-mode-link-switches">{switches.value}</span>
      </p>
    </Stack>
  )
}

/**
 * One instance that opens with a login handed back through `defaultLogin` and reports the login
 * as typed through `onLoginInput`, the way a page offers "Email me a sign-in link" once the field
 * holds an address. The line below shows the last value reported, and that the password never is.
 */
function AuthFormLoginInputDemo() {
  const login = useSignal("ana@example.com")
  const reports = useSignal(0)

  return (
    <Stack gap="sm" class="max-w-sm" data-e2e="auth-form-login-input-demo">
      <AuthForm
        mode="sign-in"
        step="credentials"
        action="/auth/sign-in"
        defaultLogin="ana@example.com"
        ariaLabel="Sign in, login reported"
        onLoginInput={(typed) => {
          login.value = typed
          reports.value += 1
        }}
      />
      <p class={NOTE}>
        login as typed: <span data-e2e="auth-form-login-input-value">{login.value}</span>, reports:
        {" "}
        <span data-e2e="auth-form-login-input-reports">{reports.value}</span>
      </p>
    </Stack>
  )
}

/** The two errors this card's buttons can set, kept next to each other for that reason. */
const FORM_ERROR = "Wrong login or password"
const FIELD_ERROR: AuthFormError = { message: "No account with that login", field: "login" }

/**
 * Fill every empty field of `form` and submit it through `requestSubmit()`.
 *
 * A `requestSubmit()` runs the browser's own constraint validation exactly as a click on the
 * submit button would, so a form with an empty `required` field never reaches `AuthForm`'s submit
 * handler at all — that would prove "nothing was required" rather than "busy stopped it". Filling
 * every field first, the same way a person or a password manager would, is what isolates the one
 * thing this card's `requestSubmit()` button is for.
 */
function fillAndRequestSubmit(container: HTMLElement | null) {
  const form = container?.querySelector("form")
  if (!form) return
  for (const input of form.querySelectorAll("input")) {
    if (input.value === "") input.value = input.name === "code" ? "123456" : "demo value"
  }
  form.requestSubmit()
}

/**
 * One instrumented instance, standing in for the round trip an app's own server would otherwise
 * drive: buttons set the error, move the step, toggle `busy`, and submit — including through
 * `form.requestSubmit()`, so a check can prove a busy submit calls nothing even when it bypasses
 * the (disabled) submit button. Every callback counts its own calls, because with nothing on
 * screen to show a submit happened, "the count did not rise" is the only way to tell a busy submit
 * that was stopped from one that was never attempted.
 */
function AuthFormInteractiveDemo() {
  const mode = useSignal<AuthMode>("sign-in")
  const step = useSignal<AuthStep>("credentials")
  const busy = useSignal(false)
  const error = useSignal<string | AuthFormError | null>(null)
  const signIns = useSignal(0)
  const signUps = useSignal(0)
  const codes = useSignal(0)
  const container = useRef<HTMLDivElement>(null)

  return (
    <div data-e2e="auth-form-interactive" ref={container}>
      <Grid minColumnWidth="md" gap="xl">
        <Stack gap="sm" class="items-start">
          <Button
            variant="outline"
            size="sm"
            data-e2e="auth-form-set-form-error"
            onClick={() => error.value = FORM_ERROR}
          >
            Set a form-level error
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-e2e="auth-form-set-field-error"
            onClick={() => error.value = FIELD_ERROR}
          >
            Set a field-level error
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-e2e="auth-form-clear-error"
            onClick={() => error.value = null}
          >
            Clear the error
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-e2e="auth-form-step-code"
            onClick={() => step.value = "one-time-code"}
          >
            Go to the code step
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-e2e="auth-form-step-credentials"
            onClick={() => step.value = "credentials"}
          >
            Back to credentials
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-e2e="auth-form-toggle-busy"
            onClick={() => busy.value = !busy.value}
          >
            Toggle busy ({busy.value ? "on" : "off"})
          </Button>
          <Button
            variant="outline"
            size="sm"
            data-e2e="auth-form-request-submit"
            onClick={() => fillAndRequestSubmit(container.current)}
          >
            Fill fields and form.requestSubmit()
          </Button>
          <p class={NOTE}>
            sign-ins: <span data-e2e="auth-form-signins">{signIns.value}</span>, sign-ups:{" "}
            <span data-e2e="auth-form-signups">{signUps.value}</span>, codes:{" "}
            <span data-e2e="auth-form-codes">{codes.value}</span>
          </p>
        </Stack>
        <AuthForm
          mode={mode.value}
          onModeChange={(next) => mode.value = next}
          step={step.value}
          busy={busy.value}
          error={error.value}
          ariaLabel="Sign in or sign up, driven by buttons"
          onSignIn={() => signIns.value++}
          onSignUp={() => signUps.value++}
          onOneTimeCode={() => codes.value++}
        />
      </Grid>
    </div>
  )
}

/**
 * A sign-in with a pretend server: a submit turns `busy` on, and a moment later the answer turns it
 * off with an error, as an app's own round trip would. The login `nobody` gets a field error on the
 * login, anything else the form-level one, so a check can see where focus lands after each. A login
 * that starts with `late` (`late@example.com`, `late-nobody`) gets the same answer in two renders,
 * as some apps send it: `busy` turns off first, and the error comes 1500 ms later. The login `code`
 * moves to `"one-time-code"` in the same render that `busy` ends with no error; submitting on that
 * step returns to `"credentials"` in the same render that `busy` ends with a `password` field error
 * for `000000`, a `code` field error (not rendered on `"credentials"`) for `111111`, or a
 * form-level error for any other code.
 */
function AuthFormRoundTripDemo() {
  const step = useSignal<AuthStep>("credentials")
  const busy = useSignal(false)
  const error = useSignal<string | AuthFormError | null>(null)
  return (
    <div class="max-w-sm" data-e2e="auth-form-round-trip">
      <AuthForm
        mode="sign-in"
        step={step.value}
        busy={busy.value}
        error={error.value}
        ariaLabel="Sign in, refused submit"
        onSignIn={({ login }) => {
          error.value = null
          busy.value = true
          const answer = login.endsWith("nobody") ? FIELD_ERROR : FORM_ERROR
          setTimeout(() => {
            if (login === "code") {
              batch(() => {
                step.value = "one-time-code"
                busy.value = false
                error.value = null
              })
              return
            }
            busy.value = false
            if (!login.startsWith("late")) error.value = answer
            else setTimeout(() => error.value = answer, 1500)
          }, 300)
        }}
        onOneTimeCode={(code) => {
          error.value = null
          busy.value = true
          const answer: string | AuthFormError = code === "000000"
            ? { message: "Session expired — re-enter your password.", field: "password" }
            : code === "111111"
            ? { message: "That code expired. Sign in again.", field: "code" }
            : "That code expired. Sign in again."
          setTimeout(() => {
            batch(() => {
              step.value = "credentials"
              busy.value = false
              error.value = answer
            })
          }, 300)
        }}
      />
    </div>
  )
}

/**
 * `MailedCodeStep` with a pretend server, mounted only after "Email me a code" is pressed, as an
 * app shows it once the mail went out: mounted with the page, it would take the page's focus. The
 * code `K7Q-2XM` is accepted and any other well-formed one (three letters, digits or `_`, a dash,
 * three more) is refused 300 ms later; a new code goes out 300 ms after the press, with a 30-second
 * cooldown. The codes `onSubmit` received are listed, so a check can see what reached it. "Use a
 * different one" closes the step and puts focus back on the button that opened it.
 */
function MailedCodeStepDemo() {
  const open = useSignal(false)
  const busy = useSignal(false)
  const error = useSignal<string | null>(null)
  const resending = useSignal(false)
  const readyAt = useSignal<number | undefined>(undefined)
  const received = useSignal<string[]>([])
  const accepted = useSignal(false)
  // Back from the step, focus returns to the button that opened it, as an app's address step
  // would take it in its address field.
  const opener = useRef<HTMLButtonElement>(null)
  const returning = useRef(false)
  useEffect(() => {
    if (open.value || !returning.current) return
    returning.current = false
    opener.current?.focus()
  }, [open.value])
  return (
    <div class="flex max-w-md flex-col gap-4" data-e2e="mailed-code-step-demo">
      {open.value
        ? (
          <MailedCodeStep
            sentence={
              <>
                We sent a code to <strong class="wrap-anywhere">ana@example.com</strong>.
              </>
            }
            minutes={15}
            pattern={/^\w{3}-\w{3}$/}
            busy={busy.value}
            error={error.value}
            resending={resending.value}
            readyAt={readyAt.value}
            onSubmit={(code) => {
              received.value = [...received.value, code]
              error.value = null
              busy.value = true
              setTimeout(() => {
                busy.value = false
                accepted.value = code === "K7Q-2XM"
                error.value = accepted.value ? null : "That code is wrong or has expired."
              }, 300)
            }}
            onResend={() => {
              resending.value = true
              setTimeout(() => {
                resending.value = false
                readyAt.value = Date.now() + 30_000
              }, 300)
            }}
            onChangeEmail={() => {
              returning.current = true
              open.value = false
            }}
          />
        )
        : (
          <Button
            ref={opener}
            type="button"
            class="self-start"
            onClick={() => (open.value = true)}
          >
            Email me a code
          </Button>
        )}
      <p class="text-sm text-muted" data-e2e="mailed-code-step-demo-received">
        {accepted.value ? "Accepted. " : ""}onSubmit received:{" "}
        {received.value.join(", ") || "nothing yet"}
      </p>
    </div>
  )
}

/**
 * `SiteHeader`, at the guide's own width.
 *
 * The links below `lg` (1024px) collapse into the `<details>` menu the component builds them
 * into — resize the browser window itself (the breakpoint reads the viewport, not this card's own
 * width) to open it, or see `pages/checks/system.ts` for the same thing driven at phone width. The
 * panel overlays the page instead of pushing the bar down, so the card below has no `overflow-hidden`
 * of its own to clip it. The "Get started" button stays exactly where it is at every width. `Docs`
 * carries an icon, `GitHub` is `external` with an `externalHint`, and `Pricing` is marked as
 * `currentPath`, so every optional piece `SiteHeader` renders on a link is on screen at once.
 */
function SiteHeaderDemo() {
  return (
    <div data-e2e="site-header-demo">
      <SiteHeader
        brand={
          <span
            data-e2e="site-header-brand"
            class="text-lg font-semibold text-foreground"
          >
            Acme
          </span>
        }
        currentPath="/pricing"
        links={[
          { label: "Product", href: "/product" },
          { label: "Pricing", href: "/pricing" },
          { label: "Docs", href: "/docs", Icon: IconBookOpen },
          {
            label: "GitHub",
            href: "https://github.com/acme",
            external: true,
            externalHint: "(opens github.com)",
          },
        ]}
        actions={
          <Button size="sm" data-e2e="site-header-cta">
            Get started
          </Button>
        }
      />
    </div>
  )
}

/**
 * `SiteHeader` as a multilingual site draws it: a `LanguagePicker` menu beside the call to action.
 * Below `sm` the language panel spans the bar 16 px in from each side, under the globe; opening it
 * closes the links' menu and the other way round, with or without JavaScript.
 */
function SiteHeaderLanguageDemo() {
  return (
    <div data-e2e="site-header-language-demo">
      <SiteHeader
        brand={<span class="text-lg font-semibold text-foreground">Acme</span>}
        links={[
          { label: "Product", href: "/product" },
          { label: "Pricing", href: "/pricing" },
        ]}
        labels={{ nav: "Navigation, with a language menu" }}
        actions={
          <>
            <LanguagePicker
              mode="menu"
              languages={["en", "de", "fr", "ar"]}
              current="de"
              href={(tag) => `#language-${tag}`}
            />
            <Button size="sm">Try demo</Button>
          </>
        }
      />
    </div>
  )
}

/**
 * `SiteHeader` for a single-page tool: `brand` and one action, no `links`. The bar draws no
 * navigation and no menu button at any width.
 */
function SiteHeaderBareDemo() {
  return (
    <div data-e2e="site-header-bare-demo">
      <SiteHeader
        brand={
          <span data-e2e="site-header-bare-brand" class="text-lg font-semibold text-foreground">
            Unit converter
          </span>
        }
        actions={
          <Button size="sm" variant="secondary" data-e2e="site-header-bare-cta">
            Source code
          </Button>
        }
      />
    </div>
  )
}

/**
 * `SiteFooter` with every slot filled: a brand, three link groups (one link external), a newsletter
 * blurb in `aside` and a copyright line in `bottom`. Below `lg` the groups wrap two to a row and the
 * blurb moves under them; resize the browser window to see it.
 */
function SiteFooterDemo() {
  return (
    <div data-e2e="site-footer-demo">
      <SiteFooter
        brand={<span class="text-lg font-semibold text-foreground">Acme</span>}
        groups={[
          {
            title: "Product",
            links: [
              { label: "Features", href: "#features" },
              { label: "Pricing", href: "#pricing" },
            ],
          },
          {
            title: "Company",
            links: [
              { label: "About", href: "#about" },
              { label: "Contact", href: "#contact" },
            ],
          },
          {
            title: "Community",
            links: [{ label: "Source code", href: "https://github.com/", external: true }],
          },
        ]}
        aside={
          <p class="text-sm text-muted">
            One email a month with what changed. No tracking, unsubscribe in one click.
          </p>
        }
        bottom="© 2026 Acme"
      />
    </div>
  )
}

/** Where the Shell card keeps its collapsed sidebar, the way an app would: one key, validated. */
const SHELL_DEMO_COLLAPSED_KEY = "preact-components:shell-demo-collapsed"

/**
 * `Shell`, constrained to a fixed height so the card does not take over the guide's own page —
 * `min-h-screen` is overridden the same way any Tailwind utility is, by naming a conflicting one
 * later. The mobile drawer and the user menu still overlay the real viewport when opened, exactly as
 * they would in a full page, rather than being clipped to this box: that is what a caller's own app
 * gets, so that is what this card shows too.
 *
 * Every port is wired to something visible. `navigate` moves `currentPath` and counts its calls;
 * "Status" links to another site, so `navigate` never sees its clicks. The "New project" action
 * counts presses, "Sign out" is a form post whose hydrated `onClick`
 * counts the submits it takes over, "Sign out everywhere" is a form post with no `onClick`, which
 * the browser really sends, and the collapsed sidebar is kept in `localStorage`
 * through `makeStorage`, read once after mount so the server's markup and the first client render
 * agree. `pages/checks/system.ts` reads all four.
 */
function ShellDemo() {
  const path = useSignal("/dashboard")
  const navigations = useSignal(0)
  const created = useSignal(0)
  const signOuts = useSignal(0)
  const collapsed = useSignal(false)
  const workspace = useSignal("personal")

  useEffect(() => {
    try {
      const stored = makeStorage(localStorage, SHELL_DEMO_COLLAPSED_KEY, {
        schema: type("boolean"),
      })
        .get()
      if (stored.status === "ok") collapsed.value = stored.value
    } catch {
      // No storage in this browser: the sidebar starts open, as it would on a first visit.
    }
  }, [])

  const setCollapsed = (value: boolean) => {
    collapsed.value = value
    try {
      makeStorage(localStorage, SHELL_DEMO_COLLAPSED_KEY, { schema: type("boolean") }).set(value)
    } catch {
      // Not remembered, but still applied for this visit.
    }
  }

  return (
    <div class="overflow-hidden" data-e2e="shell-demo">
      <Shell
        class="h-[480px] min-h-0"
        labels={{ nav: "Shell demo navigation" }}
        brand={<span class="text-lg font-semibold text-foreground">Acme</span>}
        currentPath={path.value}
        navigate={(href) => {
          path.value = href
          navigations.value++
        }}
        collapsed={collapsed.value}
        onCollapsedChange={setCollapsed}
        navItems={[
          { name: "Dashboard", href: "/dashboard", Icon: IconHome },
          {
            name: "Projects",
            href: "/projects",
            Icon: IconFolder,
            action: {
              label: "New project",
              onClick: () => created.value++,
              dataE2E: "shell-demo-new-project",
            },
          },
          { name: "Docs", href: "/docs", Icon: IconBookOpen },
          { name: "Status", href: "https://example.com/status", Icon: IconGlobe },
          {
            name: "Settings",
            children: [
              { name: "Billing", href: "/settings/billing" },
              { name: "Team", href: "/settings/team", counter: 2 },
            ],
          },
        ]}
        sidebarTop={(place) => (
          <Field id={`shell-demo-workspace-${place}`} label="Workspace">
            <Select
              value={workspace.value}
              options={[
                { value: "personal", label: "Personal" },
                { value: "team", label: "Team" },
              ]}
              onChange={(event) => workspace.value = event.currentTarget.value}
            />
          </Field>
        )}
        sidebarBottom={() => <p class={NOTE}>Synced a minute ago</p>}
        user={{ name: "Ada Lovelace", email: "ada@example.com" }}
        userMenuItems={[
          { label: "Your profile", href: "/profile" },
          {
            label: "Sign out",
            action: "/sign-out",
            onClick: () => signOuts.value++,
            dataE2E: "signout",
          },
          {
            label: "Sign out everywhere",
            action: "/sign-out-everywhere",
            dataE2E: "signout-everywhere",
          },
        ]}
        status={
          <span class="text-xs text-muted" data-e2e="shell-status">
            Connected
          </span>
        }
      >
        <Stack gap="sm">
          <p class="text-sm text-muted">
            The page for <code data-e2e="shell-demo-path">{path.value}</code> goes here.
          </p>
          <p class={NOTE}>
            <code>navigate</code> calls:{" "}
            <span data-e2e="shell-demo-navigations">
              {navigations.value}
            </span>. "New project" presses:{" "}
            <span data-e2e="shell-demo-created">
              {created.value}
            </span>. "Sign out" submits taken over:{" "}
            <span data-e2e="shell-demo-signouts">
              {signOuts.value}
            </span>.
          </p>
        </Stack>
      </Shell>
    </div>
  )
}

/**
 * `StateInit` written once and read back on a real click — the round trip the component exists for,
 * not a description of it. `sampleData` carries a `</script>` on purpose, so a successful read-back
 * is also proof the escaping survived.
 */
function StateInitDemo() {
  const readBack = useSignal("(not read yet)")
  const sampleData = {
    userId: 42,
    features: ["</script>", "<!--", "  "],
  }

  return (
    <Stack gap="sm" data-e2e="state-init-demo">
      <StateInit id="state-init-demo" data={sampleData} />
      <p class={NOTE}>Written into the page by the server render:</p>
      <pre class="overflow-auto font-mono text-xs whitespace-pre-wrap text-foreground">
        <code>{JSON.stringify(sampleData, null, 2)}</code>
      </pre>
      <Cluster>
        <Button
          variant="outline"
          size="sm"
          data-e2e="state-init-read"
          onClick={() => {
            readBack.value = JSON.stringify(readStateInit("state-init-demo"))
          }}
        >
          Read it back
        </Button>
      </Cluster>
      <pre
        class="max-h-40 overflow-auto font-mono text-xs whitespace-pre-wrap text-foreground"
        data-e2e="state-init-readback"
      >
        <code>{readBack.value}</code>
      </pre>
    </Stack>
  )
}

/**
 * The rail shell demo's destinations: seven, so the phone bar needs its "More" slot. Each is a link
 * to a fragment that names nothing on the page, so a click the demo lets through moves no page.
 */
const railShellItems: RailShellItem[] = [
  { key: "home", label: "Dashboard", href: "#rail-home", Icon: IconHome },
  { key: "projects", label: "Projects", href: "#rail-projects", Icon: IconFolder },
  { key: "notes", label: "Notes", href: "#rail-notes", Icon: IconBookOpen, counter: 5 },
  { key: "stats", label: "Stats", href: "#rail-stats", Icon: IconChartPie },
  { key: "search", label: "Search", href: "#rail-search", Icon: IconSearch },
  { key: "alerts", label: "Alerts", href: "#rail-alerts", Icon: IconBell },
  { key: "settings", label: "Settings", href: "#rail-settings", Icon: IconCog6Tooth },
]

/** How long the demos' Sign out works, like a sign-out that first checks for unsent changes. */
const SIGN_OUT_MS = 3000

/**
 * A demo's busy Sign out: pressed, it counts a run and stays `busy` for {@link SIGN_OUT_MS}, so a
 * press while busy visibly adds no run. `pages/e2e/system.spec.ts` holds that timer back.
 */
function useBusySignOut(action: string): { signOut: AccountMenuItem; runs: number } {
  const busy = useSignal(false)
  const runs = useSignal(0)
  return {
    signOut: {
      label: "Sign out",
      action,
      busy: busy.value,
      onClick: () => {
        runs.value++
        busy.value = true
        setTimeout(() => busy.value = false, SIGN_OUT_MS)
      },
    },
    runs: runs.value,
  }
}

/**
 * `AccountMenu` at the foot of a sidebar-width column, opening upward, with the chosen theme and the
 * last address `navigate` took printed under it, so a choice and a routed "Profile" click show.
 * "Keyboard shortcuts" shows its `?` at the right and prints "shortcuts" as the route when chosen.
 * "Language" opens `LanguageDialog`, and a choice there switches the menu's own words. "Sign out"
 * is `busy` for three seconds once pressed, keeping the menu open, and its runs are counted.
 */
function AccountMenuDemo() {
  const theme = useSignal<AccountMenuTheme>("system")
  const route = useSignal("none")
  const language = useDemoLanguage()
  const { signOut, runs } = useBusySignOut("#account-sign-out")
  return (
    <div
      class="flex min-h-96 w-60 max-w-full flex-col justify-end gap-4"
      data-e2e="account-menu-demo"
    >
      <InDemoLanguage language={language}>
        <AccountMenu
          user={railShellUser}
          headerHref="#account-you"
          headerKeyshortcuts={["g p"]}
          items={[
            { label: "Profile", href: "#account-profile" },
            {
              label: "Keyboard shortcuts",
              onClick: () => route.value = "shortcuts",
              keyshortcuts: ["?"],
              dataE2E: "account-menu-demo-shortcuts",
            },
          ]}
          navigate={(href) => route.value = href}
          language={{
            languages: DEMO_LANGUAGES,
            current: language.current,
            automatic: language.automatic,
            pending: language.pending,
            onSelect: language.select,
          }}
          theme={theme.value}
          onThemeChange={(value) => theme.value = value}
          signOut={signOut}
        />
      </InDemoLanguage>
      <p class="text-sm text-muted">
        Theme: <strong data-e2e="account-menu-demo-theme">{theme.value}</strong>
      </p>
      <p class="text-sm text-muted">
        Routed to: <strong data-e2e="account-menu-demo-route">{route.value}</strong>
      </p>
      <p class="text-sm text-muted">
        Sign out runs: <strong data-e2e="account-menu-demo-sign-outs">{runs}</strong>
      </p>
    </div>
  )
}

/** The `AppShell` demo's workspaces, for its switcher. */
const railShellWorkspaces = [
  { key: "acme", name: "Acme Studio", role: "Owner" },
  { key: "personal", name: "Personal", role: "Owner" },
]

/** The rail shell demo's signed-in person, for `AccountMenu` and the phone bar's last slot. */
const railShellUser = { name: "Uma Lee", email: "uma@example.com" }

/**
 * The demo's `sidebarTop`: a plain brand link home, drawn as the mark alone in the 72 px rail.
 * The workspace switcher demo lives in the `AppShell` card instead.
 */
function RailShellDemoTop({ place }: { place: RailShellSidebarPlace }) {
  const compact = place === "rail"
  const mark = (
    <span
      class="flex size-8 shrink-0 items-center justify-center rounded-card bg-primary text-sm font-semibold text-primary-foreground"
      aria-hidden="true"
    >
      A
    </span>
  )
  const link = (
    <a
      href="#rail-home"
      aria-label={compact ? "Acme" : undefined}
      data-e2e={`rail-shell-demo-top-${place}`}
      class={compact
        ? `flex size-12 items-center justify-center rounded-primary hover:bg-hover [[data-theme=ink]_&]:hover:bg-canvas ${railFocusRing}`
        : `flex w-full min-w-0 items-center gap-3 rounded-md px-2 py-2 hover:bg-hover ${railFocusRing}`}
    >
      {mark}
      {!compact && <span class="truncate text-sm font-medium text-foreground">Acme</span>}
    </a>
  )
  return compact ? <RailCell tip="Acme">{link}</RailCell> : link
}

/**
 * The demo's `sidebarBottom`: a notifications link with its unread count, and `AccountMenu`, drawn
 * as the avatar alone in the 72 px rail.
 */
function RailShellDemoAccount(
  { place, unread, theme, onTheme }: {
    place: RailShellSidebarPlace
    unread: number
    theme: AccountMenuTheme
    onTheme: (theme: AccountMenuTheme) => void
  },
) {
  const compact = place === "rail"
  const notifications = (
    <a
      href="#rail-notifications"
      class={compact
        ? `relative flex size-12 items-center justify-center rounded-primary text-muted hover:bg-hover [[data-theme=ink]_&]:hover:bg-canvas ${railFocusRing}`
        : `flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted hover:bg-hover ${railFocusRing}`}
      aria-label={`Notifications, ${unread} unread`}
      data-e2e={`rail-shell-demo-notifications-${place}`}
    >
      <IconBell class="size-6 shrink-0" aria-hidden="true" />
      <span class={compact ? "sr-only" : "min-w-0 flex-1 truncate"}>Notifications</span>
      {/* The rail's own counter badge colours: `badge` in `system/rail-parts.tsx`. */}
      <span
        class={compact
          ? "absolute top-1 end-1 h-5 min-w-5 rounded-full bg-accent-900 px-1 text-center text-xs leading-5 font-semibold text-accent-foreground ring-2 ring-surface dark:bg-accent-400 dark:text-canvas"
          : "h-5 min-w-5 rounded-full bg-accent-900 px-1 text-center text-xs leading-5 font-semibold text-accent-foreground dark:bg-accent-400 dark:text-canvas"}
        aria-hidden="true"
      >
        {unread}
      </span>
    </a>
  )
  const accountMenu = (
    <AccountMenu
      user={railShellUser}
      display={compact ? "avatar" : "full"}
      header={compact}
      triggerClasses={compact
        ? `flex size-12 cursor-pointer items-center justify-center rounded-primary hover:bg-hover [[data-theme=ink]_&]:hover:bg-canvas ${railFocusRing}`
        : undefined}
      items={[{ label: "Profile", href: "#rail-profile" }]}
      theme={theme}
      onThemeChange={onTheme}
      signOut={{ label: "Sign out", action: "#rail-sign-out", onClick: () => undefined }}
      labels={{ trigger: `Account: ${railShellUser.name}` }}
      dataE2E={`rail-shell-demo-account-menu-${place}`}
    />
  )
  return (
    <div class="flex flex-col gap-1">
      {compact ? <RailCell tip="Notifications">{notifications}</RailCell> : notifications}
      {compact ? <RailCell tip={railShellUser.name}>{accountMenu}</RailCell> : accountMenu}
    </div>
  )
}

/**
 * `RailShell` inside a bounded, scrolling frame, so the card does not take over the guide's page.
 *
 * `min-h-full` replaces the component's own `min-h-dvh`, and `--rail-height` the window's height
 * the desktop column fills, so the frame is the scroll container the column and the tab bar stick
 * to. Which of them shows follows the viewport, not this frame: from `md` the 72 px icon rail, and
 * a phone-width window the tab bar, whose last slot is "Account" with the avatar and an unread
 * count. `sidebarTop` holds a brand link home (the workspace switcher demo lives in the `AppShell`
 * card); `sidebarBottom` holds a notifications link and `AccountMenu`, each compact in the rail and
 * full in the overlay.
 *
 * Every item is a link followed through the deprecated `navigateLink` port, so a plain click moves
 * the current marker and prints the key and `href` it was handed instead of following the link; the
 * checkbox takes the port away, and the links are ordinary links again. The primary action has no
 * `href`, so it is a button reported through `onSelect`. The card keeps the old link port on
 * purpose: the browser checks of `pages/checks/system.ts` prove it through this card until the
 * next major removes it. The frame scrolls the shell, so it takes the tab
 * bar's scroll padding itself, and `pages/styles.css` takes it off the root while the demo frames
 * stay bounded (`overflow-y-auto`). A live `Timeline` of the page's activity, ending below the frame's bottom edge, gains an
 * entry per press of "Add an event"; scrolled up, its "1 new event" button sits above the phone tab
 * bar. Only two paragraphs follow it, so little of the page sits out of view for axe.
 */
function RailShellDemo() {
  const current = useSignal("home")
  const via = useSignal("start")
  const routeLinks = useSignal(true)
  const theme = useSignal<AccountMenuTheme>("system")
  const activity = useSignal(Array.from({ length: 11 }, (_, index) => railShellEvent(index)))
  const unread = 3
  return (
    <div
      class="h-[600px] overflow-y-auto [--rail-height:600px] max-md:pc-scroll-pb-tab-bar"
      data-e2e="rail-shell-demo"
    >
      <RailShell
        class="min-h-full"
        labels={{
          nav: "RailShell demo navigation",
          sidebar: "RailShell demo sidebar",
          more: "Account",
          moreDialog: "Account",
          counter: (count) => `${count} unread`,
        }}
        items={railShellItems}
        currentKey={current.value}
        primary={{ key: "compose", label: "Write", Icon: IconPencilSquare }}
        onSelect={(key) => {
          // Links report here too; the card prints only the button's choice, as the links print
          // theirs through `navigateLink`, so a link the checkbox leaves ordinary changes nothing.
          if (key !== "compose") return
          current.value = key
          via.value = "onSelect"
        }}
        navigateLink={routeLinks.value
          ? (key, href) => {
            current.value = key
            via.value = `navigateLink ${href}`
          }
          : undefined}
        sidebarTop={(place) => <RailShellDemoTop place={place} />}
        sidebarBottom={(place) => (
          <RailShellDemoAccount
            place={place}
            unread={unread}
            theme={theme.value}
            onTheme={(value) => theme.value = value}
          />
        )}
        moreTab={{ icon: <Avatar name={railShellUser.name} size="sm" alt="" />, counter: unread }}
      >
        <div class="flex flex-col gap-4 p-4 text-sm">
          <p>
            Navigated to: <strong data-e2e="rail-shell-demo-current">{current.value}</strong>{" "}
            through <code data-e2e="rail-shell-demo-via">{via}</code>
          </p>
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              checked={routeLinks.value}
              onChange={(event) => {
                routeLinks.value = event.currentTarget.checked
              }}
              data-e2e="rail-shell-demo-route-links"
            />
            Route link clicks through <code>navigateLink</code>
          </label>
          <p>
            Theme: <strong data-e2e="rail-shell-demo-theme">{theme.value}</strong> —{" "}
            <span class="text-muted">for a workspace switcher, see the AppShell card.</span>
          </p>
          <Button
            variant="outline"
            size="sm"
            class="self-start"
            data-e2e="rail-shell-demo-add-event"
            onClick={() => {
              activity.value = [...activity.value, railShellEvent(activity.value.length)]
            }}
          >
            Add an event
          </Button>
          <Timeline
            live
            label="Activity"
            items={activity.value}
            dataE2E="rail-shell-demo-timeline"
          />
          {Array.from(
            { length: 2 },
            (_, index) => (
              <p key={index} class="text-muted">
                Paragraph {index + 1}{" "}
                of the page. It is here so the frame scrolls and the rail and the tab bar can be
                seen staying in place while it does.
              </p>
            ),
          )}
          <p data-e2e="rail-shell-demo-last-line">The last line of the page.</p>
        </div>
      </RailShell>
    </div>
  )
}

/** Entry `index` of the `RailShell` demo's activity, a minute after the one before it. */
function railShellEvent(index: number): TimelineItem {
  const titles = ["Edited a draft", "Published a post", "Replied to a comment", "Invited a member"]
  const clock = `09:${String(index % 60).padStart(2, "0")}`
  return {
    id: index,
    title: titles[index % titles.length],
    at: `2026-03-04T${clock}:00Z`,
    when: clock,
  }
}

/** The rail demo's destinations: a personal site's, read by first-time visitors. */
const railItems: RailItem[] = [
  // Shown only in the phone sheet, first there: the column reaches Home through the portrait, and
  // About from the page itself.
  { key: "home", label: "Home", href: "#rail-demo-home", Icon: IconHome, sheetOnly: true },
  { key: "about", label: "About", href: "#rail-demo-about", Icon: IconUsers, sheetOnly: true },
  { key: "work", label: "Work", href: "#rail-demo-work", Icon: IconBriefcase },
  { key: "services", label: "Services", href: "#rail-demo-services", Icon: IconCheckCircle },
  { key: "tools", label: "Tools", href: "#rail-demo-tools", Icon: IconWrench },
  // W goes to Writing: the demo binds the key, and the entry announces it and shows it in its
  // tooltip in the icons variant.
  {
    key: "writing",
    label: "Writing",
    href: "#rail-demo-writing",
    Icon: IconDocumentText,
    keyshortcuts: ["w"],
  },
  // Last, so a phone's tab bar ends at Writing and this longer label waits in the sheet: the
  // column has room for it, a 360 px tab cut it to "How I w…".
  { key: "how", label: "How I work", href: "#rail-demo-how", Icon: IconBookOpen },
]

/** The demo site's portrait as an entry's icon: any element, here an avatar standing in a photo. */
function RailDemoPortrait() {
  return <Avatar name="Uma Lee" size="sm" alt="" />
}

/** The demo site's contact page: an ordinary entry in the bottom zone, never the primary action. */
const railContact: RailItem = {
  key: "contact",
  label: "Contact",
  href: "#rail-demo-contact",
  Icon: IconMail,
}

/**
 * The Rail card's `navigate`: it takes a plain click on the card's `#rail-demo-*` links and routes
 * nowhere, so the guide's own address, which picks the page, stays as it is.
 */
function keepAddress(_href: string): void {}

/**
 * `Rail` in a bounded frame, as a personal site draws it: a portrait linking home in the top zone
 * and "Contact" in the bottom zone, both drawn as a `RailEntry` like every other entry, Home and
 * About only in the phone sheet, a footer under the page, and the variant chosen with two radio
 * buttons. Navigation carries no primary action. The labels variant prints each destination's name
 * under its icon, for visitors who do not know the icons yet; the icons variant names them in
 * tooltips. On a phone the tab bar holds four destinations and "More" last; Contact is a row of the
 * sheet's last section, and "More" is current while Home or About is. The frame sizes the column
 * through `--rail-height`, as the `RailShell` card's. While focus is inside the example, W goes to
 * Writing, whose tooltip says so. A plain click on an entry goes through `navigate`, which keeps the
 * guide's address, and `onSelect` moves the current marker.
 */
function RailDemo() {
  const variant = useSignal<RailVariant>("labels")
  const current = useSignal("work")
  return (
    <div
      class="h-[600px] overflow-y-auto [--rail-height:600px] max-md:pc-scroll-pb-tab-bar"
      data-e2e="rail-demo"
      onKeyDown={createHotkeyListener(
        () => [{ keys: "w", handler: () => current.value = "writing" }],
        false,
      )}
    >
      <Rail
        class="min-h-full"
        variant={variant.value}
        labels={{ nav: "Rail demo navigation", sidebar: "Rail demo sidebar" }}
        items={railItems}
        currentKey={current.value}
        navigate={keepAddress}
        onSelect={(key) => current.value = key}
        top={(place) =>
          place === "rail" && (
            <RailEntry
              item={{
                key: "home",
                label: "Home",
                ariaLabel: "Jane Doe, home",
                href: "#rail-demo-home",
                Icon: RailDemoPortrait,
                attributes: { "data-e2e-portrait": "" },
              }}
              place="rail"
              variant={variant.value}
              current={current.value === "home" ? "page" : undefined}
              navigate={keepAddress}
              onSelect={(key) => current.value = key}
            />
          )}
        bottom={(place) => (
          <RailEntry
            item={railContact}
            place={place}
            variant={variant.value}
            current={current.value === "contact" ? "page" : undefined}
            navigate={keepAddress}
            onSelect={(key) => current.value = key}
          />
        )}
        footer={
          <footer
            class="border-t border-subtle px-4 py-6 text-sm text-muted"
            data-e2e="rail-demo-footer"
          >
            © Uma Lee. The footer sits under the page, outside its main.
          </footer>
        }
      >
        <div class="flex flex-col gap-4 p-4 text-sm">
          <fieldset class="flex flex-wrap gap-4">
            <legend class="mb-2 font-medium">Variant</legend>
            {(["labels", "icons"] as const).map((value) => (
              <label key={value} class="flex items-center gap-2">
                <input
                  type="radio"
                  name="rail-demo-variant"
                  checked={variant.value === value}
                  onChange={() =>
                    variant.value = value}
                  data-e2e={`rail-demo-variant-${value}`}
                />
                <code>{value}</code>
              </label>
            ))}
          </fieldset>
          <p>
            Current: <strong data-e2e="rail-demo-current">{current.value}</strong>
          </p>
          <p class="text-muted" data-e2e="rail-demo-note">
            {variant.value === "labels"
              ? "Each label is printed under its icon, so the rail needs no script: every cell is a link."
              : "Each label is a tooltip: rest the pointer on an icon, or reach it with Tab."}
          </p>
        </div>
      </Rail>
    </div>
  )
}

/**
 * The `AppShell` demo's signed-in person, with an e-mail too long for the menu's or the phone
 * sheet's header, so it shows where the address breaks.
 */
const appShellUser = {
  name: "Uma Lee",
  email: "uma.lee.konstantinopoulou@accounts.northwindtraders.example.com",
}

/** The `AppShell` demo's two apps: a product's and its admin panel's destinations. */
const appShellApps: Record<"product" | "admin", AppShellItem[]> = {
  product: [
    { key: "home", label: "Dashboard", href: "#app-home", Icon: IconHome },
    { key: "notes", label: "Notes", href: "#app-notes", Icon: IconBookOpen },
    { key: "projects", label: "Projects", href: "#app-projects", Icon: IconFolder },
    { key: "calendar", label: "Calendar", href: "#app-calendar", Icon: IconCalendar },
    { key: "settings", label: "Settings", href: "#app-settings", Icon: IconCog6Tooth },
  ],
  admin: [
    { key: "dashboard", label: "Dashboard", href: "#admin-dashboard", Icon: IconHome },
    { key: "users", label: "Users", href: "#admin-users", Icon: IconUsers },
    { key: "teams", label: "Teams", href: "#admin-teams", Icon: IconFolder },
    { key: "billing", label: "Billing", href: "#admin-billing", Icon: IconCreditCard },
    { key: "flags", label: "Flags", href: "#admin-flags", Icon: IconFlag },
    { key: "audit", label: "Audit log", href: "#admin-audit", Icon: IconShieldCheck },
  ],
}

/** The `AppShell` demo switcher's states: the groups loaded, still loading, or failed to load. */
type AppShellSwitcherState = "ready" | "loading" | "failed"

/**
 * The `AppShell` demo's workspace switcher. In the column: a 40 px quiet tile with the
 * workspace's initial, in a 48 px cell that hovers like an entry; a plain shape after 300 ms while
 * the groups load; the warning glyph, with "Try again" in its menu, when they failed. In the
 * sheet: the workspaces as rows, the current one filled.
 */
function AppShellDemoSwitcher(
  { place, state: status, current, onChoose, onRetry }: {
    place: RailPlace
    state: ReadonlySignal<AppShellSwitcherState>
    current: string
    onChoose: (key: string) => void
    onRetry: () => void
  },
) {
  const state = status.value
  const workspace = railShellWorkspaces.find((item) => item.key === current) ??
    railShellWorkspaces[0]
  if (place === "sheet") {
    if (state !== "ready") return null
    return (
      <ul class="flex flex-col gap-1">
        {railShellWorkspaces.map((item) => (
          <li key={item.key}>
            <RailEntry
              item={{ key: item.key, label: item.name }}
              place="sheet"
              current={item.key === workspace.key ? "page" : undefined}
              navigate={onChoose}
            />
          </li>
        ))}
      </ul>
    )
  }
  if (state === "loading") {
    return (
      <div class="flex size-12 items-center justify-center" data-e2e="app-shell-demo-switcher">
        <span
          aria-hidden="true"
          class="block size-10 rounded-primary bg-canvas transition-opacity delay-300 duration-0 starting:opacity-0"
        />
      </div>
    )
  }
  const failed = state === "failed"
  const name = failed ? "Workspaces did not load" : `Workspace: ${workspace.name}`
  return (
    <RailCell
      tip={failed ? "Workspaces did not load" : workspace.name}
      dataE2E="app-shell-demo-switcher-cell"
    >
      <Dropdown
        trigger={
          <span
            class="flex size-10 items-center justify-center rounded-primary border border-subtle bg-surface text-sm font-semibold text-foreground"
            aria-hidden="true"
          >
            {failed ? <IconAlertTriangle class="size-5 text-warning" /> : workspace.name[0]}
          </span>
        }
        triggerLabel={name}
        triggerClasses={`flex size-12 cursor-pointer items-center justify-center rounded-primary hover:bg-hover [[data-theme=ink]_&]:hover:bg-canvas ${railFocusRing}`}
        triggerDataE2E="app-shell-demo-switcher"
        menuLabel="Switch workspace"
        vertical="down"
        horizontal="start"
        panelClasses="z-30 w-60 top-0 start-[calc(100%+1.25rem)] mt-0 rounded-[var(--radius-card,0.75rem)]"
      >
        {failed
          ? <DropdownItem onClick={onRetry}>Try again</DropdownItem>
          : railShellWorkspaces.map((item) => (
            <DropdownItem
              key={item.key}
              checked={item.key === workspace.key}
              onClick={() => onChoose(item.key)}
            >
              {item.name}
            </DropdownItem>
          ))}
      </Dropdown>
    </RailCell>
  )
}

/** The realtime states the `AppShell` demo's select offers. */
const appShellConnections: readonly AppShellConnection[] = [
  "open",
  "connecting",
  "reconnecting",
  "closed",
  "idle",
]

/**
 * `AppShell` in a bounded frame, switchable between a product and its admin panel. The admin
 * draws the same shell with the neutral "Admin" tag on the account and a wide content column; the
 * product draws the default column. The select sets the connection: while it is not live the rail
 * shows a warning cell and a phone shows a strip above the tab bar, and the live region speaks it
 * either way. Every link goes through `navigate`, which moves the current marker. The button opens
 * a page inside the second section, whose entry then reads as the current section, not the page.
 * The account's Language row, in the menu and the phone sheet, switches the whole card's language.
 * The product's account header links to the account and shows its keys, so its menu grows to fit
 * them; the admin's header is plain, so its menu grows to 320 px at most. The product has a
 * workspace switcher, whose second select shows it loading or failed; the admin has none. Sign out
 * is `busy` for three seconds once pressed, keeping the menu or the phone sheet open, and its runs
 * are counted.
 */
function AppShellDemo() {
  const app = useSignal<"product" | "admin">("product")
  const connection = useSignal<AppShellConnection>("open")
  const switcherState = useSignal<AppShellSwitcherState>("ready")
  const workspace = useSignal(railShellWorkspaces[0].key)
  const theme = useSignal<AccountMenuTheme>("system")
  const items = appShellApps[app.value]
  const current = useSignal(items[0].href)
  const admin = app.value === "admin"
  const language = useDemoLanguage()
  const { signOut, runs } = useBusySignOut("#app-sign-out")
  return (
    <InDemoLanguage language={language}>
      <div
        class="h-[600px] overflow-y-auto [--rail-height:600px] max-md:pc-scroll-pb-tab-bar"
        data-e2e="app-shell-demo"
      >
        <AppShell
          class="min-h-full"
          labels={{ nav: "AppShell demo navigation", sidebar: "AppShell demo sidebar" }}
          items={items}
          currentPath={current.value}
          navigate={(href) => current.value = href}
          notifications={{
            href: "#app-notifications",
            unread: admin ? 0 : 3,
            keyshortcuts: ["g i"],
          }}
          account={{
            user: appShellUser,
            tag: admin ? "Admin" : undefined,
            headerHref: admin ? undefined : "#app-account",
            headerKeyshortcuts: admin ? undefined : ["g p"],
            items: [{ label: "Profile", href: "#app-profile" }],
            theme: theme.value,
            onThemeChange: (value) => theme.value = value,
            language: {
              languages: DEMO_LANGUAGES,
              current: language.current,
              automatic: language.automatic,
              pending: language.pending,
              onSelect: language.select,
            },
            signOut,
          }}
          connection={connection.value}
          switcher={admin ? undefined : (place) => (
            <AppShellDemoSwitcher
              place={place}
              state={switcherState}
              current={workspace.value}
              onChoose={(key) => workspace.value = key}
              onRetry={() => switcherState.value = "ready"}
            />
          )}
          width={admin ? "wide" : "default"}
        >
          <div class="flex flex-col gap-4 text-sm">
            <fieldset class="flex flex-wrap gap-4">
              <legend class="mb-2 font-medium">App</legend>
              {(["product", "admin"] as const).map((value) => (
                <label key={value} class="flex items-center gap-2">
                  <input
                    type="radio"
                    name="app-shell-demo-app"
                    checked={app.value === value}
                    onChange={() => {
                      app.value = value
                      current.value = appShellApps[value][0].href
                    }}
                    data-e2e={`app-shell-demo-${value}`}
                  />
                  {value === "product" ? "Product" : "Admin panel"}
                </label>
              ))}
            </fieldset>
            <label class="flex flex-col gap-1">
              Connection
              <select
                class="w-48 rounded-md border border-subtle bg-surface px-2 py-1"
                value={connection.value}
                onChange={(event) =>
                  connection.value = event.currentTarget.value as AppShellConnection}
                data-e2e="app-shell-demo-connection"
              >
                {appShellConnections.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            </label>
            {!admin && (
              <label class="flex flex-col gap-1">
                Switcher
                <select
                  class="w-48 rounded-md border border-subtle bg-surface px-2 py-1"
                  value={switcherState}
                  onChange={(event) =>
                    switcherState.value = event.currentTarget.value as AppShellSwitcherState}
                  data-e2e="app-shell-demo-switcher-state"
                >
                  <option value="ready">ready</option>
                  <option value="loading">loading</option>
                  <option value="failed">failed</option>
                </select>
              </label>
            )}
            <p>
              Current: <strong data-e2e="app-shell-demo-current">{current.value}</strong>, theme:
              {" "}
              <strong>{theme.value}</strong>
            </p>
            <p>
              Sign out runs: <strong data-e2e="app-shell-demo-sign-outs">{runs}</strong>
            </p>
            <p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => current.value = `${items[1].href}/42`}
                data-e2e="app-shell-demo-inside"
              >
                Open a page inside {items[1].label}
              </Button>
            </p>
            <p class="text-muted">
              The page starts here, in a column centred in the space beside the rail:{" "}
              {admin ? "64 rem wide, for tables" : "48 rem wide by default"}.
            </p>
          </div>
        </AppShell>
      </div>
    </InDemoLanguage>
  )
}

/**
 * `SyncStatus` driven by buttons standing in for a queue: go offline, queue a change, start a sync
 * and end it either way. Retry starts a sync, as an app's own runner would, unless "Retry can't
 * start a sync" is pressed: then Retry leaves the state failed, as a runner that refuses at once.
 */
function SyncStatusDemo() {
  const online = useSignal(true)
  const pending = useSignal(2)
  const syncing = useSignal(false)
  const failed = useSignal(false)
  const retryStuck = useSignal(false)
  const start = () => {
    syncing.value = true
    failed.value = false
  }
  return (
    <Stack gap="md" data-e2e="sync-demo">
      <div data-e2e="sync-mount">
        <SyncStatus
          online={online.value}
          pending={pending.value}
          syncing={syncing.value}
          failed={failed.value}
          onRetry={() => {
            if (!retryStuck.value) start()
          }}
        />
      </div>
      <Cluster gap="sm">
        <Button
          variant="outline"
          size="sm"
          data-e2e="sync-network"
          onClick={() => (online.value = !online.value)}
        >
          {online.value ? "Go offline" : "Go online"}
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="sync-add"
          onClick={() => pending.value++}
        >
          Queue a change
        </Button>
        <Button variant="outline" size="sm" data-e2e="sync-start" onClick={start}>
          Start a sync
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="sync-succeed"
          onClick={() => {
            syncing.value = false
            pending.value = 0
          }}
        >
          Sync succeeds
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="sync-fail"
          onClick={() => {
            syncing.value = false
            failed.value = true
          }}
        >
          Sync fails
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="sync-retry-stuck"
          aria-pressed={retryStuck.value}
          onClick={() => (retryStuck.value = !retryStuck.value)}
        >
          Retry can't start a sync
        </Button>
      </Cluster>
    </Stack>
  )
}

/** The two copies the `SavedCopyNotice` demo shows: one saved at 14:05, a newer one at 14:07. */
const SAVED_COPIES = [
  new Date(2026, 9, 12, 14, 5).getTime(),
  new Date(2026, 9, 12, 14, 7).getTime(),
]

/**
 * `SavedCopyNotice` above a list, driven by buttons standing in for the server: lose it and the
 * saved copy shows, a newer copy replaces it, reach it and the notice leaves.
 *
 * "Render again" renders the notice with different words for the same time, which is what a
 * relative time does as minutes pass. The notice keeps the words it had when the copy arrived, so
 * a screen reader hears it once; the count beside the button shows that the render happened.
 */
function SavedCopyNoticeDemo() {
  const savedAt = useSignal<number | null>(null)
  const renders = useSignal(0)
  const clock = (time: Date) =>
    `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`
  return (
    <Stack gap="md" data-e2e="saved-copy-demo">
      <SavedCopyNotice
        data-e2e="saved-copy-notice"
        savedAt={savedAt.value}
        formatTime={(time) =>
          renders.value === 0 ? clock(time) : `${clock(time)}, render ${renders.value}`}
      />
      <ul class="list-disc ps-6 text-sm">
        <li>Laptop, signed in on 3 October</li>
        <li>Phone, signed in on 9 October</li>
      </ul>
      <Cluster gap="sm">
        <Button
          variant="outline"
          size="sm"
          data-e2e="saved-copy-lose"
          onClick={() => (savedAt.value = SAVED_COPIES[0])}
        >
          Lose the server
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="saved-copy-newer"
          onClick={() => (savedAt.value = SAVED_COPIES[1])}
        >
          Show a newer copy
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="saved-copy-reach"
          onClick={() => (savedAt.value = null)}
        >
          Reach the server
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="saved-copy-render"
          onClick={() => renders.value++}
        >
          Render again
        </Button>
        <span class="text-sm text-muted" data-e2e="saved-copy-renders">
          Rendered again {renders.value} times
        </span>
      </Cluster>
      <p class="text-sm text-muted">
        "Render again" words the same time differently on purpose. The notice keeps the words it had
        when the copy arrived, so a screen reader hears it once.
      </p>
    </Stack>
  )
}

/** Three conflicts, one per reason, as a queue would hand them over. */
const sampleConflicts: ConflictItem[] = [
  { id: "1", label: "Buy milk", reason: "version" },
  { id: "2", label: "Call the plumber", reason: "gone" },
  {
    id: "3",
    label: "Rename the shared list",
    reason: "rejected",
    message: "The server refused this change: you can no longer edit this list.",
  },
]

/**
 * `ConflictChooser` inline and in a dialog. A choice removes the item and logs which callback ran,
 * the way an app removes an entry once its outbox settled it. "Fail the next choice" makes the next
 * callback return a rejected promise, as a failed outbox write would; "Throw on the next choice"
 * makes it throw synchronously; "Save the next choice slowly" hands over a new list while the next
 * choice saves, then removes the item. The last chooser starts with nothing to resolve, as an app
 * shows it before any conflict arrives.
 */
function ConflictChooserDemo() {
  const conflicts = useSignal<ConflictItem[]>(sampleConflicts)
  const log = useSignal<string[]>([])
  const dialog = useSignal(false)
  const failNext = useSignal(false)
  const throwNext = useSignal(false)
  const slowNext = useSignal(false)
  const settle = (choice: string) => (id: string) => {
    const item = conflicts.value.find((entry) => entry.id === id)
    if (throwNext.value) {
      throwNext.value = false
      log.value = [...log.value, `threw: ${item?.label}`]
      throw new Error("The demo threw synchronously")
    }
    if (failNext.value) {
      failNext.value = false
      log.value = [...log.value, `failed: ${item?.label}`]
      return Promise.reject(new Error("The demo refused this choice"))
    }
    const remove = () => {
      log.value = [...log.value, `${choice}: ${item?.label}`]
      conflicts.value = conflicts.value.filter((entry) => entry.id !== id)
    }
    if (!slowNext.value) return remove()
    slowNext.value = false
    // The same items in a new array at once, as an app that renders again mid-save hands over,
    // and the item leaves a moment later.
    conflicts.value = [...conflicts.value]
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        remove()
        resolve()
      }, 300)
    )
  }
  const chooser = (headingLevel: 2 | 3) => (
    <ConflictChooser
      conflicts={conflicts.value}
      onKeepMine={settle("keep mine")}
      onUseTheirs={settle("use theirs")}
      headingLevel={headingLevel}
    />
  )
  return (
    <Stack gap="md" data-e2e="conflict-demo">
      <div data-e2e="conflict-inline">{dialog.value ? null : chooser(2)}</div>
      <Cluster gap="sm">
        <Button
          variant="outline"
          size="sm"
          data-e2e="conflict-reset"
          onClick={() => {
            conflicts.value = sampleConflicts
            log.value = []
          }}
        >
          Reset
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="conflict-dialog"
          onClick={() => (dialog.value = true)}
        >
          Show in a dialog
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="conflict-fail-next"
          aria-pressed={failNext.value}
          onClick={() => (failNext.value = !failNext.value)}
        >
          Fail the next choice
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="conflict-throw-next"
          aria-pressed={throwNext.value}
          onClick={() => (throwNext.value = !throwNext.value)}
        >
          Throw on the next choice
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="conflict-slow-next"
          aria-pressed={slowNext.value}
          onClick={() => (slowNext.value = !slowNext.value)}
        >
          Save the next choice slowly
        </Button>
      </Cluster>
      <Modal
        open={dialog.value}
        onClose={() => {
          dialog.value = false
        }}
        title="Sync conflicts"
        cancelLabel="Close"
      >
        {dialog.value ? chooser(3) : null}
      </Modal>
      <ol data-e2e="conflict-log" class="text-sm text-muted">
        {log.value.map((line) => <li key={line}>{line}</li>)}
      </ol>
      {
        /* A plain caption and a level 3 heading: the chooser above keeps the component's default
          `<h2>`, and a captioning `<h4>` or a level 5 heading after it would skip a level. */
      }
      <Stack gap="sm">
        <p class="text-xs font-semibold text-muted">Before any conflict arrives</p>
        <div data-e2e="conflict-empty">
          <ConflictChooser
            conflicts={[]}
            onKeepMine={() => {}}
            onUseTheirs={() => {}}
            headingLevel={3}
          />
        </div>
      </Stack>
    </Stack>
  )
}

/**
 * `UnsentChangesDialog` at a sign-out, with a pretend queue of three changes. "Send, then sign out"
 * sends one change every 700 ms, as an outbox would, and signs out once none is left. With "One
 * needs a choice" the last change never sends, so the dialog turns into "Review changes"; with
 * "Offline" nothing sends at all. The log says which way the dialog closed.
 */
function UnsentChangesDialogDemo() {
  const open = useSignal(false)
  const withConflict = useSignal(false)
  const offline = useSignal(false)
  const state = useSignal<UnsentChangesState>("ask")
  const unsent = useSignal(3)
  const sent = useSignal(0)
  const log = useSignal<string[]>([])
  const conflicts = withConflict.value ? 1 : 0
  const close = (how: string) => {
    open.value = false
    log.value = [...log.value, how]
  }

  useEffect(() => {
    if (!open.value || state.value !== "sending") return
    const timer = setInterval(() => {
      if (unsent.value <= conflicts) return
      unsent.value -= 1
      sent.value += 1
      if (unsent.value === 0) close("signed out after sending")
    }, 700)
    return () => clearInterval(timer)
  }, [open.value, state.value, conflicts])

  return (
    <Stack gap="md" data-e2e="unsent-demo">
      <Cluster gap="sm">
        <Button
          data-e2e="unsent-demo-sign-out"
          onClick={() => {
            state.value = "ask"
            unsent.value = 3
            sent.value = 0
            open.value = true
          }}
        >
          Sign out
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="unsent-demo-conflict"
          aria-pressed={withConflict.value}
          onClick={() => (withConflict.value = !withConflict.value)}
        >
          One needs a choice
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="unsent-demo-offline"
          aria-pressed={offline.value}
          onClick={() => (offline.value = !offline.value)}
        >
          Offline
        </Button>
      </Cluster>
      {open.value
        ? (
          <UnsentChangesDialog
            unsent={unsent.value}
            conflicts={conflicts}
            sent={sent.value}
            state={state.value}
            onSend={() => (state.value = offline.value ? "offline" : "sending")}
            onSignOut={() => close("signed out anyway")}
            onCancel={() => close("cancelled")}
            onReview={() => close("review")}
          />
        )
        : null}
      <ol data-e2e="unsent-demo-log" class="text-sm text-muted">
        {log.value.map((line, index) => <li key={index}>{line}</li>)}
      </ol>
    </Stack>
  )
}

const IPHONE = {
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1",
}
/** Instagram's browser on an iPhone: it names the app, and has no Add to Home Screen. */
const IPHONE_IN_APP = {
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Instagram 309.0",
}
const DESKTOP = { userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 Safari/537.36" }
/** The install demo's toggle buttons, tinted while pressed so on and off look different. */
const PRESSED =
  "aria-pressed:bg-selected-soft aria-pressed:text-selected aria-pressed:hover:bg-selected-soft-hover"

/**
 * A stand-in window for `createInstallPrompt`: it fires `beforeinstallprompt` when the card asks,
 * with an event whose dialog accepts at once, or whose dialog fails to open, so the catalogue never
 * asks to install itself.
 */
function fakeInstallWindow() {
  const listeners = new Set<(event: InstallPromptEvent) => void>()
  return {
    target: {
      addEventListener: (type: string, listener: (event: InstallPromptEvent) => void) => {
        if (type === "beforeinstallprompt") listeners.add(listener)
      },
      removeEventListener: (_type: string, listener: (event: InstallPromptEvent) => void) => {
        listeners.delete(listener)
      },
    },
    offer: (broken = false) =>
      listeners.forEach((listener) =>
        listener({
          preventDefault: () => {},
          prompt: () =>
            broken
              ? Promise.reject(new DOMException("The dialog did not open", "NotAllowedError"))
              : Promise.resolve(),
          userChoice: Promise.resolve({ outcome: "accepted" as const }),
        })
      ),
  }
}

/**
 * One `createInstallPrompt` store on fake ports, and the card it draws. Focus returns to the state
 * line when the card leaves. "Fail the next Not now" makes the stored flag's next write reject, and
 * "Block storage on the next Not now" makes it throw at once, as blocked `localStorage` does.
 * With `unmountKey`, pressing U inside the card makes the caller unmount it rather than hide it.
 * `title` names this case's card, so the cards on the page do not share one region name.
 */
function InstallCase(
  { name, navigator, standalone, offer, failToggle, unmountKey, title }: {
    name: string
    navigator: { userAgent: string }
    standalone: boolean
    offer?: boolean
    failToggle?: boolean
    unmountKey?: boolean
    title?: string
  },
) {
  const labels = title ? { title } : undefined
  const fake = useRef(fakeInstallWindow()).current
  const failNext = useSignal(false)
  const throwNext = useSignal(false)
  const mounted = useSignal(true)
  const stateLine = useRef<HTMLParagraphElement>(null)
  const store = useRef(
    createInstallPrompt({
      target: fake.target,
      navigator,
      matchMedia: () => ({ matches: standalone }),
      dismissed: {
        read: () => false,
        write: () => {
          if (throwNext.value) {
            throwNext.value = false
            throw new Error("The demo's storage is blocked")
          }
          if (!failNext.value) return
          failNext.value = false
          return Promise.reject(new Error("The demo could not store the flag"))
        },
      },
    }),
  ).current
  useEffect(() => store.watch(), [])
  return (
    <Stack gap="sm" data-e2e={`install-${name}`}>
      {unmountKey
        ? (
          <div
            onKeyDown={(event) => {
              if (event.key === "u") mounted.value = false
            }}
          >
            {mounted.value
              ? (
                <InstallPrompt
                  mode={store.visible.value ? store.mode.value : "unavailable"}
                  onInstall={store.install}
                  onDismiss={store.dismiss}
                  returnFocus={() => stateLine.current}
                  labels={labels}
                />
              )
              : null}
          </div>
        )
        : (
          <InstallPrompt
            mode={store.visible.value ? store.mode.value : "unavailable"}
            onInstall={store.install}
            onDismiss={store.dismiss}
            returnFocus={() => stateLine.current}
            labels={labels}
          />
        )}
      {unmountKey
        ? (
          <p class="text-sm text-muted">
            Press "Fire beforeinstallprompt" to show the card. Then, with focus in the card, press
            U: the caller unmounts it, and focus goes to the line below.
          </p>
        )
        : null}
      <p ref={stateLine} tabIndex={-1} class="text-sm text-muted" data-e2e="install-mode">
        mode: {store.mode.value}, dismissed: {String(store.dismissed.value)}
      </p>
      {offer || failToggle
        ? (
          <Cluster gap="sm">
            {offer
              ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    data-e2e="install-offer"
                    onClick={() => fake.offer()}
                  >
                    Fire beforeinstallprompt
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    data-e2e="install-offer-broken"
                    onClick={() => fake.offer(true)}
                  >
                    Fire one whose dialog fails
                  </Button>
                </>
              )
              : null}
            {failToggle
              ? (
                <Button
                  variant="outline"
                  size="sm"
                  data-e2e="install-fail-next"
                  class={PRESSED}
                  aria-pressed={failNext.value}
                  onClick={() => (failNext.value = !failNext.value)}
                >
                  Fail the next Not now
                </Button>
              )
              : null}
            {failToggle
              ? (
                <Button
                  variant="outline"
                  size="sm"
                  data-e2e="install-throw-next"
                  class={PRESSED}
                  aria-pressed={throwNext.value}
                  onClick={() => (throwNext.value = !throwNext.value)}
                >
                  Block storage on the next Not now
                </Button>
              )
              : null}
          </Cluster>
        )
        : null}
    </Stack>
  )
}

/**
 * The card on a caller's own store instead of `createInstallPrompt`. Install either reports that
 * there was no dialog to open, ending the offer, or, with "Keep the offer when Install fails"
 * pressed, rejects while the offer stays, so the card invites a second try. "Hold Install while
 * Not now finishes" keeps Install pending while an async Not now resolves.
 */
function InstallCallerCase() {
  const mode = useSignal<"prompt" | "unavailable">("prompt")
  const keep = useSignal(false)
  const hold = useSignal(false)
  const pendingInstall = useSignal<(() => void) | null>(null)
  const dismissSettled = useSignal(false)
  const stateLine = useRef<HTMLParagraphElement>(null)
  const install = () => {
    if (hold.value) {
      dismissSettled.value = false
      return new Promise<void>((resolve) => {
        pendingInstall.value = () => {
          pendingInstall.value = null
          resolve()
        }
      })
    }
    if (keep.value) return Promise.reject(new Error("The demo's dialog did not open"))
    mode.value = "unavailable"
    return Promise.resolve("unavailable")
  }
  const dismiss = () => {
    if (!hold.value) {
      mode.value = "unavailable"
      return
    }
    dismissSettled.value = false
    return new Promise<void>((resolve) => {
      resolve()
      // Let InstallPrompt's chained `.finally()` run before reporting that Not now finished.
      setTimeout(() => (dismissSettled.value = true), 0)
    })
  }
  return (
    <Stack gap="sm" data-e2e="install-caller">
      <InstallPrompt
        mode={mode.value}
        onInstall={install}
        onDismiss={dismiss}
        returnFocus={() => stateLine.current}
        labels={{ title: "Install this app from your own store" }}
      />
      <p ref={stateLine} tabIndex={-1} class="text-sm text-muted" data-e2e="install-mode">
        mode: {mode.value}
      </p>
      {dismissSettled.value
        ? (
          <p class="text-sm text-muted" data-e2e="install-dismiss-settled">
            Not now finished
          </p>
        )
        : null}
      <Cluster gap="sm">
        <Button
          variant="outline"
          size="sm"
          data-e2e="install-keep-offer"
          class={PRESSED}
          aria-pressed={keep.value}
          onClick={() => (keep.value = !keep.value)}
        >
          Keep the offer when Install fails
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-e2e="install-hold"
          class={PRESSED}
          aria-pressed={hold.value}
          onClick={() => {
            hold.value = !hold.value
            dismissSettled.value = false
          }}
        >
          Hold Install while Not now finishes
        </Button>
        {pendingInstall.value
          ? (
            <Button
              variant="outline"
              size="sm"
              data-e2e="install-finish"
              onClick={() => pendingInstall.value?.()}
            >
              Finish Install
            </Button>
          )
          : null}
        <Button
          variant="outline"
          size="sm"
          data-e2e="install-offer-again"
          onClick={() => (mode.value = "prompt")}
        >
          Offer again
        </Button>
      </Cluster>
    </Stack>
  )
}

/**
 * The four cases `createInstallPrompt` tells apart, each on its own fake browser, and a caller's
 * own store. Each card but the Arabic-capable one has its own title, so no two share a region name.
 */
function InstallPromptDemo() {
  return (
    <Stack gap="xl">
      <Part title="A browser with an install dialog">
        <InstallCase
          name="prompt"
          navigator={DESKTOP}
          standalone={false}
          offer
          title="Install this app in your browser"
        />
      </Part>
      <Part title="iPhone: no dialog, so the steps">
        <InstallCase
          name="ios"
          navigator={IPHONE}
          standalone={false}
          failToggle
          title="Install this app on your iPhone"
        />
      </Part>
      <Part title="iPhone, in an app's own browser: open Safari first">
        <InstallCase name="ios-in-app" navigator={IPHONE_IN_APP} standalone={false} />
      </Part>
      <Part title="Already running installed: nothing to offer">
        <InstallCase name="installed" navigator={IPHONE} standalone />
      </Part>
      <Part title="Unmounted by the caller after it mounted hidden">
        <InstallCase
          name="unmount"
          navigator={DESKTOP}
          standalone={false}
          offer
          unmountKey
          title="Install this app, then let the caller unmount it"
        />
      </Part>
      <Part title="A caller's own store: no dialog ends the offer, a kept offer can retry">
        <InstallCallerCase />
      </Part>
    </Stack>
  )
}

export const systemDemos = {
  Shell: {
    summary:
      "Deprecated: draw `AppShell`; `Shell` is removed in the next major, and the boundary rule fails a test that imports it. The frame of a signed-in app: a header with the brand and a user menu, a sidebar from `lg` up, and the same navigation in a drawer below it.",
    wide: true,
    props: [
      {
        name: "navItems",
        type: "ShellNavItem[]",
        description:
          "The navigation, drawn in both the sidebar and the drawer. An item's `action` adds a control of its own beside it.",
      },
      {
        name: "navigate",
        type: "(href: string) => void",
        description:
          "Your router. A plain click on a link calls it instead of loading the page; Ctrl, Meta, Shift or Alt clicks and links to another origin stay the browser's.",
      },
      {
        name: "sidebarTop",
        type: "(place) => ComponentChildren",
        description:
          'Content above the navigation, drawn in the sidebar and the drawer (`place` is `"sidebar"` or `"drawer"`); `sidebarBottom` is pinned below it.',
      },
      {
        name: "collapsed",
        type: "boolean",
        default: "false",
        description:
          "Hides the desktop sidebar. With `onCollapsedChange`, the header shows a button that toggles it; you store the value.",
      },
      {
        name: "currentPath",
        type: "string",
        description: "Marks the item whose `href` equals it as the current page.",
      },
      { name: "brand", type: "ComponentChildren", description: "The header's left-hand side." },
      {
        name: "user",
        type: "ShellUser | null",
        description: "Who is signed in; the user menu opens from their avatar.",
      },
      {
        name: "userMenuItems",
        type: "ShellUserMenuItem[]",
        description: "Links, buttons and form posts in the user menu. An item with `action` is a " +
          'real `<form method="post">`, so it posts without client code; the menu itself still ' +
          "needs JavaScript to open. Its `onClick`, if given, takes the submit over.",
      },
      {
        name: "status",
        type: "ComponentChildren",
        description: "A small slot in the header, such as a connection indicator.",
      },
    ],
    snippet: `const collapsedStore = makeStorage(localStorage, "sidebar-collapsed", {
  schema: type("boolean"),
})
const collapsed = useSignal(false)
useEffect(() => {
  const stored = collapsedStore.get()
  if (stored.status === "ok") collapsed.value = stored.value
}, [])

<Shell
  brand={<Logo />}
  currentPath={url.pathname}
  navigate={(href) => router.navigate(href)}
  collapsed={collapsed.value}
  onCollapsedChange={(value) => {
    collapsed.value = value
    collapsedStore.set(value)
  }}
  sidebarTop={(place) => <WorkspaceSwitcher id={\`workspace-\${place}\`} />}
  sidebarBottom={() => <Filters />}
  navItems={[
    { name: "Dashboard", href: "/dashboard", Icon: IconHome },
    { name: "Projects", href: "/projects", Icon: IconFolder,
      action: { label: "New project", onClick: () => openCreateForm() } },
    { name: "Docs", href: "/docs", Icon: IconBookOpen },
    { name: "Settings", children: [
      { name: "Billing", href: "/settings/billing" },
      { name: "Team", href: "/settings/team", counter: unreadInvites },
    ] },
  ]}
  user={session ? { name: session.name, email: session.email } : null}
  userMenuItems={[
    { label: "Your profile", href: "/profile" },
    { label: "Sign out", action: "/sign-out", onClick: () => auth.signOut(), dataE2E: "signout" },
    { label: "Sign out everywhere", action: "/sign-out-everywhere" },
  ]}
  status={<ConnectionIndicator />}
>
  <PageContent />
</Shell>`,
    render: () => <ShellDemo />,
  },
  Rail: {
    summary:
      "The house frame's navigation: a column from `md` (72 px for `icons`, 88 px for `labels`) with three zones, of which only the middle one scrolls, and a bottom tab bar on a phone. `icons` names each cell in a tooltip; `labels` prints the name under the icon and works with no script.",
    wide: true,
    props: [
      {
        name: "variant",
        type: '"icons" | "labels"',
        description:
          "`icons` (the default) for apps, whose people learn the icons; `labels` for a site read by first-time visitors.",
      },
      {
        name: "items",
        type: "RailItem[]",
        description:
          "The destinations. An item's `counter` draws a badge and joins its name; `ariaLabel` replaces its label as the accessible name in the column, tab bar and sheet, while the visible label and the tooltip stay `label`, and should contain the visible label for speech control; `attributes` passes `data-*` attributes to its link; `sheetOnly` draws it only as a row of the phone sheet, which then marks More current while it is; `keyshortcuts` names the keys the app binds to it, announced in `aria-keyshortcuts` and shown in the icons variant's tooltip, such as \"Search (Ctrl+K)\", or under the label in the labels variant, where the pointer is fine.",
      },
      {
        name: "primary",
        type: "RailItem",
        description:
          "The one accent-filled action, pinned first in the column and in the tab bar's centre slot. A personal site leaves it out: its contact page is an ordinary entry in `bottom`.",
      },
      {
        name: "currentPath",
        type: "string",
        description:
          'Marks an exact `href` match with `aria-current="page"`, and the item whose `href` is the longest section prefix with `aria-current="true"`. `currentKey` marks by key. The list scrolls just enough to reveal a newly selected entry.',
      },
      {
        name: "navigate",
        type: "(href: string) => void",
        description:
          "The client router: called with the `href` on a plain left click on an item's same-origin link, instead of following it.",
      },
      {
        name: "onSelect",
        type: "(key: string) => void",
        description:
          "Which entry was chosen: every click of an item with no `href`, and a plain left click of a link.",
      },
      {
        name: "navigateLink",
        type: "(key: string, href: string) => void",
        description:
          "Deprecated: use `navigate` and `onSelect`. Given, it takes a link's plain click in place of `navigate`.",
      },
      {
        name: "top",
        type: "(place: RailPlace) => ComponentChildren",
        description:
          'The column\'s top zone and the sheet\'s first section, called with `"rail"` or `"sheet"`. `RailEntry` draws a link there exactly like an entry, such as a portrait linking home; a place that renders nothing gets no wrapper. For a workspace switcher in this slot, see the AppShell card.',
      },
      {
        name: "bottom",
        type: "(place: RailPlace) => ComponentChildren",
        description: "The column's bottom zone and the sheet's last section.",
      },
      {
        name: "tabBarNotice",
        type: "ComponentChildren",
        description: "A strip drawn right above the phone tab bar, such as an offline notice.",
      },
      {
        name: "moreTab",
        type: "RailMoreTab",
        description:
          "The phone bar's last slot: an `icon` drawn in place of the dots and a `counter` on its corner, spoken in its name. Its words are `labels.more`.",
      },
      {
        name: "footer",
        type: "ComponentChildren",
        description:
          "Drawn after `<main>` and outside it, under the page, such as a site's `<footer>`, which keeps its `contentinfo` landmark.",
      },
    ],
    snippet: `const Portrait = () => <img src="/me.jpg" alt="" class="size-8 rounded-full" />

<Rail
  variant="labels"
  items={[
    { key: "work", label: "Work", href: "/work", Icon: IconBriefcase },
    // The app binds W itself; the entry announces it and shows it under its label.
    { key: "writing", label: "Writing", href: "/writing", Icon: IconDocumentText, keyshortcuts: ["w"] },
    // Phone sheet only: the column reaches Home through the portrait.
    { key: "home", label: "Home", href: "/", Icon: IconHome, sheetOnly: true },
    { key: "about", label: "About", href: "/about", Icon: IconUsers, sheetOnly: true },
  ]}
  currentPath={url.pathname}
  top={(place) =>
    place === "rail" && (
      // ariaLabel says whose portrait it is and keeps the visible "Home" for speech control.
      <RailEntry
        item={{ key: "home", label: "Home", ariaLabel: "Jane Doe, home", href: "/", Icon: Portrait }}
        place="rail"
        variant="labels"
        current={url.pathname === "/" ? "page" : undefined}
      />
    )}
  // Contact is an ordinary entry, never a primary action: a personal site's nav carries none.
  bottom={(place) => (
    <RailEntry
      item={{ key: "contact", label: "Contact", href: "/contact", Icon: IconMail }}
      place={place}
      variant="labels"
      current={url.pathname === "/contact" ? "page" : undefined}
    />
  )}
  footer={<SiteFooter groups={groups} />}
>
  <Page />
</Rail>`,
    render: () => <RailDemo />,
  },
  AppShell: {
    summary:
      "All the chrome around an app's page, for a product and its admin panel alike: the icon rail with the bell and the account at its foot, the phone tab bar and sheet, the connection, and a centred page column. An app passes data, not markup.",
    wide: true,
    props: [
      {
        name: "items",
        type: "AppShellItem[]",
        description:
          "The daily destinations, each a link with an icon. Four reach the phone bar; the rest go to the sheet.",
      },
      {
        name: "currentKey",
        type: "string",
        description: 'The current item\'s key; that item gets `aria-current="page"`.',
      },
      {
        name: "account",
        type: "AppShellAccount",
        description:
          "The signed-in person, the header row's `headerHref` and `headerKeyshortcuts` (the first shown as `Kbd`, each single press announced), the menu's items, the `language` (`AccountMenuLanguage`: a Language row in the menu and the phone sheet, opening `LanguageDialog`), the theme, **Sign out**, and an optional `tag` such as `\"Admin\"`, drawn as a neutral badge. An item's `busy` keeps the menu and the phone sheet open and shows a spinner on the row while `true`.",
      },
      {
        name: "notifications",
        type: "AppShellNotifications",
        description:
          "The bell's `href` and `unread` count, spoken in its name. The bell and destinations share the closest path match. `keyshortcuts` names the keys the app binds to it, as an item's do: the first in its tooltip, such as \"Notifications (G then I)\", and each single press announced; a sequence is not announced.",
      },
      {
        name: "connection",
        type: "AppShellConnection",
        description:
          "The realtime connection. Not live, it draws a warning cell, a phone strip and a polite announcement.",
      },
      {
        name: "navigate",
        type: "(href: string) => void",
        description: "The app router's port: a plain click on any shell link calls it.",
      },
      {
        name: "switcher",
        type: "(place: RailPlace) => ComponentChildren",
        description:
          "The workspace switcher, in the column's top zone and the sheet, where it sits under a \"Workspace\" heading (`labels.switcher`) unless it draws nothing there. In the column, wrap its control in `RailCell` and give the control `railFocusRing`, so it gets the rail's tooltip and focus ring.",
      },
      {
        name: "width",
        type: '"default" | "wide"',
        description: "The page column: 48 rem, or 64 rem for tables.",
      },
      {
        name: "banner",
        type: "ComponentChildren",
        description: "Content above the page's own header, in the same column.",
      },
    ],
    snippet: `<AppShell
  items={[
    { key: "home", label: "Dashboard", href: "/", Icon: IconHome },
    { key: "notes", label: "Notes", href: "/notes", Icon: IconBookOpen },
  ]}
  currentPath={location.pathname}
  navigate={(href) => router.go(href)}
  notifications={{ href: "/notifications", unread, keyshortcuts: ["g i"] }}
  account={{
    user: { name: session.name, email: session.email },
    headerHref: "/profile",
    headerKeyshortcuts: ["g p"],
    tag: isAdminApp ? "Admin" : undefined,
    items: [{ label: "Profile", href: "/profile" }],
    language: { languages: ["en", "de", "ar"], current: language, onSelect: switchLanguage },
    theme,
    onThemeChange: setTheme,
    signOut: { label: "Sign out", action: "/sign-out" },
  }}
  connection={socketState}
  switcher={(place) =>
    place === "rail"
      ? (
        <RailCell tip={group.name}>
          <Dropdown
            trigger={<GroupMark group={group} />}
            triggerLabel={\`Group: \${group.name}\`}
            triggerClasses={\`flex size-12 items-center justify-center rounded-primary hover:bg-hover [[data-theme=ink]_&]:hover:bg-canvas \${railFocusRing}\`}
          >
            {groupItems}
          </Dropdown>
        </RailCell>
      )
      : <GroupList />}
>
  <Page />
</AppShell>`,
    render: () => <AppShellDemo />,
  },
  RailShell: {
    summary:
      "`Rail`'s icons variant under its earlier name and slot props, kept so an app can move to `AppShell` in its own time: a 72 px icon rail with tooltips from `md`, and a bottom tab bar on a phone whose last slot holds the rest.",
    wide: true,
    props: [
      {
        name: "items",
        type: "RailShellItem[]",
        description:
          "The destinations; past five, the phone bar grows a **More** slot. An item's `counter` draws a badge and joins its name.",
      },
      {
        name: "primary",
        type: "RailShellItem",
        description: "The one action pinned apart from the rest, such as **Write**.",
      },
      {
        name: "currentPath",
        type: "string",
        description: "Marks the item whose `href` equals it; `currentKey` does the same by key.",
      },
      {
        name: "navigate",
        type: "(href: string) => void",
        description:
          "Called with the `href` on a plain left click on an item's same-origin link, instead of following it; a modified or middle click stays the browser's.",
      },
      {
        name: "onSelect",
        type: "(key: string) => void",
        description:
          "Which entry was chosen, such as **Write**, which has no `href`: every click of a button item, and a plain left click of a link.",
      },
      {
        name: "navigateLink",
        type: "(key: string, href: string) => void",
        description:
          "Deprecated: use `navigate` and `onSelect`. Given, it takes a link's plain click in place of `navigate`. This card still passes it, so the old port stays proven in a browser.",
      },
      {
        name: "sidebarTop",
        type: "(place: RailShellSidebarPlace) => ComponentChildren",
        description:
          'Drawn above the items, such as a brand link; called with `"rail"` or `"overlay"`, so it can draw a compact form in the 72 px rail. For a workspace switcher in this slot, see the AppShell card.',
      },
      {
        name: "sidebarBottom",
        type: "(place: RailShellSidebarPlace) => ComponentChildren",
        description:
          "Drawn at the column's foot, such as notifications and `AccountMenu`; on a phone both slots move into the last tab's overlay.",
      },
      {
        name: "moreTab",
        type: "RailShellMoreTab",
        description:
          "The phone bar's last slot: an `icon` node, such as an avatar, and a `counter`. Its label is `labels.more`.",
      },
    ],
    snippet: `<RailShell
  items={[
    { key: "home", label: "Home", href: "/", Icon: IconHome },
    { key: "projects", label: "Projects", href: "/projects", Icon: IconFolder },
    // … more than five entries in all, and the phone bar grows a "More" slot
  ]}
  currentPath={location.pathname}
  primary={{ key: "compose", label: "Write", href: "/new", Icon: IconPencilSquare }}
  navigate={(href) => router.navigate(href)}
  sidebarTop={(place) => <BrandLink compact={place === "rail"} />}
  sidebarBottom={(place) => (
    <>
      <NotificationsLink compact={place === "rail"} />
      <AccountMenu
        user={{ name: session.name, email: session.email }}
        display={place === "rail" ? "avatar" : "full"}
        header={place === "rail"}
        triggerClasses={place === "rail"
          ? \`flex size-12 cursor-pointer items-center justify-center rounded-primary hover:bg-hover \${railFocusRing}\`
          : undefined}
        theme={theme}
        onThemeChange={setTheme}
        signOut={{ label: "Sign out", action: "/sign-out" }}
        dataE2E={\`account-menu-\${place}\`}
      />
    </>
  )}
  labels={{ more: "Account", moreDialog: "Account", counter: (n) => \`\${n} unread\` }}
  moreTab={{ icon: <Avatar name={session.name} size="sm" alt="" />, counter: unread }}
>
  <Page />
</RailShell>`,
    render: () => <RailShellDemo />,
  },
  AccountMenu: {
    summary:
      "The signed-in person's menu: who is signed in on the trigger, then the caller's items, a Language item, a theme choice and **Sign out**.",
    wide: true,
    props: [
      {
        name: "user",
        type: "AccountMenuUser",
        description: "The person: `name`, `email` and `avatarUrl`.",
      },
      {
        name: "items",
        type: "AccountMenuItem[]",
        description:
          "The caller's entries first: a link, a form post (`action`) or a button. `reload: true` on a link leaves its click to the browser, which loads the page, past `navigate`. `keyshortcuts` announces the keys the app binds to the same action and shows the first at the item's right. `busy`, given at all, keeps the menu open on press; while `true` the item shows a spinner, says it is busy and ignores presses, and a form item does not post.",
      },
      {
        name: "language",
        type: "AccountMenuLanguage",
        description:
          "`LanguageDialog`'s props without `open` and `onClose`. Given, a Language item with the language in use, named in itself, opens that dialog.",
      },
      {
        name: "theme / onThemeChange",
        type: "AccountMenuTheme / (theme) => void",
        description:
          "With `onThemeChange`, the menu draws System, Light and Dark as radio items and marks `theme`.",
      },
      {
        name: "signOut",
        type: "AccountMenuItem",
        description:
          "The last entry, after a divider; a form post, so it is never a link. Give it `busy` while a slow sign-out runs, so the menu stays open and shows it.",
      },
      {
        name: "navigate",
        type: "(href: string) => void",
        description:
          "The app's router: a plain click on a link item calls it instead of loading the page; a Ctrl-click stays the browser's.",
      },
      {
        name: "display",
        type: `"full" | "avatar"`,
        description:
          "`full` is the avatar, name and e-mail on a wide button for a sidebar; `avatar` is the avatar alone.",
      },
      {
        name: "vertical",
        type: `"up" | "down" | "auto"`,
        description: "Which way the menu opens; `up` by default, for the foot of a sidebar.",
      },
      {
        name: "horizontal",
        type: `"start" | "end" | "left" | "right"`,
        default: `"start"`,
        description:
          'Which edge of the trigger the menu lines up with in the page\'s reading direction, so the menu mirrors in right-to-left pages. `"left"` and `"right"` are deprecated aliases of `"start"` and `"end"`, kept through this major.',
      },
      {
        name: "tag",
        type: "string",
        description:
          'A short word for the role the person is signed in as, such as `"Admin"`, drawn as a neutral badge on the trigger and in the header row.',
      },
      {
        name: "header",
        type: "boolean",
        description:
          "Draws a header row at the top of the menu with the avatar, the name, the e-mail and the `tag`. Without `headerHref` it is no item and is hidden from assistive technology, as the trigger's name already says who is signed in.",
      },
      {
        name: "triggerClasses / panelClasses",
        type: "string",
        description:
          "Utilities merged over the trigger's own, such as a rail cell's shape, and over the open menu's own, such as a placement beside a rail.",
      },
      {
        name: "headerHref / headerKeyshortcuts",
        type: "string / string[]",
        description:
          'Makes the header row (avatar, name, e-mail) the first item, a link such as to the profile. `headerKeyshortcuts` shows the first key the app binds to it at its right and announces each single press; a sequence such as `"g p"` is shown, not announced.',
      },
      {
        name: "dataE2E",
        type: "string",
        description:
          'Sets `data-e2e` on the trigger (default `"account-menu-button"`) and scopes the menu\'s header, language and theme hooks with the same prefix (stripping a trailing `"-button"`).',
      },
    ],
    snippet: `<AccountMenu
  user={{ name: "Uma Lee", email: "uma@example.com" }}
  headerHref="/profile"
  headerKeyshortcuts={["g p"]}
  items={[
    { label: "Profile", href: "/profile" },
    // The app binds "?" itself; the item announces it and shows it
    { label: "Keyboard shortcuts", onClick: openShortcuts, keyshortcuts: ["?"] },
  ]}
  navigate={(href) => router.navigate(href)}
  language={{ languages: ["en", "de", "ar"], current: language, onSelect: switchLanguage }}
  theme={theme}
  onThemeChange={setTheme}
  // busy while a slow sign-out runs; the menu stays open and shows a spinner
  signOut={{ label: "Sign out", action: "/sign-out", onClick: signOut, busy: signingOut }}
/>`,
    render: () => <AccountMenuDemo />,
  },
  SiteHeader: {
    summary:
      "The top bar of a public site: the brand, its links, and a menu that holds the links on a narrow screen, works without JavaScript and, with it, closes when focus leaves it.",
    wide: true,
    props: [
      {
        name: "links",
        type: "SiteHeaderLink[]",
        description:
          "The links, each a label, an `href`, an optional icon and an optional `external` mark. With none, the bar has no navigation and no menu button.",
      },
      {
        name: "currentPath",
        type: "string",
        description: "Marks the link whose `href` equals it as the current page.",
      },
      { name: "brand", type: "ComponentChildren", description: "The start of the bar." },
      {
        name: "actions",
        type: "ComponentChildren",
        description: "Buttons that stay in view at every width.",
      },
      {
        name: "phoneMenuFooter",
        type: "ComponentChildren",
        description:
          "Content after the links in the phone menu. Both groups scroll together. Without links there is no menu.",
      },
      {
        name: "data-*",
        type: "string",
        description:
          "Any `data-*` attribute, such as an analytics event name, on the root `<header>`; a link takes its own on both of its copies.",
      },
    ],
    snippet: `<SiteHeader
  brand={<Logo />}
  currentPath={url.pathname}
  links={[
    { label: "Product", href: "/product" },
    { label: "Pricing", href: "/pricing" },
    { label: "Docs", href: "/docs", Icon: IconBookOpen },
    {
      label: "GitHub",
      href: "https://github.com/acme",
      external: true,
      externalHint: "(opens github.com)",
    },
  ]}
  actions={<Button size="sm" onClick={() => navigate("/get-started")}>Get started</Button>}
  phoneMenuFooter={
    <LanguagePicker
      mode="links"
      languages={["en", "ar", "fr", "de", "es"]}
      current="en"
      href={(tag) => "/" + tag}
      class="mt-4 border-t border-subtle pt-4 [&_a]:min-h-11 [&_a]:min-w-11 [&>span]:h-11"
    />
  }
  data-section="header"
/>`,
    render: () => (
      <Stack gap="md">
        <SiteHeaderDemo />
        <SiteHeaderLanguageDemo />
        <SiteHeaderBareDemo />
        {(["en", "ar"] as const).map((language) => {
          const rtl = language === "ar"
          return (
            <div
              key={language}
              data-e2e="phone-languages"
              lang={language}
              dir={rtl ? "rtl" : "ltr"}
              class="lg:hidden"
            >
              <SiteHeader
                brand={<span class="text-lg font-semibold">Acme</span>}
                links={[
                  { label: rtl ? "الرئيسية" : "Home", href: "/" },
                  { label: rtl ? "المزايا" : "Features", href: "/features" },
                  { label: rtl ? "الأسعار" : "Pricing", href: "/pricing" },
                ]}
                labels={rtl
                  ? { menu: "القائمة", nav: "التنقل الرئيسي" }
                  : { nav: "Navigation with language links" }}
                actions={<Button class="min-w-11">{rtl ? "ابدأ" : "Start"}</Button>}
                phoneMenuFooter={
                  <LanguagePicker
                    mode="links"
                    languages={[...DEMO_LANGUAGES, "fr-CA", "es-MX", "en-GB", "nl"]}
                    current={language}
                    href={(tag) => `#language-${tag}`}
                    labels={{ label: rtl ? "اللغة" : "Language" }}
                    class="mt-4 border-t border-subtle pt-4 [&_a]:min-h-11 [&_a]:min-w-11 [&>span]:h-11"
                  />
                }
              />
            </div>
          )
        })}
      </Stack>
    ),
  },
  SiteFooter: {
    summary:
      "The footer of a public site: groups of links, each a named navigation, with optional brand, side and bottom slots. No JavaScript.",
    wide: true,
    props: [
      {
        name: "groups",
        type: "SiteFooterGroup[]",
        description:
          "The link columns, each a title and links of a label, an `href` and an optional `external` mark.",
      },
      { name: "brand", type: "ComponentChildren", description: "Shown above the groups." },
      {
        name: "aside",
        type: "ComponentChildren",
        description: "Below the groups on a phone, their last third from `lg` up.",
      },
      {
        name: "bottom",
        type: "ComponentChildren",
        description: "The bottom line, such as the copyright, under a border.",
      },
      {
        name: "data-*",
        type: "string",
        description:
          "Any `data-*` attribute, such as an analytics event name, on the root `<footer>`; a link takes its own on its `<a>`.",
      },
    ],
    snippet: `<SiteFooter
  brand={<Logo />}
  groups={[
    { title: "Product", links: [{ label: "Pricing", href: "/pricing" }] },
    {
      title: "Community",
      links: [{ label: "Source code", href: "https://github.com/acme", external: true }],
    },
  ]}
  aside={<NewsletterForm />}
  bottom="© 2026 Acme"
  data-section="footer"
/>`,
    render: () => <SiteFooterDemo />,
  },
  AuthForm: {
    summary:
      "Sign-in, sign-up and one-time-code forms that hand what was typed to your callbacks and post natively before the page's script has loaded.",
    wide: true,
    props: [
      { name: "mode", type: '"sign-in" | "sign-up"', description: "Which form to show." },
      {
        name: "step",
        type: '"credentials" | "one-time-code"',
        description: "The login and password, or the code sent to the user.",
      },
      {
        name: "onSignIn",
        type: "({ login, password }) => void",
        description: "Called on submit; `onSignUp` and `onOneTimeCode` match the other forms.",
      },
      {
        name: "busy",
        type: "boolean",
        default: "false",
        description: "Disables the form while a request is running.",
      },
      {
        name: "error",
        type: "string | { message, field? }",
        description: "Shown above the form, and beside the field it names.",
      },
      {
        name: "names",
        type: "{ login?, password?, code? }",
        default: '"login", "password", "code"',
        description:
          "The inputs' name attributes, so a post without script sends the field names your API expects. The callbacks keep their shape.",
      },
      {
        name: "modeHrefs",
        type: '{ "sign-in": string; "sign-up": string }',
        description:
          "Each mode's page. The mode switch becomes a link that works without script; a plain click still calls onModeChange when given.",
      },
      {
        name: "action",
        type: "string",
        description: "Where the form posts when no script is running.",
      },
      {
        name: "passkeyAutofill",
        type: "boolean",
        default: "false",
        description:
          'On sign-in, the login field\'s autofill also offers saved passkeys (autocomplete "username webauthn"). Your page starts the conditional WebAuthn request.',
      },
      {
        name: "defaultLogin",
        type: "string",
        description:
          "The login field's starting value, so a page that sends a person back can hand their address back. Typing replaces it.",
      },
      {
        name: "onLoginInput",
        type: "(login: string) => void",
        description:
          'Called on every input of the login field with its value as typed, for an action that needs the address first, such as "Email me a sign-in link". Never the password.',
      },
      {
        name: "submitVariant",
        type: "ButtonVariant",
        default: `"primary"`,
        description:
          'The credentials submit\'s variant. `"secondary"` when the page\'s one primary action is outside the form, such as "Try it now" above sign-up. The code step stays primary.',
      },
      {
        name: "footer",
        type: "ComponentChildren",
        description: "Shown below the form, inside it: a link back to sign-in, for instance.",
      },
      {
        name: "beforeSubmit",
        type: "ComponentChildren",
        description:
          "Shown on the credentials step between the password and the submit, so the submit stays last: a bot-check widget or a terms checkbox.",
      },
      {
        name: "ariaLabel",
        type: "string",
        default: "the mode or step: Sign in, Sign up or Verify code",
        description:
          "The form's accessible name on every step. Give one when two forms on a page would share a name.",
      },
    ],
    snippet: `// End-to-end tests find each control by a fixed data-e2e, whatever the labels say:
// auth-form (the form), auth-form-login, auth-form-password, auth-form-password-toggle,
// auth-form-code, auth-form-submit, auth-form-mode-switch and auth-form-error (a message).
// When busy ends, the focus the disabled submit dropped goes to the error the answer brought.
<AuthForm
  mode={mode}
  step={step}
  onModeChange={setMode}
  modeHrefs={{ "sign-in": "/sign-in", "sign-up": "/sign-up" }} // the switch is a link
  onSignIn={({ login, password }) => auth.signIn(login, password)}
  onSignUp={({ login, password }) => auth.signUp(login, password)}
  onOneTimeCode={(code) => auth.verify(code)}
  busy={pending}
  error={error} // string, or { message, field: "login" | "password" | "code" }
  names={{ login: "username", code: "otp" }} // what a post without script sends
  defaultLogin={address} // handed back by a page that sent the person here
  onLoginInput={(login) => typedLogin = login} // the login as typed, never the password
  action="/auth/sign-in"
  footer={<a class="pc-link" href="/sign-in">Back to sign in</a>}
  beforeSubmit={<BotCheck />} // between the password and the submit, which stays last
  ariaLabel="Sign in with passkeys" // the form's name, when two forms on a page would share one
/>

// The page's one primary action is above the form, so the form's submit steps down:
<Button onClick={tryAsGuest}>Try it now</Button>
<AuthForm mode="sign-up" step="credentials" onSignUp={signUp} submitVariant="secondary" />`,
    render: () => (
      <Stack gap="xl">
        <Part title="Sign in and sign up, side by side">
          <AuthFormAutofillDemo />
        </Part>
        <Part title="Driven by buttons in place of a server">
          <AuthFormInteractiveDemo />
        </Part>
        <Part title="After a refused submit, focus goes to the error">
          <AuthFormRoundTripDemo />
        </Part>
        <Part title="With the field names your API expects">
          <AuthFormNamesDemo />
        </Part>
        <Part title="With the mode switch as a link">
          <AuthFormModeLinkDemo />
        </Part>
        <Part title="With a login handed back, and reported as typed">
          <AuthFormLoginInputDemo />
        </Part>
        <Part title="With passkeys offered in the login field's autofill">
          <div class="max-w-sm" data-e2e="auth-form-passkey-demo">
            <AuthForm
              mode="sign-in"
              step="credentials"
              action="/auth/sign-in"
              passkeyAutofill
              ariaLabel="Sign in with passkeys"
            />
          </div>
        </Part>
        <Part title="With a secondary submit, under the page's one primary action">
          <div class="flex max-w-sm flex-col gap-4" data-e2e="auth-form-submit-variant-demo">
            <Button type="button" class="w-full">Try it now</Button>
            <AuthForm
              mode="sign-up"
              step="credentials"
              action="/auth/sign-up"
              submitVariant="secondary"
              ariaLabel="Sign up, secondary submit"
            />
          </div>
        </Part>
        <Part title="With a link below the form">
          <div class="max-w-sm" data-e2e="auth-form-footer-demo">
            <AuthForm
              mode="sign-up"
              step="credentials"
              action="/auth/sign-up"
              footer={<a class="pc-link" href="#system">Back to sign in</a>}
              ariaLabel="Sign up, link below"
            />
          </div>
        </Part>
        <Part title="With a control before the submit">
          <div class="max-w-sm" data-e2e="auth-form-before-submit-demo">
            <AuthForm
              mode="sign-up"
              step="credentials"
              action="/auth/sign-up"
              beforeSubmit={
                <Checkbox name="terms" required>I accept the terms of service</Checkbox>
              }
              ariaLabel="Sign up, control before submit"
            />
          </div>
        </Part>
      </Stack>
    ),
  },
  Calendar: {
    summary:
      "A month grid of days to pick from, each showing how many places are left, as links or as buttons with full keyboard support.",
    wide: true,
    props: [
      {
        name: "monthAnchor",
        type: "string",
        description: "The first day of the month on screen, as `YYYY-MM-DD`.",
      },
      {
        name: "minDate",
        type: "string",
        description: "The first day that can be picked; `maxDate` is the last.",
      },
      {
        name: "availableByDate",
        type: "Record<string, number>",
        description: "Places left per day; a day left out or at `0` cannot be picked.",
      },
      {
        name: "onSelectDate",
        type: "(date: string) => void",
        description: "Turns the days into buttons; without it they are links.",
      },
      {
        name: "onSelectMonth",
        type: "(monthAnchor: string) => void",
        description:
          "Asked for another month; the owner decides whether to show it. Month arrows are 44 px square below `sm` and 36 px square from `sm` up.",
      },
      {
        name: "today",
        type: "string",
        default: "the clock's date",
        description: "Pins today, with `timeZone`, so a render does not depend on the clock.",
      },
      {
        name: "locale",
        type: "string",
        default: '"en-GB"',
        description:
          "Sets the weekday names, and the first day of the week unless `firstWeekday` is set.",
      },
      {
        name: "firstWeekday",
        type: "number",
        default: "the locale's",
        description: "Starts the week on another day, `1` = Monday … `7` = Sunday.",
      },
      {
        name: "dateHref / monthHref",
        type: "(date: string) => string",
        default: "`?date=YYYY-MM-DD` / `?month=YYYY-MM-DD`",
        description:
          "The day links drawn without `onSelectDate` and the month arrows' links without `onSelectMonth`. Both defaults keep the current path.",
      },
      {
        name: "lowAvailabilityThreshold",
        type: "number",
        default: "4",
        description: "The available count at or below which a day gets the low-availability dot.",
      },
      {
        name: "headingLevel",
        type: "2 | 3 | 4 | 5 | 6",
        default: "3",
        description: "The month heading's level, to fit the page around the calendar.",
      },
    ],
    snippet: `<Calendar
  monthAnchor="2026-03-01"
  minDate="2026-03-01"
  maxDate="2026-04-30"
  today="2026-03-10"
  timeZone="UTC"
  availableByDate={{ "2026-03-12": 3, "2026-03-13": 0 }}
  selectedDate="2026-03-12"
  onSelectDate={(date) => picked.value = date}
  locale="en-GB"
/>`,
    render: () => (
      <Grid minColumnWidth="md" gap="lg" class="sm:grid-cols-2">
        <Part title="Links, in three locales">
          <CalendarLocaleDemo />
        </Part>
        <Part title="Buttons and the keyboard">
          <CalendarInteractiveDemo />
        </Part>
        <Part title="An owner that refuses every month">
          <CalendarRefusingDemo />
        </Part>
        <Part title="An owner that answers late">
          <CalendarLateDemo />
        </Part>
        <Part title="A week that starts on Sunday">
          <CalendarFirstWeekdayDemo />
        </Part>
      </Grid>
    ),
  },
  StateInit: {
    summary:
      "Hands data from the server render to the browser as JSON in the page, which `readStateInit` reads back.",
    // Wide: its row partner `ImageLightbox` moved to the ui page as `ZoomableImages`.
    wide: true,
    snippet: `// Wherever the server renders the page:
<StateInit data={{ userId: user.id, features: enabledFeatures }} />

// Anywhere on the client:
const state = readStateInit<{ userId: string; features: string[] }>()`,
    render: () => <StateInitDemo />,
  },
  SEOHead: {
    summary:
      "The title, description, social-card and structured-data tags a page needs in its head, from one object; this card shows them as `seoHeadTags` returns them.",
    wide: true,
    props: [
      { name: "title", type: "string", description: "The page's title." },
      { name: "description", type: "string", description: "One or two sentences for results." },
      {
        name: "canonical",
        type: "string",
        description: "The page's one address; a fragment is dropped.",
      },
      {
        name: "crumbs",
        type: "Crumb[]",
        description: "The breadcrumb trail, root first, published as a `BreadcrumbList`.",
      },
      { name: "jsonLd", type: "unknown[]", description: "More structured data for the graph." },
      {
        name: "imageAlt",
        type: "string",
        description: "The preview image described in words; published only with an `ogImage`.",
      },
      {
        name: "imageWidth",
        type: "number",
        description: "The preview image's width in pixels; published only with an `ogImage`.",
      },
      {
        name: "imageHeight",
        type: "number",
        description: "The preview image's height in pixels; published only with an `ogImage`.",
      },
      {
        name: "twitterCreator",
        type: "string",
        description: "The author's Twitter/X handle, as `twitter:creator`.",
      },
      {
        name: "twitterSite",
        type: "string",
        description: 'The site\'s Twitter/X handle, such as `"@acme"`, as `twitter:site`.',
      },
      {
        name: "twitterCard",
        type: `"summary" | "summary_large_image"`,
        default: "`summary_large_image` with an `ogImage`, else `summary`",
        description: "Sets `twitter:card` when the default is wrong for the page.",
      },
      {
        name: "ogType",
        type: `"website" | "article" | "profile" | "service"`,
        default: `"website"`,
        description: "The page's `og:type`.",
      },
      {
        name: "noindex",
        type: "boolean",
        description: "Writes `noindex, nofollow` instead of `index, follow`.",
      },
      {
        name: "locale",
        type: "string",
        description: 'The page\'s `og:locale`, such as `"en_US"`.',
      },
      {
        name: "alternates",
        type: "{ lang: string; url: string; ogLocale?: string }[]",
        description:
          "Each link keeps `lang` as its `hreflang`. With `locale` set, each distinct other locale gets an `og:locale:alternate` tag. Set `ogLocale` to supply its value or omit it to derive it from `lang` (`pt-br` becomes `pt_BR`). Links to this page and `x-default` get no Open Graph tag.",
      },
    ],
    snippet: `<SEOHead
  title="Blue widget — Acme"
  description="Specifications, prices and reviews for the blue widget."
  canonical="https://example.com/products/widgets/12"
  ogImage="https://example.com/og/widgets.png"
  imageAlt="A blue widget on a desk"
  imageWidth={1200}
  imageHeight={630}
  siteName="Acme"
  twitterCreator="@jane"
  locale="en_GB"
  alternates={[{ lang: "ru", url: "https://example.com/ru/products/widgets/12", ogLocale: "ru_RU" }]}
  jsonLd={[{ "@type": "Organization", name: "Acme" }]}
  crumbs={[
    { name: "Home", href: "/" },
    { name: "Widgets", href: "/products/widgets" },
    { name: "Blue widget" },
  ]}
/>

// The same tag set as data, for an app whose head is not a component tree:
const tags = seoHeadTags(head)`,
    render: () => <SeoHeadTagList />,
  },
  SWUpdater: {
    summary:
      "Registers the service worker and, once a new version is waiting, offers the visitor a reload.",
    wide: true,
    props: [
      {
        name: "scriptUrl",
        type: "string",
        default: '"/sw.js"',
        description: "The worker's script.",
      },
      {
        name: "reload",
        type: "() => void",
        default: "reloads the page",
        description: "Runs once the new version has taken over.",
      },
      {
        name: "labels",
        type: "Partial<SWUpdaterLabels>",
        default: "DEFAULT_SW_UPDATER_LABELS",
        description:
          'The bar\'s words: `message` ("A new version is ready"), `reload` ("Reload") and `dismiss` ("Dismiss").',
      },
      {
        name: "message / reloadLabel / dismissLabel",
        type: "string",
        description:
          "Deprecated aliases of `labels.message`, `labels.reload` and `labels.dismiss` that win over them; removed in the next major.",
      },
      {
        name: "updateMessage",
        type: "unknown",
        default: '{ action: "skipWaiting" }',
        description: "What the button posts to the waiting worker; it must recognise it.",
      },
      {
        name: "onUpdate",
        type: "() => void",
        description: "Called when an update is found; `onError` when registering fails.",
      },
    ],
    snippet: `<SWUpdater
  scriptUrl="/sw.js"
  reload={() => globalThis.location.reload()}
  onUpdate={() => app.toast.info({ body: "Updating…" })}
  onError={(error) => app.report(error)}
/>

// Only when the worker speaks another dialect — the default is { action: "skipWaiting" }:
<SWUpdater scriptUrl="/sw.js" updateMessage={{ type: "SKIP_WAITING" }} />`,
    render: () => (
      <Stack gap="xl">
        <Part title="Mounted with nothing waiting">
          <SwUpdaterQuietDemo />
        </Part>
        <Part title="Handlers that change after mount">
          <SwUpdaterHandlersDemo />
        </Part>
        <Part title="The function underneath, on a fake registration">
          <SwUpdaterDemo />
        </Part>
        <Part title="Against a real service worker">
          <SwUpdaterLiveDemo />
        </Part>
      </Stack>
    ),
  },
  SyncStatus: {
    summary:
      "One compact line for a header that says whether offline changes reached the server: offline, waiting, syncing, or failed with a Retry.",
    wide: true,
    props: [
      { name: "online", type: "boolean", description: "Whether the browser has a network." },
      { name: "pending", type: "number", description: "How many changes wait to be sent." },
      { name: "syncing", type: "boolean", default: "false", description: "A sync is running." },
      {
        name: "failed",
        type: "boolean",
        default: "false",
        description: "The last sync failed; with `onRetry`, a Retry button shows.",
      },
      {
        name: "labels",
        type: "Partial<SyncStatusLabels>",
        description: "Replaces any of the words; the counted ones are functions of `pending`.",
      },
    ],
    snippet: `<SyncStatus
  online={connection.online.value}
  pending={pending.value}
  syncing={syncing.value}
  failed={failed.value}
  onRetry={() => runSync()}
/>`,
    render: () => <SyncStatusDemo />,
  },
  SavedCopyNotice: {
    summary:
      "The banner above a list that says it is a copy saved on this device, and when; announced once when the copy arrives.",
    wide: true,
    props: [
      {
        name: "savedAt",
        type: "Date | number | null",
        description:
          "When the copy on screen was saved. `null` while the list is fresh: the notice is then an empty live region.",
      },
      {
        name: "formatTime",
        type: "(savedAt: Date) => string",
        default: "date and clock time",
        description:
          "Words the time, once for each copy. Return a clock time, which stays true, not a relative one.",
      },
      {
        name: "labels",
        type: "Partial<SavedCopyNoticeLabels>",
        description: "Replaces `title` and `body(time)`.",
      },
      {
        name: "class",
        type: "string",
        description:
          "Utilities for the banner, applied only while it shows. Any other attribute, such as `id` or `data-e2e`, lands on the element in both states.",
      },
    ],
    snippet: `<SavedCopyNotice savedAt={tokens.savedAt.value} />

// Reworded and in another language
<SavedCopyNotice
  savedAt={tokens.savedAt.value}
  formatTime={(savedAt) => timeOfDay.format(savedAt)}
  labels={{
    title: "Copie enregistrée",
    body: (time) => \`Serveur injoignable. Copie enregistrée à \${time}.\`,
  }}
/>`,
    render: () => <SavedCopyNoticeDemo />,
  },
  ConflictChooser: {
    summary:
      "The changes the server did not take, each explained in plain words, with Keep mine and Use theirs; inline, or inside a `Modal`.",
    wide: true,
    props: [
      {
        name: "conflicts",
        type: "ConflictItem[]",
        description:
          "Each with an `id`, a `label` and a `reason`: `version`, `gone` or `rejected`, which pick the words and the buttons.",
      },
      {
        name: "onKeepMine",
        type: "(id: string) => void | Promise",
        description: "Keeps this person's version; a promise keeps the buttons busy.",
      },
      {
        name: "onUseTheirs",
        type: "(id: string) => void | Promise",
        description: "Takes the server's version, or drops the change.",
      },
      {
        name: "labels",
        type: "ConflictChooserLabelOverrides",
        description: "Replaces any of the words, per reason for the buttons.",
      },
      {
        name: "headingLevel",
        type: "2 | 3 | 4 | 5 | 6",
        default: "2",
        description: "The heading's level, to fit the page or the dialog around it.",
      },
    ],
    snippet: `<ConflictChooser
  conflicts={entries.filter((e) => e.conflict).map((e) => ({
    id: String(e.seq),
    label: e.payload.title,
    reason: e.conflict.reason,
  }))}
  onKeepMine={(id) => outbox.keepMine(byId(id)).then(refresh)}
  onUseTheirs={(id) => outbox.useTheirs(byId(id)).then(refresh)}
/>`,
    render: () => <ConflictChooserDemo />,
  },
  UnsentChangesDialog: {
    summary:
      "Asks before signing out while changes wait to reach the server: send them first, sign out anyway, or stay; then shows the wait in the same dialog.",
    wide: true,
    props: [
      {
        name: "unsent",
        type: "number",
        description: "Changes still waiting, those that need a choice included.",
      },
      {
        name: "conflicts",
        type: "number",
        description:
          "How many of them the server refused. Once only these are left, the primary becomes Review changes.",
      },
      {
        name: "sent",
        type: "number",
        description:
          "Sent since Send was pressed. The heading shows the total, with the unsent count below and progress while online.",
      },
      {
        name: "state",
        type: '"ask" | "sending" | "offline" | "retrying"',
        description: "Where the wait stands; the caller owns the sending.",
      },
      {
        name: "onSend / onSignOut / onCancel / onReview",
        type: "() => void",
        description: "One per action. Escape, the close control and the backdrop call onCancel.",
      },
      {
        name: "labels",
        type: "Partial<UnsentChangesDialogLabels>",
        description: "Replaces any of the words.",
      },
    ],
    snippet: `{asking.value && (
  <UnsentChangesDialog
    unsent={entries.value.length}
    conflicts={entries.value.filter((e) => e.conflict).length}
    sent={sent.value}
    state={sending.value ? (online.value ? "sending" : "offline") : "ask"}
    onSend={startSending}
    onSignOut={signOut}
    onCancel={() => (asking.value = false)}
    onReview={openConflicts}
  />
)}`,
    render: () => <UnsentChangesDialogDemo />,
  },
  MailedCodeStep: {
    summary:
      "The step after an app mailed a code: Check your inbox, type the code, Continue, with a resend and the way back to another address.",
    wide: true,
    props: [
      {
        name: "sentence",
        type: "ComponentChildren",
        description: "Where the code went, with the address in bold.",
      },
      { name: "minutes", type: "number", description: "How long the code works, said under it." },
      {
        name: "onSubmit",
        type: "(code: string) => void",
        description: "Gets the code without whitespace; dashes and underscores stay.",
      },
      { name: "onResend", type: "() => void", description: "Sends a new code." },
      {
        name: "onChangeEmail",
        type: "() => void",
        description: "Goes back to the step that asks for the address.",
      },
      {
        name: "busy",
        type: "boolean",
        default: "false",
        description: "The code is being checked; a second submit is ignored.",
      },
      {
        name: "error",
        type: "string | null",
        description: "Why the code was refused; the field takes focus with its text selected.",
      },
      {
        name: "pattern",
        type: "RegExp",
        description:
          "A whole code's shape. A refused code never reaches onSubmit; a paste or autofill it accepts submits at once.",
      },
      {
        name: "readyAt",
        type: "number",
        description: "When a new code may be sent, for ResendButton's countdown.",
      },
      {
        name: "resending",
        type: "boolean",
        default: "false",
        description: "A new code is being sent.",
      },
      {
        name: "headingLevel",
        type: "1 | 2 | 3",
        default: "2",
        description: "The heading's level; 1 when the step is the page's main content.",
      },
    ],
    snippet: `// data-e2e: mailed-code-step, mailed-code-step-code, mailed-code-step-submit,
// mailed-code-step-change-email, plus ResendButton's resend-button-*.
// The code field hints “Not there? Check your spam folder.” Set labels.spam to "" to hide it.
<MailedCodeStep
  sentence={<>We sent a code to <strong>{email}</strong>.</>}
  minutes={15}
  pattern={/^\w{3}-\w{3}$/} // a paste that matches submits at once
  busy={checking}
  error={error} // "That code is wrong or has expired."
  readyAt={sentAt + 60_000}
  resending={resending}
  onSubmit={(code) => auth.verify(email, code)}
  onResend={() => auth.sendCode(email)}
  onChangeEmail={() => setStep("email")}
/>`,
    render: () => <MailedCodeStepDemo />,
  },
  InstallPrompt: {
    summary:
      'A dismissible offer to install the app: an Install button where the browser has a dialog, the Share steps on iPhone and iPad, and "open in Safari first" in an iOS in-app browser.',
    wide: true,
    props: [
      {
        name: "mode",
        type: '"prompt" | "ios" | "ios-in-app" | "installed" | "unavailable"',
        description: "What to offer; `createInstallPrompt().mode` from preact-signals fits.",
      },
      {
        name: "onInstall",
        type: "() => void | Promise",
        description: "Opens the browser's install dialog; a failure shows in the card.",
      },
      {
        name: "onDismiss",
        type: "() => void | Promise",
        description: "Hides the offer; the store remembers it through its port.",
      },
      {
        name: "returnFocus",
        type: "() => HTMLElement | null",
        description: "Where focus goes when the card leaves with focus inside it.",
      },
    ],
    snippet: `const install = createInstallPrompt({ dismissed: localFlag("install-dismissed") })
install.watch()

<InstallPrompt
  mode={install.visible.value ? install.mode.value : "unavailable"}
  onInstall={install.install}
  onDismiss={install.dismiss}
/>`,
    render: () => <InstallPromptDemo />,
  },
} satisfies DemoFragment
