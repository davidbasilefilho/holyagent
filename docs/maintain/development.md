# Development

This page is for working on HolyAgent itself: setting up a clone, finding your way around, running the checks and getting a change released. The rules every change follows are in [AGENTS.md](../../AGENTS.md). This page explains the tools behind them.

## Start here

Install [mise](#getting-mise), then run this in a fresh clone:

```sh
bunx --no-install mise install
bun install --frozen-lockfile
bunx --no-install mise run verify
```

After that, a normal change goes like this:

1. Branch from `next` for the current version, or from `dev` for the one after it ([branches](#branches-ci-and-releases)), as `release/<version>/<type>/<change>`, or as `<type>/<change>` when the change has no release yet.
2. While you work, run the tests your change affects: `mise run test:impact -- --base origin/dev`, or `bun test <files>`.
3. If you changed the sources of a plugin, run `mise run build` and commit what it generates.
4. **Done means `mise run verify` passes.** It runs every check and the whole test suite, and changes no file.
5. Open a pull request against the branch you started from, with a title like `:wrench: fix(setup): keep the recorded answers` ([titles](#titles)).

Leave no process running behind you. A test that outlives its task holds memory that other work on the machine needs.

## Getting mise

mise installs the tools this repository uses, at the versions `mise.lock` records, and runs its commands. Install it natively. On Windows, run `winget install --id jdx.mise --exact`. Elsewhere, follow [mise's guide](https://mise.jdx.dev/getting-started.html). CI uses `jdx/mise-action`.

Do not use the npm wrapper: its Windows package is not available, and its install hook makes `bun i` fail. `bunx --no-install mise` finds the mise on your PATH and never downloads the wrapper.

Bun 1.5 or later already has the type checker, the linter and the formatter. `bun install --frozen-lockfile` adds only `eslint-plugin-jsdoc` to them, the one lint plugin loaded from `node_modules`.

A development install also sets up the [Git hooks](#git-hooks), through `bun scripts/prepare-dev.ts`. It does so only when `eslint-plugin-jsdoc` and native mise are there, so an install without development dependencies, such as Pi's from a release tag, works without them.

## Commands

`mise.toml` is the one source of commands. The `package.json` scripts and the Git hooks call it. Run a task with `bunx --no-install mise run <task>`, so it uses the Bun that `mise.lock` records.

| Task                                                      | What it does                                                                                                     |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `verify`                                                  | `verify:static` and `test`. Changes nothing                                                                      |
| `verify:static`                                           | Everything but the suite: `check`, `lint`, `lint:workflows`, `fmt:check` and `test:node`                         |
| `check`                                                   | `bun check`: type-checks the whole project                                                                       |
| `lint`, `lint:fix`                                        | `bun lint`, type-aware. `lint:fix` also fixes, and takes file names                                              |
| `lint:workflows`                                          | `arbitre`: checks the GitHub workflows                                                                           |
| `fmt`, `fmt:check`                                        | `bun fmt`: formats in place (takes file names), or only checks                                                   |
| `test`                                                    | The whole suite, `bun test --parallel`                                                                           |
| `test:impact`                                             | Only the tests a change can affect ([how it chooses](#testing-what-a-change-affects))                            |
| `test:node`                                               | The `*.node.test.ts` files on Node ([why](#code-that-runs-on-node))                                              |
| `test:os`                                                 | The tests whose result can depend on the operating system                                                        |
| `test:timings`                                            | Runs the suite and rewrites `scripts/test-timings.json`                                                          |
| `build`                                                   | Generates the Claude Code, Codex and Pi packages from their sources                                              |
| `instructions:scaffold`                                   | Adds missing instruction files to every model family, empty ([instruction text](#instruction-text))              |
| `bump:patch`, `bump:minor`                                | Raises the version, then builds ([versioning](#versioning))                                                      |
| `deps:update`, `deps:check`                               | Moves every dependency to its newest stable release, or fails when one is behind ([dependencies](#dependencies)) |
| `routing:refresh`                                         | Rebuilds the routing data ([guide](routing-data-refresh.md))                                                     |
| `pricing:refresh`                                         | Rebuilds the API price table ([guide](pricing-refresh.md))                                                       |
| `benchmark`                                               | Runs the frontend benchmark ([guide](benchmark.md))                                                              |
| `history:collect`, `history:render`, `history:candidates` | Measures merged pull requests ([guide](history-metrics.md))                                                      |
| `ablation:*`                                              | Measures the instructions ([guide](ablation.md))                                                                 |
| `prepare`                                                 | Installs the Git hooks, and does nothing outside a Git work tree                                                 |

`check`, `lint` and `test` wait for their turn when other heavy work runs on the machine ([the lease](#heavy-checks-take-turns)). `test:run` is the suite without that wait.

`package.json` has scripts named `check`, `lint` and `fmt`, and since Bun 1.5 a script wins over the built-in command of the same name. That is why the tasks call the built-ins with `--no-script`.

One check surprises people: `scripts/repo-paths.test.ts` fails on a tracked path over 120 characters, which is too long for Windows in the marketplace's clone. It also fails on anything under `.holyagent/`, which belongs on the `holyagent/state` branch.

## Layout

```text
packages/
  core/                         what every integration shares: Intents, Assignments, routes, state, config, setup, prices, version control
    src/platform/               the runtime layer: Bun's APIs on Bun, Node's on Node
    src/lease/                  the writer budget and the heavy-check lease
    src/routing/, src/pricing/  the routing data and the API price table
  runtime/                      the CLI, the hooks and the instructions, on top of the core
    src/cli/                    the commands: intent, assignment, plan, status, reconcile, state, migrate, hook, setup, doctor
    src/setup/                  what setup and doctor read and write
    src/prompts/                the first-pass review prompts (code-review, security-review)
    src/telemetry/              telemetry and its sync
    src/instructions/
      requirements/             what each instruction file must say
      claude-5.5/               a model family: root/, specialist/, shared/, design-core/, skills/, root-core.ts, guide.md
      claude-5.6/               only the files that differ from claude-5.5/, and its own guide.md
      kimi-k3.1/ gpt-6/ gpt-6.2/ minimax-m4/ glm-5.4/   the same layout, written to each vendor's guidance
      gemini-4/                 only the files that differ from gpt-6.2/, and its own guide.md; serves agy
      gpt-6.3/                  a guide only; the gpt-6.2 text serves GPT-6.3
      families.ts, coverage.ts  the families and their bases, and where each requirement is carried
      skills.ts                 builds a family's skills for a host
  integrations/claude/          turns the runtime into the Claude Code plugins
    dist/                       generated: holyagent/ (the root plugin) and one plugin per skill category
  integrations/codex/           the Codex plugins published from this repository
  integrations/agy/             the text of the Antigravity CLI plugin, which setup writes
  integrations/pi/              turns the runtime into the Pi packages
    dist/, dist-standalone/     generated: holyagent and pi-holyagent-skills
  designbench-app/              the site that shows the benchmark's results
.claude-plugin/marketplace.json generated: the marketplace of the Claude Code plugins
.agents/plugins/marketplace.json generated: the marketplace of the Codex plugins
.github/                        the CI, publish and reconcile workflows
scripts/                        the scripts behind the mise tasks
scripts/routing-data/, scripts/pricing/, scripts/benchmark/, scripts/history/, scripts/ablation/
                                refreshes and measurements; verify only runs their tests
benchmark/, evals/              recorded rounds and baselines, and the test cases for the instructions
docs/                           these pages, with an index in docs/README.md
mise.toml  .oxlintrc.json  .oxfmtrc.json  hk.pkl
```

A new host gets its own folder under `packages/integrations/`. It reuses the shared code and instructions, and generates its own files.

**Never edit a generated file.** Each one that can hold a comment names its source. Change the source and run `mise run build`.

## Titles

Every commit and pull request title reads `<emoji> <type>(<scope>): <summary>`, for example `:wrench: fix(setup): keep the recorded answers`. This is [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) with an emoji in front, the way [Elysia](https://github.com/elysiajs/elysia) and [Eden](https://github.com/elysiajs/eden) write them.

| Emoji         | Types                                                         |
| ------------- | ------------------------------------------------------------- |
| `:tada:`      | `feat`, `perf`, `release`                                     |
| `:wrench:`    | `fix`                                                         |
| `:blue_book:` | `docs`                                                        |
| `:broom:`     | `chore`, `refactor`, `test`, `ci`, `build`, `style`, `revert` |

- The emoji is the text code, never the Unicode character, and each type has one fixed emoji.
- The type is lowercase. A `!` after the scope marks a breaking change.
- The scope is optional and comes from the list in `scripts/commit-title.ts`, which says what each one covers. For example, `designbench` is the rounds and the judge, and `designbench-app` is the site. Leave the scope out when a change spans several parts. For a new part, add its scope to the list first.
- The summary is short, imperative and lowercase, with no final period. Details go in the pull request's description.

The title matters because every pull request merges by squash, so its title becomes the commit on `dev` or `main`. The `branch-model` check refuses a pull request whose title does not match, and the `commit-msg` hook checks the first line of every commit. Subjects that Git writes itself (merge, revert, fixup, squash, amend) pass. The rule is in `scripts/commit-title.ts` and, because that check runs before any checkout, also in the workflow. `scripts/commit-title.test.ts` fails when the two disagree.

Two titles are fixed:

- a release pull request: `:tada: release: HolyAgent <version>`
- the version bump commit: `:broom: chore(release): bump the version to <version>`

The reconcile workflow writes its own, without the emoji: `chore: reconcile main into next after the release squash (#N)`.

This convention is for this repository only. `holyagent-cli vcs` and the instructions HolyAgent distributes follow whatever convention the target repository has.

## Versioning

Versions follow ZeroVer, `0.X.Y`. The major stays 0, a minor bump raises X and sets Y to 0, and a patch bump raises Y. The first release was 0.1.0.

**The version lives in the root `package.json` only**, and changes only through `mise run bump:patch` or `mise run bump:minor`. The first pull request of a release carries the bump as its own commit.

`mise run build` copies the version everywhere else: the workspace `package.json` files, `bun.lock`, and the manifests of the Claude Code, Codex and Pi packages. `scripts/bump-version.test.ts` fails when a copy differs.

## Dependencies

Never edit a version or a lockfile by hand. Use the updater:

```sh
mise run deps:update -- --dry-run   # shows every move, writes nothing
mise run deps:update                # makes them
mise run deps:check                 # fails when something is behind or mise.lock is stale
```

Afterwards run `mise run build` and `mise run verify`. If an update breaks a check, fix the code, or put that update back and say so.

The updater reads and checks every download before it writes the first file. If `bun update` then fails, the tree is half moved: put it back with Git and run the updater again.

### How a version is written

HolyAgent declares a **minimum** version, never an exact one. The lockfiles `bun.lock` and `mise.lock` record what those minimums resolved to.

| Where                                     | Form                                                                                                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm packages                              | A caret at its boundary: `^X.0.0`, `^0.X.0` or `^0.0.X`. `*` between workspaces, which npm can read too (it refuses `workspace:*`), and for the packages Pi itself supplies |
| PyPI packages                             | The same boundaries as a pair: `>=1.0.0,<2.0.0`, `>=0.0.5,<0.0.6`                                                                                                           |
| mise tools                                | A major prefix (`"1"`), or a minor one for a `0.x` tool (`"0.5"`). `node = "lts"` is a channel and stays                                                                    |
| GitHub Actions                            | A full commit SHA with a `# vX.Y.Z` comment                                                                                                                                 |
| The schema URL in `hk.pkl`                | Exact, because a URL cannot hold a range                                                                                                                                    |
| The npm CLI in `.github/workflows/pr.yml` | Exact (`NPM_CLI_VERSION`), because the job compares it with one checksum (`NPM_CLI_SHA512`). After a new major, check that its `engines.node` accepts our Node              |

A peer dependency may use a tilde when an installed package really needs the narrower range. Commit links in `docs/pi/` are research references and stay as they are.

### What the updater does

It moves each entry to the newest stable release. For an npm package it skips deprecated versions and never goes above the registry's `latest`, so it does not pick a canary. That limit is for the range it writes: `bun update` then resolves the lockfile inside the range by its own rules.

**Nothing younger than a day is installed.** `bunfig.toml` sets `minimumReleaseAge = 86400` seconds, so a malicious release has time to be found and pulled. The updater applies the same rule. It fails when a package has no release old enough. The `@earendil-works` packages in `bun.lock` are exempt by name in `minimumReleaseAgeExcludes`, because they are published together and require each other's exact version. Add a new one to that list. A test fails until you do.

**No install script runs during an update.** A later plain `bun install` does run the trusted ones, so read the lockfile's diff first.

It covers the workflows' actions, the mise tools, `packages/core/src/config/pi-packages.json` and `pypi-packages.json`, every `package.json`, the schema URL in `hk.pkl`, and the npm CLI of `pr.yml` together with its checksum. It lists what it cannot read as skipped: a `uses:` line without a SHA or with another kind of comment, or a mise tool it has no source for. Versions come from `git ls-remote`, the npm registry and the PyPI JSON API. From PyPI it takes no prerelease, post release or yanked release.

**Packages for Pi.** Setup passes Pi the range from `pi-packages.json`. On a command line the caret is left out (`2`, `0.6`, `0.0.5`), because `cmd.exe` treats `^` as an escape, and it means the same range. An installed package is accepted when its source names the range, that floor or an exact release inside it. The npm server of the `browser-use` capability (`@opencode/browse`) is in the table too, but Pi does not install it: it runs with `npx` from the public registry. Its headless form comes from PyPI, through `uvx --no-config`.

**The Pi used for development** (`@earendil-works/pi-coding-agent`) is not in that table. It moves with `bun.lock`. No code compares its version: the extension asks the host for each feature it needs (`packages/integrations/pi/src/host-features.ts`) and does without the ones that are missing. After it moves, [record the fixtures again](#re-recording-the-pi-fixtures).

### `mise.lock`

It holds each tool's version, download address and checksum for the platforms in `lockfile_platforms` of `mise.toml`: `linux-x64`, `macos-arm64` and `windows-x64`, the ones CI runs on. If CI gets another platform, add it there, or its install fails.

On any other machine, such as `linux-arm64`, `mise install` adds entries of its own. Leave them out of your commit.

### Re-recording the Pi fixtures

When an update moves Pi, the test `packages/integrations/pi/tests/contract.test.ts` fails and tells you to record again. It ties the Pi events HolyAgent relies on to the version they were written for.

1. Run both recorders:

   ```sh
   bun packages/integrations/pi/tests/fixtures/record.ts
   bun packages/integrations/pi/tests/fixtures/t3/record.ts
   ```

2. Read the diff of `packages/integrations/pi/tests/fixtures/`. Only the version in the headers should change. Anything else is an event that Pi changed.
3. Run `mise run check` and `mise run test`. A type error in `record.ts`, or a failing assertion, means that Pi changed something HolyAgent has to adapt to. Change `record.ts` to the new types and fix the code, then record.

Do not edit the JSONL files by hand. The test fails when one differs from what the recorder writes.

**These are not recordings of a real Pi.** The recorders build each event from Pi's exported types, so a renamed field fails the type check. Two events, `before_agent_start` and `session_compact`, are checked only for the fields we use. Nothing starts Pi, and the tests cover:

- the extension's events, through the extension's own handlers;
- the stream of a JSON-mode run, through `failedFinalMessage` and `assignmentStatusOf`, with a small reader in the test, because the real one is in `@tintinweb/pi-subagents`;
- the UI requests of RPC mode, only by the shape of their fields.

The files in `fixtures/t3/` do the same for T3 Code driving `pi --mode rpc`, and `t3-rpc.test.ts` replays them. That test runs the real extension at each access mode and checks that it uses only the UI calls T3 can show: `select`, `confirm`, `input`, `editor`, `notify` and `setStatus`. Below Full access the only call is the `setStatus` warning. One fixture, where a specialist finishes late and starts a new turn, only documents an assumption, because the tests run neither T3 Code nor `@tintinweb/pi-subagents`.

## Git hooks

The hooks fix and check what you commit. `bun install` sets them up in this clone with `hk install --mise`. You need no hk of your own and no global hooks, but run `mise install` first.

**Before a commit**, `hk.pkl` lints and formats the staged files and stages the fixes. Your unstaged work stays where it is, so a file you staged in part is staged whole when it needs a fix. Then it builds from the work tree, unstaged sources included, and stages exactly the generated Claude, Codex and Pi files, deletions included. When the root `package.json` is staged, it also stages the version copies and `bun.lock`. A failing step stops the commit.

**On the message**, the `commit-msg` hook applies the same rules as `holyagent-cli vcs commit` and checks the [title](#titles).

**If the setup complains about old Lefthook launchers**, find them with `git rev-parse --path-format=absolute --git-path hooks`. Move the old `pre-commit` and `commit-msg` files somewhere safe, then run `mise run prepare`. It never replaces your own hooks by force and never changes `core.hooksPath`. If you often switch to older worktrees that still need Lefthook, keep them in a separate clone.

## Lint and format rules

`bun lint` reads `.oxlintrc.json`, `bun fmt` reads `.oxfmtrc.json` and `bun check` reads `tsconfig.json`. `bun check` reports what TypeScript 7.1's `tsc` would, for the whole project, including paths the linter skips. `bun lint --doctor` and `bun fmt --doctor` show what runs natively, and `scripts/lint.test.ts` checks that the rules below still fire.

- **No warnings.** The lint is type-aware and allows zero. Rules such as `no-floating-promises` catch what the type checker accepts, for example a promise nobody waits for.
- **Effect in the runtime.** In `packages/runtime/src` the lint refuses `async`, `await`, `new Promise`, `try`/`catch` and `Promise` statics. Failures are tagged Effect errors there, and `Effect.runPromise` is for integration boundaries. The generators under `packages/integrations/` use plain async code.
- **One way to start a process.** Runtime and CLI code uses `spawnProcess` or `spawnProcessSync` from `packages/core/src/platform/process.ts`, so it also works on Node. Scripts and tests use the Bun Shell, `$` from `bun`. The lint refuses `child_process`, `Bun.spawn`, and `spawn` from `bun` everywhere else. The few files that must spawn directly are in the last `overrides` entry of `.oxlintrc.json` and, with a count and a reason, in `scripts/source-policy.test.ts`. The two lists must agree, and they should only shrink. The lint reads names, so it misses a spawn through an alias. It stops a slip, not someone who wants a way around it.
- **JSDoc on what you export.** It covers functions, classes, methods, interfaces, types, enums and variables. Bun has no rule of its own for this, so it comes from `eslint-plugin-jsdoc`.
- **ES2026.** The target is `ES2026`, not `ESNext`, which would also allow proposals no runtime ships. Bun has the whole ES2026 library. Node 22.13 lacks most of it, so [code that runs on Node](#code-that-runs-on-node) cannot use it.
- **Format.** No semicolons, 100 columns, sorted imports and `package.json` keys, and `bracketSameLine`, which keeps the closing `>` of a tag on its last line.

## Instruction text

What HolyAgent tells a model is written in two steps. First a **requirement** says what the text must achieve. Then each **model family** gets its own wording, following its vendor's guidance.

Before you add one, look at what the instructions already say and why it did not work. Often the fix is in the code or in the existing text, and a new rule only makes the rest harder to follow.

To change an instruction:

1. Edit the requirement in `packages/runtime/src/instructions/requirements/`. Each line is `- R-ID: text`, with an id used only once. When another file is affected too, point to it with `- See: R-ID`.
2. For a new file, run `mise run instructions:scaffold`. It adds the missing files to every family, empty, and never overwrites one.
3. Write the text in each family as its `guide.md` says.
4. Say in `coverage.ts` which file and phrase of each family carry the requirement, or which code or page does.
5. Run `mise run build`.

The requirements have the same files and paths as a family, except `root-core.ts` and `guide.md`. The tests fail on a file that exists on one side only, on a requirement a family does not cover, and on an inherited file that repeats its base.

`families.ts` lists the families: `claude-5.5`, `claude-5.6`, `kimi-k3.1`, `gpt-6`, `gpt-6.2`, `minimax-m4`, `glm-5.4` and `gemini-4`. `claude-5.6` inherits from `claude-5.5` and `gemini-4` from `gpt-6.2` (`FAMILY_BASES`), so their folders have only what differs.

A comment such as `<!-- K5 -->` says which point of the guide a rule follows. It is for the people who edit the file: the build removes it, so no model sees it. The two markers `<!-- materiality -->` and `<!-- design-core -->` stay until the build replaces them with shared text. Requirements and guides are not shipped, so changing only them changes nothing in `dist/`.

### Review skill discovery

A model picks a skill by its description, so read that as carefully as the skill. Descriptions are in `packages/runtime/src/instructions/skill-catalog.ts`, one source for every host. A good one says what the skill does and when to choose it, and sets it apart from a neighbor it could be confused with. Keep the procedure in the skill's body.

After a change, build and compare the description in the packages of each host. The tests check that the text arrives, not that a model picks the right skill. To see that, try the description on the smallest model that will read it: a few requests that should load the skill, and a few close ones that should not.

### Write a skill

A skill follows the same rules as any other instruction (the `instruction-writing` skill) and the [Agent Skills format](https://agentskills.io/specification). The tests check the length of the description and the body, and that `SKILL.md` links every reference. What they cannot check:

- The body works alone for the common case. What only some cases need goes in `references/`, linked with the condition to read it.
- A step that needs an exact command gets it. Where several routes work, the skill gives the goal and leaves the route to the model.
- Work that always runs the same way goes in `scripts/`, with error messages that say what to do.
- A shared skill names no model. A rule for one family goes in that family's copy.

The families differ in a few things, so the same rule can need another wording in each:

| Topic        | Claude                                       | GPT                                              | Kimi, MiniMax and GLM                  |
| ------------ | -------------------------------------------- | ------------------------------------------------ | -------------------------------------- |
| Steps        | Exact only where a mistake is costly         | The result and its limits; steps if order counts | Numbered steps, spelled out            |
| Asking       | Name the routine steps that need no approval | Do the authorized work, so approval comes last   | Their guides say nothing               |
| Output shape | Concise already; ask for the shape you want  | GPT-6 leans to lists, 6.2 is concise already     | Count paragraphs or bullets, not words |
| Examples     | Three to five, in `<example>` tags           | Their guides say nothing for skills              | One, for a style hard to describe      |

## The generated plugin

`mise run build` runs `packages/integrations/claude/build.ts`, which deletes the Claude Code plugins and writes them again: `packages/integrations/claude/dist/` and `.claude-plugin/marketplace.json`. To know how a new build reaches a session, see [usage.md](../guide/usage.md#install).

What goes in:

- **The agents**, from `claude-5.6` over `claude-5.5`. The root agent is the files of `root/` in the order of `ROOT_SECTIONS`. The ten base agents are the files of `specialist/` in the order of `SPECIALIST_SECTIONS`, and then the sections their capability needs: `writers.md` for those that edit, `merge-ready.md` and `code-quality.md` for all but light readers and inspectors, and `interface-inspection.md` for visual agents and inspectors. An agent gets the family of the model it runs (`familyOfModel` in `src/files.ts`).
- **Text that every agent shares**, from `shared/`: the order of precedence, how to write, what a record may hold and how to search.
- **The skills**, from `skills/`. Skills, hooks and session texts have one copy, in the root's family. How to do each kind of work is a reference of the `methods` skill, and a brief names the ones its role needs (`ROLE_METHODS` in `packages/core/src/domain/methods.ts`).
- **The setup skill**, from `packages/integrations/claude/src/setup-skill.md`, and one more plugin for each [skill category](owned-skills.md#standalone-skills).
- **The models, efforts and tools** of each agent, from the route table in `packages/core/src/domain/route.ts`.
- **The CLI and the hooks**, bundled for Bun into `scripts/`. There is one bundle per job (the public CLI, the agent CLI, the hooks, the root rules, the cloud gate and the workflow hook), so a hook loads only what it needs. The bundles are the `<name>.bundle.js` files. The script of the plain name chooses between its bundle and [the build made ahead of time](aot-builds.md). The hook table is in `generate.ts`.

The order of the sections is in code, not in file names, and a test fails on a file that no prompt uses. When the root is not the main agent, the SessionStart hook injects the core of its rules, the files in `ROOT_CORE_FILES`.

`plugin.test.ts` checks that the committed files equal a fresh build byte for byte, that nothing else is in the generated folders, and that the commit hook stages exactly those paths. The build itself fails when a skill file is missing, misplaced or left over. Pi and Codex have the same checks.

## The generated Codex payloads

Codex gets three things, all from the GPT-6.2 instructions:

- **The plugins that setup installs locally.** `packages/runtime/scripts/codex-repository-skills.ts` writes `catalog.generated.json` (the skills of the `holyagent` plugin) and `standalone.generated.json` (the skills of each category). `codexMarketplaceFiles` in `packages/runtime/src/setup/codex/assets.ts` makes the local marketplace, `holyagent-local`, from them. Setup installs only `holyagent`. The others are there if you want one, for example `codex plugin add design@holyagent-local`.
- **The plugins published from this repository.** `packages/integrations/codex/build.ts` writes `.agents/plugins/marketplace.json` and one plugin per category in `packages/integrations/codex/dist/`, without the `holyagent` plugin. The build never touches `.agents/skills`, the link through which Codex finds this repository's own skills.
- **The instruction text.** The same script writes `root.md` and a file for each specialist to `packages/runtime/src/setup/codex/instructions/`. It takes the same sections as Pi and the Claude build, and replaces the passages about controls Codex lacks. Each replacement must match exactly one passage, so the build fails when the source changes under it. Codex cannot restrict an agent's tools, so every reader and inspector is also told "Inspect and report without editing project files." The sections on visual work are left out, because the native `dev-server` skill has them.

## The generated Antigravity text

`packages/integrations/agy/build.ts` writes the root and the ten base agents of the `gemini-4` family to `packages/runtime/src/setup/agy/instructions/`, and the skills that differ from Codex's to `skills.generated.json`. `holyagent setup agy` makes the plugin from them on the user's machine, so nothing is published. The root has to fit one file read of `agy`, which `context-meter.test.ts` checks.

The same script writes `packages/runtime/src/setup/instructions.generated.json`, which is what the CLI carries of the Codex and the `agy` text: each distinct paragraph once, because the specialists repeat most of theirs and the npm package holds three programs. Without it a pull request's preview package passes its size limit (`scripts/npm-preview-archive.ts`). The Markdown files are for reading and review.

## The T3 Code rules

`packages/runtime/src/instructions/t3-code.md` is one text for Claude Code, Codex and `agy`, with the few words that differ in `t3-code.ts`. Change a rule there, then the table in [t3-code.md](../guide/t3-code.md). When T3 Code renames a tool, correct the list in `packages/runtime/tests/t3-code.test.ts`, which fails for a name it does not have.

## The generated Pi package

`packages/integrations/pi/build.ts` writes `packages/integrations/pi/dist/`:

- **Skills**, in `skills/<family>/`. The package's own family is `kimi-k3.1` (`PI_FAMILY`), and `gpt-6`, `gpt-6.2`, `minimax-m4` and `glm-5.4` come along. The extension adds the folder of the model you run, so a session lists one version of each skill.
- **Agents**: three files for each of the ten specialists, `<name>`, `<name>-screen` and `<name>-headless-screen`. The other families' are under `families/<family>/agents/`.
- **Prompts**: `code-review` and `security-review`, from `packages/runtime/src/prompts/`. The CLI also starts a Pi reviewer's brief with them.
- **The extension**, bundled for Node, because Pi runs it there.
- **The CLI and its launchers.** They use Bun when it is installed, else the Node that runs Pi.
- **The shell**, `just-bash.js`, started for each bash call ([shell.md](../pi/shell.md)). It is a bundle of its own, so an update of just-bash changes only that file.

The package depends only on the setup screen's renderer (`@opentui/core`, `@opentui/solid`, `solid-js`) and names Pi's own packages as peers. It lists no other Pi package, because Pi would install every one, whatever your configuration says, and load none. `holyagent setup` adds them to Pi's settings instead.

The root `package.json` has a `pi` key that points into `dist/`, because `pi install git:<repo>@<ref>` installs the root of the repository. Pi runs `npm install` there, so the packages name each other with `*`: npm refuses `workspace:` ranges. It brings in every dependency of the repository, so the npm package stays the one to recommend.

`pi.test.ts` checks the package against its sources, and `extension.test.ts` the extension's handlers. Neither runs Pi or a model.

## The generated Pi standalone package

The same build writes `packages/integrations/pi/dist-standalone/`, the npm package `pi-holyagent-skills`. It holds the standalone skills in the Kimi text and a manifest, with no extension, agents, prompts, CLI or dependency. Nothing in it could choose a family for your model, so it carries one. It is published with `holyagent` at the same version ([npm publishing](npm-publishing.md)).

## Code that runs on Node

HolyAgent runs on Bun. Where Bun is missing, Pi and Codex can run it on Node 22.13 or later. So everything the Pi package starts must work on both: the extension, the launchers and the bundles they start. `NODE_ENTRIES` in `scripts/node-runtime.ts` lists them. The Claude Code plugin runs on Bun only.

**If you write shared code, do not call Bun directly.** Use the functions in `packages/core/src/platform/`. Each one uses Bun's API when there is one and Node's otherwise, and gives the same result on both. If you need another Bun API, add a function there instead of testing for Bun where you call it.

`scripts/node-runtime.test.ts` finds every direct use of Bun in the modules those entries import, and every ES2026 call that Node 22.13 does not have. Run `bun scripts/node-runtime.ts` to print the same list, as `file:line:column: reason`.

**Test shared code on both.** Name the file `*.node.test.ts` and write it with `node:test` and `node:assert`. `mise run test` runs it on Bun, and `mise run test:node` on Node.

What does not work on Node: the setup screen (`setup` and `help` answer in plain lines), the scheduled telemetry job and the cloud sync loop, which refuse with a message that names Bun, and installing ctx7.

A few details of the Node side:

- `runCommand` answers exit code 1 and `bun: command not found: <program>` for a missing program, while `spawnProcess` throws with the error code. A process ended by SIGTERM gives 143. `.cmd` and `.bat` files start through `cmd.exe`.
- `readText` and `readJson` drop a byte order mark, and `fileSize` is 0 for a file that is missing or in a folder that cannot be read.
- `globMatch` lets `*` and `**` match dotfiles, and takes a leading `!` as "not". `globPaths` skips folders it cannot read.
- Codex's `config.toml` is read with `smol-toml` on Node only.
- Three things still differ: globs with a POSIX class (`[[:alpha:]]`) or a backslash, empty text, and a color code that is cut off in the middle.

## Parallel work on one machine

Several agents can work on one computer at once, and HolyAgent keeps them from overloading it. It measures the machine each time and writes none of the numbers to a file or to the shared state.

### How many writers may start

`assignment dispatch` of a writer, an agent that edits files, checks two things:

- **A limit.** At most two writers per core, and 1.5 GiB of free memory for each. A writer mostly waits for the model, so there can be more writers than cores.
- **An idle core.** It watches the processor for a quarter of a second. At least one core must be idle, after setting aside half a core for each writer that started in the last minute, because its work does not show yet.

So an idle machine with 4 cores and 15 GiB free takes up to eight writers. When two are busy running checks on those 4 cores, a third has to wait.

A dispatch over the budget starts nothing. The command exits with 3 and `OverBudget`, the Assignment stays Ready, and the message says which limit applied and what to wait for. You can dispatch it later by its id, from any machine. Readers and reviewers are never held back, and neither is a writer when none is running. The root's own work does not count as a writer.

Where the system gives no processor times, an older rule applies: the least of half the cores that no heavy check holds, free memory at 1.5 GiB each, and the cores the load average leaves idle, but at least 1. Windows has no load average.

`HOLYAGENT_WRITER_BUDGET=<n>` replaces the limit for one process, if you know the machine better. The tests set it to 64, so that they do not depend on how busy the computer is.

### Heavy checks take turns

`holyagent-cli lease run -- <command>` waits for a free slot, runs the command and exits with its exit code. `check`, `lint` and `test` already run this way, so `mise run verify` in two worktrees takes turns instead of competing.

There is one slot for every four cores, limited to what free memory carries at 2 GiB each, and always at least one. A machine with 4 cores runs one heavy check at a time. It tells you on stderr when it starts to wait, what holds the slots and for how long.

Every session you run on the machine shares these slots, whatever its repository, and nobody manages the line. `holyagent-cli lease status` shows what runs, what waits and how much of the processor, memory and graphics cards is in use, so a session can do something light or leave the work to CI when the machine is full. Graphics cards of any maker show on Linux, macOS and Windows, with the figures their driver gives (an Intel card on Linux shows only its name), and they do not change the number of slots.

- **The line** follows the order of arrival. `lease run --first -- <command>` goes ahead of it, for something you are using or waiting for.
- **Your own programs come first.** The command runs at a low processor priority, except with `--first`.
- **Interrupting it** stops the whole command and frees the slot. It exits 130 for SIGINT, 143 for SIGTERM and 129 for SIGHUP.
- **If a holder dies**, the next one in line clears its slot once the process is gone or has shown no life for 30 seconds.
- **A lease inside a lease** starts at once, so you can wrap `mise run verify` in `lease run`. `HOLYAGENT_LEASE_HELD` tells the inner one.
- **The slots are files** in `holyagent-lease-<user>`, in the system's temp folder.

### Where work happens

A brief names one work tree, by absolute path and branch, as the only place to work, so a specialist that starts in another folder does not edit the wrong copy. To send work to another worktree of the same clone, use `--work-tree <path>` with `assignment dispatch` or `assignment start` (`workTree` in the JSON input). It must be one that `git worktree list` knows. State and briefs still come from the folder you run the command in. A writer is refused when it would touch files that a running writer owns, in another worktree too.

Put scratch scripts, screenshots, logs and extra worktrees outside the project. Otherwise the lint, tests and commits pick them up.

## Branches, CI and releases

Three branches carry the work. Every pull request merges by squash.

| Branch | What it holds                                                                      |
| ------ | ---------------------------------------------------------------------------------- |
| `dev`  | The version after the current one, while it is being developed                     |
| `next` | The current version, while it is being finished. Only fixes and what it is missing |
| `main` | What is released                                                                   |

- Send work for the current version to `next`, and work for the version after it to `dev`. What reaches `next` [goes to `dev` by itself](#from-next-to-dev).
- While `dev` has nothing of its own, both are the same commit. The first change for the version after it goes to `dev` with the new version number, and that is what separates them.
- When the version on `next` is released, [what is on `dev` moves to `next`](#from-dev-to-next) by itself, and its work goes on there.
- Stack one pull request on another only when it needs the other's unmerged code.
- Only this repository's own `next` can open a release pull request into `main`, with a version newer than the one there.
- [AGENTS.md](../../AGENTS.md) has the full rules.

A merge also publishes: `dev` to the npm channel `dev`, and `main` to `latest`. A development version is `<version>-dev.<commit UTC date>.<commit UTC time>.g<seven-character SHA>`. [npm publishing](npm-publishing.md) has the details. `next` publishes nothing yet: it needs its own environment and npm publisher, which the owner sets up first.

### What CI runs

`.github/workflows/validation.yml` runs on every pull request, and again when `stable.yml` or `dev.yml` publishes.

| Check           | Runs on                       | What it does                                                                               |
| --------------- | ----------------------------- | ------------------------------------------------------------------------------------------ |
| `reuse`         | Pushes, release PRs and edits | Looks for a run that already tested the same files. Never fails the run                    |
| `static`        | PRs and publications          | Types, lint, format, Node tests, generated files and plugins                               |
| `tests`         | PRs and publications          | The suite in four parts at the same time. On a pull request, only the affected tests       |
| `check`         | PRs and publications          | Passes when `static` and every part of `tests` passed                                      |
| `windows-tests` | PRs and publications          | The tests that depend on the operating system, on Windows, in three parts at the same time |
| `windows`       | PRs and publications          | Passes when every part of `windows-tests` passed                                           |
| `macos`         | PRs and publications          | The same on macOS                                                                          |
| `installers`    | PRs and publications          | Packs the package, installs it with Bun and npm and starts both commands                   |
| `branch-model`  | PRs only                      | Refuses forks and wrong titles, and lets only the current `next` into `main`               |
| `version`       | PRs into `main` only          | Requires a newer version                                                                   |

**Changing the title or description** runs the lookup, and skips what an earlier run already proved. **Changing the base** validates in full. A new push cancels the older run of that pull request. A run that publishes is never cancelled, because that would leave a commit without its tag.

**Two names stand for several jobs.** `check` and `windows` do no work of their own: branch protection asks for those two names, so the parts behind them can change without a change to the rules.

A skipped job counts as passed on GitHub, so `version` can be required on `main` without blocking other pull requests.

**Tests that depend on the system** are listed in `scripts/os-sensitive-tests.txt`. Add a test file there when it touches real paths, links, file modes, `.cmd` files, shells, processes or file locks, or expects something else per platform. When in doubt, add it. A test that only passes a made-up platform to the code does not belong there.

**Tests run in parallel**, one worker per core, slowest first. A test file must not depend on running alone or after another, because the workers share ports and temp folders. `scripts/test-timings.json` sets the order, and Bun's own `--shard` uses it to make the parts of `tests` equal. Windows has its own numbers for `windows-tests`, in `scripts/test-timings-windows.json`, because starting Git is far slower there. An old number does no harm, but every entry must name a file that exists, so remove one when you delete or rename its file. Run `mise run test:timings` only to change the order on purpose, because it rewrites every entry of the first file. The Windows numbers are the times in the log of a full `windows-tests` run, added up for each file.

### Branch protection

An administrator sets these rules on GitHub. No workflow can.

- `main`, `next` and `dev` accept pull requests only, with no force push and no deletion.
- `main` requires `check`, `windows`, `installers`, `branch-model` and `version`, with the branch up to date. `next` and `dev` require the first four. Until `next` is protected, `branch-model` refuses a release from it.
- Squash is the only merge method. "Allow merge commits" and "Allow rebase merging" stay off in the repository's settings. That setting is what limits the methods, not a ruleset's list.
- Nobody can bypass the rules on `main`. On `next` and `dev` only the [reconcile App](#reconciling-after-a-squash) can.
- Tags `refs/tags/holyagent-*` cannot be changed or deleted.
- Tags `refs/tags/holyagent-aot-*` can be created only by the reconcile App, because the plugin runs [the program they vouch for](aot-builds.md#who-can-publish-a-build-and-what-you-trust).

If you rename a job, update the ruleset. GitHub offers a check there only after it has run recently.

### Testing what a change affects

A pull request into `dev` runs only the tests its change can affect. Everything else runs the whole suite. To do the same before you push:

```sh
mise run test:impact -- --base origin/dev   # what your change affects, committed or not
mise run test:os -- --base origin/dev       # the same, among the tests that depend on the system
bun scripts/test-impact.ts plan             # shows the choice and runs nothing
```

`scripts/test-impact.ts` follows imports, and strings that name a module, from each test to the files it uses. A test runs when it changed, when it reaches a changed module, or when it reads the repository itself (it locates it, and lists files or starts a process). It misses a test that builds a path only from variables.

**The whole suite runs whenever the script is not sure.** Its output `mode` says why:

- `impact`: it chose the tests.
- `full`: the change needs everything. That is the case for a push, for a pull request into `main`, and when a changed file is not a module (Markdown, JSON, YAML, lockfiles, configuration), was deleted or renamed, or belongs to the test runner.
- `reused`: the change needs everything, and saved results were at hand, so this was not a fresh run.
- `fallback`: it could not choose. The base could not be read, the diff was empty, or the imports could not be followed.

The generated packages (`dist`) are the exception. A change to them runs only the tests that read them, because `static` already builds them again and compares every file.

A change in `packages/runtime` or `packages/core` reaches about half of the test files. You save the most on scripts, tests and `packages/designbench-app`.

A name from a pull request reaches only the log, escaped. The workflow reads only `mode`, which the script sets to one of four fixed words, and only after the tests pass.

### Repeating a saved result

A second push to a pull request usually changes little. With `--reuse`, a test whose files are all unchanged since it last passed is not run: its saved output is printed again. Vite+ (`vp run`) keeps the results and watches which files each test reads, so there is no list to maintain.

```sh
mise run test:impact -- --base origin/dev --reuse
```

- **Only pull requests into `dev` do this in CI**, and only with the results of their own earlier pushes. A push, and a pull request into `main`, always run their tests.
- **A failure is never saved**, so a failed test runs again every time.
- **A test sees only the common environment variables** (`PATH`, `HOME`, `CI`). It cannot pass because of a variable the saved result does not know about.
- A run that could repeat results never counts as [a validated tree](#reusing-a-validated-tree).

`scripts/test-cache.ts` starts Vite+, and `vite.config.ts` gives it one task per test file. The results live in `node_modules/.vite/task-cache`; delete that folder to start over.

### Reusing a validated tree

A squash usually gives `dev` or `main` exactly the files that the pull request already tested. CI then skips the same tests on the push.

After a green suite in which every part ran in full, `check` uploads an artifact called `validated-tree-<tree>`, named after the Git tree it tested. A run that chose its tests, or fell back, leaves none, so a push after it tests in full.

Later, `reuse` looks for an artifact with the tree of its own commit. It looks on a push to `dev` or `main`, on a release pull request, and on an edit that did not change the base. An edit of the title or description waits for the run of the last push, and also accepts one that chose its tests, when it tested the same two commits merged (`validated-merge-<base>-<head>`). It looks at the ten newest at most, and accepts a run only when all of this is true:

- it is a pull request run of `.github/workflows/validation.yml` in this repository, and not from a fork;
- it finished with `success`;
- `check`, `windows`, `macos`, `installers` and `branch-model` each succeeded in its latest attempt.

Then `check`, `windows`, `macos` and `installers` are skipped. In any other case, an error included, everything runs. A lookup that fails never blocks a publication.

Three consequences:

- **It trusts the people who can push branches here**, as the required checks do. A pull request runs its own copy of the workflow. Forks are never trusted.
- **A change in the environment can go unnoticed.** A new runner image or a moved download between the pull request and the push is not tested again.
- **An edited title costs you the preview.** A [preview](npm-publishing.md#previews-of-pull-requests) needs every job to have succeeded, and a skipped one did not. The next push brings it back.

### Before a release

A squash puts a commit on `main` that `next` does not have, so the next release would conflict with changes it already contains. A workflow repairs that after each release ([below](#reconciling-after-a-squash)). Check that it did, before you open a release pull request:

```sh
git fetch origin main next
git merge-base --is-ancestor origin/main origin/next
```

If that fails, read the last `Reconcile` run on `main`, fix its cause and run it again, which is safe. Never use another branch, a merge by hand or GitHub's Update branch button to get around it.

Then check the exact pull request: it comes from this repository's `next`, its head is the current `next`, validation passed on it, and you tried a prerelease that holds those changes. If either side changes, review again.

### Reconciling after a squash

`.github/workflows/reconcile.yml` keeps the branches in step after every push to `main`, `next` and `dev`, with the action [`squash-reconcile`](https://github.com/davidbasilefilho/worker-app). You normally do nothing. It runs apart from publishing, so a failure here never blocks a release that is under way. The action's page on [how it works](https://github.com/davidbasilefilho/worker-app/blob/main/docs/squash-reconcile.md) has the detail.

**After a release**, it puts `main` into the branch the release came from, `next`, with a merge that changes no file (`git merge -s ours`). It does so only when it can prove that nothing is lost:

1. The head of `main` must be the squash of exactly one pull request from `next`, with the same files as that pull request's head, and that commit must be in `next`'s history. If not, the run fails and a person decides.
2. It makes the merge and checks that `next`'s files stay the same.
3. It pushes only if `next` is still the commit the merge was made on. If `next` moved meanwhile, it starts over, three attempts at most.

A release made from `dev` before `next` existed is handled the same way, on `dev`.

#### From `next` to `dev`

**After a push to `next`**, it brings into `dev` each pull request that `next` gained, with nothing for you to do:

- **Changes that do not touch each other** both stay.
- **Where both changed the same lines**, the version from `dev` stays, so the version in development is not overwritten. The pull request gets a comment that names the files. When the fix is still missing there, bring it with a pull request into `dev`.
- **The version number** stays the one of `dev`, and the generated files are built again. `.github/squash-reconcile/after-merge.sh` does both, and the action finds it there.
- **If the result does not build or pass the type-check**, nothing is pushed and the run says why. The rest of the checks run on `dev` after the push, before anything is published.

The comment leaves out the files that `.gitattributes` marks as `linguist-generated`, because a build writes them again.

It takes only squashes of pull requests into `next`, and the merges it made itself. A commit pushed there by hand stops the run.

**After a push to `dev`**, it first repeats both steps above if they are still missing, so a green run on `dev` means that `main` and `next` are in it. Then it looks at every open pull request into `dev` whose branch is in this repository:

- If `dev` merges cleanly, it leaves the branch alone. Updating it would only start its checks again, and `dev` does not ask for an up-to-date branch.
- If it merges cleanly but still holds commits that were already squashed, it adds a merge commit, never by force, so that the pull request shows only its own changes.
- If it conflicts only because of commits that were already squashed, it resolves the conflict and keeps the branch's files.
- Otherwise it leaves the branch alone and comments with the files in conflict, once for each state of the branch.

Forks, protected branches, `holyagent/state` and pull requests into another base are left alone. You can run it again at any time: it looks at the branches as they are now, not at the event that started it.

#### From `dev` to `next`

`scripts/next-and-dev.ts` runs in the same workflow, before and after the action. It moves one of the two branches forward to the commit of the other, with no pull request and no merge commit, in these cases:

- **The version on `next` was released and `dev` has a newer one:** `next` moves to `dev`. The version that was being developed is now the current one.
- **Both have the same version:** they are the same work, so the one that is behind moves. A pull request that was already open into `dev` can still be merged there.
- **`dev` has nothing of its own:** it moves to `next`.

It moves a branch only when the other one has all of its commits, and GitHub refuses the move if someone pushed meanwhile.

This is also what keeps the number of runs low. `next` gets a commit that `dev` already tested, so nothing is tested again, and no open pull request has to change its base. A push to `next` that `dev` already has starts nothing there, and the workflow skips the pushes the App itself makes to `dev`.

Two habits keep it that way. Open the release pull request when the version is ready, because each push to `next` tests an open one in full. Before you raise the version on `dev`, merge the pull requests of the current version that still point there, or change their base to `next`.

#### When a run fails

- **The step that mints the App token fails** when the environment lacks a secret or the App is not installed on this repository. Do the [setup](#set-up-the-reconcile-app).
- **"GitHub refused the push"** means that the App is not on the bypass list of `dev` and `next`.
- **"after-merge.sh failed"** means that `next` merges into `dev` but does not build or pass the type-check there. Merge `next` into a branch of `dev`, fix it and open a pull request into `dev`.
- **A run on `main` that keeps failing** has to be fixed before the next release pull request.

The action's page explains [the other messages](https://github.com/davidbasilefilho/worker-app/blob/main/docs/squash-reconcile.md#when-a-run-fails).

A rerun on `main` uses the workflow as it was in that commit, so it cannot pick up a fix. The next run on `dev` that carries the fix repairs `main` too. If no push is coming, start one with `gh workflow run reconcile.yml --ref dev`. If `main` fails the checks themselves, it fails there too. The owner then decides between a reviewed change, through `dev`, and a change to the ruleset.

#### Set up the reconcile App

The owner does this once. `dev` accepts only pull requests, and a push made with the workflow's own `GITHUB_TOKEN` starts no checks ([GitHub's documentation](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token#using-the-github_token-in-a-workflow)). A GitHub App can be [allowed past the ruleset](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository#granting-bypass-permissions-for-your-branch-or-tag-ruleset), and its key does not expire. A personal token expires, and would let its owner skip the rules by hand too.

1. **Create the App** in Settings, Developer settings, GitHub Apps, New GitHub App. Give it a name and the repository's address, and turn Webhook off. Give Contents, Pull requests and Workflows "Read and write", and allow it "Only on this account". Workflows is needed because GitHub otherwise refuses a push that changes a file under `.github/workflows`.
2. **Get its credentials** on the App's page: note the Client ID, and generate a private key, which downloads a `.pem` file.
3. **Install it** on your account, for `davidbasilefilho/holyagent` only.
4. **Create the environment** `reconcile` in the repository's Settings, Environments. Allow only the branches `main` and `dev`. Add no reviewers and no wait timer, which would hold up every run. Add the secrets `APP_CLIENT_ID` and `APP_PRIVATE_KEY` (the whole `.pem` file, its BEGIN and END lines included), then delete the file.
5. **Check the environment.** The first command must show `custom_branch_policies: true`, and the second only `main` and `dev`:

   ```sh
   gh api repos/davidbasilefilho/holyagent/environments/reconcile --jq .deployment_branch_policy
   gh api repos/davidbasilefilho/holyagent/environments/reconcile/deployment-branch-policies --jq '.branch_policies[].name'
   ```

   Only this keeps another branch, with its own copy of the workflow, from getting the secrets.

6. **Let the App push to `dev` and `next`** in Settings, Rules, Rulesets, `HolyAgent dev protection` (27644379), Bypass list. Add the App and leave it on "Always allow". `next` needs the same rules: add it to that ruleset's target branches. Change nothing on `main`.
7. **Let only the App create the tags of the ahead-of-time builds** in Rulesets, New tag ruleset: target `holyagent-aot-*` and `holyagent-aot-*/**/*`, turn on "Restrict creations", and add the App alone to the bypass list.
8. **Leave** "Allow merge commits" and "Allow rebase merging" off.

#### What you trust with it

**Anyone who can merge into `dev`, `next` or `main` controls code that runs with the App's key.** `dev` requires no approving review, and the checks run from the pull request's own files. That person could read the key or push to `dev` past every rule, force pushes and deletion included. The key keeps working after the commit that exposed it is reverted.

For a single owner that adds no risk. Before you give someone else merge access, require an approving review on every pull request into `dev`, or use separate Apps for `dev` and `main`. A review rule for certain paths is not enough, because the workflow is not the only file the job runs: mise reads its configuration from the checkout, and `after-merge.sh` runs the repository's own build. None of this is set up today.

The workflow limits what it can. Its own token only reads. The App's token covers this repository, has only the three permissions, goes only to the action and is revoked when the job ends. `aot.yml` also takes a token of the App, with Contents alone, in a job that runs no code of the repository. The action merges in a clone of its own, outside the checkout, gives the token only to fetch and push, and does not pass it to `after-merge.sh`.

**To replace the key**, when someone leaves or it may have leaked: generate a new one on the App's page, replace the `APP_PRIVATE_KEY` secret, then delete the old one. To stop the App at once, take it off the `dev` bypass list or uninstall it.

### Managed source gate for `main`

This part matters only if you want GitHub itself to enforce that `main` accepts nothing but `next`. Today the `branch-model` check does that, but it runs from the pull request's own files, so it is not an independent guard. Nothing stronger is set up here.

[The template](examples/main-source-policy.yml) is a workflow that accepts only `davidbasilefilho/holyagent:next` into `main`. It has no checkout, credentials or write permission. It is outside `.github/workflows` on purpose: running it tests the rule but enforces nothing.

**If the repository belongs to an organization or enterprise**, an administrator can enforce it with the rule **Require workflows to pass before merging**. Install the template from a place that pull requests cannot change, tie the rule to that workflow and target only `main`. GitHub then ignores the template's own branch and event filters, and does not run it on `edited` by default. So first check that a pull request whose base changes cannot reuse an earlier result ([GitHub's workflow rules](https://docs.github.com/en/enterprise-cloud@latest/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/troubleshooting-rules#supported-ruleset-workflow-events)). Keep the current rules in place, and never merge or publish a release to test protection.

**In a personal repository like this one, no setting does it:**

- **Requiring a check by name.** The rulesets (`main` 26614767, `dev` 27644379) require checks, not a source. The checks of `main` are tied to no issuer. Those of `dev` are tied to GitHub Actions, but not to one workflow. Even a check from a separate App would be attached to a commit, so another pull request with the same commit could use it. Do not register the template's job name as a substitute ([how GitHub matches checks](https://docs.github.com/en/enterprise-cloud@latest/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/troubleshooting-rules#troubleshooting-required-status-checks), [head and merge commits](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks#conflicts-between-head-commit-and-test-merge-commit)).
- **`pull_request_target`.** It runs trusted code from the default branch, but its result is not tied to the exact pull request and commit either ([event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request_target)).
- **A merge queue.** GitHub offers it [only to organizations](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue#who-can-use-this-feature).
- **A required review.** A person can check the source, but the rule only proves that a review happened. It needs a reviewer other than the author, and a new review after each change ([documentation](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/approving-a-pull-request-with-required-reviews)). Do not require one before you have such a reviewer.

Before you trust any other gate, show on GitHub that it accepts the `next` pull request and still refuses a work branch and a fork named `next` at the very same commit, with the good result already there. Moving the head or changing the base must cancel the earlier decision.
