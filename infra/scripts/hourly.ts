import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  parseWoodpeckerTarget,
  type WoodpeckerTarget,
} from "./nightly-check.ts"
import { type } from "arktype"

const history = type({
  number: "number.integer > 0",
  branch: "string > 0",
  event: "string > 0",
  cron: "string > 0",
  commit: /^[0-9a-f]{40}$/,
}).array()

/** Only the lowest pipeline number may run, even when a later tick starts first. */
export async function canonicalHourly(
  { baseUrl, repoId }: WoodpeckerTarget,
  number: number,
  commit: string,
  fetchImpl: typeof fetch = fetch,
): Promise<number> {
  const endpoint = `${baseUrl}/api/repos/${repoId}/pipelines?event=cron&branch=main&perPage=50`
  const signal = AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS)
  let first = number
  let found = false
  for (let page = 1;; page++) {
    const response = await fetchImpl(`${endpoint}&page=${page}`, { signal })
    if (!response.ok) throw new Error(`Woodpecker history returned HTTP ${response.status}`)
    const rows = history.assert(await response.json())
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
