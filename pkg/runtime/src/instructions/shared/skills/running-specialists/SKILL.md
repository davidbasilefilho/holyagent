---
name: running-specialists
description: "@catalog"
---

# Running specialists

## Sizing work

The size of a piece of work decides what it costs, because more than half of what a specialist uses goes to reading what is new to it. In one observed piece that touched six programs at once, the specialist read about 330,000 tokens before most of its edits and had its conversation compacted twice. Divide a large piece into smaller ones by what has to be read for each, without leaving any of the work out. Keep work whose reading the root has already done with the root, or pass it over with what that reading found.

## Dispatching

`holyagent-cli assignment dispatch` creates and starts an Assignment in one step. Multiple Assignments can be dispatched in one call by repeating `--id` or passing `--file` with a JSON list. `--role-task <Role.task>` chooses which agent and model do the work, while `--role` sets only the display name.

Writers running at the same time need non-overlapping paths set with `--ownership-path`. Use `--operational-path` for work outside the repository. On Pi, `--screen` gives a specialist the tools for a screen or a browser.

How many writers may run at once is calculated from current processor and memory. When there is no room, dispatch exits with code 3 and leaves the Assignment Ready for later. Reviews are never held back.

## Model tiers

Lookup, mapping, mechanical work, operations, validation, and requirement checks run on light; security review runs on heavy; everything else runs on default. For writing code, `--decides <text>` names what the specialist must judge for itself and keeps the work on default; without it, the brief counts as settled and the work runs on light.

Using a lower tier than dispatch chose needs no reason. Using a higher tier needs a reason recorded with `holyagent-cli assignment raise`: a light attempt falling short is a valid reason, while caution is not.

## Time aims

Each piece of work gets an automatic time aim based on how long finished work of the same role task took, and dispatch prints where the number came from; if there is too little past work, no aim is set. `--minutes <n>` overrides that number. The brief states the aim, and closing shows the actual duration beside it. Work running far past its aim is a sign to examine how it is being done, not a reason to hurry it.

## Launching

Pass what dispatch prints to the specialist unchanged.

- In T3 Code, pass it to `delegate_task`.
- In Claude Code, use the `Agent` tool.
- In Codex, use `spawn_agent` with the printed agent as `agent_type` and without the root's history (`fork_turns: "none"`). A finished agent still counts against the open-agent limit until `close_agent` is called.
- In Antigravity, use `invoke_subagent` with the printed agent as `TypeName` and `Workspace` left at `inherit` so changes land in this checkout.

On Codex and Antigravity, record the launch with `holyagent-cli assignment record <id> --agent <agent>`, or with `--failed` if the launch failed.

## Closing and accepting

Close finished work with `holyagent-cli assignment close <id> --outcome success --from-agent`, which reads the report directly; where it cannot, use `--report-file`. Retyping a report loses evidence.

`--accept` on close states why the work is good. Match goal criteria by their id (such as `c1`) or their text, never by a bare number. Work completed for an older revision is closed first and accepted afterward with `holyagent-cli assignment accept --carry-forward`.

## Reconciling

After a restart or a compaction, `holyagent-cli reconcile` lists Assignments recorded as running. Close any Assignment whose agent is gone with `--outcome interrupted`.

## Heavy commands

Run heavy commands through `holyagent-cli lease run`. Use `--measure` to keep other heavy work away from a measurement, and `--card` to queue work for the graphics card.

## Council

Council members are other models that give a second opinion. They exist only when the person has turned them on; when they are enabled, `plan` and `dispatch` list them, and `references/council.md` explains how to run them.
