import { expect } from "@std/expect"
import { PUBLISHED_PACKAGES } from "./private-names.ts"

Deno.test("release-bump writes every package config and stale doc example to disk", async () => {
  const root = await Deno.makeTempDir()
  try {
    const scripts = `${root}/infra/scripts`
    await Deno.mkdir(scripts, { recursive: true })
    for (
      const name of [
        "release-bump",
        "docs-claims",
        "private-names",
        "release-tag",
        "version-only",
        "workspace",
      ]
    ) {
      await Deno.copyFile(new URL(`./${name}.ts`, import.meta.url), `${scripts}/${name}.ts`)
    }
    const imports = Object.fromEntries(
      ["@std/jsonc", "@std/path", "@std/semver"].map((name) => [name, import.meta.resolve(name)]),
    )
    const workspace = PUBLISHED_PACKAGES.map((pkg) => `./${pkg}`)
    await Deno.writeTextFile(`${root}/deno.jsonc`, JSON.stringify({ workspace, imports }))
    for (const pkg of PUBLISHED_PACKAGES) {
      await Deno.mkdir(`${root}/${pkg}`)
      const config = { name: `@spy4x/preact-${pkg}`, version: "18.0.0" }
      await Deno.writeTextFile(`${root}/${pkg}/deno.json`, JSON.stringify(config, null, 2))
    }
    await Deno.mkdir(`${root}/docs`)
    const doc = `${root}/docs/usage.md`
    await Deno.writeTextFile(doc, "jsr:@spy4x/preact-theme@^18.x/lint")
    const { code, stderr } = await new Deno.Command(Deno.execPath(), {
      cwd: root,
      args: ["run", "--allow-read", "--allow-write=.", "infra/scripts/release-bump.ts", "19.2.0"],
    }).output()
    expect(code, new TextDecoder().decode(stderr)).toBe(0)
    for (const pkg of PUBLISHED_PACKAGES) {
      const config = JSON.parse(await Deno.readTextFile(`${root}/${pkg}/deno.json`))
      expect(config.version).toBe("19.2.0")
    }
    expect(await Deno.readTextFile(doc)).toBe("jsr:@spy4x/preact-theme@^19.2.0/lint")
  } finally {
    await Deno.remove(root, { recursive: true })
  }
})
