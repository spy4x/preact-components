import { expect } from "@std/expect"
import { parse } from "@std/yaml"

interface CiFiles {
  woodpecker: string
  wip: string
  nightlyCheck: string
  pages: string
  browser: string
}

interface WoodpeckerStep {
  image?: string
  commands?: string[]
}

interface WoodpeckerWorkflow {
  steps?: Record<string, WoodpeckerStep>
}

interface GitHubStep {
  uses?: string
  with?: Record<string, unknown>
}

interface GitHubJob {
  steps?: GitHubStep[]
}

interface GitHubWorkflow {
  jobs?: Record<string, GitHubJob>
}

interface VersionEntry {
  source: string
  version: string
  digest?: string
}

const WOODPECKER_IMAGE = /^denoland\/deno:(\d+\.\d+\.\d+)@(sha256:[0-9a-f]{64})$/
const DOWNLOAD_URL = /github\.com\/denoland\/deno\/releases\/download\/v?(\d+\.\d+\.\d+)\//g
const ZIP_CHECKSUM = /(?:^|[^0-9a-fA-F])([0-9a-f]{64})[ \t]+\/woodpecker\/deno\.zip/
const SETUP_DENO_VERSION = /^v?(\d+\.\d+\.\d+)$/

/** Extracts pinned Deno image and download versions from one Woodpecker workflow file. */
function readWoodpeckerVersions(
  file: string,
  raw: string,
  requireChecksum: boolean,
): VersionEntry[] {
  const workflow = parse(raw) as WoodpeckerWorkflow
  const entries: VersionEntry[] = []
  let pagesChecksum: string | undefined

  for (const [name, step] of Object.entries(workflow.steps ?? {})) {
    if (step.image?.startsWith("denoland/deno:")) {
      const match = WOODPECKER_IMAGE.exec(step.image)
      if (!match) {
        throw new Error(
          `${file} step ${name}: expected image denoland/deno:<X.Y.Z>@sha256:<64-hex>, got "${step.image}".`,
        )
      }
      entries.push({ source: `${file} step ${name}`, version: match[1], digest: match[2] })
    }
    for (const command of step.commands ?? []) {
      for (const match of command.matchAll(DOWNLOAD_URL)) {
        entries.push({ source: `${file} step ${name} download`, version: match[1] })
      }
      if (name === "pages-build" && pagesChecksum === undefined) {
        pagesChecksum = ZIP_CHECKSUM.exec(command)?.[1]
      }
    }
  }

  if (requireChecksum) {
    if (pagesChecksum === undefined) {
      throw new Error(
        `${file} step pages-build: missing a 64-hex SHA-256 checksum for /woodpecker/deno.zip ` +
          "(infra/scripts/pinned-deno.sh reads it to verify local downloads).",
      )
    }
    const firstChecksum = ZIP_CHECKSUM.exec(raw)?.[1]
    if (firstChecksum !== pagesChecksum) {
      throw new Error(
        `${file}: first SHA-256 checksum for /woodpecker/deno.zip (${firstChecksum ?? "none"}) ` +
          `does not match step pages-build (${pagesChecksum}); infra/scripts/pinned-deno.sh reads ` +
          "the first match in the file.",
      )
    }
  }
  return entries
}

/** Extracts `denoland/setup-deno` versions from one GitHub Actions workflow file. */
function readGitHubVersions(file: string, raw: string): VersionEntry[] {
  const workflow = parse(raw) as GitHubWorkflow
  const entries: VersionEntry[] = []

  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    for (const step of job.steps ?? []) {
      if (!step.uses?.startsWith("denoland/setup-deno")) continue
      const rawVersion = step.with?.["deno-version"]
      const match = typeof rawVersion === "string" ? SETUP_DENO_VERSION.exec(rawVersion) : null
      if (!match) {
        throw new Error(
          `${file} job ${jobName}: expected setup-deno deno-version like "v2.9.7", got "${
            String(rawVersion)
          }".`,
        )
      }
      entries.push({ source: `${file} job ${jobName}`, version: match[1] })
    }
  }
  return entries
}

/**
 * Checks that all five CI workflow files pin the same Deno version and image digest, and that
 * `woodpecker.yml`'s `pages-build` step carries the SHA-256 checksum `pinned-deno.sh` reads.
 */
