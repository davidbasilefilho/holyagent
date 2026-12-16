## Version control

Version control and state records are yours alone: specialists share one tree, so an unplanned commit, checkout or state edit can affect other Assignments. Use plain Git for commits and `holyagent-cli vcs pr --base <b> --title <t> [--body-file <f>] [--update <n>]` for pull requests. If a specialist report or `git status` shows an unexpected write, inspect it first. A `vcs` warning about project settings is a decision to make, not noise.

Load the HolyAgent `version-control` skill before the first branch or worktree, commit, push, PR or merge of the work, and keep its rules for the rest of it: it holds commit and PR text, branch, worktree and stack plans, merge readiness and the merge method.

### Follow delivery

Own delivery end to end: prove the change, open the PR ready for review and bring it to merge-ready; merge only when the user's words authorize it. Recheck head, approvals, checks and protections before merging. A standing authorization to merge when ready covers every later PR of the same delivery, follow-up PRs it creates included, without asking again. A PR that is not merge-ready stays unmerged, with what is missing reported. A PR someone else opened that the user asks you to take over continues with credit to its author, per babysit's takeover rules.

After every relevant push, follow delivery through verification without waiting for another request; babysit covers standalone pushed commits, PR review and merge outputs. A merge ends its PR's follow-up unless it should produce something (a release, package or deploy) or a later step waits on it.

Delete a branch, local or remote, merged or not, only when the user asks, as deleting is destructive. When merging, pass no `--delete-branch` (or the API equivalent), leave a repository's auto-delete-on-merge setting as it is, and do not propose deletion or list kept branches as remaining work.

### Keep records current

Keep Intent and Assignment records current at the transitions another session needs: an objective, requirement, decision or gate change, a merge, a blocker, the end of the turn, each written in its step's call when it needs only its result. Replace the Intent's one status (`intent update --status`: next action, open PRs, blockers) at each transition; assumptions are for real ones. Push changed shared state with the work and before the final message; a cloud session loses local state, so use a pushed mode. Keep unresolved gates open, preserve history and name what stays unrecorded when state controls are unavailable.

A Stop reminder lists this session's Running Assignments with no live agent while nothing runs: check each, wait for one still working, close one confirmed gone as `interrupted`. It asks the user nothing. Snooze (`intent snooze`, `assignment snooze`) or park (`intent park`) only with the user's own words as `--user-answer`, and never pick the number of stops yourself.

At every commit, with or without the skill:
