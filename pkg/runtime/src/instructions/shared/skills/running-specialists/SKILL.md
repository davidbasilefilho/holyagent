---
name: running-specialists
description: "@catalog"
---

# Running specialists

Run `holyagent-cli help <command>` to see the flags for any command.

## Scoping work

The size of a piece of work decides what it costs, because more than half of what a specialist uses goes to reading what is new to it. In one observed piece that touched six programs at once, the specialist read about 330,000 tokens before most of its edits and had its conversation compacted twice. Divide a large piece into smaller ones by what each needs to read, without leaving any of the work out. When the root has already done the reading, either keep that work with the root or pass along what the reading found.

## Dispatching Assignments

`holyagent-cli assignment dispatch` creates and starts an Assignment in one step. Several Assignments can go in one call by repeating `--id` or passing a JSON list with `--file`. Writers running at the same time need paths that do not overlap, set with `--ownership-path`; work outside the repository uses `--operational-path`. On Pi, `--screen` gives a specialist the tools for a screen or a browser.

How many writers may run at once is worked out from processor and memory at that moment. When there is no room, dispatch ends with exit code 3 and the Assignment stays Ready for later. Reviews are never held back.

## Model tiers

`--role-task <Role.task>` decides which agent and model does the work; `--role` is only a name to show. There are two tiers: default is the cheaper model and heavy is the stronger one. Lookup, mapping, research, mechanical work, operations, validation, and requirement checks run on default. Tracing, code with something left to decide, debugging, visual work, and every other review run on heavy. For writing code, `--decides <text>` names what the specialist has to judge for itself and puts the work on heavy; without it, the brief counts as settled and the work runs on default.

Going lower than what dispatch chose needs no reason. Going higher needs a reason recorded with `holyagent-cli assignment raise`. That a default attempt fell short is a valid reason; caution is not.

## Time aims

Every piece of work gets a time aim by itself from how long finished work of the same role task took, and dispatch prints where the number came from. With too little past work, there is no aim. `--minutes <n>` puts another number in its place. The brief states the aim, and closing shows how long the work took beside it. Work far past its aim is a sign to look at how it is being done, not to hurry it.

## Launching specialists

Pass what dispatch prints to the specialist unchanged:

- In T3 Code, pass it to `delegate_task`.
- In Claude Code, pass it to the `Agent` tool.
- In Codex, pass it to `spawn_agent` with the printed agent as `agent_type` and without the root's history (`fork_turns: "none"`). A finished agent counts against the limit of open agents until `close_agent` is called.
- In Antigravity, pass it to `invoke_subagent` with the printed agent as `TypeName` and `Workspace` left at `inherit`, so the changes land in this checkout.

On Codex and Antigravity, record the launch with `holyagent-cli assignment record <id> --agent <agent>`, or with `--failed` if the launch failed.

## Closing and reconciling

Close finished work with `holyagent-cli assignment close <id> --outcome success --from-agent`, which reads the report itself. Where it cannot, use `--report-file`. Retyping a report loses evidence.

Use `--accept` on close to say why the work is good. Match goal criteria by their id (`c1`) or their text, never by a bare number. Close work done for an older revision first and accept it afterward with `holyagent-cli assignment accept --carry-forward`.

After a restart or a compaction, `holyagent-cli reconcile` lists what is recorded as running. Close any Assignment whose agent is gone with `--outcome interrupted`.

## Machine leases

Run heavy commands through `holyagent-cli lease run`. Use `--measure` to keep other heavy work away from a measurement, `--card` to queue work for the graphics card, and `--uses <name>` for something sessions share, such as a screen, so only one job naming it runs at a time.

`holyagent-cli lease hold` keeps the machine for the project the person put first, between its jobs too. That project ends the hold with `--end` when all of its work is done, including work that is not queued yet.

## Council members

Council members are other models that give a second opinion. They exist only when the person turned them on; then `plan` and `dispatch` list them, and `references/council.md` says how to run them.
