---
name: setup
description: Use when the user asks to finish, repair or review HolyAgent's setup for the Antigravity CLI (for example the root instructions are missing from a session or from a T3 Code thread), or to undo it. Previews and applies `holyagent setup agy`.
---

Run HolyAgent's Antigravity CLI setup with the installed `holyagent` command. It writes the HolyAgent plugin into the Antigravity configuration folder and records what it wrote. It never installs `agy`, never touches the account, the permissions or another plugin, and never changes a running session.

1. Preview first, always: `holyagent setup agy --dry-run`. It writes nothing. Show the report as printed. A line starting with `+` is a change setup would make, `=` is already in place, `~` is kept or needs the user, `-` is removed and `!` is a failed step.
2. T3 Code gives each Antigravity account a folder of its own, which the plugin in `~/.gemini` does not reach. When the preview says such a folder exists without the plugin, ask the user whether to install it there too, and pass `--t3-code true` only when they choose it.
3. Apply when the user asked to set up or repair HolyAgent, or authorizes the preview: run the same command without `--dry-run`.
4. Report in one or two lines what changed and say that a new conversation is needed: the plugin does not change one that is already open. In a terminal, `agy --agent holyagent` starts with the root's own instructions; any other conversation is told to read them first.
5. If `holyagent` is not on PATH, tell the user to install the HolyAgent package from its install guide instead of running another copy.

T3 Code's own settings: when a report the user asked for ends with a `~ t3 settings:` line, run `holyagent setup t3-code`, which lists the settings and writes nothing. Ask which ones to write with `ask_question`, several at once, with none chosen for them and with `cleanup` described by what it deletes. Then run it with `--settings <name>,<name>`; when they want none, say that nothing was written. `--undo` takes them back. In a repair the user did not ask for, leave the line alone.

State that setup is complete only from the output of `holyagent doctor` run in this session. To undo, run `holyagent settings set agy.enable false` when the user asks: it removes the files setup recorded while they are unchanged and names each one it keeps.
