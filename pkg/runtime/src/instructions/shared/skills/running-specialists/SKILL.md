---
name: running-specialists
description: "@catalog"
---

# Running specialists

`holyagent-cli help <command>` prints the flags for any command.

## Sizing work

The size of a piece of work decides what it costs, because more than half of what a specialist uses goes to reading material that is new to it. In one observed case, a piece that touched six programs at once read about 330,000 tokens before most of its edits and had its conversation compacted twice. Divide a large piece into smaller ones by what each needs to read, with nothing of the work left out. When the root has already done the reading, either keep the work with the root or send along what that reading found.

## Dispatching

`holyagent-cli assignment dispatch` creates and starts an Assignment in one step. To dispatch several in one call, repeat `--id` or pass `--file` with a JSON list. `--role-task <Role.task>` decides which agent and model does the work; `--role` is only a name to show.

Writers that run at the same time need paths that do not overlap, set with `--ownership-path`. Use `--operational-path` for work outside the repository. On Pi, `--screen` gives a specialist the tools for a screen or a browser.

How many writers may run is worked out from processor and memory at that moment. When there is no room, dispatch ends with exit code 3 and the Assignment stays Ready for later. Reviews are never held back.

## Models and time aims

Lookup, mapping, mechanical work, operations, validation, and requirement checks run on light, security review runs on heavy, and the rest runs on default. For writing code, `--decides <text>` names what the specialist has to judge for itself and keeps the work on default; without it, the brief counts as settled and runs on light.

Going lower than what dispatch chose needs no reason. Going higher needs a reason recorded with `holyagent-cli assignment raise`; that a light attempt fell short is a valid reason, while caution is not.

Every piece of work gets a time aim automatically from how long finished work of the same role task took, and dispatch prints where the number came from; with too little past work, there is none. `--minutes <n>` sets a different number. The brief states the aim, and closing shows how long the work took beside it. Work far past its aim is a sign to look at the way it is done, not to hurry it.

## Launching specialists

Pass what dispatch prints unchanged to the launch tool for the current host:

- T3 Code: `delegate_task`.
- Claude Code: the `Agent` tool.
- Codex: `spawn_agent` with the printed agent as `agent_type` and without the root's history (`fork_turns: "none"`). A finished agent still counts against the limit of open agents until `close_agent`.
- Antigravity: `invoke_subagent` with the printed agent as `TypeName` and `Workspace` left at `inherit`, so the changes land in this checkout.

On Codex and Antigravity, the root records the launch with `holyagent-cli assignment record <id> --agent <agent>`, or with `--failed` if the launch failed.

## Closing and reconciling

Close finished work with `holyagent-cli assignment close <id> --outcome success --from-agent`, which reads the report itself; where it cannot, use `--report-file`. Retyping a report loses evidence.

`--accept` on close states why the work is good. Match goal criteria by their id (such as `c1`) or their text, never by a bare number. Work done for an older revision is closed first and accepted afterward with `holyagent-cli assignment accept --carry-forward`.

After a restart or a compaction, `holyagent-cli reconcile` lists what is recorded as running. Close any Assignment whose agent is gone with `--outcome interrupted`.

## Leases for heavy commands

Run heavy commands through `holyagent-cli lease run`. `--measure` keeps other heavy work away from a measurement, `--card` queues work for the graphics card, and `--uses <name>` is for something shared across sessions, such as a screen, so only one job naming it runs at a time.

`holyagent-cli lease hold` keeps the machine for the project the person put first, between its jobs as well. That project ends the hold with `--end` when all of its work is done, including work not yet in line.

## Council

Council members, which are other models that give a second opinion, exist only when the person turned them on. When they are on, `plan` and `dispatch` list them and `references/council.md` explains how to run them.
