---
name: setup
description: Use as soon as SessionStart reports HolyAgent setup incomplete, or when the user asks to review or undo HolyAgent's Claude Code settings.
argument-hint: "[--scope user|project|local] [--undo] [--dry-run] [--subagent-cache-ttl 1h|5m] [--git-instructions apply|keep] [--skip-ctx7]"
allowed-tools: Bash(bun --no-env-file --config=*empty-bunfig.toml* *holyagent.js* setup*)
---

Run HolyAgent's setup from the plugin already loaded in this session. It does not install or update the plugin.

When SessionStart reported setup incomplete, repair it and go back to the user's task: installing the plugin already opted into the required keys and ctx7, so run setup for what is missing at once, with no `--dry-run`, preview or confirmation. When the user asked to review or undo settings, pass what they asked for (`--undo`, `--dry-run`, `--scope`) and show the report exactly as printed.

1. Run the plugin's own CLI, quoting both paths: `bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" setup $ARGUMENTS`. Run nothing else: it installs the ctx7 CLI when missing and merges the required keys into the settings file of `--scope` (the user settings unless set) without changing a value already set; finished steps print `=` and change nothing. With `--undo` it installs nothing and removes only what setup recorded adding.
2. Ask only the git question, and only when the report has an `includeGitInstructions` line starting with `~` that says it is not answered yet. Use AskUserQuestion once: "Drop Claude Code's built-in git instructions?", with `Apply (recommended)` first and `Keep Claude Code's` second, and this reason: HolyAgent's root carries its own git rules, and Claude Code's add co-author lines and a second set of rules. Then run the same command again with `--git-instructions apply` or `--git-instructions keep`. The answer is recorded, so it is never asked again; a key the user already set is never touched or asked about.
3. For an incomplete setup, report in one or two lines what changed (a `+` or `-` line means a change) and whether the user needs a new session: after a real run that added or removed settings, restart local Claude Code or open a new Claude Code cloud session to load them; none is needed when nothing changed. Do not claim activation from the settings report. A `!` line is a failed step: say which, and still return to the task.

Notes:

- Report lines start with `+` for added, `=` for already in place (with `--undo`, nothing to remove), `-` for skipped (with `--undo`, removed), `~` for kept, for a note or for something the user has to do, and `!` for a failed step; a failed step does not stop the others, and the command exits 1 when any step failed.
- `--scope project` writes `.claude/settings.json` and `--scope local` writes `.claude/settings.local.json`, in the git top-level of the current directory when that is the current directory or above it and holds a `.git` entry (else the current directory itself, with a `~` line saying so), so HolyAgent can be tried in one repository; they refuse a settings file or `.claude` folder that is a symlink. ctx7 is still installed for the user. Pass the same `--scope` to `holyagent doctor`.
- Setup records what it adds and the git answer, per settings file, outside the project. `--undo` removes only recorded keys whose value still equals what setup wrote, and from `permissions.deny` only the entries setup added; this includes values earlier versions recorded for settings setup no longer writes. A changed value or a key with no record stays and is reported with `~`, for the user to remove by hand. It drops objects it leaves empty, clears the record and does not uninstall ctx7.
- Setup no longer installs external Context7 skills or rules. Existing files are left in place. Context7 authentication is managed separately; the CLI check does not verify authentication.
- In a claude.ai cloud session ctx7 is installed like anywhere else, and the settings are merged.
- `holyagent doctor` checks the same things without changing them, and `holyagent doctor --fix` runs the missing steps; an unanswered git question is a note there, not a failure.
