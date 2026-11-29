# Repository pitfalls

Repository-specific rules live in this file. The active harness's project-instruction settings determine how it is loaded.

## The session agent

- The root owns the user request, scope, verification, and version control. Follow the HolyAgent guidance for the active harness. Claude Code uses `packages/integrations/claude/dist/agents/holyagent.md`. Pi uses the root prompt assembled by `packages/runtime/src/pi/root-prompt.ts` from the active family. For Codex in this checkout, use `.agents/skills/holyagent-workflow/SKILL.md` if native loading is unavailable. Handle small, low-risk work directly. Record substantive coordinated work as an Intent and use scoped Assignments when complexity, risk, independent work or review requires it.

## Code

- Use Effect for effects and errors, and model failures as tagged errors. In runtime and CLI source, compose with Effect instead of try/catch, `new Promise`, Promise statics or async functions; the linter enforces this (`.oxlintrc.json`). Call `Effect.runPromise` only at integration boundaries.
- Use Effect Schema (`import { Schema } from "effect"`) at every data boundary: decode first with `onExcessProperty: "error"`, then validate domain rules.
- Prefer Bun APIs over Node equivalents, and fall back to `node:` where Bun has none.
- Use the Bun Shell `$` from "bun" wherever a process would be spawned.
- Add only tools that do something Bun and the configured toolchain do not already do. Bun covers the runtime, dependency installation and tests; Oxlint with tsrs checks types and lints, and Oxfmt formats.
- Write JSDoc on every exported or public function, type, type alias and interface.
- Start a skill description with the situation, then what the skill does, so a model can tell when to load it.

## Done

`mise.toml` is the source of commands; `package.json` scripts and the git hooks delegate to it. Run the gates through mise with stable Bun and the locked development dependencies.

- Done means `mise run verify` passes (type-check, lint, format check and tests).
- When plugin sources change, rebuild the generated plugin with `mise run build`; the pre-commit hook runs it too.

## Commits

- Follow Conventional Commits, in English.
- Write as the author, in first person or neutral voice, about what the change does and why. Keep agents, Claude, sessions and "the user" out of the text, and leave attribution trailers off.

## Branches and worktrees

