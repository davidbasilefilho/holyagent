# Repository instructions

Mergeability is king, ergonomics is queen, efficiency is princess, and quality is the heir; naturalness is how they all rule.

## Tasks and workspace

[`docs/maintain/development.md`](docs/maintain/development.md) documents setup, commands, hooks, and CI. Every task runs as `bunx --no-install mise run <task>`, and work is done when `mise run verify` passes.

The primary checkout stays on `main`, or in a cloud session on the branch the platform gave. Never commit work on the branch a cloud platform assigned. Other branches live in Git worktrees, each with its own `bun install --frozen-lockfile`. Branch names use `release/<version>/<type>/<change>` for a release and `<type>/<change>` for the rest.

Project records live on the `holyagent/state` branch and are reached only by `holyagent-cli state sync`, never plain Git. Every session, including cloud sessions, may record there and push work branches. Every Intent needs `--ship` set to a version, `future`, or `whenever`. Cloud session titles follow `HolyAgent <version, experiment or feature> (<target branch>)`.

## Code and testing

Follow the code habits of Elysia and Eden in what you touch, without sweeping rewrites. Define validation once as an Effect `Schema` with `export type X = typeof X.Type`. Tagged errors hold only fields that callers branch on. Keep one concern per module with short noun names, avoiding `Manager`, `Helper`, and `Util`.

Prefer web standards and Bun's APIs before `node:`, and put code for Node in `pkg/core/src/platform/`. Use `bun check`, `bun lint`, and `bun fmt` for types, linting, and formatting; use another tool only for a gap they leave. HolyAgent works with the original T3 Code (`pingdotgg/t3code`). Although the maintainer also uses a fork, rely on nothing that exists only in that fork.

Name tests by behavior and call public entries in the same process. Start a new process only to test process behavior; `pkg/runtime/tests/run-cli.ts` does both.

## Blood rewrite

HolyAgent is being rewritten in Blood (`github.com/anomalyco/blood`). Before writing Blood code, read the `blood` skill at [`.claude/skills/blood/SKILL.md`](.claude/skills/blood/SKILL.md) and the compiler's guides (`blood guide style`, `blood guide naming`, and `blood guide traps`). The repository always uses the newest Blood release. When a newer one is out, move to it with `mise run deps:update` as part of the work at hand, follow the `UPGRADE.md` of every release in between, and use what is new where it makes the code simpler or faster instead of only raising the number.

Design each rewritten piece from what the current code does for people and agents, not from its shape. Avoid JavaScript habits: use `@derive(std.Json)` instead of writing JSON by hand, `Option` instead of empty text for a missing value, named failures in `fails` that are never swallowed, and an `enum` where fields could contradict each other. Mark items `priv` or `pub`, and search `std` and Blood packages before writing a helper. Prove each rewritten part with a test that gives both versions the same input and compares what they do, as `apps/holyagent/tests/hooks.test.ts` does.

## Commits and pull requests

Commit and pull request titles follow `<emoji> <type>(<scope>): <summary>` using ASCII shortcodes, scopes from `scripts/commit-title.ts`, and first person or neutral voice, with no mention of agents, sessions, or users. Other repositories keep their own convention. Claude Code commits with `holyagent-cli vcs commit`, and other hosts commit with plain Git under the configured author. Specialists write nothing to version control, `.git/`, or `.holyagent/`.

Pull requests open ready, never draft. Keep the description current as the report of what changed and why, how it was checked, and what remains, because the squash merge carries it. Gains for one goal belong in separate commits of one pull request, and a stack (`gh stack`) is used only when a change needs one that is not merged yet.

## Releases

For releases, `dev` holds the newest version, `next` holds the version one behind, and `main` holds the stable version two behind; each release moves all three. Normal work goes to `dev`, and a pull request goes to `next` only for a fix that blocks its release.

Once `next` has been in use and has passed its checks, open its release pull request to `main`. The new version goes into `dev` only after the automatic Reconcile job has moved `next` to `dev`, or `next` would skip a version. After a merge into `next` or `main`, inspect that job: read its conflict comments, send fixes that did not merge to `dev` by pull request, and mend a failed run before the next release.

Never bypass branch protection. Whoever can merge controls code that uses the Reconcile job's GitHub App key, so granting merge access trusts them with it. A published version is never overwritten or lowered. If only publication failed, publish the same artifact again; any change after publication takes a new version through `dev` with `mise run bump:patch` or `bump:minor`.

## Managed files and data

A value in two places has one source and a test that fails on drift. Generated files, lockfiles, versions, routing CSVs, and the API price table change only through their tasks. Text that agents read, this file included, is written whole by the clean-room writer and never patched; [`pkg/runtime/AGENTS.md`](pkg/runtime/AGENTS.md) explains it and a test refuses hand edits. [`README.md`](README.md) stays short, links to `docs/`, and uses emoji only on section headings.

Dependencies change only with `mise run deps:update`, which wins over the `upgrade-deps` and `bun-prefs` skills.

Routing evidence changes only with `mise run routing:refresh <new-empty-scratch-dir>`, following [`docs/maintain/routing-data-refresh.md`](docs/maintain/routing-data-refresh.md). It uses the publisher's own scores first, cost from MyPriors, and the index method from AA, while unpublished values stay `missing`. Only `pkg/core/src/routing/coding-index.ts` estimates a gap, and any estimate is always marked. The routed model follows the full index at `max`, and effort follows FrontierCode 2.0, shown with the label `"1 of 3 components"`.

API prices change only with `mise run pricing:refresh <new-empty-scratch-dir>`, following [`docs/maintain/pricing-refresh.md`](docs/maintain/pricing-refresh.md), from each vendor's own page. Unpublished prices stay `missing`, and routing data holds no API prices.
