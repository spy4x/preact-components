/**
 * Shared machinery for every browser check: the results ledger, the small `Devtools` client that
 * drives Chromium over the DevTools Protocol, and the key-press/poll helpers more than one package
 * file needs.
 *
 * This module exists so there is exactly one of each: one results array, one `Devtools` class, one
 * `pressKey`. `pages/verify.ts` owns the browser's startup and teardown and calls into one file per
 * workspace package under `pages/checks/`; every one of those files imports what it needs from here
 * rather than redefining it.
 *
 * The ledger is a {@link Run}: it holds the checks *and* what became of every package block the run
 * committed to, because those two facts have to be printed on the same line to be read together.
 * `harness.test.ts` drives a `Run` directly with fake blocks, which is why the isolation and the
 * summary line are methods on an object a test can create rather than free functions over
 * module-level state.
 *
 * **A standing hazard for any check that reloads or renavigates the one page every block shares**:
 * the guide shell's route effect (`ui-guide/shell.tsx`) re-runs on every load and scrolls toward whatever
 * card the address currently deep-links to, which an earlier block's own routing may have left
 * pointed anywhere — `system/`'s `authFormNoScriptChecks` waits that scroll out before it returns,
 * for exactly this reason. A future check that needs a fresh, unhydrated load has a cleaner option
 * this one does not take: open a second tab for it (`connect` takes a port, not a fixed target) and
 * leave the shared page, and its address, untouched by the reload entirely.
 */

import { join } from "node:path"
import type { GuidePageId } from "@spy4x/preact-ui-guide/registry"
import { pageHref } from "@spy4x/preact-ui-guide/routes"

/** One assertion's outcome. */
export interface CheckRecord {
  /** What was asserted, in the present tense. */
  name: string
  /** Whether it held. */
  ok: boolean
  /** Evidence printed next to the name. */
  detail: string
}

/**
 * How one committed package block ended.
 *
 * `NeverRan` is the state a block is committed in, not a state something sets afterwards: a run
 * names its blocks before it tries to run any of them, so a phase that falls over before reaching
 * them reports every one of them as never run. That is what separates a browser phase that died
 * during startup from one that was left out with `--static`, where no block is ever committed.
 */
export enum BlockOutcome {
  /** Committed to, and not reached. */
  NeverRan = 1,
  /** Started and threw part-way, so the rest of its checks never ran. */
  StoppedPartWay = 2,
  /** Ran to the end of its file. */
  Completed = 3,
}

/** One workspace package's browser checks, named so a throw inside can be reported against it. */
export interface CheckBlock<Context> {
  /** The package directory the checks belong to, e.g. `ui`. */
  name: string
  /** Runs that package's checks. */
  run: (context: Context) => Promise<void>
}

/**
 * Render a thrown value for the detail column; a non-`Error` throw is as readable as any other.
 * Exported so `pages/launch.ts` and `pages/verify.ts` share this instead of each defining a copy.
 */
export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * One verify run's ledger: every check it recorded, and what became of every package block it
 * committed to.
 *
 * Both halves matter to the last line. Counting checks alone cannot tell a complete run from one
 * that lost a block, because a lost block takes its checks out of the denominator as well as the
 * numerator — `43/46` and `60/60` look equally healthy. Holding the committed block names next to
 * the checks is what lets {@link summaryLine} say which blocks are missing from the totals.
 */
export class Run {
  #checks: CheckRecord[] = []
  #blocks = new Map<string, BlockOutcome>()
  #current?: string
  #clock: () => number
  #lastProgressAt: number

  /**
   * @param clock Milliseconds from any fixed origin; a test passes its own to step time by hand.
   */
  constructor(clock: () => number = () => performance.now()) {
    this.#clock = clock
    this.#lastProgressAt = clock()
  }

  /**
   * Milliseconds since this run last made progress: recorded a check, started a block, or was told
   * to by {@link noteProgress}. The browser phase's stall limit reads this (#466).
   */
  sinceProgress(): number {
    return this.#clock() - this.#lastProgressAt
  }

  /** Count now as progress — the browser phase calls this as it starts. */
  noteProgress(): void {
    this.#lastProgressAt = this.#clock()
  }

  /** Every check recorded so far, in the order they were recorded. */
  get checks(): readonly CheckRecord[] {
    return this.#checks
  }

  /** The last check recorded, or `undefined` before the first one. */
  get lastCheck(): CheckRecord | undefined {
    return this.#checks.at(-1)
  }

  /**
   * The last check that genuinely passed, or `undefined` if none has.
   *
   * Different from {@link lastCheck}: the entry `runBlocks` itself records for a block that threw —
   * `"the ${block.name} checks ran to completion"`, `ok: false` — is a check *record* like any
   * other, so `lastCheck` can return it. Naming that as "the last completed check" in a later
   * block's own failure detail would be naming a previous block's failure marker as if it were a
   * check that had passed — found in review. This getter skips every failed entry, including
   * another block's own marker, to find the last one that actually held.
   */
  get lastPassedCheck(): CheckRecord | undefined {
    return this.#checks.findLast((entry) => entry.ok)
  }

  /** Every committed block, in commit order, with how it ended. */
  get blocks(): ReadonlyMap<string, BlockOutcome> {
    return this.#blocks
  }

  /**
   * The package block currently inside {@link runBlocks}, or `undefined` between blocks and
   * outside a run entirely.
   *
   * This is what lets a run that hangs *inside* one block's checks — rather than dying outright —
   * name that block in a report: {@link Run.lastCheck} alone would only say what finished just
   * before it, not what never got the chance to.
   */
  get currentBlock(): string | undefined {
    return this.#current
  }

  /**
   * Record one assertion.
   *
   * @param name What was asserted, in the present tense.
   * @param ok Whether it held.
   * @param detail Evidence printed next to the name.
   */
  record(name: string, ok: boolean, detail = ""): void {
    this.#checks.push({ name, ok, detail })
    this.noteProgress()
  }

