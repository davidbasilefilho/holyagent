# Repository pitfalls

Repository-specific rules live in this file. The active harness's project-instruction settings determine how it is loaded.

## The principle

HolyAgent is ergonomic for agents and for humans, human first: the history, the code and the docs read as a person wrote them, and a person can read, search and review them without knowing which tool made them. This repository takes the commit titles and the code habits of [Elysia](https://github.com/elysiajs/elysia) and [Eden](https://github.com/elysiajs/eden); where a rule below says otherwise, the rule wins. It governs this repository only: the instructions HolyAgent distributes and the messages it writes into other repositories keep following the target repository's own convention.

## The session agent

- The root owns the user request, scope, verification, and version control. Follow the HolyAgent guidance for the active harness. Claude Code uses `packages/integrations/claude/dist/holyagent/agents/holyagent.md`. Pi uses the root prompt assembled by `packages/runtime/src/pi/root-prompt.ts` from the active family. Use the installed HolyAgent integration in Codex; repository skills are not a substitute for it. Handle small, low-risk work directly. Record substantive coordinated work as an Intent and use scoped Assignments when complexity, risk, independent work or review requires it.
- Give every Intent here a ship timing (`--ship`): the release it targets (for example `0.5.2`), `future` for a later release not yet chosen, or `whenever` when it has no priority, and update it when the plan moves. From 0.5.1 on, this repository turns on `intents.requireShip`, which enforces it, so the release scope reads straight from the open Intents.

## Code

- Use Effect for effects and errors, and model failures as tagged errors. In runtime and CLI source, compose with Effect instead of try/catch, `new Promise`, Promise statics or async functions; the linter enforces this (`.oxlintrc.json`). Call `Effect.runPromise` only at integration boundaries.
- Use Effect Schema (`import { Schema } from "effect"`) at every data boundary: decode first with `onExcessProperty: "error"`, then validate domain rules.
- Prefer Bun APIs over Node equivalents, and fall back to `node:` where Bun has none.
- Use the Bun Shell `$` from "bun" wherever a process would be spawned.
- Add only tools that do something Bun and the configured toolchain do not already do. Bun covers the runtime, dependency installation, tests, type checking (`bun check`, TypeScript 7.1), linting (`bun lint`, which reads `.oxlintrc.json` and loads `eslint-plugin-jsdoc` for `require-jsdoc`) and formatting (`bun fmt`, which reads `.oxfmtrc.json`).
- Write JSDoc on every exported or public function, type, type alias and interface. Open with what it does for its caller, and add an `@example` when the input is not obvious.
- In the code a change touches, write as Elysia and Eden do, within the rules above, and leave the rest as it is: no sweeping rewrite, and `.oxfmtrc.json` stays.
  - One `Schema` defines the check and exports its type under the same name (`export type X = typeof X.Type`), and a failure is a small tagged error with only the fields a caller branches on.
  - Prefer web-standard APIs (`fetch`, `Request`, `Response`, `URLSearchParams`) and Bun's own before `node:` modules.
  - Give a module one concern and a short plain name for the noun a reader would search, with no `Manager`, `Helper` or `Util` suffix. Return early on a guard, and let a comment give the reason.
  - Name a test as a short behavior phrase, call the public entry with real objects (a tiny helper beats a mock) and assert what a caller sees; every fix gets a regression test.
  - Elysia's `try/catch`, `any`, `@ts-ignore`, namespaces and fixed test ports do not carry over. Where a cast is unavoidable, write `@ts-expect-error` with its reason on the same line.
- For each published skill, review what its description says the skill does and the concrete situations where the model should load it. Distinguish neighboring skills when useful, with no required opening formula. Edit the canonical description and compare the generated integrations.

## Done

`mise.toml` is the source of commands; `package.json` scripts and the git hooks delegate to it. Run the gates through mise with stable Bun and the locked development dependencies.

- Done means `mise run verify` passes (type-check, lint, format check and tests).
- When plugin sources change, rebuild the generated plugin with `mise run build`; the pre-commit hook runs it too.

## Commits

- Write commit messages and pull request titles in English as `<emoji> <type>(<scope>): <summary>`: Conventional Commits led by an ASCII shortcode, as Elysia writes them, never the Unicode character. The emoji follows the type.

  | Emoji         | Types                                                         |
  | ------------- | ------------------------------------------------------------- |
  | `:tada:`      | `feat`, `perf`, `release`                                     |
  | `:wrench:`    | `fix`                                                         |
  | `:blue_book:` | `docs`                                                        |
  | `:broom:`     | `chore`, `refactor`, `test`, `ci`, `build`, `style`, `revert` |

  The scope is optional and lowercase, for a module or package; `!` after it marks a breaking change. The summary is short, imperative and lowercase, with no final period, and the detail goes in the PR description, for example `:wrench: fix(setup): keep the recorded answers`.

- A PR merges by squash with its title as the commit message, so `branch-model` checks the title, and the `commit-msg` hook in `hk.pkl` checks every commit's first line with the same table (`scripts/commit-title.ts`; merge, revert, fixup, squash and amend subjects pass). A release PR is titled `:tada: release: HolyAgent <version>`, and the version bump commit `:broom: chore(release): bump the version to <version>`.
- Write as the author, in first person or neutral voice, about what the change does and why. Keep agents, Claude, sessions and "the user" out of the text, and leave attribution trailers off.

## Branches and worktrees

- Keep the main checkout on `main` (in a cloud session, the assigned branch, because the session panel shows the primary checkout's diff) and do other branches in git worktrees, for example `../holyagent-<branch-slug>`. Use worktrees to isolate work without changing its intended PR base. The repository's `.claude/settings.json` installs no plugin, so sessions here use whatever HolyAgent the developer installed for themselves.
- `.holyagent/` state lives on its own branch, `holyagent/state`, in one worktree shared by every worktree of the clone, so work branches never carry it and nothing is copied between worktrees. Push `holyagent/state` with plain Git alongside the work branches.
- Run the gates as `bunx --no-install mise run <task>` (see `docs/development.md`). A missing `mise` on PATH is no reason to skip the gates or run Bun steps by hand. Each worktree needs its own `bun install --frozen-lockfile`, because `node_modules` is not shared between worktrees. `bun install` runs the `prepare` step, which installs the repository's mise-managed hk hooks into the shared `.git/hooks`; that is expected.

## The release-branch model

This repository's release convention includes CI checks; HolyAgent's instructions do not carry it.

- Name each ordinary work branch `<type>/<change>` (`feat/`, `fix/`, `docs/`, `chore/` and the like), start it from `dev` and open its PR against `dev`. Group PRs by reason to merge, not by change: small related gains that serve one goal go in one PR as separate commits, and mechanical changes (renames, formatting, dependency bumps) ride with the PR that needs them. Split a piece into its own PR only when it can merge on its own and gains from that (a different risk, a review that needs its own attention, or it unblocks other work). Stack PRs only when the upper PR needs the lower one unmerged, basing it on its predecessor and using GitHub's stacked pull requests (`gh stack`) so it retargets itself when its base merges; send independent changes as sibling PRs on `dev`, outside the stack. There is no cap on PRs or stack depth, and mergeability stays first. The first PR of a release carries its version bump as a separate commit made with `mise run bump:patch` (or `bump:minor`).
- Only the same repository's protected `dev` branch may open a release PR into `main`. It must carry a version strictly newer than `main`. No historical promotion or publication-repair branch is an exception. If strict ancestry cannot pass, stop promotion until the reconcile run on `main` has put `main` into `dev` (fix its failure and rerun it; when a rerun cannot succeed, use the recovery route in `docs/development.md`); never bypass protection by hand.
- `.github/workflows/reconcile.yml` reconciles every squash (see `docs/development.md`, "Reconciling after a squash"). Every PR, release PRs included, merges by squash and `allow_merge_commit` stays off. After a squash into `main`, a GitHub App pushes the content-free `-s ours` merge of `main` onto `dev` (no PR, no file changes), so `main` is an ancestor of `dev` again with no manual step. After a squash into `dev`, each open same-repository PR branch is brought up to date, or gets one comment when the conflict needs judgement. The writes use an App installation token (Contents, Pull requests and Workflows write) minted from the `APP_CLIENT_ID` and `APP_PRIVATE_KEY` secrets of the `reconcile` environment (restricted to `main` and `dev`), because pushes made with `GITHUB_TOKEN` start no workflow and cannot bypass the `dev` ruleset, where the App is the one bypass actor, so no ruleset rule stops it. Anyone who can merge to `dev` or `main` controls code that runs with the App key, and `dev` requires no approving review; treat that access as trust in the key, and rotate the key as `docs/development.md` says. Fix a failing reconcile run before opening the next release PR.
- A publication failure alone does not require a new version. Diagnose and use the documented recovery for the exact artifact. Never downgrade or overwrite an immutable version. A source or artifact change after publication requires a new version through `dev`.
- Protect `main` and `dev` (PRs only, no force push, no deletion; the reconcile App is the one bypass actor on `dev`) and `holyagent-*` tags (no update, no deletion). Required checks are the job ids `check`, `windows`, `installers` and `branch-model`, plus `version` on `main`. Renaming a job drops its check from protection until the ruleset names the new one.
- Work branches run validation through their pull requests. Pushes to `main` and `dev` run validation before publication, which requires a protected branch. Development versions use the commit UTC time and short SHA. Tags never trigger publication.
- Pin every external action to a full commit SHA with a `# vX.Y.Z` comment, and give `contents: write` only to the jobs that tag and release. A moving tag can change what runs with the repository's token; `scripts/workflows.test.ts` checks both rules.

## The version

- The version lives in the root `package.json` only and changes only through `mise run bump:patch` or `bump:minor`, which edit that file alone. `mise run build` copies it to the workspace `package.json` files and `bun.lock` and generates the plugin and marketplace manifests from it, and `scripts/bump-version.test.ts` fails when any copy differs. A hand-edited copy is overwritten by the next build and fails that test, and a second place to bump is how copies drift apart.

## Commits and pull requests

- Never create draft pull requests. Open pull requests ready for review, and leave them unmerged while prerequisites or validation are pending, so every PR is available for review.
- Make each PR's description the report of its changes: what changed and why, how it was checked, and what remains, clear and detailed but short. The description is what a reviewer reads first and what the squash commit carries, so keep the report there, not in a comment, and update it whenever the PR changes; a release PR from `dev` to `main` reports the whole release.
- Review the full work PR against its intended base (normally `dev`, or the lower PR of a stack). Independent changes may use separate PRs to `dev`; another open PR is not a reason to stack, and needing it unmerged is.
- `holyagent-cli vcs` has three commands, `commit`, `pr` and `identity` (the commit author in a cloud session); branches, pushes, merges and CI use plain Git and `gh`. The `commit-msg` hook wired in `hk.pkl` keeps agent attribution out of commits made with plain Git too.
- Pass `holyagent-cli vcs pr --body-file` an unignored file inside the project. Files outside the project or ignored by git are rejected, so a scratch file will not work.
- `holyagent-cli vcs` refuses process words such as "Claude Code" in commit and PR text. Rephrase, or list a genuine domain word in `vcs.allowWords` of `.holyagent/config.json`.
- Start each evidence line of a specialist report with the criterion text, the evidence label or a served goal criterion's id, then a colon and the support. `assignment close --accept` matches the text before the colon after normalizing case, spacing, trailing punctuation, a leading `[blocking]` and a trailing `(dimension)`, so those differences are fine. A line also names a criterion by its number in the brief (`1`, `#1`), by a unique start of its text or by a content-word match that fits exactly one criterion clearly; another criterion's text or an ambiguous paraphrase matches nothing. A support may continue on indented lines below its entry.

## Version-control rules

- The root commits with `holyagent-cli vcs commit` in Claude Code and with plain Git under the configured author in other harnesses. The root uses plain Git and `gh` for branches, pushes, merges and CI, and never force-pushes or pushes to a protected branch without the user's approval. After a denial it stops that line of work and reports a blocker, and does not reach the same result through another tool, because a workaround defeats the boundary the user set. A specialist makes no version-control writes and no edits under `.git/` or `.holyagent/`, and reports its changed paths for the root to record. Apart from the destructive Git commands and `npm publish` that `.claude/settings.json` denies in this repository, and the `destructive-git` hook, which asks before destructive Git and never denies, nothing blocks these writes: the rules are instruction text, restated by hooks that only add context (`docs/hooks.md`).

## Dependencies

- Dependencies change only through the updater: `mise run deps:update` (`--dry-run` previews it, `mise run deps:check` fails when a pin is behind or `mise.lock` is stale). Everything HolyAgent declares or installs is a minimum version, never an exact pin: zeroed carets for npm packages (`pi-packages.json`, `package.json`), a lower-bounded range for PyPI (`pypi-packages.json`) and a major or minor prefix for mise tools; only GitHub Actions stay at a full commit SHA, and `hk.pkl`'s Pkl package URL stays exact because a URL cannot hold a range. A lockfile is not a declaration: `bun.lock` and `mise.lock` (mise's own, enabled by `lockfile = true` in `mise.toml`) record the exact versions those minimums resolved to, with checksums, and `mise.toml` keeps its prefixes. The updater moves the GitHub Actions, the mise tools, the Pi package and PyPI ranges and the `package.json` ranges to the newest stable release line, and refreshes `bun.lock` and `mise.lock`. The Pi host used for development and tests, `@earendil-works/pi-coding-agent` (a caret-range `devDependency` of `packages/integrations/pi`), is not in the package table; it moves with `bun.lock` when the updater's `bun update` runs, and a user's own Pi install is theirs. A hand edit of a pin or of `bun.lock` or `mise.lock` skips the SHA resolution, the checksum recomputation and the prerelease filter, and drifts from what the updater and `scripts/dependency-ranges.test.ts` expect. Dependency ranges follow the rules in [docs/development.md](docs/development.md#dependencies).

## Routing evidence

- Routing evidence (`packages/core/src/routing/data/`, `docs/routing-evidence.md`) is refreshed only by [docs/routing-data-refresh.md](docs/routing-data-refresh.md) (`mise run routing:refresh`), from each benchmark's primary source, with no proxy, estimate or interpolation: a value no source publishes stays `missing`. A hand-edited row or a secondary aggregator (AA's pages included) in place of a primary source is how the old proxy curves crept in. The model follows the full index at max and the effort follows FrontierCode 2.0 per level, labelled "1 of 3 components" wherever it is shown.
- The API price table (`packages/core/src/pricing/data/api-prices.csv`) is refreshed only by [docs/pricing-refresh.md](docs/pricing-refresh.md) (`mise run pricing:refresh`), from each vendor's own pricing page, never by hand: a price no vendor page gives stays `missing`, and a hand-edited row or an aggregator's page in place of the vendor's is refused. The routing data never holds an API price.

## The README

- Keep `README.md` to exactly these sections, in this order: `# HolyAgent` (what it is, as a pitch), `## How do I install it?` (quick install), `## Why HolyAgent?` (the reasons to use it), `## Development` (contributing and the gates), `## Special thanks` (inspirations and projects) and `## License` (points to `LICENSE`). The maintainer set this structure so a reader finds the same things in the same place; detail belongs in `docs/`, which the README links to rather than repeats, so the two cannot drift.
