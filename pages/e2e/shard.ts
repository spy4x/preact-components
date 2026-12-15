/**
 * Splits the `e2e` block's specs into shards, so CI can run them as several steps that each stay
 * well inside the browser phase's ceiling on a busy agent (#975).
 *
 * `--e2e-shard=2/4` runs the second of four shards. The split deals the specs out by their place in
 * the run order, one to each shard in turn: deterministic, and every shard gets a mix of every spec
 * file rather than one whole file. Together the shards `1/n` to `n/n` run every spec exactly once;
 * {@link shardGaps} and {@link auditPipelineShards} are what a test holds the pipeline to.
 *
 * @module
 */

import { parse } from "@std/yaml"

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

interface WorkflowWhen {
  event?: string | string[]
  branch?: string | string[]
  ref?: string | string[]
  cron?: string | string[]
  status?: string | string[]
  [key: string]: unknown
}

interface WorkflowStep {
  when?: WorkflowWhen | WorkflowWhen[]
  commands?: string[]
}

interface WorkflowDocument {
  when?: WorkflowWhen | WorkflowWhen[]
  steps?: Record<string, WorkflowStep>
}

/** Strip unquoted `#` comments and split a shell line on unquoted `;`, `&&`, and `||`. */
function splitShellCommands(script: string): string[] {
  const joined = script.replace(/\\\r?\n/g, " ")
  const commands: string[] = []
  for (const rawLine of joined.split(/\r?\n/)) {
    let quote: "'" | '"' | undefined
    let current = ""
    for (let i = 0; i < rawLine.length; i++) {
      const ch = rawLine[i]
      if (quote) {
        if (ch === "\\" && quote === '"' && i + 1 < rawLine.length) {
          current += ch + rawLine[++i]
          continue
        }
        if (ch === quote) quote = undefined
        current += ch
        continue
      }
      if (ch === "'" || ch === '"') {
        quote = ch
        current += ch
        continue
      }
      if (ch === "#" && (i === 0 || /\s/.test(rawLine[i - 1]))) break
      if (ch === ";") {
        if (current.trim()) commands.push(current.trim())
        current = ""
        continue
      }
      if ((ch === "&" && rawLine[i + 1] === "&") || (ch === "|" && rawLine[i + 1] === "|")) {
        if (current.trim()) commands.push(current.trim())
        current = ""
        i++
        continue
      }
      current += ch
    }
    if (current.trim()) commands.push(current.trim())
  }
  return commands
}

/** Tokenize one simple shell command into unquoted words. */
function tokenizeCommand(command: string): string[] {
  const tokens: string[] = []
  let current = ""
  let quote: "'" | '"' | undefined
  let inToken = false
  for (let i = 0; i < command.length; i++) {
    const ch = command[i]
    if (quote) {
      if (ch === "\\" && quote === '"' && i + 1 < command.length) {
        current += command[++i]
        continue
      }
      if (ch === quote) {
        quote = undefined
        continue
      }
      current += ch
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      inToken = true
      continue
    }
    if (/\s/.test(ch)) {
      if (inToken) {
        tokens.push(current)
        current = ""
        inToken = false
      }
      continue
    }
    current += ch
    inToken = true
  }
  if (inToken) tokens.push(current)
  return tokens
}