  /**
   * Commit this run to a list of package blocks before any of them is attempted.
   *
   * Committing early is the whole point: a run that dies during browser startup has still said
   * which blocks it meant to run, so the last line can name them instead of reporting a short but
   * apparently complete set of checks.
   *
   * @param names Package names, in run order. Committing a name twice leaves its outcome alone.
   */
  commit(names: readonly string[]): void {
    for (const name of names) {
      if (!this.#blocks.has(name)) this.#blocks.set(name, BlockOutcome.NeverRan)
    }
  }

  /**
   * Run every block, isolated from the others.
   *
   * A throw inside one block is recorded as exactly one failed check naming that package, and the
   * next block still runs. Without this, a single throw ended the phase and took every later
   * package's checks with it — silently, because the report's denominator shrank along with its
   * numerator.
   *
   * `recover` runs **only** after a block threw, never between two blocks that finished. A reset
   * that ran unconditionally would hide a real failure: a block that leaves a dialog open because
   * the dialog genuinely refuses to close should break the next block loudly, not be tidied up.
   *
   * @param blocks The blocks to run, in order.
   * @param context Passed to each block's `run`.
   * @param recover Best-effort cleanup after a throw; its own failure is ignored.
   */
  async runBlocks<Context>(
    blocks: readonly CheckBlock<Context>[],
    context: Context,
    recover?: (context: Context) => Promise<void>,
  ): Promise<void> {
    this.commit(blocks.map((block) => block.name))

    for (const block of blocks) {
      this.#current = block.name
      this.noteProgress()
      try {
        await block.run(context)
        this.#blocks.set(block.name, BlockOutcome.Completed)
      } catch (error) {
        this.#blocks.set(block.name, BlockOutcome.StoppedPartWay)
        // Naming the last check that did complete is what tells a reader "the browser died right
        // after X" apart from "X itself is broken" — a `DevtoolsClosedError` propagating out of a
        // check function reads the same as any other throw without this, and a review of this PR
        // found exactly that: a dead browser reported as a failure of whichever component happened
        // to be mid-check when it died. `lastPassedCheck`, not `lastCheck`: an earlier version named
        // `lastCheck` here, which review caught naming a *previous* block's own failure
        // marker ("the theme checks ran to completion", itself recorded with `ok: false`) as though
        // it were a check that had passed.
        const last = this.lastPassedCheck?.name
        const reason = describeError(error)
        this.record(
          `the ${block.name} checks ran to completion`,
          false,
          last ? `${reason} (last completed check: ${last})` : reason,
        )
        if (recover) await recover(context).catch(() => {})
      } finally {
        this.#current = undefined
      }
    }
  }

  /** How many recorded checks failed. */
  failures(): number {
    return this.#checks.filter((entry) => !entry.ok).length
  }

  /**
   * Build the last line of the report.
   *
   * Three shapes, and a reader has to be able to tell them apart without knowing what the totals
   * ought to be: every committed block finished, no block was committed at all (`--static`), or
   * something is missing. The third leads with `INCOMPLETE` so that the counts can never be read
   * as a whole run — they are the counts of whatever did run.
   *
   * @returns One line, no trailing newline.
   */
  summaryLine(): string {
    const counted = `${this.#checks.length - this.failures()}/${this.#checks.length} checks passed`
    if (this.#blocks.size === 0) return `${counted} — no package blocks were part of this run`

    const named = (outcome: BlockOutcome) =>
      [...this.#blocks].filter(([, state]) => state === outcome).map(([name]) => name)
    const stopped = named(BlockOutcome.StoppedPartWay)
    const never = named(BlockOutcome.NeverRan)

    if (stopped.length === 0 && never.length === 0) {
      return `${counted} — all ${this.#blocks.size} package blocks ran to completion`
    }

    const clauses: string[] = []
    if (stopped.length > 0) clauses.push(`${stopped.join(", ")} stopped part-way`)
    if (never.length > 0) clauses.push(`${never.join(", ")} never ran`)

    return `INCOMPLETE — ${counted}, but ${clauses.join(" and ")}; ` +
      `the totals count only the checks that ran`
  }

  /**
   * Every line of the report, in print order: one per check, a blank line, then the summary.
   *
   * Separated from printing so the summary can be asserted without a process exit.
   */
  reportLines(): string[] {
    const lines = this.#checks.map(({ name, ok, detail }) =>
      `${ok ? "  ok  " : "  FAIL"} ${name}${detail ? ` — ${detail}` : ""}`
    )

    return [...lines, "", this.summaryLine()]
  }
}

/** What restricting a full block list to a `--only` selection produced — see {@link selectBlocks}. */
export interface BlockSelection<Context> {
  /** The blocks to run, in the input list's own order, restricted to the names asked for. */
  selected: readonly CheckBlock<Context>[]
  /** Every block `all` had that `only` left out, in the original order. */
  excluded: readonly CheckBlock<Context>[]
  /** Names in `only` that matched no block in `all` — a typo, not a filter. */
  unknown: readonly string[]
}

/**
 * Restrict `all` to the blocks named in `only`, preserving `all`'s own order.
 *
 * Pure on purpose: `verify.ts`'s `--only` flag is the one caller, and this is what makes its
 * selection logic testable without a browser. A name in `only` that matches nothing in `all` comes
 * back in {@link BlockSelection.unknown} rather than being silently dropped — `verify.ts` turns
 * that into a hard failure instead of quietly running fewer blocks than were asked for, which is
 * the one way a `--only` typo could pass for a real result.
 *
 * @param all Every block, in run order.
 * @param only Names asked for, in any order; a name repeated in `only` is not repeated in the
 * result, since a block can only run once.
 */
export function selectBlocks<Context>(
  all: readonly CheckBlock<Context>[],
  only: readonly string[],
): BlockSelection<Context> {
  const wanted = new Set(only)
  const known = new Set(all.map((block) => block.name))
  return {
    selected: all.filter((block) => wanted.has(block.name)),
    excluded: all.filter((block) => !wanted.has(block.name)),
    unknown: [...wanted].filter((name) => !known.has(name)),
  }
}

/** Options controlling which package blocks {@link resolveActiveBlocks} selects. */
export interface BlockFilter {
  /** Block names passed to `--only`, or `undefined` when the flag was omitted. */
  readonly only?: readonly string[]
  /** Block names passed to `--except`, or `undefined` when the flag was omitted. */
  readonly except?: readonly string[]
}

/** Result of resolving `--only` and `--except` against a full list of package blocks. */
export type ActiveBlocksResult<Context> =
  | { readonly ok: true; readonly blocks: readonly CheckBlock<Context>[] }
  | { readonly ok: false; readonly check: string; readonly detail: string }

/**
 * Resolve `--only` and `--except` into the package blocks a run should execute, or a failed check
 * describing why the flags are invalid.
 *
 * Pure so the `--except` / `--only` branch choice (including that `--except` runs
 * {@link BlockSelection.excluded} rather than `selected`) is covered by unit tests without a
 * browser, and so `verify.ts` can validate both flags before branching on `--static` (#1805).
 *
 * @param all Every package block, in run order.
 * @param filter Parsed `--only` and `--except` lists.
 */
export function resolveActiveBlocks<Context>(
  all: readonly CheckBlock<Context>[],
  filter: BlockFilter,
): ActiveBlocksResult<Context> {
  const { only, except } = filter
  if (only && except) {
    return {
      ok: false,
      check: "--only and --except are not passed together",
      detail: "both were passed",
    }
  }
  if (except) {
    const selection = selectBlocks(all, except)
    if (except.length === 0 || selection.unknown.length > 0) {
      return {
        ok: false,
        check: "--except names only known package blocks, and at least one",
        detail: `${
          except.length === 0 ? "--except was empty" : `unknown: ${selection.unknown.join(", ")}`
        } — known blocks: ${all.map((block) => block.name).join(", ")}`,
      }
    }
    if (selection.excluded.length === 0) {
      return {
        ok: false,
        check: "--except leaves at least one package block to run",
        detail: "it named every block",
      }
    }
    return { ok: true, blocks: selection.excluded }
  }
  if (only) {
    if (only.length === 0) {
      return {
        ok: false,
        check: "--only names at least one known package block",
        detail: "--only was empty",
      }
    }
    const selection = selectBlocks(all, only)
    if (selection.unknown.length > 0) {
      return {
        ok: false,
        check: "--only names only known package blocks",
        detail: `unknown: ${selection.unknown.join(", ")} — known blocks: ${
          all.map((block) => block.name).join(", ")
        }`,
      }
    }
    return { ok: true, blocks: selection.selected }
  }
  return { ok: true, blocks: all }
}

/** The ledger the script itself writes to; `harness.test.ts` builds its own instead. */
const currentRun = new Run()

/**
 * Record one assertion.
 *
 * @param name What was asserted, in the present tense.
 * @param ok Whether it held.
 * @param detail Evidence printed next to the name.
 */
export function check(name: string, ok: boolean, detail = ""): void {
  currentRun.record(name, ok, detail)
}

/**
 * Commit the run to a list of package blocks before attempting any of them.
 *
 * @param names Package names, in run order.
 */
export function commitBlocks(names: readonly string[]): void {
  currentRun.commit(names)
}

/**
 * The blocks in a ledger that ran, in whole or in part, in commit order.
 *
 * Pure so it is testable without the module-level `Run` singleton. A committed block is not
 * necessarily a block that ran: a run whose browser never starts commits its blocks and then marks
 * every one of them {@link BlockOutcome.NeverRan}. Naming committed blocks as "ran" printed `ran
 * system` under a summary that said `system never ran` (found in the review of #254).
 *
 * @param blocks A run's committed blocks with how each ended — {@link Run.blocks}.
 */
export function blocksThatRan(blocks: ReadonlyMap<string, BlockOutcome>): readonly string[] {
  return [...blocks].filter(([, outcome]) => outcome !== BlockOutcome.NeverRan).map(([name]) =>
    name
  )
}

/**
 * Names of every block in this script's own run that ran, in whole or in part — see
 * {@link blocksThatRan}. Empty before `commitBlocks` has been called, and empty after a run that
 * refused to start: an unknown or empty `--only` selection fails before anything is committed.
 */
export function ranBlockNames(): readonly string[] {
  return blocksThatRan(currentRun.blocks)
}

/**
 * Render `--only`'s filtered-run marker line.
 *
 * Pure so the text is testable without a browser. `verify.ts`'s `filteredRunNote` is the one
 * caller and passes {@link ranBlockNames} as `ran` — never the raw `--only` request, which named
 * blocks that had not run whenever the request was refused (found in the review of #254).
 *
 * @param all Every package block's name, in run order.
 * @param ran The blocks that ran, in whole or in part; empty when none did.
 */
export function filteredRunLine(all: readonly string[], ran: readonly string[]): string {
  const excluded = all.filter((name) => !ran.includes(name))
  return `FILTERED: ran ${ran.join(", ") || "(none)"}, left out ${
    excluded.join(", ") || "(none)"
  } — not a full run on its own`
}

/**
 * The name of the last check recorded so far that genuinely passed, or `undefined` if none has —
 * see {@link Run.lastPassedCheck}. Never a block's own failure marker, even when that marker is the
 * most recently recorded entry.
 */
export function lastCheckName(): string | undefined {
  return currentRun.lastPassedCheck?.name
}

/** Milliseconds since this script's run last made progress — see {@link Run.sinceProgress}. */
export function msSinceProgress(): number {
  return currentRun.sinceProgress()
}

/** Count now as progress in this script's run — see {@link Run.noteProgress}. */
export function noteProgress(): void {
  currentRun.noteProgress()
}

/** What the browser phase's watchdog decides on one look — see {@link phaseVerdict}. */
export enum PhaseVerdict {
  /** Neither limit is reached; keep going. */
  Running = 1,
  /** No check finished and no block started for the whole stall limit. */
  Stalled = 2,
  /** The phase as a whole ran past its ceiling, progress or not. */
  OverCeiling = 3,
}

/** The two limits {@link phaseVerdict} holds a browser phase to, already scaled by any throttle. */
export interface PhaseLimits {
  /** The longest the phase may go without a check finishing or a block starting. */
  stallMs: number
  /** The longest the whole phase may take, however steadily it progresses. */
  ceilingMs: number
}

/**
 * Decide whether the browser phase should be stopped (#466).
 *
 * The stall limit is what catches a hang: it fires a fixed time after the last check, however many
 * checks came before, so a run that grows by a hundred checks needs no new number. The ceiling is
 * only a backstop for a run that keeps recording checks and never ends. A stall wins over the
 * ceiling when both hold, because it says more: the run was stuck, not merely long.
 *
 * @param elapsedMs Time since the phase started.
 * @param sinceProgressMs Time since the last check or block start — {@link Run.sinceProgress}.
 * @param limits The two limits.
 */
export function phaseVerdict(
  elapsedMs: number,
  sinceProgressMs: number,
  limits: PhaseLimits,
): PhaseVerdict {
  if (sinceProgressMs >= limits.stallMs) return PhaseVerdict.Stalled
  if (elapsedMs >= limits.ceilingMs) return PhaseVerdict.OverCeiling
  return PhaseVerdict.Running
}

/** The package block currently running, or `undefined` between blocks — see {@link Run.currentBlock}. */
export function currentBlockName(): string | undefined {
  return currentRun.currentBlock
}

/**
 * Run every package block isolated from the others — see {@link Run.runBlocks}.
 *
 * @param blocks The blocks to run, in order.
 * @param context Passed to each block's `run`.
 * @param recover Best-effort cleanup after a throw.
 */
export function runBlocks<Context>(
  blocks: readonly CheckBlock<Context>[],
  context: Context,
  recover?: (context: Context) => Promise<void>,
): Promise<void> {
  return currentRun.runBlocks(blocks, context, recover)
}

/**
 * Print the outcome and exit non-zero when anything failed.
 *
 * @param note Printed as the very last line, directly after the summary — `verify.ts`'s `--only`
 * uses this for the line that marks a filtered run as filtered (`#253`'s review): a banner printed
 * earlier in the run, before the block of check lines `reportLines()` prints in one batch at the
 * end, reads as if it belongs to the run's setup rather than its result, and sits well above the
 * summary line a reader actually looks at — measured at about 136 lines above it, in a run whose
 * checks numbered barely more than that. Passed to `report` instead, it is the true last line no
 * matter how many checks came before it.
 */
export function report(note?: string): never {
  for (const line of currentRun.reportLines()) console.log(line)
  if (note) console.log(note)
  Deno.exit(currentRun.failures() === 0 ? 0 : 1)
}

/** One key press, described the way the DevTools Protocol wants it. */
interface KeyPress {
  /** `KeyboardEvent.key`. */
  key: string
  /** `KeyboardEvent.code` — the physical key, which is what a `code`-based handler reads. */
  code: string
  /** Virtual key code; Chromium wants it in both the Windows and the native field. */
  keyCode: number
  /**
   * The character the key-down carries, when it carries one at all — Chromium only runs a focused
   * `<button>`'s default action for a key whose key-down event has this field set. `undefined` for
   * every key in this table that is not itself a character (`Escape`, `Tab`, the arrows, Home, End,
   * Page Up/Down): a `<button>` has no default action tied to any of them, so there is nothing this
   * field would change for them.
   */
  text?: string
}

/**
 * Every key this library's components listen for, described once. `Space`'s `key` is a single
 * space character, not an empty string — an earlier run of this kind sent an empty one, which
 * Chromium accepts and no listener recognises.
 *
 * `Enter` carries `text: "\r"` — measured in the review of #260 and confirmed by `#261`: a
 * `keyDown` with no `text` field is not the event a physical Enter press produces, and Chromium
 * runs a focused `<button>`'s default action (the activation a person's Enter triggers) only for a
 * `keyDown` that carries one. `Space` needs no `text` field for the same activation: every check in
 * this repository that presses Space at a focused `<button>` or `role="button"` element already
 * activates it without one, so unlike Enter, `Space`'s bare `key`/`code`/`keyCode` was never the
 * gap — the missing `text` field on `Enter` was.
 *
 * A table entry no check uses yet is not dead code the way an unused constant would be: it is
 * vocabulary a keyboard check reaches for once its component is covered, the same way a dictionary
 * carries a word before anyone quotes it.
 */
const KEYS = {
  Escape: { key: "Escape", code: "Escape", keyCode: 27 },
  Tab: { key: "Tab", code: "Tab", keyCode: 9 },
  Enter: { key: "Enter", code: "Enter", keyCode: 13, text: "\r" },
  Space: { key: " ", code: "Space", keyCode: 32 },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
  ArrowUp: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
  Home: { key: "Home", code: "Home", keyCode: 36 },
  End: { key: "End", code: "End", keyCode: 35 },
  PageUp: { key: "PageUp", code: "PageUp", keyCode: 33 },
  PageDown: { key: "PageDown", code: "PageDown", keyCode: 34 },
  Slash: { key: "/", code: "Slash", keyCode: 191, text: "/" },
} as const satisfies Record<string, KeyPress>

/** A key {@link pressKey} knows how to send. */
export type KeyName = keyof typeof KEYS

/**
 * Press one key the way a person does — through the browser's own input pipeline.
 *
 * `Input.dispatchKeyEvent` is the point of this helper, and the obvious alternative is not
 * equivalent: `dispatchEvent(new KeyboardEvent(...))` inside the page produces an **untrusted**
 * event, and the browser skips its own default key handling for those. A synthetic Escape would
 * prove only that a listener was registered, never that pressing Escape does anything.
 *
 * The key-down carries {@link KeyPress.text} when the key has one — see {@link KEYS}'s own doc for
 * why `Enter` needs it and `Space` does not.
 *
 * `press` takes a key **name**, looked up in {@link KEYS}, rather than a description a caller
 * builds itself: the keyboard checks still to be written — arrow keys and Tab in Dropdown, arrow
 * keys/Home/End/Page Up/Page Down in Calendar, Enter/Space on an image that behaves like a button —
 * land in three different package files, and a name typed against one shared table is what keeps
 * `Tab` or `ArrowDown` from being described twice in two of them. A lane adding a keyboard check
 * reaches for a name here; it never has reason to edit this file. The table also makes pressing a
 * key nobody described a type error rather than a silent no-op.
 *
 * @param devtools The connected session; the key goes to whatever the page has focused.
 * @param name The key to send — one of {@link KEYS}.
 */
export async function pressKey(devtools: Devtools, name: KeyName): Promise<void> {
  const press = KEYS[name]
  await devtools.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: press.key,
    code: press.code,
    windowsVirtualKeyCode: press.keyCode,
    nativeVirtualKeyCode: press.keyCode,
    ...("text" in press ? { text: press.text } : {}),
  })
  await devtools.send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: press.key,
    code: press.code,
    windowsVirtualKeyCode: press.keyCode,
    nativeVirtualKeyCode: press.keyCode,
  })
}

