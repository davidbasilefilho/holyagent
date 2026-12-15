# The frontend benchmark

The benchmark compares how well an agent designs a front end with HolyAgent loaded and with only Anthropic's `frontend-design` skill. Phase 1 covers one type of artifact (`web`), one harness (Claude Code), a local viewer, a copy of every round's results in this repository (`benchmark/rounds/`) and a Cloudflare Worker that publishes them under a stable URL. The code is in `scripts/benchmark/`; `mise run verify` runs its tests, never a round or a publish.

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

`mise run benchmark -- run ...` is the same command. `--holyagent` names a commit of this repository that commits the built plugin (`packages/integrations/claude/dist/holyagent`); the plugin is extracted with `git archive`, so the working tree is never read. The first run downloads the `frontend-design` skill from `anthropics/skills` into the output folder; `--frontend-design <plugin folder>` uses a folder you give instead. Other options: `--out` (default `~/holyagent-benchmark`), `--timeout-minutes` (default 90), `--max-wait-minutes` (default 330), `--claude` (the executable), `--repo`, `--rounds` (where each finished run is exported, default `benchmark/rounds`) and `--no-export`. If Playwright's own Chromium is not installed, capture uses an installed Chrome, or the executable named by `BENCHMARK_BROWSER`.

The command prints each step and writes `<out>/<round>/round.log`. Exit code 2 means the round stopped (a plan limit that cannot be waited out, a lasting rate limit or an isolation violation); run the same command again after the limit resets. `bun scripts/benchmark/main.ts capture <run folder>` captures a run whose capture could not run (no browser, say). After each run is captured, the runner exports it (see "The results in the repository"); an export that fails is logged and does not stop the round.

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

## The results in the repository

The scratch folder (`--out`, default `~/holyagent-benchmark`) holds everything a session wrote, including hundreds of megabytes of dependencies. What belongs to the project is a small part of it, kept in `benchmark/rounds/` and committed:

```text
benchmark/rounds/<round>/round.json        optional, written by hand: why the round is invalid, the changes it produced
benchmark/rounds/<round>/judge/report.md   optional, the judge's report for the round
benchmark/rounds/<round>/<run>/
  manifest.json  capture.json              the records
  prompt.md  session-settings.json         the prompt given and the session's settings
  captures/                                the screenshots (WebP) and the video (VP9 WebM)
  source/                                  the generated source: what the agent wrote, without dependencies
  site/                                    the static export the agent built, which a browser can open
```

