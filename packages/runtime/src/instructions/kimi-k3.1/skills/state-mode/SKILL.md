---
name: state-mode
description: "@catalog"
---

# State mode

The mode resolves by layer, the first that names one winning: this clone's git config, your global git config for this project, then `vcs.stateMode` in `.holyagent/config.json` as the default branch holds it (`origin/HEAD`, never the checkout's copy). The state branch name (`vcs.stateBranch`, default `holyagent/state`, used only in `branch`) resolves the same way. Nothing is discovered: without a mode argument `holyagent-cli state mode` reads the mode and its `source`, and `unset` means no layer chose, so state stays local and nothing is created.

Before the first Intent of an unset project, choose by the first signal that applies, in this order, and record the choice as a default, with no question when a signal settles it: <!-- K5 -->

1. The user's words.
2. `local` when the repository is not the account owner's (a fork, no push access or another owner): state stays in the work tree, excluded through `.git/info/exclude`, in no commit, PR or remote branch. When git already tracks state there, `local` refuses: ask the user through `ask_user_question`, recommending a fork (where `local` applies), and record the answer.
3. `branch` when the remote already holds the state branch (the session start says so, or `git ls-remote --exit-code origin refs/heads/holyagent/state` finds it), because the project made that choice before. After you set the mode, `holyagent-cli state sync` brings its records in: take up the open Intent that matches.
4. `work` when `git ls-files .holyagent ':!.holyagent/config.json'` lists files: Stage relevant changed state files with the work, excluding ignored `.holyagent/local/`.
5. `local`, likewise, when CONTRIBUTING, AGENTS.md or CLAUDE.md ask for independent PRs from the base.
6. Otherwise ask the user once through `ask_user_question`, with no recommendation, because `branch` creates a branch and pushes it from every session, a cloud session included, and that is the user's choice; say so in the question, since choosing it is their yes to those pushes (never `local` in a claude.ai cloud session: records vanish with the container). The options are a separate branch named `holyagent/state` (`branch`), a separate branch with another name (`holyagent-cli state branch <name>`, then `branch`), or no separate branch (`work` or `local`). State then lives on the branch in one shared worktree, committed by every command; work branches never carry it, so keep it out of work merges, and `holyagent-cli state sync` carries it to and from the remote.

Then set the mode with `holyagent-cli state mode <mode>` through bash: it writes your global git config for this project (`--scope clone` for this clone only) and prints how to set the project file. Offer that file too, a change to the default branch through a PR, so the choice holds across machines and for everyone; if the user prefers not to touch the repository, keep the global entry. A mode moves no records, so change it only while the project holds none.

## Keeping state current

Read and change state only through `holyagent-cli`: `intent show`, `assignment show` and `status` read it, the other commands write it. Never read or edit the record files under `.holyagent/`, and never run git on the state branch or in its worktree. Every command takes the state lock, so concurrent sessions and agents write one at a time, and checks the whole record before writing; a hand edit skips both and can corrupt a record other sessions rely on. In `work` mode the state files still ride the work commit, as in step 4. The state is shared and may be public: write each record as the "State records" rule says.

Change one field or list item at a time instead of resending a record; several edits go in one call and apply together or not at all. The item flags, `--ship` and `state sync` are described in the command's help.

## State durability

In branch state mode, push the state branch (`holyagent/state` by default) with `holyagent-cli state sync` when its records changed, at the latest at turn end or handoff, even without a source push. In a repository the user controls, the mode is their yes to that push, so do it also where the host names one work branch and asks for explicit permission for any other. The yes covers `state sync` on the state branch alone: every other branch keeps its approval, and in a repository the user does not control state is local and nothing is pushed. If the push is refused all the same, try no other route: keep recording, and say in the final message that the records are only on this machine, with the refusal. The Intent's status (`intent update --status`) carries whatever a different harness needs to resume: merged and open PRs and CI, the next concrete action, residuals and untried real-service checks, and anything else it could not find by itself, such as what the work waits for; your records rules say when to replace it and to chain the calls.
