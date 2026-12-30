# Agent CLI

`holyagent-cli` is the command-line tool that coding agents use to track Intents, Assignments, goals, hillclimbs, heavy-check leases, machine notes, council runs, Git commits and pull requests, state sync, and telemetry. When you install, configure, or check HolyAgent yourself in a terminal, use [`holyagent`](usage.md#install-and-update) instead.

Every `holyagent-cli` command prints a single structured [TOON](https://toonformat.dev) document to stdout (including `--help`, `--version`, and error output) and never prompts interactively. Repeat a flag to pass multiple values.

| Exit code | Meaning                               |
| --------- | ------------------------------------- |
| `0`       | Success                               |
| `2`       | Usage or argument error               |
| `3`       | Operation refused by a HolyAgent rule |
| `4`       | State or I/O failure                  |

Run `holyagent-cli --help` for all commands, and `holyagent-cli <command> --help` for flags on a specific command.

## Core Assignment workflow

```sh
holyagent-cli intent create --objective 'Fix the release installer' --requirement 'Preserve existing state'
holyagent-cli assignment dispatch --role-task Worker.implementation --role 'installer fix worker' \
  --objective 'Fix state preservation' --criterion 'blocking:behavior:Existing state is kept' \
  --ownership-path src/installer.ts
holyagent-cli assignment close <id> --outcome success --report-file <path> --accept 'All criteria supported'
```

- **`assignment create [--id-only]`:** creates a Ready Assignment without starting it, useful before running `plan` or launching a workflow.
- **`assignment dispatch`:** starts one Ready Assignment (`--id`), creates and starts a new one, or dispatches several at once via repeated `--id` or `--file <json-array>`. Accepts `--role-task` (case-insensitive, unique suffix allowed), `--role '<name>[ for <focus>]'`, `--criterion '<blocking|advisory>:<dimension>:<text>'` (`behavior`, `regressions`, `tests`, `scope`, `style`, `repo-standards`), and `--work-tree <path>` (any registered Git worktree of the clone).
- **`assignment start <id> [--work-tree <path>]`:** starts a Ready Assignment as direct work by the root, applying the same revision and file-overlap checks with no separate specialist id.
- **`assignment record <id> --agent <agentId> [--type <agentType>] [--effort low|medium|high|xhigh|max]`** (or `--failed`): records a manually launched or workflow specialist, or rolls back a failed launch.
- **`assignment raise <id...> --reason <text>`:** records why a Running Assignment is launching at a higher tier than `assignment dispatch` recommended.
- **`assignment close <id> --outcome success|failure|errored|interrupted|stopped [--accept <rationale>] [--report-file <path> | --from-agent]`:** saves the specialist's report. `--from-agent` reads the report from the specialist's Claude Code transcript or T3 thread, and records a Claude Code launch that nobody recorded. Passing `--accept` checks that the report's `evidence:` section backs up every blocking criterion, required label, and served goal criterion, exiting 3 (`InsufficientAcceptance`) if anything is missing.
- **`assignment accept <id> --rationale <text> [--carry-forward] [--report]`:** accepts a succeeded Assignment later or carries acceptance forward across an Intent revision.
- **`assignment list [--state <s|all>] [--role <words>] [--kind reader|writer|visual|inspector] [--full]`** and **`assignment show <id> [--full]`:** inspect Assignments, roles, launches, and Claude token spend (`apiEquivalentUsd`).

## Goals, status, ship timing, and edits

- **Goals and baselines:** add goal criteria on `intent create` or `intent update --material` with `--criterion '[<kind>|<target>|<stretch>] <text>'` (`kind` is `check` by default, or `metric`, `rubric`, `observation`; `target` is required before `stretch`), `--addition '<text>:checkable|guardrail'`, and `--assumption '<text>'`. Record the starting point once per revision with `intent baseline --summary <text> --evidence <path> --sha <sha>`; its output adds `stretch` (`on` or `off`, from `intents.requireStretch`) and, while a criterion still needs a goal, `next` with the command that sets it. Link Assignments to criteria with `--serves c1,c3` (acceptance then requires evidence for each served criterion).
- **Status and ship timing:** `intent update --status <text>` replaces the current status snapshot (`intent show --status` prints it with line breaks; `intent close` clears it). `--ship <version|future|whenever>` (and `--clear-ship`) records when the Intent is meant to ship (`intents.requireShip` makes it mandatory).
- **Incremental edits:** `intent update` and `assignment update` support atomic list edits with `--add-<list>`, `--remove-<list>`, `--remove-<list>-at <n>`, and `--replace-<list> <n=item>` ([Editing records](state.md#editing-records)).
- **State mode and sync:** `state mode [branch|work|local] [--choose] [--scope user|clone]`, `state branch [name]`, and `state sync` ([Carrying the state branch](state.md#carrying-the-state-branch)).

## Shared machine leases and notes

When several sessions share one computer, `lease` keeps heavy commands (full test suites, builds, GPU jobs) from fighting over the processor, memory, and disk. Work you are waiting for goes before work nobody waits for: a short job passes a long one, and the project you wrote to last moves up faster.

| Command                                                                                      | What it does                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lease run [--measure] [--card] [--disk] [--uses <name>] [--minutes <n>] [--first] -- <cmd>` | Waits for a slot, runs the command, and returns its exit code (`--measure` runs alone; `--card` uses the GPU slot alongside CPU; `--disk` waits for other disk work; `--uses` waits for the job that uses the same shared thing). On Linux all heavy commands together get half of the memory (all but 8 GiB from 16 GiB on), and one starts beside others only when what it used the last time fits |
| `lease status`                                                                               | Shows active and queued jobs across all sessions, plus current CPU, memory, and GPU usage. `busyCores` of a running job is how many cores it used in the last second, so a stuck job shows 0                                                                                                                                                                                                         |
| `lease reserve [--minutes <n>] [--measure] [--card] [--uses <name>] [--first]`               | Holds your place in line while preparing a heavy run (`--cancel` releases it)                                                                                                                                                                                                                                                                                                                        |
| `lease hold [--for <folder>] --said <words>`                                                 | Keeps the machine for one project when you say that it goes first, also between its jobs, until `lease hold --end`                                                                                                                                                                                                                                                                                   |
| `lease order <id>… --said <words>`                                                           | Reorders queued jobs when you explicitly ask for priority                                                                                                                                                                                                                                                                                                                                            |
| `aim start <text> --minutes <n>`                                                             | Says what the session will deliver and in how many minutes, and prints how the last five aims on this computer went, said beside taken. The program keeps the time in your own `.holyagent` folder, never in the project's records                                                                                                                                                                   |
| `aim end [<id>]`                                                                             | Ends the aim the session began last, or the one with the id, and prints the minutes said and taken. An aim nobody ends counts for nothing and is removed after a day                                                                                                                                                                                                                                 |
| `note add <text> [--path <dir\|file>]`                                                       | Saves a machine-wide note visible to all sessions on this host (`note list`, `note remove <id>`)                                                                                                                                                                                                                                                                                                     |
| `session pause`                                                                              | Keeps this session stopped, with no reminder that wakes it, until its next message                                                                                                                                                                                                                                                                                                                   |

## Council and browser detection

- **Council:** when enabled, `plan` and `assignment dispatch` list `council` and `councilSkipped`. Invoke members with `assignment council run` or `intent council run`, or record a run manually with `assignment council` / `intent council` ([The council](council.md)).
- **Browser detection:** `render detect` probes browser environment variables (`CHROME_BIN`, `CHROME_PATH`, `GOOGLE_CHROME_BIN`, `PUPPETEER_EXECUTABLE_PATH`), Playwright caches (`PLAYWRIGHT_BROWSERS_PATH`), and system Chrome, Chromium, or Edge, returning the first headless launch that succeeds.

## Managed Codex Cloud setup

For Codex Cloud, add one line to the environment's Install script ([the setup-script line](../install/codex-cloud.md#the-setup-script-line)), which runs:

```sh
holyagent setup codex --cloud [--non-interactive] [--dry-run]
```

It configures `CODEX_HOME` (or `~/.codex`), prints plain lines instead of TOON, and exits 0 on individual step failures so the container environment still finishes building.

The older agent CLI commands remain available: `holyagent-cli setup codex cloud [--instructions]` prints the instructions, and `holyagent-cli setup codex cloud --apply [--dry-run]` configures an explicit `CODEX_HOME` and returns `profile-configured`. Both routes remain untested in a live Codex Cloud environment ([Managed Codex Cloud](../install/codex-cloud.md)).

## Export a local skills archive

To export the installed package's portable skills as a ZIP outside any Codex profile directory:

```sh
holyagent-cli setup codex cloud --output ./holyagent-cloud.zip --dry-run
holyagent-cli setup codex cloud --output ./holyagent-cloud.zip
```

The archive contains only the portable plugin manifest and `skills/<name>/SKILL.md` entries ([Codex plugin format](https://developers.openai.com/plugins/build/plugins#plugin-structure)) with no local profiles, credentials, or launchers, and reports `cloudActivation: unverified`. To configure Codex Cloud, follow [Personal account: prepare the existing environment](../install/codex-cloud.md#personal-account-prepare-the-existing-environment).

## Under the hood: host adaptation (`HOLYAGENT_HOST`)

`HOLYAGENT_HOST` (`claude` by default, or `pi`, `codex`, `agy`; auto-detected for `agy` via `ANTIGRAVITY_CONVERSATION_ID`) adapts CLI help text, dispatch output, and telemetry to the calling host:

- **Codex:** `assignment dispatch` outputs `holyagent-<agent>` profile names without model or effort (since those are fixed in `agents/*.toml`), `plan` recommends direct launches only (no workflows), `reconcile` names `wait_agent`, and Claude-only or Pi-only features (`HOLYAGENT_ROUTING_PROFILE`, `assignment reports`, `vcs identity`, Claude hooks) are omitted.
- **Pi:** emits `model` and `effort` from `pi.routes`, uses `pi:<id>` and `pi-workflow:<run>/<id>`, and checks `HOLYAGENT_WORKFLOWS`.
