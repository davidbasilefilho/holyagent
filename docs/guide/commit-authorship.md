# Commit authorship

Commits and PR text read as the user wrote them: commits use the configured Git identity, the author is never an agent, and nothing in the text names an agent. The one exception is the committer of a claude.ai cloud session, which stays Claude so that branch commits are Verified (see [Cloud sessions](#cloud-sessions)). The history describes the change, not the process that made it, and the owner is accountable for it. An audit of the predecessor plugin found nearly all of about 397 commits and every observed PR body carrying `Co-Authored-By`, `Claude-Session` and "Generated with" lines, because the harness injects the trailer rule and nothing in the project overrode it. Claude Code requires `holyagent-cli vcs commit` both locally and on the web. The web harness motivates that rule because it defaults to Claude as the author and committer; its extra identity setup changes only the author. Other harnesses use plain Git with the configured owner as author. The PR wrapper and the `commit-msg` hook below apply the same text rules.

## The `vcs` commands

`holyagent-cli vcs` has three commands: `commit`, `pr` and `identity` (for cloud sessions). Everything else a change needs is plain Git and `gh`: branches, pushes, merges, CI (`gh pr checks <n> --watch`).

An earlier design also detected how to commit and then committed through GitHub's API as the credential owner, read the first commit back, and wrapped pushing, branching and CI watching in commands of their own. All of that is gone: it needed a GraphQL endpoint that is blocked in some hosted sessions, signed or unsigned commits depending on the session, and a cache to explain it. Commits are now plain `git commit` with the repository's own identity and hooks, while Intent state is committed by the holyagent commands on its own state branch.

## What `vcs commit` does

```text
holyagent-cli vcs commit -m <headline> [-m <body>] -- <paths…>
```

- Refuses exactly the agent's identity with `AgentIdentity`: the email `noreply@anthropic.com` (Claude Code) or `noreply@openai.com` (Codex), or the name `Claude`, `Claude Code` or `Codex` in any letter case. A person whose name only contains one of them (`Claude Dupont`, `Codex Dupont`) passes, and so does another `openai.com` or `anthropic.com` address. Set the user's own with `git config user.name <name>` and `git config user.email <email>` in the repository. In a claude.ai cloud session it checks the author instead (below).
- Stages exactly the named paths and, in the `branch` and `local` state modes (a project that chose none is in `local`), refuses any path under `.holyagent/` except `config.json`, the project's settings, which may be named in every mode and is added even where `local` excludes the folder: Intent state is committed on the state branch by the holyagent commands, or by nothing, never on a work branch. In the `work` mode it stages the changed state files (`.holyagent/local/` excepted, which git ignores) with the named paths. If something else is already staged the command refuses (`StagedOutsideScope`), and with nothing changed it refuses (`NothingToCommit`).
- Cleans and checks the message (below), then runs `git commit`, so the repository's own hooks run, a `commit-msg` hook included.

`holyagent-cli vcs pr --base <b> --title <t> [--body-file <f>] [--update <n>]` opens a ready-for-review PR from the current branch, or updates one with `--update <n>`, through the REST API of `gh`; the body comes from a file inside the project that git does not ignore (at most 256 KiB, never under `.git`).

## Cloud sessions

A claude.ai cloud session (`CLAUDE_CODE_REMOTE=true`) configures git with `user.name` Claude, `user.email` `noreply@anthropic.com` and an SSH signature that GitHub verifies for that committer. Probed in October 2026: a commit with the user as author and Claude as committer showed as Verified, while the user as both author and committer was `unknown_key`. So the committer stays Claude, and only the author is set to the user:

1. The session-start hook adds the steps to the context, in a cloud session only. Locally nothing about them is in the context or the root rules.
2. The root calls the GitHub connector's `get_me` (`mcp__github__get_me`) and runs `holyagent-cli vcs identity --name <name> --email <id>+<login>@users.noreply.github.com`, with the name from `get_me` (the login when it has none) and the noreply address built from its id and login, since `get_me` returns no email.
3. `vcs identity` writes `author.name` and `author.email` to the clone's local git config (`.git/config`, shared by its worktrees), which git uses for the author without touching the committer. No value goes into a file of the repository, so the user's name and address are never committed or tracked. It refuses the agent's identity (see above), an email that is not an address, and a name with angle brackets or control characters.
4. `vcs commit` in a cloud session requires an author that git resolves (`GIT_AUTHOR_*`, else `author.*`, else `user.*`) and that is not the agent's identity, and leaves the committer alone. A missing or agent author is refused with `CloudAuthor` (exit 3), whose hint names the `get_me` and `vcs identity` steps. Outside a cloud session the check on `user.name` and `user.email` above is unchanged.

The no-attribution rule covers the author and the commit text; the Claude committer of a cloud session is its documented exception. The `commit-msg` hook, the message cleaning and the committer's signature are unaffected.

## Message cleaning and refusal

`vcs commit`, the title and body of `vcs pr`, and the `commit-msg` hook first remove:

- `Claude-Session:` trailers and claude.ai links,
- the "Generated with … Claude Code" footer line, and Codex's `Generated with [Codex](https://openai.com/codex/).` line when it stands alone,
- `Co-authored-by:` trailers that name the agent (the name `Claude`, `Claude Code` or `Codex`, an `anthropic.com` address, or exactly `noreply@openai.com`); human co-authors stay, an `openai.com` colleague included.

Codex's forms come from its git attribution extension (`codex-rs/ext/git-attribution/src/world_state.rs` in [openai/codex](https://github.com/openai/codex)), which a user turns on in Codex's settings (off by default) and which tells the model to end a commit message with `Co-authored-by: Codex <noreply@openai.com>` and to put `Generated with [Codex](https://openai.com/codex/).` in a PR body. Codex adds no committer or author identity of its own, so the author check above covers a `git config` that names Codex and the trailers cover the text. `vcs identity` is for claude.ai cloud sessions and stays unavailable under Codex.

If the cleaned text still contains one of these phrases as whole words, case-insensitively, the command refuses with `MessageRefused` (exit 3): `the user`, `user asked`, `as requested`, `the assistant`, `this session`, `subagent`, `Claude Code`, `Claude Opus`, `Claude Sonnet`, `Claude Haiku`, `Claude Fable`. A project whose domain uses a phrase legitimately lists it in `.holyagent/config.json`:

```json
{ "vcs": { "allowWords": ["subagent"] } }
```

The `vcs` section is one of the settings that the project's `.holyagent/config.json` and the user-level `~/.holyagent/config.json` share, with the project's winning; a list such as `allowWords` in the project replaces the user's whole list ([pi/configuration.md](../pi/configuration.md#the-user-level-config)). An unknown key anywhere in either file is an error that names the key and the file (an old `api` key is still read and ignored). Reword rather than allow when the phrase talks about the process; the rule exists so the history says what changed and why.

## The `commit-msg` hook

`scripts/holyagent.js hook commit-msg <message-file>` runs the same cleaning and check on the message file git passes to a `commit-msg` hook. It rewrites the file without the attribution lines and exits 3 on a refused message, which stops the commit, so a commit made with plain `git commit` (by the user or by an agent in another harness) gets the same text rule. Git's own comment lines (`core.commentString` or `core.commentChar`, `#` by default) are left alone and not checked for phrases, and so is everything after the exact scissors line (`<comment> ------------------------ >8 ------------------------`) that `git commit -v` adds before the staged diff. Attribution lines are removed from there too, since a message made by hand keeps everything below such a line. A comment string that comes only from a `-c` on the command line is ignored; the repository's files decide.

Install it in any repository as `.git/hooks/commit-msg`:

```sh
#!/bin/sh
exec bun --no-env-file "--config=/path/to/holyagent/scripts/empty-bunfig.toml" "/path/to/holyagent/scripts/holyagent.js" hook commit-msg "$1"
```

(`chmod +x` it; `/path/to/holyagent/scripts` is the plugin's `scripts` folder, `${CLAUDE_PLUGIN_ROOT}/scripts` inside a Claude Code session. Git for Windows runs this `sh` file too.) This repository invokes the same command in [hk.pkl](../../hk.pkl), passing the message path as a separate argument. See [development.md](../maintain/development.md#git-hooks) for installation.

## Raw git commits

A raw `git commit` still runs: the Claude Code rule that commits go through `holyagent-cli vcs commit` is instruction text, delivered by the hooks in [hooks.md](hooks.md) and chosen over a guard in [decisions.md](../reference/decisions.md). Its message gets the `commit-msg` hook above where that is installed.

## Settings that `holyagent setup` writes

`attribution.commit` and `attribution.pr` as empty strings and `attribution.sessionUrl` as `false`, in your user settings (see [usage.md](usage.md#user-settings)). They stop Claude Code adding its trailer, its PR line and the session link. Claude Code's built-in commit and PR instructions stay in force, and the empty `attribution` keys already keep their trailer and PR line out; setup writes `includeGitInstructions: false` only when you pass `--git-instructions apply` ([usage.md](usage.md#opinionated-by-design) says where the root's rules govern instead). The `attribution` keys apply to commits made by Claude Code itself; `vcs commit` and the hook clean the text either way.

## What the plugin cannot remove

Observed in Claude Code on the web sessions (October 2026): `PATCH /pulls` works, but the session's proxy re-appends `_Generated by [Claude Code](https://claude.ai/code)_` to PR bodies, and the same appears to apply to comment writes. The proxy runs outside the project, so neither the settings above nor the message cleaning reach it.
