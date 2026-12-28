---
name: state-mode
description: "@catalog"
---

# State mode

Where state lives decides whether work survives across machines and sessions without polluting pull requests or leaking into repositories the person does not control:

- `branch` keeps state in one shared worktree on the state branch (default `holyagent/state`), committed on every transition and completely off work branches. Choosing `branch` in a repository the person controls serves as standing permission for `state sync` to push that state branch—and only that branch—from any session, including cloud sessions.
- `work` stores `.holyagent/` on the work branch, staged automatically by `holyagent-cli vcs commit`.
- `local` keeps records on this machine only, hidden in `.git/info/exclude` (never `.gitignore`, so the repository stays untouched).

## How mode is resolved and chosen

Precedence goes clone git config (`holyagent.stateMode` / `stateBranch`), then global git config for the repository (`holyagent.<host>/<owner>/<repo>.*`), then `vcs.stateMode` / `vcs.stateBranch` in `.holyagent/config.json` on `origin/HEAD`—never the working checkout's copy, so an unmerged branch cannot hijack state storage. When unset, nothing is created and state stays local.

Before creating the first Intent in an unset repository, run `holyagent-cli state mode --choose` (bare `state mode` does no discovery). It settles clear cases automatically (`local` in an unowned repo without tracked state, `branch` when `origin` already has the state branch, `work` when `.holyagent/` is tracked) and otherwise returns the choices to ask the person once without a recommendation. Never pick `local` in a cloud session (`CLAUDE_CODE_REMOTE=true`)—container-local records vanish when the session ends, which is why `--choose` omits it there.

Get the person's yes before adding `vcs.stateMode` or `vcs.stateBranch` to `.holyagent/config.json` on the default branch, or before switching away when an unowned repository already tracks `.holyagent/`.

## Switching modes without losing records

Switching via `holyagent-cli state mode <branch|work|local>` migrates existing records for you: onto `branch`, records from every worktree move to the state branch; away from `branch`, they copy into the current worktree's `.holyagent/` while the state branch stays untouched; `local` is refused while git tracks `.holyagent/`. By contrast, `holyagent-cli state branch <name>` does not move records and refuses to rename while records live on the current state branch. (With no `origin`, scope defaults to `clone`; on read-only git config, `local` works without persisting while `work` and `branch` exit `3`.)

## Never bypass the CLI

Never edit `.holyagent/` files directly or run plain Git on the state branch—`holyagent-cli` holds the state lock and validates schemas. In `branch` mode, `holyagent-cli state sync` fetches, checks out the state branch on a fresh clone if needed, merges without forcing (aborting on conflict), and pushes—exiting `3` on missing `origin`, stray files in the state worktree, unrelated histories, conflicts, or rejected pushes. Outside `branch` mode it exits `0` as a no-op.
