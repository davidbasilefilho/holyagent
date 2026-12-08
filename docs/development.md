# Development

The contributing rules are in `AGENTS.md`; this page explains the layout and the tooling behind them.

## Layout

```text
packages/
  runtime/                      shared by every harness
    src/domain/                 Intents, Assignments, routes, readiness, plan, warm-reuse directive
    src/state/                  records under .holyagent/, the state mode, the state branch and its worktree, the lock, per-clone local state
    src/cli/                    the runtime CLI: intent, assignment, plan, status, reconcile, state, migrate, hook, setup, doctor
    src/setup/                  what setup and doctor read and write: Claude Code settings, ctx7, the shell
    src/vcs/                    the vcs commands (commit, pr, identity)
    src/prompts/                the first-pass review prompt templates (code-review, security-review): the Pi package ships them and the Pi launcher starts reviewer briefs with them
    src/instructions/
      claude-5.5/               a model family: root/, specialist/, roles/<role>/<specialist>/ (one file per section), shared/ (text the root and the specialists both embed), design-core/, skills/, root-core.ts, guide.md
      kimi-k3.1/                the same layout, written to Moonshot's guides
      gpt-6/                    the same layout, written to OpenAI's GPT-6 guidance
      requirements/             the requirements, one file for each Markdown file of a family and the same path: what the family file must say
      families.ts, coverage.ts  the supported families, and where each family carries each requirement
      skills.ts                 builds a family's skills for a harness: the materiality and design core embedded, citation comments stripped, a note added
  integrations/claude/          turns the runtime into the Claude Code plugin
    build.ts, src/              the generator and the wrapper source
    tests/
    dist/                       generated: the built plugins, sibling folders: holyagent/ (the root plugin: .claude-plugin/, settings.json, agents/, skills/<name>/ for every owned skill and setup, hooks/, scripts/), and design/ and iteration/, one plugin per skill category
  integrations/pi/              turns the runtime into the Pi package
    build.ts, src/              the generator (generate.ts, agents.ts, files.ts, specialists.ts) and the extension source (extension.ts)
    tests/
    dist/                       generated: the built Pi package (package.json, agents/, extensions/, prompts/, scripts/, skills/)
.claude-plugin/marketplace.json generated; the marketplace entry for the plugin
.github/                        the CI, publish and release workflows and the tag-release action
scripts/                        Bun scripts behind the mise tasks: hooks, versions, the dependency updater, PR checks
install/wsl-install.sh          prerequisites installer (WSL Ubuntu): Bun, Node LTS, git, gh; --dev adds mise
install/windows-install.ps1     the same for native Windows (PowerShell; -Dev adds mise)
docs/                           these pages; docs/pi holds the Pi integration's docs, its decisions and the research behind them
mise.toml  .oxlintrc.json  .oxfmtrc.json  hk.pkl
```

A new harness gets its own folder under `packages/integrations/`. It reuses the runtime's domain, state, CLI and instructions and generates its own plugin files.

## Getting mise