/** A point in viewport coordinates that a caller can read and not move. */
export interface ViewportPoint {
  readonly x: number
  readonly y: number
}

/**
 * Where {@link pointerToCorner} parks the pointer: the viewport's top-left corner, two pixels in
 * because the protocol refuses a point outside the viewport. Written once and frozen, and never
 * handed out itself — the helper returns a copy — so no caller can move the corner for everybody.
 */
const POINTER_CORNER: ViewportPoint = Object.freeze({ x: 2, y: 2 })

/**
 * Park the pointer in the viewport's top-left corner, clear of the card under test, and say where.
 *
 * The browser can hover (see `hoverCapability` in `pages/verify.ts`), so where a parked pointer
 * rests decides whether a later check reads a hover style or finds a toast's timer paused. Viewport
 * coordinates do not scroll with the page, so a pointer left over one card rests on another as soon
 * as the next check scrolls to it. This is the one place the corner is written (#189): the toast
 * checks and the others in `checks/ui.ts` that park in the corner, the chart checks in
 * `checks/charts.ts`, and the recovery after a throwing block in `verify.ts`, all park here. A
 * caller that wants to read what is under the parked pointer reads the point this returns, never a
 * second copy of the two numbers — two copies come apart the moment the corner moves, and a guard
 * reading the old one would then be reading a point the pointer is not at, with nothing going red
 * to say so.
 *
 * @param devtools The connected session.
 * @returns A copy of where the pointer now is.
 */
export async function pointerToCorner(devtools: Devtools): Promise<ViewportPoint> {
  await devtools.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: POINTER_CORNER.x,
    y: POINTER_CORNER.y,
    button: "none",
    buttons: 0,
  })

  return { ...POINTER_CORNER }
}

/**
 * Thrown by every pending and future `Devtools` call once its socket has gone away — see
 * {@link Devtools}'s `onclose`/`onerror` handling. A distinct class rather than a plain `Error` is
 * what lets {@link poll} tell "the browser is dead" apart from an ordinary transient failure (an
 * element not there yet, a page exception from code still initialising) without matching on message
 * text.
 */
export class DevtoolsClosedError extends Error {}

/** Multiplier applied to shared polling, scroll, and page-load budgets (`--cpu-throttle`). */
let currentTimeoutScale = 1

/** Build the page-side {@link PAGE_UNTIL} helper source with `scale` baked into its deadline. */
function pageUntilSource(scale: number): string {
  return `(async (ready, timeoutMs = 3000) => {
  const deadline = Date.now() + timeoutMs * ${scale}
  while (true) {
    try {
      if (ready()) return true
    } catch {
      // Not there yet.
    }
    if (Date.now() >= deadline) return false
    await new Promise((done) => setTimeout(done, 20))
  }
})`
}

/**
 * Set the multiplier applied to shared polling, scroll, and page-load budgets ({@link poll},
 * {@link PAGE_UNTIL}, {@link settledScroll}, {@link centreInView}, {@link openGuidePage},
 * {@link frameOverviewHydrates}, {@link reloadAndHydrate}, {@link navigateAndLoad}).
 *
 * `verify.ts` sets this to `--cpu-throttle` when throttling the page, and resets it to `1` on
 * teardown.
 *
 * @param scale Finite multiplier of at least `1`.
 */
export function setTimeoutScale(scale: number): void {
  if (!Number.isFinite(scale) || scale < 1) {
    throw new Error(`timeout scale must be a finite number of at least 1, got ${scale}`)
  }
  currentTimeoutScale = scale
  PAGE_UNTIL = pageUntilSource(scale)
}

/** Current timeout multiplier (`1` at full speed). */
export function timeoutScale(): number {
  return currentTimeoutScale
}

