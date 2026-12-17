---
name: state-mode
description: "@catalog"
---

# State mode

The mode resolves by layer, the first that names one winning: this clone's git config, your global git config for this project, then `vcs.stateMode` in `.holyagent/config.json` as the default branch holds it (`origin/HEAD`, never the checkout's copy). The state branch name (`vcs.stateBranch`, default `holyagent/state`, used only in `branch`) resolves the same way. Nothing is discovered: without a mode argument `holyagent-cli state mode` reads the mode and its `source`, and `unset` means no layer chose, so state stays local and nothing is created.

Before the first Intent of an unset project, choose by the first signal that applies, in this order, and record the choice as a default, with no question when a signal settles it: <!-- H4 -->

1. The user's words.
2. `local` when the repository is not the account owner's (a fork, no push access or another owner): state stays in the work tree, excluded through `.git/info/exclude`, in no commit, PR or remote branch. When git already tracks state there, `local` refuses: ask the user through `ask_user_question`, recommending a fork (where `local` applies), and record the answer.
3. `work` when `git ls-files .holyagent ':!.holyagent/config.json'` lists files: Stage relevant changed state files with the work, excluding ignored `.holyagent/local/`.
4. `local`, likewise, when CONTRIBUTING, AGENTS.md or CLAUDE.md ask for independent PRs from the base.
5. Otherwise ask the user once through `ask_user_question`, with no recommendation, because `branch` creates and pushes a branch and that is the user's choice (never `local` in a claude.ai cloud session: records vanish with the container). The options are a separate branch named `holyagent/state` (`branch`), a separate branch with another name (`holyagent-cli state branch <name>`, then `branch`), or no separate branch (`work` or `local`). State then lives on the branch in one shared worktree, committed by every command; work branches never carry it, so keep it out of work merges, and `holyagent-cli state sync` carries it to and from the remote.

Then set the mode with `holyagent-cli state mode <mode>` through bash: it writes your global git config for this project (`--clone` for this clone only) and prints how to set the project file. Offer that file too, a change to the default branch through a PR, so the choice holds across machines and for everyone; if the user prefers not to touch the repository, keep the global entry. A mode moves no records, so change it only while the project holds none. Where git config cannot be written (a sandbox can make `.git/config` read-only), `local` still succeeds and says in one line that the choice was not persisted, since an unset project is `local` anyway; `work` and `branch` fail with `StateConfigReadOnly`, so put them in the project file through a PR or ask the user to make the config writable.

## Keeping state current

Read and change state only through `holyagent-cli`: `intent show`, `assignment show` and `status` read it, the other commands write it. Never read or edit the record files under `.holyagent/`, and never run git on the state branch or in its worktree. Every command takes the state lock, so concurrent sessions and agents write one at a time, and checks the whole record before writing; a hand edit skips both and can corrupt a record other sessions rely on. In `work` mode the state files still ride the work commit, as in step 3. The state is shared and may be public: write each record as the "State records" rule says.

Change one field or list item at a time instead of resending a record; several edits go in one call and apply together or not at all:

- `intent update`: `--add-requirement <text>`, `--remove-requirement <exact text>`, `--remove-requirement-at <n>` and `--replace-requirement <n=text>`; assumptions likewise (`--assumption` appends).
- `intent create` and `intent update`: `--ship <version|future|whenever>` records when the Intent is meant to ship, a release such as `0.5.2`, `future` (a later release, not chosen yet) or `whenever` (no priority, when there is time); `intent update --clear-ship` removes it. It is optional and not material. Where the project turns on `intents.requireShip`, `intent create` without `--ship` is refused (`ShipRequired`) and `status` marks the open Intents that lack one.
- `assignment edit <id>`: `--objective`, and `--add-<list>`, `--remove-<list>`, `--remove-<list>-at <n>` and `--replace-<list> <n=item>` for the lists `scope`, `constraint`, `criterion` (`<blocking|advisory>:<dimension>:<text>`), `evidence`, `ownership-path`, `operational-path`, `dependency`, `independent-from` and `serves`. Only a Ready Assignment of an open Intent at its live revision is edited; for a Running or finished one, plan a follow-up with `--follow-up-of`.
- `state sync`, in `branch` mode: fetches the state branch, brings the remote's commits in by fast-forward or merge, pushes what the remote lacks without forcing, and reports what moved. A rejected push, a missing origin or uncommitted changes outside the state records exit 3 with the cause. A merge that conflicts is aborted: settle the files it names in the state worktree, then run it again. In `work` and `local` mode it says there is nothing to carry.

## State durability

In branch state mode, push the state branch (`holyagent/state` by default) with `holyagent-cli state sync` when its records changed, at the latest at turn end or handoff, even without a source push. Replace the Intent's status (`intent update --status`) when a merge, a blocker or the end of the turn changes it: merged and open PRs and CI, the next concrete action, residuals and untried real-service checks, enough for a different harness to resume. Do the update and the sync in the call of the step that changed the state where they need only its result.
