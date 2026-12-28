---
name: setup
description: Configure, repair, review, undo, or disable HolyAgent's Claude Code settings locally or in cloud environments, asking only what the person alone can decide. Open when session start flags incomplete setup, open setup questions, or a failed cloud run, or when asked to review, undo, or turn off settings.
argument-hint: "[--scope user|project|local] [--undo] [--dry-run] [--subagent-cache-ttl 1h|5m] [--git-instructions apply|keep] [--compaction apply|keep] [--history-days <days>] [--keep-effort] [--skip-ctx7] [--cloud] [--telemetry true|false] [--telemetry-remote create|<url>|none] [--telemetry-autosync true|false] [--channel latest|next|dev|<version>]"
allowed-tools: Bash(bun --no-env-file --config=*empty-bunfig.toml* *holyagent.js* setup*), Bash(bun --no-env-file --config=*empty-bunfig.toml* *holyagent.js* doctor*)
---

# Setup (Claude Code)

Bring HolyAgent's Claude Code settings to what the person wants without overwriting their choices or asking questions the environment already answered.

Run every setup action through the plugin's bundled launcher with both paths quoted:

`bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" setup $ARGUMENTS`

Use only that launcher's `setup`, `doctor`, and `settings` commands here; this skill never installs or updates the plugin.

## Repairing and answering open questions

- Repair missing items directly without a preview, always passing `--keep-effort` so the run does not overwrite the root effort level the person chose.
- Run `setup status` (read-only) to see only the questions still unanswered, along with what was already detected and the flag for each choice. Hold those questions until the person's current request is finished, then apply all answers in one run; any omitted flag leaves that setting untouched.
- Pass `--telemetry-remote create` only when creating a new repository—it fails if the repository already exists.
- `--undo` removes only what setup wrote and nobody modified afterward; `--dry-run` and `--scope user|project|local` are available when needed.

## Reading results and confirming completion

Report lines are prefixed `+` added, `=` in place, `-` skipped or removed, `~` kept or needing the person, and `!` failed. One failure does not stop the remaining steps. Local runs exit `1` on a failure, whereas cloud runs exit `0`—always read the `!` lines rather than trusting the exit code.

Only running `holyagent doctor` in the current session confirms setup is complete (`doctor --fix` repairs missing pieces). Updated settings load in the next session or after a restart, not immediately.

## Choices that stay with the person

- When output includes `~ t3 settings:`, run `setup t3-code` (read-only) to inspect T3 Code settings, then write only what the person selects via `--settings <name>,<name>`. Because `cleanup` deletes things, state clearly what it removes before asking.
- With `--scope project`, `--compaction apply|keep` changes when Claude Code compacts for every collaborator on the repository—let the person decide and recommend `keep`. Only the person can type `/autocompact auto all`.
- Pass `--git-instructions apply|keep` only when the person asks.
- Turn the integration off with `holyagent settings set claude.enable false --user-answer "<their words>"`, and back on with `true`.

## Cloud environments

A `claude.ai` session reads settings only when it starts, so setup runs from the environment's setup script as root:

`{{CLOUD_SETUP_COMMAND}}`

For another release channel, use `holyagent@<channel>` with `--channel <channel>` (the release channel is asked only in the cloud). Running from `~` keeps repository files from influencing what executes as root, and `|| true` prevents a failed setup from blocking the session.

Because container-local answers vanish when the session ends, persist them as flags inside the parentheses of that line: `--telemetry`, `--telemetry-remote <url>` (never `create`), `--telemetry-autosync`, and `--channel`. Note that a telemetry remote requires push access from the container, which setup does not grant.

When `get_environment` and `update_environment` are available, change only HolyAgent's line while sending the complete script so the person approves it on the confirmation card; otherwise give the person the exact line to paste.
