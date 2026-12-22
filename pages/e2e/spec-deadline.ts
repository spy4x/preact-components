/**
 * The deadlines around one spec: opening its browser context, running it, closing the context.
 *
 * Kept apart from `runner.ts` so a unit test can drive it with a fake context: importing
 * `playwright-core` needs more permissions than the `test` task grants.
 *
 * @module
 */
import { describeError } from "../checks/harness.ts"

/** What one spec came to: the check it records. */
export interface SpecResult {
  ok: boolean
  detail: string
}

/** The three steps of a spec, each given the context the first one opened. */
export interface SpecSteps<C> {
  /** Opens the spec's browser context. */
  open: () => Promise<C>
  /** Runs the spec in the context; throws when its behaviour does not hold. */
  run: (context: C, operation: (name: string) => void) => Promise<string | void>
  /** Closes the context. */
  close: (context: C) => Promise<void>
  /** Told when `close` rejects; the spec's result stays as it was. */
  closeFailed: (error: unknown) => void
}

/** How long each part may take, in milliseconds. */
export interface SpecLimits {
  /** Opening the context and running the spec, together. */
  runMs: number
  /** Closing the context. */
  closeMs: number
}

/**
 * Open a context, run a spec in it and close it, each part under a deadline, so a browser that
 * stalls anywhere fails this spec's own check rather than the whole phase.
 *
 * A context that opens only after the deadline is closed when it arrives, without waiting for it.
 * A close that rejects is passed to `closeFailed` and leaves the result as it was; a close that
 * outlives `closeMs` fails the check.
 *
 * @returns The spec's check; never rejects.
 */
export async function runWithDeadlines<C>(
  steps: SpecSteps<C>,
  limits: SpecLimits,
): Promise<SpecResult> {
  const opening = steps.open()
  let context: C | undefined
  let deadline: ReturnType<typeof setTimeout> | undefined
  let over = false
  let operation = ""
  let result: SpecResult
  try {
    const detail = await Promise.race([
      // A context that arrives after the deadline runs nothing; it is closed below.
      opening.then((opened) => {
        if (over) return
        context = opened
        return steps.run(opened, (name) => {
          operation = name
        })
      }),
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => {
          const step = context === undefined ? "opening the context stalled" : "no result"
          reject(new Error(`${step} after ${limits.runMs}ms`))
        }, limits.runMs)
      }),
    ])
    result = { ok: true, detail: detail ?? "" }
  } catch (error) {
    // Playwright's message carries its call log on further lines; the report is one line each.
    const detail = describeError(error).replace(/\s+/g, " ").trim()
    result = { ok: false, detail: operation ? `${operation}: ${detail}` : detail }
  } finally {
    over = true
    clearTimeout(deadline)
  }
  if (context === undefined) {
    // Never opened, or opened too late: close it whenever it arrives, without waiting.
    opening.then((late) => steps.close(late).catch(steps.closeFailed), () => {})
    return result
  }
  let closeDeadline: ReturnType<typeof setTimeout> | undefined
  const closed = await Promise.race([
    steps.close(context).then(() => true, (error) => {
      steps.closeFailed(error)
      return true
    }),
    new Promise<false>((resolve) =>
      closeDeadline = setTimeout(() => resolve(false), limits.closeMs)
    ),
  ])
  clearTimeout(closeDeadline)
  if (closed) return result
  const stalled = `closing the context stalled after ${limits.closeMs}ms`
  return { ok: false, detail: result.ok ? stalled : `${result.detail}; ${stalled}` }
}
