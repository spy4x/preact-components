import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  collectConventionalSubjects,
  plannedChangelog,
  readFragments,
  readGitSubjects,
  renderChangelog,
  validateFragments,
} from "./changelog.ts"
import { ROOT } from "./workspace.ts"

const TEST_ROOT = new URL("file:///repo/")

/** Builds an in-memory `ReadFiles` fake from directory entries and file contents. */
function fakeFiles(
  entries: Array<{ name: string; isFile: boolean }>,
  contents: Record<string, string>,
  readDirError?: Error,
) {
  return {
    readDir(_path: URL) {
      return {
        async *[Symbol.asyncIterator]() {
          if (readDirError) throw readDirError
          for (const entry of entries) yield entry
        },
      }
    },
    readTextFile(path: URL): Promise<string> {
      const key = path.pathname
      if (!(key in contents)) {
        return Promise.reject(new Deno.errors.NotFound(`missing ${key}`))
      }
      return Promise.resolve(contents[key])
    },
  }
}

describe("readFragments", () => {
  it("returns an empty map when changelog.d/ is missing", async () => {
    const files = fakeFiles([], {}, new Deno.errors.NotFound("no dir"))
    expect(await readFragments(TEST_ROOT, files)).toEqual(new Map())
  })

  it("reads valid note files in sorted order", async () => {
    const files = fakeFiles(
      [
        { name: "z-second.md", isFile: true },
        { name: "a-first.md", isFile: true },
      ],
      {
        "/repo/changelog.d/z-second.md": "- Second note.\n",
        "/repo/changelog.d/a-first.md": "- First note.\n",
      },
    )
    const fragments = await readFragments(TEST_ROOT, files)
    expect([...fragments.entries()]).toEqual([
      ["a-first.md", "- First note.\n"],
      ["z-second.md", "- Second note.\n"],
    ])
  })

  it("refuses uppercase filenames, non-md files, and non-file entries", async () => {
    for (
      const entry of [
        { name: "UPPER.md", isFile: true },
        { name: "foo.txt", isFile: true },
        { name: "sub", isFile: false },
        { name: "link.md", isFile: false },
        { name: "-bad.md", isFile: true },
      ]
    ) {
      const files = fakeFiles([entry], {
        [`/repo/changelog.d/${entry.name}`]: "- Valid note.\n",
      })
      await expect(readFragments(TEST_ROOT, files)).rejects.toThrow(
        `changelog.d/${entry.name} must be a regular file named like`,
      )
    }
  })

  it("propagates a missing file error while reading a listed note", async () => {
    const files = fakeFiles([{ name: "gone.md", isFile: true }], {})
    await expect(readFragments(TEST_ROOT, files)).rejects.toThrow(
      "missing /repo/changelog.d/gone.md",
    )
  })
})

describe("validateFragments", () => {
  it("returns notes in sorted filename order and preserves indented continuations", () => {
    const fragments = new Map([
      ["b-note.md", "- Second note.\n"],
      ["a-note.md", "- Breaking: rename `foo`.\n  Update callers to `bar` (#123).\n\n"],
    ])
    expect(validateFragments(fragments)).toEqual([
      "- Breaking: rename `foo`.\n  Update callers to `bar` (#123).",
      "- Second note.",
    ])
  })

  it("refuses empty, whitespace-only, non-bullet, bare-dash, and heading notes", () => {
    for (
      const [name, content] of [
        ["empty.md", ""],
        ["blank.md", "   \n\t\n"],
        ["no-bullet.md", "Plain sentence.\n"],
        ["leading-blank.md", "\n- Leading blank line.\n"],
        ["bare-dash.md", "-   \n"],
        ["heading.md", "- Note.\n\n## Subheading\n"],
        ["top-heading.md", "# Heading\n- Note.\n"],
      ]
    ) {
      expect(() => validateFragments(new Map([[name, content]]))).toThrow(
        `changelog.d/${name}`,
      )
    }
  })
})

describe("collectConventionalSubjects", () => {
  it("keeps conventional subjects with optional scope and bang, deduplicated in order", () => {
    expect(
      collectConventionalSubjects([
        "feat: add calendar",
        "Merge branch 'main'",
        "  fix(ui): trim focus ring  ",
        "feat!: drop legacy prop",
        "feat: add calendar",
        "Update README",
        "docs(guide)!: clarify tokens",
        "",
        "chore: bump deps",
      ]),
    ).toEqual([
      "feat: add calendar",
      "fix(ui): trim focus ring",
      "feat!: drop legacy prop",
      "docs(guide)!: clarify tokens",
      "chore: bump deps",
    ])
  })
})

