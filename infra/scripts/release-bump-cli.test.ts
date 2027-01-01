import { expect } from "@std/expect"
import { dirname } from "@std/path"
import { CATALOGUED } from "./export-lists.ts"
import { PUBLISHED_PACKAGES } from "./private-names.ts"

const DOC = "docs/usage.md"

const FAKE_GIT = [
  "#!/usr/bin/env bash",
  'if [ -n "${FAKE_GIT_DEPTH:-}" ]; then exit 2; fi',
  "export FAKE_GIT_DEPTH=1",
  'if [ "$#" -eq 6 ] && [ "$1" = "tag" ] && [ "$2" = "--merged" ] && [ "$3" = "HEAD" ] &&',
  '  [ "$4" = "--list" ] && [ "$5" = "v*" ] && [ "$6" = "--sort=-v:refname" ]; then',
  '  printf "%s" "${FAKE_GIT_TAGS:-}"',
  "  exit 0",
  "fi",
  'if [ "$#" -eq 4 ] && [ "$1" = "log" ] && [ "$2" = "--no-merges" ] && [ "$3" = "--format=%s" ] &&',
  '  [ "$4" = "${FAKE_GIT_RANGE:-v18.0.0..HEAD}" ]; then',
  '  printf "%s" "${FAKE_GIT_LOG:-}"',
  "  exit 0",
  "fi",
  'printf "unexpected git args: %s\\n" "$*" >&2',
  "exit 1",
  "",
].join("\n")

/** Overrides for the fake `git` script's responses. */
interface FakeGit {
  tags?: string
  range?: string
  log?: string
}

/** Source of a package whose one export carries `summary` as its JSDoc. */
const source = (summary: string) => `/** ${summary} */\nexport function clamp(): void {}\n`

/** A package README whose component list holds `lines`, after a doc example of version `example`. */
const readme = (example: string, lines: string) =>
  `jsr:@spy4x/preact-theme@^${example}/lint\n\n## Components\n\n` +
  `<!-- generated:components:start -->\n\n${lines}<!-- generated:components:end -->\n\nAfter.\n`

