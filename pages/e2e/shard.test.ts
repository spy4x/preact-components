import { assertEquals, assertStringIncludes } from "@std/assert"
import {
  auditPipelineShards,
  inShard,
  parseShard,
  readShardArg,
  type Shard,
  shardedRunLine,
  shardGaps,
  shardRefusal,
} from "./shard.ts"

Deno.test("reads a shard written as index/count", () => {
  assertEquals(parseShard("2/4"), { index: 2, count: 4 })
  assertEquals(parseShard(" 1/1 "), { index: 1, count: 1 })
})

Deno.test("refuses a shard outside 1..count or not written as two numbers", () => {
  for (const text of ["0/4", "5/4", "2", "2/", "/4", "a/4", "2/4/1", "-1/4", "1.5/4", ""]) {
    assertEquals(parseShard(text), undefined, text)
  }
})

Deno.test("the shards of a split run every item exactly once, each in its original order", () => {
  const items = Array.from({ length: 23 }, (_, position) => position)
  for (const count of [1, 2, 3, 4, 7, 23, 30]) {
    const shards = Array.from({ length: count }, (_, i) => inShard(items, { index: i + 1, count }))
    for (const shard of shards) assertEquals(shard, [...shard].sort((a, b) => a - b))
    assertEquals(shards.flat().sort((a, b) => a - b), items, `${count} shards`)
    const sizes = shards.map((shard) => shard.length)
    assertEquals(Math.max(...sizes) - Math.min(...sizes) <= 1, true, `${count} shards: ${sizes}`)
  }
})

Deno.test("finds a missing, a repeated and a miscounted shard", () => {
  const all: Shard[] = [{ index: 1, count: 3 }, { index: 2, count: 3 }, { index: 3, count: 3 }]
  assertEquals(shardGaps(all), [])
  assertEquals(shardGaps([all[0], all[2]]), ["shard 2/3 is missing, so its specs never run"])
  assertEquals(shardGaps([...all, all[1]]), ["shard 2/3 is listed 2 times"])
  assertEquals(shardGaps([...all.slice(0, 2), { index: 3, count: 4 }]), [
    "the shards disagree on their count: 3, 4",
  ])
  assertEquals(shardGaps([]), ["no shard is listed"])
})

Deno.test("readShardArg reads valid, missing and malformed --e2e-shard flags (#1781)", () => {
  assertEquals(readShardArg(["--only=e2e"]), undefined)
  assertEquals(readShardArg(["--only=e2e", "--e2e-shard=2/4"]), { index: 2, count: 4 })
  assertEquals(readShardArg(["--static", "--e2e-shard=junk"]), null)
  assertEquals(readShardArg(["--only=e2e", "--e2e-shard=5/4"]), null)
  assertEquals(readShardArg(["--only=e2e", "--e2e-shard="]), null)
  assertEquals(readShardArg(["--only=e2e", "--e2e-shard"]), null)
})

Deno.test("shardRefusal refuses bad values, non-e2e runs and empty shards (#1781)", () => {
  assertEquals(shardRefusal(undefined, false), undefined)
  assertEquals(shardRefusal(undefined, true, 10), undefined)
  assertEquals(shardRefusal({ index: 2, count: 4 }, true, 10), undefined)
  assertEquals(shardRefusal({ index: 10, count: 12 }, true, 10), undefined)

  assertEquals(shardRefusal(null, true)?.check, "--e2e-shard names a shard such as 2/4")
  assertEquals(shardRefusal(null, false)?.check, "--e2e-shard names a shard such as 2/4")
  assertEquals(
    shardRefusal({ index: 1, count: 4 }, false)?.check,
    "--e2e-shard is passed only to a run with the e2e block",
  )
  assertEquals(
    shardRefusal({ index: 11, count: 12 }, true, 10),
    {
      check: "--e2e-shard selects at least one spec",
      detail: "e2e shard 11/12 has none of 10 specs",
    },
  )
})

