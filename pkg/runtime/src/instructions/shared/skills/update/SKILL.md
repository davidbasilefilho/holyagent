---
name: update
description: "@catalog"
---

# Update HolyAgent

A running session keeps the version of HolyAgent it started with until a new session begins or the host restarts it (in cloud sessions, starting a new session is the update). Never act on a newer-version notice on your own—an update can disturb other open sessions, so tell the person and update only when they ask. Updating or closing sessions before saving open work loses unpushed changes and followed pull requests, so preservation always comes first.

## Check, then save every open session

Start with `holyagent doctor` to see what is installed, behind, or misconfigured (`ok`, `FAIL`, `~`; exits `1` on failure). Note that `CLAUDE_CODE_EFFORT_LEVEL` overrides fail without auto-fix, and `--fix` never installs Bun, Pi, Node, or Pi packages.

Discover active and stopped HolyAgent sessions through the host (falling back to the current session and open Intents, and reporting any sessions you could not see). Read stopped sessions' transcripts directly—never wake a stopped session just to ask it for a summary. Before closing sessions for an update, save all their open work: put what belongs to each project (such as unpushed changes and pull requests being followed) into its records, then run `holyagent-cli state sync` in each project that keeps its records on a branch. Put what is about this computer (such as which sessions to reopen and steps still to do on it) into local notes.

## Update only what is enabled

Leave disabled integrations off and keep the person's release channel unchanged.

- Use `holyagent update` (`--version <0.x.y>` for an exact stable version, defaulting to `latest`; `--dry-run` to preview) for npm and Pi installs. It refuses downgrades, Git or local Pi sources, and duplicate Pi registrations.
- Run the exact integration commands `holyagent doctor` reports for active hosts (such as `claude plugin update ...`, `holyagent setup agy`, or `holyagent setup codex`).

## Verify before settling

Re-run `holyagent doctor` to confirm the update succeeded. If any update step fails, settle no session. Keep open any session running a command, waiting on the person, or whose state save failed. Archive or settle the saved sessions (never delete them), and settle the current session last after reporting to the person.