/** Normalize a relative path token by stripping leading `./` and trailing `/`. */
function cleanPath(path: string): string {
  return path.replace(/^\.\//, "").replace(/\/+$/, "")
}

/**
 * Extract the arguments passed to `pages/verify.ts` from a tokenized shell command, or `undefined`
 * when the command does not invoke `pages` verify.
 */
function extractVerifyArgs(tokens: readonly string[], inPagesDir: boolean): string[] | undefined {
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(token) || token === "env") {
      index++
      continue
    }
    if ((token === "bash" || token === "sh") && index + 1 < tokens.length) {
      index++
      while (index < tokens.length && tokens[index].startsWith("-")) {
        if (tokens[index] === "-c" && index + 1 < tokens.length) {
          for (const nested of splitShellCommands(tokens[index + 1])) {
            const nestedArgs = extractVerifyArgs(tokenizeCommand(nested), inPagesDir)
            if (nestedArgs) return nestedArgs
          }
          return undefined
        }
        index++
      }
      index++
      continue
    }
    if (token === "timeout" && index + 1 < tokens.length) {
      index++
      while (index < tokens.length && tokens[index].startsWith("-")) {
        if (tokens[index] === "-k" || tokens[index] === "-s") index += 2
        else index++
      }
      index++
      continue
    }
    break
  }

  if (tokens[index] !== "deno") return undefined
  const subcommand = tokens[index + 1]

  if (subcommand === "task") {
    let cursor = index + 2
    let targetsPages = inPagesDir
    while (cursor < tokens.length && tokens[cursor].startsWith("-")) {
      const flag = tokens[cursor]
      if (flag === "--cwd" && cursor + 1 < tokens.length) {
        targetsPages = cleanPath(tokens[cursor + 1]) === "pages"
        cursor += 2
      } else if (flag.startsWith("--cwd=")) {
        targetsPages = cleanPath(flag.slice("--cwd=".length)) === "pages"
        cursor++
      } else if ((flag === "-c" || flag === "--config") && cursor + 1 < tokens.length) {
        targetsPages = cleanPath(tokens[cursor + 1]) === "pages/deno.json"
        cursor += 2
      } else if (flag.startsWith("--config=")) {
        targetsPages = cleanPath(flag.slice("--config=".length)) === "pages/deno.json"
        cursor++
      } else {
        cursor++
      }
    }
    if (tokens[cursor] !== "verify" || !targetsPages) return undefined
    const rest = tokens.slice(cursor + 1)
    return rest[0] === "--" ? rest.slice(1) : rest
  }

  if (subcommand === "run") {
    let cursor = index + 2
    while (cursor < tokens.length && tokens[cursor].startsWith("-")) {
      const flag = tokens[cursor]
      if (
        (flag === "-c" || flag === "--config" || flag === "--import-map" || flag === "--lock") &&
        cursor + 1 < tokens.length
      ) {
        cursor += 2
      } else {
        cursor++
      }
    }
    const script = tokens[cursor]
    if (!script) return undefined
    const normalized = cleanPath(script)
    const isVerifyScript = normalized === "pages/verify.ts" ||
      (inPagesDir && normalized === "verify.ts")
    if (!isVerifyScript) return undefined
    return tokens.slice(cursor + 1)
  }

  return undefined
}

