import { expect } from "@std/expect"

const SCRIPT = new URL("./pinned-deno.sh", import.meta.url).pathname
const PINNED = "2.9.7"
const HOST = "2.9.9"
const CHECKSUM = "c6527f24f4b16031d3ae4fa9f658d5f11534c8d84ce7dc8502420280919c3490"
const PIPELINE = [
  "steps:",
  "  check:",
  `    image: denoland/deno:${PINNED}@sha256:abc`,
  "  pages-build:",
  "    commands:",
  `      - echo "${CHECKSUM}  /woodpecker/deno.zip" | sha256sum -c -`,
  "",
].join("\n")

/** How the fake host `deno` behaves; see `inTree`. */
interface Fake {
  /** The version the fake host `deno --version` reports. */
  host: string
  /** The pipeline file's text; `undefined` writes none. */
  pipeline?: string
  /** Puts a fake pinned `deno` in the cache before the run. */
  cached?: boolean
  /**
   * Checksum subdirectory for the cached binary when `cached` is true.
   * Defaults to `CHECKSUM`; `null` places an unstamped binary directly under `<version>/`.
   */
  cachedChecksum?: string | null
  /** Makes the cache directory unwritable (`0o555`) before running the script. */
  readOnlyCache?: boolean
  /** Makes the fake `deno upgrade` fail with a single-line network error after writing partial bytes. */
  downloadFails?: boolean
  /** Makes the fake `deno upgrade` reject `--checksum` with Deno's multi-line mismatch error. */
  checksumFails?: boolean
  /** Output of the fake `uname -sm`; defaults to `"Linux x86_64"`. */
  platform?: string
}

/** A fake `deno` that logs each call, prefixed with `name`, to `log`. */
function fakeDeno(name: string, log: string, extra = "") {
  return `#!/usr/bin/env bash\necho "${name} $*" >> "${log}"\n${extra}exit 0\n`
}

/**
 * Builds a temp tree holding a copy of the script, a pipeline file, a fake host `deno` on PATH
 * and a cache folder, runs the script with `args` in it with a cleared environment, and returns
 * the exit code, stderr, every `deno` call logged and the tree's root. The real Deno never runs.
 */
async function inTree(fake: Fake, ...args: string[]) {
  const root = await Deno.makeTempDir()
  const versionCache = `${root}/cache/deno-pinned/${PINNED}`
  const cache = `${versionCache}/${CHECKSUM}`
  try {
    const log = `${root}/calls.log`
    await Deno.writeTextFile(log, "")
    await Deno.mkdir(`${root}/infra/scripts`, { recursive: true })
    await Deno.copyFile(SCRIPT, `${root}/infra/scripts/pinned-deno.sh`)
    await Deno.mkdir(`${root}/.woodpecker`)
    if (fake.pipeline !== undefined) {
      await Deno.writeTextFile(`${root}/.woodpecker/woodpecker.yml`, fake.pipeline)
    }
    const pinned = fakeDeno("pinned", log)
    const upgrade = fake.downloadFails
      ? '  out="${@: -1}"\n' +
        "  printf 'partial' > \"$out\"\n" +
        '  echo "network unreachable" >&2\n' +
        "  exit 1\n"
      : fake.checksumFails
      ? '  out="${@: -1}"\n' +
        '  if [[ " $* " == *" --checksum "* ]]; then\n' +
        "    printf 'partial' > \"$out\"\n" +
        "    printf 'error: Checksum verification failed.\\n  Expected: %s\\n  Actual:   %s\\n' " +
        `"${CHECKSUM}" "1111" >&2\n` +
        "    exit 1\n" +
        "  fi\n" +
        `  printf '%s' '${pinned}' > "$out"\n  chmod +x "$out"\n`
      : `  out="\${@: -1}"\n  printf '%s' '${pinned}' > "$out"\n  chmod +x "$out"\n`
    await Deno.mkdir(`${root}/bin`)
    await Deno.writeTextFile(
      `${root}/bin/uname`,
      `#!/usr/bin/env bash\necho "${fake.platform ?? "Linux x86_64"}"\n`,
    )
    await Deno.chmod(`${root}/bin/uname`, 0o755)
    await Deno.writeTextFile(
      `${root}/bin/deno`,
      fakeDeno(
        "host",
        log,
        `if [ "$1" = --version ]; then echo "deno ${fake.host} (stable, release)"; fi\n` +
          `if [ "$1" = upgrade ]; then\n${upgrade}fi\n`,
      ),
    )
    await Deno.chmod(`${root}/bin/deno`, 0o755)
    if (fake.cached) {
      const sub = fake.cachedChecksum === undefined ? CHECKSUM : fake.cachedChecksum
      const target = sub === null ? versionCache : `${versionCache}/${sub}`
      await Deno.mkdir(target, { recursive: true })
      await Deno.writeTextFile(`${target}/deno`, fakeDeno("pinned", log))
      await Deno.chmod(`${target}/deno`, 0o755)
    }
    if (fake.readOnlyCache) {
      await Deno.mkdir(cache, { recursive: true })
      await Deno.chmod(cache, 0o555)
    }
    const { code, stderr } = await new Deno.Command("bash", {
      args: [`${root}/infra/scripts/pinned-deno.sh`, ...args],
      clearEnv: true,
      env: { PATH: `${root}/bin:/usr/bin:/bin`, XDG_CACHE_HOME: `${root}/cache`, HOME: root },
      stderr: "piped",
    }).output()
    const cachedBinary = await Deno.readTextFile(`${cache}/deno`).catch(() => "")
    const cacheEntries: string[] = []
    try {
      for await (const entry of Deno.readDir(cache)) {
        cacheEntries.push(entry.name)
      }
    } catch {
      // Cache directory was never created.
    }
    cacheEntries.sort()
    const calls = (await Deno.readTextFile(log)).split("\n").filter(Boolean)
    return {
      code,
      stderr: new TextDecoder().decode(stderr),
      calls,
      cachedBinary,
      cacheEntries,
    }
  } finally {
    if (fake.readOnlyCache) {
      await Deno.chmod(cache, 0o755).catch(() => {})
    }
    await Deno.remove(root, { recursive: true })
  }
}

