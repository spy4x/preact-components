import { expect } from "@std/expect"
import { parse } from "@std/yaml"

const workflow = parse(
  await Deno.readTextFile(new URL("../../.woodpecker/woodpecker.yml", import.meta.url)),
) as {
  steps: { secrets: { commands: string[] } }
}

// Run the step with Woodpecker's escaped dollars expanded. Record what the scanner sees.
const script = `
git() {
  case "$*" in
    "rev-parse --is-shallow-repository") echo false ;;
    "rev-parse --absolute-git-dir") echo "$PWD/.git" ;;
    fetch*) ;;
    "merge-base refs/remotes/origin/topic HEAD") echo abc123 ;;
    *) echo "Unexpected git call: $*" >&2; return 2 ;;
  esac
}
gitleaks() {
  shopt -s nullglob dotglob
  files=(*)
  printf '%s\\n' "$PWD" "\${#files[@]}" "\${GIT_DIR-}" "$@" > "$CHECKOUT/scan"
  return "$STATUS"
}
${workflow.steps.secrets.commands.join("\n").replaceAll("$$", "$")}
`

for (const status of [0, 1]) {
  Deno.test(`woodpecker.yml scans the full PR outside the checkout and returns Gitleaks status ${status}`, async () => {
    const checkout = await Deno.makeTempDir()
    try {
      const { code, stderr } = await new Deno.Command("bash", {
        cwd: checkout,
        args: ["-c", script],
        clearEnv: true,
        env: { CHECKOUT: checkout, CI_COMMIT_TARGET_BRANCH: "topic", STATUS: String(status) },
      }).output()
      expect(code, new TextDecoder().decode(stderr)).toBe(status)
      const [cwd, count, gitDir, mode, ...args] = (await Deno.readTextFile(`${checkout}/scan`))
        .trimEnd().split("\n")
      expect(`${cwd}/`.startsWith(`${checkout}/`), "Run Gitleaks outside the checkout").toBe(false)
      expect(count, "Run Gitleaks in an empty directory").toBe("0")
      expect(gitDir, "Scan the checkout's Git history").toBe(`${checkout}/.git`)
      expect(mode).toBe("git")
      expect(args, "Redact the full PR and ignore inline allowances").toEqual(
        expect.arrayContaining([
          "--log-opts=abc123..HEAD",
          "--redact",
          "--ignore-gitleaks-allow",
        ]),
      )
      await expect(Deno.stat(cwd), "Remove the scan directory on exit").rejects.toBeInstanceOf(
        Deno.errors.NotFound,
      )
    } finally {
      await Deno.remove(checkout, { recursive: true })
    }
  })
}
