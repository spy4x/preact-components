import { assertEquals, assertMatch } from "@std/assert"
import { argumentProblems } from "./verify-args.ts"

Deno.test(`argumentProblems accepts every known flag (#1923)`, () => {
  assertEquals(argumentProblems([]), [])
  assertEquals(
    argumentProblems([
      `--static`,
      `--only=ui`,
      `--except=ui,e2e`,
      `--e2e-shard=2/8`,
      `--component=tag-input`,
      `--grep=user-menu link`,
      `--repeat=20`,
      `--cpu-throttle=6`,
    ]),
    [],
  )
})

Deno.test(`argumentProblems names a misspelled flag (#1923)`, () => {
  const problems = argumentProblems([`--ony=ui`])
  assertEquals(problems.length, 1)
  assertMatch(problems[0], /unknown argument `--ony=ui`/)
})

Deno.test(`argumentProblems refuses a value flag written with a space (#1923)`, () => {
  assertEquals(argumentProblems([`--component`, `tag-input`]), [
    "`--component` needs a value after `=`, as in `--component=…`",
    "`tag-input` is not an argument: write `--component=tag-input` instead",
  ])
})

Deno.test(`argumentProblems refuses a value on a switch and a stray word (#1923)`, () => {
  assertEquals(argumentProblems([`--static=yes`]), ["`--static` takes no value: `--static=yes`"])
  assertMatch(argumentProblems([`ui`])[0], /unknown argument `ui`/)
})
