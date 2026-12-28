# The frontend benchmark

This benchmark compares how well an agent designs an interface with HolyAgent versus Anthropic's `frontend-design` skill alone. Both build **Tide** (a personal day planner with a drag timeline, focus timer, and weekly review) across five fixed design **visions**, and a blind judge scores both.

Recorded rounds live in `benchmark/rounds/`, summaries in [`benchmark/comparison.md`](../../benchmark/comparison.md), and interactive views on the [results site](https://designbench.holyagent.workers.dev). Runner code lives in `scripts/benchmark/`; `mise run verify` runs its unit tests only, never a live round.

## Run a round

Requires macOS, Linux, or WSL2 with Bun, Git, logged-in `claude` (plus `bubblewrap` and `socat` on Linux/WSL2; `xvfb` and `ffmpeg` for `desktop` rounds).

1. **One-time setup:**
   ```sh
   bun install --frozen-lockfile
   bunx playwright install chromium
   uv tool install --python 3.11 'browser-use>=1.0.0,<2.0.0'
   ```
2. **Run both conditions** from a commit containing the built plugin (`git archive` reads the commit, never your working tree):
   ```sh
   mise run benchmark -- run --round 2026-12-web-1 --holyagent <commit-or-ref> --model opus --effort high
   ```
   Key options: `--type web|tui|desktop` (default `web`), `--out <dir>` (`~/holyagent-benchmark`), `--repeats <n>` (1), `--parallel <n>` (2), `--timeout-minutes <n>` (90), `--max-wait-minutes <n>` (330), `--no-reuse`, `--sonnet-builders` (adds third condition forcing Sonnet subagents via `CLAUDE_CODE_SUBAGENT_MODEL=sonnet`), `--detach`, `--skip-preflight`, `--preflight-model <model>` (`haiku`), `--frontend-design <dir>`, `--claude <path>`, `--repo <path>`.
   - Re-running the same command skips finished runs and restarts interrupted ones. Exit code 1 = preflight failure; exit code 2 = unrecoverable limit or isolation violation. Monitor detached rounds with `mise run benchmark -- status --round <id>`. Re-run a failed capture with `mise run benchmark -- capture <run-dir>`.
3. **Judge blind:** for `web`, start `mise run benchmark -- judge-kit --round <id>` ([below](#the-judges-browser)); for `tui`/`desktop`, give the judge `mise run benchmark -- prompt --type <type> --judge` and blinded `A`/`B` builds/captures, then run `mise run benchmark -- report --round <id>`.
4. **Unblind:** in `<out>/<round>/judge/scores.json`, replace blinded labels with run ids from `blinding.json` and add the `"blinding"` map.
5. **Check repeats:** `mise run benchmark -- repeats --round <id>`. When the closest two conditions are under 50 points apart, run a second repeat (`--repeats 2`).
6. **Export and compare:**
   ```sh
   mise run benchmark -- export --round <id> --light
   mise run benchmark -- compare
   ```

## Conditions, artifact types, and fairness

### Artifact types

| Type      | Stack & build                                                           | Prompt            | Starter      | Rubric & judge prompt            | HolyAgent skill        | Captures                                                            |
| --------- | ----------------------------------------------------------------------- | ----------------- | ------------ | -------------------------------- | ---------------------- | ------------------------------------------------------------------- |
| `web`     | Next.js static export, 5 routes, React Compiler, Base UI, Tabler, Geist | `tide-v4`         | `web-v3`     | `web-v7`, `judge-web-v9`         | `holyagent:gui-design` | 375/768/1280 px PNGs, interaction video, 20 axe accessibility scans |
| `tui`     | OpenTUI + Solid, 5 visions (`bun run start <n>`)                        | `tide-tui-v2`     | `tui-v1`     | `tui-v2`, `judge-tui-v4`         | `holyagent:tui-design` | 80×24/120×40/160×50 cell frames + PNGs + interaction `.webm`        |
| `desktop` | Sandboxed Electron + React + Base UI + Vite                             | `tide-desktop-v2` | `desktop-v1` | `desktop-v2`, `judge-desktop-v4` | `holyagent:gui-design` | Xvfb 800×600/1280×800/1680×1050 PNGs + interaction steps & `.webm`  |

Prompts, starters, briefs, and rubrics are immutable once used by a round (hashes pinned in `spec.ts` / `pins.json`). Baselines reuse a matching prior run under `--out` when type, repeat, model, effort, Claude version, prompt, briefs, starter, and `frontend-design` commit all match (`reusedFrom`).

### The vision briefs

Five fixed briefs (`visions-v4`, in `scripts/benchmark/briefs/`) specify each vision's concept, layout, type, color, and motion across all three types so vision N is directly comparable across conditions. Inspect with `mise run benchmark -- prompt --type <type> [--judge]`; generate a new set with `mise run benchmark -- briefs --version <v> --model <m> --effort <e>`.

### Isolation, sandbox, and preflight

- Sessions launch with `--setting-sources project,local`, `--strict-mcp-config`, `--permission-mode dontAsk`, Claude Code's sandbox (network restricted to `registry.npmjs.org`, credentials unreadable, `WebFetch`/`WebSearch` denied), `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0`, and `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` stripped (uses your Claude login; retries 429/529 up to 6× and waits out resettable plan limits).
- HolyAgent runs load only the archived HolyAgent plugin plus local setup settings; baseline runs load only `frontend-design`. Loading the wrong plugin triggers `isolation-violation` and aborts the round.
- **Preflight** runs a short check per condition before spending budget (`passed.txt`).

### Capture gates and browser selection

Every capture runs `build`, `typecheck`, `lint`, runtime error checks, 5 distinct non-placeholder visions, plus type-specific gates (web: zero `serious`/`critical` axe violations on load + 24 px touch target spacing at 375 px, testable inside sessions via `bun run check:a11y`; tui: valid frame geometry & no garbage/U+FFFD; desktop: non-blank compositor frames).

Browser order: `BENCHMARK_BROWSER` → Playwright Chromium (`chromium-headless-shell` preferred inside sandboxes) → system Chrome (`judge-kit` also checks `HOLYAGENT_CHROMIUM_PATH`).

## The judge

Each vision is scored 0–1000 across five groups (`GROUPS` in `scripts/benchmark/scores.ts`): **Look** (2 criteria), **Layout** (6 criteria), **Adapts** (2 criteria), **Feel** (3 criteria), and **Brief** (2 criteria; omitted in human evaluation). Do not compare absolute scores across different rubric versions—compare per-round gaps and verdicts.

Current `web-v7` / `judge-web-v9` enforces full-scale scoring (100–300 for failing groups, 900–1000 for defect-free), evaluates Layout on both desktop (1280 px, 1440×900) and mobile (375 px, weaker view governs), caps Adapts ≤ 500 on horizontal overflow, penalizes long single-column mobile stacks (3+ screens), verifies scroll feel, visible action controls, palette discipline, and route entry transitions (Motion ≤ 500 without one).

### The judge's browser

`mise run benchmark -- judge-kit --round <id>` verifies `uv` + `browser-use`, serves each web site on `127.0.0.1` under shuffled labels (`A`, `B`, ...; mapping saved in `blinding.json`—never shown to the judge), copies sanitized `judge-materials/`, starts an isolated headless Chromium (temporary profile, stripped env, telemetry off), and prints the judge's `export` variables (`BU_CDP_URL`, `BU_NAME`, `BH_REQUIRE_EXISTING_DAEMON=1`, `BH_RECORD=1`, `BH_AGENT_WORKSPACE`, `BH_OWNER=judge`). Stop with Ctrl-C when done to clean up and build the report. Recording budget: 8 MiB per round (frames capped at 480 px / 24,000 B).

### The judge report

The judge writes `judge/scores.json` and `judge/notes.md` (evidence without scores). `judge-kit` (or `mise run benchmark -- report --round <id>`) generates `judge/report.md` with versions, means, and recording size. Add the unblinded `Blinding: A = ..., B = ...` line and scrub any absolute machine paths before committing.

## When a person and the judge part strongly

Commit human evaluations from the results site as `benchmark/rounds/<round>/human/<id>.json` and run:

```sh
mise run benchmark -- agreement --round <id> [--rounds <dir>]
```

Exits 1 if any vision/group cell differs by ≥ 300 points (1.5 stars) or reverses the winner. When that happens, **re-evaluate the judge** before trusting the round: inspect discrepant cells, author a new versioned rubric and judge prompt, re-judge blind until strong disagreements drop, and translate evaluation notes into reusable rules in `packages/runtime/src/instructions/shared/skills/`.

Key requirements distilled from rounds `web-3` through `web-20` cover layout stability (`R-DESIGN-STABLE`), 44×44 touch targets (`R-WEB-TOUCH-TARGET`), accessible names matching visible labels (`R-DESIGN-LABEL-IN-NAME`), mobile reachability and tab navigation (`R-DESIGN-REACH`, `R-DESIGN-WORK-OBJECT`), route entry transitions (`R-WEB-ROUTE-ENTRY`), desktop density and dedicated desktop layouts (`R-WEB-DESKTOP-FILL`, `R-WEB-DESKTOP-LAYOUT`), distinctive unified palettes and visible control affordances (`R-WEB-SYSTEM-CHARACTER`, `R-DESIGN-AFFORDANCE`, `R-DESIGN-ICONS`, `R-DESIGN-ACCENT`), adaptive spring motion (`R-DESIGN-MOTION-SPRING`, `R-DESIGN-MOTION-PRINCIPLES`), client-side date rendering (`R-WEB-BUILD-TIME`), batched contact-sheet visual captures (`R-DESIGN-PASSES`), and shell-safe file writes (`R-SHELL-READABLE`).

## Recording, telemetry, cost, and adding types

- **Export & compare:** `export --light` (default since `web-5`, omits ~5 MB videos/recordings) copies sanitized files into `benchmark/rounds/<round>/` (stripping `node_modules`, raw sessions, and paths > 120 chars; packing `.holyagent/` into `source/holyagent-state.json`). `compare` regenerates `benchmark/comparison.md` (verified by CI). `view [--port 4173]` opens a local `127.0.0.1` side-by-side viewer.
- **Manifest & metrics:** `manifest.json` records exact versions, hashes, loaded tools/plugins, and outcomes; `metrics.json` records per-model/role tokens, API-equivalent cost, `wallMs`/`rootActiveMs`/`waitMs`, turns, wakes, subagent outcomes, and tool denials (polling subagent transcripts every 5 s before Claude deletes them).

### Telemetry of a run

The runner creates `.holyagent-telemetry/` inside each HolyAgent workspace ([per-directory telemetry](../guide/telemetry.md#per-directory-holyagent-telemetry)), moves it to `telemetry/` after completion, and aggregates `telemetry.json` and `telemetry-summary.json` (`mise run benchmark -- telemetry --round <id>`).

- **Plan cost:** runs show API-equivalent cost alongside estimated Claude Max 5x ($100/mo) and Ultra ($200/mo) shares from `scripts/benchmark/plan-value.csv` (`mise run benchmark -- plan-value`, sourced from [MyPriors subsidies](https://mypriors.com/subsidies)). For reference, round `2026-12-web-2` reported $29.95 API-equivalent for HolyAgent (81 turns, 50 min timed out) and $23.93 for baseline (37 turns, 38 min).

## Adding a type

1. Add data-only `scripts/benchmark/types/<id>/spec.ts` (`TypeSpec`) and `capture.ts` (`CaptureFunction`).
2. Add versioned `starters/<id>/`, `prompts/<v>.md` (with `{{briefs}}`), `prompts/judge-<id>-<v>.md`, and `rubrics/`.
3. Register the spec in `SPECS` (`scripts/benchmark/types/registry.ts`); `registry.test.ts` validates hashes, skills, and captures.

## The results site

[`packages/designbench-app`](../../packages/designbench-app) (TanStack Start, Elysia, Drizzle on Cloudflare Workers + D1) serves committed `dev` rounds at [designbench.holyagent.workers.dev](https://designbench.holyagent.workers.dev).

- **Evaluation:** sign in with GitHub (`src/server/guard.ts` allows the configured owner `DESIGNBENCH_ALLOWED_GITHUB_ID`/`LOGIN` or repo collaborators with `push`/`maintain` access via `DESIGNBENCH_MIN_PERMISSION`), score HolyAgent visions (4 groups × 5 visions + baseline comparison + pin annotations via `A`), and export via `GET /api/export/<round>` to `human/<id>.json`. Mark superseded rounds in `DEPRECATED_ROUNDS` (`src/shared/deprecated.ts`).
- **Deploy:** `.github/workflows/designbench.yml` deploys from protected `dev` using environment `holyagent-designbench` (`CLOUDFLARE_API_TOKEN`, `DESIGNBENCH_GITHUB_CLIENT_SECRET`, variable `DESIGNBENCH_GITHUB_CLIENT_ID`). Local dev: `mise run designbench-app:build && mise run designbench-app:deploy migrate-local` (or `mise run designbench-app:dev`); schema migrations via `mise run designbench-app:schema`.
