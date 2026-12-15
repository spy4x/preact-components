/**
 * Refuses an argument `verify.ts` does not know (#1923), so a typo such as `--ony=ui`, or
 * `--component tag-input` with a space in place of `=`, stops the run instead of silently starting
 * the full suite.
 *
 * @module
 */

/** The flags that take no value. */
const SWITCHES = [`--static`]

/** The flags that take a value, always written as `--name=value`. */
const VALUE_FLAGS = [
  `--only`,
  `--except`,
  `--e2e-shard`,
  `--component`,
  `--grep`,
  `--repeat`,
  `--cpu-throttle`,
]

/**
 * One line per argument `verify.ts` would otherwise ignore.
 *
 * @param args The command-line arguments, as in `Deno.args`.
 * @returns The problems, empty when every argument is known.
 */
export function argumentProblems(args: readonly string[]): string[] {
  const known = [...SWITCHES, ...VALUE_FLAGS.map((flag) => `${flag}=<value>`)].join(`, `)
  return args.flatMap((arg, index) => {
    if (SWITCHES.includes(arg)) return []
    const name = arg.split(`=`)[0]
    if (VALUE_FLAGS.includes(name)) {
      return arg.includes(`=`) ? [] : [`\`${arg}\` needs a value after \`=\`, as in \`${arg}=…\``]
    }
    if (SWITCHES.includes(name)) return [`\`${name}\` takes no value: \`${arg}\``]
    if (VALUE_FLAGS.includes(args[index - 1])) {
      return [`\`${arg}\` is not an argument: write \`${args[index - 1]}=${arg}\` instead`]
    }
    return [`unknown argument \`${arg}\` (known: ${known})`]
  })
}
