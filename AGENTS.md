# Repository instructions

Mergeability is king, ergonomics is queen, efficiency is princess, and quality is the heir; naturalness is how they all rule.

Setup, commands, hooks, and CI are documented in [`docs/maintain/development.md`](docs/maintain/development.md). Run every task as `bunx --no-install mise run <task>`. Work is done when `mise run verify` passes.

## Branches and state

Keep the primary checkout on `main`, or in a cloud session on the branch the platform gave. Create other branches in Git worktrees, each with its own `bun install --frozen-lockfile`. Name release branches `release/<version>/<type>/<change>` and other branches `<type>/<change>`. Never commit work on the branch a cloud platform assigned.

Project records live on the `holyagent/state` branch and are reached only with `holyagent-cli state sync`, never with plain Git. Every session, including cloud sessions, may record work there and push work branches. Every Intent requires `--ship` set to a version, `future`, or `whenever`. Title cloud sessions `HolyAgent <version, experiment or feature> (<target branch>)`.

## Code

Follow the habits of Elysia and Eden in code you touch, without sweeping rewrites. Define validation once as an Effect `Schema` with `export type X = typeof X.Type`. Give tagged errors only the fields callers branch on. Keep one concern per module, named by a short noun without `Manager`, `Helper`, or `Util`. Name tests by behavior and call public entries in the same process; use a new process only to test process behavior, and `pkg/runtime/tests/run-cli.ts` supports both.

Prefer web standards and Bun's APIs over `node:`, and place Node-specific code in `pkg/core/src/platform/`. Use `bun check`, `bun lint`, and `bun fmt` for types, lint, and formatting; use another tool only for a gap they leave. HolyAgent works with the original T3 Code (`pingdotgg/t3code`); the maintainer also uses a fork, and nothing that exists only there may be relied on.

When a value stands in two places, keep one source and add a test that fails when they drift apart. Change generated files, lockfiles, versions, routing CSVs, and the API price table only through their tasks, never by hand. Any text that agents read, including this file, is written whole by the clean-room writer and never patched; [`pkg/runtime/AGENTS.md`](pkg/runtime/AGENTS.md) explains how, and a test refuses hand edits.

## Blood

HolyAgent is being rewritten in Blood (`github.com/anomalyco/blood`). Before writing Blood code, read the `blood` skill in [`.claude/skills/blood/SKILL.md`](.claude/skills/blood/SKILL.md) and the compiler guides (`blood guide style`, `blood guide naming`, `blood guide traps`).

Design each rewritten piece from what the current code does for people and agents rather than from its shape. Leave JavaScript habits behind: use `@derive(std.Json)` instead of writing JSON by hand, `Option` instead of empty text for a missing value, named failures in `fails` without swallowing them, and an `enum` where fields could contradict each other. Mark items `priv` or `pub`, and search `std` and Blood packages before writing a helper. Prove each rewritten part with a test that gives both versions the same input and compares what they do, as [`apps/holyagent/tests/hooks.test.ts`](apps/holyagent/tests/hooks.test.ts) does.

## Commits and pull requests

Format commit and pull request titles as `<emoji> <type>(<scope>): <summary>` using ASCII shortcodes and the scopes in `scripts/commit-title.ts`, written in the first person or neutral voice without mentioning agents, sessions, or users. Other repositories keep their own convention. Claude Code commits with `holyagent-cli vcs commit`, and other hosts commit with plain Git under the configured author. Specialists write nothing to version control and nothing under `.git/` or `.holyagent/`.

Open pull requests ready for review, never as drafts. Keep the description current as the report of what changed and why, how it was checked, and what remains, because the squash merge carries it. Group gains that serve one goal as separate commits in one pull request, and use a stack (`gh stack`) only when a change needs one that has not merged yet.

## Releases

The `dev` branch holds the newest version, `next` is one version behind, and `main` is stable, two behind; each release moves all three. Send normal work to `dev`, and open a pull request to `next` only for a fix that blocks its release.

Once `next` has been in use and passed its checks, open its release pull request to `main`. Put the new version into `dev` only after the automatic Reconcile job has moved `next` to `dev`, or `next` would skip a version. After a merge into `next` or `main`, inspect that job: read its conflict comments, send fixes that did not merge to `dev` by pull request, and mend a failed run before the next release.

Never bypass branch protection. Whoever can merge controls code that uses the Reconcile job's GitHub App key, so granting merge access means trusting them with that key. Never overwrite or lower a published version. When only publication failed, publish that same artifact again; any change after publication gets a new version through `dev` with `mise run bump:patch` or `bump:minor`.

## Data and docs

Change dependencies only with `mise run deps:update`, which wins over the `upgrade-deps` and `bun-prefs` skills.

Change routing evidence only with `mise run routing:refresh <new-empty-scratch-dir>`, following [`docs/maintain/routing-data-refresh.md`](docs/maintain/routing-data-refresh.md). Take the publisher's own scores first, cost from MyPriors, and the index method from AA, and leave unpublished values as `missing`. Only `pkg/core/src/routing/coding-index.ts` estimates a gap, always marked. The routed model follows the full index at `max`, and the effort follows FrontierCode 2.0, shown with the label `"1 of 3 components"`.

Change API prices only with `mise run pricing:refresh <new-empty-scratch-dir>`, following [`docs/maintain/pricing-refresh.md`](docs/maintain/pricing-refresh.md), from each vendor's own page. Leave unpublished prices as `missing`, and keep API prices out of routing data.

Keep `README.md` short and linked to `docs/`, with emoji only on section headings.
