---
name: setup
description: Use when the user asks to finish, repair or review HolyAgent's Codex setup for a profile (for example the root instructions are missing from a session), or to undo HolyAgent's Codex settings. Previews and applies `holyagent setup codex` for the selected Codex profile, and tells the user what to remove for an undo.
---

Run HolyAgent's native Codex setup with the installed `holyagent` command. It prepares the selected Codex profile and installs the HolyAgent plugin; it never installs Codex, never touches credentials, sandbox or approvals, and never changes a running session.

The profile is `--codex-home <absolute path>` when the user chose one, otherwise `CODEX_HOME`, otherwise `~/.codex`. Pass the same `--codex-home` to every command below.

1. Preview first, always: `holyagent setup codex --non-interactive --dry-run`. It writes nothing. Show the report as printed. A line starting with `+` is a change setup would make, `=` is already in place, `~` is kept or needs the user, and `!` is a failed step.
2. Apply when the user asked to set up or repair HolyAgent, or authorizes the preview: run the same command without `--dry-run`. Add `--force` only when the user explicitly chooses to replace a conflicting `AGENTS.md` (the original is saved as a recovery backup) or to repair verified legacy HolyAgent delegation keys. Without it, setup keeps the user's existing instructions and settings and fails on an ambiguous `AGENTS.md` without writing.
3. Report in one or two lines what changed and say that Codex must be restarted on this profile: registration cannot activate a running session. Do not claim activation from the report; it is proven only when a new Codex process lists the HolyAgent plugin and startup note. A `!` line is a failed step: name it and stop.
4. If `holyagent` is not on PATH, tell the user to install the HolyAgent package from its install guide instead of running another copy. In a managed Codex Cloud task, setup belongs to the environment's Install script, either the pinned one-line `holyagent setup codex --cloud --non-interactive` or the installer, both in the managed Codex Cloud guide: report that and run nothing here.

To review settings, run step 1 and explain the report; apply nothing. To undo, know that setup has no undo command for Codex. It records the files it wrote in `holyagent/setup-v1.json` under the profile and keeps replaced files in `holyagent/setup-backups`. Tell the user what to remove, and remove it only when asked: the `holyagent` plugin and its `holyagent-local` marketplace through Codex's own plugin commands (`codex plugin --help`), and the block between `<!-- holyagent:managed-root:start -->` and `<!-- holyagent:managed-root:end -->` in the profile's `AGENTS.md`, and the `HOLYAGENT_HOST = "codex"` line setup added under `[shell_environment_policy.set]` in the profile's `config.toml` (and the table's header only when no other key is left under it). Leave every other setting as it is.
