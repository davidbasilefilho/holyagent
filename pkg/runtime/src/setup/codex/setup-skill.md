---
name: setup
description: Manage HolyAgent's setup for a Codex profile. Open this skill when a Codex profile's setup is to be finished, repaired, reviewed, or undone, for example because the root instructions are missing from a session.
---

# Codex setup

`holyagent setup codex` prepares one Codex profile and installs the HolyAgent plugin there. It does not install Codex, does not touch credentials, the sandbox, or approvals, and does not change a running session. Use `--codex-home <absolute path>` when the person chose a profile, else `CODEX_HOME`, else `~/.codex`, and pass the same one to every command.

When `holyagent` is not on the PATH, tell the person to install the package from its install guide and run no other copy. In a Codex Cloud task, run nothing because setup belongs in the environment's Install script (`holyagent setup codex --cloud --non-interactive` or the installer, as the Codex Cloud guide says).

## Dry run and apply

`holyagent setup codex --non-interactive --dry-run` comes first; it writes nothing and shows what would change. Lines start with `+` (a change), `=` (in place), `~` (kept, or needs the person), or `!` (failed). For a review, explain that report and apply nothing.

When the person asked for setup or a repair, run the same command without `--dry-run`. Without `--force`, setup keeps what is there and stops without writing on an `AGENTS.md` it cannot place. Use `--force` only when the person chose to replace an `AGENTS.md` in the way (the old one is kept as a backup) or to repair old HolyAgent keys.

Setup counts as done only when `holyagent doctor` says so in this session. The report does not prove that HolyAgent is active; Codex must be started again on that profile so a new Codex process lists the plugin and loads the profile's `AGENTS.md`.

## T3 Code settings

After a `~ t3 settings:` line in a report the person asked for, `holyagent setup t3-code` lists T3 Code settings without writing, `--settings <name>,<name>` writes those the person chose, and `--undo` takes them back. Choose none for them, and describe `cleanup` by what it deletes. Leave that line alone in a repair the person did not ask for.

## Undo

When the person asks to undo setup, `holyagent settings set codex.enable false` removes unchanged files recorded in `holyagent/setup-v1.json`, names the rest, leaves replaced files in `holyagent/setup-backups`, and does not touch `config.toml`. Tell the person what remains and remove these only when they ask:

- The plugin `holyagent` and its marketplace `holyagent-local`, through `codex plugin`.
- The block between `<!-- holyagent:managed-root:start -->` and `<!-- holyagent:managed-root:end -->` in the profile's `AGENTS.md`.
- `HOLYAGENT_HOST = "codex"` under `[shell_environment_policy.set]` in its `config.toml`, with the heading only when nothing else is under it.
