---
name: setup
description: Configure, inspect, repair, or undo HolyAgent's settings for Claude Code. Open this skill when setting up, changing, checking, or turning off the HolyAgent integration locally or in a claude.ai cloud session.
argument-hint: "[--scope user|project|local] [--undo] [--dry-run] [--subagent-cache-ttl 1h|5m] [--git-instructions apply|keep] [--compaction apply|keep] [--history-days <days>] [--keep-effort] [--skip-ctx7] [--cloud] [--telemetry true|false] [--telemetry-remote create|<url>|none] [--telemetry-autosync true|false] [--channel latest|next|dev|<version>]"
allowed-tools: Bash(bun --no-env-file --config=*empty-bunfig.toml* *holyagent.js* setup*), Bash(bun --no-env-file --config=*empty-bunfig.toml* *holyagent.js* doctor*)
---

# HolyAgent setup

The aim is for HolyAgent's settings for Claude Code to match what the person wants, without overwriting anything they chose or asking anything the machine already answers. This skill does not install or update the plugin.

## Running setup

Every action runs through the launcher that ships with the plugin, with both paths quoted:

```
bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" setup $ARGUMENTS
```

The same launcher has `doctor` and `settings`. `setup status` only reads and lists open questions, what was detected, and the flag for each choice. Open questions wait until the person's own request is done, and all answers go into one run. An omitted flag leaves its setting as it is.

A repair needs no preview and always takes `--keep-effort` so the effort the person chose for the main agent stays. Setup counts as done only when `holyagent doctor` says so in this session, and `doctor --fix` repairs problems. New settings take effect in the next session.

## Reports and options

Report lines begin with `+` (added), `=` (in place), `-` (skipped or removed), `~` (kept, or needs the person), and `!` (failed). One failure does not stop the rest. On a computer a failure gives exit code 1; in the cloud the exit code is always 0, so `!` lines tell when something failed.

`--dry-run` and `--scope user|project|local` are available, and `--undo` takes back only what setup wrote and nobody changed since. `--telemetry-remote create` creates a new repository and fails when it exists. `--git-instructions apply|keep` is used only when the person asks for it. With `--scope project`, `--compaction apply|keep` changes when Claude Code shortens the conversation for everyone on the repository: the person decides, `keep` is recommended, and only the person can type `/autocompact auto all`.

After a `~ t3 settings:` line, `setup t3-code` lists T3 Code settings without writing, and `--settings <name>,<name>` writes those the person chose. One of those settings, `cleanup`, deletes things, so the question says what it deletes. `holyagent settings set claude.enable false --user-answer "<their words>"` turns the integration off, and `true` turns it on.

## Cloud sessions

In a claude.ai cloud session, settings are read only at the start, so setup runs as root from the environment's setup script with this exact line:

```
{{CLOUD_SETUP_COMMAND}}
```

It runs from `~` so repository files cannot influence what runs as root, and ends in `|| true` so a failed setup does not stop the session. Answers given inside a cloud session vanish with it. To last, they go as flags inside the parentheses of that line: `--telemetry`, `--telemetry-remote <url>` (never `create`), `--telemetry-autosync`, and `--channel`. A telemetry repository needs push access from the container, which setup does not give.

For another release channel, the line uses `holyagent@<channel>` and `--channel <channel>`, and the channel is asked only in the cloud. With `get_environment` and `update_environment`, only HolyAgent's line is changed and the whole script is sent for the person to approve on the card; without them, the person gets the exact line to paste.