function checkCiDenoVersions(files: CiFiles): { version: string; entries: VersionEntry[] } {
  const wp = readWoodpeckerVersions(".woodpecker/woodpecker.yml", files.woodpecker, true)
  const wip = readWoodpeckerVersions(".woodpecker/wip.yml", files.wip, false)
  const nightlyCheck = readWoodpeckerVersions(
    ".woodpecker/nightly-check.yml",
    files.nightlyCheck,
    false,
  )
  const pages = readGitHubVersions(".github/workflows/pages.yml", files.pages)
  const browser = readGitHubVersions(".github/workflows/browser.yml", files.browser)

  const wpImages = wp.filter((entry) => entry.digest !== undefined)
  const wpDownloads = wp.filter((entry) => entry.digest === undefined)
  if (wpImages.length < 5) {
    throw new Error(
      `.woodpecker/woodpecker.yml: expected at least 5 denoland/deno images, found ${wpImages.length}.`,
    )
  }
  if (wpDownloads.length < 1) {
    throw new Error(
      `.woodpecker/woodpecker.yml: expected at least 1 Deno release download URL, found ${wpDownloads.length}.`,
    )
  }
  if (wip.length < 1) {
    throw new Error(
      `.woodpecker/wip.yml: expected at least 1 denoland/deno image, found ${wip.length}.`,
    )
  }
  if (nightlyCheck.length < 1) {
    throw new Error(
      `.woodpecker/nightly-check.yml: expected at least 1 denoland/deno image, found ${nightlyCheck.length}.`,
    )
  }
  if (pages.length < 1) {
    throw new Error(
      `.github/workflows/pages.yml: expected at least 1 denoland/setup-deno step, found ${pages.length}.`,
    )
  }
  if (browser.length < 2) {
    throw new Error(
      `.github/workflows/browser.yml: expected at least 2 denoland/setup-deno steps, found ${browser.length}.`,
    )
  }

  const entries = [...wp, ...wip, ...nightlyCheck, ...pages, ...browser]
  const versions = [...new Set(entries.map((entry) => entry.version))]
  if (versions.length !== 1) {
    const detail = entries.map((entry) => `${entry.source}: ${entry.version}`).join(", ")
    throw new Error(
      `Deno versions differ across CI files (${versions.join(", ")}); update all five workflow ` +
        `files and the pages-build checksum together. Found: ${detail}.`,
    )
  }

  const imageEntries = entries.filter((entry) => entry.digest !== undefined)
  const digests = [...new Set(imageEntries.map((entry) => entry.digest))]
  if (digests.length !== 1) {
    const detail = imageEntries.map((entry) => `${entry.source}: ${entry.digest}`).join(", ")
    throw new Error(
      `denoland/deno image digests differ across Woodpecker files; update every image digest ` +
        `together. Found: ${detail}.`,
    )
  }

  return { version: versions[0], entries }
}

const read = (path: string) => Deno.readTextFile(new URL(`../../${path}`, import.meta.url))

const realFiles: CiFiles = {
  woodpecker: await read(".woodpecker/woodpecker.yml"),
  wip: await read(".woodpecker/wip.yml"),
  nightlyCheck: await read(".woodpecker/nightly-check.yml"),
  pages: await read(".github/workflows/pages.yml"),
  browser: await read(".github/workflows/browser.yml"),
}

const DIGEST = "sha256:fa335acdf6b72106eda2cb6a8cb5f4187e7630e357467489db4b2e7352d5e432"
const OTHER_DIGEST = "sha256:0000000000000000000000000000000000000000000000000000000000000000"
const SUM = "c6527f24f4b16031d3ae4fa9f658d5f11534c8d84ce7dc8502420280919c3490"

function syntheticFiles(overrides: Partial<CiFiles> = {}): CiFiles {
  return {
    woodpecker: [
      "steps:",
      "  check:",
      `    image: denoland/deno:2.9.7@${DIGEST}`,
      "  audit:",
      `    image: denoland/deno:2.9.7@${DIGEST}`,
      "  publish-dry:",
      `    image: denoland/deno:2.9.7@${DIGEST}`,
      "  pages-build:",
      "    commands:",
      "      - curl -o /woodpecker/deno.zip https://github.com/denoland/deno/releases/download/v2.9.7/deno-x86_64-unknown-linux-gnu.zip",
      `      - echo "${SUM}  /woodpecker/deno.zip" | sha256sum -c -`,
      "  notify-nightly:",
      `    image: denoland/deno:2.9.7@${DIGEST}`,
      "  publish:",
      `    image: denoland/deno:2.9.7@${DIGEST}`,
    ].join("\n"),
    wip: `steps:\n  check:\n    image: denoland/deno:2.9.7@${DIGEST}\n`,
    nightlyCheck: `steps:\n  check-nightly:\n    image: denoland/deno:2.9.7@${DIGEST}\n`,
    pages: [
      "jobs:",
      "  deploy:",
      "    steps:",
      "      - uses: denoland/setup-deno@22d081ff2d3a40755e97629de92e3bcbfa7cf2ed",
      "        with:",
      "          deno-version: v2.9.7",
    ].join("\n"),
    browser: [
      "jobs:",
      "  changes:",
      "    steps:",
      "      - uses: denoland/setup-deno@22d081ff2d3a40755e97629de92e3bcbfa7cf2ed",
      "        with:",
      "          deno-version: v2.9.7",
      "  verify:",
      "    steps:",
      "      - uses: denoland/setup-deno@22d081ff2d3a40755e97629de92e3bcbfa7cf2ed",
      "        with:",
      "          deno-version: v2.9.7",
    ].join("\n"),
    ...overrides,
  }
}

