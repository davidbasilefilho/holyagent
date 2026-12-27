# Frontend benchmark

This file defines the frontend benchmark loop as a reusable hillclimb. Save it on a clone with `holyagent-cli hillclimb save --from benchmark/hillclimb.md`: that approves it there and generates the skill `hillclimb-frontend-benchmark`, which the next session loads when it is asked to improve HolyAgent's design instructions against the benchmark. `docs/guide/hillclimbs.md` describes the format and the commands, and `docs/maintain/benchmark.md` the runner this loop calls. A change to this file changes the loop, so save it again afterwards.

## Name

frontend-benchmark

## Use when

the work is to improve how well HolyAgent's design instructions steer a session on the frontend benchmark: run a round with the runner, judge it blind, change the instructions to fix what the judge found, and run the next round

## Objective

Raise the quality of the front ends a HolyAgent-loaded session designs, as the frontend benchmark measures it. A round runs the same Tide prompt, carrying the same five fixed vision briefs, on the same starter once with HolyAgent and once with only Anthropic's frontend-design skill, a judge who is not told which is which scores each run from 0 to 1000 on rubric `web-v1`, HolyAgent's instructions are changed to fix what the judge found, and a new round runs, until the maintainer approves a result as good.

## Criteria

- The judge mean (0 to 1000, on rubric `web-v1`) of the HolyAgent runs of a round is above the judge mean of the baseline runs of the same round, from a judge who is not told the conditions. Reference sites anchor about 800 on this scale, so a mean near 800 is a design a reference site would match.
  - kind: rubric
  - checks: k3
- The maintainer approves the result of a round as a good one.
  - kind: observation
  - checks: k4

## Additions

- Both conditions of a round finish inside the runner's isolation, on the same prompt and starter versions, with the automatic capture gates recorded; a round that does not is run again, not judged.
  - why: guardrail
  - kind: check
  - checks: k1, k2
- `mise run verify` passes on every instruction change a round is run against.
  - why: guardrail
  - kind: check
  - checks: k5

## Checks

- k1: Whether a round ran to the end for both conditions, with each run's manifest and capture written and no isolation violation.
  - how: command
  - command: `mise run benchmark -- run --round <round> --holyagent <commit> --model <model> --effort <effort> --repeats <n>`
  - cost: Every run is a full unattended Claude Code session of up to 90 minutes on the maintainer's login, serial, two conditions per repeat. Exit code 2 means the round stopped (a plan limit, a lasting rate limit or an isolation violation): run the same command again after the limit resets, and finished runs are skipped.
- k2: Whether each run passes the automatic gates: build, type check, lint, no console errors, no serious axe violation, five visions present and distinct.
  - how: command
  - command: `mise run benchmark -- capture <run folder>`
  - cost: The round's run captures each run already; use this for a run whose capture could not run. The gates say which runs deserve a judge's look, not which design is better.
- k3: Which condition has the higher judge mean (0 to 1000) when a judge who is not told the conditions scores every vision of every run on the 15 criteria of rubric `web-v1`, the Tide prompt's bar of interactivity, fluidity, sensible but elegant animation and accessibility, and how well each vision carries out its brief, included. A run's judge mean is the mean of its 15 criterion means, each the mean over the five visions, and an unbuilt vision scores 0.
  - how: rubric
  - repeat: 1
  - cost: One judge pass for each round with the judge prompt printed by `mise run benchmark -- prompt --type web --judge` (`scripts/benchmark/prompts/judge-web-v2.md` with the round's brief set composed in), over every run's three screenshots per vision and its video, and from `web-4` a live session of its own per vision through `judge-kit` that leaves a trace, with the condition hidden and the runs in random order, unblinded only after the scores are written to `judge/scores.json` of the round. Use a judge that did not write the changes under test. A human's scores in `human/<id>.json` are shown beside the judge's and are never blended into it.
- k4: Whether the maintainer, looking at the two conditions side by side in the viewer, approves the round's result as good.
  - how: observation
  - cost: Open the viewer with `mise run benchmark -- view` (127.0.0.1, port 4173) and ask the maintainer; nothing replaces their approval.
- k5: Whether the repository's gates still pass after the instruction change.
  - how: command
  - command: `mise run verify`

## Levers

- The instructions the HolyAgent condition loads: the Claude family's skills in packages/runtime/src/instructions/claude-5.5/ (common-design and gui-design first), changed through their requirements in packages/runtime/src/instructions/requirements/ and regenerated with `mise run build`.
- The commit that the next round names with --holyagent: a change counts only once its built plugin is committed, because the round extracts the plugin from that commit.

## Frozen

- The Tide prompt (scripts/benchmark/prompts/tide-v2.md), the vision brief set it carries (scripts/benchmark/briefs/visions-v1.json, pinned in scripts/benchmark/briefs/pins.json) and the web starter (scripts/benchmark/starters/web), which are pinned by version. Rounds compare only within one series, the rounds of one brief set; a new set starts a new series.
- The runner with its isolation and confinement (scripts/benchmark), and the baseline's frontend-design skill: a loop that edits its own judge only optimizes the judge.
- The judge's rubric `web-v1` (`scripts/benchmark/rubrics/web-v1.ts`, its 0, 500 and 1000 anchors and the 0 to 1000 scale), the judge prompt that embeds it (`scripts/benchmark/prompts/judge-web-v2.md`), the reference anchor of about 800 (`benchmark/references`) and the judge's blindness, and the model, effort and repeats of the rounds being compared.
- The judge's browser, from `web-4`: the judge drives the sites through the browser-use CLI in the isolated Chromium of `judge-kit` (docs/maintain/benchmark.md, "The judge's browser"), at the browser-use range of `packages/core/src/config/pypi-packages.json`, with the exact version recorded in its report, and its recorded trace ships in `judge/trace/` of the round. Through round 3 the judge wrote its own Playwright scripts, so this is a change of instrument approved by the maintainer on 2026-12-20, not of the prompt, rubric or scale. The pilot, which re-judges the committed round 3 sites with the kit and compares with the committed `judge/scores.json`, passed as the comparability check (round 3's `pilot/`): compare rounds by gap, verdict and rankings, not absolute means; `web-4` runs after it, and a different browser-use line (version and harness version in `judge/trace/kit.json`) between two rounds is stated when they are compared.
- The maintainer's approval: no round is called good without it.

## Stop

- target: the maintainer approves the result of a round as a good one
- ceiling: a round the runner stopped with exit code 2 that the same command cannot finish after the limit resets needs the maintainer before another try

## Record

benchmark/rounds
