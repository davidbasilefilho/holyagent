# Development

This page covers setting up a clone, running tasks, checking hooks and lint rules, and operating HolyAgent's CI and release workflows. Repository contribution rules live in [AGENTS.md](../../AGENTS.md).

## Quick start

Install native [mise](https://mise.jdx.dev/getting-started.html). Then run these commands in a fresh clone, installing mise's tools before `bun install` because the Git hook installer needs `hk` from mise. Building the program in Blood also needs Clang 16 or later on your `PATH`:

```sh
bunx --no-install mise install
bun install --frozen-lockfile
bunx --no-install mise run verify
```

A standard change follows five steps:

1. Branch from `next` for the current release or from `dev` for the next release, naming the branch `release/<version>/<type>/<change>` for a targeted release or `<type>/<change>` otherwise.
2. While iterating, run only the tests your change can affect with `mise run test:impact -- --base origin/dev` or `bun test <files>`.
3. Whenever you edit instruction text or integration sources, run `mise run build` and commit the generated files.
4. Done means `mise run verify` passes cleanly and leaves no background processes running.
5. Open a ready-for-review pull request targeting the branch you started from, using the [title format](#titles-and-versioning).

## Commands

The repository has two toolchains side by side: Bun for TypeScript and [Blood](https://github.com/anomalyco/blood) for the native program. mise installs both. All tasks live in `mise.toml` and run through `bunx --no-install mise run <task>`. Because `package.json` defines scripts named `check`, `lint`, and `fmt` that shadow Bun 1.5+'s built-ins, `mise.toml` invokes those built-ins with `--no-script`.

| Task                                                        | Purpose                                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `verify`                                                    | Run `verify:static` and `test` without changing any files                                                                                  |
| `verify:static`                                             | Run `check`, `lint`, `lint:workflows`, `fmt:check`, `test:node`, and `test:blood`                                                          |
| `check`, `lint`, `lint:fix`, `fmt`, `fmt:check`             | Bun 1.5+ type check (TypeScript 7.1), type-aware lint (`eslint-plugin-jsdoc`), and formatting; `check` and `lint` cover the Blood code too |
| `lint:workflows`                                            | Check `.github/workflows/*.yml` with `arbitre`                                                                                             |
| `skill:blood`                                               | Copy the Blood skill of the installed compiler into `.claude/skills/blood`; `deps:update` runs it                                          |
| `test` / `test:run`                                         | Run the full parallel test suite (`test` queues via the heavy-check lease; `test:run` runs immediately)                                    |
| `test:impact`                                               | Run only tests reachable from changed files (`-- --base origin/dev`, with optional `--reuse`)                                              |
| `test:node`                                                 | Run `*.node.test.ts` on Node.js to verify the Node fallback                                                                                |
| `test:blood`, `build:blood`                                 | Run the tests written in Blood (`*_tests.blood`), and build its program into `dist/holyagent` (needs Clang 16 or newer)                    |
| `test:os`                                                   | Run the OS-sensitive tests listed in `scripts/os-sensitive-tests.txt`                                                                      |
| `test:timings`                                              | Run the full suite and rewrite `scripts/test-timings.json` with measured durations                                                         |
| `build`                                                     | Rebuild Claude Code, Codex, Antigravity, and Pi outputs from source                                                                        |
| `bump:patch`, `bump:minor`                                  | Bump the ZeroVer version in root `package.json` and run `build`                                                                            |
| `deps:update`, `deps:check`                                 | Update pinned dependencies and lockfiles (`-- --dry-run`), or fail when anything is behind                                                 |
| `bench:speed`                                               | Time the hooks and the most used commands                                                                                                  |
| `routing:refresh`, `pricing:refresh`                        | Refresh [routing CSVs](routing-data-refresh.md) and [API prices](pricing-refresh.md)                                                       |
| `benchmark`, `history:*`, `ablation:*`, `designbench-app:*` | [Benchmark](benchmark.md), [history metrics](history-metrics.md), [ablation](ablation.md), results site                                    |
| `prepare`                                                   | Install Git hooks via `hk` (skipped automatically outside a Git work tree)                                                                 |

One check surprises contributors: `scripts/repo-paths.test.ts` fails if any tracked path exceeds 120 characters or if anything is tracked under `.holyagent/`, which belongs on the `holyagent/state` branch.

## Repository layout

- `apps/holyagent/`: the program written in [Blood](https://github.com/anomalyco/blood), which answers most hooks and commands and hands the rest to `pkg/runtime` ([what it answers](aot-builds.md#what-the-program-in-blood-answers)). Its `tests/` give both versions the same input and compare them. Open the `blood` skill before changing Blood code.
- `pkg/{state,vcs,lease,route,usage,telemetry,leftovers}/`: the Blood packages behind it, each with a README. The package `toon` comes from [toon-blood](https://github.com/davidbasilefilho/toon-blood), pinned in `package.lock`; `blood` fetches it on the first check or build. `pkg/core/blood/` holds the operations shared by the command line and Pi's tools.
- `pkg/core/src/`: shared TypeScript domain logic for Intents, Assignments, routing, state, config, setup, pricing, VCS, the Bun/Node layer (`src/platform/`), and machine leases (`src/lease/`).
- `pkg/runtime/`: CLI commands, hooks, setup flows, telemetry, review prompts, and model instructions (`src/instructions/shared/`, per-family overrides, `t3-code.md`, `families.ts`, `skills.ts`, `skill-catalog.ts`).
- `pkg/integrations/{claude,codex,agy,pi}/`: per-host generators and generated outputs (`dist/`, `dist-standalone/`).
- `apps/designbench-app/`: benchmark results site (TanStack Start, Elysia, and Drizzle on Cloudflare Workers and D1).
- `.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json`: generated plugin marketplaces.
- `scripts/`: task scripts, tests, and tooling for benchmarks, ablations, history metrics, pricing, and routing refreshes.
- `benchmark/` and `evals/`: recorded benchmark rounds, baselines, and instruction eval cases.

Never hand-edit generated files. Edit their sources and run `mise run build`.

## Titles and versioning

Every commit and pull request title follows `<emoji> <type>(<scope>): <summary>` (validated by `scripts/commit-title.ts` and the `branch-model` CI check):

- `:tada:` → `feat`, `perf`, `release`
- `:wrench:` → `fix`
- `:blue_book:` → `docs`
- `:broom:` → `chore`, `refactor`, `test`, `ci`, `build`, `style`, `revert`

Always use ASCII shortcodes rather than Unicode emoji, a lowercase type, an optional scope from `scripts/commit-title.ts`, and a short imperative lowercase summary with no trailing period. Two titles are fixed: `:tada: release: HolyAgent <version>` for release pull requests, and `:broom: chore(release): bump the version to <version>` for version bump commits.

Versioning follows ZeroVer (`0.X.Y`). The version lives only in the root `package.json` and changes only through `mise run bump:patch` or `mise run bump:minor`. Running `mise run build` propagates it to every workspace manifest and lockfile, and `scripts/bump-version.test.ts` fails on any drift.

## Dependencies

Never edit dependency versions or lockfiles by hand. Use the updater:

```sh
mise run deps:update -- --dry-run   # show every planned update without writing
mise run deps:update                # apply updates and relock
mise run deps:check                 # fail if any dependency is behind or mise.lock is stale
```

After an update finishes, run `mise run build` and `mise run verify`. If an update breaks a check, fix the code or revert that update and explain why. The updater checks downloads before writing, but if it fails after writing (for example when `bun update` fails partway through), restore the working tree with Git and run the updater again.

- **Version forms:** npm packages use zeroed carets (`^X.0.0`, `^0.X.0`, `^0.0.X`), with `*` for workspace links and Pi peer dependencies; PyPI packages use `>=X.Y.Z,<next>`; mise tools use major or minor prefixes (`node = "lts"` stays a channel, and a `0.0.X` tool such as `blood` is exact); GitHub Actions pin full commit SHAs with a `# vX.Y.Z` comment; the `hk.pkl` schema URL and `pr.yml` `NPM_CLI_VERSION`/`NPM_CLI_SHA512` stay exact.
- **Release age guard:** `bunfig.toml` enforces `minimumReleaseAge = 86400` (24 hours), exempting lockstep `@earendil-works/*` packages by name. No install scripts run during an update; inspect the lockfile diff before running a plain `bun install`.
- **Platform lockfile:** `mise.lock` tracks `linux-x64` and `macos-arm64` (`lockfile_platforms` in `mise.toml`). Do not commit entries generated for other local architectures.
- **Pinned research links:** commit links in `docs/reference/pi-research.md` are historical references and stay untouched.

## Git hooks

Running `bun install` sets up repository-local `hk` hooks via `scripts/prepare-dev.ts` (`hk install --mise`). Run `mise install` first so `hk` is available.

- **Pre-commit (`hk.pkl`):** lints and formats staged files and stages the fixes, runs `mise run build` from the work tree, and stages the generated Claude, Codex, and Pi outputs (plus version copies and `bun.lock` when root `package.json` is staged). Any failing step stops the commit.
- **Commit-msg:** runs `holyagent hook commit-msg`, stripping AI attribution, rejecting agent or user phrasing, and validating the repository title format.

If setup warns about legacy Lefthook launchers, locate them with `git rev-parse --path-format=absolute --git-path hooks`, move the old `pre-commit` and `commit-msg` files elsewhere, and run `mise run prepare`. Setup never overwrites custom hooks or alters `core.hooksPath`.

## Lint and format rules

`.oxlintrc.json`, `.oxfmtrc.json`, and `tsconfig.json` configure the toolchain with zero warnings allowed:

- **Effect in `pkg/runtime/src`:** `async`, `await`, `new Promise`, `try`/`catch`, and `Promise.*` are forbidden. Use Effect and tagged errors; keep `Effect.runPromise` at integration boundaries.
- **Process spawning:** runtime and CLI code must call `spawnProcess` or `spawnProcessSync` from `pkg/core/src/platform/process.ts`. Scripts and tests use Bun Shell `$`. Direct `child_process` or `Bun.spawn` is allowed only in the audited allowlist enforced by `scripts/source-policy.test.ts`.
- **JSDoc:** all exported declarations require JSDoc comments (enforced via `eslint-plugin-jsdoc`).
- **Target and formatting:** TypeScript target `ES2026`, no semicolons, 100 columns, sorted imports and `package.json` keys, and `bracketSameLine`.

## Instruction text

All model-facing text starts from one shared source in `pkg/runtime/src/instructions/shared/` (`root.md`, `specialist.md`, and `skills/`), alongside `t3-code.md`. Before editing any model-facing instruction text, open the `instruction-writing` skill and read [pkg/runtime/AGENTS.md](../../pkg/runtime/AGENTS.md).

1. Have a strong writer draft new or rewritten text in a clean room with `mise run write:clean <brief> <output>`. It needs `bwrap` and a signed-in `agy`, hides HolyAgent and all rules from the writer, and fails when HolyAgent's text reached it. Given a path in the repository, it puts the text there and into `written.json`, and `scripts/written.test.ts` refuses a text changed by hand or longer than its limit. Check the draft fact by fact; what is wrong is mended in the brief.
2. Edit `shared/` first. Add a family-specific override under `pkg/runtime/src/instructions/<family>/` (`claude-5.5`, `claude-5.6`, `kimi-k3.1`, `gpt-6`, `gpt-6.3`, `minimax-m4`, `glm-5.4`, `gemini-4`) only when a model family genuinely requires different wording; [Writing for each model family](model-families.md) has what the makers advise.
3. Maintain skill discovery descriptions in `pkg/runtime/src/instructions/skill-catalog.ts`, the single source across all hosts.
4. Run `mise run build` and compare the generated outputs across Claude Code (`pkg/integrations/claude/dist/`), Codex (`.agents/plugins/marketplace.json`, `pkg/integrations/codex/dist/`, `pkg/runtime/src/setup/codex/instructions/`), Antigravity (`pkg/runtime/src/setup/agy/instructions/` and deduplicated `pkg/runtime/src/setup/instructions.generated.json`), and Pi (`pkg/integrations/pi/dist/`, `dist-standalone/`).

See [Owned skills](owned-skills.md) for standalone skill markers and parity checks, and [Pi integration](pi-integration.md) for Pi bundle details.

## Code that runs on Node

Everything launched by the Pi or Codex npm packages (`NODE_ENTRIES` in `scripts/node-runtime.ts`) must run on Node.js 22.13+ as well as Bun. Put shared runtime helpers in `pkg/core/src/platform/` instead of calling `Bun.*` or ES2026 APIs that Node 22.13 lacks directly (`scripts/node-runtime.test.ts` enforces this). Write cross-runtime tests as `*.node.test.ts` and run them with `mise run test:node`. Features that require Bun (the interactive setup screen, `Bun.cron` telemetry scheduling, the cloud sync loop, and `ctx7` installation) fall back to plain lines or refuse with a message naming Bun on Node.

## Parallel work and machine limits

HolyAgent measures the machine live so parallel sessions do not overload it, without writing machine metrics to shared state.

### Writer budget

`assignment dispatch` (`pkg/core/src/lease/`) checks two limits before starting a writer:

- **Concurrency ceiling:** at most `min(2 × cores, freeMem / 1.5 GiB)` concurrent writers.
- **Idle CPU check:** at least 1 core must be idle over a 250 ms sample, reserving 0.5 core for each writer started within the last minute.
- **When full:** dispatch starts nothing, keeps the Assignment Ready, and exits with code `3` (`OverBudget`). Readers and reviewers are never held back, and a single writer is always allowed when none is running.
- **Override:** set `HOLYAGENT_WRITER_BUDGET=<n>` for one process (tests use `64`).

### Heavy-check lease

`holyagent-cli lease run -- <command>` queues heavy commands (such as `mise run test`) across all sessions on the machine:

- **Slot limit:** 1 slot per 4 cores, capped at `freeMem / 2 GiB`, and always at least 1 slot.
- **Order of the line:** first what you ordered with `lease order`, then `--first`, then the job that has waited longest for its length. A short job passes a long measurement, and the measurement still gets its turn. In Claude Code, a wait counts four times for the project you wrote to last. What is already running is left to finish.
- **Memory:** on Linux in a systemd user session, all heavy commands share one ceiling: half of the memory, or all but 8 GiB on machines with 16 GiB or more. Within it, a command gets what is free when it starts, less 2 GiB for your own programs. Past that its own memory goes to swap, and in the end it is killed. A measurement gets no swap. A command starts beside others only when what it used the last time fits.
- **Processor priority:** commands run at low priority so your own programs stay responsive, except with `--first` or `--measure`.
- **Disk:** one job that mostly writes to the disk runs at a time: an install of dependencies, or anything started with `--disk`. On Linux, nothing new starts beside a running job while the disk is what everything waits for.
- **A project first:** `lease hold --said <words>` keeps the machine for one project, also between its jobs, until it gives it back with `lease hold --end` or has had no heavy job for 2 hours. Every session sees it in `lease status`.
- **Shared things:** `--uses <name>` is for something several sessions share, such as the agents' screen: one job that names it runs at a time, and nobody ends what another one uses.
- **Special modes:** `--card` runs GPU work in its own slot alongside CPU jobs (requiring 2 GiB free memory); `--measure` runs exclusively with no other heavy jobs.
- **Recovery and nesting:** stale locks clear once the holding process exits or goes silent for 30 seconds; nested leases start immediately when `HOLYAGENT_LEASE_HELD` is set.

## Branches, CI, and releases

| Branch | Purpose                                           | npm channel |
| ------ | ------------------------------------------------- | ----------- |
| `dev`  | The newest version                                | `dev`       |
| `next` | One version behind `dev`; the next stable release | `next`      |
| `main` | One version behind `next`; the stable release     | `latest`    |

Every new version moves all three branches, in this order, so each stays one version behind the one before it:

1. Merge the release pull request from `next` to `main`, once the version on `next` has been in use and its checks passed.
2. `next` moves to the version on `dev` by itself (see [Reconciling after a squash](#reconciling-after-a-squash)).
3. Merge the new version into `dev`.

Merged into `dev` first, the new version would make `next` skip one.

### Validation

`.github/workflows/validation.yml` runs on every pull request and on every publication from `dev`, `next`, or `main`:

- **`static`:** runs `verify:static` plus generated package and plugin drift checks.
- **`tests` → `check`:** runs the Linux test suite across 4 shards; `check` passes once `static` and every shard pass.
- **`macos-tests` → `macos`:** runs the OS-sensitive tests on macOS (Apple silicon) across 4 shards; `macos` passes once all do.
- **`record`:** runs on pull requests only; keeps what the run tested, for [reuse](#reusing-a-validated-tree), once `check` and `macos` pass.
- **`installers`:** packs `holyagent`, installs it with Bun and npm, and verifies both commands start.
- **`branch-model`:** runs on pull requests only; rejects forks and bad titles, allows only this repository's `next` into `main`, and blocks work targeting a future version before the bump.
- **`version`:** runs on pull requests into `main` only; requires a newer version than `main`.
- **Impacted tests (`scripts/test-impact.ts`):** pull requests into `dev` or `next` run only the tests a change can affect, on Linux and macOS alike; see [Which tests run](#which-tests-run).
- **Test timings:** workers run slowest-first using `scripts/test-timings.json`. Add any test touching real paths, links, modes, shells, or processes to `scripts/os-sensitive-tests.txt`.

### Which tests run

`scripts/test-graph.ts` maps what every file uses, and a pull request into `dev` or `next` runs the tests that use a changed file, directly or through others. `mise run test:impact -- --base origin/dev` runs the same choice locally, and `bun scripts/test-impact.ts plan --base origin/dev` only prints it.

- **TypeScript:** a file uses what it imports, and the files, folders, and mise tasks it names.
- **Blood:** a package uses its sources and the packages in its `deps`. A program built from it reaches the Bun tests that build or run that program. The tests written in Blood (`*_tests.blood`) all run in `static` every time, because choosing among them saves nothing.
- **Documents and data:** a file reaches the tests that name it, and a document also reaches those that name one linking to it.
- **Generated files:** they count only for the tests that read them; the sources they are built from count for themselves, and `static` checks that both match.
- **A new version:** when the root `package.json` changes only its version, the copies of that version elsewhere run only the tests that read it.
- **`mise.toml`:** a changed task runs the tests that use it.
- **Always run:** the tests that list the whole repository.
- **Full suite:** pushes of a tree no pull request run tested, pull requests into `main`, and any change to what every test runs on: other files at the root, `package.json` and `tsconfig.json` anywhere, `.github/`, tools and test tasks in `mise.toml`, the test runner scripts and what they import. A file outside the map, or a map that cannot be built, does the same.

A test must name what it reads in a way the map can follow: an import, a path, or a folder written in the code. One that builds a path from outside data is not found.

With `--reuse`, a later push of the same pull request repeats the results of the tests that no change reaches. Linux compares the files each test really read, through Vite+'s cache in `node_modules/.vite/task-cache`. macOS cannot watch what system programs read, so it compares every file the map says the test uses.

### Reusing a validated tree

Every green pull request run uploads a `tested-tree-<tree>` artifact, and one that ran the full suite on both Linux and macOS, with no saved results, also uploads `validated-tree-<tree>`. A later push, release pull request, or title edit with an identical Git tree skips re-running `check`, `macos`, and `installers`. Into `main` only `validated-tree` counts, so each release runs the full suite once; into `dev` and `next` either does. Forks are never reused, and a title edit that skips jobs loses pull request npm preview eligibility until the next push.

### Branch protection

Repository merge settings and branch rulesets are declared in `.github/settings.json` and applied by `.github/workflows/settings.yml` on pushes to `main` and weekly on a schedule. Never edit rulesets on GitHub by hand.

- **Protected branches:** `main`, `next`, and `dev` accept pull requests only, enforce squash-only merges, and forbid force pushes and deletion.
- **Required checks:** `main` requires `check`, `installers`, `branch-model`, `version`, and an up-to-date branch. `next` and `dev` require the first three.
- **Protected tags:** `refs/tags/holyagent-*` cannot be modified or deleted. `refs/tags/holyagent-aot-*` can be created only by the reconcile App.
- **Bypass list changes:** the plan summary cannot show who currently holds bypass rights on GitHub, only what `.github/settings.json` declares. Because a change that modifies only a bypass list does not trigger approval on its own, set `always-ask: true` in the `plan` job of `settings.yml` when making that change.

#### The settings App

When the `plan` job in `.github/workflows/settings.yml` detects differences between `.github/settings.json` and GitHub, the `apply` job pauses in the `settings` environment until the repository owner approves it. Once approved, `apply` mints a token for a dedicated GitHub App using the environment secrets `SETTINGS_APP_CLIENT_ID` and `SETTINGS_APP_PRIVATE_KEY` with `administration: write` and `contents: read` permissions, then applies the approved changes to GitHub.

### Reconciling after a squash

`.github/workflows/reconcile.yml` keeps `main`, `next`, `dev`, and open pull requests in sync after squash merges using `squash-reconcile` and `scripts/next-and-dev.ts`:

- **After a release on `main`:** merges `main` into `next` using `git merge -s ours` only after proving both trees are identical. Before opening a release pull request, confirm reconciliation completed with `git fetch origin main next && git merge-base --is-ancestor origin/main origin/next`.
- **From `next` to `dev`:** brings squashed `next` pull requests into `dev`, keeping `dev`'s lines and version number on conflicts, rebuilding generated files via `.github/squash-reconcile/after-merge.sh`, verifying the type-check, and commenting any conflicting non-generated files on the pull request.
- **On pushes to `dev`:** updates open same-repo pull requests only when needed to drop already-squashed commits or rebuild conflicting generated files.
- **From `dev` to `next`:** fast-forwards `next` to `dev` once `next`'s version is released, or syncs whichever branch is behind while both carry the same version.

#### When a reconcile run fails

Never merge by hand, use another branch, or click GitHub's Update branch button to work around a failed reconcile run. Diagnose and fix the cause instead:

- **The token step fails:** the `reconcile` environment is missing a secret or the App is not installed on this repository. Complete [Set up the reconcile App](#set-up-the-reconcile-app) again.
- **"GitHub refused the push":** the reconcile App is not on the bypass list of `dev` and `next`.
- **"after-merge.sh failed":** `next` merges into `dev` cleanly, but the result does not build or pass the type-check on `dev`. Merge `next` into a branch off `dev`, fix the issue, and open a pull request into `dev`.
- **A failing run on `main`:** this must be fixed before opening the next release pull request. A rerun on `main` executes that commit's older workflow file and cannot pick up a workflow fix. Land the fix on `dev` instead—the resulting run on `dev` repairs `main` as well—or trigger it manually with `gh workflow run reconcile.yml --ref dev`.

#### Set up the reconcile App

The repository owner configures the reconcile App once so pushes to protected `dev` and `next` can bypass rulesets and still trigger CI checks:

1. Create a GitHub App (**Settings → Developer settings → GitHub Apps → New GitHub App**) with Webhook disabled, **Contents**, **Pull requests**, and **Workflows** set to **Read and write**, and availability restricted to **Only on this account**.
2. Record the Client ID and generate a private key (downloading a `.pem` file).
3. Install the App on your account for `davidbasilefilho/holyagent` only.
4. Create the `reconcile` environment in repository settings restricted strictly to `main` and `dev`, with no reviewers and no wait timer. Save `APP_CLIENT_ID` and `APP_PRIVATE_KEY` (the full `.pem` contents including BEGIN and END lines), and then **delete the downloaded `.pem` file from your machine**.
5. Verify that only `main` and `dev` can read the App's secrets. The first command must output `custom_branch_policies: true`, and the second must list only `main` and `dev`:

   ```sh
   gh api repos/davidbasilefilho/holyagent/environments/reconcile --jq .deployment_branch_policy
   gh api repos/davidbasilefilho/holyagent/environments/reconcile/deployment-branch-policies --jq '.branch_policies[].name'
   ```

6. Record the App's actor id in `.github/settings.json` (`bypass_actors`) so it can bypass `dev` and `next` branch protection and create `holyagent-aot-*` tags. Never grant bypass rights on `main`.

#### What you trust with it

Anyone who can merge into `dev`, `next`, or `main` controls code that executes with the reconcile App's key and can bypass `dev` and `next` protection. Require approving reviews on `dev` before granting merge access to anyone else.

To rotate a key, generate a new key on the App's page, update `APP_PRIVATE_KEY`, and delete the old key. To stop the App immediately, remove it from the `dev` and `next` bypass list or uninstall it from the repository.

### Managed source gate for `main`

Because `branch-model` runs from a pull request's own files, it is not an independent GitHub-enforced source gate. [examples/main-source-policy.yml](examples/main-source-policy.yml) provides a zero-checkout template that organizations and enterprise accounts can enforce via **Require workflows to pass before merging**. Personal repositories do not have that rule.
