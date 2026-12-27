# Frontend benchmark

This file defines the frontend benchmark loop as a reusable hillclimb. Save it on a clone with `holyagent-cli hillclimb save --from benchmark/hillclimb.md`: that approves it there and generates the skill `hillclimb-frontend-benchmark`, which the next session loads when it is asked to improve HolyAgent's design instructions against the benchmark. `docs/guide/hillclimbs.md` describes the format and the commands, and `docs/maintain/benchmark.md` the runner this loop calls. A change to this file changes the loop, so save it again afterwards.

## Name

frontend-benchmark

## Use when

the work is to improve how well HolyAgent's design instructions steer a session on the frontend benchmark: run a round with the runner, judge it blind, change the instructions to fix what the judge found, and run the next round

## Objective

Raise the quality of the front ends a HolyAgent-loaded session designs, as the frontend benchmark measures it. A round runs the same Tide prompt, carrying the same five fixed vision briefs, on the same starter with HolyAgent and with only Anthropic's frontend-design skill, a judge who is not told which is which scores each run from 0 to 1000 on the current rubric, HolyAgent's instructions are changed to fix what the judge found, and a new round runs, until the maintainer approves a result as good.

## Criteria

- The judge mean of the HolyAgent runs of a round is well above the judge mean of the baseline runs of the same round, from a judge who is not told the conditions. The last seven rounds on this rubric (`2026-12-web-15` to `-21`) were ahead by 115 to 139 points.
  - kind: rubric
  - threshold: ahead by 130 points or more
  - stretch: ahead by 160 points or more
  - checks: k3
- The Layout group of the HolyAgent runs, their weakest in each of the last four rounds (760 to 795), reaches the level of the reference sites, which anchor about 800.
  - kind: rubric
  - threshold: a mean of 800 or more
  - stretch: a mean of 850 or more
  - checks: k3
- No vision of a HolyAgent run falls behind the others: the lowest vision mean of the round is high too. It was 780 in three of the last four rounds and 800 in the other.
  - kind: rubric
  - threshold: 800 or more
  - stretch: 830 or more
  - checks: k3
- The maintainer approves the result of a round as a good one.
  - kind: observation
  - checks: k4

## Additions

- The judge sees what the maintainer sees: before a new round, the judge scores round `2026-12-web-21` again, blind, and parts strongly from the maintainer's scores in fewer cells than the 6 of 40 it did, most of them on layout. A new judge prompt or rubric gets a new version, and the maintainer approves it before a round is compared on it.
  - why: checkable
  - kind: rubric
  - threshold: 3 cells of 40 or fewer
  - checks: k6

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
- k3: Which condition has the higher judge mean (0 to 1000) when a judge who is not told the conditions scores every vision of every run on the groups of the current rubric (Look, Layout, Adapts, Feel and Brief in `web-v7`). A run's judge mean is the mean over its visions and groups, and an unbuilt vision scores 0.
  - how: rubric
  - repeat: 1
  - cost: One judge pass for each round with the judge prompt printed by `mise run benchmark -- prompt --type web --judge` (the current prompt with the round's brief set composed in), over every run's screenshots and video and a live session of its own per vision through `judge-kit`, which leaves a trace, with the condition hidden and the runs in random order, unblinded only after the scores are written to `judge/scores.json` of the round. Use a judge that did not write the changes under test. A human's scores in `human/<id>.json` are shown beside the judge's and are never blended into it.
- k4: Whether the maintainer, looking at the two conditions side by side in the viewer, approves the round's result as good.
  - how: observation
  - cost: Open the viewer with `mise run benchmark -- view` (127.0.0.1, port 4173) and ask the maintainer; nothing replaces their approval.
- k5: Whether the repository's gates still pass after the instruction change.
  - how: command
  - command: `mise run verify`
  - cost: The type-check, the lint and the tests of what changed run here, and the full suite in CI, whose result on the pushed commit is the evidence.
- k6: In how many of the 40 cells of `2026-12-web-21` that the maintainer scored the judge's score is far from theirs.
  - how: rubric
  - cost: One blind judge pass over runs that already exist, compared with `human/` of the round; no new session of the runner.

## Levers

- The instructions the HolyAgent condition loads: the design core and the design skills of the Claude families in packages/runtime/src/instructions/claude-5.5/ and claude-5.6/, which lies over it, changed through their requirements in packages/runtime/src/instructions/requirements/ and regenerated with `mise run build`.
- The commit that the next round names with --holyagent: a change counts only once its built plugin is committed, because the round extracts the plugin from that commit.

## Frozen

- What a series of rounds shares, by the version `scripts/benchmark/types/web/spec.ts` names as current: the Tide prompt (`tide-v4`), its brief set (`visions-v4`, pinned in scripts/benchmark/briefs/pins.json), the web starter (`web-v3`), the judge prompt (`judge-web-v9`) and the rubric (`web-v7`, with its anchors and the reference sites near 800 in `benchmark/references`). Rounds compare only while all of them are the same, so a new version of any starts a new series; compare by gap and ranking when only the judge's browser moved.
- The runner with its isolation and confinement (scripts/benchmark), the baseline's frontend-design skill, the judge's blindness, and the model, effort and repeats of the rounds being compared: a loop that edits its own judge only optimizes the judge. The one change of judge this loop makes is the versioned one the additions ask for, before a round and never after its scores.
- The judge's browser: `judge-kit` drives the sites in its isolated Chromium (docs/maintain/benchmark.md, "The judge's browser") and records its versions and trace in the round.
- The maintainer's approval: no round is called good without it.

## Stop

- target: every target is met and the maintainer approves the result of a round as a good one; then the stretch goals, for as long as a change still has a real chance
- no gain: 3
- ceiling: a round the runner stopped with exit code 2 that the same command cannot finish after the limit resets needs the maintainer before another try

## Record

benchmark/rounds
