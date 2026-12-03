# Vendored preferences

`bun-prefs`, `bun-stack-prefs` and `upgrade-deps` are unmodified Markdown snapshots from
[davidbasilefilho/skills](https://github.com/davidbasilefilho/skills/tree/a3bde928dc2af52e5282f7f556158f8dbacd2e90/skills)
(commit `a3bde928dc2af52e5282f7f556158f8dbacd2e90`, Apache-2.0; see the repository's LICENSE).
Only the selected bundles' `SKILL.md` and reference files are vendored. There are no executable helpers
or symlinks. Review every changed file and pin the new source revision before refreshing.

HolyAgent's AGENTS.md, authorized task scope and release/validation rules still apply. The snapshots
are reference material; installing them does not authorize releases, deployments, settings changes,
new downloads or self-updates. HolyAgent's dependency updater remains the authoritative refresh path.

## Repository skills

Keep checkout-specific skills here. `.agents/skills` is a relative symlink to this directory.
HolyAgent’s packaged skills live in the integrations, not in this directory.

Git checks out this link normally on macOS and Linux filesystems that support symlinks.
On Windows, enable Developer Mode (or use an account allowed to create symbolic links) and
clone with `git clone -c core.symlinks=true <url>`. With `core.symlinks=false`, Git writes the
target as a text file, not a directory; `.claude/skills` remains the canonical directory.
See [Git's core.symlinks documentation](https://git-scm.com/docs/git-config#Documentation/git-config.txt-coresymlinks).
