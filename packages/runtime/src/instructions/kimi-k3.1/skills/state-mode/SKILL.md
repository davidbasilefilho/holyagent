---
name: state-mode
description: "@catalog"
---

# State mode

Once per clone, before the first Intent, set the mode with `holyagent-cli state mode <mode>` through bash. Without a mode argument, it reads the mode (unset is `local`, or `branch` once `holyagent/state` exists). A mode moves no records, so change it only while the clone holds none.

Take the first signal that applies, in this order: <!-- K5 -->

1. The user's words.
2. `local` when the repository is not the account owner's (a fork, no push access or another owner): state stays in the work tree, excluded through `.git/info/exclude`, in no commit, PR or remote branch. When git already tracks state there, `local` refuses: ask the user through `ask_user_question`, recommending a fork (where `local` applies), and record the answer.
3. `work` when `git ls-files .holyagent ':!.holyagent/config.json'` lists files: Stage relevant changed state files with the work, excluding ignored `.holyagent/local/`.
4. `local`, likewise, when CONTRIBUTING, AGENTS.md or CLAUDE.md ask for independent PRs from the base.
5. Otherwise set no mode: unset keeps state local until the clone has `holyagent/state`, locally or on the remote, which it then uses (committed by every command; work branches never carry it, so keep it out of work merges and settle a diverged one with plain Git there). Make no `branch` choice for the user, since creating and pushing `holyagent/state` is theirs; mention once that `holyagent-cli state mode branch` opts in.

## Handoff durability

In branch state mode, push `holyagent/state` after each Assignment close and merge and before turn end, even without a source push. After each merge, on a new blocker and before the final response, replace the current status and open-items requirement in the Intent in place: include merged and open PRs and CI, the next concrete action, residuals and untried real-service checks. Write enough for a different harness to resume. The shared handoff command reads recorded state without changing it.
