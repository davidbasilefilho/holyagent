# Repository pitfalls

Project-specific rules for working in this repository live here. How this file loads depends on the active harness.

## The principle

> mergeability is king as ergonomics is queen and as efficiency is princess and as quality is the heir, and naturalness is how they all rule

Naturalness is doing the right thing without ceremony. When priorities pull against mergeability, mergeability wins.

History, code, and docs stay human-first so a person can read, search, and review them without knowing which tool wrote them. This repository follows the commit titles and code habits of [Elysia](https://github.com/elysiajs/elysia) and [Eden](https://github.com/elysiajs/eden) unless a rule below overrides them. That convention applies only to this repository; distributed instructions and messages written into other repositories follow each target repository's own convention.

## Session setup and state

- Use the installed HolyAgent integration for the active harness; repository skills are not a substitute for it. Claude Code uses the installed plugin's root agent (built here as `packages/integrations/claude/dist/holyagent/agents/holyagent.md`), Pi assembles its prompt in `packages/runtime/src/pi/root-prompt.ts`, Codex uses its installed integration, and Antigravity (`agy`) uses the instructions built by `packages/integrations/agy/build.ts` into `packages/runtime/src/setup/agy/instructions/`.
- Every Intent here requires a ship timing (`--ship`): a release version (for example `0.5.2`), `future` for an unchosen later release, or `whenever` for no priority. `intents.requireShip` is enabled so release scope reads directly from open Intents.
- `.holyagent/` state lives on the `holyagent/state` branch in one worktree shared by every worktree of the clone, keeping work branches free of state copies. Sync with `holyagent-cli state sync` and never run plain Git on that branch (see the `state-mode` skill). Every session here has the maintainer's permission to record work there and push `holyagent/state`, including cloud sessions restricted to one work branch.
- Keep the main checkout on `main` (or the platform-assigned branch in a cloud session, because the session panel diffs that checkout) and work on other branches in git worktrees such as `../holyagent-<branch-slug>`. `.claude/settings.json` installs no plugin, so sessions use whatever HolyAgent the developer installed.
- Each worktree needs its own `bun install --frozen-lockfile` because `node_modules` is not shared. `bun install` runs `prepare` (`scripts/prepare-dev.ts`), which installs the mise-managed `hk` hooks into the shared `.git/hooks`.

## Consistency

- Keep anything that must agree in two places tied to one source with a test that fails on drift, like `scripts/commit-title.ts` and its copy in `.github/workflows/validation.yml`.

## Code

- Model effects and failures with Effect and tagged errors instead of throwing or catching. Under `packages/runtime/src/**` (excluding `packages/runtime/src/instructions/**/scripts/**`), `.oxlintrc.json` enforces Effect composition instead of `try`/`catch`, `new Promise`, `Promise` statics, and `async`/`await`. Call `Effect.runPromise` only at integration boundaries.
- Decode untrusted data at every boundary with Effect Schema (`import { Schema } from "effect"`) using `onExcessProperty: "error"` before validating domain rules. `scripts/source-policy.test.ts` lists the intentional open decodes and their reasons.
- Prefer web-standard APIs (`fetch`, `Request`, `Response`, `URLSearchParams`) and Bun APIs over `node:` modules; fall back to `node:` only where neither covers the need.
- Start processes through `spawnProcess` or `spawnProcessSync` (`packages/core/src/platform/process.ts`) in runtime and CLI code so the Node fallback works too, and through Bun Shell `$` from `"bun"` in scripts and tests. Files that must spawn directly must appear in both `.oxlintrc.json` and `scripts/source-policy.test.ts` with a reason.
- Bun covers the runtime, dependency installation, tests, type checking (`bun check`, TypeScript 7.1), linting (`bun lint` with `.oxlintrc.json` and `eslint-plugin-jsdoc`), and formatting (`bun fmt` with `.oxfmtrc.json`). Add another tool only for what these do not cover; this overrides `bun-stack-prefs`.
- Write JSDoc on exported/public declarations (`eslint-plugin-jsdoc` enforces presence) explaining what each does for its caller, with `@example` when input is non-obvious.
- Apply Elysia/Eden habits only to code a change touches (no sweeping rewrites, keep `.oxfmtrc.json`):
  - Define validation once as a `Schema` and export its matching type (`export type X = typeof X.Type`). Keep tagged errors small, with only fields callers branch on.
  - Give each module one concern and a short noun name without `Manager`, `Helper`, or `Util` suffixes. Return early on guards and comment why when non-obvious.
  - Name a test as a short behavior phrase, call the public entry with real objects (a tiny helper beats a mock) and assert what a caller sees; a bug fix gets the one test that reproduces the bug.
  - Use `@ts-expect-error` with a reason where a cast is unavoidable. Never bind fixed ports in tests because another run or process may hold them (`scripts/source-policy.test.ts` checks this).
- Before editing text HolyAgent gives a model, load `instruction-writing` and read `packages/runtime/AGENTS.md`.
- Edit published skill descriptions from their canonical source (`packages/runtime/src/instructions/skill-catalog.ts`), stating what each skill does and when to load it (distinguishing neighbors when useful, with no required opening formula), then compare the generated integrations.

## Done

`mise.toml` is the source of commands; run tasks as `bunx --no-install mise run <task>` so they use the locked Bun and tools (see `docs/maintain/development.md`). `package.json` scripts and git hooks delegate to mise.

- Done means `mise run verify` passes (`check`, `lint`, `lint:workflows`, `fmt:check`, `test:node`, and `test`). On pull requests into any branch other than `main`, CI runs only the tests the change can affect (`scripts/test-impact.ts`); pushes and PRs into `main` run the full suite. Before pushing, run type-check, lint, and tests for what changed without overloading the machine, and leave the full suite to CI.
- A test earns its place by catching a failure that matters and that no other test, the type-check or the build would. Extend the test that already covers a case, put the cases of one behavior in one table, and remove the tests your change left without a purpose. A change of text, names or configuration gets none, and no test pins wording: that a requirement reached every model family is checked by the coverage table (`packages/runtime/src/instructions/coverage.ts`) alone. How deep a test goes follows the damage its failure would do. Every test costs its time on each later change, so call the code in the test's own process and start a new one only where the process itself is what is tested (`packages/runtime/tests/run-cli.ts` runs the CLI both ways). The build step of CI compares the generated files, so no test repeats that.
- After changing plugin or integration sources, run `mise run build` (the `pre-commit` hook in `hk.pkl` also rebuilds and stages generated outputs).

## Commits and pull requests

- Title every commit and PR in English as `<emoji> <type>(<scope>): <summary>` using ASCII shortcodes, never Unicode emoji. Scopes are optional and defined in `scripts/commit-title.ts` (for example, `designbench` is the rounds and judge, `designbench-app` the site); add a new scope there before using it. Keep the summary short, imperative, and lowercase with no trailing period. Because PRs squash-merge using the PR title, release PRs are titled `:tada: release: HolyAgent <version>` and version bump commits `:broom: chore(release): bump the version to <version>`.
- Write in first person or neutral voice about what changed and why, keeping agents, Claude, sessions, and "the user" out of commits and PR text, with no attribution trailers. `hk.pkl` runs both `holyagent.js hook commit-msg` (stripping attribution and refusing those phrases) and `scripts/commit-title.ts` on every Git commit; legitimate domain words that trigger refusal belong in `vcs.allowWords` in `.holyagent/config.json`.
- Commit with `holyagent-cli vcs commit` in Claude Code and with plain Git under the configured author in other harnesses. Specialists make no version-control writes and no edits under `.git/` or `.holyagent/`, reporting changed paths for the root to record. Outside `.claude/settings.json` denying destructive Git commands and `npm publish`, those boundaries are instruction text and context-only hooks (`docs/guide/hooks.md`).
- Never open draft pull requests: open PRs ready for review and leave them unmerged while prerequisites or validation are pending.
- Put the report of a PR in its description (what changed and why, how it was checked, what remains) and update it whenever the PR changes, because reviewers read it first and the squash commit carries it. A release PR from `next` to `main` reports the whole release.

## The release-branch model

This repository's release convention and CI checks go beyond HolyAgent's defaults; see `docs/maintain/development.md` for full mechanics.

- Name work branches `release/<version>/<type>/<change>` for the target release (for example `release/0.5.2/feat/telemetry-v2`), or `<type>/<change>` when no release is chosen. Every session has the maintainer's explicit permission to create and push these branches, including cloud sessions whose platform assigns and restricts pushes to `claude/<name>`: never commit work on the platform's branch. Name cloud sessions `HolyAgent <version, experiment or feature> (<target branch>)`.
- Start each branch from the branch carrying its version and open its PR there: `next` closes the current version and `dev` develops the next (each branch's `package.json` holds its version). Once the maintainer is closing `next`, only fixes for broken behavior or explicitly required pieces target `next`; everything else goes to `dev`, even small changes or items from current-version Intents. The first PR of a release carries the version bump as a separate commit made with `mise run bump:patch` or `mise run bump:minor`.
- Until work for the next version starts on `dev`, `next` and `dev` point to the same commit; that first change goes to `dev` with the version bump. When `next` is released, reconcile fast-forwards `next` to `dev`. Open the release PR into `main` only when the version is ready, because each push to `next` validates an open release PR in full.
- Changes merged into `next` are reconciled into `dev` automatically by `.github/workflows/reconcile.yml`. Where both branches changed the same lines, `dev`'s lines win so development work is not overwritten; after a merge into `next`, read the comment naming conflicted files and bring any still-missing fix to `dev` via PR.
- Only `next` may open a release PR into `main`, with a strictly newer version (`branch-model` and `version` checks enforce this). If strict ancestry fails, stop promotion until the `main` reconcile run merges `main` into `next` (fix its failure and rerun, or use the recovery route in `docs/maintain/development.md`). Never bypass protection by hand.
- All PRs, release PRs included, merge by squash and `allow_merge_commit` stays off so `.github/workflows/reconcile.yml` can reconcile every squash. Reconcile uses a GitHub App token because `GITHUB_TOKEN` pushes start no workflows and cannot bypass the `dev` ruleset; anyone who can merge to `dev`, `next`, or `main` controls code that runs with that App key (and `dev` requires no approving review), so treat merge access as trust in the key and rotate it per `docs/maintain/development.md`. Fix a failing reconcile run before opening the next release PR.
- Group related gains for one goal into one PR as separate commits, and let mechanical changes ride with the PR that needs them. Stack PRs only when the upper PR requires the lower one unmerged (using `gh stack` so retargeting is automatic); open independent changes as sibling PRs against the version's branch.
- A publication failure alone does not require a new version: diagnose and recover that exact artifact without downgrading or overwriting an immutable version. Any source or artifact change after publication requires a new version through `dev`.
- Protect `main`, `next`, and `dev` (PRs only, no force push, no deletion; only the reconcile App bypasses `next` and `dev`) and `holyagent-*` tags (no update or deletion). `scripts/workflows.test.ts` pins the required check job ids and enforces full-SHA pins on external actions plus `contents: write` only on tagging/release jobs; renaming a required job drops it from protection until the ruleset is updated.
- Work branches validate on PRs; pushes to `main` and `dev` validate before publishing (which requires a protected branch). Development versions use the commit UTC time and short SHA. Tags never trigger publication.

## The version

- The version lives only in the root `package.json` and changes only via `mise run bump:patch` or `mise run bump:minor`, which edit it and run `build` to copy it everywhere else; commit the whole result. Claude Code manifests omit `version` so updates follow commits rather than stalling on `dev`, while the plugin's own version lives in `packages/integrations/claude/dist/holyagent/scripts/version.txt`.

## Dependencies

- Change dependencies only through the updater (`mise run deps:update`, preview with `mise run deps:update -- --dry-run`, verify with `mise run deps:check`), even where `upgrade-deps` or `bun-prefs` describe another workflow. Hand-editing pins, `bun.lock`, or `mise.lock` skips SHA resolution, checksum computation, and the prerelease filter.
- Declared versions are minimums, never exact pins: zeroed carets for npm packages (`packages/core/src/config/pi-packages.json`, `package.json`), lower-bounded intervals for PyPI (`packages/core/src/config/pypi-packages.json`), and major or minor prefixes for mise tools (`mise.toml`). `scripts/dependency-ranges.test.ts` enforces this and its narrow exceptions: `*` for workspace packages and Pi host peer dependencies, a tilde when an installed dependency's peer narrows the range, `nitro` release candidates in `packages/designbench-app/package.json` `devDependencies`, full commit SHAs for GitHub Actions, `hk.pkl`'s Pkl schema URL, and the checksum-pinned npm CLI in `.github/workflows/pr.yml`.
- Lockfiles (`bun.lock` and `mise.lock`, enabled by `lockfile = true` in `mise.toml`) record exact resolved versions and checksums without turning declarations into pins. `@earendil-works/pi-coding-agent` (a caret-range `devDependency` of `packages/integrations/pi`) moves with `bun.lock` during `deps:update`; a user's own Pi install stays theirs. See [docs/maintain/development.md](docs/maintain/development.md#dependencies).

## Routing evidence and API prices

- Refresh routing evidence (`packages/core/src/routing/data/`, `docs/reference/routing-evidence.md`) only via [docs/maintain/routing-data-refresh.md](docs/maintain/routing-data-refresh.md) (`mise run routing:refresh`): publisher scores first, cost from MyPriors, index method from AA. Leave unpublished values as `missing`. Only `packages/core/src/routing/coding-index.ts` estimates missing index-per-effort gaps from recorded rows (including AA's component runs), always marked as estimated and never replacing measured values or written by hand. The routed model follows the full index at `max`; effort follows FrontierCode 2.0 per level, labelled `"1 of 3 components"` wherever shown.
- Refresh the API price table (`packages/core/src/pricing/data/api-prices.csv`) only via [docs/maintain/pricing-refresh.md](docs/maintain/pricing-refresh.md) (`mise run pricing:refresh`) from each vendor's own pricing page, never by hand or from an aggregator. Leave unpublished prices as `missing`. Routing data never holds API prices.

## The README

- `scripts/readme.test.ts` pins the sections of `README.md` in this order: `# HolyAgent` (centered pitch, no image), `## 📦 How do I install it?`, `## 💡 Why HolyAgent?`, `## 🔧 Development`, `## ❤️ Special thanks`, and `## 📄 License`. Use emoji only on section headings, never on items, and nest `###` subsections inside sections. Keep detail in `docs/` and link to it so the two do not drift.
