/**
 * Splits the `e2e` block's specs into shards, so CI can run them as several steps that each stay
 * well inside the browser phase's ceiling on a busy agent (#975).
 *
 * `--e2e-shard=2/4` runs the second of four shards. The split deals the specs out by their place in
 * the run order, one to each shard in turn: deterministic, and every shard gets a mix of every spec
 * file rather than one whole file. Together the shards `1/n` to `n/n` run every spec exactly once;
 * {@link shardGaps} finds a list of shards that would not.
 *
 * @module
 */

/** One shard of the `e2e` block: the `index`-th of `count`, counting from 1. */
export interface Shard {
  index: number
  count: number
}

/** One refused `--e2e-shard` invocation, ready to record as a failed check. */
export interface ShardRefusal {
  /** Check name recorded in the run ledger. */
  check: string
  /** Detail explaining why the invocation was refused. */
  detail: string
}

/**
 * Read a shard written as `index/count`, such as `2/4`.
 *
 * @returns The shard, or `undefined` when the text is not two whole numbers with
 * `1 <= index <= count`.
 */
export function parseShard(text: string): Shard | undefined {
  const match = /^(\d+)\/(\d+)$/.exec(text.trim())
  if (!match) return undefined
  const index = Number(match[1])
  const count = Number(match[2])
  return index >= 1 && index <= count ? { index, count } : undefined
}

/**
 * Read `--e2e-shard=<index>/<count>` from CLI arguments.
 *
 * @returns The shard, `undefined` when the flag is absent, or `null` when it was passed with a
 * missing or invalid value.
 */
export function readShardArg(args: readonly string[]): Shard | null | undefined {
  const arg = args.find((value) => value === "--e2e-shard" || value.startsWith("--e2e-shard="))
  if (arg === undefined) return undefined
  if (arg === "--e2e-shard") return null
  return parseShard(arg.slice("--e2e-shard=".length)) ?? null
}

/**
 * Refuse an invalid `--e2e-shard` value, a shard passed to a run without the `e2e` block
 * (including `--static`), or a shard that selects none of the in-scope specs.
 *
 * @param shard Result of {@link readShardArg}.
 * @param hasE2e Whether this run executes the `e2e` block (`false` for `--static` or when `e2e`
 * is left out of the active blocks).
 * @param specCount Number of in-scope `e2e` specs, when known.
 */
export function shardRefusal(
  shard: Shard | null | undefined,
  hasE2e: boolean,
  specCount?: number,
): ShardRefusal | undefined {
  if (shard === undefined) return undefined
  if (shard === null) {
    return {
      check: "--e2e-shard names a shard such as 2/4",
      detail: "the value is not index/count, 1 <= index <= count",
    }
  }
  if (!hasE2e) {
    return {
      check: "--e2e-shard is passed only to a run with the e2e block",
      detail: "this run has no e2e block",
    }
  }
  if (specCount !== undefined && shard.index > specCount) {
    return {
      check: "--e2e-shard selects at least one spec",
      detail: `e2e shard ${shard.index}/${shard.count} has none of ${specCount} specs`,
    }
  }
  return undefined
}

/**
 * The `SHARDED:` marker line for the end of a verify run, or `undefined` when the run was not
 * sharded or the `e2e` block never ran (such as a refused invocation or a failed browser launch).
 */
export function shardedRunLine(
  shard: Shard | null | undefined,
  e2eRan: boolean,
): string | undefined {
  if (!shard || !e2eRan) return undefined
  return `SHARDED: e2e ran shard ${shard.index}/${shard.count} of its specs (--e2e-shard)`
}

/**
 * The items one shard runs, in their original order: every `count`-th item, starting at the
 * `index`-th.
 */
export function inShard<T>(items: readonly T[], shard: Shard): T[] {
  return items.filter((_, position) => position % shard.count === shard.index - 1)
}

/**
 * What keeps a list of shards from running every spec exactly once: a missing shard, a repeated
 * one, or shards that disagree on how many there are.
 *
 * @returns One sentence per problem; empty when the shards are exactly `1/n` to `n/n`.
 */
export function shardGaps(shards: readonly Shard[]): string[] {
  if (shards.length === 0) return ["no shard is listed"]
  const counts = [...new Set(shards.map((shard) => shard.count))]
  if (counts.length > 1) return [`the shards disagree on their count: ${counts.join(", ")}`]
  const count = counts[0]
  const gaps: string[] = []
  for (let index = 1; index <= count; index++) {
    const seen = shards.filter((shard) => shard.index === index).length
    if (seen === 0) gaps.push(`shard ${index}/${count} is missing, so its specs never run`)
    if (seen > 1) gaps.push(`shard ${index}/${count} is listed ${seen} times`)
  }
  return gaps
}