/** Runs `use` in a temporary workspace that holds the real scripts and one small export a package. */
async function inWorkspace(use: (root: string) => Promise<void>): Promise<void> {
  const dir = await Deno.makeTempDir()
  const root = `${dir}/repo`
  const bin = `${dir}/bin`
  try {
    await Deno.mkdir(bin)
    await Deno.writeTextFile(`${bin}/git`, FAKE_GIT)
    await Deno.chmod(`${bin}/git`, 0o755)
    for (const dir of [...PUBLISHED_PACKAGES, "infra/scripts", "docs", "llms"]) {
      await Deno.mkdir(`${root}/${dir}`, { recursive: true })
    }
    for (
      const path of [
        "infra/scripts/release-bump.ts",
        "infra/scripts/changelog.ts",
        "infra/scripts/docs-claims.ts",
        "infra/scripts/private-names.ts",
        "infra/scripts/release-tag.ts",
        "infra/scripts/workspace.ts",
        "infra/scripts/llms-txt.ts",
        "infra/scripts/llms-join.ts",
        "infra/scripts/export-lists.ts",
        "ui-guide/component-kind.ts",
        "ui-guide/registry-ids.ts",
      ]
    ) {
      await Deno.copyFile(new URL(`../../${path}`, import.meta.url), `${root}/${path}`)
    }
    const imports = Object.fromEntries(
      ["@std/jsonc", "@std/path", "@std/semver"].map((name) => [name, import.meta.resolve(name)]),
    )
    const workspace = PUBLISHED_PACKAGES.map((pkg) => `./${pkg}`)
    await Deno.writeTextFile(
      `${root}/deno.jsonc`,
      JSON.stringify({ workspace, imports, lock: false }),
    )
    for (const pkg of PUBLISHED_PACKAGES) {
      const config = { name: `@spy4x/preact-${pkg}`, version: "18.0.0", exports: "./mod.ts" }
      await Deno.writeTextFile(`${root}/${pkg}/deno.json`, JSON.stringify(config, null, 2))
      await Deno.writeTextFile(`${root}/${pkg}/mod.ts`, source("Keeps a value in range."))
    }
    for (const pkg of CATALOGUED) {
      await Deno.writeTextFile(`${root}/${pkg}/README.md`, readme("18.x", ""))
    }
    await Deno.writeTextFile(`${root}/${DOC}`, "jsr:@spy4x/preact-theme@^18.x/lint")
    await Deno.writeTextFile(`${root}/llms/cn.txt`, "old\thelper\t@spy4x/preact-cn\tOld.\n")
    await Deno.writeTextFile(`${root}/llms/gone.txt`, "gone\thelper\t@spy4x/preact-gone\tGone.\n")
    await use(root)
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

/** Runs one of the workspace's scripts; `args` starts with its extra permissions, then its path. */
async function run(
  root: string,
  args: string[],
  git: FakeGit = {},
): Promise<{ code: number; stderr: string }> {
  const home = dirname(root)
  const denoDir = Deno.env.get("DENO_DIR") ??
    (Deno.env.get("XDG_CACHE_HOME") !== undefined
      ? `${Deno.env.get("XDG_CACHE_HOME")}/deno`
      : Deno.env.get("HOME") !== undefined
      ? `${Deno.env.get("HOME")}/.cache/deno`
      : undefined)
  const { code, stderr } = await new Deno.Command(Deno.execPath(), {
    cwd: root,
    args: ["run", "--no-prompt", "--allow-read", "--allow-run=deno,git", ...args],
    clearEnv: true,
    env: {
      PATH: `${home}/bin:${dirname(Deno.execPath())}:/usr/bin:/bin`,
      HOME: home,
      ...(denoDir !== undefined ? { DENO_DIR: denoDir } : {}),
      FAKE_GIT_TAGS: git.tags ?? "v18.0.0\n",
      FAKE_GIT_RANGE: git.range ?? "v18.0.0..HEAD",
      FAKE_GIT_LOG: git.log ?? "",
    },
  }).output()
  return { code, stderr: new TextDecoder().decode(stderr) }
}

const bump = (root: string, version: string, git: FakeGit = {}) =>
  run(root, ["--allow-write=.", "infra/scripts/release-bump.ts", version], git)

/** Every file under `directory`, keyed by path, with its text. */
async function readTree(directory: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {}
  for await (const { name, isDirectory } of Deno.readDir(directory)) {
    const path = `${directory}/${name}`
    if (isDirectory) Object.assign(files, await readTree(path))
    else files[path] = await Deno.readTextFile(path)
  }
  return files
}

Deno.test("release-bump writes every package config, stale doc example and llms file", async () => {
  await inWorkspace(async (root) => {
    const { code, stderr } = await bump(root, "19.2.0")
    expect(code, stderr).toBe(0)
    for (const pkg of PUBLISHED_PACKAGES) {
      const config = JSON.parse(await Deno.readTextFile(`${root}/${pkg}/deno.json`))
      expect(config.version).toBe("19.2.0")
    }
    expect(await Deno.readTextFile(`${root}/${DOC}`)).toBe("jsr:@spy4x/preact-theme@^19.2.0/lint")
    const llms = Object.fromEntries(PUBLISHED_PACKAGES.map((pkg) => [
      `${root}/llms/${pkg}.txt`,
      `clamp\thelper\t@spy4x/preact-${pkg}\tKeeps a value in range.\n`,
    ]))
    // `gone.txt`, of a package no longer published, is deleted.
    expect(await readTree(`${root}/llms`)).toEqual(llms)
  })
})

Deno.test("release-bump adds missing components to a README whose doc example it also bumps", async () => {
  await inWorkspace(async (root) => {
    const widgets = ["Alpha", "Widget", "Zeta"].map((name) =>
      `/** Draws ${name}. */\nexport function ${name}(): null {\n  return null\n}\n`
    )
    await Deno.writeTextFile(`${root}/ui/mod.ts`, widgets.join("\n"))
    await Deno.writeTextFile(`${root}/ui/README.md`, readme("18.x", "- `Widget`: `value`\n\n"))
    const { code, stderr } = await bump(root, "19.2.0")
    expect(code, stderr).toBe(0)
    expect(await Deno.readTextFile(`${root}/ui/README.md`)).toBe(
      readme("19.2.0", "- `Alpha`: Draws Alpha.\n- `Widget`: `value`\n- `Zeta`: Draws Zeta.\n\n"),
    )
    expect(await Deno.readTextFile(`${root}/map/README.md`)).toBe(readme("19.2.0", ""))
  })
})

Deno.test("release-bump adds a missing component on a minor release, which bumps no doc", async () => {
  await inWorkspace(async (root) => {
    await Deno.writeTextFile(
      `${root}/ui/mod.ts`,
      `/** Draws Alpha. */\nexport function Alpha(): null {\n  return null\n}\n`,
    )
    const { code, stderr } = await bump(root, "18.1.0")
    expect(code, stderr).toBe(0)
    expect(await Deno.readTextFile(`${root}/ui/README.md`)).toBe(
      readme("18.x", "- `Alpha`: Draws Alpha.\n\n"),
    )
  })
})

Deno.test("release-bump writes nothing when a README has no component markers", async () => {
  await inWorkspace(async (root) => {
    await Deno.writeTextFile(`${root}/map/README.md`, "## Components\n")
    const before = await readTree(root)
    const { code, stderr } = await bump(root, "19.2.0")
    expect(await readTree(root)).toEqual(before)
    expect(stderr).toContain("map/README.md needs exactly one")
    expect(code).toBe(1)
  })
})

Deno.test("release-bump writes nothing when an export has no summary", async () => {
  await inWorkspace(async (root) => {
    await Deno.writeTextFile(`${root}/ui/mod.ts`, source(""))
    const before = await readTree(root)
    const { code, stderr } = await bump(root, "19.2.0")
    expect(await readTree(root)).toEqual(before)
    expect(stderr).toContain("@spy4x/preact-ui: clamp (empty summary)")
    expect(code).toBe(1)
  })
})

Deno.test("release-bump refuses a bad version before it builds the llms files", async () => {
  await inWorkspace(async (root) => {
    // The blank summary would be the reported reason if the llms files were built first.
    await Deno.writeTextFile(`${root}/ui/mod.ts`, source(""))
    await Deno.mkdir(`${root}/changelog.d`)
    await Deno.writeTextFile(`${root}/changelog.d/note.md`, "- Keep this note.\n")
    const before = await readTree(root)
    for (const [version, reason] of [["19.2", "not a plain X.Y.Z"], ["18.0.0", "not greater"]]) {
      const { code, stderr } = await bump(root, version)
      expect(stderr).toContain(reason)
      expect(code).toBe(1)
    }
    expect(await readTree(root)).toEqual(before)
  })
})

Deno.test("release-bump writes CHANGELOG.md from notes and commits since the last tag, deleting notes", async () => {
  await inWorkspace(async (root) => {
    await Deno.mkdir(`${root}/changelog.d`)
    await Deno.writeTextFile(`${root}/changelog.d/z-upgrade.md`, "- Run migration.\n")
    await Deno.writeTextFile(`${root}/changelog.d/a-break.md`, "- Breaking: rename prop.\n")

    const { code, stderr } = await bump(root, "19.2.0", {
      log: "fix: patch main\nfeat(ui): add side feature\nwip non-conventional commit\n",
    })
    expect(code, stderr).toBe(0)
    expect(await Deno.readTextFile(`${root}/CHANGELOG.md`)).toBe(
      `# Changelog

Release notes per version. Only \`deno task release:bump\` writes this file: add a
\`changelog.d/<slug>.md\` file with "- " bullets when a commit subject is not enough, such as a
breaking change or upgrade step.

## 19.2.0

### Notes

- Breaking: rename prop.
- Run migration.

### Changes

- fix: patch main
- feat(ui): add side feature
`,
    )
    expect(await readTree(`${root}/changelog.d`)).toEqual({})
  })
})

Deno.test("release-bump prepends a new section above an existing CHANGELOG.md release", async () => {
  await inWorkspace(async (root) => {
    const existing = `# Changelog

Intro.

## 19.2.0

### Changes

- feat: older release
`
    await Deno.writeTextFile(`${root}/CHANGELOG.md`, existing)

    const { code, stderr } = await bump(root, "19.2.1", { log: "fix: follow-up fix\n" })
    expect(code, stderr).toBe(0)
    expect(await Deno.readTextFile(`${root}/CHANGELOG.md`)).toBe(
      `# Changelog

Intro.

## 19.2.1

### Changes

- fix: follow-up fix

## 19.2.0

### Changes

- feat: older release
`,
    )
  })
})

Deno.test("release-bump refuses a malformed note before building llms files and keeps all files", async () => {
  await inWorkspace(async (root) => {
    await Deno.writeTextFile(`${root}/ui/mod.ts`, source(""))
    await Deno.mkdir(`${root}/changelog.d`)
    await Deno.writeTextFile(`${root}/changelog.d/bad.md`, "No bullet prefix.\n")
    const before = await readTree(root)

    const { code, stderr } = await bump(root, "19.2.0")
    expect(code).toBe(1)
    expect(stderr).toContain("changelog.d/bad.md")
    expect(await readTree(root)).toEqual(before)
  })
})

Deno.test("release-bump refuses a duplicate CHANGELOG.md version and changes no file", async () => {
  await inWorkspace(async (root) => {
    await Deno.writeTextFile(
      `${root}/CHANGELOG.md`,
      "# Changelog\n\n## 19.2.0\n\n- Already here.\n",
    )
    await Deno.mkdir(`${root}/changelog.d`)
    await Deno.writeTextFile(`${root}/changelog.d/note.md`, "- Keep me.\n")
    const before = await readTree(root)

    const { code, stderr } = await bump(root, "19.2.0")
    expect(code).toBe(1)
    expect(stderr).toContain("19.2.0")
    expect(await readTree(root)).toEqual(before)
  })
})

Deno.test("release-bump keeps changelog.d notes when llms generation fails", async () => {
  await inWorkspace(async (root) => {
    await Deno.writeTextFile(`${root}/ui/mod.ts`, source(""))
    await Deno.mkdir(`${root}/changelog.d`)
    await Deno.writeTextFile(`${root}/changelog.d/keep.md`, "- Keep me.\n")
    const before = await readTree(root)

    const { code, stderr } = await bump(root, "19.2.0")
    expect(code).toBe(1)
    expect(stderr).toContain("@spy4x/preact-ui: clamp (empty summary)")
    expect(await readTree(root)).toEqual(before)
  })
})

Deno.test("llms:check fails on a search that finds nothing and on an export with no summary", async () => {
  await inWorkspace(async (root) => {
    const missed = await run(root, ["infra/scripts/llms-txt.ts"])
    expect(missed.stderr).toContain(`"date picker" does not find DateRangePicker`)
    expect(missed.code).toBe(1)
    await Deno.writeTextFile(`${root}/ui/mod.ts`, source(""))
    const blank = await run(root, ["infra/scripts/llms-txt.ts"])
    expect(blank.stderr).toContain("@spy4x/preact-ui: clamp (empty summary)")
    expect(blank.code).toBe(1)
  })
})
