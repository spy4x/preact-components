import { assertEquals, assertStringIncludes } from "@std/assert"
import {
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