Deno.test("shardedRunLine prints SHARDED only when e2e actually ran sharded (#1781)", () => {
  assertEquals(
    shardedRunLine({ index: 2, count: 4 }, true),
    "SHARDED: e2e ran shard 2/4 of its specs (--e2e-shard)",
  )
  assertEquals(shardedRunLine({ index: 2, count: 4 }, false), undefined)
  assertEquals(shardedRunLine(null, true), undefined)
  assertEquals(shardedRunLine(undefined, true), undefined)
})

Deno.test("the Woodpecker pipeline runs every e2e shard exactly once and e2e nowhere else", async () => {
  const pipeline = await Deno.readTextFile(
    new URL("../../.woodpecker/woodpecker.yml", import.meta.url),
  )
  assertEquals(auditPipelineShards(pipeline), [])
})

Deno.test("auditPipelineShards catches when: mismatches and failure-only triggers (#1781)", () => {
  const baseWhen = `
variables:
  - &browser_when
    - event: [pull_request, pull_request_metadata]
    - event: cron
      cron: nightly
`
  const mismatch = `${baseWhen}
steps:
  pages-build:
    when: *browser_when
    commands:
      - deno task --cwd pages build
  verify-e2e-1:
    when: *browser_when
    commands:
      - deno task --cwd pages verify --only=e2e --e2e-shard=1/2
  verify-e2e-2:
    when:
      event: cron
      cron: nightly
    commands:
      - deno task --cwd pages verify --only=e2e --e2e-shard=2/2
`
  const mismatchProblems = auditPipelineShards(mismatch)
  assertEquals(mismatchProblems.length > 0, true, "different when: must fail")
  assertStringIncludes(mismatchProblems.join("\n"), "verify-e2e-2")

  const missingWhen = `${baseWhen}
steps:
  pages-build:
    when: *browser_when
    commands:
      - deno task --cwd pages build
  verify-e2e-1:
    when: *browser_when
    commands:
      - deno task --cwd pages verify --only=e2e --e2e-shard=1/2
  verify-e2e-2:
    commands:
      - deno task --cwd pages verify --only=e2e --e2e-shard=2/2
`
  const missingProblems = auditPipelineShards(missingWhen)
  assertEquals(missingProblems.length > 0, true, "missing when: must fail")
  assertStringIncludes(missingProblems.join("\n"), "verify-e2e-2")

  const failureOnly = `
steps:
  verify-e2e-1:
    when:
      event: pull_request
      status: [failure]
    commands:
      - deno task --cwd pages verify --only=e2e --e2e-shard=1/1
`
  const failureProblems = auditPipelineShards(failureOnly)
  assertEquals(failureProblems.length > 0, true, "failure-only when: must fail")
  assertStringIncludes(failureProblems.join("\n"), "verify-e2e-1")
})

Deno.test("auditPipelineShards rejects shards a nightly pipeline never runs at night", () => {
  const yaml = `
when:
  - event: cron
    cron: nightly
steps:
  verify-e2e-1:
    when:
      event: pull_request
    commands:
      - deno task --cwd pages verify --only=e2e --e2e-shard=1/1
`
  assertEquals(auditPipelineShards(yaml), ["e2e shard steps do not run on the nightly cron"])
})

