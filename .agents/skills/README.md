# Vendored preferences

`bun-prefs`, `bun-stack-prefs` and `upgrade-deps` are unmodified Markdown snapshots from
[davidbasilefilho/skills](https://github.com/davidbasilefilho/skills/tree/a3bde928dc2af52e5282f7f556158f8dbacd2e90/skills)
(commit `a3bde928dc2af52e5282f7f556158f8dbacd2e90`, Apache-2.0; see the repository's LICENSE).
Only the selected bundles' `SKILL.md` and reference files are vendored. There are no executable helpers
or symlinks. Review every changed file and pin the new source revision before refreshing.

HolyAgent's AGENTS.md, authorized task scope and release/validation rules still apply. The snapshots
are reference material; installing them does not authorize releases, deployments, settings changes,
new downloads or self-updates. HolyAgent's dependency updater remains the authoritative refresh path.

## HolyAgent's Codex skills

The build generates HolyAgent's shared skill catalog from the GPT-6.2 instruction family here.
The local Codex marketplace and portable Cloud ZIP embed those same files. Edit the instruction
sources under `packages/runtime/src/instructions/`, not these copies or the bundled payload.
The vendored preferences above are separate repository skills and not part of the HolyAgent
catalog. Codex can discover the generated copies as repository skills without a workspace plugin.
Only the host's native inventory or load evidence establishes discovery in a running task.