/** Scale `timeoutMs` by the active {@link timeoutScale}. */
export function scaleTimeout(timeoutMs: number): number {
  return timeoutMs * currentTimeoutScale
}

/**
 * Poll `predicate` until it is true or the budget runs out (scaled by {@link timeoutScale}).
 *
 * A predicate that throws is normally treated as "not ready yet" and retried — most callers use
 * `evaluate` on an element that may not exist for the first few hundred milliseconds. A
 * {@link DevtoolsClosedError} is not that: the browser is gone, so retrying only burns the rest of
 * the timeout before returning `false`, which a caller then reports as its own condition never
 * having become true — a dead browser blamed on whatever component the caller was checking (found
 * in review: a kill mid-run once printed `FAIL Toastr's own timer dismisses a toast`, not a word
 * about the browser). Rethrowing immediately instead lets that failure surface as what it is.
 */
export async function poll(predicate: () => Promise<boolean>, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + scaleTimeout(timeoutMs)
  while (Date.now() < deadline) {
    try {
      if (await predicate()) return true
    } catch (error) {
      if (error instanceof DevtoolsClosedError) throw error
      // Some other, plausibly transient error; keep polling until the deadline.
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }

  return false
}

/**
 * How much longer a {@link hold} lasts on a loaded host: the 1-minute load average per core,
 * clamped to at least `1` and at most `4`. A non-finite, zero or negative input gives `1`.
 *
 * @param load1 The 1-minute load average.
 * @param cores The number of logical cores.
 */
export function loadFactor(load1: number, cores: number): number {
  if (!Number.isFinite(load1) || !Number.isFinite(cores) || load1 <= 0 || cores <= 0) return 1
  return Math.min(4, Math.max(1, load1 / cores))
}

/** The host's {@link loadFactor} now; `1` when the load cannot be read (no `--allow-sys`). */
function hostLoadFactor(): number {
  try {
    return loadFactor(Deno.loadavg()[0], navigator.hardwareConcurrency)
  } catch {
    return 1
  }
}

/**
 * Wait `ms`, scaled by {@link timeoutScale} and the host's {@link loadFactor} read at each call.
 *
 * Only for a "nothing happens" wait: the time a wrong event (a close, a scroll, a fetch) would need
 * to land before the check reads that it did not. A slow host delays that event, so the wait grows
 * with the load. A wait for something to happen uses a locator wait or {@link poll} instead.
 */
export function hold(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, holdMs(ms)))
}

/**
 * The milliseconds {@link hold} would wait for `ms` now, for a "nothing happens" wait that runs in
 * the page: interpolate it into the `evaluate` source, as in `setTimeout(done, ${holdMs(50)})`.
 */
export function holdMs(ms: number): number {
  return scaleTimeout(ms) * hostLoadFactor()
}

/**
 * The page-side twin of {@link poll}, as source text to paste into an `evaluate` expression:
 * `const until = ${PAGE_UNTIL}`, then `await until(() => condition, timeoutMs)`.
 *
 * It is for a probe that changes the page and reads the result inside one expression, where a
 * fixed `setTimeout` used to stand in for "long enough". It resolves `true` as soon as `ready`
 * returns a truthy value and `false` once `timeoutMs` (3 seconds unless given, multiplied by
 * {@link timeoutScale}) has passed; a `ready` that throws counts as not ready yet. The caller
 * still reads and reports the page's state afterwards, so a `false` shows up as the check's own
 * failure with its own detail. Keep the budgets inside one expression well under
 * {@link Devtools.callTimeoutMs}, or the whole call times out before the check can say what it saw.
 */
export let PAGE_UNTIL = pageUntilSource(1)

/** The one thing {@link settledScroll} needs from a session: a page read. `Devtools` has it. */
export interface PageReader {
  evaluate<T>(expression: string): Promise<T>
}

/** What {@link settledScroll} is told about the scroll it waits for. */
export interface SettleOptions {
  /**
   * The `scrollY` that a scroll the caller knows about ends on. Given, only reads within a pixel
   * of it count toward settling — a pixel, because both sides are rounded from fractional
   * positions. Left out, the wait assumes no scroll is on its way.
   */
  target?: number
  /**
   * The `scrollY` a scroll the caller knows about starts from, for a scroll whose end the caller
   * cannot know in advance — one the page started on its own. Given, reads within a pixel of it
   * never count toward settling, so the wait holds out until the page has left it. Pass it only
   * for a scroll that is certain to move the page.
   */
  from?: number
  /** How long to wait before giving up. Three seconds when left out. */
  timeoutMs?: number
}

/**
 * Wait until the page has stopped scrolling.
 *
 * Anything that reads a position or aims a click has to be measured after the page has settled:
 * `focus()` scrolls an element into view when it has to, and a route change can trigger a smooth
 * scroll that is still running when the very next line reads a coordinate or dispatches a press.
 * Moved here from `checks/ui.ts` (`#225`, `#238`) once `checks/pages.ts` needed the same wait for a
 * route's scroll rather than a fixed delay — one helper, not two copies drifting apart.
 *
 * Settled means two reads 100 ms apart agree. On its own that cannot tell a scroll that has
 * stopped from one that has not started yet: a smooth scroll the page was asked for a moment ago
 * reads as a page standing still until its first frame runs, and on a loaded machine that frame can
 * come later than both reads (#269). So a caller that knows a scroll is coming says so: with its
 * `target` when it knows where the scroll ends, and the wait counts only reads that sit there; or
 * with the position it starts `from` when only the page knows where it ends, and the wait counts
 * only reads that have left it. Either way a scroll that has not started never settles early. A
 * caller that expects no scroll passes neither and gets the plain two-reads-agree wait, which is
 * then the right question: is anything still moving?
 *
 * @param page The connected session.
 * @param options Where an expected scroll ends or starts, and the budget.
 * @returns Whether the page settled inside the budget — on `target` and away from `from` when they
 * were given. `false` means the budget ran out while `scrollY` was still changing, had not reached
 * `target`, or had not left `from`.
 */
export async function settledScroll(
  page: PageReader,
  { target, from, timeoutMs = 3_000 }: SettleOptions = {},
): Promise<boolean> {
  let previous = Number.NaN
  return await poll(async () => {
    const current = await page.evaluate<number>("Math.round(globalThis.scrollY)")
    const settled = current === previous &&
      (target === undefined || Math.abs(current - target) <= 1) &&
      (from === undefined || Math.abs(current - from) > 1)
    previous = current
    return settled
  }, timeoutMs)
}

/**
 * Scroll an element to the middle of the viewport, and wait until the page has come to rest there.
 *
 * The scroll is the page's own — smooth, since the catalogue sets `scroll-behavior: smooth` — and
 * that is deliberate: a smooth scroll the page already has running, such as the one to an address
 * fragment after a load, is replaced by the new one, while an instant scroll was measured losing to
 * it under load and leaving the page thousands of pixels from the element. So where the scroll will
 * end is worked out first, in the same evaluate, from the element's place in the document and the
 * same rules `scrollIntoView({ block: "center" })` follows — its scroll margins included, clamped to
 * the page's ends, and centred in the viewport without its horizontal scrollbar, which is
 * `clientHeight` rather than `innerHeight`: the catalogue has one, and `innerHeight` put every
 * target 8px short of where the page stopped — and {@link settledScroll} is handed that as its
 * target. The wait then cannot
 * mistake a scroll that has not started for one that has finished, which is what an untargeted wait
 * after a smooth `scrollIntoView` did on a loaded machine (#269).
 *
 * @param page The connected session.
 * @param element A page expression for the element, which may evaluate to `null`.
 * @param timeoutMs How long the page gets to come to rest on the target.
 * @returns Whether the element was there and the page settled with it in the middle.
 */
export async function centreInView(
  page: PageReader,
  element: string,
  timeoutMs = 3_000,
): Promise<boolean> {
  const target = await page.evaluate<number | null>(`(() => {
    const element = ${element}
    if (element === null || element === undefined) return null
    // Scroll first so any instant inner scroll container updates the element's position before we
    // compute where the document's own smooth scroll will come to rest.
    element.scrollIntoView({ block: "center" })
    const box = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const above = parseFloat(style.scrollMarginTop) || 0
    const below = parseFloat(style.scrollMarginBottom) || 0
    const top = globalThis.scrollY + box.top - above
    const viewport = document.documentElement.clientHeight
    const middle = top + (box.height + above + below) / 2 - viewport / 2
    const bottom = document.documentElement.scrollHeight - viewport
    return Math.round(Math.min(Math.max(middle, 0), bottom))
  })()`)
  if (target === null) return false
  return await settledScroll(page, { target, timeoutMs })
}

/**
 * Scroll an element to the middle of the viewport, and throw a concrete error if it does not come
 * to rest there.
 *
 * Throwing twin of {@link centreInView} for callers inside an isolated drill or throwing check
 * block that cannot continue against stale coordinates.
 *
 * @param page The connected session.
 * @param element A page expression for the element, which may evaluate to `null`.
 * @param timeoutMs How long the page gets to come to rest on the target (scaled by
 *                  {@link timeoutScale}).
 */
export async function requireCentreInView(
  page: PageReader,
  element: string,
  timeoutMs = 3_000,
): Promise<void> {
  if (!await centreInView(page, element, timeoutMs)) {
    throw new Error(`${element} did not come to rest in view within ${scaleTimeout(timeoutMs)}ms`)
  }
}