/** Canonicalize an arbitrary YAML value so deep comparison ignores key order and scalar/list form. */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonicalize((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

/** Normalize a Woodpecker `when:` entry so string vs array values compare identically. */
function normalizeWhenList(
  when: WorkflowWhen | WorkflowWhen[] | undefined,
): WorkflowWhen[] | undefined {
  if (when === undefined) return undefined
  const list = Array.isArray(when) ? when : [when]
  const listFields = new Set(["event", "branch", "ref", "cron", "status"])
  return list.map((entry) => {
    const normalized: Record<string, unknown> = {}
    for (const key of Object.keys(entry).sort()) {
      const value = entry[key]
      if (listFields.has(key) && value !== undefined) {
        const items = Array.isArray(value) ? [...value] : [value]
        normalized[key] = items.map(String).sort()
      } else {
        normalized[key] = canonicalize(value)
      }
    }
    return normalized as WorkflowWhen
  }).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
}

/** Whether a normalized `when` rule runs on normal (success) pipeline executions. */
function runsOnSuccess(entry: WorkflowWhen): boolean {
  if (!entry.status) return true
  const statuses = Array.isArray(entry.status) ? entry.status : [entry.status]
  return statuses.includes("success")
}

/** Whether a normalized `when` rule matches `eventName` on normal (success) runs. */
function matchesEvent(when: readonly WorkflowWhen[] | undefined, eventName: string): boolean {
  if (when === undefined) return true
  return when.some((entry) => {
    if (!runsOnSuccess(entry)) return false
    if (!entry.event) return true
    const events = Array.isArray(entry.event) ? entry.event : [entry.event]
    return events.includes(eventName)
  })
}

/**
 * Audit a Woodpecker workflow's `verify` steps: every `e2e` shard `1/n..n/n` runs exactly once,
 * no step runs `e2e` unsharded or passes a bad/misplaced `--e2e-shard`, and every shard step
 * shares the same normal-run `when:` trigger (matching `pages-build` when present).
 *
 * @param workflowYaml Raw YAML text of a Woodpecker workflow such as `.woodpecker/woodpecker.yml`.
 * @returns One sentence per problem; empty when the workflow is sound.
 */
export function auditPipelineShards(workflowYaml: string): string[] {
  const workflow = parse(workflowYaml) as WorkflowDocument | null
  const steps = workflow?.steps ?? {}
  const problems: string[] = []
  const sharded: { step: string; shard: Shard; when: WorkflowWhen[] | undefined }[] = []

  for (const [stepName, step] of Object.entries(steps)) {
    let inPagesDir = false
    for (const rawEntry of step?.commands ?? []) {
      for (const command of splitShellCommands(rawEntry)) {
        const tokens = tokenizeCommand(command)
        if (tokens[0] === "cd" && tokens[1]) {
          const target = cleanPath(tokens[1])
          if (target === "pages") inPagesDir = true
          else if (target === ".." || target.startsWith("/")) inPagesDir = false
          continue
        }

        const verifyArgs = extractVerifyArgs(tokens, inPagesDir)
        if (!verifyArgs) continue

        const isStatic = verifyArgs.includes("--static")
        const onlyArg = verifyArgs.find((arg) => arg.startsWith("--only="))
        const exceptArg = verifyArgs.find((arg) => arg.startsWith("--except="))
        const only = onlyArg?.slice("--only=".length).split(",").map((name) => name.trim())
          .filter(Boolean)
        const except = exceptArg?.slice("--except=".length).split(",").map((name) => name.trim())
          .filter(Boolean)
        const runsE2e = !isStatic && (only ? only.includes("e2e") : !except?.includes("e2e"))

        const shardArg = readShardArg(verifyArgs)
        const refusal = shardRefusal(shardArg, runsE2e)
        if (refusal) {
          problems.push(`step "${stepName}" has invalid shard flag (${refusal.detail}): ${command}`)
          continue
        }
        if (runsE2e) {
          if (shardArg) {
            sharded.push({
              step: stepName,
              shard: shardArg,
              when: normalizeWhenList(step.when),
            })
          } else {
            problems.push(`step "${stepName}" runs e2e without a valid --e2e-shard: ${command}`)
          }
        }
      }
    }
  }

  problems.push(...shardGaps(sharded.map((entry) => entry.shard)))

  if (sharded.length > 0) {
    const hasPagesBuild = Object.hasOwn(steps, "pages-build")
    const referenceWhen = hasPagesBuild
      ? normalizeWhenList(steps["pages-build"]?.when)
      : sharded[0].when
    const referenceLabel = hasPagesBuild ? "pages-build" : sharded[0].step
    const referenceKey = JSON.stringify(referenceWhen)

    for (const entry of sharded) {
      if (entry.when !== undefined && entry.when.length === 0) {
        problems.push(`step "${entry.step}" has an empty when: and never runs`)
      } else if (entry.when !== undefined && !entry.when.some(runsOnSuccess)) {
        problems.push(`step "${entry.step}" runs only on failure status, not on normal runs`)
      }
      if (JSON.stringify(entry.when) !== referenceKey) {
        problems.push(
          `step "${entry.step}" (shard ${entry.shard.index}/${entry.shard.count}) has a different when: condition from ${referenceLabel}`,
        )
      }
    }

    const workflowWhen = normalizeWhenList(workflow?.when)
    if (
      workflowWhen && matchesEvent(workflowWhen, "pull_request") &&
      !matchesEvent(referenceWhen, "pull_request")
    ) {
      problems.push("e2e shard steps do not run on pull_request events")
    }
  }

  return problems
}