Install native mise before installing the development dependencies. The npm wrapper is not used: its Windows binary package is unavailable and its install hook makes `bun i` fail. On Windows, run `winget install --id jdx.mise --exact` (or the Windows installer's `-Dev` option); on other systems follow [mise's installation guide](https://mise.jdx.dev/getting-started.html). CI uses `jdx/mise-action`.

`bunx --no-install mise` resolves mise on PATH without downloading the npm wrapper:

```sh
bunx --no-install mise install
bun install --frozen-lockfile
bunx --no-install mise run verify
```

`mise install` installs stable Bun and the other pinned system tools; `bun install --frozen-lockfile` installs the locked Oxc tools. Development installs run the hooks setup only when local Oxlint and native mise are available; production installs skip it.

## Commands

`mise.toml` is the single source of commands. `package.json` scripts and the git hooks delegate to it. Run gates through mise (`bunx --no-install mise run <task>`), which runs the locked development tools without downloading them.

| Task                    | Does                                                            |
| ----------------------- | --------------------------------------------------------------- |
| `prepare`               | Installs the git hooks; skips outside a git work tree           |
| `check`                 | `tsrs --noEmit`: type-check the whole project, under the lease  |
| `lint`                  | Oxlint with tsrs: type-aware lint, no fixing, under the lease   |
| `lint:fix`              | `oxlint --fix`; accepts selected files                          |
| `fmt`                   | `oxfmt`: format in place; accepts selected files                |
| `fmt:check`             | `oxfmt --check`                                                 |
| `test`                  | The suite (`test:run`: `bun test --parallel`), under the lease  |
| `build`                 | Generates the Claude plugin and the Pi package                  |
| `instructions:scaffold` | Adds the requirements tree to every family as empty files       |
| `bump:patch`            | Raises the root version by a patch, then `build` (Versioning)   |
| `bump:minor`            | Raises the root version by a minor, then `build` (Versioning)   |
| `deps:update`           | Moves every pin to its newest stable release (see Dependencies) |
| `deps:check`            | Fails when a pin is behind                                      |
| `verify`                | `check`, `lint`, `fmt:check` and `test`, all read-only          |

The root `prepare` script is `bun scripts/prepare-dev.ts`, which runs the `prepare` task only when local Oxlint and native mise are available, so a consumer install that omits dev dependencies (what Pi runs on a release tag) succeeds without hooks and a development install still installs them.

Done means `mise run verify` passes; after changing plugin sources, run `mise run build`. `scripts/repo-paths.test.ts` (part of `test`) fails on a tracked path over 120 characters, which overruns Windows MAX_PATH in the marketplace clone, or under `.holyagent/`, which lives on the `holyagent/state` branch.

## Parallel work on one machine

HolyAgent sizes local parallel work to the machine it runs on, automatically. Nothing about the machine is written to a config, a report or the state branch: a number read here is used and dropped, so state that moves between machines never carries one.

**Writer budget.** `assignment dispatch` reads the machine when it runs: logical cores, free memory, the one-minute load average and the heavy checks holding the lease. It takes the least of half the cores not held by heavy checks, free memory at 1.5 GiB a writer and the cores the load average leaves idle, and never less than 1. That many writers may be Running on this machine, counting those this clone dispatched. A dispatch over the budget starts nothing: the Assignment stays Ready in the shared state (a new draft is saved as Ready first, under the id the message names), the command exits 3 with `OverBudget`, and the message gives the readings and what to wait for (a running writer to close, a heavy check to finish or the load to fall), so a session on any machine can dispatch it later by id. A reviewer is never held back, and with no writer Running a dispatch always proceeds. A 4-core machine with 8 GB runs about two writers.

**Heavy-check lease.** `holyagent-cli lease run -- <command>` runs a command, such as the full suite, under a lease: it waits for a free slot, runs the command with the terminal of the caller and exits with the command's exit code. The slots are a quarter of the cores, and as many as free memory carries at 2 GiB each, at least one, so a 4-core machine runs one heavy check at a time. A waiter sleeps until a lease changes and polls only on a slow timer, to find a holder that died. The lease is one file per slot in `holyagent-lease-<user>` in the OS temp folder (`TMPDIR`, `TEMP` or `TMP` if set), holding the process id of the holder, which touches it every few seconds. The command runs as the leader of its own process group where the system has one, and a signal that ends `lease run` (SIGINT, SIGTERM, SIGHUP) stops that whole group, removes the lease only if its file still names this process, and exits 130, 143 or 129. A holder killed without a chance to clean up leaves a file that the next contender clears once its process id is gone or its heartbeat is older than 30 seconds. Contenders that find the same stale file queue on a `heavy-<n>.lease.cleanup` lock, and only the one holding it removes the file and creates its own, so at most one of them takes the slot. The `check`, `lint` and `test` tasks run under it (`test` runs `test:run`, the bare suite, once it holds the lease), so `verify` queues its heavy parts behind other work trees' instead of adding to them.

**Operator override.** `HOLYAGENT_WRITER_BUDGET=<n>` replaces the derived writer budget for one process, for an operator who knows the machine better; the lease is unaffected. `bun test` sets it to 64 through `bunfig.toml` and `scripts/test-setup.ts`, so tests that dispatch several writers do not depend on how busy the host is; the tests of the budget itself pass their own value.

Write targeted checks while you work (`bun test <files>`) and leave the full suite to `mise run test` or to CI, and leave no background process behind: a check that outlives its task holds memory the budget counted as free.

**Which work tree.** The brief of a dispatched Assignment names the absolute path and branch of the work tree the dispatch ran from as the only place to read, edit and run commands, and gives the ownership paths as absolute paths under it, so a specialist whose session starts in another checkout does not edit it. A Running writer keeps its work tree's folder next to its key in the clone's local files, so a writer with operational targets, which are absolute paths, is refused when a target lies in the files a Running writer owns in another work tree; where the folder was not recorded the two wait for each other.

## Instruction text

The instruction text is written from requirements. `packages/runtime/src/instructions/requirements/` mirrors every Markdown file of each supported model family (`families.ts` lists them: `claude-5.5`, `kimi-k3.1`, `gpt-6` and `gpt-6.2`) with the same path, and each file holds the requirements that become the family file, one `- R-ID: text` line each. Ids are unique; a file that a requirement also governs refers to it with a `- See: R-ID` line. `root-core.ts` and `guide.md` are not mirrored.

A change starts in `requirements/`. `bunx --no-install mise run instructions:scaffold` then adds every missing folder and file to each family as an empty file, and never overwrites or deletes one with content. The family file is translated from its requirements as the family's `guide.md` directs: `claude-5.5/guide.md` lists the points of Anthropic's prompting guidance for Claude with their source pages, `kimi-k3.1/guide.md` those of Moonshot's guides for Kimi, and the `gpt-6/guide.md` and `gpt-6.2/guide.md` guides document the OpenAI guidance used for their respective families. `coverage.ts` names, per family, the file and phrase that carry each requirement, or the code or page that carries one no prompt text can. The tests fail on a family file without a requirements file, a requirements file without a family file, and a requirement that a listed family does not cover. A source cites the guide point a rule follows in an HTML comment (`<!-- K5 -->`), for the people who edit it; every generator removes such comments with `stripCitations` in `skills.ts`, so they never reach a model, leaves code spans, fenced blocks and indented code blocks as written, and keeps only the marker lines `<!-- materiality -->` and `<!-- design-core -->`, which it replaces with shared text. `requirements/` and `guide.md` are not shipped in the plugin, so changing them leaves `dist/` as it is.

## Dependencies

Use a caret range at its compatibility-line boundary (`^X.0.0` for X of 1 or more, `^0.X.0`, or `^0.0.X`), or `workspace:*` for workspace dependencies. `bun.lock` keeps the resulting installs reproducible. Preserve protocol and host contracts, including Pi's `*` host peers and the exact bundle-tested `just-bash` release. The validator checks manifest dependency fields and catalog values. A constrained peer may use a tilde if an installed package demonstrably requires that narrower range. CI runs the Claude CLI version resolved in the lockfile.

Use the updater, `scripts/update-dependencies.ts`, for routine stable dependency updates. It moves each pin to the newest stable release line (the major, or the minor for a `0.x` project) and the newest stable release within it. For a package, the range it writes comes from the newest stable version that is not deprecated and is no higher than the registry's `latest` dist-tag, so a canary or a version above the publisher's current release is not chosen as the range. The cap covers that range only: `bun update` then resolves the lockfile within it by its own rules and can pick a release above `latest`. The installs run with `--ignore-scripts`, so no package's install script runs during an update; a later plain `bun install` runs the trusted ones, so read the lockfile diff first. The pins:

- the external GitHub Actions in `.github/`: the tag becomes its full commit SHA, and the `# vX.Y.Z` comment follows;
- the mise tools in `mise.toml` that are pinned to a version (`bun` and `hk`; `node = "lts"` is a channel and stays), each moved to the newest stable tag of its GitHub repository;
- the exact Pi package pins in `packages/core/src/config/pi-packages.json` (the provider, the reused extensions, and the npm MCP server of the `browser-use` capability, opencode browse `@opencode/browse`, which Pi does not install: it runs with `npx` at its pin, with the public npm registry passed explicitly), each set to the newest stable, non-deprecated release no higher than the registry's `latest`, never moved down. The Pi host used for development and tests, `@earendil-works/pi-coding-agent` (a caret-range `devDependency` of `packages/integrations/pi`), is not in that table: it moves with `bun.lock` when the updater's `bun update --recursive` runs (the workspace's `devDependencies` are only reached recursively), within its caret range, and a user's own Pi install is theirs. No code compares Pi's version with an exact value: the extension asks the host for the features it needs (`packages/integrations/pi/src/host-features.ts`) and stays off where one is missing, so a newer Pi needs no edit unless its events change, which the fixtures catch. The updater does not re-record the CI fixtures, so a move of the host or of a Pi pin shows up as a failing replay until they are re-recorded ([Re-recording the Pi fixtures](#re-recording-the-pi-fixtures));
- the exact PyPI pins in `packages/core/src/config/pypi-packages.json` (browser-use, the headless form's MCP server, which `uvx` runs at its pin with `--no-config` and the public PyPI index passed explicitly), each set to the newest stable release of the project's PyPI JSON API (`https://pypi.org/pypi/<name>/json`) that has a file nobody yanked, never a prerelease, a post release or a yanked one, and never moved down;
- the ranges of every `package.json` (the root and the workspace packages, never `node_modules`), followed by `bun update` and `bun install` for the lockfile.

The commit permalinks in `docs/pi/` are research references and stay as written. Tags and commits are read with `git ls-remote`, package releases from the npm registry, PyPI releases from the PyPI JSON API. A `uses:` line the updater cannot read (no commit SHA, or a comment other than `# vX.Y.Z`) is listed as skipped, as is a mise tool it has no source for. Every download and file is read and checked before the first file is written; a failure of `bun update` after that leaves the tree half moved, so revert it with git and run the updater again. `mise run deps:update -- --dry-run` prints `current -> next` for every pin and writes nothing, `mise run deps:update` applies the moves, and `mise run deps:check` exits non-zero when a pin is behind. After an update, run `mise run build` and `mise run verify`; a pin whose update breaks a gate is fixed in code or reverted and reported, not left half-moved.

### Re-recording the Pi fixtures

`packages/integrations/pi/tests/contract.test.ts` pins the Pi events the integration consumes (the JSON-mode run stream with `agent_settled` and the tool execution events, the extension's `session_start`, `before_agent_start`, `message_end`, `tool_call`, `session_compact` and `session_shutdown` events, and the `extension_ui_request` messages of RPC mode) to the Pi host version the fixtures were recorded for. The fixtures are JSONL files in `packages/integrations/pi/tests/fixtures/`, each starting with a header line that names the Pi package and version. They are not recorded from a Pi run: `fixtures/record.ts` builds every event from Pi's exported types with `satisfies`, so `mise run check` fails when an update renames or retypes a field the event spells out. The `before_agent_start` and `session_compact` events are written against a `Pick` of their type, so only the picked fields are covered. Each group is checked differently:

- The `extension-events` fixture runs through the extension's own handlers, where `message_end` reaches `failedFinalMessage`.
- The JSON-mode run streams (ending in `agent_settled`, with the tool execution events) are read through `failedFinalMessage` and `assignmentStatusOf` by a reader local to the test, because the real reader lives in `@tintinweb/pi-subagents`; the test checks the outcome and Assignment status that reader's result implies.
- The `extension_ui_request` messages of RPC mode are pinned by type and field shape only, because the extension has no UI consumer yet.

Nothing starts Pi.

`mise run deps:update` can move the host with `bun.lock`, and then the contract test fails with a message that says to re-record. To record again:

1. Run `bun packages/integrations/pi/tests/fixtures/record.ts`. It writes every file for the installed host's version.
2. Read the diff of `packages/integrations/pi/tests/fixtures/`. Only the version in the headers should move; any other change is an event Pi changed.
3. Run `mise run check` and `mise run test`. A type error in `record.ts`, or a failing consumer assertion, is a change in Pi that the integration must be adapted to, which is a code change and not a re-record. Edit `record.ts` to the new Pi types first, then record.

The test also fails when a fixture file differs from what `record.ts` writes, so do not edit the JSONL by hand.

`packages/integrations/pi/tests/t3-rpc.test.ts` replays the traffic of T3 Code driving `pi --mode rpc`, from the JSONL files in `packages/integrations/pi/tests/fixtures/t3/`. They are synthesized, not recorded from T3: each header says `synthesized` and lists its sources (T3's `buildPiRpcLaunch` and Pi adapter, Pi's RPC types, `@tintinweb/pi-subagents`' new-turn trigger), and the Pi messages are built with `satisfies` on Pi's exported RPC types like the fixtures above. The test runs the real extension (`createExtension`) in RPC mode with the T3 environment (`T3_PI_RUNTIME_MODE` at each access mode, `T3_MCP_URL`), feeds it the session events of the fixtures and records every `ctx.ui` member it reads through a proxy, so an alias or a destructuring is caught too: only `select`, `confirm`, `input`, `editor`, `notify` and `setStatus`, the methods T3 renders, may be touched, and below Full access the one call is the `setStatus` warning; a planted `setWidget`, `custom` or `setTitle` call proves the recording catches a stray one. The fixtures themselves are pinned for their header, their staleness against the installed Pi, the T3 launch (`T3_PI_RUNTIME_MODE`, `T3_MCP_URL` and the injected bridge) and the shape of the `extension_ui_request` and `extension_ui_response` messages; those checks read the files back and say nothing about the extension. The late-completion fixture (a specialist's notice after `agent_settled` opening a new root turn) documents an assumed turn behaviour and is not a regression test: it needs `@tintinweb/pi-subagents` and T3 Code, which the tests do not run, so a change in either would not fail it. After `mise run deps:update` moves Pi, run `bun packages/integrations/pi/tests/fixtures/t3/record.ts` as well, and read the diff of `fixtures/t3/` the same way; `fixtures/record.ts` does not write these files.

The root development dependency `tsrs` is declared as `^7.1.0-beta.tsrs3` because there is no compatible stable release. A zeroed `^7.0.0` (even with a prerelease suffix) would not admit that 7.1.0 beta. The stable dependency updater leaves that prerelease range alone; update it with Oxlint and validate both tools together.

## Lint and format rules

Lint rules live in `.oxlintrc.json`, formatting in `.oxfmtrc.json`, and compiler settings in `tsconfig.json`. Oxlint automatically uses the installed `tsrs` backend for type-aware rules. The separate `check` task reports compiler diagnostics for the entire TypeScript project, including paths skipped by the linter.

- **Type-aware lint with zero warnings** (`typeAware: true`, `maxWarnings: 0`). The `correctness` category is an error. `consistent-type-imports`, `no-floating-promises` and `no-misused-promises` catch errors the type-checker accepts, such as a dropped promise. The new backend’s `await-thenable` diagnostic is disabled only for `*.test.ts` because Bun’s asynchronous test matchers are typed as synchronous; production code keeps the rule.
- **Effect enforcement.** In `packages/runtime/src` the lint forbids `async` and `await`, `new Promise`, `try`/`catch` and `Promise` statics. Failures there are tagged Effect errors and effects are composed with Effect; `Effect.runPromise` is for integration boundaries only. One error model keeps failures typed and visible in signatures, and keeps the runtime's behavior testable without exceptions. The generators (`packages/integrations/claude` and `packages/integrations/pi`) are outside the override and use plain async code.
- **JSDoc on the public API.** `jsdoc-js/require-jsdoc` covers exported functions, classes, methods, interfaces, type aliases, enums and exported variables, and the formatter keeps JSDoc tidy (`jsdoc = true`). Skills open their description with the situation, so a model can tell when to load them.
- **Formatting.** No semicolons, 100 columns, `sortImports` and `sortPackageJson` so imports and `package.json` keys have one order and diffs carry no reordering noise. `bracketSameLine` keeps the closing `>` of a multi-line tag on its last attribute line. The maintainer requested these three options; the repository has no JSX yet, so `bracketSameLine` only fixes the style for later UI code.

## Git hooks

The exact `hk` version in `mise.toml` comes from mise's registry. Run `mise install` before `bun install --frozen-lockfile`; the development prepare task runs `hk install --mise` for this clone only. No system hk or global Git hooks are needed.

`hk.pkl` runs lint and format in order on staged paths. It saves unstaged work during pre-commit and restores it afterward, and stages the fixes. A failing step blocks its dependents and the commit. A build then stages exactly the generated Claude and Pi files, including deletions. If the root `package.json` is staged, the hook also stages the workspace version copies and `bun.lock`; otherwise it leaves those files alone. The separate `commit-msg` hook applies the same message rules as `holyagent-cli vcs commit`.

**Existing clones.** If prepare reports old Lefthook launchers, use `git rev-parse --path-format=absolute --git-path hooks` to find them. Back up the old `pre-commit` and `commit-msg` launchers rather than deleting them, then run `mise run prepare`. The installer never forces replacement of custom hooks or changes `core.hooksPath`. Keep a separate clone if you regularly switch between this setup and older worktrees that still depend on the shared Lefthook launchers.

## The generated plugin

`mise run build` runs `packages/integrations/claude/build.ts`. It removes the generated paths (`GENERATED_PATHS` in `src/generate.ts`: the root `.claude-plugin/marketplace.json` and the built plugins in `packages/integrations/claude/dist/`, each a sibling folder: `holyagent/` for the root plugin and one folder per skill category) and writes them again from:

- `packages/runtime/src/instructions/claude-5.5/`: the root agent (the body of `agents/holyagent.md` is the files of `root/` joined in the order of `ROOT_SECTIONS`), the eighteen specialist agents (the files of `roles/<role>/<specialist>/` (the agent `explorer-lookup` is `roles/explorer/lookup/`) in the order of `ROLE_SECTIONS`, then the files of `specialist/` in the order of `SPECIALIST_SECTIONS` and, for the roles that need them, `CONDITIONAL_SECTIONS`: `specialist/writing-bar.md`, `merge-ready.md`, `interface-inspection.md` and `library-documentation.md`), and the skills of its own (one folder each under `skills/`, listed in [usage.md](usage.md#how-a-session-works); the four platform design skills carry the shared `design-core/core.md`, and `shared/materiality.md` replaces its marker line in the design core, the root visual-work instructions and `specialist/interface-inspection.md`); what an agent kind always needs is fixed text, not a skill. `shared/precedence.md` (the order of precedence) is in the root core and every specialist, and `shared/history-rules.md` is in the root prompt;
- the route table in `packages/runtime/src/domain/route.ts` (model, effort and tools of each agent) and `packages/integrations/claude/src/agents.ts` (how each agent is assembled);
- `packages/integrations/claude/src/setup-skill.md`, the `/holyagent:setup` skill, which the model loads when SessionStart reports setup incomplete (the plugin ships no legacy `commands/` entry), and, for each category in `SKILL_CATEGORIES`, a plugin of its own under `dist/<category>/` holding the skills whose `standalone` names it, with a marketplace entry (see [owned-skills.md](owned-skills.md#standalone-skills)). The skills of the family are native plugin skills of the root plugin, `dist/holyagent/skills/<name>/SKILL.md`, and the build ends with `verifyClaudeDistribution` (`src/distribution.ts`), which fails when a skill file is missing, misplaced or left over, when a plugin folder holds another plugin's `.claude-plugin/`, or when a file sits outside every plugin folder;
- `packages/integrations/claude/src/wrapper.sh` and `empty-bunfig.toml`;
- `packages/runtime/src/cli/main.ts`, bundled for Bun into `scripts/holyagent.js`, `packages/runtime/src/cli/hook-main.ts` into `scripts/hook.js` (the hook commands alone), `packages/runtime/src/cli/agent-main.ts` into `scripts/holyagent-cli.js` (the agent commands alone), `root-rules-main.ts` into `scripts/root-rules.js` and `cloud-gate.ts` into `scripts/cloud-gate.js`; each entry names the commands of its surface in a `Profile` of `engine.ts` and loads no more;
- the hook table in `generate.ts`, and the version from `packages/integrations/claude/package.json`, which the build first syncs from the root `package.json` (see Versioning).

The same check runs for the Pi package, for the Pi standalone skills package (`verifyPiStandaloneDistribution`) and, on the Codex payloads, in `packages/runtime/scripts/codex-repository-skills.ts`; the shared comparison is `packages/runtime/src/instructions/distribution.ts`, and `packages/runtime/tests/distribution.test.ts` shows it failing on each kind of fault.

Every agent prompt is split into one file per section, and the order of the sections is fixed in `src/agents.ts`, not by file name; the sync test fails when a file in `root/`, `specialist/` or `roles/<role>/<specialist>/` is not assembled or an assembled file is missing. The core of the root rules, which the SessionStart hook injects when the root is not the main thread, is the files named in `ROOT_CORE_FILES` (`root-core.ts`). `root/instruction-guidelines.md` holds the rules the root applies when it writes model-facing text, each tagged with the Anthropic prompting page it follows.

For how a rebuilt plugin reaches a session, see the Updates paragraph in [usage.md](usage.md#install).

Do not edit generated files; each carries a note naming its source. The Oxlint and Oxfmt configs list them so the formatter leaves them as built.

`packages/integrations/claude/tests/plugin.test.ts` is the sync test: every committed generated file equals a fresh build byte for byte, the generated paths hold nothing the build does not make, the build is deterministic, the wrapper is the one executable file, and the commit hook stages exactly `GENERATED_PATHS`. Other tests there cover the hooks (the `Workflow` hook's allowed and refused scripts among them) and the plugin manifest.

## The generated Codex payloads

`mise run build` starts with `packages/runtime/scripts/codex-repository-skills.ts`, which writes two payloads from the GPT-6.2 sources: `packages/runtime/src/setup/codex/catalog.generated.json`, the skills of the native `holyagent` plugin (`skillFiles` with the Codex host option), and `standalone.generated.json` beside it, the standalone skills of each category (`standaloneSkillFiles`, with the HolyAgent-only blocks dropped and the leak check run), as `<category>/skills/<name>/SKILL.md`. `codexMarketplaceFiles` in `src/setup/codex/assets.ts` builds the local marketplace from them: the `holyagent` plugin first, then one plugin per category of `SKILL_CATEGORIES` (`design`, `iteration`, `delivery` and `prompting`), each a `.codex-plugin/plugin.json` and its skills. The `holyagent` plugin also holds the `setup` skill (`CODEX_SETUP_SKILL`, from `src/setup/codex/setup-skill.md`), which is not part of the generated payload. Setup installs only `holyagent`; the category plugins are listed as available (`codex plugin add design@holyagent-local`) and carry no startup note, agents or CLI. Every manifest takes its `version` from the root `package.json` when the module loads, so no copy needs syncing. `codexHolyAgentOnlyMarketplaceFiles` is the one-plugin layout earlier releases shipped, which setup still recognizes when it adopts an earlier profile.

## The generated Pi standalone package

`mise run build` also writes `packages/integrations/pi/dist-standalone/` (`generateStandalone` in `packages/integrations/pi/src/standalone.ts`, called by the same `build.ts`): a `package.json` named `pi-holyagent-skills` and the standalone skills of the Pi family (`PI_FAMILY`), below `skills/<name>/` (`SKILL.md` and any `references/*.md`). Its manifest has the `pi-package` keyword and `pi: { skills: ["./skills"] }`, with no extension, agent, prompt, `bin` or dependency, so `pi install npm:pi-holyagent-skills` adds the skills and nothing of HolyAgent. With no extension to choose a family from the model, it carries one family's text. Its version is the Pi integration's copy of the root version, synced like the other packages. The release workflow packs and publishes it with `holyagent` at the same version (see [npm-publishing.md](npm-publishing.md)); `packages/integrations/pi/tests/standalone.test.ts` checks it against its sources.

## The generated Pi package

`mise run build` also runs `packages/integrations/pi/build.ts`, which removes `packages/integrations/pi/dist/` (`GENERATED_PATHS` in `src/generate.ts`) and writes it again from:

- `packages/runtime/src/instructions/<family>/skills/`, the same sources as the Claude plugin's skills, through `skillFiles` in the runtime's `instructions/skills.ts`, which both generators call. The family is a parameter of `generate` and `PI_FAMILY` is its value (`kimi-k3.1`, so the Pi package's own skills are the Kimi ones), written to `dist/skills/<family>/` for the Kimi family and for each family in `EXTRA_PI_FAMILIES` (`gpt-6` and `gpt-6.2`, which a Codex session uses). They are native Pi skills: the manifest lists no skill folder, and the extension adds the folder of the active model's family when Pi discovers resources, so a session lists one variant of each skill. After the write, `verifyPiDistribution` (`src/distribution.ts`) fails the build when a skill file is missing, misplaced or left over;
- the Kimi family's role and specialist sections and the route table, through `packages/integrations/pi/src/agents.ts`, written to `dist/agents/` as three agent files for each of the 18 specialists (the role's own, `<name>-screen` and `<name>-headless-screen`), which `@tintinweb/pi-subagents` loads, and the same files for each extra family below `dist/families/<family>/agents/`;
- `packages/runtime/src/prompts/`, the `code-review` and `security-review` prompt templates, written to `dist/prompts/` with the generated note added to their frontmatter. The runtime owns them because `holyagent-cli assignment` also reads them, to start a Pi `Reviewer.code` or `Reviewer.security` brief with the matching one;
- `packages/integrations/pi/src/extension.ts`, a default-exported factory that takes Pi's `ExtensionAPI` and registers the `--holyagent-role` flag and its handlers, bundled with `Bun.build` for Node as ESM into `dist/extensions/holyagent.js`. The host modules (the `peerDependencies` of the package's `package.json`, and their subpaths) stay imports;
- `packages/integrations/claude/src/wrapper.sh` and `empty-bunfig.toml`, which become `dist/scripts/holyagent` and `dist/scripts/empty-bunfig.toml`, and `packages/runtime/src/hooks/pi-entry.ts`, bundled for Bun into `dist/scripts/holyagent.js`. Pi runs the extension under Node and the runtime reads files with Bun, so the extension reaches the runtime only through this wrapper. The same build bundles the public CLI (`holyagent-public.js`), the agent CLI (`holyagent-cli.js`) and the setup screen (`setup-tui.js`), and copies the Node launchers `holyagent-public-bin.js` and `holyagent-cli-bin.js` (the package's `bin` entries) with their shared `launcher.js`, which start Bun with package-owned flags;
- `packages/runtime/src/pi/bash/entry.ts`, bundled for Bun into `dist/scripts/just-bash.js` (`SHELL_SOURCE` in `src/generate.ts`): the shell process the extension starts for each bash call, with just-bash inside and `sql.js` stubbed out (`pi/bash/bundle.ts`). It is a bundle of its own, beside `holyagent.js`, so a move of the just-bash pin changes that file and no other; it is committed like the rest of `dist/` (see [pi/shell.md](pi/shell.md));
- `packages/integrations/pi/package.json`, whose `version` the build first syncs from the root and whose `peerDependencies` the generated manifest carries.

The generated `package.json` has the `pi-package` keyword, a `pi` key listing `./extensions`, `./prompts` and, under `subagents`, `./agents`, `files` naming `agents`, `extensions`, `families`, `prompts`, `scripts` and `skills`, and the host modules as `peerDependencies` with the range `*`. Its only `dependencies` are the setup screen's renderer (`@opentui/core`, `@opentui/solid` and `solid-js`, at the root's ranges). It lists no Pi feature package: Pi would install every one whatever the config says and load none, because it loads a package only from a `pi install` entry in its settings, which `holyagent setup` writes per config. Each generated file that can hold a comment carries a note naming its source; JSON has none. The root `package.json` has its own `pi` key that points at the same folders under `packages/integrations/pi/dist/`, because `pi install git:<repo>@<ref>` installs the repository root. The Oxlint and Oxfmt configs exclude the folder.

`packages/integrations/pi/tests/pi.test.ts` is its sync test: every committed generated file equals a fresh build byte for byte, the generated path holds nothing the build does not make, the build is deterministic, the commit hook stages exactly `GENERATED_PATHS`, the manifest and the root `pi` key name the same folders, the skills are those of the family, the agent files of each specialist and family carry the tools the config decides, the extension registers exactly the flags, handlers, tools and commands the test lists, starts nothing, and loads under Node, and the host modules are not bundled. `tests/extension.test.ts` covers the extension's handlers with synthesized Pi events; the tests never run Pi or a model.

## Versioning

Versions follow ZeroVer, `0.X.Y`: the major stays 0, a minor bump advances X and resets Y, and a patch bump advances Y; 0.1.0 was the first release. The version lives in the root `package.json` only, and `mise run bump:patch` or `bump:minor` is the only way it changes: `scripts/bump-version.ts` edits that file and nothing else. `mise run build` then runs `bun scripts/bump-version.ts sync`, which copies the version into `packages/runtime/package.json`, `packages/integrations/claude/package.json`, `packages/integrations/pi/package.json` and the workspace entries of `bun.lock`, and generates `plugin.json` and `.claude-plugin/marketplace.json` from the Claude integration's copy and the `package.json` of the Pi package and of the Pi standalone skills package from the Pi integration's; the Codex plugin manifests (the `holyagent`, `design`, `iteration`, `delivery` and `prompting` plugins) are generated at setup from the root `package.json` itself, and the bundled CLI's `--version` reads it too. The workspace manifests keep a `version` field because Bun workspaces and the plugin generator read their own package's, so the build writes it rather than the field being dropped. `scripts/bump-version.test.ts` fails when any copy differs from the source. The branch model that carries a version to a release is below.

## Branches, CI and releases

Work PRs target `dev` directly. Do not create stacked PRs in this repository; keep dependent changes in one work PR. The first PR of a release carries the version bump as its own commit (`mise run bump:patch` or `bump:minor`). The only source for a release PR into `main` is the same repository's protected `dev` branch, with a strictly newer version. The historical 0.3.4 integration, same-version publication repair and exact 0.4.0 promotion branches are no longer release routes. [AGENTS.md](../AGENTS.md) states the rules.

### Ancestry before promotion

Fetch both protected refs and run `git merge-base --is-ancestor origin/main origin/dev` before opening a release PR. If that fails, a squash into `dev` can reconcile file content but cannot make the existing `main` commit an ancestor. The 0.4.0 divergence must be reconciled by a history-preserving PR into `dev` with all current PR and check requirements and no bypass. That path is blocked while the rules permit only squash into `dev`. Do not use a different source branch into `main` or GitHub's Update branch button to sidestep the requirement. [GitHub merge methods](https://docs.github.com/en/pull-requests/reference/pull-request-merges) · [GitHub branch updates](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/keeping-your-pull-request-in-sync-with-the-base-branch)

Before an authorized release, check the source repository and ref on the exact PR, compare its head to current protected `dev`, and verify successful validation and the checked prerelease on that head. Recheck the current target and require a fresh review after changes to either side. A merge request can pin the reviewed head SHA but cannot replace review, release authorization or a repository-enforced source rule.

**Validation** (`.github/workflows/validation.yml`) runs on pull requests (opened, pushed to, reopened and edited, so a changed base is checked again). `publish.yml` calls it again on pushes to the publishing branches `main` and `dev` to validate the exact commit being published. Its jobs and status check names are the job ids below.

| Check          | Runs on              | Does                                                                                   |
| -------------- | -------------------- | -------------------------------------------------------------------------------------- |
| `check`        | PRs and calls        | The gates, generated artifact freshness, plugin validation and shellcheck              |
| `windows`      | PRs and calls        | The OS-sensitive tests (`mise run test:os`) on `windows-latest`                        |
| `macos`        | PRs and calls        | The OS-sensitive tests (`mise run test:os`) on macOS                                   |
| `installers`   | PRs and calls        | Parses both installers                                                                 |
| `branch-model` | PRs only             | Rejects forks and requires the PR into `main` to come from the current protected `dev` |
| `version`      | PRs into `main` only | Compares the exact PR base and head and requires a strictly newer version              |

Both PR-only jobs reject a fork before checking out code. For PRs into `main`, `branch-model` checks the literal source ref and compares the event head SHA to the live protected `dev` SHA, without checkout. It fails if GitHub cannot confirm the match. A new push or edit cancels an older run for the same pull request, but never a push run called by `publish.yml`: cancelling that would fail the publish and leave the commit untagged. A job skipped by its `if` reports as passed, so `version` can be required on `main` and `branch-model` on every protected branch without blocking other PRs.

**One full run, then the OS-sensitive subset.** `check` runs the full suite once (`mise run verify`, Linux). `windows` and `macos` run only the test files whose result can depend on the host OS, listed in `scripts/os-sensitive-tests.txt` and run by `mise run test:os` (`scripts/test-os.ts` passes each path to `bun test --timeout 30000` as an argument, so no shell quotes or globs anything). The type check, lint, format check and generated files do not depend on the OS and run only in `check`. A file belongs in the list when its assertions exercise host behavior: real paths and separators, junctions and symlinks, file modes and ACLs, `.cmd` shims, shells and pty, process spawning and killing, file locks, or an expectation that branches on `process.platform`. A file that only passes a fake platform or path module to the code under test stays out, because Linux already proves it. When in doubt, list the file. Add a new file when its tests touch the OS this way; `scripts/workflows.test.ts` fails when a listed file no longer exists, so a rename cannot silently drop one. The `windows` job also restores Bun's package cache, keyed on `bun.lock`.

`mise run test` and `mise run test:os` run test files in parallel worker processes (`bun test --parallel`, one per CPU core), slowest files first according to `scripts/test-timings.json`. Refresh that file with `mise run test:timings` after a change that makes a test file much slower or faster; a stale file only costs scheduling efficiency, never correctness. A test file must not depend on running alone or after another file, because workers isolate each file but share the machine's ports and temporary folders.

**Branch protection.** Protect `main` and `dev` with PRs only, no force push and no deletion. `main` requires `check`, `windows`, `installers`, `branch-model` and `version`, with branches up to date; `dev` requires the first four. Protect `refs/tags/holyagent-*` against update and deletion. A repository admin configures these rules; workflows cannot create them. Required checks must have run recently before GitHub lets an admin select them, and renaming a job requires updating the ruleset.

**Publishing** (`.github/workflows/publish.yml`) runs on pushes to `main` and `dev`. After validation, protected `main` publishes stable and protected `dev` publishes a prerelease. The development version is `<version>-dev.<commit UTC date>.<commit UTC time>.g<seven-character SHA>` and retains the `holyagent-` tag prefix. Both publication and tagging derive it from the commit, so retries use the same version. Only release jobs hold `contents: write`. npm jobs receive OIDC. External actions are pinned to full commit SHAs. See [npm publishing](npm-publishing.md) for the publication preflight and required environment configuration.

### Managed source gate for `main`

The active rulesets for `dev` and `main` require pull requests and validation, with no bypass actors. Both block force pushes and deletion. The `branch-model` job checks the promotion route, but its ordinary pull request run is not a separately trusted policy source.

[The managed gate template](examples/main-source-policy.yml) has no repository checkout, credentials, or write permissions. It reads only GitHub's pull request event. Its sole allowed source is `davidbasilefilho/holyagent:dev` and its target is `main` in the same repository. The template is deliberately outside `.github/workflows`. Running it validates the predicate but does not configure GitHub enforcement.

An independently managed source gate and a reviewable `dev → main` path are separate prerequisites. [Restore ancestry](#ancestry-before-promotion) without relaxing the strict checks on `main`. Keep the release blocked while either prerequisite is missing.

An administrator can install the template from a policy source the candidate PR cannot change if the repository is covered by an organization or enterprise **Require workflows to pass before merging** rule. Bind the rule to that workflow identity and target only `main` in the ruleset. GitHub ignores the template's branch and activity filters in that mode, and the default events do not include `edited`. Do not assume retargeting reruns the workflow. Verify on GitHub that a retargeted PR cannot reuse an earlier result before activating the rule. Keep the current validation and release rules in place. Do not merge or publish a release to test protection. [GitHub workflow rules](https://docs.github.com/en/enterprise-cloud@latest/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/troubleshooting-rules#supported-ruleset-workflow-events)

HolyAgent's personal repository rulesets (`main` 26614767 and `dev` 27644379) enforce PRs and checks, not the source of a PR. The `main` contexts are not pinned to a check issuer. The `dev` contexts are pinned to GitHub Actions, but that does not bind them to a workflow identity. Pinning a named status to a separate GitHub App would bind the issuer, but a status on a head SHA could still satisfy another PR at that SHA. Do not register the template's job name or a head-SHA-only App status as a substitute. [GitHub check matching](https://docs.github.com/en/enterprise-cloud@latest/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/troubleshooting-rules#troubleshooting-required-status-checks) · [Head and test merge checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks#conflicts-between-head-commit-and-test-merge-commit)

Any repository-level alternative needs authorized, candidate-independent policy code, authoritative PR metadata, and a merge gate that isolates the decision by PR as well as by revision. Before requiring a check, demonstrate that GitHub accepts the `dev` PR and still denies a same-repository work branch and a fork named `dev` at the identical head SHA, with the valid result already present. Also check that moving the head or retargeting the PR invalidates the earlier decision. A test against a synthetic merge commit counts only if the platform proves it cannot fall back to a head-SHA result or reuse it for another PR. Local predicate tests distinguish these sources but cannot establish GitHub's enforcement. No such repository-level enforcement is configured here.

- **Base-branch workflow.** `pull_request_target` can evaluate metadata from trusted base-branch code without executing the candidate. It runs from the base repository’s default branch, not from the PR’s test merge. That does not prove that the resulting check gates the exact candidate PR and revision. Neither renaming the check nor trusting the Actions issuer establishes that binding. [GitHub event semantics](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request_target)
- **Merge queue.** The queue is not available on this personal repository. GitHub limits it to organization-owned repositories on eligible plans. [GitHub merge queue availability](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue#who-can-use-this-feature)
- **Independent review.** A human reviewer can check the source repository and ref on the exact PR. Required approval would enforce the presence of a review, not the source predicate. It needs an eligible reviewer other than the PR author, and a fresh review after head or base changes. Do not require it before confirming that a separate reviewer is available. [GitHub review requirements](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/approving-a-pull-request-with-required-reviews)

### Review skill discovery

Use `packages/runtime/src/instructions/skill-catalog.ts` to edit the published description of an owned skill. Source bodies reference that catalog so descriptions cannot diverge between generated integrations. For acceptance, read each changed description beside the actual body. It must tell the model what the skill does and when to select it, and distinguish a neighboring skill when confusion is likely. Keep the detailed procedure in the body. Do not require an opening formula. Regenerate, verify the published frontmatter and compare descriptions across the artifacts. The tests verify the generated text and catalog identity. They do not measure model selection.