The export leaves out `node_modules` (at any depth), install and build caches (`cache/`, `.next`, `*.tsbuildinfo`), `*.log` files, every top-level folder of the workspace that starts with a dot (`.git`, `.claude`, `.holyagent`, the agent's own scratch folders; `.gitignore` and the Oxfmt and Oxlint settings stay), the run's `logs/` and the raw session transcripts (`session.jsonl` and its stderr). The scratch folder's path and the home folder are replaced by `<benchmark-out>` and `~` in the records, so nothing names the machine.

Each run is held to about 5 MiB (`--budget-mb`, default 5); an export over it fails and names the parts that fill it. Screenshots are re-encoded as WebP at quality 72 (the capture report is rewritten to name the `.webp` files; a screenshot that would not shrink stays PNG), and the video is re-encoded with `ffmpeg` (VP9, constant quality) when `ffmpeg` is on the path. Without `ffmpeg` the video stays as recorded, which alone is about the whole budget, so install it. The first two rounds came to 1.0 MiB (HolyAgent) and 1.1 MiB (baseline) per run for round 1, whose baseline run has no captures because its build failed, and 4.0 MiB (HolyAgent) and 4.6 MiB (baseline) for round 2.

```sh
bun scripts/benchmark/main.ts export --round 2026-12-web-2     # or --all
```

The runner does this after each run's capture, so a new round needs nothing more; the command exports rounds that already exist. It reads `--out` (the scratch folder) and writes `--to` (default `benchmark/rounds`), replacing a run's folder each time, so repeating it is safe. It copies `round.json` and `judge/report.md` when the scratch round has them and never deletes either from the repository.

### Round-level files

`round.json` is optional; a round without it publishes as valid with no changes. It is decoded strictly (an unknown field fails the publish naming the file):

```json
{
  "invalid": "Why this round does not count.",
  "changes": [
    {
      "title": "What the round produced",
      "pr": 329,
      "url": "https://github.com/<owner>/<repo>/pull/329"
    }
  ]
}
```

- `invalid` marks the round invalid: the home page shows it with that reason, and the comparison leaves it out of the deltas unless asked (`/compare?invalid=1`). Round `2026-12-web-1` carries one: print mode stopped the sessions' background agents ten minutes after the main turn, which #329 fixed (see "Confinement").
- `changes` lists what the round led to, each with a `title` and, optionally, a `pr` number and an `https` `url`. The round's page links them.

`judge/report.md` is the blinded judge's report, whatever its length. The publisher reads these lines when they are there and leaves what it cannot read empty, so a report in another shape is still stored and linked, only without numbers: a first line `Blinding: A=<baseline|holyagent>, B=<baseline|holyagent>`, one `A<n> (total <points>)` or `B<n> (total <points>)` line per vision (a build's score is the sum of its visions' totals), `<points> of <maximum>` for the maximum, `Verdict A`, `Verdict B` or `Verdict tie`, and a `judge-report:` or `result:` line, shown as the verdict's one-line summary.

## Publishing

Results are published to a Cloudflare Worker named `designbench`: the static pages, captures and videos in an R2 bucket, the run and round index in a D1 database, and a small read-only Worker that serves both. With the account's `workers.dev` subdomain set to `holyagent`, the stable URL is `https://designbench.holyagent.workers.dev`; each round's page is `https://designbench.holyagent.workers.dev/rounds/<round>`. The command speaks to the Cloudflare REST API with `fetch`, so it needs no new dependency.

### Publishing from CI

CI is the route. `.github/workflows/designbench.yml` runs `publish --all` when `benchmark/rounds/**` or `scripts/benchmark/**` change on protected `dev`, and on demand (Actions, Designbench, Run workflow). It publishes the whole history each time, which is idempotent, so a failed run is repaired by running it again. Two runs never overlap, and the job prints the Worker URL and each round's URL in its step summary. Commit a round's results (`benchmark/rounds/<round>`), merge to `dev` and the round has its URL.

The credentials are not in the repository. They live in one GitHub environment, `holyagent-designbench` (Settings, Environments), which should allow deployments from `dev` only:

| Name                    | Kind     | Holds                                               |
| ----------------------- | -------- | --------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | secret   | an API token for the `holyagent` Cloudflare account |
| `CLOUDFLARE_ACCOUNT_ID` | variable | that account's id (`vars.CLOUDFLARE_ACCOUNT_ID`)    |

The token is an account API token (not an R2 S3 token) with three permissions, on the `holyagent` account only and on no zone: Workers Scripts Edit, Workers R2 Storage Edit and D1 Edit. Create the Cloudflare account once, set its `workers.dev` subdomain to `holyagent` (Workers & Pages, Subdomain), and fill the environment; nothing else is set up by hand, since the first publish creates the bucket, the database and the script.

### Publishing from a machine

A local publish stays for a dry run or a repair. The token comes from the environment only and is never printed, logged or stored, and the account id is not kept in the repository either:

```sh
export CLOUDFLARE_API_TOKEN=<token>
export CLOUDFLARE_ACCOUNT_ID=<account id>      # or pass --account <account id>
bun scripts/benchmark/main.ts publish --round 2026-12-web-2     # or --all
```

`mise run benchmark -- publish ...` is the same command. The command:

1. reads `benchmark/rounds` (`--out <folder>` reads another) and plans everything it will send, so a damaged round file or an unreadable run fails before any request
2. checks the token and the account against the API; with no token, or a token the API rejects, it stops there with an error that names the variable or the rejection, and nothing has been created or changed
3. creates the R2 bucket and the D1 database if they do not exist (`--bucket` and `--database`, default `designbench`) and applies the index schema
4. uploads each run's viewer page, its captures and video, its static site and each round's judge report to R2, and upserts the round and run rows in D1 (keyed by round, and by round and run)
5. uploads the Worker script (`--script`, default `designbench`) with the bucket and the database bound, and turns its `workers.dev` route on
6. prints `Worker: https://<script>.<subdomain>.workers.dev`, with the subdomain read from the account, and one `<round>: <url>` line for each published round; those are the stable URLs to put in a round's report

Publishing is idempotent: keys and rows are the same each time, so repeating a publish, or publishing the whole history with `--all`, overwrites and never duplicates. It never deletes: a run removed from the repository stays published until it is deleted in Cloudflare. The R2 REST API allows about 1,200 requests per five minutes for an account, so a first full publish may be answered with 429; the command waits as the response says and retries, and running it again picks up cleanly. Session transcripts and logs are never uploaded: only what the export keeps is.

What the Worker serves, with `GET` and `HEAD` only (any other method answers 405; it has no write route and writes to neither store):

| Path                                   | Content                                                                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `/`                                    | every round in order: version and commit, date, each condition's gates and judge score, the verdict, an invalid mark with its reason |
| `/compare`                             | the rounds side by side, version to version: gates, score, cost, turns and duration for each condition                               |
| `/rounds/<round>`                      | the round's runs, its changes and the judge report                                                                                   |
| `/rounds/<round>/<run>`                | one run: facts, gates, screenshots, video and a link to its site                                                                     |
| `/files/<round>/<run>/captures/<file>` | a screenshot or the video                                                                                                            |
| `/files/<round>/judge/report.md`       | the judge report                                                                                                                     |
| `/sites/<round>/<run>/...`             | the run's static export, so each vision can be clicked through                                                                       |

A static export links with absolute paths (`/_next/...`, `/vision/2/`). Opening a site under `/sites/<round>/<run>/` sets a short-lived cookie that names it, and a path no other route owns is then served from that site, so the links keep working. Open one site at a time per browser. The Worker does not answer `Range` requests, so a video downloads whole before it seeks.

The endpoints are the documented ones where Cloudflare documents them (Worker upload, the `workers.dev` subdomain, R2 buckets, D1 query). The R2 object upload, the D1 database listing and the subdomain toggle follow Wrangler's behavior and have not yet run against a live account: the first real publish with a valid token is also their check, and a failure names the operation and the HTTP status.
