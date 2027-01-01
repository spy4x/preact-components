# Publishing

Every package in this repository is published to JSR at the same version, every time, together.
The owner decided this on 2026-09-25
([issue #230](https://github.com/spy4x/preact-components/issues/230), option A).

## Why one version for every package

`deno publish` writes a sibling import as a caret range. For example, when publishing version
`20.0.0`, it writes the `system` import of `@spy4x/preact-cn` as `jsr:@spy4x/preact-cn@^20.0.0`.
That range accepts stable versions from `20.0.0` up to but excluding `21.0.0`.
If the packages were published at different versions, a consumer's lockfile
could combine a `ui` with a `cn` that nobody tested together.

Publishing every package at one version, every time, removes that gap: a caret range on the current
version always resolves to the set published with it. The rule is a publishing discipline, not
something a check enforces, so the steps below are the whole mechanism.

## Why preact, signals and ts-libs are published as ranges

`deno publish` rewrites a bare import to the value the root `deno.jsonc` import map gives it:
`preact` in a source file becomes whatever `"preact"` maps to, in the import, in the JSX pragma it
adds to every `.tsx` file, and in the dependency list JSR records. An app must load one copy of
`preact` and one of `@preact/signals`, so those two, `preact/` and `@preact/signals-core` map to
caret ranges (`npm:preact@^10.29.8`, `npm:@preact/signals@^2.5.1`), and an app on any later
compatible version resolves the library's imports to its own copy (#370). The `spy4x/ts-libs`
packages (`@spy4x/platform`, `@spy4x/time`, `@spy4x/validation`, `@spy4x/search`,
`@spy4x/server`) are caret ranges for the same reason, and so an additive ts-libs type change needs
no release here before an app can take it (#841). Every other dependency stays an exact pin,
published exactly. To see the imports a publish will write, read the debug log of a dry run:

```bash
DENO_LOG=debug deno publish --dry-run 2>&1 | grep -o 'Unfurled specifier: .*' |
  sed 's/ from .* -> / -> /' | sort -u
```

A JSR version cannot be changed or deleted after it is published. Anything wrong in a published
file stays wrong in that version for good.

## Which number to bump

Since 1.0.0 (owner decision, 2026-09-30) the version follows semantic versioning: a change that can
break an app that uses the packages — a removed or renamed export, a prop or type that no longer
accepts what it did, a changed default — bumps the major number; a new export or prop bumps the
minor; a fix alone bumps the patch. The whole set takes the largest bump any of its packages needs.

## Scheduled releases

The next batch can start three hours after the last tagged commit's timestamp. The scheduler
skips commits that touch only paths in `batch.ignore` in `.ringmaster/release.json`. Of the
remaining commits since that tag, a breaking change requests a major bump, `feat` a minor bump,
and `fix` or `perf` a patch. The largest bump wins. If no commit requests a bump, there is no
scheduled release.

If a release pull request is already open, the scheduler follows it for the same version or
waits for it to close for a different version.

## Steps

The background lead releases from the recipe in `.ringmaster/release.json`,
without a model run: it takes the next version after the latest of the first `jsr` package on
JSR, runs `bump` with it and opens the bump pull request (step 1), runs `checks` on the
merged commit (steps 2 and 3, with the names file filled in for `{privateNames}`), pushes the
`tag` (step 4) and waits until JSR shows the version for every package in `jsr`. A change to these
steps changes the recipe in the same pull request. By hand, the steps are:

1. In one pull request, set the new version in every published package's `deno.json` and merge
   it. The task writes it into each package in `PUBLISHED_PACKAGES`
   (`infra/scripts/private-names.ts`), and refuses a version that is not a plain `X.Y.Z` or not
   greater than the current one. On a major release it also sets the new version in every doc
   example that names an older major of a published package, the ones `docs-claims.test.ts`
   checks. This includes `N.x` and `X.Y.Z-rc.1` style prereleases in package examples. Review the root
   README's publication status, version mentions in prose and links by hand. The task leaves
   those alone unless they contain a package specifier. The task also adds new components to the
   package READMEs ([`maintaining.md`](./maintaining.md#component-lists-in-the-readmes)), rewrites
   `llms/<package>.txt` ([`maintaining.md`](./maintaining.md#generated-llms-files)), and adds the
   new `## <version>` section to `CHANGELOG.md` from conventional commit subjects since the last
   reachable `v*` tag and any `changelog.d/<slug>.md` notes; commit those files with the bump. Add
   a `changelog.d/<slug>.md` file (lowercase letters, digits and hyphens, not starting with a
   hyphen; starting with "- " bullets and containing no `#` heading) only when a commit subject is
   not enough, such as a breaking change or upgrade step. Other pull requests leave `CHANGELOG.md`
   alone. The task deletes the notes it used
   last, after writing every file. It writes and deletes nothing when it refuses the version, a
   note file is malformed, `CHANGELOG.md` already has a `## <version>` section, git fails, an
   export has no usable summary, or a README's list markers are wrong. If it is interrupted while
   writing, a rerun can refuse the version as not greater: run
   `git checkout . && git clean -f llms/ CHANGELOG.md` first. `pages/` has
   no `name` and is never published. The second command
   lists the versions the packages declare, and must print exactly one line:

   ```bash
   deno task release:bump 16.7.0
   grep -h '"version"' */deno.json | sort -u
   ```

2. Check out that merge on `main`, clean, and run the rest from the repository root.
   `publish:dry` refuses a tree with uncommitted changes. Both checks must exit 0:

   ```bash
   deno task check
   deno task publish:dry
   ```

3. Search the published files for private application names, with the names file kept outside
   this repository — [`pre-publish-checks.md`](./pre-publish-checks.md) says how. The script
   narrows the candidates; it does not decide. Read every match it prints: fix each one that names
   a private application, and publish only when every match left is a word that merely shares a
   name, such as a unit or an abbreviation:

   ```bash
   deno task private-names /path/to/names.txt
   ```

4. Tag that commit `v<version>` and push the tag. The push starts two builds:

   - GitHub Actions (`.github/workflows/browser.yml`) runs all ten browser parts and every spec on
     the tagged commit.
   - Woodpecker's tag build (`.woodpecker/woodpecker.yml`) runs `check` and `publish:dry` again,
     and checks that the commit is on `main`. Its `full-run` step
     (`infra/scripts/release-full-run.ts`) then waits up to 90 minutes for that GitHub run and
     fails unless the newest run of this tag and commit succeeded. Only then does `publish` refuse
     a tag that is not `v` plus the version every package declares
     (`infra/scripts/release-tag.ts`), and run `deno publish` with the `JSR_TOKEN` secret, which
     publishes every named workspace member at once.

   ```bash
   git tag v1.0.0 && git push origin v1.0.0
   ```

If a step before the tag fails, fix the cause in a pull request and start again from
step 2; the version is not taken until it is published. Never publish a
subset of the packages: a package published alone at a new version breaks the rule above.

## Hotfix

For an urgent fix, follow the steps above by hand without waiting for the next batch. First check
for an open bump pull request. Reuse it for the same version or wait for it to close before
opening another. Title a new one `chore: release <version>` or `[WIP] chore: release <version>`
so the scheduler recognizes it.

The same checks apply. Once the version bump is on `main` and steps 2 and 3 pass, run:

```bash
git tag v<version> <commit> && git push origin v<version>
```

## Rollback

A version on JSR stays there. To remove the wait for the browser run, revert the change that added
the `full-run` step through a reviewed pull request. Until that merges, check by hand before
tagging that a browser run of the commit succeeded.

A tag runs the workflow files of its own commit, so a tag on a commit from before the `full-run`
step publishes without waiting.

## One-time setup

The `publish` step needs three things that live outside this repository, all set up once by the
owner:

- the twelve packages, created on jsr.io in the `spy4x` scope before the first tag — `deno publish`
  with a token does not create a package, it refuses the whole run and names the missing ones:
  `preact-cn`, `preact-icons`, `preact-signals`, `preact-theme`, `preact-charts`,
  `preact-system`, `preact-ui`, `preact-crud`, `preact-map`, `preact-ui-guide`, `preact-server`
  and `preact-playwright`, each at
  `https://jsr.io/new?scope=spy4x&package=<name>`;
- a JSR token that may publish to the `spy4x` scope (the one `spy4x/ts-libs` publishes with will
  do);
- a `JSR_TOKEN` secret holding it on this repository in Woodpecker (repository id 9), allowed for
  the `tag` event only, so no push or pull-request build can read it.

A new package added later is created on jsr.io the same way before the tag that first publishes it.

## When a tag build fails

- **Before any step runs** (`secret "jsr_token" not found`, or `secret "jsr_token" is not allowed
  to be used with pipeline event "tag"`): the secret is missing or not allowed for tags. Add it or
  allow it, then restart the pipeline.
- **The tag has the wrong name** (`release-tag.ts` refuses it): nothing was published. Delete it
  (`git push origin :refs/tags/<tag>`, `git tag -d <tag>`) and push the right one.
- **In `check` or `publish-dry`**, or when `release-tag.ts` refuses the tag: nothing was
  published. Fix the cause in a pull request, then move the tag to the merge commit
  (`git tag -f v<version> <commit>`, `git push -f origin v<version>`).
- **In `full-run`:** nothing was published. The step's log names the GitHub run, or says none
  passed within 90 minutes. For a flaky failure, run
  `gh run rerun <id> --failed --repo spy4x/preact-components`, then restart the Woodpecker tag
  pipeline once that run is green. A real failure is fixed in a pull request, and the tag moves to
  the merge commit as above.

  If you push the same tag again on the same commit, `full-run` can see the earlier failure
  before GitHub lists the new run. Once the new run succeeds, restart the Woodpecker tag pipeline.
- **`deno publish` names packages that do not exist:** nothing was published. Create them on
  jsr.io, then restart the pipeline.
- **`deno publish` fails part-way:** the packages published before the failure are on JSR for good.
  The `publish` step retries a temporary failure (network, registry, a stalled upload) itself:
  three attempts of 10 minutes each, and JSR skips what it already has (#868). Restart the pipeline
  only after all three attempts fail. A failure in a package's own files is fixed in a pull request, and the tag moves to
  the fix as above; the published packages are skipped and the rest go out at the same version. The
  fix must not change a package that already published, or the same version would mean two things;
  when it has to, bump every package to the next version and release that instead.
