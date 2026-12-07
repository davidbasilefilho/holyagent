# Native Codex

Use this route only for a native Codex process you can start with the selected profile. A managed Codex Cloud task uses the [managed Cloud guide](codex-cloud.md) instead. The OpenAI Codex model inside Pi is not the native Codex harness.

In a terminal, use `holyagent setup` and select Codex, or open `holyagent setup codex`. The review uses the same selected profile for preview and apply. An explicit absolute `--codex-home` takes precedence over the inherited `CODEX_HOME`; when neither is set, setup uses the native user profile `~/.codex` (under the Windows user profile on Windows). It never selects `~/.holyagent/codex` by default.

Follow the [native startup guide](../../packages/integrations/codex/README.md) for compatible CLI prerequisites, absolute `--codex-home` paths and platform-specific launch details. If the user has not named a profile, preview the native choice (`CODEX_HOME` if set, otherwise `~/.codex`):

```sh
holyagent setup codex --non-interactive --dry-run
```

The interactive review lists existing root instructions separately from delegation settings. Keep user text by default and add one marked HolyAgent block when it can be maintained safely. Explicit replacement saves the original `AGENTS.md` and preserves later external edits. Existing delegation is kept unless you explicitly choose a repair of the two verified legacy HolyAgent disable keys. An unverified or unrelated restriction is never changed.

For scripts, ambiguous existing root instructions fail without writes. `--force` (or `-f`) on `holyagent setup codex` explicitly selects replacement of a conflicting `AGENTS.md` with a recovery backup and authorizes the narrowly scoped legacy delegation repair when verified. It never bypasses validation or changes sandbox, approval or credentials. Combine with `--dry-run` to see the proposed changes without writing. If authorized, apply the same command without `--dry-run`. Pass `--codex-home` on both commands if the user chose a different profile. This route does not configure Pi, T3 Code or Claude Code. Preserve the user's existing profile and settings unless the approved plan says otherwise. Do not change credentials, sandbox or approvals.

The same local marketplace lists two more plugins beside `holyagent`, `design` (the web, mobile, desktop and terminal design checklists) and `iteration` (the `hillclimb` loop). They are available, not installed by setup: add one with `codex plugin add design@holyagent-local`. They hold only skills, built from the same GPT-6.2 sources with every mention of the root, specialists, Intents, Assignments and the CLI left out, so they work without HolyAgent's startup note, agents or state. The `hillclimb` copy inside the `holyagent` plugin keeps that orchestration, including recording the criteria and the baseline on the Intent. Install either the standalone plugin or `holyagent`, not both, or each skill is listed twice.

Start a new native Codex process using that profile. Set `CODEX_HOME` before launch if you selected a separate profile. Verify the plugin, startup note and effective delegation separately in the new process. Registration cannot activate an already running session.

An upgrade can move an unchanged, receipt-backed retired marketplace skill to a recovery backup under `holyagent/setup-backups`. The current catalog exposes `babysit` for CI and PR delivery and `hillclimb` for work judged against a baseline over several trials (optimizing, tuning, hardening, reducing a cost or latency, raising a score or pass rate) or when the user asks to iterate, which the startup note routes to for that work only. Setup refuses to move edited or unowned legacy files. Use the exact new package version for the active plugin cache; do not overwrite a different cache stored under the same version. User skill folders are outside this migration.