- Keep the main checkout on `main` (in a cloud session, the assigned branch, because the session panel shows the primary checkout's diff) and do other branches in git worktrees, for example `../holyagent-<branch-slug>`. Use worktrees to isolate work without changing its intended PR base. Sessions here load the holyagent plugin from this checkout through the directory marketplace in `.claude/settings.json`, so checking out a branch that moves or deletes the plugin folder breaks the running session: every Bash call blocks and workflows fail.
- `.holyagent/` state lives on its own branch, `holyagent/state`, in one worktree shared by every worktree of the clone, so work branches never carry it and nothing is copied between worktrees. Push `holyagent/state` with plain Git alongside the work branches.
- Run the gates as `bunx --no-install mise run <task>` (see `docs/development.md`). A missing `mise` on PATH is no reason to skip the gates or run Bun steps by hand. Each worktree needs its own `bun install --frozen-lockfile`, because `node_modules` is not shared between worktrees. `bun install` runs the `prepare` step, which installs the repository's mise-managed hk hooks into the shared `.git/hooks`; that is expected.

## The release-branch model

This repository's release convention includes CI checks; HolyAgent's instructions do not carry it.

- Start each ordinary work branch from `dev` and open its PR directly against `dev`. Stack PRs only when the project or user explicitly requires it; then base each dependent PR on its named predecessor. Otherwise keep dependent pieces of one delivery as separate commits in one PR; normal release PRs promote `dev` to `main` with a version strictly newer than `main`. The first PR of a release carries its version bump as a separate commit made with `mise run bump:patch` (or `bump:minor`).
- For the 0.3.4 transition, the protected `release/0.3.4/integration` branch may promote version 0.3.4 after reconciling the publication repair already on `main`. Its work PRs come from `release/0.3.4/` branches that carry the same version. The promotion requires the usual checks on `main`.
- For the 0.4.0 ancestry repair only, an exact promotion may use `release/0.4.0/promote/<main SHA>/<dev SHA>/<candidate SHA>` after this policy lands separately on `dev`. Use the read-only [promotion preflight](docs/development.md#exact-040-promotion) before an authorized merge. Keep all existing checks and do not set auto-merge for this exception.
- A deployment failure alone does not require a version bump. For a focused repair of an unpublished release, create `release/<version>/fix/publication-repair` from fresh `main` and squash its PR directly into `main`. The `version` check requires exact main/head version equality and confirmation that the exact npm version is absent. Never downgrade or overwrite an immutable published version. Retry an already published artifact only after verifying identical identity and provenance; product or source changes to a published artifact require a new version.
- Protect `main` and `dev` (PRs only, no force push, no deletion) and `holyagent-*` tags (no update, no deletion). Required checks are the job ids `check`, `windows`, `installers` and `branch-model`, plus `version` on `main`. Renaming a job drops its check from protection until the ruleset names the new one.
- Work branches run validation through their pull requests. Pushes to `main` and `dev` run validation before publication, which requires a protected branch. Development versions use the commit UTC time and short SHA. Tags never trigger publication.
- Pin every external action to a full commit SHA with a `# vX.Y.Z` comment, and give `contents: write` only to the jobs that tag and release. A moving tag can change what runs with the repository's token; `scripts/workflows.test.ts` checks both rules.

## The version

- The version lives in the root `package.json` only and changes only through `mise run bump:patch` or `bump:minor`, which edit that file alone. `mise run build` copies it to the workspace `package.json` files and `bun.lock` and generates the plugin and marketplace manifests from it, and `scripts/bump-version.test.ts` fails when any copy differs. A hand-edited copy is overwritten by the next build and fails that test, and a second place to bump is how copies drift apart.

## Commits and pull requests

- Never create draft pull requests. Open pull requests ready for review, and leave them unmerged while prerequisites or validation are pending, so every PR is available for review.
- Review the full work PR against its intended base (normally `dev`). Independent changes may use separate PRs to `dev`; another open PR is not a reason to stack.
- `holyagent-cli vcs` has three commands, `commit`, `pr` and `identity` (the commit author in a cloud session); branches, pushes, merges and CI use plain Git and `gh`. The `commit-msg` hook wired in `hk.pkl` keeps agent attribution out of commits made with plain Git too.
- Pass `holyagent-cli vcs pr --body-file` an unignored file inside the project. Files outside the project or ignored by git are rejected, so a scratch file will not work.
- `holyagent-cli vcs` refuses process words such as "Claude Code" in commit and PR text. Rephrase, or list a genuine domain word in `vcs.allowWords` of `.holyagent/config.json`.
- Start each evidence line of a specialist report with the criterion text or the evidence label, then a colon and the support. `assignment close --accept` matches the text before the colon after normalizing case, spacing, trailing punctuation, a leading `[blocking]` and a trailing `(dimension)`, so those differences are fine; a paraphrase or another criterion's text matches nothing. A support may continue on indented lines below its entry.

## Version-control rules

- The root commits with `holyagent-cli vcs commit` in Claude Code and with plain Git under the configured author in other harnesses. The root uses plain Git and `gh` for branches, pushes, merges and CI, and never force-pushes or pushes to a protected branch without the user's approval. After a denial it stops that line of work and reports a blocker, and does not reach the same result through another tool, because a workaround defeats the boundary the user set. A specialist makes no version-control writes and no edits under `.git/` or `.holyagent/`, and reports its changed paths for the root to record. Nothing blocks these writes: the rules are instruction text, restated by hooks that only add context (`docs/hooks.md`).

## Dependencies

- Dependencies change only through the updater: `mise run deps:update` (`--dry-run` previews it, `mise run deps:check` fails when a pin is behind). It moves the GitHub Actions, the mise tools (ripgrep and fd included), the exact Pi package pins in `packages/core/src/config/pi-packages.json` and the `package.json` ranges to the newest stable release line, and refreshes `bun.lock`. The Pi host used for development and tests, `@earendil-works/pi-coding-agent` (a caret-range `devDependency` of `packages/integrations/pi`), is not in the pin table; it moves with `bun.lock` when the updater's `bun update` runs, and a user's own Pi install is theirs. A hand edit of a pin or of `bun.lock` skips the SHA resolution, the checksum recomputation and the prerelease filter, and drifts from what the updater and `scripts/dependency-ranges.test.ts` expect. Dependency ranges follow the rules in [docs/development.md](docs/development.md#dependencies). The root development dependency `tsrs` uses a prerelease caret range until a stable version is available.

## The README

- Keep `README.md` to exactly these sections, in this order: `# HolyAgent` (what it is, as a pitch), `## How do I install it?` (quick install), `## Why HolyAgent?` (the reasons to use it), `## Development` (contributing and the gates), `## Special thanks` (inspirations and projects) and `## License` (points to `LICENSE`). The maintainer set this structure so a reader finds the same things in the same place; detail belongs in `docs/`, which the README links to rather than repeats, so the two cannot drift.