describe("readGitSubjects", () => {
  it("reads commits after the latest reachable v* tag without merges", async () => {
    const calls: string[][] = []
    const subjects = await readGitSubjects(TEST_ROOT, (args) => {
      calls.push(args)
      if (args[0] === "tag") {
        return Promise.resolve({ code: 0, stdout: "v20.13.0\nv20.12.0\n", stderr: "" })
      }
      return Promise.resolve({ code: 0, stdout: "feat: one\nfix: two\n", stderr: "" })
    })
    expect(subjects).toEqual(["feat: one", "fix: two"])
    expect(calls).toEqual([
      ["tag", "--merged", "HEAD", "--list", "v*", "--sort=-v:refname"],
      ["log", "--no-merges", "--format=%s", "v20.13.0..HEAD"],
    ])
  })

  it("reads commits from HEAD when no v* tag exists", async () => {
    const calls: string[][] = []
    const subjects = await readGitSubjects(TEST_ROOT, (args) => {
      calls.push(args)
      if (args[0] === "tag") return Promise.resolve({ code: 0, stdout: "", stderr: "" })
      return Promise.resolve({ code: 0, stdout: "feat: initial\n", stderr: "" })
    })
    expect(subjects).toEqual(["feat: initial"])
    expect(calls).toEqual([
      ["tag", "--merged", "HEAD", "--list", "v*", "--sort=-v:refname"],
      ["log", "--no-merges", "--format=%s", "HEAD"],
    ])
  })

  it("throws with stderr when git tag or git log fails", async () => {
    await expect(
      readGitSubjects(
        TEST_ROOT,
        () => Promise.resolve({ code: 128, stdout: "", stderr: "not a repo\n" }),
      ),
    ).rejects.toThrow("not a repo")

    await expect(
      readGitSubjects(TEST_ROOT, (args) => {
        if (args[0] === "tag") return Promise.resolve({ code: 0, stdout: "v1.0.0\n", stderr: "" })
        return Promise.resolve({ code: 128, stdout: "", stderr: "bad revision\n" })
      }),
    ).rejects.toThrow("bad revision")
  })
})

describe("renderChangelog", () => {
  it("writes the header and both Notes and Changes sections for a first changelog", () => {
    const text = renderChangelog(
      "",
      "21.0.0",
      new Map([
        ["b.md", "- Second.\n"],
        ["a.md", "- First.\n"],
      ]),
      ["feat!: new api", "non-conventional", "fix: typo"],
    )
    expect(text).toBe(
      `# Changelog

Release notes per version. Only \`deno task release:bump\` writes this file: add a
\`changelog.d/<slug>.md\` file with "- " bullets when a commit subject is not enough, such as a
breaking change or upgrade step.

## 21.0.0

### Notes

- First.
- Second.

### Changes

- feat!: new api
- fix: typo
`,
    )
  })

  it("inserts a new version section before the first existing ## heading", () => {
    const existing = `# Changelog

Intro line.

## 20.13.0

### Changes

- fix: previous release
`
    const text = renderChangelog(existing, "20.14.0", new Map(), ["feat: added widget"])
    expect(text).toBe(
      `# Changelog

Intro line.

## 20.14.0

### Changes

- feat: added widget

## 20.13.0

### Changes

- fix: previous release
`,
    )
  })

  it("writes No notable changes when neither notes nor conventional subjects exist", () => {
    const text = renderChangelog("# Changelog\n", "20.13.1", new Map(), ["Merge pull request #1"])
    expect(text).toBe(
      `# Changelog

## 20.13.1

- No notable changes.
`,
    )
  })

  it("refuses a duplicate ## version heading without confusing longer versions", () => {
    const existing = "# Changelog\n\n## 20.13.0  \n\n- Old.\n"
    expect(() => renderChangelog(existing, "20.13.0", new Map(), [])).toThrow("20.13.0")
    expect(() =>
      renderChangelog("# Changelog\n\n## 20.13.0.1\n\n- Old.\n", "20.13.0", new Map(), [])
    ).not.toThrow()
  })
})

describe("plannedChangelog", () => {
  it("validates notes and duplicate versions before running git", async () => {
    let gitCalls = 0
    const badNote = fakeFiles(
      [{ name: "bad.md", isFile: true }],
      { "/repo/changelog.d/bad.md": "missing bullet" },
    )
    await expect(
      plannedChangelog("21.0.0", TEST_ROOT, {
        files: badNote,
        runGit: () => {
          gitCalls++
          return Promise.resolve({ code: 0, stdout: "", stderr: "" })
        },
      }),
    ).rejects.toThrow("changelog.d/bad.md")
    expect(gitCalls).toBe(0)

    const duplicate = fakeFiles(
      [],
      { "/repo/CHANGELOG.md": "# Changelog\n\n## 21.0.0\n" },
      new Deno.errors.NotFound("no dir"),
    )
    await expect(
      plannedChangelog("21.0.0", TEST_ROOT, {
        files: duplicate,
        runGit: () => {
          gitCalls++
          return Promise.resolve({ code: 0, stdout: "", stderr: "" })
        },
      }),
    ).rejects.toThrow("21.0.0")
    expect(gitCalls).toBe(0)
  })
})

Deno.test("changelog.d holds only valid note files when present", async () => {
  const fragments = await readFragments(ROOT)
  validateFragments(fragments)
})