Deno.test("runs on the host deno, silently and without a download, when it is CI's version", async () => {
  const run = await inTree({ host: PINNED, pipeline: PIPELINE }, "deno", "probe")
  expect(run).toMatchObject({ code: 0, stderr: "", calls: ["host --version", "host probe"] })
})

Deno.test("runs the command plainly, without asking deno its version, when the pipeline names none", async () => {
  const run = await inTree({ host: HOST, pipeline: "steps: {}\n" }, "deno", "probe")
  expect(run).toMatchObject({ code: 0, stderr: "", calls: ["host probe"] })
})

Deno.test("puts the cached pinned deno first on PATH and names both versions", async () => {
  const run = await inTree({ host: HOST, pipeline: PIPELINE, cached: true }, "deno", "probe")
  expect(run.calls).toEqual(["host --version", "pinned probe"])
  expect(run.stderr).toContain(HOST)
  expect(run.stderr).toContain(PINNED)
  expect(run.code).toBe(0)
})

Deno.test("downloads CI's version once into the cache and runs the command on it", async () => {
  const run = await inTree({ host: HOST, pipeline: PIPELINE }, "deno", "probe")
  expect(run.calls).toHaveLength(3)
  const download =
    `^host upgrade --quiet --version ${PINNED} --checksum ${CHECKSUM} --output .*/deno-pinned/${PINNED}/${CHECKSUM}/deno\\.part\\.[A-Za-z0-9]{6}$`
  expect(run.calls[1]).toMatch(new RegExp(download))
  expect(run.calls[2]).toBe("pinned probe")
  expect(run.cachedBinary).toContain('echo "pinned')
  expect(run.cacheEntries).toEqual(["deno"])
  expect(run.code).toBe(0)
})

Deno.test("re-downloads into the checksum directory when an unstamped binary exists at the version path", async () => {
  const run = await inTree(
    { host: HOST, pipeline: PIPELINE, cached: true, cachedChecksum: null },
    "deno",
    "probe",
  )
  expect(run.calls).toHaveLength(3)
  expect(run.calls[1]).toContain(`--checksum ${CHECKSUM}`)
  expect(run.calls[2]).toBe("pinned probe")
  expect(run.cachedBinary).toContain('echo "pinned')
  expect(run.cacheEntries).toEqual(["deno"])
  expect(run.code).toBe(0)
})

Deno.test("re-downloads into the checksum directory when a cached binary is under another checksum", async () => {
  const run = await inTree(
    { host: HOST, pipeline: PIPELINE, cached: true, cachedChecksum: "0".repeat(64) },
    "deno",
    "probe",
  )
  expect(run.calls).toHaveLength(3)
  expect(run.calls[1]).toContain(`--checksum ${CHECKSUM}`)
  expect(run.calls[2]).toBe("pinned probe")
  expect(run.cachedBinary).toContain('echo "pinned')
  expect(run.cacheEntries).toEqual(["deno"])
  expect(run.code).toBe(0)
})

Deno.test("runs on the host deno and names the failure and both versions when the download fails", async () => {
  const run = await inTree({ host: HOST, pipeline: PIPELINE, downloadFails: true }, "deno", "probe")
  expect(run.calls.at(-1)).toBe("host probe")
  expect(run.stderr).toContain("network unreachable")
  expect(run.stderr).toContain(HOST)
  expect(run.stderr).toContain(PINNED)
  expect(run.cachedBinary).toBe("")
  expect(run.cacheEntries).toEqual([])
  expect(run.code).toBe(0)
})