/**
 * Evaluate an expression in the page, turning a page exception into a value.
 *
 * For a file whose checks must never throw: the exception's message goes into `errors`, which the
 * caller turns into a failure of its own, and the reading answers `fallback` instead. Shared by
 * `checks/system.ts` and the `ZoomableImages` checks in `checks/ui.ts`, which moved there from
 * `system.ts` (#369) and kept this reading with them.
 *
 * @param page The connected session.
 * @param expression JavaScript to run.
 * @param fallback What to return when the expression threw; it should be a value whose check reads
 *                 as a failure, never one that reads as a pass.
 * @param errors Where a page exception's message is recorded.
 */
export async function readOr<T>(
  page: PageReader,
  expression: string,
  fallback: T,
  errors: string[],
): Promise<T> {
  try {
    return await page.evaluate<T>(expression)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    // A page exception names its expression; the protocol's own errors, such as "Inspected target
    // navigated or closed", do not, so the reading is added to find the step that met them.
    const reading = expression.replace(/\s+/g, " ").trim().slice(0, 80)
    errors.push(message.includes("in expression:") ? message : `${message} — reading ${reading}`)
    return fallback
  }
}

/** One sRGB channel, 0–255, decoded to linear light, 0–1: the gamma step of WCAG luminance. */
export function linearChannel(value: number): number {
  const c = value / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** WCAG relative luminance of one sRGB pixel `[r, g, b]` in 0–255: 0 is black, 1 is white. */
export function relativeLuminance(rgb: number[]): number {
  const [r = 0, g = 0, b = 0] = rgb.map(linearChannel)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast between two sRGB pixels, each `[r, g, b]` in 0–255. */
export function pixelContrast(a: number[], b: number[]): number {
  const x = relativeLuminance(a)
  const y = relativeLuminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/**
 * Whether two sRGB pixels match, allowing one step per channel for rounding. A pixel that was not
 * read (an empty array) matches nothing, so a failed reading fails the comparison.
 */
export function samePixel(a: number[], b: number[]): boolean {
  return a.length === 3 && b.length === 3 &&
    a.every((value, at) => Math.abs(value - (b[at] ?? -9)) <= 1)
}

/** Which edge of a control faces open container, away from any neighbouring control. */
export type RingGapSide = "left" | "right"

/**
 * Where {@link ringGapPixels} reads, in CSS pixels: the centre of the 2px gap (1px out), of the ring
 * (3px out) and of the container past it (12px out), on a level with the control's middle.
 *
 * @param edge The x of the control's edge on `side`.
 * @param y The y of the control's middle.
 * @param side Which edge the points step out from.
 * @returns The gap's point, the ring's, then the container's.
 */
export function ringGapProbePoints(edge: number, y: number, side: RingGapSide): ViewportPoint[] {
  const direction = side === "right" ? 1 : -1
  return [1, 3, 12].map((distance) => ({ x: edge + direction * distance, y }))
}

/** What {@link ringGapPixels} reads beside one keyboard-focused control, as sRGB pixels. */
export interface RingGapPixels {
  /** The 2px gap between the control and its ring, 1px out. */
  gap: number[]
  /** The ring itself, 3px out. */
  ring: number[]
  /** What the control sits on, 12px out, past the ring. */
  ground: number[]
  /** The container's background colour as the stylesheet says it, read into sRGB. */
  expected: number[]
  /**
   * Why a pixel could not be read: the element was missing or could not be brought into view, or
   * the page threw. Every pixel is then empty, so {@link samePixel} fails on it.
   */
  error?: string
}

/** The control {@link ringGapPixels} focuses, and what it sits on. */
export interface RingGapTarget {
  /** A page expression for the control; it may evaluate to `null`. */
  element: string
  /** A page expression for the element whose background the gap should show. */
  container: string
  /** The control's edge that faces open container. */
  side: RingGapSide
  /**
   * Puts the control on screen with open container on `side`. Answering `false` means it could
   * not, and nothing is read. Defaults to {@link centreInView} on `element`.
   */
  place?: () => Promise<unknown>
}

/**
 * Reads, from a real screenshot, the pixels beside one keyboard-focused control: its focus ring's
 * gap, the ring, and the container 12px out, plus the container's colour as the stylesheet says it.
 * Shared by the ring-gap checks in `checks/theme.ts` and `checks/system.ts` (#534).
 *
 * A real Tab press goes first, so the scripted focus that follows counts as keyboard focus and
 * `:focus-visible` matches. It goes before `place`, because the focus that press moves can scroll
 * the page, and the pixels are read where the page has come to rest. The pointer is parked in the
 * corner, so no hover style colours the reading. The screenshot is scaled to CSS pixels by its
 * own width over the viewport's.
 *
 * It never throws for something the page does: a missing element, a placement that fails, or a
 * page exception comes back as `error` with every pixel empty, so the caller's check fails with a
 * reason and the caller's own cleanup (palette, transitions) still runs. A dead browser still
 * throws {@link DevtoolsClosedError}.
 *
 * @param devtools The connected session, on a hydrated page.
 * @param target The control, its container, its open side and how to place it.
 * @returns The pixels read, or empty ones with an `error`.
 */
export async function ringGapPixels(
  devtools: Devtools,
  target: RingGapTarget,
): Promise<RingGapPixels> {
  const { element, container, side } = target
  const failed = (error: string): RingGapPixels => ({
    gap: [],
    ring: [],
    ground: [],
    expected: [],
    error,
  })
  const message = (error: unknown) => {
    if (error instanceof DevtoolsClosedError) throw error
    return error instanceof Error ? error.message : String(error)
  }
  await pressKey(devtools, "Tab")
  const placed = await (target.place ?? (() => centreInView(devtools, element)))()
  if (placed === false) return failed(`${element} could not be brought into view`)
  await pointerToCorner(devtools)
  let at: { y: number; edge: number; width: number; expected: number[] } | null
  try {
    at = await devtools.evaluate(
      `(async () => {
        const element = ${element}
        if (!element) return null
        element.focus({ preventScroll: true })
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        const box = element.getBoundingClientRect()
        const probe = document.createElement("canvas").getContext("2d", { colorSpace: "srgb" })
        probe.fillStyle = getComputedStyle(${container}).backgroundColor
        probe.fillRect(0, 0, 1, 1)
        return {
          y: box.top + box.height / 2,
          edge: ${side === "right" ? "box.right" : "box.left"},
          width: innerWidth,
          expected: Array.from(probe.getImageData(0, 0, 1, 1).data.slice(0, 3)),
        }
      })()`,
    )
  } catch (error) {
    return failed(message(error))
  }
  if (at === null) return failed(`${element} is not on the page`)
  const { data } = await devtools.send<{ data: string }>("Page.captureScreenshot", {
    format: "png",
  })
  const points = JSON.stringify(ringGapProbePoints(at.edge, at.y, side))
  let pixels: number[][]
  let error: string | undefined
  try {
    pixels = await devtools.evaluate<number[][]>(`(async () => {
      const blob = await (await fetch("data:image/png;base64,${data}")).blob()
      const bitmap = await createImageBitmap(blob)
      const scale = bitmap.width / ${at.width}
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext("2d")
      context.drawImage(bitmap, 0, 0)
      return ${points}.map(({ x, y }) => Array.from(context.getImageData(
        Math.floor(x * scale),
        Math.floor(y * scale),
        1,
        1,
      ).data.slice(0, 3)))
    })()`)
  } catch (thrown) {
    pixels = []
    error = message(thrown)
  }
  try {
    await devtools.evaluate(`(document.activeElement?.blur(), null)`)
  } catch (thrown) {
    error ??= message(thrown)
  }
  const [gap = [], ring = [], ground = []] = pixels
  return { gap, ring, ground, expected: at.expected, ...(error === undefined ? {} : { error }) }
}

/**
 * In-page helpers that measure WCAG contrast the way the screen shows it, as source text to
 * interpolate into a `Runtime.evaluate` expression. Every check file that measures contrast
 * imports this one copy (#548, #559). The maths is {@link linearChannel}, {@link relativeLuminance}
 * and {@link pixelContrast} themselves, put into the page as their own source, so the unit tests of
 * those functions test what the page runs.
 *
 * - `seen(element, color?, { outside }?)` answers what a reader sees of a colour `element` draws:
 *   `{ text, ground }`, two plain `[r, g, b]` byte triples. `ground` composites every background
 *   from the root down to `element`, and `text` is `color` (by default the element's computed
 *   `color`) laid on top of that. Each layer folds in its element's computed `opacity`, so
 *   `opacity-50` on the element or on any ancestor fades the text the way the screen does, and a
 *   translucent `color` is laid over the real ground rather than over white. Pass the element that
 *   holds the text or draws the mark, never a container: opacity on an element below the one passed
 *   is not seen. `{ outside: true }` is for a mark drawn outside the element's box, over what it
 *   sits on (a focus ring, a border edge, a fill against its track): the element's own background
 *   is left out of `ground`, its opacity is not.
 * - `seenRatio(element, color?, options?)` is `ratio` of what `seen` returns.
 * - `textHolders(root)` lists `root` and every element inside it that holds a non-blank text node
 *   of its own: the elements to hand to `seen` when a container holds the text further down.
 * - `paint(color)` draws a colour on white on a 1×1 canvas and reads back its sRGB bytes, so a
 *   computed style in any colour function (`oklch()`, relative colour syntax, `color-mix()`)
 *   resolves the way Chromium renders it. It is for a colour with no element, such as a token.
 * - `ratio(a, b)` is the WCAG contrast of two byte triples; `relativeLuminance(rgb)` is the WCAG
 *   relative luminance of one; `linearChannel(value)` decodes one sRGB channel to linear light.
 * - `contrast(a, b)` is `ratio` of two CSS colours, each painted on white. It knows no element, so
 *   it folds in no opacity: use it for tokens, and `seen` for anything an element draws.
 */
export const CONTRAST_HELPERS = `
  ${linearChannel}
  ${relativeLuminance}
  ${pixelContrast}
  const ratio = pixelContrast
  const contrastCanvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })
  const paintLayers = (colors) => {
    contrastCanvas.clearRect(0, 0, 1, 1)
    for (const color of colors) {
      contrastCanvas.fillStyle = color
      contrastCanvas.fillRect(0, 0, 1, 1)
    }
    return [...contrastCanvas.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  }
  const paint = (color) => paintLayers(["white", color])
  const contrast = (a, b) => ratio(paint(a), paint(b))
  const asColor = (rgb, alpha = 1) => "rgb(" + rgb.join(" ") + " / " + alpha + ")"
  const seen = (element, color, { outside = false } = {}) => {
    const styleOf = (node) => node.ownerDocument.defaultView.getComputedStyle(node)
    const layers = []
    for (let node = element; node; node = node.parentElement) {
      const style = styleOf(node)
      const own = outside && node === element
      layers.unshift({ color: own ? "transparent" : style.backgroundColor, opacity: Number(style.opacity) })
    }
    const top = color ?? styleOf(element).color
    // Paints layer by layer from the root; a layer below opacity 1 is drawn on its own and then
    // laid over what is behind it at that opacity, as a browser composites an opacity group.
    const render = (withTop) => {
      const draw = (index, base) => {
        if (index === layers.length) return withTop ? paintLayers([asColor(base), top]) : base
        const { color, opacity } = layers[index]
        const inner = draw(index + 1, paintLayers([asColor(base), color]))
        return opacity < 1 ? paintLayers([asColor(base), asColor(inner, opacity)]) : inner
      }
      return draw(0, [255, 255, 255])
    }
    return { text: render(true), ground: render(false) }
  }
  const seenRatio = (element, color, options) => {
    const { text, ground } = seen(element, color, options)
    return ratio(text, ground)
  }
  const textHolders = (root) => [root, ...root.querySelectorAll("*")].filter((element) =>
    [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())
  )
`

/** The parts of a DevTools `exceptionDetails` object the harness reads. */
export interface ExceptionDetails {
  exceptionId?: number
  scriptId?: string
  executionContextId?: number
  text?: string
  url?: string
  lineNumber?: number
  columnNumber?: number
  exception?: {
    type?: string
    subtype?: string
    className?: string
    description?: string
    value?: unknown
    unserializableValue?: string
  }
  stackTrace?: {
    callFrames?: Array<{ functionName?: string; url?: string; lineNumber?: number }>
  }
}

/**
 * Say what a page threw, from everything the browser reports about it.
 *
 * DevTools puts the bare word `Uncaught` in `text` and keeps the substance elsewhere: the thrown
 * value in `exception` (an `Error` has a `description` with its stack; a thrown string, number or
 * `undefined` has only `type` and `value`) and the source in `url`, `lineNumber` and `stackTrace`.
 * Reading `text` alone made a failure read as "Uncaught" (#409).
 *
 * @param details The `exceptionDetails` of `Runtime.evaluate` or `Runtime.exceptionThrown`.
 * @returns One line: the thrown value, then where it was thrown (line and column 1-based, as an
 * editor shows them; DevTools counts from 0).
 */
export function describeException(details: ExceptionDetails): string {
  const { exception } = details
  const parts: string[] = []
  if (exception?.description) parts.push(exception.description.replace(/\s*\n\s*/g, ` `))
  else if (exception) {
    const thrown = exception.value !== undefined
      ? JSON.stringify(exception.value)
      : exception.unserializableValue ?? exception.type ?? `unknown`
    parts.push(
      `${details.text ?? `Uncaught`} ${exception.className ?? exception.type ?? ``} ${thrown}`,
    )
  } else parts.push(details.text ?? `no details`)
  if (!exception) {
    // No thrown value: what nothing else prints. A script error from another origin arrives like
    // this, with its message in `text` and its source in `url`, so those are left to the lines below.
    const ids = [
      details.scriptId !== undefined && `script ${details.scriptId}`,
      details.exceptionId !== undefined && `exception ${details.exceptionId}`,
      details.executionContextId !== undefined && `context ${details.executionContextId}`,
    ].filter(Boolean)
    if (ids.length > 0) parts.push(`(${ids.join(`, `)})`)
  }
  if (details.url) {
    parts.push(
      `at ${details.url}:${(details.lineNumber ?? 0) + 1}:${(details.columnNumber ?? 0) + 1}`,
    )
  } else if (details.lineNumber !== undefined) {
    parts.push(`at line ${details.lineNumber + 1}:${(details.columnNumber ?? 0) + 1}`)
  }
  const frames = details.stackTrace?.callFrames ?? []
  if (frames.length > 0) {
    parts.push(
      `stack ${
        frames.slice(0, 5).map((f) =>
          `${f.functionName || `<anon>`}@${f.url === details.url ? `` : f.url}:${f.lineNumber}`
        )
          .join(` < `)
      }`,
    )
  }
  return parts.join(` `)
}

/** A point worked out from an element's geometry, and what the browser says is actually there. */
export interface AimedClick {
  /** Whether the point lands on what it was aimed at. */
  onTarget: boolean
  x: number
  y: number
  /** What `elementFromPoint` reports at that point. */
  landedOn: string
  /** Why no point could be worked out, when none could. */
  reason: string
}

/** The {@link AimedClick} a reading answers when the page could not be read: never on target. */
export const MISSED: AimedClick = {
  onTarget: false,
  x: 0,
  y: 0,
  landedOn: "nothing",
  reason: "unread",
}

/**
 * Show one page of the guide, and wait until it is the page showing, at its top, standing still.
 *
 * The guide renders one page at a time, so a check can only find a card while that card's page
 * shows. `verify.ts` opens each package block's page before the block runs; a check that reaches
 * for a card on another page opens that page first — `all` when it needs cards of two packages at
 * once. The route is the page's own (`#/ui`), and the page is sent to its top instantly afterwards
 * so every block starts from the same place whichever page ran before it.
 *
 * @param page The connected session.
 * @param pageId The page to show.
 * @param timeoutMs How long the guide gets to show it.
 * @throws When the page is not showing within the budget: every check after this would fail for
 * a reason none of them names.
 */
export async function openGuidePage(
  page: PageReader,
  pageId: GuidePageId,
  timeoutMs = 5_000,
): Promise<void> {
  const selector = JSON.stringify(`[data-guide-page="${pageId}"]`)
  // `replace`, not an assignment to `location.hash`: the same `hashchange`, but no new history
  // entry. A run opens pages dozens of times, and Chromium keeps at most 50 entries, after which
  // `history.length` stops counting — which the `signals` checks read to prove a write cost one.
  await page.evaluate(`(location.replace(${JSON.stringify(pageHref(pageId))}), null)`)
  const shown = await poll(
    () => page.evaluate<boolean>(`document.querySelector(${selector}) !== null`),
    timeoutMs,
  )
  if (!shown) {
    throw new Error(
      `the guide did not show its ${pageId} page within ${scaleTimeout(timeoutMs)}ms`,
    )
  }
  await page.evaluate(`(globalThis.scrollTo({ top: 0, behavior: "instant" }), null)`)
  await settledScroll(page, { target: 0 })
}

/** One element's node in Chromium's accessibility tree, as {@link readAxNodes} reads it. */
export interface AxNode {
  role: string
  name: string
  /** The accessible description, as from `aria-describedby`; empty when there is none. */
  description: string
  /** Whether Chromium leaves the element out of the tree, e.g. because it is not displayed. */
  ignored: boolean
}

/**
 * Every element matching `selector`, read off Chromium's accessibility tree rather than the DOM, so
 * a role or a hidden state is what assistive technology is told, not what the markup suggests.
 */
export async function readAxNodes(devtools: Devtools, selector: string): Promise<AxNode[]> {
  await devtools.send("DOM.enable")
  await devtools.send("Accessibility.enable")
  const { root } = await devtools.send<{ root: { nodeId: number } }>("DOM.getDocument", {
    depth: 1,
  })
  const { nodeIds } = await devtools.send<{ nodeIds: number[] }>("DOM.querySelectorAll", {
    nodeId: root.nodeId,
    selector,
  })
  const read: AxNode[] = []
  for (const nodeId of nodeIds) {
    const { nodes } = await devtools.send<
      {
        nodes: Array<
          {
            ignored?: boolean
            role?: { value?: string }
            name?: { value?: string }
            description?: { value?: string }
          }
        >
      }
    >("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false })
    const node = nodes[0]
    read.push({
      role: String(node?.role?.value ?? ""),
      name: String(node?.name?.value ?? ""),
      description: String(node?.description?.value ?? ""),
      ignored: Boolean(node?.ignored),
    })
  }
  return read
}

/** Where {@link inFreshFrame} loads its frame, and what its checks call it. */
export interface FreshFrame {
  /** The frame element's id, unique to the check, so every expression finds the same one. */
  id: string
  /** The address to load, resolved against the shared page's own directory: a guide route such as
   * `#/`, or a path such as `map-demo/`. */
  src: string
  /** What the check proves with it, for the check about the shared page's scroll: `Leaflet`. */
  label: string
}

/**
 * Load the site again in a hidden same-origin `<iframe>`, run `body` against it, then remove it.
 *
 * A check that must see a page load from nothing — which scripts it fetches, what its server-rendered
 * markup turns into — cannot use the shared page: earlier blocks have already loaded everything on
 * it. A frame is a fresh document with its own module map. A second tab would do the same, but
 * `connect` needs the debugging port, which a block does not get; the frame needs nothing but the
 * page. It is fixed over the viewport, invisible and click-through, so what it lays out measures a
 * real width and nothing the pointer does reaches it. The shared page's scroll position is read
 * before and after, and a check fails if the frame moved it.
 *
 * @param devtools The connected session.
 * @param frame Where to load the frame and what to call it.
 * @param body The checks, handed a page expression for the frame element.
 */
export async function inFreshFrame(
  devtools: Devtools,
  frame: FreshFrame,
  body: (frame: string) => Promise<void>,
): Promise<void> {
  const element = `document.getElementById(${JSON.stringify(frame.id)})`
  const scrollBefore = await devtools.evaluate<number>("scrollY")
  try {
    await devtools.evaluate(`(() => {
      const frame = document.createElement("iframe")
      frame.id = ${JSON.stringify(frame.id)}
      frame.setAttribute("aria-hidden", "true")
      frame.tabIndex = -1
      frame.style.cssText =
        "position:fixed;inset:0;width:100vw;height:100vh;border:0;opacity:0;pointer-events:none"
      frame.src = new URL(${JSON.stringify(frame.src)}, location.origin + location.pathname).href
      document.body.append(frame)
      return null
    })()`)
    await body(element)
  } finally {
    await devtools.evaluate(`(${element}?.remove(), null)`)
  }
  const scrollAfter = await devtools.evaluate<number>("scrollY")
  check(
    `the frame the ${frame.label} check loads leaves the shared page where it was`,
    scrollAfter === scrollBefore,
    `scrollY ${scrollBefore} → ${scrollAfter}`,
  )
}

/**
 * Wait until a frame {@link inFreshFrame} loaded at the guide's overview has hydrated and shows it,
 * then give anything that would start a load after hydration a moment to show up.
 *
 * @param devtools The connected session.
 * @param frame A page expression for the frame element.
 * @returns Whether the document parsed and the overview hydrated, each within 15 scaled seconds.
 */
export async function frameOverviewHydrates(devtools: PageReader, frame: string): Promise<boolean> {
  // The initial about:blank is already complete. Give the server-rendered catalogue time to
  // parse before starting the clock for the guide to hydrate and switch to the overview.
  const parsed = await poll(
    () =>
      devtools.evaluate<boolean>(
        `((doc) => !!doc && doc.URL !== "about:blank" && doc.readyState !== "loading")(${frame}?.contentDocument)`,
      ),
    15_000,
  )
  const ready = parsed && await poll(
    () =>
      devtools.evaluate<boolean>(
        `${frame}?.contentDocument?.documentElement.dataset.hydrated === "true" &&
          ${frame}.contentDocument.querySelector('[data-guide-page="overview"]') !== null`,
      ),
    15_000,
  )
  if (!ready) {
    check(
      "the guide's overview, loaded fresh in a frame, hydrates",
      false,
      `${parsed ? "hydration" : "document load"} not within ${scaleTimeout(15_000) / 1000}s`,
    )
    return false
  }
  // A hold on purpose: the callers prove that a script is NOT fetched, and there is no event
  // for a load that never starts. Nothing on the overview should start one after hydration; this
  // gives anything that would a second (scaled by `timeoutScale` and the host's load) to show up in
  // the list before the caller reads it.
  await hold(1_000)
  return true
}

/** Navigate to the startup page and wait for the island to hydrate. */
export async function navigateAndHydrate(devtools: Devtools, url: string): Promise<boolean> {
  // Chrome can fire the load event before answering Page.navigate.
  await Promise.all([
    devtools.next("Page.loadEventFired"),
    devtools.send("Page.navigate", { url }),
  ])
  return await poll(
    () => devtools.evaluate<boolean>("document.documentElement.dataset.hydrated === 'true'"),
    10_000,
  )
}

/**
 * Reload the shared page and wait until the island has hydrated it again.
 *
 * The load event is waited for from before the reload is sent, so a load that fires before the
 * browser has answered the `Page.reload` command is still seen.
 *
 * @param devtools The connected session.
 * @param ignoreCache Whether the reload bypasses the browser's cache.
 * @param timeoutMs How long hydration may take after the load event.
 * @returns Whether the page hydrated within `timeoutMs`.
 */
export async function reloadAndHydrate(
  devtools: Devtools,
  { ignoreCache = true, timeoutMs = 10_000 }: { ignoreCache?: boolean; timeoutMs?: number } = {},
): Promise<boolean> {
  const loaded = devtools.next("Page.loadEventFired")
  // A reload that fails to send leaves `loaded` waiting with nobody to read its rejection.
  loaded.catch(() => {})
  await devtools.send("Page.reload", { ignoreCache })
  await loaded
  return await poll(
    () => devtools.evaluate<boolean>("document.documentElement.dataset.hydrated === 'true'"),
    timeoutMs,
  )
}

/**
 * Go to `url` and wait for the load event of a document loaded from scratch.
 *
 * A navigation to an address that differs from the current one by its hash alone, or to the same
 * address when it carries a hash, stays in the document the browser has: nothing loads, no load
 * event follows, and a page that was loaded with scripts off stays unhydrated. The browser's answer
 * carries no `loaderId` then, and the page is reloaded instead, so a caller never waits out
 * `timeoutMs` for an event that cannot come (#696).
 *
 * The load event is waited for from before the navigation is sent, as in {@link reloadAndHydrate}.
 * Nothing here throws: a command the browser refuses or never answers ends as `false`.
 *
 * @param devtools The connected session.
 * @param url The address to load.
 * @param timeoutMs How long the load event may take.
 * @returns Whether the load event arrived within `timeoutMs`.
 */
export async function navigateAndLoad(
  devtools: Devtools,
  url: string,
  timeoutMs = 20_000,
): Promise<boolean> {
  const loaded = devtools.next("Page.loadEventFired", scaleTimeout(timeoutMs))
    .then(() => true, () => false)
  const answer = await devtools.send<{ loaderId?: string }>("Page.navigate", { url })
    .catch(() => undefined)
  if (!answer?.loaderId) await devtools.send("Page.reload", { ignoreCache: true }).catch(() => {})
  return await loaded
}

/** What {@link readFrameScripts} reports about the scripts a frame's document fetched. */
export interface ScriptReport {
  /** Path of every `.js` file the frame's document fetched, in the order it fetched them. */
  scripts: string[]
  /** The subset whose body carries one of the markers asked about. */
  matching: string[]
}

/**
 * List the `.js` files a frame's document fetched, and which of them carry a library's code.
 *
 * Each body is fetched again from the shared page: same origin, same URL, so the browser's cache
 * answers, and the text read is what the frame ran. `pages/build.ts` minifies the bundle, which
 * renames identifiers but leaves string literals and property names alone, so a marker is one of
 * those.
 *
 * @param devtools The connected session.
 * @param frame A page expression for the frame element.
 * @param markers Strings only the library's code carries; a script holding any of them matches.
 */
export async function readFrameScripts(
  devtools: PageReader,
  frame: string,
  markers: readonly string[],
): Promise<ScriptReport> {
  return await devtools.evaluate<ScriptReport>(`(async () => {
    const entries = ${frame}.contentWindow.performance.getEntriesByType("resource")
    const scripts = entries.map((entry) => new URL(entry.name))
      .filter((url) => url.origin === location.origin && url.pathname.endsWith(".js"))
      .map((url) => url.pathname)
    const matching = []
    for (const path of scripts) {
      const text = await (await fetch(path)).text()
      if (${JSON.stringify(markers)}.some((marker) => text.includes(marker))) matching.push(path)
    }
    return { scripts, matching }
  })()`)
}

/**
 * Wait for Chromium's port file, which appears once the debugging server is up.
 *
 * @param timeoutMs How long to wait, scaled by {@link timeoutScale} as every {@link poll} is.
 */
export async function debuggingPort(profile: string, timeoutMs = 20_000): Promise<number> {
  const portFile = join(profile, "DevToolsActivePort")
  let port = ""
  // A read that throws is a file not written yet; `poll` retries it.
  await poll(async () => {
    port = (await Deno.readTextFile(portFile)).split("\n")[0]
    return port !== ""
  }, timeoutMs)
  if (port) return Number(port)

  throw new Error(`Chromium never wrote ${portFile}`)
}

/**
 * Open a DevTools session against a fresh tab.
 *
 * @param port Debugging port Chromium bound.
 * @param timeoutMs How long to wait for a DevTools target before giving up, scaled by
 *                  {@link timeoutScale} as every {@link poll} is.
 * @returns A client for that tab.
 */
export async function connect(port: number, timeoutMs = 10_000): Promise<Devtools> {
  const endpoint = `http://127.0.0.1:${port}`
  const deadline = Date.now() + scaleTimeout(timeoutMs)
  let devtools: Devtools | undefined

  await poll(async () => {
    try {
      // A debugging endpoint that accepts the TCP connection but never answers the HTTP request
      // hung this call forever before `AbortSignal.timeout` was added here — found in review, with a
      // fake browser that writes the port file and never answers. The poll's own deadline check
      // never got a turn: it only runs *between* attempts, and this was the one `await` that never
      // returned. Bounding this specific request is what lets the poll keep its promise.
      const response = await fetch(`${endpoint}/json/new?about:blank`, {
        method: "PUT",
        signal: AbortSignal.timeout(Math.max(deadline - Date.now(), 1)),
      })
      const target = await response.json() as { webSocketDebuggerUrl?: string }
      if (!target.webSocketDebuggerUrl) return false
      devtools = await Devtools.connect(
        target.webSocketDebuggerUrl,
        Math.max(deadline - Date.now(), 1),
      )
      return true
    } catch {
      // The browser is still starting, or this attempt's request timed out — either way, retry
      // until the deadline above. Caught here, not in `poll`, so a closed socket retries too.
      return false
    }
  }, timeoutMs)
  if (devtools) return devtools

  throw new Error(`no DevTools target on ${endpoint}`)
}

/** One protocol event, kept for the error report. */
interface ProtocolEvent {
  method: string
  params: Record<string, unknown>
}

/**
 * A small Chrome DevTools Protocol client: request/response plus the events this check reads.
 *
 * Deliberately hand-rolled — a protocol library would be the only dependency in this directory, to
 * send four commands and collect three kinds of event.
 */
export class Devtools {
  /**
   * How long a single `send` waits for its reply before rejecting, unless the caller asks for a
   * different budget. `verify.ts`'s browser phase has a watchdog (#466) that stops it after 150
   * seconds with no finished check and after 30 minutes in all, but the watchdog can only stop the
   * run, not end a call: a single request the browser never answers (the process died mid-call, or
   * wedged) would otherwise leave its `await` pending until the watchdog fired, and the report
   * would blame the stall rather than the call that caused it.
   */
  static readonly DEFAULT_CALL_TIMEOUT_MS = 15_000

  /**
   * The budget a `send`, an `evaluate`, a `next` or a `once` gets when its caller names none.
   * `verify.ts` multiplies it by
   * `--cpu-throttle`: a slowed page can take longer than {@link Devtools.DEFAULT_CALL_TIMEOUT_MS}
   * to answer one healthy call — a theme contrast sweep took over 15s at a throttle of 4 (#466).
   */
  callTimeoutMs = scaleTimeout(Devtools.DEFAULT_CALL_TIMEOUT_MS)

  #socket: WebSocket
  #nextId = 0
  #pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >()
  #events: ProtocolEvent[] = []
  #waiters: Array<
    {
      method: string
      resolve: (params: Record<string, unknown>) => void
      reject: (error: Error) => void
    }
  > = []
  /** Set once the socket has gone away; every pending and future `send` rejects with this. */
  #closed?: DevtoolsClosedError

  private constructor(socket: WebSocket) {
    this.#socket = socket
    socket.onmessage = (message) => this.#handle(JSON.parse(message.data as string))
    // A browser that dies mid-run (killed, crashed) closes this socket without answering whatever
    // was in flight. Left to each call's own timeout, a run with many blocks still to go would pay
    // that timeout over and over — once per call, in every remaining block — before the phase
    // deadline ever got a turn. Failing every pending and future call the moment the socket goes away
    // turns that into one immediate rejection each, so a dead browser is reported in roughly the time
    // one call's round trip would have taken, not the sum of everything still queued behind it.
    socket.onclose = () => this.#fail(new DevtoolsClosedError("the DevTools socket closed"))
    socket.onerror = () =>
      this.#fail(new DevtoolsClosedError("the DevTools socket reported an error"))
  }

  /** Fail every pending request and mark the client closed, once. */
  #fail(error: DevtoolsClosedError): void {
    if (this.#closed) return
    this.#closed = error
    for (const pending of this.#pending.values()) pending.reject(error)
    this.#pending.clear()
    for (const waiter of this.#waiters) waiter.reject(error)
    this.#waiters = []
  }

  /**
   * @param url WebSocket URL of the page target.
   * @param timeoutMs How long to wait for the socket to open before giving up.
   * @returns A connected client.
   */
  static async connect(url: string, timeoutMs = 10_000): Promise<Devtools> {
    const socket = new WebSocket(url)
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        // Left open, this was a leaked connecting socket every time a launch attempt's DevTools
        // target never opened — found in review.
        socket.close()
        reject(new Error(`the DevTools socket at ${url} did not open within ${timeoutMs}ms`))
      }, timeoutMs)
      socket.onopen = () => {
        clearTimeout(timer)
        resolve()
      }
      socket.onerror = () => {
        clearTimeout(timer)
        reject(new Error(`cannot open the DevTools socket at ${url}`))
      }
    })

    return new Devtools(socket)
  }

  /**
   * Send a command and wait for its result.
   *
   * @param method Protocol method, e.g. `Page.navigate`.
   * @param params Method parameters.
   * @param timeoutMs How long to wait for a reply before rejecting — see
   * {@link Devtools.callTimeoutMs}.
   * @returns The method's result.
   */
  send<T>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = this.callTimeoutMs,
  ): Promise<T> {
    if (this.#closed) return Promise.reject(this.#closed)

    const id = ++this.#nextId
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id)
        reject(new Error(`${method} did not answer within ${timeoutMs}ms`))
      }, timeoutMs)
      this.#pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value as T)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      })
      this.#socket.send(JSON.stringify({ id, method, params }))
    })
  }

  /**
   * Evaluate an expression in the page and return its value.
   *
   * @param expression JavaScript to run; a promise is awaited.
   * @param timeoutMs How long to wait for a reply before rejecting — see
   * {@link Devtools.callTimeoutMs}.
   * @returns The JSON value the expression produced.
   */
  async evaluate<T>(expression: string, timeoutMs = this.callTimeoutMs): Promise<T> {
    const response = await this.send<{
      result: { value?: T }
      exceptionDetails?: ExceptionDetails
    }>("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, timeoutMs)

    if (response.exceptionDetails) {
      throw new Error(
        `page exception: ${describeException(response.exceptionDetails)} in expression: ${
          expression.length > 200 ? `${expression.slice(0, 200)}…` : expression
        }`,
      )
    }

    return response.result.value as T
  }

  /**
   * Wait for the next protocol event with this method.
   *
   * @param method Event name, e.g. `Page.loadEventFired`.
   * @param timeoutMs How long to wait before giving up — see {@link Devtools.callTimeoutMs}.
   */
  async next(method: string, timeoutMs = this.callTimeoutMs): Promise<void> {
    await this.once(method, timeoutMs)
  }

  /**
   * Wait for the next protocol event with this method, and return the params it carried.
   *
   * {@link next} is this with the params dropped, for a caller that only needs to know an event
   * happened. A caller that has to act on what it carried — a `Fetch.requestPaused` event's own
   * `requestId`, say, needed to release the request it names — needs this one instead.
   *
   * @param method Event name, e.g. `Fetch.requestPaused`.
   * @param timeoutMs How long to wait before giving up — see {@link Devtools.callTimeoutMs}.
   */
  async once<T = Record<string, unknown>>(
    method: string,
    timeoutMs = this.callTimeoutMs,
  ): Promise<T> {
    if (this.#closed) throw this.#closed

    return await new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        // Only this waiter goes: another `once` on the same method keeps waiting.
        this.#waiters = this.#waiters.filter((other) => other !== waiter)
        reject(new Error(`timed out waiting for ${method}`))
      }, timeoutMs)
      const waiter = {
        method,
        resolve: (params: Record<string, unknown>) => {
          clearTimeout(timer)
          resolve(params as T)
        },
        reject: (error: Error) => {
          clearTimeout(timer)
          reject(error)
        },
      }
      this.#waiters.push(waiter)
    })
  }

  /** How many `once` and `next` calls are still waiting; it exists for tests and leak checks. */
  get waiterCount(): number {
    return this.#waiters.length
  }

  /** Everything the browser complained about during the session. */
  problems(): string[] {
    const problems: string[] = []

    for (const { method, params } of this.#events) {
      if (method === "Runtime.exceptionThrown") {
        problems.push(
          `exception: ${describeException(params.exceptionDetails as ExceptionDetails)}`,
        )
      }

      if (method === "Log.entryAdded") {
        const entry = params.entry as { level: string; text: string }
        if (entry.level === "error") problems.push(`console: ${entry.text}`)
      }

      if (method === "Runtime.consoleAPICalled") {
        const entry = params as unknown as { type: string; args: Array<{ value?: unknown }> }
        if (entry.type === "error") {
          problems.push(`console.error: ${entry.args.map((arg) => String(arg.value)).join(" ")}`)
        }
      }

      if (method === "Network.loadingFailed") {
        const failure = params as unknown as { errorText: string; canceled?: boolean }
        if (!failure.canceled) problems.push(`request failed: ${failure.errorText}`)
      }
    }

    return [...new Set(problems)]
  }

  /** Route one protocol message to its waiter, or record it as an event. */
  #handle(
    message: {
      id?: number
      method?: string
      params?: Record<string, unknown>
      result?: unknown
      error?: { message: string }
    },
  ): void {
    if (message.id !== undefined) {
      const pending = this.#pending.get(message.id)
      this.#pending.delete(message.id)
      if (!pending) return
      if (message.error) pending.reject(new Error(message.error.message))
      else pending.resolve(message.result)
      return
    }

    if (!message.method) return
    const params = message.params ?? {}
    this.#events.push({ method: message.method, params })

    const waiting = this.#waiters.filter((waiter) => waiter.method === message.method)
    this.#waiters = this.#waiters.filter((waiter) => waiter.method !== message.method)
    for (const waiter of waiting) waiter.resolve(params)
  }
}
