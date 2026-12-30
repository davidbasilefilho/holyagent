---
name: running-specialists
description: "@catalog"
---

# Running specialists

## Dispatching

`holyagent-cli assignment dispatch` creates and starts an Assignment in one step. Repeat `--id` or pass a JSON list with `--file` to dispatch several in one call.

`--role-task <Role.task>` chooses the agent and model; `--role` is only a display name. Lookup, mapping, mechanical work, operations, validation, and requirement checks run on light; security review runs on heavy; everything else runs on default. For writing code, `--decides <text>` names what the specialist must judge for itself and keeps the work on default; without it the brief counts as settled and the work runs on light. Going lower than dispatch chose needs no reason. Going higher needs one recorded with `holyagent-cli assignment raise`: a light attempt falling short is a reason, and caution is not.

`--minutes <n>` sets a time aim. The brief includes it, and closing shows how long the work took beside it so later aims improve. Work running far past its aim is a sign to look at how the work is being done, not to hurry it.

Writers that run at the same time need non-overlapping `--ownership-path` values, and work outside the repository uses `--operational-path`. On Pi, `--screen` gives a specialist screen and browser tools. How many writers may run is worked out from current processor and memory. When there is no room, dispatch ends with exit code 3 and the Assignment stays Ready for later. Reviews are never held back.

## Launching

Pass what dispatch prints to the specialist unchanged:

- In T3 Code, pass it to `delegate_task`.
- In Claude Code, use the `Agent` tool.
- In Codex, call `spawn_agent` with the printed agent as `agent_type` and `fork_turns: "none"` so the root's history is not included; a finished agent still counts against the limit of open agents until `close_agent`.
- In Antigravity, call `invoke_subagent` with the printed agent as `TypeName` and `Workspace` left at `inherit` so the changes land in this checkout.

On Codex and Antigravity, record the launch with `holyagent-cli assignment record <id> --agent <agent>`, and record a failed launch with `--failed`.

## Closing and reconciling

Close finished work with `holyagent-cli assignment close <id> --outcome success --from-agent`, which reads the report itself; where it cannot, use `--report-file`. Retyping a report loses evidence.

Use `--accept` on close to say why the work is good, matching goal criteria by id (`c1`) or text, never by a bare number. Work done for an older revision is closed first and accepted afterward with `holyagent-cli assignment accept --carry-forward`.

After a restart or compaction, `holyagent-cli reconcile` lists what is recorded as running. Close any Assignment whose agent is gone with `--outcome interrupted`.

## Leases and council

Run heavy commands through `holyagent-cli lease run`. Use `--measure` to keep other heavy work away from a measurement, and `--card` to queue work for the graphics card.

Council members are other models that give a second opinion and exist only when the person turned them on. When they are on, `plan` and `dispatch` list them, and `references/council.md` explains how to run them.