Deno.test("refuses a download whose checksum differs and falls back to the host deno", async () => {
  const run = await inTree({ host: HOST, pipeline: PIPELINE, checksumFails: true }, "deno", "probe")
  expect(run.calls.at(-1)).toBe("host probe")
  expect(run.stderr).toContain("error: Checksum verification failed.")
  expect(run.stderr).toContain(HOST)
  expect(run.stderr).toContain(PINNED)
  expect(run.cachedBinary).toBe("")
  expect(run.cacheEntries).toEqual([])
  expect(run.code).toBe(0)
})

Deno.test("falls back to the host deno when the cache directory is unwritable", async () => {
  const run = await inTree({ host: HOST, pipeline: PIPELINE, readOnlyCache: true }, "deno", "probe")
  expect(run.calls).toEqual(["host --version", "host probe"])
  expect(run.stderr).toContain(HOST)
  expect(run.stderr).toContain(PINNED)
  expect(run.cachedBinary).toBe("")
  expect(run.code).toBe(0)
})

Deno.test("refuses to download when the pipeline has no checksum for /woodpecker/deno.zip", async () => {
  const pipeline = `steps:\n  check:\n    image: denoland/deno:${PINNED}@sha256:abc\n`
  const run = await inTree({ host: HOST, pipeline }, "deno", "probe")
  expect(run.calls).toEqual(["host --version", "host probe"])
  expect(run.stderr).toContain("checksum")
  expect(run.stderr).toContain(HOST)
  expect(run.stderr).toContain(PINNED)
  expect(run.cachedBinary).toBe("")
  expect(run.code).toBe(0)
})

Deno.test("refuses an unverified cached binary when the pipeline has no checksum", async () => {
  const pipeline = `steps:\n  check:\n    image: denoland/deno:${PINNED}@sha256:abc\n`
  const run = await inTree({ host: HOST, pipeline, cached: true }, "deno", "probe")
  expect(run.calls).toEqual(["host --version", "host probe"])
  expect(run.stderr).toContain("checksum")
  expect(run.stderr).toContain(HOST)
  expect(run.stderr).toContain(PINNED)
  expect(run.code).toBe(0)
})

Deno.test("refuses a 65-hex checksum prefix for /woodpecker/deno.zip", async () => {
  const pipeline = PIPELINE.replace(CHECKSUM, `a${CHECKSUM}`)
  const run = await inTree({ host: HOST, pipeline }, "deno", "probe")
  expect(run.calls).toEqual(["host --version", "host probe"])
  expect(run.stderr).toContain("checksum")
  expect(run.cachedBinary).toBe("")
  expect(run.code).toBe(0)
})

Deno.test("refuses a 65-hex uppercase checksum prefix for /woodpecker/deno.zip", async () => {
  const pipeline = PIPELINE.replace(CHECKSUM, `A${CHECKSUM}`)
  const run = await inTree({ host: HOST, pipeline }, "deno", "probe")
  expect(run.calls).toEqual(["host --version", "host probe"])
  expect(run.stderr).toContain("checksum")
  expect(run.cachedBinary).toBe("")
  expect(run.code).toBe(0)
})

Deno.test("extracts only the first valid 64-hex checksum on a line or at start of line", async () => {
  const other = "1".repeat(64)
  const twoOnLine = PIPELINE.replace(
    `"${CHECKSUM}  /woodpecker/deno.zip"`,
    `"${CHECKSUM}  /woodpecker/deno.zip" "${other}  /woodpecker/deno.zip"`,
  )
  const runOne = await inTree({ host: HOST, pipeline: twoOnLine }, "deno", "probe")
  expect(runOne.calls[1]).toContain(`--checksum ${CHECKSUM} --output `)
  expect(runOne.cachedBinary).toContain('echo "pinned')
  expect(runOne.cacheEntries).toEqual(["deno"])
  expect(runOne.code).toBe(0)

  const startOfLine = [
    "steps:",
    "  check:",
    `    image: denoland/deno:${PINNED}@sha256:abc`,
    `${CHECKSUM}  /woodpecker/deno.zip`,
    "",
  ].join("\n")
  const runStart = await inTree({ host: HOST, pipeline: startOfLine }, "deno", "probe")
  expect(runStart.calls[1]).toContain(`--checksum ${CHECKSUM} --output `)
  expect(runStart.cachedBinary).toContain('echo "pinned')
  expect(runStart.cacheEntries).toEqual(["deno"])
  expect(runStart.code).toBe(0)
})

Deno.test("refuses to download with the Linux x86_64 checksum on another platform", async () => {
  const run = await inTree(
    { host: HOST, pipeline: PIPELINE, platform: "Darwin arm64" },
    "deno",
    "probe",
  )
  expect(run.calls).toEqual(["host --version", "host probe"])
  expect(run.stderr).toContain("Darwin arm64")
  expect(run.stderr).toContain(HOST)
  expect(run.stderr).toContain(PINNED)
  expect(run.cachedBinary).toBe("")
  expect(run.code).toBe(0)
})

Deno.test("passes the command's non-zero exit code through", async () => {
  const run = await inTree({ host: HOST, pipeline: PIPELINE, cached: true }, "bash", "-c", "exit 5")
  expect(run.code).toBe(5)
})
