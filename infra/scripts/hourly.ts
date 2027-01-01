import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  parseWoodpeckerTarget,
  type WoodpeckerTarget,
} from "./nightly-check.ts"
import { runWithRetry, type Sleeper } from "@spy4x/platform/universal/async"
import { type } from "arktype"

const history = type({
  number: "number.integer > 0",
  branch: "string > 0",
  event: "string > 0",
  cron: "string > 0",
  commit: /^[0-9a-f]{40}$/,
}).array()

/**
 * Only the lowest pipeline number may run, even when a later tick starts first.
 *
 * Retries a page on a network error or HTTP 5xx, because a nightly backup stops the CI server's
 * proxy for some seconds. `sleep` replaces the real wait in tests.
 */
export async function canonicalHourly(
  { baseUrl, repoId }: WoodpeckerTarget,
  number: number,
  commit: string,
  fetchImpl: typeof fetch = fetch,
  sleep?: Sleeper,
): Promise<number> {
  const endpoint = `${baseUrl}/api/repos/${repoId}/pipelines?event=cron&branch=main&perPage=50`
  let first = number
  let found = false
  for (let page = 1;; page++) {
    const { result } = await runWithRetry<{ body: unknown } | { error: unknown }>({
      policy: {
        maxAttempts: 4,
        baseDelayMs: 10_000,
        maxDelayMs: 40_000,
        jitterRatio: 0,
        totalBudgetMs: 150_000,
        onDelay: (ms, attempt) =>
          console.log(`History page ${page}: try ${attempt} failed, retrying in ${ms / 1000} s`),
      },
      attempt: async () => {
        try {
          // A signal shared between tries would already be aborted after a timeout.
          const signal = AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS)
          const response = await fetchImpl(`${endpoint}&page=${page}`, { signal })
          if (response.ok) return { failed: false, value: { body: await response.json() } }
          const error = new Error(`Woodpecker history returned HTTP ${response.status}`)
          return { failed: response.status >= 500, value: { error } }
        } catch (error) {
          return { failed: true, value: { error } }
        }
      },
      sleep,
    })
    if ("error" in result) throw result.error
    const rows = history.assert(result.body)
    for (const row of rows) {
      if (
        row.event !== "cron" || row.branch !== "main" || row.cron !== "hourly" ||
        row.commit !== commit
      ) continue
      if (row.number === number) found = true
      first = Math.min(first, row.number)
    }
    if (rows.length < 50) break
  }
  if (!found) throw new Error(`Missing hourly main #${number} for ${commit} in Woodpecker history`)
  return first
}

if (import.meta.main) {
  const target = parseWoodpeckerTarget((key) =>
    key === "CI_PIPELINE_URL" ? Deno.env.get(key) : undefined
  )
  const number = Number(Deno.env.get("CI_PIPELINE_NUMBER"))
  const commit = Deno.env.get("CI_COMMIT_SHA")
  if (!commit || !number) throw new Error("Missing CI_COMMIT_SHA or CI_PIPELINE_NUMBER")
  await runHourly(target, number, commit, "/woodpecker/skip-hourly", fetch)
}

/** Record a duplicate for the remaining steps in the shared workspace. */
export async function runHourly(
  target: WoodpeckerTarget,
  number: number,
  commit: string,
  marker: string,
  fetchImpl: typeof fetch,
) {
  const first = await canonicalHourly(target, number, commit, fetchImpl)
  console.log(`Hourly main ${commit}: see #${first} for the full suite`)
  if (first !== number) {
    console.log(`Skipping duplicate #${number}`)
    await Deno.writeTextFile(marker, String(first))
  }
}
