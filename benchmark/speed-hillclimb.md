# Faster and lighter HolyAgent

## Name

speed

## Use when

before a stable release is published, or when HolyAgent's hooks, commands, staying processes, installed size, or CI feel slow or heavy

## Objective

Make what HolyAgent does faster and lighter—both through better code inside the present architecture and through changes of the architecture itself, tried in the same run. Supported platforms are Linux and macOS on Apple silicon; nothing is measured, kept, or added for Windows.

## Criteria

- What HolyAgent does gets faster and lighter inside the present architecture: hooks (session start, before every acting tool, before a push, and at turn end) stay well within Claude Code's 10-second timeout even on a busy machine—past that, Claude Code goes on without the check—frequent `holyagent-cli` commands run faster, staying processes use less memory and processor, the install is smaller, and CI takes fewer minutes.
  - kind: metric
  - checks: k1, k2, k6
- Gains that only a change of the architecture can bring are weighed and tried too, in the same run.
  - kind: rubric
  - checks: k3

## Additions

- Every contract holds: commands keep their output and exit codes, hooks make the same decisions, saved records stay readable by older sessions and other machines, and the project's gate passes.
  - why: guardrail
  - kind: check
  - checks: k4
- The code does not get harder to read or larger without a measured gain that pays for what it adds.
  - why: guardrail
  - kind: rubric
  - checks: k5

## Checks

- k1: Median and slowest time of each hook and of the most used `holyagent-cli` commands on a quiet and on a loaded machine, and installed size.
  - how: command
  - command: `mise run bench:speed`
  - repeat: 3
  - cost: Queues itself through `holyagent-cli lease run --measure` so other heavy work does not disturb the numbers, and keeps every core busy for part of the run.
- k2: Minutes that each job of the last CI run took.
  - how: command
  - command: `gh run list --workflow ci.yml --limit 1 --json databaseId --jq '.[0].databaseId' | xargs gh run view --json jobs`
  - cost: Seconds.
- k3: Architecture changes were weighed with their expected gain and cost, and the most promising ones were tried and measured in the same run.
  - how: rubric
- k4: The project's gate passes.
  - how: command
  - command: `mise run verify`
- k5: The diff reads as clearly as before, and every added piece names the measured gain that pays for it.
  - how: rubric
- k6: Memory and processor of each HolyAgent process that stays running during a session, before and after.
  - how: observation

## Levers

- Startup, I/O, parsing, and subprocess work inside hooks (session start, pre-tool, pre-push, turn end) and frequent `holyagent-cli` commands.
- Memory and processor use of anything that stays running, and what ships in the installed package.
- Architecture boundaries: where state is read or cached, what runs per call versus once, and how hosts invoke HolyAgent.
- CI steps that repeat work, run serially when they can run side by side, or target unsupported platforms (only Linux and macOS on Apple silicon are supported).

## Frozen

- What `holyagent-cli` commands print and their exit codes, and what each hook decides.
- The format of saved records (older sessions and other machines read them) and the settings of the person.
- The tests and the measuring script (`mise run bench:speed`) during a run.

## Stop

- no gain: 4

## Record

benchmark/history/speed.md
