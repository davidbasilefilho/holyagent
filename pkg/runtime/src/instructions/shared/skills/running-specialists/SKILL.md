---
name: running-specialists
description: "@catalog"
---

# Running specialists

Run `holyagent-cli help <command>` to see the flags for any command.

## Scoping work

The size of a piece decides what it costs, because more than half of what a specialist uses goes to reading what is new to it. In one observed case, a piece that touched six programs at once read about 330,000 tokens before most of its edits and had its conversation compacted twice. Divide a large piece into smaller ones by what each has to read, with nothing of the work left out. Work whose reading the root has already done stays with the root or goes over with what that reading found.

## Dispatching and model tiers

`holyagent-cli assignment dispatch` creates and starts an Assignment in one step. Several can go in one call by repeating `--id` or passing `--file` with a JSON list.

`--role-task <Role.task>` decides which agent and model do the work; `--role` is only a name to show. Lookup, mapping, mechanical work, operations, validation, and requirement checks run on light, security review runs on heavy, and the rest runs on default. For writing code, `--decides <text>` names what the specialist has to judge for itself and keeps the work on default; without it, the brief counts as settled and the work runs on light.

Going lower than what dispatch chose needs no reason. Going higher needs a reason recorded with `holyagent-cli assignment raise`: that a light attempt fell short is a valid reason, and caution is not.

`--minutes <n>` gives the work a time aim. The brief shows that aim, and closing shows how long the work took beside it so the next aim is better. Work far past its aim is a sign to look at how the work is done, not to hurry it.

## Paths, tools, and capacity

Writers running at the same time need paths that do not overlap via `--ownership-path`. Work outside the repository uses `--operational-path`. On Pi, `--screen` gives a specialist the tools for a screen or a browser.

How many writers may run is worked out from processor and memory at that moment. When there is no room, dispatch ends with exit code 3 and the Assignment stays Ready for later. Reviews are never held back.

## Launching specialists

Pass what dispatch prints to the specialist unchanged.

- In T3 Code, pass it to `delegate_task`.
- In Claude Code, pass it to the `Agent` tool.
- In Codex, pass it to `spawn_agent` with the printed agent as `agent_type` and without the root's history (`fork_turns: "none"`). A finished agent counts against the limit of open ones until `close_agent`.
- In Antigravity, pass it to `invoke_subagent` with the printed agent as `TypeName` and `Workspace` left at `inherit`, so the changes land in this checkout.

On Codex and Antigravity, the root records the launch with `holyagent-cli assignment record <id> --agent <agent>`. A launch that failed is recorded with `--failed`.

## Closing, accepting, and reconciling

Close finished work with `holyagent-cli assignment close <id> --outcome success --from-agent`, which reads the report itself. Where it cannot, use `--report-file`; typing a report again loses evidence.

`--accept` on close says why the work is good. Match goal criteria by their id (such as `c1`) or their text, never by a bare number. Close work done for an older revision first and accept it after with `holyagent-cli assignment accept --carry-forward`.

After a restart or a compaction, `holyagent-cli reconcile` lists what is recorded as running. Close any Assignment whose agent is gone with `--outcome interrupted`.

## Heavy commands

Run heavy commands through `holyagent-cli lease run`. Use `--measure` to keep other heavy work away from a measurement and `--card` to queue work for the graphics card.

## Council members

Council members, which are other models that give a second opinion, exist only when the person turned them on. When they are on, `plan` and `dispatch` list them, and `references/council.md` says how to run them.
