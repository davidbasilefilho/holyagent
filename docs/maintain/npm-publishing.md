# npm publishing

Merges publish automatically through GitHub Actions OIDC trusted publishing. Never run `npm publish` manually.

Two packages publish together at the same ZeroVer version:

- **`holyagent`** (`packages/integrations/pi/dist`): the Pi extension, specialists, prompts, skills, and the `holyagent` and `holyagent-cli` binaries.
- **`pi-holyagent-skills`** (`packages/integrations/pi/dist-standalone`): standalone Pi skills only, with no extension or CLI.

The workspace root is private and internal packages are never published.

## Channels

| Channel     | Workflow     | Environment  | Trigger                                            | npm tags                          |
| ----------- | ------------ | ------------ | -------------------------------------------------- | --------------------------------- |
| stable      | `stable.yml` | `npm-stable` | Push to protected `main`                           | `latest`                          |
| next        | `dev.yml`    | `npm-dev`    | Push to protected `next`                           | `next`                            |
| development | `dev.yml`    | `npm-dev`    | Push to protected `dev`                            | `dev`                             |
| PR previews | `pr.yml`     | `npm-pr`     | Push to protected `dev`, schedule, or manual `dev` | `pr-<number>`, temp `pr-staged-*` |

Prereleases from `next` and `dev` use `<version>-<channel>.<UTC-date>.<UTC-time>.g<7-sha>`.

## One-time setup

An administrator of both the GitHub repository and the npm packages performs this setup once. Complete it **before** the publishing workflows reach `dev`, `next`, or `main`, because the very first push to those branches attempts to publish.

1. **Create three GitHub environments** with branch-only deployment policies and no tag policies:
   - `npm-stable`: protected `main`
   - `npm-dev`: protected `dev` and `next`
   - `npm-pr`: protected `dev` and `main`
2. **Add npm Trusted Publishers** (OIDC, never npm tokens) for owner `davidbasilefilho` and repository `holyagent` on both packages. Each publisher must name both its workflow file and its GitHub environment:
   - `stable.yml` with environment `npm-stable` (**Allow npm publish** only)
   - `dev.yml` with environment `npm-dev` (**Allow npm publish** only)
   - `pr.yml` with environment `npm-pr` (**Allow npm publish** and **Allow npm dist-tag**). Because npm drops a trusted publisher that is not used within two days, add the `pr.yml` publishers shortly before turning PR previews on.
3. **Verify settings directly** on GitHub and npm before publishing. Passing repository tests do not prove that npm will accept live OIDC tokens.

npm cannot edit an existing trusted publisher. If you rename a workflow file or a GitHub environment, add a new trusted publisher with the new names and delete the old one.

## Publish flow and recovery

On every push to `main`, `next`, or `dev`:

1. `stable.yml` or `dev.yml` runs `validation.yml`, reusing [validated trees](development.md#reusing-a-validated-tree) when available.
2. The `publish` job packs both packages with `bun pm pack`, verifies package repository metadata against provenance, and confirms the target GitHub tag does not already point to another commit.
3. It publishes `pi-holyagent-skills` first and `holyagent` second, uploads the packed archives as the `npm-package` artifact, and passes them to the `release` (or `prerelease`) job to create the GitHub release.

npm can take several minutes to display a newly accepted version after publishing (for example, about 6 minutes for 0.5.2).

### Failures and races

A published version can never be overwritten or lowered. Always check what actually reached npm before taking action:

- **Stable release missing on GitHub:** if npm already has the stable `holyagent` version but GitHub has no release, **do not rerun the whole `stable.yml` workflow**, because `publish` refuses an existing `holyagent` version (it only accepts an already-published byte-identical `pi-holyagent-skills`). Check what reached npm first, then have someone authorized create the missing GitHub release from the exact same package. Rerunning only the failed `release` job should work according to `stable.yml` (which downloads the uploaded `npm-package` artifact), but this has not been tried in production.
- **Development recovery:** rerunning `dev.yml` verifies rebuilt bytes and npm provenance before waiting on npm indexing. On the next push to `dev` or `next`, the `prerelease` job also checks the immediately preceding commit and automatically repairs a missing tag, prerelease, or archive if rebuilt bytes match npm.
- **Superseding pushes:** if `dev` or `next` moves to a newer descendant commit before this run writes to npm, the older run exits cleanly as superseded. Once a run has published a package, it finishes both packages and release reconciliation while the newer run waits behind it in the concurrency group.

## Previews of pull requests

> [!WARNING]
> Pull request previews are built from unreviewed pull requests and execute with your local permissions. Inspect the diff and test previews only in throwaway environments without production credentials.

PR previews remain disabled until the repository variable `NPM_PREVIEW_ENABLED` is set to `true` (and `pr.yml` is on `main`, since GitHub runs schedules only from the default branch). Add the `pr.yml` trusted publishers shortly before enabling this variable so npm does not drop them for inactivity.

A pull request receives a `pr-<number>` preview tag only while it targets protected `main` or `dev`, originates in this repository, is not a draft, passed official validation with `preview-evidence` against the current base, and changes no CI, release, lockfile, or auto-loaded config files.

- **Isolation:** `pr.yml` always runs protected `dev` code (`packPreview` reads generated files straight from Git objects without checking out the pull request or running lifecycle scripts).
- **Two-phase tag move:** packages publish first under `pr-staged-<number>-<sha>`, their SHA-512 checksums are verified, `pr-<number>` moves to both packages together, and the staged tag is removed. Closing, drafting, or pushing removes the tag until re-validated.
- **Local dry run:** run `bun scripts/npm-preview-live.ts` from a protected `dev` checkout with commits fetched, or `bun scripts/npm-preview.ts <evidence.json>`.
- **Pinned npm CLI:** `pr.yml` downloads `NPM_CLI_VERSION` (requires npm 11.21+ or 12.2+ for OIDC dist-tags) and verifies it against `NPM_CLI_SHA512`. Update both together with `mise run deps:update`.
