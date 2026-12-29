---
name: setup
description: Manage HolyAgent's setup for a Codex profile. Open this skill when a Codex profile's setup is to be finished, repaired, reviewed, or undone, for example because the root instructions are missing from a session.
---

# HolyAgent setup for Codex

## Scope and environment

`holyagent setup codex` prepares one Codex profile and installs the HolyAgent plugin there. It does not install Codex, touch credentials, the sandbox, or approvals, or change a running session. Every command takes the same profile: `--codex-home <absolute path>` when the person chose one, else `CODEX_HOME`, else `~/.codex`.

When `holyagent` is not on `PATH`, tell the person to install the package from its install guide and run no other copy. In a Codex Cloud task, run nothing in the task; setup belongs in the environment's Install script (`holyagent setup codex --cloud --non-interactive`, or the installer, as the guide for Codex Cloud says).

## Preview, apply, and root text

`holyagent setup codex --non-interactive --dry-run` comes first; it writes nothing and shows what would change using line prefixes `+` (a change), `=` (in place), `~` (kept, or needs the person), and `!` (failed). To review the settings, explain that report and apply nothing.

When the person asked for setup or a repair, run the same command without `--dry-run`. Use `--force` only when the person chose to replace an `AGENTS.md` that is in the way (the old one is kept as a backup) or to repair old HolyAgent keys; without it, setup keeps what is there and stops without writing on an `AGENTS.md` it cannot place.

HolyAgent's root text goes in the profile's `AGENTS.md`. When that file is a symbolic link (some systems link one file into every agent's folder), setup leaves the link and its file alone and puts the text in `developer_instructions` of the profile's `config.toml`, and Codex reads both. When the person already has text of their own in `developer_instructions`, setup stops without writing even with `--force` and says what to do; keeping their text wins over `--force`.

## T3 Code settings

After a `~ t3 settings:` line in a report the person asked for, `holyagent setup t3-code` lists T3 Code's settings and writes nothing, `--settings <name>,<name>` writes those the person chose, and `--undo` takes them back. Choose none for them, and describe `cleanup` by what it deletes. In a repair the person did not ask for, leave that line alone.

## Verification

Setup counts as done only when `holyagent doctor` says so in this session. Even so, Codex has to be started again on that profile: the report does not prove HolyAgent is active, because that shows only in a new Codex process that lists the plugin and loads HolyAgent's root text, and that new-process check wins as proof that HolyAgent is active.

## Undo

When the person asks to undo setup, `holyagent settings set codex.enable false` removes unchanged files recorded in `holyagent/setup-v1.json`, names the rest, keeps replaced files in `holyagent/setup-backups`, and takes out only the `developer_instructions` line setup wrote in `config.toml`. Tell the person what is left and remove these only when they ask:

- the plugin `holyagent` and its marketplace `holyagent-local` (through `codex plugin`)
- the block between `<!-- holyagent:managed-root:start -->` and `<!-- holyagent:managed-root:end -->` in the profile's `AGENTS.md`
- the line `HOLYAGENT_HOST = "codex"` under `[shell_environment_policy.set]` in its `config.toml`, removing the heading only when nothing else is under it
