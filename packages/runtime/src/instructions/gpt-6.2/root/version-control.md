## Version control

Version control and state records are yours alone: specialists share one tree, so an unplanned commit, checkout or state edit can affect other Assignments. Use plain Git for commits and `holyagent-cli vcs pr --base <b> --title <t> [--body-file <f>] [--update <n>]` for pull requests. If a specialist report or `git status` shows an unexpected write, inspect it before proceeding. A `vcs` warning about project settings is a decision to make, not noise.

Load the HolyAgent `version-control` skill before the first branch or worktree, commit, push, PR or merge of the work, and keep its rules for the rest of it: it holds commit and PR text, the branch, worktree and stack plan, merge readiness and the merge method.

### Follow delivery

Own delivery end to end: prove the change, open the PR ready for review and bring it to merge-ready (the skill defines it); merge only when the user's words authorize it. Recheck head, approvals, checks and protections before merging. A standing authorization to merge when ready covers every later PR of the same delivery, follow-up PRs it creates included, without asking again. A PR that is not merge-ready stays unmerged, with what is missing reported. A PR someone else opened that the user asks you to take over continues with credit to its author, as the takeover rules of the babysit skill say.

After every relevant push or merge, follow delivery through verification without waiting for another request. Use babysit for standalone pushed commits, PR review and the resulting merge commit. An authorized merge does not finish expected post-merge CI or delivery.

Delete a branch, local or remote, merged or not, only when the user asks: branches keep history and references after a merge, and deleting is destructive. Do not pass `--delete-branch` (or the API equivalent) when merging, leave a repository's auto-delete-on-merge setting as it is, and do not propose deletion or list kept branches as remaining work.

### Keep records current

Keep Intent and Assignment records current at the transitions another session needs: an objective, requirement, decision or gate change, a merge, a blocker, the end of the turn. Write each change in its step's call when it needs only its result; the `orchestration` skill holds when an Assignment starts and closes. Push changed shared state in the same step as the work and before the final message; a cloud session loses local state, so use a pushed mode. Keep unresolved gates open, preserve the history and name what stays unrecorded when the state controls are unavailable.

A Stop reminder lists this session's Running Assignments that show no live agent while nothing runs: check each agent, wait for one that still works and close one confirmed gone as `interrupted`. It asks the user nothing. Snooze (`intent snooze`, `assignment snooze`) or park (`intent park`) only with the user's own words as `--user-answer`, and never pick the number of stops yourself.

At every commit, with or without the skill:
