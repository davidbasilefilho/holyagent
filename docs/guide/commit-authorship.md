# Commit authorship

Commits and pull requests go out as yours. You are the author, and nothing in the text names an agent or tells the story of how the change was made. The history says what changed and why, because you are the one who answers for it.

HolyAgent does this with three commands and a Git hook:

```sh
holyagent-cli vcs commit -m <headline> [-m <body>] -- <paths…>
holyagent-cli vcs pr --base <b> --title <t> [--body <text> | --body-file <f>] [--update <n>] [--repo <owner/name>]
holyagent-cli vcs identity --name <name> --email <email>
```

In Claude Code the root always commits with `vcs commit`. Other tools use plain Git with you as the configured author. Branches, pushes, merges and CI (`gh pr checks <n> --watch`) are plain Git and `gh` everywhere. The [`commit-msg` hook](#the-commit-msg-hook) applies the same text rules to commits made with plain Git.

## What `vcs commit` does

1. **It checks who is committing.** It refuses the agent's identity with `AgentIdentity`: the email `noreply@anthropic.com` or `noreply@openai.com`, or the name `Claude`, `Claude Code` or `Codex` in any case. A person called `Claude Dupont` passes, and so does anyone else at those companies. Set your own with `git config user.name <name>` and `git config user.email <email>`.
2. **It stages exactly the paths you name.** If something else is already staged, it refuses with `StagedOutsideScope`. If nothing changed, it refuses with `NothingToCommit`.
3. **It keeps task records in their place.** In `branch` and `local` mode it refuses any path under `.holyagent/` except `config.json`, which you may commit in every mode. In `work` mode it adds the changed records to the commit, apart from `.holyagent/local/`. See [where the records live](usage.md#where-your-task-records-live).
4. **It cleans and checks the message**, as [below](#what-is-removed-and-what-is-refused).
5. **It runs `git commit`**, so your repository's own hooks run too.
6. **It records the commit on the Intent in use.** With none in use the commit still goes through, and the result has an `unrecorded` line that says how to create one. `vcs pr` does the same.

## What `vcs pr` does

It opens a pull request from the current branch, ready for review, or updates one with `--update <n>`. From a fork, `--repo <owner/name>` opens it in the original project. It uses the REST API through `gh`. `--body` takes the text itself. `--body-file` reads it from a file inside the project that Git does not ignore, at most 256 KiB and never under `.git`.

## What is removed and what is refused

`vcs commit`, `vcs pr` and the hook first remove attribution:

- `Claude-Session:` trailers, claude.ai links and Pi session links.
- The "Generated with … Claude Code" line, and the matching lines for Codex and Pi when they stand alone.
- `Co-authored-by:` trailers that name an agent. Your human co-authors stay, colleagues at `openai.com` included.

Then they look for phrases that talk about the process. If one of these remains as whole words, in any case, the command stops with `MessageRefused` (exit 3):

> `the user`, `user asked`, `as requested`, `the assistant`, `this session`, `subagent`, `Claude Code`, `Claude Opus`, `Claude Sonnet`, `Claude Haiku`, `Claude Fable`

Usually the fix is to say what changed instead. If a phrase is a real word of your project, allow it in `.holyagent/config.json`:

```json
{ "vcs": { "allowWords": ["subagent"] } }
```

You can also set it for yourself in `~/.holyagent/config.json`. A list in the project replaces your whole list ([configuration](../pi/configuration.md#the-user-level-config)). An unknown key in either file is an error that names the key and the file.

Codex has its own setting that adds attribution, off by default ([its source](https://github.com/openai/codex), `codex-rs/ext/git-attribution/src/world_state.rs`). It asks the model for `Co-authored-by: Codex <noreply@openai.com>` in commits and `Generated with [Codex](https://openai.com/codex/).` in pull requests. Both are removed.

## Cloud sessions

A claude.ai cloud session sets Git up as Claude, with a signature GitHub verifies for Claude as the committer. HolyAgent makes you the author and leaves the committer as Claude. That is the one place an agent's name remains. In October 2026, that combination showed as Verified on GitHub, while you as both author and committer showed as `unknown_key`.

The root does this by itself, once per clone:

1. The session-start hook gives it the steps, in a cloud session only.
2. It asks the GitHub connector who you are (`get_me`) and runs `holyagent-cli vcs identity` with your name and your GitHub noreply address, `<id>+<login>@users.noreply.github.com`. If you have no name on GitHub, it uses your login.
3. The command saves `author.name` and `author.email` in the clone's local git config, which its worktrees share. Your name and address are never written to a file of the repository. It refuses the agent's identity, an email that is not an address, and a name with angle brackets or control characters.

From then on, `vcs commit` checks the author, as Git resolves it: `GIT_AUTHOR_*`, then `author.*`, then `user.*`. A missing author, or an agent as author, is refused with `CloudAuthor` (exit 3), and the hint gives the steps above. `vcs identity` is only for these sessions; Codex has no use for it.

One thing is out of reach. In claude.ai cloud sessions the platform's proxy adds `_Generated by [Claude Code](https://claude.ai/code)_` back to pull request bodies, and apparently to comments (observed in October 2026). It runs outside the project, so no setting or cleaning here removes it.

## The `commit-msg` hook

This hook brings the same rules to every `git commit`, yours or an agent's. It removes the attribution lines from the message, and stops the commit with exit 3 when the message is refused.

Save this as `.git/hooks/commit-msg` in any repository and make it executable with `chmod +x`:

```sh
#!/bin/sh
exec bun --no-env-file "--config=/path/to/holyagent/scripts/empty-bunfig.toml" "/path/to/holyagent/scripts/holyagent.js" hook commit-msg "$1"
```

`/path/to/holyagent/scripts` is the plugin's `scripts` folder, `${CLAUDE_PLUGIN_ROOT}/scripts` inside a Claude Code session. Git for Windows runs this file too. This repository calls the same command from [hk.pkl](../../hk.pkl) ([how its hooks are installed](../maintain/development.md#git-hooks)).

Git's comment lines are left alone, and so is the diff that `git commit -v` shows below its scissors line, except that attribution lines are removed from there too. The comment character comes from `core.commentString` or `core.commentChar`, `#` by default. One set only with `-c` on the command line is ignored.

## Other settings that help

`holyagent setup claude` empties `attribution.commit` and `attribution.pr` and sets `attribution.sessionUrl` to `false`, so Claude Code does not add its trailer, its pull request line or the session link in the first place ([user settings](usage.md#user-settings)). Claude Code's other git instructions stay on; where they differ from the root's rules, [the root's rules win](usage.md#claude-codes-git-instructions-stay-and-the-roots-rules-win-where-they-differ).

Nothing blocks a plain `git commit` in Claude Code. The rule to use `vcs commit` is an instruction to the root, [chosen over a guard](../reference/decisions.md), and the `commit-msg` hook covers plain commits where you installed it.
