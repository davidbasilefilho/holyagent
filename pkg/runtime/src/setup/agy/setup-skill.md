---
name: setup
description: Finish, repair, review, or undo HolyAgent setup for the Antigravity CLI (`agy`). Open this skill when setup needs attention, for example when the root instructions are missing from a session or a T3 Code thread.
---

# Antigravity CLI setup

`holyagent setup agy` writes the HolyAgent plugin into Antigravity's configuration folder and records what it wrote. It does not install `agy`, touch the account, permissions, or other plugins, or change a running session. If `holyagent` is not on the PATH, tell the person to install the package from its install guide and run no other copy.

## Preview and apply

Start with `--dry-run`: it writes nothing and shows what would change. Lines begin with `+` (a change), `=` (in place), `~` (kept or needs the person), `-` (removed), and `!` (failed). When the person asked for setup or a repair, run the same command without `--dry-run`, then reply in a line or two with what changed and that it holds from the next conversation. In a terminal, `agy --agent holyagent` starts with the root agent's instructions; any other conversation must be told to read them first. Setup counts as done only when `holyagent doctor` says so in this session.

## T3 Code

T3 Code gives each Antigravity account its own folder, which the plugin in `~/.gemini` does not reach. If the preview shows one without the plugin, ask the person; `--t3-code true` writes it there too.

When a report the person asked for has a `~ t3 settings:` line, `holyagent setup t3-code` lists T3 Code settings without writing anything, `--settings <name>,<name>` writes those the person chooses, and `--undo` reverses them. Choose none for them, and describe `cleanup` by what it deletes. Leave `~ t3 settings:` alone in a repair the person did not ask for.

## Undo

When the person asks to undo setup, `holyagent settings set agy.enable false` removes files that setup recorded and nobody changed, and names each one kept.
