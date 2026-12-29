# Repository instructions

Mergeability is king, ergonomics is queen, efficiency is princess, and quality is the heir; naturalness is how they all rule.

Full setup, commands, hooks, and CI details live in [docs/maintain/development.md](docs/maintain/development.md).

## Session setup, state, and worktrees

- Use the installed HolyAgent integration for your host rather than treating `.claude/skills/` as a substitute.
- Keep the primary checkout on `main` (or the platform-assigned branch in a cloud session) and develop other branches in git worktrees, running `bun install --frozen-lockfile` in each worktree.
- State lives on `holyagent/state` (`branch` mode); sync with `holyagent-cli state sync` and never run plain Git on that branch. Every session—including cloud sessions limited to one work branch—has maintainer permission to record work there and push `holyagent/state`, and to create and push work branches (`release/<version>/<type>/<change>` for a targeted release, or `<type>/<change>` otherwise; never commit work on the cloud platform's assigned branch). Cloud session titles follow `HolyAgent <version, experiment or feature> (<target branch>)`.
- Every Intent requires `--ship` (a release version, `future`, or `whenever`).

## Code and verification

- Follow Elysia/Eden habits on code you touch (no sweeping rewrites): define validation once as Effect `Schema` and export `export type X = typeof X.Type`; keep tagged errors small with only fields callers branch on; keep one concern per module with short noun names (no `Manager`, `Helper`, or `Util` suffixes); use early returns with brief reason comments when non-obvious; name tests with short behavior phrases and call public entries with real objects in-process (spawn a new process only when testing process behavior—`pkg/runtime/tests/run-cli.ts` supports both).
- Prefer web-standard APIs and Bun APIs over `node:`; isolate Node-fallback code in `pkg/core/src/platform/`. Bun built-ins (`bun check`, `bun lint`, `bun fmt`) cover type checking, linting, and formatting—add another tool only for a gap they do not cover.
- Target the original T3 Code (`pingdotgg/t3code`); the maintainer also uses a fork, and nothing that exists only in the fork may be relied on.
- Any value duplicated across two places needs one source and a drift test.
- Run all tasks through `bunx --no-install mise run <task>`, and never hand-edit generated files, lockfiles, versions, routing CSVs, or API price CSVs. Done means `mise run verify` passes; before pushing, run type-check, lint, and tests for changed code without overloading the machine.
- Before editing model-facing instruction text, open `instruction-writing` and read [pkg/runtime/AGENTS.md](pkg/runtime/AGENTS.md). Published skill descriptions live in `pkg/runtime/src/instructions/skill-catalog.ts`; compare generated host packages after editing.

## Blood

- HolyAgent is being rewritten in Blood (`github.com/anomalyco/blood`). Before writing Blood code, open the `blood` skill ([.claude/skills/blood/SKILL.md](.claude/skills/blood/SKILL.md)) and follow the guides that ship with the compiler (`blood guide style`, `blood guide naming`, `blood guide traps`).
- Design each piece from what the existing code does for people and agents, not from its shape, so it reads as Blood rather than a translation of TypeScript.
- Leave JavaScript data and error habits behind: put `@derive(std.Json)` on a struct instead of building or reading JSON by hand; use `Option` instead of empty text or a flag for a missing value; declare named failures in `fails` instead of swallowing a failure or turning it into a default; and use an `enum` instead of a struct whose fields can contradict each other.
- Mark items explicitly (`priv` for internal, `pub` for exported) instead of leaving them unmarked, and check `std` and Blood packages instead of writing a helper by hand when one already exists.
- Both languages share the repository—programs in `apps/` and parts in `pkg/`—and `mise run check` and `mise run lint` cover both. Prove each rewritten part with a test that gives the Blood and JavaScript versions the same input and compares what they do, as [apps/holyagent/tests/hooks.test.ts](apps/holyagent/tests/hooks.test.ts) does.

## Commits, pull requests, and releases

- Follow this repository's ASCII-shortcode commit and pull request titles (`<emoji> <type>(<scope>): <summary>`, scopes in `scripts/commit-title.ts`, first-person or neutral voice with no agent, session, or user references). Distributed instructions and commits in other repositories follow each target repository's own convention.
- Commit with `holyagent-cli vcs commit` in Claude Code and plain Git under the configured author elsewhere. Specialists make no VCS writes and no edits under `.git/` or `.holyagent/`.
- Never open draft pull requests; open ready for review and keep the report (what changed and why, how checked, what remains) updated in the pull request description, since squash merges carry it.
- Group related gains serving one goal into one pull request as separate commits, carrying mechanical changes in the pull request that needs them. Stack pull requests (`gh stack`) only when the upper depends on the lower unmerged; keep independent changes as sibling pull requests.
- Branches `dev` (newest), `next` (one version behind), and `main` (stable, two behind) are release channels; each release moves all three. Work on a `dev` release branch; open a `next` PR only for fixes blocking its release. Once `next` has been in use and passed checks, merge its release PR to `main`; merge the new version into `dev` only after the automatic reconcile job (syncing the branches) moves `next` to `dev`, or `next` skips a version. After merging to `next` or `main`, check that job: read conflict comments, bring unmerged fixes to `dev` by PR, and fix failed runs before the next release PR. Never bypass branch protection manually. Whoever can merge controls code using that job's GitHub App key; giving merge access is trusting them with that key.
- A published version is never overwritten or lowered: a publication failure alone recovers that exact artifact without changing the version, while any source or artifact change after publication gets a new version through `dev` (`mise run bump:patch` or `bump:minor`).

## Dependencies, data tables, and README

- Change dependencies only via `mise run deps:update` (overrides `.claude/skills/upgrade-deps` and `bun-prefs`).
- Refresh routing evidence only via `mise run routing:refresh <new-empty-scratch-dir>` ([docs/maintain/routing-data-refresh.md](docs/maintain/routing-data-refresh.md)): publisher scores first, cost from MyPriors, index method from AA, and unpublished values stay `missing`. Only `pkg/core/src/routing/coding-index.ts` estimates missing gaps—always marked, never replacing measured values, never hand-written. Routed model follows the full index at `max`; effort follows FrontierCode 2.0 labelled `"1 of 3 components"` wherever shown.
- Refresh API prices only via `mise run pricing:refresh <new-empty-scratch-dir>` ([docs/maintain/pricing-refresh.md](docs/maintain/pricing-refresh.md)) from each vendor's own pricing page, never by hand or from an aggregator; unpublished prices stay `missing`, and routing data never holds API prices.
- Keep `README.md` concise, put detail in `docs/` with links, and use emoji on section headings only (never items).
