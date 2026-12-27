/**
 * Picks and repeats the `e2e` block's specs for `--grep` and `--repeat` (#1224), so proving a
 * flaky spec's fix means running that one spec many times, not whole blocks. Also narrows a pull
 * request's shards to the specs its changed files can affect (#2369).
 *
 * @module
 */

import { type } from "arktype"
import { affectedFiles, isHarmless, type Repository } from "../../infra/scripts/affected-specs.ts"

export type { Repository }

/**
 * The items whose `name` contains the text, ignoring case, in their original order.
 *
 * @param items The specs, or anything else with a name.
 * @param text What a name must contain; trimmed first.
 */
export function byName<T extends { name: string }>(items: readonly T[], text: string): T[] {
  const wanted = text.trim().toLowerCase()
  return items.filter((item) => item.name.toLowerCase().includes(wanted))
}

/**
 * Read a repeat count such as `20`.
 *
 * @returns The count, or `undefined` when the text is not a whole number of at least 1.
 */
export function parseRepeat(text: string): number | undefined {
  return /^\d+$/.test(text.trim()) && Number(text) >= 1 ? Number(text) : undefined
}

/** The whole list `times` times over: every item once, then every item again, and so on. */
export function repeated<T>(items: readonly T[], times: number): T[] {
  return Array.from({ length: times }, () => items).flat()
}

const changedFiles = type("string.json.parse").to("string[]")

/**
 * The files a pull request changes.
 *
 * @param event The CI event name (`CI_PIPELINE_EVENT`).
 * @param paths A JSON list of changed paths (`CI_PIPELINE_FILES`).
 * @throws When the run is not for a pull request, or no list of files can be read.
 */
export function pullRequestFiles(event: string | undefined, paths: string | undefined): string[] {
  if (event !== "pull_request" && event !== "pull_request_metadata") {
    throw new Error("the run is not for a pull request")
  }
  const files = changedFiles(paths ?? "[]")
  if (files instanceof type.errors || files.length === 0) {
    throw new Error("there is no readable list of changed files")
  }
  return files
}

/** The specs a run keeps, with the sentence its log prints about them. */
export interface Selection<T> {
  specs: T[]
  reason: string
}

/**
 * Narrow a sharded pull-request run to the specs its changed files can affect.
 *
 * When every non-harmless changed file is a discovered spec file, only those spec files run (no
 * smoke set). Otherwise, affected specs run together with the smoke set (`pages.spec.ts` and the
 * first spec of every guide page). Every other run, and every change whose reach is not certain,
 * keeps all specs. Unchosen specs fill up a selection smaller than the shard count, so an empty
 * shard still signals a broken split.
 *
 * @param files Every spec file with its specs, in run order.
 * @param count The shard count, when the run is sharded.
 * @param event The CI event name (`CI_PIPELINE_EVENT`).
 * @param paths A JSON list of changed paths (`CI_PIPELINE_FILES`).
 * @param readRepository Reads the sources; called only when a component or section run narrows.
 */
export async function prSpecs<T extends { pageId: string }>(
  files: ReadonlyMap<string, readonly T[]>,
  count: number | undefined,
  event: string | undefined,
  paths: string | undefined,
  readRepository: () => Promise<Repository>,
): Promise<Selection<T>> {
  const all = [...files.values()].flat()
  try {
    if (!count) throw new Error("the run is not sharded")
    const changed = pullRequestFiles(event, paths).filter((path) => !isHarmless(path))
    if (!changed.length) throw new Error("no changed file reaches a browser")

    if (changed.every((path) => files.has(path))) {
      const chosen = new Set<T>(changed.flatMap((path) => files.get(path)!))
      for (const spec of all) if (chosen.size < count) chosen.add(spec)
      return {
        specs: all.filter((spec) => chosen.has(spec)),
        reason: `${chosen.size} of ${all.length}: ${changed.join(", ")}`,
      }
    }

    const affected = affectedFiles(changed, [...files.keys()], await readRepository())
    const chosen = new Set<T>(files.get("pages/e2e/pages.spec.ts"))
    const seen = new Set<string>()
    for (const spec of all) {
      if (!seen.has(spec.pageId)) chosen.add(spec)
      seen.add(spec.pageId)
    }
    for (const file of affected.files) for (const spec of files.get(file) ?? []) chosen.add(spec)
    for (const spec of all) if (chosen.size < count) chosen.add(spec)
    return {
      specs: all.filter((spec) => chosen.has(spec)),
      reason: `${chosen.size} of ${all.length}: ${affected.reason}, plus the smoke set`,
    }
  } catch (error) {
    return { specs: all, reason: `all: ${error instanceof Error ? error.message : error}` }
  }
}
