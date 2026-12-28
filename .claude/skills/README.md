# Repository skills

Repository-specific skills live here, and `.agents/skills` is a relative symlink to this directory so every harness that looks there reads the same files. HolyAgent's packaged skills live in its integrations, not here.

`bun-prefs`, `bun-stack-prefs`, and `upgrade-deps` originated as Markdown snapshots from
[davidbasilefilho/skills](https://github.com/davidbasilefilho/skills/tree/a3bde928dc2af52e5282f7f556158f8dbacd2e90/skills)
(commit `a3bde928dc2af52e5282f7f556158f8dbacd2e90`, Apache-2.0; see the repository's `LICENSE`),
with only each bundle's `SKILL.md` and reference files included (no executable helpers or symlinks).
They have since been edited here to state each rule's purpose, remove duplicated or dead references,
and match repository writing guidelines. Review changed files against upstream before refreshing.

`blood` comes with the Blood compiler of `mise.toml`, unchanged ([anomalyco/blood](https://github.com/anomalyco/blood),
license in its folder). `mise run skill:blood` copies it again after an upgrade.

In this repository, `AGENTS.md`, authorized task scope, and the release/validation rules take
precedence over these skills: use `mise run deps:update` instead of `upgrade-deps`,
`mise run bump:patch`/`bump:minor` instead of `version:sync`, `*` instead of `workspace:*` for
sibling packages, and Bun's built-in `bun check`, `bun lint`, and `bun fmt` instead of `tsrs`,
standalone `oxlint`, and `oxfmt`. Installing or reading these files grants no authorization for
releases, deployments, settings changes, new downloads, or self-updates.

Git checks out the `.agents/skills` symlink directly on macOS and Linux filesystems that support
symlinks. On Windows, enable Developer Mode (or use an account permitted to create symbolic links)
and clone with `git clone -c core.symlinks=true <url>`; with `core.symlinks=false`, Git writes a
text file instead of a directory, leaving `.claude/skills` as the canonical path. See
[Git's core.symlinks documentation](https://git-scm.com/docs/git-config#Documentation/git-config.txt-coresymlinks).
