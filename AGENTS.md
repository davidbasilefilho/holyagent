# Repository pitfalls

Repository-specific rules live in this file. The active harness's project-instruction settings determine how it is loaded.

## The principle

> mergeability is king as ergonomics is queen and as efficiency is princess and as quality is the heir, and naturalness is how they all rule

Naturalness is having the right behavior without ceremony. When one of these pulls against mergeability, mergeability wins.

HolyAgent is ergonomic for agents and for humans, human first: the history, the code and the docs read as a person wrote them, and a person can read, search and review them without knowing which tool made them. This repository takes the commit titles and the code habits of [Elysia](https://github.com/elysiajs/elysia) and [Eden](https://github.com/elysiajs/eden); where a rule below says otherwise, the rule wins. It governs this repository only: the instructions HolyAgent distributes and the messages it writes into other repositories keep following the target repository's own convention.

## Consistency

- Do the same thing the same way everywhere, in titles, names, commands, texts, pages, tests and code, so that when two things differ, the difference means something.
- Before you add something, look at how the repository already does it and follow that. When that way is bad, change it everywhere or leave it; never leave two ways.
- A list or a rule that has to agree in two places has one source and a test that fails when the other drifts, as the title pattern of `scripts/commit-title.ts` and its copy in the workflow do.

## The session agent

- The root owns the user request, scope, verification, and version control. Follow the HolyAgent guidance for the active harness. Claude Code uses the root agent of the HolyAgent plugin the developer installed; `packages/integrations/claude/dist/holyagent/agents/holyagent.md` is this checkout's build of it. Pi uses the root prompt assembled by `packages/runtime/src/pi/root-prompt.ts` from the active family. Use the installed HolyAgent integration in Codex; repository skills are not a substitute for it.
- Give every Intent here a ship timing (`--ship`): the release it targets (for example `0.5.2`), `future` for a later release not yet chosen, or `whenever` when it has no priority, and update it when the plan moves. This repository sets `intents.requireShip`, which enforces it, so the release scope reads straight from the open Intents.

## Code

- Use Effect for effects and errors, and model failures as tagged errors. In runtime and CLI source, compose with Effect instead of try/catch, `new Promise`, Promise statics or async functions; the linter enforces this (`.oxlintrc.json`). Call `Effect.runPromise` only at integration boundaries.
- Use Effect Schema (`import { Schema } from "effect"`) at every data boundary: decode first with `onExcessProperty: "error"` (`scripts/source-policy.test.ts` lists the decodes that stay open, with why), then validate domain rules.
- Prefer Bun APIs over Node equivalents, and fall back to `node:` where Bun has none.
- Runtime and CLI source starts a process through `spawnProcess` or `spawnProcessSync` from `packages/core/src/platform/process.ts` (Bun's own spawn on Bun, `child_process` on Node, so the code also runs on the Node fallback); scripts and tests use the Bun Shell `$` from "bun". `bun lint` fails a direct `child_process` import or `Bun.spawn` outside the files `.oxlintrc.json` frees from the ban, and `scripts/source-policy.test.ts` lists each of them with its reason, so a file that has to spawn directly is added to both.
- Add only tools that do something Bun and the configured toolchain do not already do. Bun covers the runtime, dependency installation, tests, type checking (`bun check`, TypeScript 7.1), linting (`bun lint`, which reads `.oxlintrc.json` and loads `eslint-plugin-jsdoc` for `require-jsdoc`) and formatting (`bun fmt`, which reads `.oxfmtrc.json`). Where the `bun-stack-prefs` skill names other tools, this list wins.
- Write JSDoc on every exported or public function, type, type alias and interface. Open with what it does for its caller, and add an `@example` when the input is not obvious.
- In the code a change touches, write as Elysia and Eden do, within the rules above, and leave the rest as it is: no sweeping rewrite, and `.oxfmtrc.json` stays.
  - One `Schema` defines the check and exports its type under the same name (`export type X = typeof X.Type`), and a failure is a small tagged error with only the fields a caller branches on.
  - Prefer web-standard APIs (`fetch`, `Request`, `Response`, `URLSearchParams`) and Bun's own before `node:` modules.
  - Give a module one concern and a short plain name for the noun a reader would search, with no `Manager`, `Helper` or `Util` suffix. Return early on a guard, and let a comment give the reason.
  - Name a test as a short behavior phrase, call the public entry with real objects (a tiny helper beats a mock) and assert what a caller sees; a bug fix gets the one test that reproduces the bug.
  - Elysia's `try/catch`, `any`, `@ts-ignore`, namespaces and fixed test ports do not carry over: lint and `scripts/source-policy.test.ts` fail on them, because a failure is a value and a test takes a free port. Where a cast is unavoidable, `@ts-expect-error` carries its reason.
- For each published skill, review what its description says the skill does and the concrete situations where the model should load it. Distinguish neighboring skills when useful, with no required opening formula. Edit the canonical description and compare the generated integrations.

## Done

`mise.toml` is the source of commands; `package.json` scripts and the git hooks delegate to it. Run the gates through mise with stable Bun and the locked development dependencies.

- Done means `mise run verify` passes (type-check, lint, format check and tests). CI runs the same checks in parallel jobs, and on a pull request into `dev` only the tests the change can affect. Before a push, run the type-check, the lint and the tests of what changed, which take seconds, without getting in the way of whoever is using the machine; leave the full suite to CI.
- A test earns its place by catching a failure that matters and that no other test, the type-check or the build would. Extend the test that already covers a case, put the cases of one behavior in one table, and remove the tests your change left without a purpose. A change of text, names or configuration gets none, and no test pins wording: that a requirement reached every model family is checked by the coverage table (`packages/runtime/src/instructions/coverage.ts`) alone. How deep a test goes follows the damage its failure would do. Every test costs its time on each later change, so call the code in the test's own process and start a new one only where the process itself is what is tested (`packages/runtime/tests/run-cli.ts` runs the CLI both ways). The build step of CI compares the generated files, so no test repeats that.
- When plugin sources change, rebuild the generated plugin with `mise run build`.

## Commits

- Write commit messages and pull request titles in English as `<emoji> <type>(<scope>): <summary>`: Conventional Commits led by an ASCII shortcode, as Elysia writes them, never the Unicode character. The scope is optional and comes from the list in `scripts/commit-title.ts`, which says what each covers, so one part of the project has one name: `designbench` is the rounds and the judge, `designbench-app` the site. Add a scope there before you use it. A title that does not fit is refused with the emoji and type pairs, the scopes and an example (the `commit-msg` hook and the `branch-model` check run that script's rules). The summary is short, imperative and lowercase, with no final period, and the detail goes in the PR description.
- A PR merges by squash with its title as the commit message, so the title follows the same grammar. A release PR is titled `:tada: release: HolyAgent <version>`, and the version bump commit `:broom: chore(release): bump the version to <version>`.
- Write as the author, in first person or neutral voice, about what the change does and why. Keep agents, Claude, sessions and "the user" out of the text and leave attribution trailers off: only `holyagent-cli vcs` refuses those words, and other harnesses commit with plain Git.

## Branches and worktrees

- Keep the main checkout on `main` (in a cloud session, the assigned branch, because the session panel shows the primary checkout's diff) and do other branches in git worktrees, for example `../holyagent-<branch-slug>`. Use worktrees to isolate work without changing its intended PR base. The repository's `.claude/settings.json` installs no plugin, so sessions here use whatever HolyAgent the developer installed for themselves.
- `.holyagent/` state lives on its own branch, `holyagent/state`, in one worktree shared by every worktree of the clone, so work branches never carry it and nothing is copied between worktrees. `holyagent-cli state sync` pushes `holyagent/state` and brings in the remote's records; never run plain Git on that branch (the `state-mode` skill). Every session here records its work there and pushes that branch, a cloud session limited to one work branch included: the maintainer gave that permission, for this branch alone.
- Run the gates as `bunx --no-install mise run <task>` (see `docs/maintain/development.md`). A missing `mise` on PATH is no reason to run Bun steps by hand. Each worktree needs its own `bun install --frozen-lockfile`, because `node_modules` is not shared between worktrees. `bun install` runs the `prepare` step, which installs the repository's mise-managed hk hooks into the shared `.git/hooks`; that is expected.

## The release-branch model

This repository's release convention includes CI checks; HolyAgent's instructions do not carry it.

- Name each work branch `release/<version>/<type>/<change>` by the release it ships in, for example `release/0.5.2/feat/telemetry-v2` (the Intent's `--ship`), or `<type>/<change>` when no release is chosen yet; the type is `feat`, `fix`, `docs`, `chore` and the like. Start it from the branch of the version it ships in and open its PR there: `next` for the current version, `dev` for the one after it (the next bullet). Group PRs by reason to merge, not by change: small related gains that serve one goal go in one PR as separate commits, and mechanical changes (renames, formatting, dependency bumps) ride with the PR that needs them. Split a piece into its own PR only when it can merge on its own and gains from that (a different risk, a review that needs its own attention, or it unblocks other work). Stack PRs only when the upper PR needs the lower one unmerged, basing it on its predecessor and using GitHub's stacked pull requests (`gh stack`) so it retargets itself when its base merges; send independent changes as sibling PRs on `dev`, outside the stack. There is no cap on PRs or stack depth, and mergeability stays first. The first PR of a release carries its version bump as a separate commit made with `mise run bump:patch` (or `bump:minor`).
- `next` closes the current version and `dev` develops the one after it. What merges into `next` reaches `dev` by itself (`docs/maintain/development.md`, "From `next` to `dev`"), and where both changed the same lines the version from `dev` stays, so the version in development is not overwritten. That is the usual answer, not a strict one: after a merge into `next`, read the comment that names those files, and where the fix is still missing on `dev`, or the version from `next` or `main` is the better one, say why and bring it with a PR. A version passes from `dev` to `next` with a PR when there is work for the version after it to start on `dev`; `dev` then takes the version bump.
- A release PR into `main` comes from `next` alone, with a strictly newer version; `branch-model` and `version` refuse anything else and say why. If strict ancestry cannot pass, stop promotion until the reconcile run on `main` has put `main` into `next` (fix its failure and rerun it; when a rerun cannot succeed, use the recovery route in `docs/maintain/development.md`); never bypass protection by hand.
- `.github/workflows/reconcile.yml` reconciles every squash (`docs/maintain/development.md`, "Reconciling after a squash"), so every PR, release PRs included, merges by squash and `allow_merge_commit` stays off. Its writes use a GitHub App token because pushes made with `GITHUB_TOKEN` start no workflow and cannot bypass the `dev` ruleset, where the App is the one bypass actor. Anyone who can merge to `dev`, `next` or `main` controls code that runs with the App key, and `dev` requires no approving review; treat that access as trust in the key, and rotate the key as `docs/maintain/development.md` says. Fix a failing reconcile run before opening the next release PR.
- A publication failure alone does not require a new version. Diagnose and use the documented recovery for the exact artifact. Never downgrade or overwrite an immutable version. A source or artifact change after publication requires a new version through `dev`.
- Protect `main`, `next` and `dev` (PRs only, no force push, no deletion; the reconcile App is the one bypass actor on `next` and `dev`) and `holyagent-*` tags (no update, no deletion). `scripts/workflows.test.ts` pins the required check job ids. Renaming a job drops its check from protection until the ruleset names the new one.
- Work branches run validation through their pull requests. Pushes to `main` and `dev` run validation before publication, which requires a protected branch. Development versions use the commit UTC time and short SHA. Tags never trigger publication.
- External actions are pinned to a full commit SHA and only the jobs that tag and release hold `contents: write`, because a moving tag can change what runs with the repository's token; `scripts/workflows.test.ts` fails on a breach.

## The version

- The version lives in the root `package.json` only and changes only through `mise run bump:patch` or `bump:minor`, which edit that file and then run the build that copies it everywhere else, so commit the whole result. A hand-edited copy is overwritten by the next build, and a second place to bump is how copies drift apart. The Claude Code manifests name no version, because one there keeps everybody on `dev` at the copy they have: Claude Code uses the commit, and the plugin's own version is in its `scripts/version.txt`.

## Commits and pull requests

- Never create draft pull requests. Open pull requests ready for review, and leave them unmerged while prerequisites or validation are pending, so every PR is available for review.
- Make each PR's description the report of its changes: what changed and why, how it was checked, and what remains, clear and detailed but short. The description is what a reviewer reads first and what the squash commit carries, so keep the report there, not in a comment, and update it whenever the PR changes; a release PR from `next` to `main` reports the whole release.
- Review the full work PR against its intended base (normally `dev`, or the lower PR of a stack). Independent changes may use separate PRs to `dev`; another open PR is not a reason to stack, and needing it unmerged is.
- List a genuine domain word that the commit and PR text check refuses (it names the phrase, not this remedy) in `vcs.allowWords` of `.holyagent/config.json`.

## Version-control rules

- The root commits with `holyagent-cli vcs commit` in Claude Code and with plain Git under the configured author in other harnesses. A specialist makes no version-control writes and no edits under `.git/` or `.holyagent/`, and reports its changed paths for the root to record. Apart from the destructive Git commands and `npm publish` that `.claude/settings.json` denies in this repository, nothing blocks these writes: the rules are instruction text, restated by hooks that only add context (`docs/guide/hooks.md`).

## Dependencies

- Dependencies change only through the updater, also where the `upgrade-deps` or `bun-prefs` skill describes another way: `mise run deps:update` (`--dry-run` previews it, `mise run deps:check` fails when a pin is behind or `mise.lock` is stale). Everything HolyAgent declares or installs is a minimum version, never an exact pin: zeroed carets for npm packages (`pi-packages.json`, `package.json`), a lower-bounded range for PyPI (`pypi-packages.json`) and a major or minor prefix for mise tools; only GitHub Actions stay at a full commit SHA, `hk.pkl`'s Pkl package URL stays exact because a URL cannot hold a range, and the npm CLI of `.github/workflows/pr.yml` stays exact because its checksum names one archive. A lockfile is not a declaration: `bun.lock` and `mise.lock` (mise's own, enabled by `lockfile = true` in `mise.toml`) record the exact versions those minimums resolved to, with checksums, and `mise.toml` keeps its prefixes. The updater moves the GitHub Actions, the mise tools, that npm CLI with its checksum, the Pi package and PyPI ranges and the `package.json` ranges to the newest stable release line, and refreshes `bun.lock` and `mise.lock`. The Pi host used for development and tests, `@earendil-works/pi-coding-agent` (a caret-range `devDependency` of `packages/integrations/pi`), is not in the package table; it moves with `bun.lock` when the updater's `bun update` runs, and a user's own Pi install is theirs. A hand edit of a pin or of `bun.lock` or `mise.lock` skips the SHA resolution, the checksum recomputation and the prerelease filter, and drifts from what the updater and `scripts/dependency-ranges.test.ts` expect. Dependency ranges follow the rules in [docs/maintain/development.md](docs/maintain/development.md#dependencies).

## Routing evidence

- Routing evidence (`packages/core/src/routing/data/`, `docs/reference/routing-evidence.md`) is refreshed only by [docs/maintain/routing-data-refresh.md](docs/maintain/routing-data-refresh.md) (`mise run routing:refresh`), measured first: scores from each benchmark's own publisher, cost from MyPriors, the index method from AA. A value no source publishes stays `missing` in the CSVs. Only the gap in the index per effort is estimated, by `packages/core/src/routing/coding-index.ts` from the recorded rows, AA's own component runs included; an estimate always carries its mark, never replaces a measured value and is never written by hand. A hand-edited row, or an aggregator's or AA's number in place of a publisher's score, is how the old unmarked curves crept in. The model follows the full index at max and the effort follows FrontierCode 2.0 per level, labelled "1 of 3 components" wherever it is shown.
- The API price table (`packages/core/src/pricing/data/api-prices.csv`) is refreshed only by [docs/maintain/pricing-refresh.md](docs/maintain/pricing-refresh.md) (`mise run pricing:refresh`), from each vendor's own pricing page, never by hand: a price no vendor page gives stays `missing`, and a hand-edited row or an aggregator's page in place of the vendor's is refused. The routing data never holds an API price.

## The README

- `scripts/readme.test.ts` pins the sections of `README.md`, in this order: `# HolyAgent` (the pitch, centered like Elysia's, with no image), `## 📦 How do I install it?`, `## 💡 Why HolyAgent?`, `## 🔧 Development`, `## ❤️ Special thanks` and `## 📄 License`. An emoji marks a section heading only, never an item, and a `###` subsection may sit inside a section. The maintainer set this structure so a reader finds the same things in the same place; detail belongs in `docs/`, which the README links to rather than repeats, so the two cannot drift.
