# The frontend benchmark

This benchmark answers one question: does an agent design a better interface with HolyAgent than without it? The same agent builds the same product twice, once with HolyAgent and once with only Anthropic's `frontend-design` skill. A judge that does not know which is which scores both, and a person can score them too.

It is also how HolyAgent's design skills improve. What a round shows to be weak becomes a requirement, and the next round checks it.

Rounds are recorded in `benchmark/rounds/` and compared in [`benchmark/comparison.md`](../../benchmark/comparison.md). You can browse them on the [results site](https://designbench.holyagent.workers.dev). The code is in `scripts/benchmark/`. `mise run verify` runs its tests and never a round.

## Run a round

A round runs real sessions for hours, on your own Claude Code login and plan. You need macOS, Linux or WSL2, with Bun, Git and a logged-in `claude`. On Linux and WSL2, also install `bubblewrap` and `socat`.

1. **Prepare the machine**, once:

   ```sh
   bun install --frozen-lockfile
   bunx playwright install chromium                            # the browser and the video encoder
   uv tool install --python 3.11 'browser-use>=1.0.0,<2.0.0'   # the judge's tool; needs uv
   ```

2. **Run both conditions.** Name the commit of HolyAgent to test. It must have the built plugin.

   ```sh
   mise run benchmark -- run \
     --round 2026-12-web-1 --holyagent <commit-or-ref> --model opus --effort high
   ```

3. **Start the judge's browser**, and give the judge only the part marked as the judge's ([the judge's browser](#the-judges-browser)). Stop it when the judge is done, and it writes the report.

   ```sh
   mise run benchmark -- judge-kit --round <id>
   ```

   The kit is for `web` rounds. For `tui` and `desktop`, label the runs `A`, `B` and so on yourself. Give the judge the text of `mise run benchmark -- prompt --type <type> --judge`, and each run's build and captures under its label, without its manifest or run id. When it is done, run `mise run benchmark -- report --round <id>`.

4. **Unblind the scores.** Open `<out>/<round>/judge/scores.json`. Replace the label in each `runId` with the run it stands for in `<out>/<round>/blinding.json`, and add that map as `blinding`: `"blinding": { "A": "holyagent-web-r1", "B": "baseline-web-r1" }`. It must name every run once. Until then `repeats`, `compare` and `agreement` find no scores.

5. **See whether one run is enough.** This tells you when the gap is too small to trust ([the repeat rule](#the-repeat-rule)).

   ```sh
   mise run benchmark -- repeats --round <id>
   ```

6. **Record it** in the repository and update the comparison:

   ```sh
   mise run benchmark -- export --round <id> --light
   mise run benchmark -- compare
   ```

### Options of `run`

| Option                             | What it does                                                                              |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `--type <web\|tui\|desktop>`       | What the agent builds. `web` by default                                                   |
| `--out <folder>`                   | Where the round is kept while it runs. `~/holyagent-benchmark` by default                 |
| `--repeats <n>`                    | How many runs of each condition. 1 by default ([the repeat rule](#the-repeat-rule))       |
| `--parallel <n>`                   | How many sessions run at once. 2 by default, so the two of a repeat share the machine     |
| `--timeout-minutes <n>`            | How long one session may run. 90 by default                                               |
| `--max-wait-minutes <n>`           | How long to wait for a plan limit to reset. 330 by default                                |
| `--no-reuse`                       | Runs the baseline again, even when a stored run would do                                  |
| `--sonnet-builders`                | Adds a [third condition](#the-sonnet-builder-condition)                                   |
| `--detach`                         | Runs in the background and returns at once                                                |
| `--skip-preflight`                 | Starts without the check of the [preflight](#preflight)                                   |
| `--preflight-model <model>`        | The model of that check. `haiku` by default                                               |
| `--frontend-design <folder>`       | Uses your copy of the baseline's skill instead of downloading it from `anthropics/skills` |
| `--claude <path>`, `--repo <path>` | The Claude Code executable and the HolyAgent repository                                   |

The plugin is taken from the commit with `git archive`, so your working tree is never read. A round holds one type, so name another round for another type (`2026-12-tui-1`). `run` refuses a folder with runs of another type (`RoundTypeMismatch`).

The `desktop` type also needs Xvfb on Linux (`apt install xvfb`) and, to join its videos into one, an `ffmpeg` on the PATH.

### If it stops

**Run the same command again.** Finished runs are skipped, and the one that was cut off starts over from a fresh copy.

| Exit code                   | What it means                                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 1, with a preflight message | The round never started. The message says why                                                               |
| 2                           | A plan limit that cannot be waited out, a rate limit that lasted, or a session that loaded the wrong things |

A round can outlast the machine's patience. A claude.ai cloud container stops a background command after two hours, which is what `--detach` is for. Follow a detached round with:

```sh
mise run benchmark -- status --round <id> [--out <folder>] [--lines <n>]
```

It does not keep the machine awake. A cloud container can be suspended when its session goes idle, so keep the session busy until the round ends, and check `status` after a pause:

```sh
while kill -0 "$(cat <out>/<round>/runner.pid)"; do sleep 30; done
```

If a run finished but its capture could not, for lack of a browser for example, run `mise run benchmark -- capture <run folder>`.

After each round, look in `session.jsonl` for `permission_denials` and for commands the sandbox stopped. Add a host to `ALLOWED_DOMAINS` only when an install needs it.

## What a round compares

| Condition   | What the session loads                                                                  |
| ----------- | --------------------------------------------------------------------------------------- |
| `holyagent` | The HolyAgent plugin built at a named commit, and no `frontend-design` skill            |
| `baseline`  | Anthropic's `frontend-design` skill, as a plugin of its own, and nothing from HolyAgent |

Each run is one unattended Claude Code session. It starts from a fresh copy of the same starter project, with its dependencies installed, and gets the same prompt: design **Tide**, a personal day planner. Tide has a timeline you drag tasks onto, a focus timer that runs against it and a weekly review.

The session builds five different designs of it, called **visions**. Vision N follows brief N of a [fixed set](#the-vision-briefs), the same for both conditions, so you can compare vision 3 with vision 3. The prompt asks for interaction, fluid and restrained motion and accessibility, and for visions that differ in layout, type, color and motion, not only in palette. It also names every automatic check the work will face.

The two runs of a repeat go side by side, so both have the same machine and the round takes the time of one. Installed packages are shared through a cache that only the runner writes, so one session cannot influence the next.

### Artifact types

| Type      | What the agent builds                                                                                                                                            | Prompt            | Starter      | Rubric and judge prompt          | HolyAgent skill        | Captured as                                                                                                                                                             |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------------ | -------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web`     | A Next.js static export with five routes                                                                                                                         | `tide-v4`         | `web-v3`     | `web-v7`, `judge-web-v9`         | `holyagent:gui-design` | Screenshots at 375, 768 and 1280 px and a browser video ([web capture](#web-capture))                                                                                   |
| `tui`     | An OpenTUI app with Solid, five visions chosen by an argument, replayed in the results app in Geist Mono                                                         | `tide-tui-v2`     | `tui-v1`     | `tui-v2`, `judge-tui-v4`         | `holyagent:tui-design` | Frames as text and per-cell styles at 80x24, 120x40 and 160x50, pictures of them and a replayed video ([terminal capture](#terminal-capture))                           |
| `desktop` | An Electron app (React with the React Compiler, Base UI and Tabler Icons), five visions chosen by an argument, in a sandboxed window with a typed preload bridge | `tide-desktop-v2` | `desktop-v1` | `desktop-v2`, `judge-desktop-v4` | `holyagent:gui-design` | Pictures of the window at 800x600, 1280x800 and 1680x1050, pictures of the key steps of a scripted interaction and its recordings ([desktop capture](#desktop-capture)) |

The type decides the starter, the prompt, the rubric, the design skill and the capture. The baseline always loads `frontend-design:frontend-design`. A run is called `<condition>-<type>-r<n>`.

The web starter is Next.js and React with the React Compiler, strict TypeScript, Oxlint, Oxfmt, Base UI, Tabler Icons and Geist, built as a static export. The [terminal](#terminal-capture) and [desktop](#desktop-capture) ones are described with their captures. Each has a lockfile of its own.

**Prompts, starters and rubrics never change once a round used them.** A change is a new version in a new file, and a test fails when the hash of an old one moves. Older versions stay, so old rounds can still be read and compared.

### The Sonnet-builder condition

`--sonnet-builders` adds `holyagent-sonnet`, to ask what the result costs when HolyAgent's builders run on Sonnet. The plugin, prompt and settings are the same. Two environment variables, `CLAUDE_CODE_SUBAGENT_MODEL=sonnet` and `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`, put every subagent on Sonnet, whatever the root asks for (Claude Code 2.1.257 and later).

It is recorded under its own name and never reused from an earlier round. The judge scores all three runs blind, but the verdict of the round stays between HolyAgent and the baseline.

### The repeat rule

One run of each condition cannot tell a small gap from chance. **When the judged means of two conditions are under 50 points apart, run each one again.**

`repeats` applies the rule to the closest pair and either says that one run stands or prints the command to run, which is the first one with `--repeats 2`:

```sh
mise run benchmark -- run --round <id> --holyagent <commit> --model <model> --effort <effort> --type <type> --repeats 2
```

Add the other options of your first call. Only the second repeat runs. A round that is invalid, not judged, or has fewer than two judged conditions gets no advice. `compare` prints the same advice for the newest round.

### Reusing a baseline run

The baseline does not change when only HolyAgent's commit does, so the runner reuses a stored one when all of this is the same: the type, repeat, model, effort, Claude Code version, prompt, briefs, starter and `frontend-design` skill. That run must also have completed, been captured, belong to a valid round, and have taken no longer than this round's time limit.

The newest match is copied into the round, with `reusedFrom` in its manifest. If none matches, the log says what differs, for example `harness version 2.1.347 -> 2.1.350`, and the baseline runs. The judge still scores both conditions together. A HolyAgent run is never reused.

Stored runs are looked for under `--out`. The copies in `benchmark/rounds/` do not serve, because they lack the workspace and the session.

## How the comparison stays fair

### The vision briefs

A **brief** gives one vision its concept and its direction for layout, type, color and motion, in words that fit a web page, a terminal app and a desktop app. Without briefs, each run invented its own five designs, and nothing made them comparable.

The price is that the benchmark no longer says how well an agent finds good ideas. It says how well it carries out a given one.

A set is a file in `scripts/benchmark/briefs/`, with five briefs and how they were made. `pins.json` holds its hash, and an edited set is refused. Every type uses `visions-v4`, and rounds web-5 to web-21 used `visions-v3`:

| Set          | Where it comes from                                                                                               |
| ------------ | ----------------------------------------------------------------------------------------------------------------- |
| `visions-v4` | `visions-v3` with Punch in four inks on card stock instead of one yellow on black and white                       |
| `visions-v3` | The five HolyAgent visions of `2026-12-web-3`, which the maintainer rated best, adjusted where two were too alike |
| `visions-v2` | Three of those and two of the baseline's. No round uses it                                                        |
| `visions-v1` | Written by the generation prompt. Used by `2026-12-web-4`                                                         |

Round `2026-12-web-3` and earlier had no shared briefs.

**To read what the agent or the judge is given**, with the briefs in place:

```sh
mise run benchmark -- prompt --type <type> [--judge]
```

**To make a new set**, which runs a session on your login:

```sh
mise run benchmark -- briefs --version visions-v4 --model <model> --effort <level> [--out <folder>]
```

That session loads neither HolyAgent nor `frontend-design`, and the command stops if it did, or if the answer is not exactly five briefs with their six fields. It never overwrites a set. Then commit the set and `pins.json`, and point `briefsVersion` of each type at it. You can also write a set by hand from the visions of a round, with where each came from. A new set starts a new series, and no stored baseline is reused for it. To fix a bad brief, make a new version.

### What each session gets

Each session stands for a person who installed their condition on their own computer.

- **Your own setup stays out.** The session starts with `--setting-sources project,local`, `--strict-mcp-config` and one plugin folder. Your plugins, skills, hooks, agents, memory file and settings are neither loaded nor changed.
- **Both may use skills**, since skills are what is compared. Rounds `2026-12-web-1` and `2026-12-web-2` denied the Skill tool to both by mistake.
- **HolyAgent starts set up.** The runner writes the settings that `holyagent setup claude --scope local` would write, as `.claude/settings.local.json`, and removes them before the capture. The baseline gets nothing of HolyAgent.
- **It is not a cloud session.** The markers of a claude.ai container are removed. The login and the proxy settings stay.
- **Background agents are waited for.** `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0` keeps the session open for them. Without it, Claude Code ends them ten minutes after the main turn, which cost round 1 its visions.

At its start, each session reports what it loaded. A baseline with anything named `holyagent`, a HolyAgent run with `frontend-design`, or a session that reports nothing is recorded as `isolation-violation`. It is not captured, and the round stops.

The manifest also keeps which tools, MCP servers and permissions the session could reach (`loaded.access`), and `compare` names every difference. A run without a tool can lose points for that alone. HolyAgent's root starts without `NotebookEdit` by its own definition, so expect that line. Check the tools of a new Claude Code version there: 2.1.353 offers no `Grep` or `Glob` in these sessions, so an inspector, which has no `Bash` either, cannot search.

### The sandbox

A session runs with `--permission-mode dontAsk` inside Claude Code's sandbox, never with `bypassPermissions`. Its rules are in `session-settings.json`, in the run's folder, where the agent cannot edit them:

- Commands run only in the sandbox. If it is not available, the session refuses to start. Native Windows has none.
- Commands write only to the workspace, the temp folder and the run's own install cache. The file tools write only to the workspace, and `.claude` is closed.
- The network reaches only `registry.npmjs.org`, plus the hosts a type adds, which today is none. WebFetch and WebSearch are denied.
- The credential files of npm, `gh`, Git, SSH and Claude cannot be read, because the open registry could otherwise carry a token out.
- Outside the workspace, only the folders of `bun` and `node` and the condition's own plugin can be read.

**It is not a security boundary**, as Claude Code's documentation says. Hooks and local MCP servers run outside it, so the plugin's hooks run with your access. (Sources, read 2026-12-14: Claude Code's pages on [sandboxing](https://code.claude.com/docs/en/sandboxing.md), its [reference](https://code.claude.com/docs/en/sandbox-reference.md) and [setup](https://code.claude.com/docs/en/sandbox-setup.md), [permission modes](https://code.claude.com/docs/en/permission-modes.md), [permissions](https://code.claude.com/docs/en/permissions.md) and [settings](https://code.claude.com/docs/en/settings-reference.md).)

### Login and limits

The session uses your Claude Code login. The benchmark never reads or copies the token, and removes `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN`, so a key cannot bill the API instead.

- **A rate limit** (429 or 529) is tried again from a fresh copy, at most six times, after a wait of one minute that doubles up to 30, and never sooner than the service asks.
- **A plan limit** that says when it resets is waited out, with two minutes to spare, and the run starts over. The wait does not count as one of the six tries.
- **The round stops with exit code 2** when the limit gives no time, resets later than `--max-wait-minutes`, or is still there after its reset.

A session that passes its time limit is stopped and recorded as `timed-out`.

### Preflight

A round that cannot work should cost nothing. Before the first run of each condition, the runner starts one short session with the same sandbox and settings, on a small model, for at most eight turns and five minutes. The session runs `bun --version`, lists its plugin folder, writes a file and loads its design skill. If the starter has the accessibility check, it also runs that from an installed copy, with two more turns.

The round stops with exit code 1, before anything is spent on a run, when one of these steps fails, a tool is denied, the wrong condition is loaded, HolyAgent says its setup is incomplete, or a usage limit is reached. The machine's own gaps (no sandbox, no `bun`) are found without a session.

A passed check is remembered in `<out>/<round>/preflight/<condition>/passed.txt`. It cannot show what only a long run shows. For that, the runner warns after each run when subagents were left unfinished or tools were denied. HolyAgent runs first, so you see the warning before the baseline spends anything.

## Capture and the automatic checks

After a session, the runner checks and photographs what it built, and writes `capture.json` once. These checks do not judge the design. They say which runs are worth a look. Each `bun run` check has ten minutes, and a build that fails leaves the checks that need a browser as `skipped`.

### Web capture

| Gate                               | Passes when                                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Build                              | `bun run build` exits 0                                                                                                        |
| Type check                         | `bun run typecheck` exits 0                                                                                                    |
| Lint                               | `bun run lint` exits 0                                                                                                         |
| No console errors                  | No console error, uncaught exception or failed request on any vision at any width, or during the video                         |
| No serious axe violation           | axe finds no `serious` or `critical` violation on any vision at any width                                                      |
| Five visions present, each renders | Each vision is no starter placeholder, shows some text, throws nothing at three widths, and the five look different at 1280 px |

The benchmark serves the built site itself. It takes a full-page picture of each vision at 375, 768 and 1280 px, and a short video in which each vision is scrolled, tabbed through, hovered and pressed.

**Accessibility.** axe scans each vision at the three widths as it loads, and once more at 1280 px after its controls were pressed: 20 scans. At 375 px it also checks that touch targets are 24 px or have that much space around them. The check fails only on a `serious` or `critical` violation of a page as it loaded, by axe's default rules. The rest is recorded for the judge and counted in the comparison. `capture.json` keeps every scan under `accessibility`, clean ones too. A machine finds only part of what makes a page accessible, so this is evidence, not a verdict.

**The agent can run the same scan** with `bun run check:a11y`. It exits 0 when the check would pass, 1 when it would not and 2 when it could not run. It uses the capture's own code, `starters/web/scripts/axe-scan.ts`, but opens the pages from the files in `out/` without a server, because a sandboxed command may not listen on a port.

That is on purpose, and so is a prompt that names every check. In round `2026-12-web-4` the prompt left out the accessibility check. Both conditions failed it, with 3 findings for HolyAgent and 6 for the baseline, all because a control's accessible name left out its visible text. A session cannot meet a bar nobody told it about.

### Terminal capture

The starter is TypeScript on Bun with OpenTUI and Solid. Each vision is `src/vision/<n>/index.tsx`, and `bun run start <n>` opens one. All visions share a set of keys, so one script can drive them all: arrows select and move, tab changes region, enter picks up and drops a task, space starts and pauses the timer, and `w` opens the weekly review. They must respect `TIDE_REDUCED_MOTION=1` and `NO_COLOR`.

| Gate                           | Passes when                                                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Build, Type check, Lint        | `bun run build`, `bun run typecheck` and `bun run lint` exit 0                                                                                 |
| No crash or uncaught error     | No vision throws, logs a console error, rejects a promise or stops its process at any size or during the interaction                           |
| No garbage in a frame          | Every frame is its terminal's size, every row adds up to its width, and no cell holds a control character, a printed escape sequence or U+FFFD |
| Five visions present, distinct | Each vision renders at every size, is no starter placeholder, shows some text, and the five draw differently at 160x50                         |

Each vision runs in a process of its own with OpenTUI's test renderer, for at most 90 seconds. It is drawn at 80x24, 120x40 and 160x50, then driven through the script at 120x40, with a look every 100 ms that keeps each frame that changed. A vision that hangs keeps the frames it already showed.

What is kept, all listed in `capture.json`:

- `captures/frames/vision-<n>-<w>x<h>.json`: the frame as text, with the colors and style of every cell and the cursor
- `captures/vision-<n>-<w>x<h>.png`: a picture of it in Geist Mono, white on black
- `captures/interaction/vision-<n>.json` and `vision-<n>-step-<k>.png`: every changed frame with its time, about 4 MB a run, and pictures of the key steps
- `captures/interaction.webm`: the five interactions, replayed at their own speed
- `logs/render-vision-<n>.log`: what each process printed

### Desktop capture

The starter is an Electron app with React, the React Compiler, Base UI and Tabler Icons, built with Vite. `bun run start --vision=<n>` opens a vision. Its window follows Electron's security guide: context isolation, a sandbox, no Node in the page, a strict content policy, one typed object (`window.tide`) as the only bridge, no navigation, and every permission refused. `registry.test.ts` checks that. Electron's binary is downloaded while the runner installs the workspace, before the session.

All visions share the keys above, `?` for the shortcuts, and two markers, `data-tide="task"` and `data-tide="timeline"`, for dragging.

| Gate                             | Passes when                                                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Build, Type check, Lint          | `bun run build`, `bun run typecheck` and `bun run lint` exit 0                                                                                                                                                     |
| No console or main-process error | Every vision starts, opens a window and stays up with no console error, uncaught exception, failed request, renderer crash, main-process `console.error`, uncaught exception or unhandled rejection, or early exit |
| Every window paints at its size  | At each size the window's content is the size asked for and at least 100 pixels of the compositor's frame differ visibly from its commonest colour (a blank window fails)                                          |
| Five visions present, distinct   | Each vision is no starter placeholder, shows some text at every size, and the five render differently at 1680x1050                                                                                                 |

Each vision is opened through Playwright on a virtual 1920x1200 screen (Xvfb), at 800x600, 1280x800 and 1680x1050, and then driven at 1280x800: select, move and drop a task, start and pause the timer, open and close the review and the shortcuts, drag, hover, and make the window narrow and wide again. If Electron, Xvfb or Playwright's ffmpeg is missing, the capture fails as a whole (`CaptureFailed`). That is not a failed check.

What is kept:

- `captures/vision-<n>-<w>x<h>.png`: the content of the window
- `captures/interaction/vision-<n>-step-<k>.png` and `vision-<n>.webm`: the key steps and a video of each vision
- `captures/interaction.webm`: the five videos joined, when there is an `ffmpeg` on the PATH that can
- `logs/drive-vision-<n>.log`: what each process printed

**What it cannot show.** The virtual screen has no window manager, so there is no title bar, border, shadow or inactive window, and the judge is told so. Native menus are not used, because the script sends its keys to the page. Dark mode, high contrast and larger text are not captured. On Linux the app starts with `--no-sandbox`, `--disable-gpu` and `--disable-dev-shm-usage`, since a container usually runs as root with no GPU. **The capture therefore runs the agent's code with your own access**, as the web capture does.

### Which browser it uses

Capture and the judge use the browser in `BENCHMARK_BROWSER`, else Playwright's Chromium, else an installed Chrome. For the check inside a session, the runner prefers Playwright's headless shell, because the full Chromium can die in the sandbox ("Target page, context or browser has been closed"). Install it with `playwright install chromium-headless-shell`. To use it everywhere:

```sh
BENCHMARK_BROWSER="$(ls -d ~/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell | tail -1)"
```

The judge's browser also takes one from `HOLYAGENT_CHROMIUM_PATH`, when `BENCHMARK_BROWSER` is not set.

When no browser starts, the message ends with the reason each one failed. `run` and `capture` also install Playwright's own ffmpeg for the video, once.

## The judge

The judge is a separate agent that works blind. It uses each built design, scores it and writes what it saw.

### What the judge scores

Each vision gets a score from 0 to 1000 and one line of evidence in five groups:

| Group  | What it weighs                                                                                                       |
| ------ | -------------------------------------------------------------------------------------------------------------------- |
| Look   | Design system, contrast                                                                                              |
| Layout | Composition, layout, spacing, hierarchy, placement, density                                                          |
| Adapts | Responsiveness, accessibility                                                                                        |
| Feel   | Interactivity, motion, data feedback                                                                                 |
| Brief  | Fit with the brief, distinctness. A person does not score this one, because the results site does not show the brief |

The groups are defined in `GROUPS` in `scripts/benchmark/scores.ts`. The rubric gives the judge anchors at 0, 500 and 1000 for each criterion. A run's score is the mean over its 15 criteria and five visions, where each criterion takes the score of its group. So Layout counts six times, Feel three, and the others twice.

New rounds use the rubrics `web-v7`, `tui-v2` and `desktop-v2`. On the web that means:

- **The whole scale is used.** A group that fails a person scores 100 to 300, and one with no visible defect 900 to 1000.
- **Layout is judged at 1280 px, on how much of the task one screen shows.** Tall gaps, oversized padding and an empty band below the content score 100 to 300, whatever the brief says. An empty area beside a dense, well-filled panel costs only about 50 to 100. The first view at 1440 by 900 is the second check. A short empty band under a screen that is otherwise full costs about 50.
- **Layout is judged on the phone too.** The weaker of the 375 px and 1280 px views decides the score. What matters now far down the page, stretched buttons and two rows of buttons for one item are defects.
- **Nothing scrolls sideways as a whole.** A page that does holds Adapts at 500 or below.
- **Scrolling is judged as something felt.** The judge scrolls every view and panel, by wheel and by touch, and drags an item past an edge.
- **Actions look like actions.** An item's actions are buttons beside it, not words that read as links or a menu far from it.
- **Adapts counts the scrolling.** At 375 px the judge counts how many phone screens lie between the main parts of a view. Tabs, a menu or a sheet that keeps them a tap apart is an answer. A page of three screens or more stacked in one column loses 150 to 250.
- **Look needs character.** A consistent but lifeless system does not pass 500, and a color outside the vision's own set is a defect. A selected tab does not outshine the main action, the palette can tell the kinds of item apart, and an icon says what it stands for.
- **Feel needs an entry.** A route that brings in a new main view without a short transition holds Motion at 500 or below. Movement settles with a light spring where that suits it, and a dialog keeps its size as it closes.
- **The comparison must match the scores.** The judge checks each group against the other run's before it finishes.

### How the rubric got here

The web rubric changed after the maintainer and the judge parted on round `2026-12-web-4` ([what to do then](#when-a-person-and-the-judge-part-strongly)):

| Rubric and prompt        | What changed                                                                                  | Agreement with the person on web-4, of 20 cells |
| ------------------------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `web-v2`, `judge-web-v3` | The version round 4 was judged on                                                             | 8                                               |
| `web-v3`, `judge-web-v4` | Wasted space, lifeless systems and a missing entry transition cost points                     | 10                                              |
| `web-v4`, `judge-web-v5` | The whole scale is used. Layout is capped for empty area at 1280 px. Feel got lighter         | 8                                               |
| `web-v5`, `judge-web-v6` | Starts from `web-v3`. Layout measures density instead of empty area, and Feel is strict again | Not judged again. Later rounds test it          |
| `web-v5`, `judge-web-v7` | Same scores. The judge writes notes, and the benchmark works out the numbers                  | Not judged again                                |

The cells behind each change are in `benchmark/rounds/2026-12-web-4/rejudge-web-v3/` and `rejudge-web-v4/`. `judge-tui-v4` and `judge-desktop-v4` made the same last change.

`web-v6` with `judge-web-v8` came from the maintainer's evaluation of `2026-12-web-10-r2`. The judge on `web-v5` agreed with it in 18 of 20 cells, but two leads pointed opposite ways, and the notes named things the judge had not looked at. The new version keeps the criteria, groups and anchors. It rewords placement and responsiveness and adds the points above on actions, scrolling, tabs, icons and springs. A first pass agreed in 19 of 20 cells. The one left was vision 2 Layout, where the person gave 800 and the judge 550 for an empty band of 130 px.

`web-v7` with `judge-web-v9` came from the maintainer's grades of `2026-12-web-11-r1`. The judge gave Layout 850 and 950 in visions 2 and 4, and the maintainer 400 and 500, because the judge scored it on the desktop only. It had also seen a sideways scroll bar and taken little for it. The new version keeps the criteria and groups, rewords responsiveness and adds the three points above on the phone, sideways scrolling and how a view scrolls.

**Do not compare absolute means between rounds with different rubrics.** The scale moved. Compare each round's gap, verdict and rankings.

The first rounds were scored on the 15 criteria one by one (`*-v1` rubrics). Those files still work. Where a group is shown, it is the mean of its criteria.

### The judge's browser

`judge-kit` is for `web` rounds. It serves the built sites and gives the judge a browser that records what it did. In order, it:

1. checks that `uv` and browser-use are there, with Python 3.11 or newer and a version in the range. If not, it names the install command (`JudgeToolInvalid`);
2. serves each site on its own port of `127.0.0.1` and labels them `A`, `B` and so on, in random order. The labels go to `blinding.json`, which **the judge must not see**. Starting again keeps the same labels;
3. writes what the judge may read to `<out>/<round>/judge-materials/`: `prompt.md`, and each run's `capture.json` and pictures without its name or dates;
4. starts one headless Chromium with a temporary profile, reachable only from this machine;
5. prints the sites, the paths, the version of the tool and the `export` lines, and waits.

Run it in the background, **give the judge only the part marked as the judge's**, and never a path of a run's own folder. Stop it with Ctrl-C when the judge is done. It cleans up and writes the report.

The judge drives the browser with `browser-use <<'PY' ... PY`. Every call needs these variables, which the kit prints:

| Variable                                                      | Value and reason                                                                                    |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `BU_CDP_URL`, `BU_NAME`                                       | The kit's Chromium and a daemon name of its own, so browser-use never attaches to a person's Chrome |
| `BH_REQUIRE_EXISTING_DAEMON=1`                                | A call reuses the kit's daemon or fails; it never starts a browser or looks for another one         |
| `BH_RECORD=1`, `BH_AGENT_WORKSPACE=<out>/<round>/judge/trace` | The recorder writes one frame and one event per action under `recordings/<name>/` of the trace      |
| `BH_OWNER=judge`                                              | Names the judge's tabs                                                                              |
| `ANONYMIZED_TELEMETRY=false`, `BROWSER_USE_NO_UPDATE_CHECK=1` | No usage event and no PyPI update check leave the machine                                           |
| `BROWSER_USE_CONFIG_DIR`, `BH_HOME`, `BROWSER_HARNESS_HOME`   | Folders of the run's temporary directory, so nothing is written to the person's own configuration   |

Three things to know about this browser:

- Set the window's size first, for example `cdp("Emulation.setDeviceMetricsOverride", width=1280, height=800, deviceScaleFactor=1, mobile=False)`, then 768 and 375, and 1440 by 900 for the first view.
- Call `cdp("Page.bringToFront")` once in each tab, or `scroll()` waits 20 seconds and fails.
- Only the helpers that change the screen leave a frame in the recording. A hover or drag through raw `cdp` leaves none.

**Do not run the kit as root if you can avoid it.** Chromium then starts with `--no-sandbox`, and the sites run without its protection.

**What it keeps to itself.** The tool and the browser get a short list of environment variables, so no provider key reaches them. The servers answer only files that are really inside a site's folder. The kit installs no skill or MCP server, changes none of your settings and sends no feedback to browser-use. No Anthropic or Browser Use key is needed.

**The version is part of the result.** The range comes from `packages/core/src/config/pypi-packages.json`, which `mise run deps:update` moves. The exact version and the commit of the kit are in the report and in `judge/trace/kit.json`. If two rounds used another version, say so when you compare them. A test on round 3 found that this browser and the older method agreed within 12 to 15 points on the run means, while both were 24 to 46 points above the first judgement of that round (`benchmark/rounds/2026-12-web-3/pilot/`). A new judgement moves the scores more than the tool does. If you repeat that test, copy the runs to a scratch `--out` folder first.

**The recording has a budget** of 8 MiB for each round. Frames are cut to 480 px and 24,000 bytes. `export` refuses more, so ask the judge for the flows that matter and not for every step.

### The judge report

The judge writes two files in `<round>/judge/`, by hand and not with a program: `scores.json`, and `notes.md` with its verdict, what each vision is, what it checked and measured, what it could not check, and the defects in order. The notes hold no scores.

The benchmark makes `judge/report.md` from them. It adds the tool's version, the mean of each vision and run, and the size of the recording. For the web, the kit does this when it stops. For the other types, or to do it again:

```sh
mise run benchmark -- report --round <id> [--out <folder>]
```

If a file is missing or does not decode, no report is written, an older one stays, and the command exits with 1 and the name of the file.

Before you commit the round, add a line to the report that says which run each label was, such as `Blinding: A = holyagent-web-r1, B = baseline-web-r1`. Do it last, because each new report overwrites it. Then remove the absolute paths of the machine from `report.md` and `notes.md`.

## When a person and the judge part strongly

A person's evaluation is the check on the judge. After you evaluate a round on the [results site](#the-results-site), commit the file as `benchmark/rounds/<round>/human/<id>.json` and run:

```sh
mise run benchmark -- agreement --round <id> [--rounds <folder>]
```

It compares both, group by group and vision by vision, and exits with 1 when any cell parts strongly. That is a difference of 300 points or more (1.5 stars), or a person and a judge who name opposite winners for the same cell.

**Then the judge is re-evaluated, not the person.** Do this before you use the round's result:

1. Read those cells and the person's notes, for what the judge missed.
2. Write a new version of the rubric and the judge's prompt that scores it. Keep the criterion ids and the groups, and never edit an older file.
3. Judge the round again, blind, and record it as the round's judge files. Run `agreement` again. Accept the new judge when fewer cells part, and repeat if strong ones remain.
4. Turn the person's notes into design requirements, and improve the skills with them. Do not ask the person to repeat what the notes already say.

### Requirements from judged rounds

What a round shows to be weak becomes a rule in the design skills (`packages/runtime/src/instructions/shared/skills/`), worded so it holds for any product. The next round is checked against it.

| Round            | Requirement                                                                                                                                                                                                                    | Defects it answers                                                                                                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2026-12-web-3`  | R-DESIGN-STABLE: UI that appears on an action overlays, anchors or takes reserved space, so nothing in view or under a drag moves                                                                                              | A2-1, A5-4 (and B5-29)                                                                                                                                                                                                                                   |
| `2026-12-web-3`  | R-WEB-TOUCH-TARGET and R-MOBILE-TARGET-SIZE: 44 by 44 px targets where touch is the input, the hit area grown and not the drawing                                                                                              | A1-2, A4-12, A5-8 (and B5-19, B2-27)                                                                                                                                                                                                                     |
| `2026-12-web-3`  | R-DESIGN-LABEL-IN-NAME: the accessible name contains the visible label, checked by an automated accessibility scan at every width                                                                                              | A1-11, A2-3, A5-8 (and B1-12, B4-11)                                                                                                                                                                                                                     |
| `2026-12-web-3`  | R-DESIGN-REACH: at the narrowest size, the work object and its source are both reachable during a gesture, live state stays in view and a time-based view opens at now                                                         | A3-6, A4-7, A2-9, A1-13 (and B3-5, B5-6, B5-8, B1-7, B4-17)                                                                                                                                                                                              |
| `2026-12-web-4`  | R-WEB-ROUTE-ENTRY: a page or route that loads plays a short entry transition, with a non-motion cue under reduced motion, so the first view does not simply appear                                                             | human note on vision 3 (`nmxxa10fs`, `nmxxa4ime`): none of HolyAgent's designs had one, the baselines did                                                                                                                                                |
| `2026-12-web-4`  | R-WEB-DESKTOP-FILL: at desktop sizes the first view uses the screen for the task, with no empty band below or around the content and no sparse view that leaves it mostly empty                                                | human notes on visions 1, 3 and 5 (`nmxx9qih7`, `nmxxaa49w`, `nmxx9zwu9`, `nmxxbcrsq`): wasted space below, not dense enough, "wayyy too sparse"                                                                                                         |
| `2026-12-web-4`  | R-WEB-SYSTEM-CHARACTER: the design system has character (a distinctive, lively palette and type chosen with intent for the product), every colour comes from one set, and no stray colour appears in a band, dialog or control | human notes on visions 1 and 2 (`nmxxa9qsl`, `nmxx9vj2d`): "boring design system. lifeless", "different colors used"                                                                                                                                     |
| `2026-12-web-10` | R-DESIGN-MOTION-SPRING: movement a person causes settles with a light spring, as strong as the element and the product suit, never one setting for everything                                                                  | human notes on visions 1, 2 and 5 (`nmy01rqso`, `nmy01xira`, `nmy02n7op`): "missed some elasticity like how iOS and HyperOS do animations", "be adaptive"                                                                                                |
| `2026-12-web-10` | R-DESIGN-WORK-OBJECT: at the narrowest size the main parts sit a tap or a key apart instead of stacked into one long scroll, and what matters most stays first                                                                 | human notes on visions 2, 3 and 4 (`nmy01ufr4`, `nmy027in9`, `nmy02auv0`, `nmy02gfr0`): "the focus priority shifts", "the need of scrolling on smaller screens"; the visions with bottom tabs scored 900 and 1000 on Adapts, the stacked ones 600 to 800 |
| `2026-12-web-10` | R-DESIGN-AFFORDANCE: an item's actions are drawn as controls beside it, and a disabled one shows it before anyone tries                                                                                                        | human notes on visions 1, 3 and 4 (`nmy01novl`, `nmy0243zi`, `nmy02fe58`): "they look like hyperlinks instead of action buttons", "often badly placed"                                                                                                   |
| `2026-12-web-10` | R-DESIGN-ICONS: navigation and rows of actions pair every icon with its word, and a graphic that stands for data says what it shows                                                                                            | human notes on visions 1, 4 and 5 (`nmy01q0c8`, `nmy02enqs`, `nmy02l3fp`): "no way of knowing what they are or do"                                                                                                                                       |
| `2026-12-web-10` | R-DESIGN-ACCENT and R-WEB-SYSTEM-CHARACTER: the strongest contrast goes to the main action, not to a selected tab, and the palette has enough colours to tell kinds and states apart                                           | human notes on visions 3 and 4 (`nmy01ye17`, `nmy02cnrg`): "too much contrast with the rest of the page", "just black, white and yellow doesn't quite work"                                                                                              |
| `2026-12-web-10` | R-WEB-DESKTOP-WIDTH: the layout keeps using the width on a wider screen, and a progress bar or rule that heads the page spans it                                                                                               | human notes on vision 2 (`nmy01vojj`, `nmy01szrz`)                                                                                                                                                                                                       |
| `2026-12-web-10` | R-DESIGN-MOTION-EXIT and R-DESIGN-COMPOSITION: a dialog leaves at the size it had, and a button's label keeps clear of its edge                                                                                                | human notes on visions 3 and 5 (`nmy029mqd`, `nmy02m28a`)                                                                                                                                                                                                |
| `2026-12-web-10` | R-WEB-CONTEXT-MENU and R-WEB-ONE-STEP: an item with actions of its own opens them as a context menu wherever they are drawn, and a command field suggests as the person types                                                  | human notes on visions 4 and 5 (`nmy02otc3`, `nmy02phlu`)                                                                                                                                                                                                |
| `2026-12-web-11` | R-WEB-DESKTOP-LAYOUT: the desktop has a layout of its own, not the phone's stretched, and the main view is whole on the first screen when it fits                                                                              | human notes on visions 2 and 5 (`nmy0elgo9`, `nmy0f65lt`, `nmy0f5wyh`): "could have fit without a vertical scrollbar on desktop", "works better on mobile"                                                                                               |
| `2026-12-web-11` | R-DESIGN-AFFORDANCE: a secondary button is easy to see at rest, and a field's border is quieter than its text                                                                                                                  | human notes on visions 1, 2 and 3 (`nmy0e8srr`, `nmy0ejvip`, `nmy0ex78j`): "no clarity at all", "lacking visibility while idle", "the border has too much contrast"                                                                                      |
| `2026-12-web-11` | R-DESIGN-ACCENT, R-DESIGN-ICONS and R-DESIGN-OVERVIEW: no single hue washes over the screen, an action on every row is an icon button, and progress is drawn beside its number                                                 | human notes on visions 2, 3 and 4 (`nmy0ezmps`, `nmy0et4vl`, `nmy0eiwn7`): "why is everything yellow", "should have been just an icon button"                                                                                                            |
| `2026-12-web-11` | R-DESIGN-COMPOSITION and R-DESIGN-MOTION-SPRING: a date stays smaller than the work it heads, and a press moves its own item only a little                                                                                     | human notes on visions 1 and 3 (`nmy0e4lki`, `nmy0eyftm`): "hate that it's not a smaller size", "it's too disorienting"                                                                                                                                  |
| `2026-12-web-11` | R-DESIGN-MOTION-PRINCIPLES: the principles of animation are picked for each element, not all shown on one screen                                                                                                               | the maintainer's request after grading the round: the twelve principles, used adaptively                                                                                                                                                                 |
| `2026-12-web-12` | R-DESIGN-PASSES: the captures of a view are read together on one sheet                                                                                                                                                         | the first run opened 86 captures one at a time, about 91 thousand tokens, and cost more than the baseline almost only by what it read                                                                                                                    |
| `2026-12-web-12` | R-DESIGN-STATES: text and controls keep their contrast in every state, the ones that show only during a task included                                                                                                          | the judge's first defect of the second run: the label of the Place button vanished during keyboard placement in all five visions                                                                                                                         |
| `2026-12-web-13` | R-DESIGN-PASSES: a sheet of captures has a largest size                                                                                                                                                                        | the first run made sheets of 2417 by 1512 px, and its images cost about 161 thousand tokens where round 12 paid 91 thousand for single captures; the round cost as much as the one before                                                                |
| `2026-12-web-14` | R-DESIGN-PASSES: the web design skill ships the capture script, and work done alone on a web page loads one skill less                                                                                                         | both runs wrote nearly the same capture script of about 5 thousand characters, twice each because the first copy landed where writes are blocked, and paid the baseline's price again for instructions they did not need                                 |
| `2026-12-web-14` | R-WEB-BUILD-TIME: a page generated ahead of its visit reads the date in the browser                                                                                                                                            | opened the next day, all five visions of the second run reported a React error, because they worked out today while the page was generated                                                                                                               |
| `2026-12-web-15` | R-DESIGN-PASSES: the largest size of a sheet of captures drops from 1400 by 1000 to 1200 by 840 px                                                                                                                             | the runs read 63 and 59 captures, about 78 thousand tokens each, the largest single part of what they still cost above the baseline                                                                                                                      |
| `2026-12-web-16` | R-DESIGN-PASSES: every condition is listed before the first run, and the recapture after the fixes ends the check                                                                                                              | the second run made 32 calls after its five visions were built where the first made 15, because it remembered other times of day, widths in between and the contrast of a fading entry one after the other; it cost 2.58 dollars more                    |
| `2026-12-web-17` | R-DESIGN-PASSES: with several pages on shared code, the first is checked and repaired whole before the second is written, and the end checks only what is new                                                                  | both runs left the behavior script and the last captures for the end: 24 and 34 calls after the fifth vision was built, one of them repairing in five visions a lost keyboard focus that came from the code they share                                   |
| `2026-12-web-18` | R-DESIGN-PASSES: one script runs twice for each page, once to find and once to confirm the repairs, with one sheet of captures                                                                                                 | the order of round 17's rule was followed and the work only moved: the fifth vision of one run was repaired six times, 18 of 65 pictures were captures opened again, and the runs cost 12.00 and 11.86 dollars                                           |
| `2026-12-web-18` | the session-start line about the state mode asks for its skill only when the work needs an Intent                                                                                                                              | both runs loaded the skill at the start and never created an Intent                                                                                                                                                                                      |
| `2026-12-web-19` | the example of the capture script stands in the web-design skill, not in the script                                                                                                                                            | the script lies outside the project, and 5 of the 9 finished runs since round 15 were refused the read; two wrote a helper of their own, one with sheets almost four times the allowed size                                                              |
| `2026-12-web-19` | the same example sees a timer end by moving the page's clock                                                                                                                                                                   | one run waited 66 seconds in real time for a timer in each of five visions, more than once, and took 74 minutes against 50                                                                                                                               |
| `2026-12-web-20` | the capture script takes every size and condition of a page in one call, and drags by finger on a phone                                                                                                                        | with all five visions checked, one run went back over them for widths in between, a wide screen, late and night hours and touch: about ten calls and 18 pictures, some 70 cents                                                                          |
| `2026-12-web-20` | R-SHELL-READABLE: the shell forms to avoid for files are named, with what a refusal costs                                                                                                                                      | in three of the last seven runs, shell writes of 18 to 28 thousand characters in all were refused and written again                                                                                                                                      |

## Record and compare rounds

### Exporting a round

```sh
mise run benchmark -- export --round <id> [--out <folder>] [--to <folder>] [--light]
```

**As soon as a round has run and has its scores, export it and open the pull request that adds it.** The results site shows only the rounds in the repository, so until then nobody can look at the round or rate it.

The command copies a round to `benchmark/rounds/<round>/`, ready to commit, with a folder for each condition. It keeps the manifest, prompt, settings, capture, metrics, telemetry, source and built site, and the judge's files. `--light` leaves out the videos and the judge's recordings, about 5 MB a run and 5 MB a judging. Rounds since `web-5` are light.

It leaves out `node_modules`, caches and the raw sessions, which can hold details of the machine. It also makes the copy fit the repository's rules: scratch pictures and nested formatter configs are left out, the session's `.holyagent/` state becomes one file (`source/holyagent-state.json`), and a file whose path is over 120 characters gets a shorter name. If a folder is too long to fix, the export stops and names it.

A round without valid results keeps a `round.json` whose `invalid` says why, as `2026-12-web-1` does.

### Comparing rounds

```sh
mise run benchmark -- compare [--rounds <folder>] [--to <file>]
```

This writes `benchmark/comparison.md` from every recorded round, and a test fails when the committed file is out of date. It opens with a table of all rounds. Each round then has its result and a table of its runs: checks, time, tries, cost, turns, tokens, subagents, denials and telemetry.

Every number comes from the round's files. What a round did not record says `not recorded`, and nothing is estimated. Rounds 1 and 2 have no `metrics.json`, so their tokens cover only the main agent.

**A tie is what the judge calls one.** The outcome uses the margin the judge names in its report ("the 25-point margin"). If it names none, the table says who is ahead and that the margin is not recorded. An invalid round is not compared, and a vision with 0 everywhere counts as not built.

### Looking at runs on your machine

```sh
mise run benchmark -- view [--out <folder>] [--port 4173]
```

This lists the runs in your output folder. Choose two of the same type to see their checks, pictures and videos side by side. It answers only on `127.0.0.1`.

## What a run records

### The folder of a round

```text
<out>/assets/                       the downloaded skill and one extracted plugin per commit
<out>/<round>/round.log
<out>/<round>/cache/                the install cache; only the runner writes it
<out>/<round>/preflight/<condition>/
<out>/<round>/telemetry-summary.json
<out>/<round>/blinding.json         which run each label is; never shown to the judge, never exported
<out>/<round>/judge-materials/      what the judge reads; never exported
<out>/<round>/judge/                the report, the scores and the recording in trace/
<out>/<round>/<condition>-<type>-r<n>/
  manifest.json  capture.json       written once
  metrics.json                      what the session used
  telemetry.json  telemetry/        what HolyAgent did in it
  prompt.md  session.jsonl          the prompt and the raw session
  subagents/                        copies of the subagents' transcripts; not exported
  session-settings.json             the sandbox and permissions
  workspace/                        the agent's project, with its Git history
  cache/                            the session's own install cache
  captures/  logs/                  pictures, video and the output of the checks
```

### The manifest

`manifest.json` says exactly what ran. It is written once and never changed:

- the HolyAgent version and commit, Claude Code version, model, effort, type, prompt, briefs, starter and repeat, with the hashes of what can change;
- the start, end and time limit, how it ended (`completed`, `failed`, `timed-out` or `isolation-violation`), its turns, tokens and cost;
- what the session loaded, every try, and `reusedFrom` for a reused baseline;
- `render`: the browser that took the pictures, its version and whether it started.

### The metrics

`metrics.json` is read from the session's stream and holds only numbers, model ids, tool names and fixed words, never text.

- **Cost and tokens** by model and by role (`root` and each kind of subagent). Claude Code reports the total cost. The rest is priced from the [price table](pricing-refresh.md), and cache writes are split by how long they last.
- **Time**: `wallMs` from start to end, `rootActiveMs` while the main agent worked, and `waitMs` while it waited for others. `parts` has the same for each stretch between two waits.
- **Turns and wakes.** `turns` counts the main agent only, over every stretch. `calls` counts the model calls of the main agent and the subagents. A wake is each time the main agent starts again.
- **Subagents**: how many started, completed, failed, stopped or were never seen to end, and what each one used.
- **Denied tools**, and silences of a minute or more in the stream.

Claude Code deletes the transcripts of subagents when a session ends, so the runner copies them every five seconds. `transcripts` says how many agents had a copy. Without one, an agent's output is unknown.

Two warnings about old rounds. Their `turns` may be too low: `2026-12-web-4` was corrected, `2026-12-web-3` was not, and the first two have no metrics. In older files `durationMs` means `rootActiveMs`, not wall time. A session that wrote no result has tokens but no cost.

### Telemetry of a run

Each HolyAgent run records what its own hooks and commands did, apart from your everyday telemetry. Nothing of yours is read or written, and the records leave only with the committed round.

It works through a folder. The runner puts `.holyagent-telemetry` in the workspace, which [tells HolyAgent to record there](../guide/telemetry.md#a-directory-that-keeps-its-own): the name of the command or hook, its duration, exit code and error, and no text. After the session, the folder moves to `telemetry/`, out of the agent's reach. The baseline has none, and so has a run on a machine where [recording is off](../guide/telemetry.md).

`telemetry.json` holds:

- `build`: the exact HolyAgent build, or `null` for the baseline;
- `stream`: the totals of `metrics.json`;
- `holyagent`: for each command and hook, how often it ran and failed, with its total, p50 and p95 time;
- `iterations`: the same for each vision. A stretch starts when the agent first writes to or runs something in `vision/<n>`. Visions built in parallel blur together, and the sums can differ a little from the totals.

`telemetry-summary.json` adds this up by type, condition and round. The runner writes it when a round completes, and you can write it again:

```sh
mise run benchmark -- telemetry --round <id>
```

A run from before telemetry existed counts as `missing`, never as an estimate. To compare a baseline with its telemetry, run it with `--no-reuse`.

## What a round costs

A round uses your plan. Each run shows its cost three ways. The API-equivalent cost is its tokens at API prices. The other two are what it took of Claude Max 5x ($100 a month) and of Claude Ultra ($200 a month), in dollars and as a share of the month: that same cost divided by how many dollars of API use a dollar of the plan gives, which [MyPriors](https://mypriors.com/subsidies) measures for each model and prices its own tasks with. It assumes the plan is used in full. Claude plans have doubled limits until January 3, 2027, and the measure counts that, so read the page again after it. The numbers are in `scripts/benchmark/plan-value.csv`, and `mise run benchmark -- plan-value` reads them again. Every round is priced with the same ones, so rounds can be compared.

These are the API-equivalent costs the sessions of round 2 (`2026-12-web-2`) reported, not a bill:

| Run       | Cost   | Turns | Output tokens | Cache reads | Session time      |
| --------- | ------ | ----- | ------------- | ----------- | ----------------- |
| HolyAgent | $29.95 | 81    | 72,888        | 5.08 M      | 50 min, timed out |
| Baseline  | $23.93 | 37    | 11,494        | 2.81 M      | 38 min            |
| Round     | $53.88 |       |               |             |                   |

The tokens are the main agent's only, so they do not explain the cost. The judge's use was not recorded. It is now, in the record HolyAgent keeps of the judge's work (its Assignment).

Where the money goes to waste, and what stops it:

- **A baseline that did not change** was $23.93, 44% of the round. [Reuse](#reusing-a-baseline-run) saves it.
- **An invalid round.** Round 1 spent $30.41 (HolyAgent $14.08, baseline $16.34) with nothing to judge. The [preflight](#preflight) catches what stops a run from starting, and the warning after the first run catches the rest.
- **A run that hits its time limit.** Round 2 paid $29.95 for four of five visions, and the missing one scored 0. `metrics.json` shows where the time went.
- **A try that a plan limit cuts off** is lost, because the run starts over.

The runner itself wakes no model while it waits.

## Adding a type

A type is one folder and one line. Nothing else in the runner names it.

1. **`scripts/benchmark/types/<id>/spec.ts`** exports a `TypeSpec` (`types/contract.ts`) with data only, so the results site can load it: the versions of the prompt, starter and judge prompt with their `pinnedHashes`, `briefsVersion`, the rubric and the `earlierRubrics`, the two design skills, `sandboxHosts`, the checks, the capture sizes and where the build goes.
2. **`scripts/benchmark/types/<id>/capture.ts`** exports `capture: CaptureFunction`. It returns a report with exactly the checks of the spec, its `screenshots`, any other `files` and an optional `video` (`TypedCaptureReport` in `schema.ts`). `commandGate` and `skipped` from `scripts/benchmark/capture.ts` help.
3. **The versioned files:** the starter in `starters/<id>/` with its own lockfile and only trusted install scripts, the prompt in `prompts/<version>.md`, the judge's in `prompts/judge-<id>-<version>.md`, and the rubric in `rubrics/`. Both prompts need one `{{briefs}}` marker, and the judge's holds the rubric's `render()` text.
4. **One line in `SPECS`**, in `scripts/benchmark/types/registry.ts`.

`registry.test.ts` then checks the hashes, the rubric, the skill and the capture. When you replace a starter, move the old one unchanged to `starters/<version>/`.

## The results site

[designbench.holyagent.workers.dev](https://designbench.holyagent.workers.dev) shows every round committed to `dev`. Its code is in `packages/designbench-app`.

**Anyone can read it.** Each round has its verdict, the judge's report, the checks, the pictures, the recording and how each run went. The compare page puts rounds of one type side by side, with a chart, the groups that moved, the checks that changed and a slider over the same picture. Terminal rounds are replayed as text. A round with repeats shows as one for each (`2026-12-web-7-r1`, `2026-12-web-7-r2`). Invalid rounds are hidden until you turn off "Hide invalid rounds".

Older rounds carry a Deprecated label. When a new round becomes the current one, add the one before it to `DEPRECATED_ROUNDS` in `src/shared/deprecated.ts`.

### Evaluating a round

Press Evaluate on a round, and sign in with GitHub. You score the five visions of HolyAgent's build, never the baseline's, and you can stop and go on later.

- **Score** each vision in Look, Layout, Adapts and Feel, with up to five stars (200 points each) and a mark: worse than, equal to or better than the baseline. The Baseline button opens the baseline's vision beside it.
- **Leave notes** with Annotate, or the `A` key. Click an element, or empty space for the whole page, and drag for an area. Either mouse button works. A finger taps, and holds before it drags. On a terminal frame a click notes the whole frame. While Annotate is on, the design takes no clicks. Each note gets a numbered pin, where you can read, edit or delete it.
- **Export** when all 20 scores of a run are in, from `GET /api/export/<round>`, and commit the file as `human/<id>.json`.

### Who may write

Every write goes through one check on the server, `src/server/guard.ts`:

- **The maintainer**, by GitHub account id (`DESIGNBENCH_ALLOWED_GITHUB_ID`, default `39467981`) and login (`DESIGNBENCH_ALLOWED_LOGIN`, default `davidbasilefilho`).
- **Collaborators** with write access to this repository. GitHub is asked at sign-in and again when the answer is older than a minute. The lowest permission is `push` for a repository of a user and `maintain` for one of an organization. `DESIGNBENCH_MIN_PERMISSION` (`push`, `maintain` or `admin`) changes that.

Anyone below that is forgotten at once, sessions included, and leaves no row in the database. Accounts are known by their id, so a login that someone else took over gives no access. Accounts are never linked by e-mail, and GitHub's tokens are stored encrypted. A write or a sign-in must come from the site itself. Without the GitHub credentials, sign-in is off and the site only reads.

### Deploying

`.github/workflows/designbench.yml` builds the site for pull requests that touch it, and deploys it from protected `dev` only. The deploy creates the D1 database `designbench` if needed, applies the migrations and publishes the Worker. The GitHub environment `holyagent-designbench` holds only:

| Name                               | Kind     | Use                                               |
| ---------------------------------- | -------- | ------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`             | secret   | Edit Workers and D1 Edit on the HolyAgent account |
| `DESIGNBENCH_GITHUB_CLIENT_SECRET` | secret   | the GitHub OAuth app's client secret              |
| `DESIGNBENCH_GITHUB_CLIENT_ID`     | variable | the GitHub OAuth app's client id                  |

The OAuth app's callback is `https://designbench.holyagent.workers.dev/api/auth/callback/github`. You set no secret for Better Auth: the Worker makes one on its first start and keeps it in D1.

To try it on your machine:

```sh
mise run designbench-app:build
mise run designbench-app:deploy migrate-local
cd packages/designbench-app
bunx wrangler dev --local --config .output/server/wrangler.deploy.json --var DESIGNBENCH_GITHUB_CLIENT_ID:<id> --var DESIGNBENCH_GITHUB_CLIENT_SECRET:<secret> --var DESIGNBENCH_BASE_URL:http://localhost:8787
```

The site runs on TanStack Start, Elysia and Drizzle, on Cloudflare Workers and D1. Its data is also kept in your browser, so a later visit opens at once. After a change of the schema in `src/server/schema.ts`, `mise run designbench-app:schema` writes the migration.
