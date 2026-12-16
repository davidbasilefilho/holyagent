# The frontend benchmark

The benchmark compares how well an agent designs a front end with HolyAgent loaded and with only Anthropic's `frontend-design` skill. Phase 1 covers one type of artifact (`web`), one harness (Claude Code) and a local viewer. The code is in `scripts/benchmark/`; `mise run verify` runs its tests, never a round.

## A round

A round runs serially, one run for each condition, and repeats that pair as often as asked:

| Condition   | What the session loads                                                                  |
| ----------- | --------------------------------------------------------------------------------------- |
| `holyagent` | The HolyAgent plugin built at a named commit, and no `frontend-design` skill            |
| `baseline`  | Anthropic's `frontend-design` skill, as a plugin of its own, and nothing from HolyAgent |

Every run starts from a fresh copy of the versioned web starter (`scripts/benchmark/starters/web`: Next.js and React with the React Compiler on, strict TypeScript, Oxlint with type-aware tsrs, Oxfmt, Base UI, Tabler Icons and Geist, built as a static export, with its own lockfile, so its dependencies are not part of the repository's). The copy is a git repository with one commit, and its locked dependencies are installed before the session starts, by the runner through an install cache shared by the round's runs (`<out>/<round>/cache`), so they download once per round. Only the runner writes that cache; a session writes its own cache inside its run and cannot write the shared one, so one condition's session cannot influence the next through cached packages. One unattended `claude -p` session then reads the versioned Tide prompt (`scripts/benchmark/prompts/tide-v1.md`), which asks for five distinct design visions of Tide, a personal day planner (a timeline you drag tasks onto, a focus timer that runs against it and a weekly review), as five separate routes, `/vision/1` to `/vision/5`. It names the bar: interactivity, fluidity, sensible but elegant animation and accessibility, and asks for visions that differ in layout, type, colour and motion, not only palette.

The prompt and the starter are pinned by version: `PINNED_HASHES` in `scripts/benchmark/assets.ts` holds the hash each version had when it was set, a test fails when either file set changes without a new version, and every manifest records the hashes it ran with.

### Isolation

Each session is started with `--setting-sources project,local`, `--strict-mcp-config` and one `--plugin-dir` for its own condition. The `user` source, which holds the maintainer's own plugins, skills, hooks, agents and memory file, stays out of the session, and nothing edits the maintainer's settings. The session's own settings come from the file the runner writes into the run's folder and passes with `--settings` (see below).

The session reports what it loaded at its start. The runner checks that report against the condition: the baseline must show the `frontend-design` skill and nothing named `holyagent`, and the HolyAgent run must show the HolyAgent plugin and no `frontend-design`. A session that breaks this, or reports nothing, is recorded with the exit status `isolation-violation`, is not captured, and stops the round.

### The login, limits and permissions

The session runs on the maintainer's own Claude Code login. `--bare` is never used, as it would stop reading the login, and the benchmark never reads or copies the token. `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` are removed from the session's environment, so a key cannot replace the login and bill the API.

A rate limit (status 429 or 529, an overloaded service) is retried from a fresh copy after a wait that starts at one minute, doubles up to 30 minutes and is never shorter than the service asked, for at most six tries; every try is in the manifest. A plan limit (the session, weekly, Opus or Sonnet allowance) that states when it resets is waited out: the runner sleeps until that time plus a two-minute margin, logs the wait, and then resumes the same run from a fresh copy of the starter, with no rerun of the command. The wait is one entry (`plan-limit`, with the wait in `backoffMs`) in the run's tries and does not use up the six rate-limit tries. `--max-wait-minutes` bounds one wait (default 330, a 5-hour window with room for the margin). A limit with no stated reset time, one that resets later than the bound (a weekly allowance, say), or one still in force after the reset it stated stops the round at once with exit code 2. A run that was stopped leaves no record, so running the same command again repeats it and skips the runs already finished.

A session may run for 90 minutes by default (`--timeout-minutes`), which five visions with background agents need. The limit is the same for both conditions and is recorded in each run's manifest as `timeoutMs`; a session that passes it is stopped and recorded as `timed-out`.

### Confinement

The session never runs with `bypassPermissions`. It runs with `--permission-mode dontAsk`, in Claude Code's own sandbox, set by a settings file the runner writes into each run's folder, outside the workspace (`session-settings.json`, from `sandboxSettings` in `scripts/benchmark/conditions.ts`), and passes with `--settings`. A flag file is needed because Claude Code ignores the allow rules of an untrusted workspace's own `.claude/settings.json`, which would leave Edit and Write denied under `dontAsk`, and under `blockReadsOutsideWorkingDirectories` it also ignores that file's `allowRead` entries. Outside the workspace, the agent cannot edit it either. The maintainer's own settings are not touched. The file:

- turns the Bash sandbox on and makes it mandatory: `sandbox.enabled`, `failIfUnavailable` (the session refuses to start when the sandbox cannot), `allowUnsandboxedCommands: false` (a command cannot retry outside it) and no `excludedCommands`
- keeps command writes to the workspace, the temporary folder and one install cache inside the run (`BUN_INSTALL_CACHE_DIR` points there), and allows the network only to `registry.npmjs.org`, which the install needs
- denies commands any read of the npm, `gh`, git, ssh and Claude credential files (`CREDENTIAL_FILES`), since the reachable registry could otherwise carry a token out
- opens for reading only the directories that hold `bun` and `node` (`toolchainDirectories`, resolved through symlinks) and the condition's own plugin folder, since `blockReadsOutsideWorkingDirectories` hides the home folder from commands, where Bun and version managers usually install and where the run's assets sit; HolyAgent's CLI runs from its plugin folder, so without it the HolyAgent condition would lose its own tools
- sets `autoAllowBashIfSandboxed`, so sandboxed commands run with no prompt, and `dontAsk`, which denies anything else that would prompt
- confines the file tools, which run outside the sandbox: Edit and Write are allowed in the working directory only, reads and writes outside it are refused, `.claude` is not writable, and WebFetch and WebSearch are denied

Print mode stops a session's background subagents ten minutes after its main turn ends. The first round lost both conditions' visions that way, since each delegated them to background agents and ended its turn, so the session environment sets `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0` (`sessionExtras`): print mode then waits for them and wakes the main agent when each finishes, and the run's `--timeout-minutes` bounds the whole session.

Requirements: macOS, Linux or WSL2 (on Linux and WSL2, `bubblewrap` and `socat` installed); native Windows has no sandbox, so its sessions refuse to start there (`failIfUnavailable`). Limits to know: Claude Code's documentation says the sandbox is not a security boundary, and hooks and local MCP servers run outside it, so the HolyAgent condition's plugin hooks run with the maintainer's access. The first real session (2026-12-14, Linux) proved two gaps in the earlier version, which wrote the settings into the workspace: Edit and Write were denied and `bun` was not found; the next one showed the HolyAgent CLI could not be read from its plugin folder. Probe sessions with the settings file passed through `--settings` then ran `bun --version`, wrote and edited a file, and could not read `~/.claude.json` or `~/.ssh`. After each round, read `session.jsonl` for `permission_denials` and for commands that failed on the sandbox, and widen `ALLOWED_DOMAINS` only for a host the install needs.

Sources (read 2026-12-14): `https://code.claude.com/docs/en/sandboxing.md`, `https://code.claude.com/docs/en/sandbox-reference.md`, `https://code.claude.com/docs/en/sandbox-setup.md`, `https://code.claude.com/docs/en/permission-modes.md`, `https://code.claude.com/docs/en/permissions.md` and `https://code.claude.com/docs/en/settings-reference.md`.

## The manifest

`manifest.json` is written once, when the session ends, and never rewritten: the file is created exclusively and a second write fails. It is decoded with Effect Schema, refusing unknown fields, then checked against the domain rules (the condition and the cell agree, the baseline records the skill's hash, time runs forward). It holds:

- the cell: HolyAgent version and commit (or `none`), harness and its version, model, effort, type, prompt version, starter version and repeat
- the hashes of the prompt, the starter and, for the baseline, the `frontend-design` skill (the branch it is downloaded from moves)
- start and end times, the time limit the session ran under, the exit status (`completed`, `failed`, `timed-out` or `isolation-violation`) and code, turns, tokens and the cost the session reported
- what the session loaded, and one entry for each try

## Capture

After the session, capture runs on the agent's folder and writes `capture.json` once, with `captures/` and `logs/` beside it. The automatic gates are:

| Gate                               | Passes when                                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Build                              | `bun run build` exits 0                                                                                                        |
| Type check                         | `bun run typecheck` exits 0                                                                                                    |
| Lint                               | `bun run lint` exits 0                                                                                                         |
| No console errors                  | No console error, uncaught exception or failed request on any vision at any width, or during the video                         |
| No serious axe violation           | axe finds no `serious` or `critical` violation on any vision at any width                                                      |
| Five visions present, each renders | Each vision is no starter placeholder, shows some text, throws nothing at three widths, and the five look different at 1280 px |

A failed build leaves the browser gates `skipped`. The built app is served by the benchmark itself, so the agent's own dev server is never involved. Capture stores a full-page Playwright screenshot of each vision at 375, 768 and 1280 px and one short desktop video in which each vision is scrolled, tabbed through, hovered and pressed. The gates are not a judgement of the design; they say which runs are worth a person's look.

## Running the first round

On the maintainer's machine, with Bun, git, `claude` logged in, and the dependencies installed (`bun install --frozen-lockfile`):

```sh
bunx playwright install chromium            # once: the browser and the video encoder
bun scripts/benchmark/main.ts run \
  --round 2026-12-web-1 --holyagent <commit-or-ref> --model opus --effort high --repeats 3
```

`mise run benchmark -- run ...` is the same command. `--holyagent` names a commit of this repository that commits the built plugin (`packages/integrations/claude/dist/holyagent`); the plugin is extracted with `git archive`, so the working tree is never read. The first run downloads the `frontend-design` skill from `anthropics/skills` into the output folder; `--frontend-design <plugin folder>` uses a folder you give instead. Other options: `--out` (default `~/holyagent-benchmark`), `--timeout-minutes` (default 90), `--max-wait-minutes` (default 330), `--claude` (the executable) and `--repo`. If Playwright's own Chromium is not installed, capture uses an installed Chrome, or the executable named by `BENCHMARK_BROWSER`.

The command prints each step and writes `<out>/<round>/round.log`. Exit code 2 means the round stopped (a plan limit that cannot be waited out, a lasting rate limit or an isolation violation); run the same command again after the limit resets. `bun scripts/benchmark/main.ts capture <run folder>` captures a run whose capture could not run (no browser, say).

Layout of the output folder:

```text
<out>/assets/                       the downloaded skill and one extracted plugin per commit
<out>/<round>/round.log
<out>/<round>/cache/                the install cache the runner's installs share; no session writes it
<out>/<round>/<condition>-web-r<n>/
  manifest.json  capture.json       written once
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

The viewer lists every run grouped by cell, with its exit status, turns, cost, time and gate count. Choosing two runs shows them side by side: both cells and numbers, the gates in one table with their findings, each vision's three screenshots, and the two videos. Only runs of the same type compare. It listens on `127.0.0.1` and serves only the `captures/` and `logs/` folders of the runs.

## Recorded rounds

Each round that ran is kept in `benchmark/rounds/<round>/`, one folder per condition (`baseline` or `holyagent`), so later versions can be compared with earlier ones. A run folder holds its manifest, prompt, session settings, capture report and captures, the generated source and its static export; workspaces' `node_modules`, install caches and raw session transcripts are left out for size and because transcripts can carry machine details. A judged round has `judge/report.md`. A round that did not produce valid results keeps a `round.json` with an `invalid` field giving the reason: `2026-12-web-1` lost its visions when print mode stopped background agents ten minutes after the main turn (fixed in #329). Lint and format skip `benchmark/rounds/**`, since the folders hold generated sites.

## The results site

`packages/designbench` is the results site, served at `https://designbench.holyagent.workers.dev`. It is built from the committed rounds, so a recorded round shows up after it lands on `dev`.

- **Reading needs no login.** The rounds list shows each round's verdict, judge scores and gate summary. A round shows its judge report (a score and a line of evidence for each criterion, then the ranked critique), the gates of each run with their findings, the captures at 375, 768 and 1280 px and the recording. The compare page sets two rounds of one condition side by side: the run mean, each criterion, each gate, and a before and after slider over the same capture. A round with a `round.json` marker is shown as invalid, with its reason, and never as a verdict.
- **Only the maintainer evaluates.** Every write (a score, a note) goes through one server-side check, `src/server/guard.ts`. It allows only the GitHub login named by `DESIGNBENCH_ALLOWED_LOGIN` (`davidbasilefilho`), signed in through Better Auth's GitHub provider with the callback `/api/auth/callback/github`; sessions live in D1. While the GitHub client id or secret is missing, sign-in is off and every write is refused, and the read site still works.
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

The OAuth app's callback URL is `https://designbench.holyagent.workers.dev/api/auth/callback/github`. There is no Better Auth secret to set: the Worker creates it on its first start (32 random bytes, `INSERT OR IGNORE` into the `auth_config` table of D1) and reads it back, so every isolate signs with the same value. A deploy without the GitHub pair is valid; the site then reads but never writes.

To try the build offline, from `packages/designbench`: `bun run build`, `bun scripts/deploy.ts migrate-local`, then `bunx wrangler dev --local --config .output/server/wrangler.deploy.json --var DESIGNBENCH_GITHUB_CLIENT_ID:<id> --var DESIGNBENCH_GITHUB_CLIENT_SECRET:<secret> --var DESIGNBENCH_BASE_URL:http://localhost:8787`.
