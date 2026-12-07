---
name: state-mode
description: "@catalog"
---

# State mode

The mode resolves by layer, the first that names one winning: this clone's git config, your global git config for this project, then `vcs.stateMode` in `.holyagent/config.json` as the default branch holds it (`origin/HEAD`, never the checkout's copy). The state branch name (`vcs.stateBranch`, default `holyagent/state`, used only in `branch`) resolves the same way. Nothing is discovered: without a mode argument `holyagent-cli state mode` reads the mode and its `source`, and `unset` means no layer chose, so state stays local and nothing is created.

Before the first Intent of an unset project, ask the user once through `ask_user_question`: a separate branch named `holyagent/state` (`branch`), a separate branch with another name (`holyagent-cli state branch <name>`, then `branch`), or no separate branch (`work` or `local`). Recommend by the first signal that applies, in this order: <!-- K5 -->

1. The user's words.
2. `local` when the repository is not the account owner's (a fork, no push access or another owner): state stays in the work tree, excluded through `.git/info/exclude`, in no commit, PR or remote branch. When git already tracks state there, `local` refuses: ask the user through `ask_user_question`, recommending a fork (where `local` applies), and record the answer.
3. `work` when `git ls-files .holyagent ':!.holyagent/config.json'` lists files: Stage relevant changed state files with the work, excluding ignored `.holyagent/local/`.
4. `local`, likewise, when CONTRIBUTING, AGENTS.md or CLAUDE.md ask for independent PRs from the base.
5. Otherwise recommend none (never `local` in a claude.ai cloud session: records vanish with the container): `branch` creates and pushes a branch, which is the user's choice. State then lives on it in one shared worktree, committed by every command; work branches never carry it, so keep it out of work merges and settle a diverged one with plain Git there.

Then set the mode with `holyagent-cli state mode <mode>` through bash: it writes your global git config for this project (`--clone` for this clone only) and prints how to set the project file. Offer that file too, a change to the default branch through a PR, so the choice holds across machines and for everyone; if the user prefers not to touch the repository, keep the global entry. A mode moves no records, so change it only while the project holds none.

## Handoff durability

In branch state mode, push the state branch (`holyagent/state` by default) after each Assignment close and merge and before turn end, even without a source push. After each merge, on a new blocker and before the final response, replace the current status and open-items requirement in the Intent in place: include merged and open PRs and CI, the next concrete action, residuals and untried real-service checks. Write enough for a different harness to resume. `status`, `intent show` and `assignment show` read recorded state without changing it.
