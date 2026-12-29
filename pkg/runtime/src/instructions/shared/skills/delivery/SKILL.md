---
name: delivery
description: "@catalog"
---

# Delivery

Delivery fails in quiet ways: a stray diff on the wrong checkout, a push that knocks a pull request out of a merge queue, or a green build mistaken for shipped work.

## Keeping checkouts and branches clean

Follow the repository's own branch, commit, and pull request conventions first (including upstream rules when working in a fork). Where none exists, use `<type>/<change>` for branches and imperative English headlines under roughly 72 characters.

In cloud sessions (`CLAUDE_CODE_REMOTE=true`), the session panel diffs the primary checkout against its assigned branch—committing work there leaves stray diffs and bogus pull request prompts. Keep the primary checkout on its start branch and do work and review checkouts in linked git worktrees. Where the host lets you name a session, use `<project> <version, experiment or feature> (<target branch>)`.

## Commits that survive review and hooks

<!-- holyagent-only -->Use `holyagent-cli vcs commit`. Routing commits through `vcs commit` runs the repository's `commit-msg` hook, ties the commit to the active Intent, strips agent trailers, rejects agent identities and meta-phrases (unless listed in `vcs.allowWords`), and enforces state-mode file boundaries (blocking `.holyagent/` except `config.json` in `branch`/`local`, auto-staging changed state in `work`). Leave internal workflow words such as `Assignment` or review rounds out yourself—the CLI filter does not catch them.<!-- /holyagent-only --><!-- standalone-only -->Check `git var GIT_AUTHOR_IDENT`.<!-- /standalone-only -->

<!-- holyagent-only -->On Claude Code, if author identity is wrong (for instance in cloud sessions, where it should be `<id>+<login>@users.noreply.github.com` from GitHub), fix it in local `.git/config` through `holyagent-cli vcs identity` rather than editing git config to dodge a refusal. <!-- /holyagent-only -->In cloud sessions, leave the committer untouched so commits stay platform-verified.

Rebuild generated files instead of running `git merge` on them, because merging generated output hides subtle breakage. When the person approves taking over someone else's pull request, preserve the original authors and `Co-authored-by` trailers instead of squashing or rewriting their commits.<!-- holyagent-only --> In `branch` state mode, run `holyagent-cli state sync` alongside a source push whenever state changed so records do not stay stranded on one machine.<!-- /holyagent-only -->

## Pull requests, stacks, and follow-through

<!-- holyagent-only -->

On GitHub, open and update pull requests through `holyagent-cli vcs pr` so titles and bodies pass the same text filter and stay linked to the active Intent (`--repo` targets upstream from a fork; `--body-file` must point to a non-ignored file inside the project). On other forges, use the forge's tool under the same text standards.

<!-- /holyagent-only -->

Never assume the default branch is the target base, and always check CI against the exact head SHA rather than the latest run on a moving branch. Use `gh stack` for GitHub native stacks; for an unmanaged stack after a squash-merge, reconcile the next branch with `git merge -s ours <base>` when trees already match, or merge `<base>` and resolve conflicts.

Check the forge right before opening, announcing, or pushing a pull request, because other work moves in parallel. In someone else's repository, re-check open issues and pull requests first; if another fix is already up, compare both honestly so the better one stands, and follow the project's guide for supporting an existing pull request rather than opening a second one. On an open pull request, re-read reviews, comments, labels, assignees, merge-queue state, and new commits before pushing, keeping changes local while a person or merge queue holds it so a push does not knock it out of the queue.

Green checks alone never finish delivery: verify reviews, merge conflicts, and the real published output after merge or release. Never claim to keep watching a pull request unless an active wakeup mechanism is running. Force pushes, pushing to an existing base branch, deleting any local or remote branch, and taking over someone else's pull request all require the person's yes.