Deno.test("holds all eleven Deno pins equal across Woodpecker and GitHub workflows", () => {
  const result = checkCiDenoVersions(realFiles)
  expect(result.entries).toHaveLength(11)
})

Deno.test("fails when a Woodpecker image version differs", () => {
  const base = syntheticFiles()
  const woodpecker = base.woodpecker.replace(
    `denoland/deno:2.9.7@${DIGEST}`,
    `denoland/deno:2.9.8@${DIGEST}`,
  )
  expect(() => checkCiDenoVersions({ ...base, woodpecker })).toThrow(
    "Deno versions differ across CI files",
  )
})

Deno.test("fails when the pages-build download URL version differs", () => {
  const base = syntheticFiles()
  const woodpecker = base.woodpecker.replace("/download/v2.9.7/", "/download/v2.9.8/")
  expect(() => checkCiDenoVersions({ ...base, woodpecker })).toThrow(
    "Deno versions differ across CI files",
  )
})

Deno.test("fails when wip.yml pins a different Deno version", () => {
  const base = syntheticFiles()
  const wip = base.wip.replace("denoland/deno:2.9.7@", "denoland/deno:2.9.8@")
  expect(() => checkCiDenoVersions({ ...base, wip })).toThrow(
    "Deno versions differ across CI files",
  )
})

Deno.test("fails when nightly-check.yml pins a different Deno version", () => {
  const base = syntheticFiles()
  const nightlyCheck = base.nightlyCheck.replace("denoland/deno:2.9.7@", "denoland/deno:2.9.8@")
  expect(() => checkCiDenoVersions({ ...base, nightlyCheck })).toThrow(
    "Deno versions differ across CI files",
  )
})

Deno.test("fails when pages.yml pins a different deno-version", () => {
  const base = syntheticFiles()
  const pages = base.pages.replace("deno-version: v2.9.7", "deno-version: v2.9.8")
  expect(() => checkCiDenoVersions({ ...base, pages })).toThrow(
    "Deno versions differ across CI files",
  )
})

Deno.test("fails when browser.yml pins a different deno-version", () => {
  const base = syntheticFiles()
  const browser = base.browser.replace("deno-version: v2.9.7", "deno-version: v2.9.8")
  expect(() => checkCiDenoVersions({ ...base, browser })).toThrow(
    "Deno versions differ across CI files",
  )
})

Deno.test("fails when Woodpecker image digests differ", () => {
  const base = syntheticFiles()
  const wip = base.wip.replace(DIGEST, OTHER_DIGEST)
  expect(() => checkCiDenoVersions({ ...base, wip })).toThrow(
    "denoland/deno image digests differ across Woodpecker files",
  )
})

Deno.test("fails when pages-build lacks the /woodpecker/deno.zip checksum", () => {
  const base = syntheticFiles()
  const woodpecker = base.woodpecker.replace(
    `${SUM}  /woodpecker/deno.zip`,
    "/woodpecker/other.zip",
  )
  expect(() => checkCiDenoVersions({ ...base, woodpecker })).toThrow(
    "missing a 64-hex SHA-256 checksum for /woodpecker/deno.zip",
  )
})

Deno.test("fails when the pages-build checksum has more than 64 hex characters", () => {
  const base = syntheticFiles()
  const woodpecker = base.woodpecker.replace(
    `${SUM}  /woodpecker/deno.zip`,
    `a${SUM}  /woodpecker/deno.zip`,
  )
  expect(() => checkCiDenoVersions({ ...base, woodpecker })).toThrow(
    "missing a 64-hex SHA-256 checksum for /woodpecker/deno.zip",
  )
})

Deno.test("fails when an earlier /woodpecker/deno.zip checksum differs from pages-build", () => {
  const base = syntheticFiles()
  const other = "0".repeat(64)
  const woodpecker = base.woodpecker.replace(
    "  pages-build:",
    `  earlier:\n    commands:\n      - echo "${other}  /woodpecker/deno.zip"\n  pages-build:`,
  )
  expect(() => checkCiDenoVersions({ ...base, woodpecker })).toThrow(
    "does not match step pages-build",
  )
})
