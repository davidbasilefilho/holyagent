---
name: orchestration
description: "@catalog"
---

# Orchestration

`holyagent-cli help <command>` prints exact flags; what matters here is why the orchestration flow works the way it does and where agents typically go wrong.

## Dispatching without ceremony or collisions

A single new Assignment needs no prior `assignment create` or `plan`—`holyagent-cli assignment dispatch` creates and starts it in one step. When launching several at once, repeat `--id` or pass `--file` (a JSON array of ids or drafts) so they dispatch cleanly in order.

Two flags are easy to confuse: `--role-task <Role.task>` (or a unique bare task name such as `implementation`) is what actually routes the work, whereas `--role` is only a display label. Writers must declare non-overlapping `--ownership-path` values (or `--operational-path` outside `.git` and `.holyagent`) so parallel writers never collide in the same worktree. On Pi, pass `--screen` when a specialist needs screen or browser tools.

Ten base specialists exist across `reader`, `writer`, `visual`, and `inspector`, with no `light` version for `visual` or `inspector`. The role picks the version, putting lookup, mapping, mechanical, operations, validation, and audit work on `light`, `Reviewer.security` on `heavy`, and the rest on `default`. For `Worker.implementation`, pass `--decides <text>` (or `decides` in a file of drafts) to name what the specialist must judge for itself; that text reaches its brief and the work runs on `default`. Omit it, and the brief is taken as settled, so the work runs on `light`, recorded as `Worker.mechanical`. Going lower than the dispatched version needs no note. Going higher needs a reason recorded with `holyagent-cli assignment raise`; caution alone is not one, while a `light` attempt that fell short is.

`dispatch` writes the brief to a file outside stdout (on `agy`, specialists read it with `holyagent-cli assignment brief <id>`). Record every specialist launch with `holyagent-cli assignment record` (or `--failed`), and record direct root work with `holyagent-cli assignment start`, so active state never drifts from what is actually running. Outside T3 Code: on Codex, launch with `spawn_agent` using the printed agent as `agent_type` and without root history (`fork_turns: "none"` where available), wait with `wait_agent`, redirect with `send_input` or `followup_task`, and stop with `close_agent` (or `interrupt_agent`)—remembering that a finished agent still counts against the open-agent limit until closed; on `agy`, launch with `invoke_subagent` using the printed agent as `TypeName`, the prompt as `Prompt`, a short title as `Role`, and `Workspace` left at `inherit` so edits land in this checkout, and list or stop with `manage_subagents`.

## Closing and accepting cleanly

Close finished Assignments with `holyagent-cli assignment close`, passing `--from-agent` (Claude Code and `agy`) or `--report-file` rather than retyping a specialist's report—retyping introduces drift and loses evidence. On Claude Code and Pi, `holyagent-cli assignment reports <journal.jsonl>` extracts workflow reports into files. Batch `close` calls when several finish together and end with `holyagent-cli status`.

Two acceptance rules catch agents off guard: `--accept` matches served goal criteria by `cN` or text (bare numbers never match goal criteria), and carrying forward work from an older revision cannot happen inside `close --accept`—close without `--accept` first, then run `holyagent-cli assignment accept --carry-forward`.

## Keeping the machine responsive

Writer concurrency is computed live at dispatch from CPU and free memory (`HOLYAGENT_WRITER_BUDGET` overrides it). If a dispatch hits the ceiling, it exits `3` and leaves the Assignment `Ready` rather than overloading the machine; at least one writer is always allowed when none is running, and reviews are never held back.

Run heavy local commands through `holyagent-cli lease run -- <command>` so concurrent sessions take turns instead of thrashing the person's machine (`--card` queues a GPU job outside CPU slots, `--measure` isolates timing from other heavy work, and `--first` avoids lowered CPU priority). Use `lease reserve` to hold a slot ahead of time and `lease order` when the person sets the order.

## Permanent project limits

Never write a permanent rule into `AGENTS.md` (or the host's equivalent) silently—confirm with the person first, and only in a repository they control.

## Specialized modes

- Inline multi-agent workflow scripts: [references/workflow-scripts.md](references/workflow-scripts.md)
- Council runs (only when `plan` or `dispatch` lists `council` members): [references/council.md](references/council.md)
