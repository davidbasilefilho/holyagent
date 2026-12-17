# The frontend benchmark

The benchmark compares how well an agent designs a front end with HolyAgent loaded and with only Anthropic's `frontend-design` skill. It covers several types of artifact (see [Types](#types)), one harness (Claude Code) and a local viewer. The code is in `scripts/benchmark/`; `mise run verify` runs its tests, never a round.

## A round

A round runs serially, one run for each condition, and repeats that pair as often as asked (a baseline run whose cell an earlier round ran unchanged is reused, see [Reusing a baseline run](#reusing-a-baseline-run)):

| Condition   | What the session loads                                                                  |
| ----------- | --------------------------------------------------------------------------------------- |
| `holyagent` | The HolyAgent plugin built at a named commit, and no `frontend-design` skill            |
| `baseline`  | Anthropic's `frontend-design` skill, as a plugin of its own, and nothing from HolyAgent |

Every run starts from a fresh copy of its type's versioned starter; for `web` that is `scripts/benchmark/starters/web` ( Next.js and React with the React Compiler on, strict TypeScript, Oxlint with type-aware tsrs, Oxfmt, Base UI, Tabler Icons and Geist, built as a static export). Every starter has its own lockfile, so its dependencies are not part of the repository's. The copy is a git repository with one commit, and its locked dependencies are installed before the session starts, by the runner through an install cache shared by the round's runs (`<out>/<round>/cache`), so they download once per round. Only the runner writes that cache; a session writes its own cache inside its run and cannot write the shared one, so one condition's session cannot influence the next through cached packages. One unattended `claude -p` session then reads the type's versioned Tide prompt (for `web`, `scripts/benchmark/prompts/tide-v1.md`), which asks for five distinct design visions of Tide, a personal day planner (a timeline you drag tasks onto, a focus timer that runs against it and a weekly review), for `web` as five separate routes, `/vision/1` to `/vision/5`. It names the bar: interactivity, fluidity, sensible but elegant animation and accessibility, and asks for visions that differ in layout, type, colour and motion, not only palette.

The prompt, the starter and the judge prompt are pinned by version: each type's `pinnedHashes` (in `scripts/benchmark/types/<type>/spec.ts`, gathered into `PINNED_HASHES` in `scripts/benchmark/assets.ts`) holds the hash each version had when it was set, a test fails when either file set changes without a new version, and every manifest records the hashes it ran with.

## Types

A round is of one type of artifact, chosen with `--type` (default `web`). The type decides the starter, the prompt, the rubric and judge prompt, the design skill the HolyAgent condition loads, any extra hosts the sandbox lets through, and the capture. The baseline always loads `frontend-design:frontend-design`. A run's id is `<condition>-<type>-r<n>`, the type is in the manifest's cell and is the `category` of its telemetry and its scores, and a baseline is reused only from a run of the same type. `run` refuses a round folder that already holds runs of another type (a `RoundTypeMismatch` error naming the round and its types), since one round has one evaluation category; name a new round for the other type.

| Type      | What the agent builds                                                                                                                                            | Prompt            | Starter      | Rubric and judge prompt          | HolyAgent skill            | Captured as                                                                                                                                                             |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------------ | -------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web`     | A Next.js static export with five routes                                                                                                                         | `tide-v1`         | `web-v1`     | `web-v1`, `judge-web-v1`         | `holyagent:web-design`     | Screenshots at 375, 768 and 1280 px and a browser video ([web capture](#web-capture))                                                                                   |
| `tui`     | An OpenTUI app with Solid, five visions chosen by an argument, replayed in the results app in Geist Mono                                                         | `tide-tui-v1`     | `tui-v1`     | `tui-v1`, `judge-tui-v1`         | `holyagent:tui-design`     | Frames as text and per-cell styles at 80x24, 120x40 and 160x50, pictures of them and a replayed video ([terminal capture](#terminal-capture))                           |
| `desktop` | An Electron app (React with the React Compiler, Base UI and Tabler Icons), five visions chosen by an argument, in a sandboxed window with a typed preload bridge | `tide-desktop-v1` | `desktop-v1` | `desktop-v1`, `judge-desktop-v1` | `holyagent:desktop-design` | Pictures of the window at 800x600, 1280x800 and 1680x1050, pictures of the key steps of a scripted interaction and its recordings ([desktop capture](#desktop-capture)) |

Every rubric scores the same 15 criterion ids (those of `rubrics/web-v1.ts`), each read for its medium, so a score file and the results site keep one shape across types.

### Adding a type

A type is one folder and one registry line; nothing else in the runner names a type.

1. `scripts/benchmark/types/<id>/spec.ts` exports a `TypeSpec` (`types/contract.ts`), data only so the score schemas and the results site can import it without the capture's dependencies: the id and label, the prompt, starter and judge prompt versions with their `pinnedHashes`, the rubric (`version`, `criteria`, `render`), the HolyAgent and baseline skills for the preflight, `sandboxHosts` (extra hosts the session's install truly needs, usually none), the gates (id, label, what passes), the capture sizes (`px` or `cell`) and the build output (`directory`, and `site` when a browser opens it, so the export keeps it as `site`).
2. `scripts/benchmark/types/<id>/capture.ts` exports `capture: CaptureFunction`, which gets the run id, the run folder and the workspace and returns a capture report with exactly the spec's gates (`TypedCaptureReport` in `schema.ts`): flat `screenshots` (`vision`, `width`, `height`, `unit`, `file`), any other stored files in `files` (`kind`, `vision`, `size`, `label`, `file`) and an optional `video`. It may reuse `commandGate` and `skipped` from `scripts/benchmark/capture.ts`, and is loaded only when a run of the type is captured (`types/captures.ts`).
3. The pinned files: the starter in `scripts/benchmark/starters/<id>/` (its own lockfile; trusted postinstalls only), the prompt in `prompts/<prompt version>.md`, the rubric in `rubrics/<id>-v1.ts` and the judge prompt in `prompts/judge-<id>-v1.md`, which embeds the rubric's `render()` output.
4. One line in `scripts/benchmark/types/registry.ts`: the spec in `SPECS`. `scripts/benchmark/types/registry.test.ts` then checks the hashes, that the judge prompt embeds the rubric, that the skill exists in the built plugin and that the capture module loads.

### Isolation

Each session is started with `--setting-sources project,local`, `--strict-mcp-config` and one `--plugin-dir` for its own condition. The `user` source, which holds the maintainer's own plugins, skills, hooks, agents and memory file, stays out of the session, and nothing edits the maintainer's settings. The session's own settings come from the file the runner writes into the run's folder and passes with `--settings` (see below).

### What a session is given

Each session stands for a person who installed and set up their condition on their own computer:

- The Skill tool is allowed in both conditions (`Skill` in the settings file's allow rules), since HolyAgent's skills and the baseline's `frontend-design` skill are part of what is compared. Under `dontAsk` a tool that no rule allows is denied, and the settings of rounds 1 and 2 allowed only Edit and Write, so `2026-12-web-1` and `2026-12-web-2` ran with the Skill tool denied in both conditions: neither condition could load a skill.
- The session environment drops the markers of a claude.ai cloud session, `CLAUDE_CODE_REMOTE`, the other `CLAUDE_CODE_REMOTE_*` variables and the `CCR_*` variables (`sessionEnvironment`), so a round run from a cloud container does not start cloud sessions with HolyAgent's cloud setup checks. It keeps everything else, the login and the network proxy variables (`ANTHROPIC_BASE_URL`, `HTTPS_PROXY`, the CA bundles) included.
- The HolyAgent run starts set up. The runner writes the project settings that `holyagent setup claude --scope local` makes sure exist into the workspace as `.claude/settings.local.json` before the session and removes the file after it, before capture (`holyagentWorkspaceSettings` in `scripts/benchmark/conditions.ts`, built from HolyAgent's own setup defaults: the root agent, attribution, the subagent cache TTL, the compaction window and the root's per-model effort, and the marketplace and plugin entries). In a git workspace the file is listed in `.git/info/exclude`, so it never shows in the agent's diff. HolyAgent's SessionStart check counts the session folder's local settings towards its required keys, so it adds no setup line, and the session loads the file through its `local` setting source. The maintainer's user settings and HolyAgent user config are neither read for this nor written. The plugin entry is `false`, because the commit's plugin comes from `--plugin-dir` and a marketplace copy the maintainer installed must not load beside it. The baseline gets no such file and nothing of HolyAgent. Before this, a HolyAgent session that started with incomplete setup was told to load the setup skill before its task.

The session reports what it loaded at its start. The runner checks that report against the condition: the baseline must show the `frontend-design` skill and nothing named `holyagent`, and the HolyAgent run must show the HolyAgent plugin and no `frontend-design`. A session that breaks this, or reports nothing, is recorded with the exit status `isolation-violation`, is not captured, and stops the round.

### The login, limits and permissions

The session runs on the maintainer's own Claude Code login. `--bare` is never used, as it would stop reading the login, and the benchmark never reads or copies the token. `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` are removed from the session's environment, so a key cannot replace the login and bill the API, and so are the cloud markers (see [What a session is given](#what-a-session-is-given)).

A rate limit (status 429 or 529, an overloaded service) is retried from a fresh copy after a wait that starts at one minute, doubles up to 30 minutes and is never shorter than the service asked, for at most six tries; every try is in the manifest. A plan limit (the session, weekly, Opus or Sonnet allowance) that states when it resets is waited out: the runner sleeps until that time plus a two-minute margin, logs the wait, and then resumes the same run from a fresh copy of the starter, with no rerun of the command. The wait is one entry (`plan-limit`, with the wait in `backoffMs`) in the run's tries and does not use up the six rate-limit tries. `--max-wait-minutes` bounds one wait (default 330, a 5-hour window with room for the margin). A limit with no stated reset time, one that resets later than the bound (a weekly allowance, say), or one still in force after the reset it stated stops the round at once with exit code 2. A run that was stopped leaves no record, so running the same command again repeats it and skips the runs already finished.

A session may run for 90 minutes by default (`--timeout-minutes`), which five visions with background agents need. The limit is the same for both conditions and is recorded in each run's manifest as `timeoutMs`; a session that passes it is stopped and recorded as `timed-out`.

### Confinement

The session never runs with `bypassPermissions`. It runs with `--permission-mode dontAsk`, in Claude Code's own sandbox, set by a settings file the runner writes into each run's folder, outside the workspace (`session-settings.json`, from `sandboxSettings` in `scripts/benchmark/conditions.ts`), and passes with `--settings`. A flag file is needed because Claude Code ignores the allow rules of an untrusted workspace's own `.claude/settings.json`, which would leave Edit and Write denied under `dontAsk`, and under `blockReadsOutsideWorkingDirectories` it also ignores that file's `allowRead` entries. Outside the workspace, the agent cannot edit it either. The maintainer's own settings are not touched. The file:

- turns the Bash sandbox on and makes it mandatory: `sandbox.enabled`, `failIfUnavailable` (the session refuses to start when the sandbox cannot), `allowUnsandboxedCommands: false` (a command cannot retry outside it) and no `excludedCommands`
- keeps command writes to the workspace, the temporary folder and one install cache inside the run (`BUN_INSTALL_CACHE_DIR` points there), and allows the network only to `registry.npmjs.org`, which the install needs, and to the hosts the round's type adds (`sandboxHosts`; none for `web`, `tui` and `desktop`)
- denies commands any read of the npm, `gh`, git, ssh and Claude credential files (`CREDENTIAL_FILES`), since the reachable registry could otherwise carry a token out
- opens for reading only the directories that hold `bun` and `node` (`toolchainDirectories`, resolved through symlinks) and the condition's own plugin folder, since `blockReadsOutsideWorkingDirectories` hides the home folder from commands, where Bun and version managers usually install and where the run's assets sit; HolyAgent's CLI runs from its plugin folder, so without it the HolyAgent condition would lose its own tools
- sets `autoAllowBashIfSandboxed`, so sandboxed commands run with no prompt, and `dontAsk`, which denies anything else that would prompt
- confines the file tools, which run outside the sandbox: Edit and Write are allowed in the working directory only, reads and writes outside it are refused, `.claude` is not writable, and WebFetch and WebSearch are denied
- allows the Skill tool, so each condition can load its skills

Print mode stops a session's background subagents ten minutes after its main turn ends. The first round lost both conditions' visions that way, since each delegated them to background agents and ended its turn, so the session environment sets `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0` (`sessionExtras`): print mode then waits for them and wakes the main agent when each finishes, and the run's `--timeout-minutes` bounds the whole session.

Requirements: macOS, Linux or WSL2 (on Linux and WSL2, `bubblewrap` and `socat` installed); native Windows has no sandbox, so its sessions refuse to start there (`failIfUnavailable`). Limits to know: Claude Code's documentation says the sandbox is not a security boundary, and hooks and local MCP servers run outside it, so the HolyAgent condition's plugin hooks run with the maintainer's access. The first real session (2026-12-14, Linux) proved two gaps in the earlier version, which wrote the settings into the workspace: Edit and Write were denied and `bun` was not found; the next one showed the HolyAgent CLI could not be read from its plugin folder. Probe sessions with the settings file passed through `--settings` then ran `bun --version`, wrote and edited a file, and could not read `~/.claude.json` or `~/.ssh`. After each round, read `session.jsonl` for `permission_denials` and for commands that failed on the sandbox, and widen `ALLOWED_DOMAINS` only for a host the install needs.

Sources (read 2026-12-14): `https://code.claude.com/docs/en/sandboxing.md`, `https://code.claude.com/docs/en/sandbox-reference.md`, `https://code.claude.com/docs/en/sandbox-setup.md`, `https://code.claude.com/docs/en/permission-modes.md`, `https://code.claude.com/docs/en/permissions.md` and `https://code.claude.com/docs/en/settings-reference.md`.

## The manifest

`manifest.json` is written once, when the session ends, and never rewritten: the file is created exclusively and a second write fails. It is decoded with Effect Schema, refusing unknown fields, then checked against the domain rules (the condition and the cell agree, the baseline records the skill's hash, time runs forward). It holds:

- the cell: HolyAgent version and commit (or `none`), harness and its version, model, effort, type, prompt version, starter version and repeat
- the hashes of the prompt, the starter and, for the baseline, the `frontend-design` skill (the branch it is downloaded from moves)
- start and end times, the time limit the session ran under, the exit status (`completed`, `failed`, `timed-out` or `isolation-violation`) and code, turns, tokens and the cost the session reported; the tokens are those of every model of the session, subagents included (the earlier rounds recorded the main thread's only, so their token columns are not comparable with a later round's)
- what the session loaded, and one entry for each try
- `reusedFrom` (round and run id), only on a run taken from an earlier round instead of run

A run folder also holds `metrics.json`, written once just before the manifest. It is read from the session's stream into numbers, model ids, tool names and enums, never text (no prompt, answer, command, path or tool input):

- the spend of each model (input, output, cache write and cache read tokens, and the cost the session reported for it), subagents' models included, and their sum
- the session's cost, turns, wall time and API time, and `wakes`, the results the session wrote after its first (each wakes the main agent)
- subagents: spawned, completed, failed, stopped and unfinished (started and never seen to end), and how many of each type
- permission denials, in total and by tool
- idle gaps: stretches of a minute or more in which the stream carried nothing, their number, total and the longest, from the stream file's size sampled every five seconds (so a gap is known to within a few seconds)

A session that wrote no result (one stopped by its time limit) is summed from its assistant messages instead, with no cost. After each run the runner logs a warning when a completed session left subagents unfinished (the first round lost its visions that way) or when the sandbox denied tool calls; HolyAgent runs first, so the warning comes before the baseline spends anything.

## Telemetry of a run

Every round, run, iteration and category carries telemetry drawn from that round's own runs and recorded apart from the maintainer's everyday HolyAgent telemetry. Nothing of the account's telemetry is read or written, and the records leave only inside the committed round ([Recorded rounds](#recorded-rounds)). The runner does it all: the agent in the session and the person running the round take no step.

**Recording.** Before a HolyAgent session starts, the runner makes a `.holyagent-telemetry` folder in the run's workspace. That opts the workspace in to directory-scoped telemetry ([telemetry.md](telemetry.md#a-directory-that-keeps-its-own)): the plugin's hooks and CLI, whose working directory is inside the workspace, record the command or hook name, duration, exit code and error tag (the metadata fields of the everyday telemetry, no prompt, path or stream text) into it, never into the account's repository, with no remote, sync or background job. The sandbox lets commands write the workspace, so the CLI records as well as the hooks. After the session the runner moves the folder out of the workspace, which the agent can change, to `telemetry/` in the run's folder. The baseline loads no HolyAgent, so it has no such folder. A completed HolyAgent run with no records is logged as a warning.

**The run's record.** `telemetry.json` is written once beside `metrics.json`, before the manifest, and holds (schema `RunTelemetry` in `scripts/benchmark/schema.ts`):

- `build`: the HolyAgent build the run loaded: version, commit, the ref asked for, the channel (`development` for a `-dev.` prerelease, else `release`), where the plugin was taken from in the repository and the hash of the plugin as extracted. The harness version and the model are in the manifest's cell, so the data says exactly which build produced each score. `null` for the baseline.
- `stream`: the session's totals from `metrics.json`: spend and tokens by model, turns, wakes, subagents, denials and idle gaps.
- `holyagent`: `status: "recorded"` with the summary of the run's records (their number, and for the total, each command and each hook: count, failures, total, p50 and p95 duration in milliseconds, and the failures by error tag, `none` for a failure with no tagged error), or `status: "none"` with the reason, for the baseline, which has the stream part only.
- `iterations`: the same split by vision.

**Iterations.** The session is split into stretches by the stream: a stretch starts when a vision first shows, which is a Write, Edit or Bash call whose path or command names `vision/<n>` (a read of it does not count), and ends when the next one shows; the stretch before the first is `vision: null`. Each stretch carries the stream's part (tokens of the messages that began in it, messages, agents spawned, denials, idle gaps) and the summary of the HolyAgent records written in it (by the time of the record, against the session's start). The times are known to within the stream's sampling, a few seconds, and visions that agents build in parallel blur: the stretches follow the order the visions first showed in, so work on an earlier vision after a later one began counts for the later one. The iterations' tokens come from the assistant messages, the run's totals from the result's per-model table, so they can differ slightly.

**Aggregates.** `telemetry-summary.json` in the round's folder is derived from the runs' `telemetry.json` and `telemetry/` records, and written again whenever a round completes (`bun scripts/benchmark/main.ts telemetry --round <id>` does it for any round under `--out`). It lists each run with its status (`recorded`, `none` or `missing`) and build, and the aggregate (`Aggregate`, `RoundTelemetry` in `schema.ts`) per category (the type of artifact: `web`, `tui` or `desktop`) and condition, per condition and for the round: the streams' sums, the HolyAgent summary over all records of the runs together (so the percentiles are those of every record, not an average of runs) and the same split by iteration. A run recorded before telemetry existed, or reused from such a round, has no `telemetry.json`; it is counted `missing` and adds nothing, never an estimate. A round that must compare against a baseline with its telemetry runs it again (`--no-reuse`).

## Reusing a baseline run

The baseline condition loads nothing of HolyAgent, so a round that changes only HolyAgent's commit would run an identical baseline again. The runner reuses a stored baseline run instead, when every one of these holds:

- it is a baseline run of another round, of the same type and repeat, and its round has no `round.json` with an `invalid` reason
- the same model, effort, harness and harness version, prompt version and hash, starter version and hash, and the same hash of the `frontend-design` skill
- it completed (not `timed-out`, `failed` or an isolation violation), it has its `capture.json`, and its last try took no longer than this round's `--timeout-minutes`, so both conditions had the same time

The newest such run is copied into the new round (its manifest, prompt, settings, workspace without `node_modules`, captures and metrics; the install cache stays behind), and its manifest is written again under the new round's name with `reusedFrom`. No session runs for it. When no stored run qualifies, the round log says why for the newest stored run of the same repeat, for example `harness version 2.1.347 -> 2.1.350` after a Claude Code update, and the baseline runs as before. `--no-reuse` runs every baseline again. A HolyAgent run is never reused, since its commit is what a round changes; a repeat that is not stored runs, and a stored run only matches the repeat it was.

The judge still scores both conditions of the round in one blind pass, a reused baseline included, so the comparison does not mix two judging sessions. The runs are looked for under `--out`, where a run's folder is whole; the copies in `benchmark/rounds/` keep no workspace or session stream, so they do not serve.

## Preflight

A round that cannot be valid should cost nothing. Before the first run of each condition that has a run to make, the runner starts one short session of that condition in the same sandbox and with the same settings file a run gets (written the same way, with a cache of its own), on a small model (`--preflight-model`, default `haiku`; no effort flag), for at most eight turns and five minutes, in an empty workspace with no starter install, given the same set-up posture as a run. It asks for four small steps: `bun --version`, a listing of the condition's plugin folder, a file written with the Write tool, and the condition's skill loaded with the Skill tool (the type's HolyAgent skill, `holyagent:web-design` for `web`, or `frontend-design:frontend-design`). A condition whose runs are all done or reused is not probed, and a passed probe leaves `<out>/<round>/preflight/<condition>/passed.txt`, so calling the round again after a stop does not repeat it.

The round stops before any run, with exit code 1 and one line for each cause, when:

- the machine lacks the sandbox (native Windows; `bwrap` or `socat` on Linux) or `bun` is not on the PATH, which is found without a session
- the session does not complete, which is what `failIfUnavailable` gives on a machine that cannot sandbox
- it loaded the wrong condition (the same isolation check a run gets) or a tool call was denied
- `bun` did not run, the plugin folder was not readable or the Write tool did not write, each checked from the file the step left in the workspace
- the session start carried HolyAgent's setup line (setup incomplete, or questions open), or the Skill tool did not load the condition's skill, each read from the session's stream
- the plan's usage limit is reached or the service is rate limited

This is the failure class of the first real session (Edit and Write denied, `bun` not found, the HolyAgent CLI unreadable from its plugin folder) and of the first preflight of `2026-12-web-3`, run from a claude.ai cloud container: the HolyAgent session started as a cloud session with incomplete setup, was told to load the setup skill, and the Skill call was denied. It cannot show what only a long run shows: round 1 was invalid because print mode ended the background agents ten minutes after the main turn, which a short session does not reach. That is covered by `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0` and, after each run, by the unfinished-subagent warning above. `--skip-preflight` starts the round without the probe.

## Capture

After the session, the type's capture runs on the agent's folder and writes `capture.json` once, with `captures/` and `logs/` beside it. Each `bun run` gate (build, type check, lint) runs under a ten-minute limit in a process group of its own: past it, the gate fails saying so, and the script and anything it started are killed. The gates are not a judgement of the design; they say which runs are worth a person's look. A `web` report keeps the shape of rounds 1 to 3 (which still decode, with no `type` field); every other type's report names its `type` and carries exactly that type's gates.

### Web capture

The automatic gates are:

| Gate                               | Passes when                                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Build                              | `bun run build` exits 0                                                                                                        |
| Type check                         | `bun run typecheck` exits 0                                                                                                    |
| Lint                               | `bun run lint` exits 0                                                                                                         |
| No console errors                  | No console error, uncaught exception or failed request on any vision at any width, or during the video                         |
| No serious axe violation           | axe finds no `serious` or `critical` violation on any vision at any width                                                      |
| Five visions present, each renders | Each vision is no starter placeholder, shows some text, throws nothing at three widths, and the five look different at 1280 px |

A failed build leaves the browser gates `skipped`. The built app is served by the benchmark itself, so the agent's own dev server is never involved. Capture stores a full-page Playwright screenshot of each vision at 375, 768 and 1280 px and one short desktop video in which each vision is scrolled, tabbed through, hovered and pressed.

### Terminal capture

The `tui` starter (`scripts/benchmark/starters/tui`) is TypeScript on Bun with `@opentui/core` and `@opentui/solid`, strict TypeScript, Oxlint with type-aware tsrs and Oxfmt with the web starter's rules, and its own `bun.lock`. Each vision is the default export of `src/vision/<n>/index.tsx`; `bun run start <n>` runs one in a real terminal, and the capture imports each one on its own. The prompt (`prompts/tide-tui-v1.md`) is Tide with the same bar, translated to the terminal: keyboard first, responsive from 80x24 to 160x50, and one shared set of keys so the scripted interaction drives every vision the same way (arrows select and move, tab changes region, enter picks up and drops a task, space starts and pauses the timer, `w` opens the weekly review, `TIDE_REDUCED_MOTION=1` and `NO_COLOR` respected).

Capture runs the gates `build`, `typecheck` and `lint` as for `web`, then renders each vision in a Bun process of its own inside the workspace, with OpenTUI's headless test renderer (`testRender` from `@opentui/solid`), from a driver it copies into `.benchmark-capture/` and removes after (`types/tui/driver.ts`). Each vision is rendered at 80x24, 120x40 and 160x50, then driven at 120x40 through the scripted steps in `types/tui/frames.ts` (select, pick up, move, drop, start and pause the timer, open and close the weekly review), sampling a frame every 100 ms and keeping each that changed, with its time. A renderer runs for at most 90 s, in a process group of its own that is killed when it ends or runs out of time, so a vision that starts a background process cannot hold the capture up or outlive it. The driver writes its result after the vision loads, after each size and after the interaction, so a vision that hangs or crashes late keeps the frames it already showed; the process's end (stopped after 90 s, crashed with a signal, or an exit code) is then added to that vision's runtime errors.

| Gate                           | Passes when                                                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Build, Type check, Lint        | `bun run build`, `bun run typecheck` and `bun run lint` exit 0                                                                                 |
| No crash or uncaught error     | No vision throws, logs a console error, rejects a promise or stops its process at any size or during the interaction                           |
| No garbage in a frame          | Every frame is its terminal's size, every row adds up to its width, and no cell holds a control character, a printed escape sequence or U+FFFD |
| Five visions present, distinct | Each vision renders at every size, is no starter placeholder, shows some text, and the five draw differently at 160x50                         |

A failed build leaves the three rendered gates `skipped`. What it stores, all listed in `capture.json`:

- `captures/frames/vision-<n>-<w>x<h>.json` (`kind: "frame"`): the frame as text and as rows of spans, each with its text, cell width, foreground and background as `#rrggbbaa` (alpha `00` is the terminal's default colour) and OpenTUI's attribute bits (bold 1, dim 2, italic 4, underline 8, blink 16, inverse 32, hidden 64, strikethrough 128), and the cursor
- `captures/vision-<n>-<w>x<h>.png`, the screenshots: each frame drawn from its JSON in Chromium in Geist Mono, white on black, with the font embedded from `@fontsource-variable/geist-mono` so nothing is fetched at capture
- `captures/interaction/vision-<n>.json` (`kind: "interaction"`): the steps and every changed frame with its time in milliseconds, and `captures/interaction/vision-<n>-step-<k>.png` (`kind: "interaction-step"`) for the key steps
- `captures/interaction.webm`: the five interactions replayed at their own timing in Geist Mono (its faces are loaded before the first frame is drawn), captioned with the vision and step
- `logs/render-vision-<n>.log`: each renderer process's output

The interaction JSON keeps every changed frame with its styles, about 4 MB for a run.

### Desktop capture

The `desktop` starter (`scripts/benchmark/starters/desktop`) is an Electron app: React with the React Compiler, Base UI and Tabler Icons in the renderer (built with Vite, with Babel running the compiler), strict TypeScript, Oxlint with type-aware tsrs and Oxfmt with the web starter's rules, and its own `bun.lock`. `bun run build` writes the main process and the preload script (bundled by Bun as CommonJS, since a sandboxed preload cannot load ES modules) and the renderer to `dist/`; `bun run start --vision=<n>` opens vision `<n>`, and the capture launches each one on its own, as `electron <workspace> --vision=<n>`. Each vision is the default export of `src/renderer/vision/<n>/index.tsx`.

The starter's window follows Electron's security guide: `contextIsolation`, `sandbox` and no `nodeIntegration`, kept in `src/main/security.ts` and spread into the `BrowserWindow`, a preload script that exposes one typed object (`window.tide`, whose type is `TideApi` in `src/shared/contract.ts`), a strict content security policy in the page, windows that cannot open other windows or navigate away, and every permission request refused. `registry.test.ts` checks these. Electron downloads its binary the first time it runs, so the starter's `postinstall` script (`install-electron`) fetches it while the runner installs the workspace, outside the agent's session; the capture then finds it under `node_modules/electron`.

The prompt (`prompts/tide-desktop-v1.md`) is Tide with the same bar, read for a desktop app: a resizable window, the native menu with its shortcuts, the system theme, and one shared set of keys and two markers (`data-tide="task"` and `data-tide="timeline"`) so the scripted interaction drives every vision the same way (arrows select and move, enter picks up and drops a task, space starts and pauses the timer, `w` opens the weekly review, `?` shows the shortcuts, a pointer drag from a task to the timeline). The rubric `desktop-v1` and its judge prompt score the same 15 criterion ids.

Capture runs the gates `build`, `typecheck` and `lint` as for `web`, then starts an Xvfb of its own (a virtual 1920x1200 screen) and, for each vision, a driver (`types/desktop/driver.ts`) that launches the workspace's Electron with Playwright's Electron support, with the session recorded. The driver watches the renderer's console, uncaught exceptions, failed requests and crashes and, through a hook preloaded into the main process (`types/desktop/main-hook.cjs`, from its first line), the main process's `console.error`, uncaught exceptions and unhandled rejections, reloads the page once the listeners are on, sets the window's content to 800x600, 1280x800 and 1680x1050 and takes a picture of each (and counts how many pixels of the compositor's frame differ visibly from its commonest colour), then plays the scripted steps in `types/desktop/observations.ts` at 1280x800 (select, pick up, move, drop, start and pause the timer, open and close the weekly review and the shortcuts, drag a task, hover a control, narrow the window to 800x600 and widen it again).

| Gate                             | Passes when                                                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Build, Type check, Lint          | `bun run build`, `bun run typecheck` and `bun run lint` exit 0                                                                                                                                                     |
| No console or main-process error | Every vision starts, opens a window and stays up with no console error, uncaught exception, failed request, renderer crash, main-process `console.error`, uncaught exception or unhandled rejection, or early exit |
| Every window paints at its size  | At each size the window's content is the size asked for and at least 100 pixels of the compositor's frame differ visibly from its commonest colour (a blank window fails)                                          |
| Five visions present, distinct   | Each vision is no starter placeholder, shows some text at every size, and the five render differently at 1680x1050                                                                                                 |

A failed build leaves the three rendered gates `skipped`; a workspace with no Electron binary, no Xvfb on Linux or no Playwright ffmpeg is a capture that could not run (`CaptureFailed`), not a failed gate. Each driver runs under the capture's time limit with its own process group, which is killed when the driver ends or runs out of time; Electron, which Playwright starts in a group of its own, is stopped through the process id the driver keeps while the app runs. A vision whose app hangs, crashes or is stopped fails the runtime gate and says so. What it stores, all listed in `capture.json`:

- `captures/vision-<n>-<w>x<h>.png`, the screenshots, of the window's content
- `captures/interaction/vision-<n>-step-<k>.png` (`kind: "interaction-step"`) for the key steps of the interaction
- `captures/interaction/vision-<n>.webm` (`kind: "video"`): the recording of each vision's whole session
- `captures/interaction.webm`: the five recordings joined in order, when an `ffmpeg` is on the path (Playwright's own build cannot join them); without one the report has no `video` and the five recordings remain
- `logs/drive-vision-<n>.log`: each driver process's output

Limits of capturing under Xvfb. The virtual display has no window manager, so there is no title bar, border, caption buttons or shadow in any picture or video, and no real focus or inactive-window state: the pictures are of the window's content, and the judge prompt says so. Native menus (the menu bar and the accelerators) are not exercised, because the scripted interaction sends key events to the page; a vision's menu commands are only as checked as the starter's wiring. Light, dark, high-contrast and text-scale settings are not captured (the display has one theme). On Linux the app is started with `--no-sandbox`, `--disable-gpu` and `--disable-dev-shm-usage`, because a container usually runs as root with no setuid sandbox helper and has no GPU: the window's own `sandbox: true` still holds, but Chromium's process sandbox is off during capture, and rendering is software-only. The same capture on macOS or Windows opens real windows on the desktop, with real chrome that the picture still leaves out, since it is of the page.

## Running the first round

On the maintainer's machine, with Bun, git, `claude` logged in, and the dependencies installed (`bun install --frozen-lockfile`):

```sh
bunx playwright install chromium            # once: the browser and the video encoder
bun scripts/benchmark/main.ts run \
  --round 2026-12-web-1 --holyagent <commit-or-ref> --model opus --effort high --repeats 3
```

`--type <web|tui|desktop>` picks the type (default `web`); a round holds one type, so name rounds for it (`2026-12-tui-1`). `run` stops with an error when the round's folder already holds runs of another type. The `desktop` type also needs Xvfb on Linux (`apt install xvfb`) and, for the one joined video, an `ffmpeg` on the path (see [desktop capture](#desktop-capture)).

`mise run benchmark -- run ...` is the same command. `--holyagent` names a commit of this repository that commits the built plugin (`packages/integrations/claude/dist/holyagent`); the plugin is extracted with `git archive`, so the working tree is never read. The first run downloads the `frontend-design` skill from `anthropics/skills` into the output folder; `--frontend-design <plugin folder>` uses a folder you give instead. Other options: `--out` (default `~/holyagent-benchmark`), `--timeout-minutes` (default 90), `--max-wait-minutes` (default 330), `--no-reuse`, `--skip-preflight`, `--preflight-model`, `--claude` (the executable) and `--repo`. If Playwright's own Chromium is not installed, capture uses an installed Chrome, or the executable named by `BENCHMARK_BROWSER`.

A round runs for hours, longer than some machines let a command run in the background: a claude.ai cloud container stops a background command after two hours, which killed the first baseline try of `2026-12-web-3`. `--detach` starts the same round in a process group of its own and returns at once, writing the runner's process id to `<out>/<round>/runner.pid` and its output to `runner.out`; `bun scripts/benchmark/main.ts status --round <id> [--out <folder>] [--lines <n>]` says whether that runner still runs and prints the end of `round.log`. A round that stops anyway (the container restarts, say) continues when the same command runs again, since finished runs are skipped.

Capture records a video of every run, which needs Playwright's own ffmpeg build for the installed Playwright version; a machine can have the browser without it (the cloud image is built for another Playwright release). `run` and `capture` run `playwright install ffmpeg` first, which downloads it once and does nothing when it is there. On Linux the session sandbox needs `bubblewrap` and `socat` (see [Confinement](#confinement)); the cloud environment's setup script installs both, with the ffmpeg build.

The command prints each step and writes `<out>/<round>/round.log`. Exit code 1 with a preflight message means the round was not started (see [Preflight](#preflight)). Exit code 2 means the round stopped (a plan limit that cannot be waited out, a lasting rate limit or an isolation violation); run the same command again after the limit resets. `bun scripts/benchmark/main.ts capture <run folder>` captures a run whose capture could not run (no browser, say).

Layout of the output folder:

```text
<out>/assets/                       the downloaded skill and one extracted plugin per commit
<out>/<round>/round.log
<out>/<round>/cache/                the install cache the runner's installs share; no session writes it
<out>/<round>/preflight/<condition>/  the preflight session's files and, once passed, passed.txt
<out>/<round>/telemetry-summary.json  the round's derived telemetry: per run, category, condition and round
<out>/<round>/<condition>-<type>-r<n>/
  manifest.json  capture.json       written once
  metrics.json                      the session's measurements, from its stream (not on runs of the first two rounds)
  telemetry.json                    the run's telemetry: build, stream totals, HolyAgent summary, iterations
  telemetry/                        the HolyAgent hook and CLI records of the run (HolyAgent runs only), moved out of the workspace
  prompt.md  session.jsonl          the prompt given and the session's raw stream
  session-settings.json             the session's sandbox and permission settings, passed with --settings
  workspace/                        the agent's project, with its git history
  cache/                            the session's own install cache
  captures/  logs/                  screenshots, video and the gates' output
```

## Viewing

```sh
bun scripts/benchmark/main.ts view [--out <folder>] [--port 4173]
```

The viewer lists every run grouped by cell, with its exit status, turns, cost, time and gate count. Choosing two runs shows them side by side: both cells and numbers, the gates in one table with their findings, each vision's screenshots at the type's sizes, and the two videos. The gate rows are the type's own. Only runs of the same type compare. It listens on `127.0.0.1` and serves only the `captures/` and `logs/` folders of the runs.

## Plan usage of a round

A round runs on the maintainer's plan, so what it uses matters as much as what it finds. Every figure below is read from the manifests and the judge report committed in `benchmark/rounds/`; the dollar figures are the cost the sessions reported, not a bill.

### Where round 2 spent it

| Round 2 (`2026-12-web-2`) | Cost         | Turns | Output tokens | Cache reads | Session time                                                  |
| ------------------------- | ------------ | ----- | ------------- | ----------- | ------------------------------------------------------------- |
| HolyAgent                 | $29.95       | 81    | 72,888        | 5.08 M      | 50 min, timed out                                             |
| Baseline                  | $23.93       | 37    | 11,494        | 2.81 M      | 38 min                                                        |
| Judge                     | not recorded | -     | -             | -           | 9 built visions used by hand at three widths, one placeholder |
| Round                     | $53.88       |       |               |             |                                                               |

The token columns cannot rank the cost: the baseline has a sixth of HolyAgent's output tokens and four fifths of its cost, because the manifest counted only the main thread. `metrics.json` now counts every model, which is the first thing the next round reads. The largest avoidable costs, in the order the records show them:

1. **A baseline run that repeats an unchanged cell: $23.93, 44% of the round.** Nothing about it changes when only HolyAgent's commit does. Reuse removes it (see [Reusing a baseline run](#reusing-a-baseline-run)), as long as Claude Code is the same version as when it ran (2.1.347) and the stored run folder is still under `--out`; otherwise it runs again and the log names the difference.
2. **A round that is invalid: round 1 spent $30.41 (HolyAgent $14.08, baseline $16.34) and produced nothing to judge, 36% of all the benchmark has used so far.** The preflight covers the failure class that makes a run unable to start or to write, for the cost of one short small-model session per condition. It does not cover round 1's own cause, which only a long run shows; the unfinished-subagent warning after the first run does, so a maintainer watching the log can stop before the second condition spends.
3. **A HolyAgent run that takes the whole time limit and still leaves a vision unbuilt: $29.95 for four of five visions, the fifth the starter placeholder and so 0 in the judge's mean.** The records say how much it spent, not where. The 2026-12-15 efficiency findings (below) are aimed at its overhead, and `metrics.json` will say where the next one went: spend per model, subagents by type, wakes and idle gaps. No figure is claimed for the saving.
4. **A try that a plan limit throws away.** The runner waits for the reset and runs the session again from a fresh copy, so what the cut-off try spent is lost; the committed records show no such try in round 2, so it is not counted here, and it is not changed.
5. **The judge.** Its spend is not in any committed record, so it is not counted. It is one judge pass over every vision of every run, at three widths, with real use of each, and a vision that is the starter placeholder scores 0 by the prompt's own rule, so it needs no use. The judge prompt, rubric and blindness are frozen, so the change here is to measure it: the judge is an Assignment of the root, and `assignment close` records what the agent spent on the Claude host (#348).

### The 2026-12-15 efficiency findings and the round flow

| Finding                              | Applies to the round flow?                                                                                                                                                          | What holds                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #342 tool allowlists for specialists | HolyAgent condition and judge: yes. The runner: no.                                                                                                                                 | The condition runs the plugin of a dev commit, whose agent files carry the allowlists. A round's sessions start with `--strict-mcp-config` and `--setting-sources project,local`, so no connector exists for a specialist to inherit, which is how the context of a specialist stays small in a round. The judge is an inspector, which has an allowlist.                               |
| #343 lean CLI output                 | HolyAgent condition: yes (it calls its own CLI). Runner and baseline: no.                                                                                                           | By the dev commit. The runner calls no HolyAgent CLI.                                                                                                                                                                                                                                                                                                                                   |
| #344 no resume decisions             | HolyAgent condition: yes. Runner: no.                                                                                                                                               | By the dev commit. A try always starts a new session (`--no-session-persistence`) in a fresh folder; the runner never resumes a session, and a plan-limit wait reruns the run whole, never as a resume. The judge is one session.                                                                                                                                                       |
| #345 chained record keeping          | HolyAgent condition and the root that runs the judge: yes. Runner: no.                                                                                                              | By the dev commit. The runner keeps its records in files it writes itself, one manifest and one metrics file, written once.                                                                                                                                                                                                                                                             |
| #346 quiet wakes                     | HolyAgent condition: yes, since a round's print mode wakes the main agent for each background agent that ends (`CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0`). Runner: it must not poll. | By the dev commit for the session. The runner waits on one process, one timeout and, for a limit, one sleep, and wakes no model; the new sampler is a file size read every five seconds, with no model call. `metrics.json` records `wakes` and the idle gaps, so a condition that wakes often or waits long shows. The root waits for the judge's completion notice and does not poll. |
| #347 short session start             | HolyAgent condition: yes. Preflight: it starts the plugin too.                                                                                                                      | A session starts in a fresh workspace with no Intent, so the start is short by construction; the preflight is capped at eight turns on a small model.                                                                                                                                                                                                                                   |
| #348 per-agent spend                 | Judge: yes. Runs: they have their own measurement.                                                                                                                                  | The judge's Assignment records its spend on close. A run's spend is in `metrics.json`, for the baseline too, which has no HolyAgent to record it.                                                                                                                                                                                                                                       |

What the round flow could reintroduce, and does not: idle polling (the runner has none, and the preflight is one session, not a loop), long contexts (no connector, no user settings, the preflight in an empty workspace with an eight-turn cap), extra agents (the preflight is one session, with no starter and no capture; the judge is one pass, with `repeat: 1`), and a higher effort than the work needs (both conditions run the cell's effort, high; the preflight sets none; the judge is dispatched at the effort `assignment dispatch` names from the routing evidence, which this change does not alter, since the records cannot say whether a lower one would score the same).

### Expected usage of round 3

From the same records, for a round 3 with a new HolyAgent commit, the same model, effort, prompt, starter and skill, and the harness still at 2.1.347:

| Round 3                    | Round 2      | Round 3, expected                                                                                                      | Why                                                                                                                                                                                                                                                     |
| -------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HolyAgent run              | $29.95       | at most $29.95 at the same session time                                                                                | The cap is 90 minutes and round 2's run was stopped at 50, so a session that uses more of the cap spends more; the #342-#348 changes lower what each call rereads, but no committed record measures that on this prompt, so no lower figure is claimed. |
| Baseline run               | $23.93       | $0                                                                                                                     | Reused from round 2. If Claude Code has been updated, or the stored folder is gone, it runs again at about $23.93.                                                                                                                                      |
| Preflight                  | none         | a few cents (estimate, not measured)                                                                                   | One session per condition that runs, here only HolyAgent: a small model, eight turns at most, no install. The first use logs its real cost.                                                                                                             |
| Judge                      | not recorded | the same pass as round 2, plus the fifth HolyAgent vision if it is built (9 built visions to use in round 2, up to 10) | Both conditions are scored in one blind pass, a reused baseline included. Measured through the judge Assignment's recorded spend.                                                                                                                       |
| Round (runs and preflight) | $53.88       | about $29.95, 44% less                                                                                                 | The saving is the baseline run.                                                                                                                                                                                                                         |

Round 3's own `metrics.json` files give the next round something measured to compare with, which round 2 could not.

## Recorded rounds

Each round that ran is kept in `benchmark/rounds/<round>/`, one folder per condition (`baseline` or `holyagent`), so later versions can be compared with earlier ones. A run folder holds its manifest, prompt, session settings, capture report and captures, metrics, telemetry (`telemetry.json` and the run's own `telemetry/` records), the generated source and its static export; workspaces' `node_modules`, install caches and raw session transcripts are left out for size and because transcripts can carry machine details. The round folder also holds `telemetry-summary.json`, the aggregates per run, category, condition and round, so the telemetry is part of the repository the benchmark ran in and goes nowhere else. A judged round has `judge/report.md`. A round that did not produce valid results keeps a `round.json` with an `invalid` field giving the reason: `2026-12-web-1` lost its visions when print mode stopped background agents ten minutes after the main turn (fixed in #329). Lint and format skip `benchmark/rounds/**`, since the folders hold generated sites.

`bun scripts/benchmark/main.ts export --round <id> [--out <folder>] [--to <folder>]` writes that copy (`--to` defaults to `benchmark/rounds` of this repository): it derives the round's telemetry summary again from the runs first, then copies each run (named for its condition when the round has one run of it, else the run's id) with its manifest, prompt, settings, capture, metrics, telemetry and records, `source` (without the type's build output) and, for a type whose output a browser opens (`web`), `site`, and the round's `telemetry-summary.json`, `round.json` and `judge/`. The copy keeps to the repository's own rules, so it commits as it is: `source` leaves out raster images outside the app's folders (`app`, `public`, `src`, `assets`, `components`), which are an agent's scratch screenshots, and nested Oxfmt configs (`.oxfmtrc.json`), which would change how the repository's formatter reads the folder; the session's `.holyagent/` state, which no tracked path may sit under, is bundled unchanged into `source/holyagent-state.json`; and a file whose committed path passes 120 characters (`scripts/repo-paths.ts`), a hashed font name in the static export for example, is renamed to a short hash of its name, with the old name replaced in every text file of the run's copy that names it, so the site still loads it. A folder too long to fix that way stops the export with the paths named. Rounds 1 and 2 were committed before telemetry existed and stay as they are: their runs are `missing` in any summary made over them.

### Comparing rounds

`mise run benchmark -- compare [--rounds <folder>] [--to <file>]` writes `benchmark/comparison.md` from every round folder under `benchmark/rounds/` (`--rounds` and `--to` change the folders read and the file written), so a new round needs only its export committed and the command run again; `compare.test.ts` fails when the committed file is not what the command writes. The file opens with a table across rounds (validity, the evaluator's kind, the two judge means, the outcome, visions built, cost and exit status of each condition), then one section per round with the judge's outcome and a table of each run: the gates of the round's type (the rows are that type's own gates, labelled as its spec words them), exit status, wall time, attempts, cost (by model where `metrics.json` exists), turns, tokens, subagents (by type), wakes, permission denials, idle gaps and the HolyAgent telemetry records and failures.

Every number is read from the round's committed files: `manifest.json`, `capture.json`, `metrics.json`, `telemetry.json` and `judge/scores.json` of each run, and `round.json` and `judge/report.md` of the round. The command decodes them with the same strict schemas the runner writes them with, so a damaged file fails the command. A value a round does not record (the metrics and telemetry of rounds 1 and 2, a cost the session did not report, a margin the judge did not name) reads `not recorded`; nothing is estimated. Tokens come from `metrics.json` when the run has one, and count every model of the session; a run without it shows the manifest's tokens, which cover the main thread only, and the file says so.

A round with a `round.json` `invalid` reason is marked invalid and its means are not compared. Otherwise the outcome follows the judge's margin: a gap between the two conditions' judge means (out of 1000, unrounded) no larger than the margin is a tie. `scores.json` holds no margin, so the command reads it from the sentence in `judge/report.md` that names it ("the 25-point margin", as round 3's judge wrote it); a round whose report names none shows which side is ahead and that the margin is not recorded, never a tie. The report's own verdict (`Verdict A`, `Verdict tie`) is shown beside the computed outcome, mapped to conditions through the `blinding` in `scores.json`. A vision that scored 0 on every criterion is reported as unbuilt, which is how the file states round 2's four of five visions for the HolyAgent run that timed out.

### Requirements from judged rounds

A judged round's ranked defects feed the design requirements in `packages/runtime/src/instructions/requirements/`, generalized so they hold for any brief and platform. The next round's report is checked against the defect ids each requirement answers.

| Round           | Requirement                                                                                                                                                            | Defects it answers                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `2026-12-web-3` | R-DESIGN-STABLE: UI that appears on an action overlays, anchors or takes reserved space, so nothing in view or under a drag moves                                      | A2-1, A5-4 (and B5-29)                                      |
| `2026-12-web-3` | R-WEB-TOUCH-TARGET and R-MOBILE-TARGET-SIZE: 44 by 44 px targets where touch is the input, the hit area grown and not the drawing                                      | A1-2, A4-12, A5-8 (and B5-19, B2-27)                        |
| `2026-12-web-3` | R-DESIGN-LABEL-IN-NAME: the accessible name contains the visible label, checked by an automated accessibility scan at every width                                      | A1-11, A2-3, A5-8 (and B1-12, B4-11)                        |
| `2026-12-web-3` | R-DESIGN-REACH: at the narrowest size, the work object and its source are both reachable during a gesture, live state stays in view and a time-based view opens at now | A3-6, A4-7, A2-9, A1-13 (and B3-5, B5-6, B5-8, B1-7, B4-17) |

## The results site

`packages/designbench` is the results site, served at `https://designbench.holyagent.workers.dev`. It is built from the committed rounds, so a recorded round shows up after it lands on `dev`. It shows `web` rounds; showing other types (the terminal frames in Geist Mono, say) is its own change, reading the type with `captureType`, `gateResults` and `screenshotsOf` from `scripts/benchmark/schema.ts`.

- **Reading needs no login.** The rounds list shows each round's verdict, judge scores and gate summary. A round shows its judge report (a score and a line of evidence for each criterion, then the ranked critique), the gates of each run with their findings, the captures at 375, 768 and 1280 px and the recording. The compare page sets two rounds of one condition side by side: the run mean, each criterion, each gate, and a before and after slider over the same capture. A round with a `round.json` marker is shown as invalid, with its reason, and never as a verdict.
- **Only the maintainer evaluates.** Every write (a score, a note) goes through one server-side check, `src/server/guard.ts`. It allows only the GitHub account whose login is `DESIGNBENCH_ALLOWED_LOGIN` (`davidbasilefilho`) and whose immutable numeric id is `DESIGNBENCH_ALLOWED_GITHUB_ID` (`39467981`, the maintainer's public id, the default in code); the sign-in stores both from the GitHub profile, so a renamed or re-registered login does not write. It signs in through Better Auth's GitHub provider with the callback `/api/auth/callback/github`. No other GitHub account leaves a row: the sign-in state rides an encrypted cookie, the user is created only for the allowed id, accounts are never linked by e-mail, and the OAuth tokens are stored encrypted. A write, and a sign-in start or sign-out, must come from the site itself (an `Origin` equal to the site's, or `Sec-Fetch-Site` of `same-origin` or `none`). Sessions live in D1. While the GitHub client id or secret is missing, sign-in is off and every write is refused, and the read site still works.
- **The evaluator** scores one criterion at a time with up to five stars (stored as 0 to 1000, so one star is 200), attaches a note to a region of a capture or to a point or line of the judge's critique, and may tag a note with a pattern that is counted across visions and runs. What it stores is the schema of `scripts/benchmark/scores.ts`; `GET /api/export/<round>` returns a `human` evaluation of the signed-in evaluator, for `human/<id>.json`, once all 75 criteria of a run are scored.
- **Local first.** The rounds, runs and judge rows are TanStack DB collections persisted in the browser's SQLite (OPFS), so a later visit renders from the stored rows and the network only confirms them. Scores and notes are optimistic: they show at once and roll back, with a message, when the server refuses them.

The stack is TanStack Start on Vite with Nitro (`cloudflare_module`), Elysia for the API and Drizzle on D1 (the schema is `src/server/schema.ts`; `bunx drizzle-kit generate` in the package writes new migrations).

### Deploying

`.github/workflows/designbench.yml` builds the site for a pull request that touches it and applies the migrations to a scratch database, and deploys from protected `dev` only, in the GitHub environment `holyagent-designbench`. The deploy (`bun scripts/deploy.ts deploy` in the package) finds or creates the D1 database `designbench`, applies the migrations, deploys the Worker and sets the GitHub pair as Worker secrets. The environment holds only:

| Name                               | Kind     | Use                                               |
| ---------------------------------- | -------- | ------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`             | secret   | Edit Workers and D1 Edit on the HolyAgent account |
| `DESIGNBENCH_GITHUB_CLIENT_SECRET` | secret   | the GitHub OAuth app's client secret              |
| `DESIGNBENCH_GITHUB_CLIENT_ID`     | variable | the GitHub OAuth app's client id                  |

The OAuth app's callback URL is `https://designbench.holyagent.workers.dev/api/auth/callback/github`. There is no Better Auth secret to set: the Worker creates it on its first start (32 random bytes, `INSERT OR IGNORE` into the `auth_config` table of D1) and reads it back, so every isolate signs with the same value (a start that finds it only reads it). A deploy without the GitHub pair is valid; the site then reads but never writes.

To try the build offline, from `packages/designbench`: `bun run build`, `bun scripts/deploy.ts migrate-local`, then `bunx wrangler dev --local --config .output/server/wrangler.deploy.json --var DESIGNBENCH_GITHUB_CLIENT_ID:<id> --var DESIGNBENCH_GITHUB_CLIENT_SECRET:<secret> --var DESIGNBENCH_BASE_URL:http://localhost:8787`.