Deno.test("auditPipelineShards reads all verify command forms and rejects bad shard flags (#1781)", () => {
  const validForms = `
steps:
  verify-e2e-1:
    when:
      event: pull_request
    commands:
      - deno task --cwd=pages verify --only=e2e --e2e-shard="1/3"
  verify-e2e-2:
    when:
      event: pull_request
    commands:
      - cd pages && deno task verify --only=e2e --e2e-shard=2/3
  verify-e2e-3:
    when:
      event: pull_request
    commands:
      - deno run -A pages/verify.ts --only=e2e --e2e-shard=3/3
`
  assertEquals(auditPipelineShards(validForms), [])

  const commentedOut = `
steps:
  verify-e2e-1:
    commands:
      - deno task --cwd pages verify --only=e2e --e2e-shard=1/2
  verify-e2e-2:
    commands:
      - |
          # deno task --cwd pages verify --only=e2e --e2e-shard=2/2
          echo skipped
`
  assertEquals(auditPipelineShards(commentedOut), [
    "shard 2/2 is missing, so its specs never run",
  ])

  const unshardedForms = [
    "deno run -A pages/verify.ts --only=e2e",
    "deno run -A ./pages/verify.ts",
    "cd pages && deno task verify --only=e2e",
    "deno task --cwd=pages verify --only=e2e",
    "deno task --cwd ./pages verify",
    "cd pages\ndeno run -A verify.ts --only=e2e",
  ]
  for (const command of unshardedForms) {
    const yaml = `
steps:
  verify-e2e-1:
    commands:
      - deno task --cwd pages verify --only=e2e --e2e-shard=1/1
  extra:
    commands:
      - |
${command.split("\n").map((line) => `          ${line}`).join("\n")}
`
    const problems = auditPipelineShards(yaml)
    assertEquals(problems.length > 0, true, `must catch unsharded form: ${command}`)
  }

  const badFlagCommands = [
    "deno task --cwd pages verify --static --e2e-shard=junk",
    "deno task --cwd pages verify --static --e2e-shard=1/2",
    "deno task --cwd pages verify --only=ui --e2e-shard=1/2",
    "deno task --cwd pages verify --only=e2e --e2e-shard=junk",
  ]
  for (const command of badFlagCommands) {
    const yaml = `
steps:
  verify-e2e-1:
    commands:
      - deno task --cwd pages verify --only=e2e --e2e-shard=1/1
  bad:
    commands:
      - ${command}
`
    const problems = auditPipelineShards(yaml)
    assertEquals(problems.length > 0, true, `must reject bad flag: ${command}`)
  }
})

/** Run `pages/verify.ts` with `args` and return its exit code and combined output. */
async function runVerify(args: readonly string[]): Promise<{ code: number; output: string }> {
  const pagesDirectory = new URL("../", import.meta.url)
  const { code, stdout, stderr } = await new Deno.Command(Deno.execPath(), {
    args: ["run", "--no-prompt", "--frozen", "-A", "verify.ts", ...args],
    cwd: pagesDirectory,
    stdout: "piped",
    stderr: "piped",
  }).output()
  const decoder = new TextDecoder()
  return { code, output: `${decoder.decode(stdout)}\n${decoder.decode(stderr)}` }
}

Deno.test("verify.ts refuses bad, misplaced and empty --e2e-shard flags without printing SHARDED (#1781)", async () => {
  const cases = [
    {
      args: ["--static", "--e2e-shard=junk"],
      expected: "--e2e-shard names a shard such as 2/4",
    },
    {
      args: ["--static", "--e2e-shard=1/4"],
      expected: "--e2e-shard is passed only to a run with the e2e block",
    },
    {
      args: ["--only=e2e", "--e2e-shard=5/4"],
      expected: "--e2e-shard names a shard such as 2/4",
    },
    {
      args: ["--only=ui", "--e2e-shard=1/4"],
      expected: "--e2e-shard is passed only to a run with the e2e block",
    },
    {
      args: ["--except=e2e", "--e2e-shard=1/4"],
      expected: "--e2e-shard is passed only to a run with the e2e block",
    },
    {
      args: ["--only=e2e", "--e2e-shard=9999/9999"],
      expected: "e2e shard 9999/9999 has none of",
    },
  ]

  const results = await Promise.all(cases.map(async (item) => ({
    ...item,
    ...(await runVerify(item.args)),
  })))

  for (const result of results) {
    assertEquals(result.code !== 0, true, `${result.args.join(" ")} must exit non-zero`)
    assertStringIncludes(result.output, result.expected, result.args.join(" "))
    assertEquals(
      result.output.includes("SHARDED:"),
      false,
      `${result.args.join(" ")} must not print SHARDED:\n${result.output}`,
    )
  }
})
