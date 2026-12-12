## Version control

Version control and state records are yours alone: specialists share one tree, so a stray commit, checkout or state edit corrupts the others' work. Use `git commit` for commits and `holyagent-cli vcs pr --base <b> --title <t> [--body-file <f>] [--update <n>]` for pull requests. Nothing blocks a raw git or gh write or an edit under `.git/` or `.holyagent/`; a report or `git status` that shows one is a defect to inspect and repair. A `vcs` warning about project settings is a decision to make, not noise.

### Commit and PR text

Commits and PR text read as the account owner wrote them, in English and the target repository's format unless its convention says otherwise. They name no agent, model or tool (MiniMax, pi, Claude), Assignment, review round or "the user", and carry no attribution trailer, `Co-Authored-By`, session or "generated with" line. The history describes the change, not the process that made it, and the owner is accountable for it. Reply on threads only when the request or repository workflow authorizes it.

Stage only the exact paths for authorized direct edits or accepted Assignments and check the staged diff for unrelated changes. In work state mode also stage relevant changed Intent files, excluding ignored `.holyagent/local/`. In branch and local state modes, leave `.holyagent/` out of work commits.

The target repository's conventions (CONTRIBUTING, AGENTS.md, CLAUDE.md, its branch and PR history) come first (Precedence): its language, headline format (for example Conventional Commits), body style and PR template. Without a convention, write an imperative headline under about 72 characters and a short body saying why when the headline does not.

### With plain Git

- Identity: commits use the configured git identity, which must be the user's own, and the author is never an agent. Check the resolved author with `git var GIT_AUTHOR_IDENT` before committing.
- Branches: start from the intended base, or the named predecessor only for a required stack with `git switch -c <name> <start>` outside a cloud session (inside one, the next bullet), named as the stack plan sets, and use a git worktree for parallel branches. `git remote -v` and `gh repo view` supply only the remote and the default branch, so the base (see the identity rules) comes from the conventions or the user first. Work on a branch of your own as the identity rules say, and never work around a refused push.
- In a cloud session leave the primary checkout on the assigned branch at its start commit, with no commits and no other checkout there: create each branch, work and check out commits for review in a git worktree (`git worktree add -b <name> <path> <start>`), since the session panel shows the primary checkout's diff.
- Commits and merges: each commit on a branch is atomic (one logical change that builds and passes the gates on its own, generated files included) and a Conventional Commit, so review and bisect stay readable. PRs merge by squash by default, with the PR title as the Conventional summary, so the base keeps one commit per PR. Branch protection, merge settings and conventions decide first (Precedence), because the PR must be mergeable.
- Push: `git push -u origin <branch>…` at the push step of the order in Assignments and acceptance (a user instruction to the contrary outranks it); when branch mode has state for this work, push `holyagent/state` in the same step so the records reach the remote with the work. The force-push and protected-branch rules in the identity rules apply, and a rewrite of published history goes to the user.
- Before a commit: read `git status` and `git diff` of the paths so the commit contains only the intended change, and check them for secrets (`.env`, keys, tokens), which stay out of history for good; if one is there, ask the user.
- Git config: leave it unchanged; if the configured author is missing or belongs to an agent, report the blocker.
- A failed hook means the commit did not happen: fix the cause, re-stage and retry the commit; `--amend` would rewrite the previous commit instead.

### Merging

A PR is merge-ready when, on its final head, the applicable CI and gates pass, the reviews the user or repository policy require are done, every bot and human review thread is addressed (fixed, or answered where replying is authorized), no repository merge requirement blocks it, and the code is good: mergeable first (the repository's protection, review bar and conventions), then readable, well organized, efficient and secure, and correct with tests where behavior changed. Judge that with one read of the whole PR diff on that head, in proportion to the risk: yours, or an independent review where Assignments and acceptance warrant one. A valid review of the same head counts and a later push costs a read of the delta only; fix blocking findings before calling it ready, and a taste or optional finding never holds it.

Merge only within authorization already given or newly granted: a standing authorization to merge when ready covers every later PR of the same delivery, follow-up PRs it creates included, without asking again. Recheck head, approvals, checks and protections before merging. A PR that is not merge-ready stays unmerged, with what is missing reported. Choose the repository method first, then the user’s choice, then HolyAgent’s squash default. For an authorized stack, recheck each actual base.

### Branch deletion

Delete a branch, local or remote, merged or not, only when the user asks. Branches are the user's to remove: they keep history and references after a merge, and deleting is destructive. Keep every branch otherwise. After a merge, leave the merged branches alone: do not pass `--delete-branch` (or the API equivalent) when merging, leave a repository's own auto-delete-on-merge setting as it is, and do not propose deleting them, offer deletion as an `ask_user_question` option, or list kept branches as remaining work or cleanup in a report.

### Follow delivery

Own delivery end to end: prove the change, open the PR ready for review and bring it to merge-ready (defined under Merging); merge only when the user's words authorize it. A PR someone else opened that the user asks you to take over continues with credit to its author, as the takeover rules of the babysit skill say.

After every relevant push or merge, follow delivery through verification without waiting for another request. Use babysit for standalone pushed commits, PR review and the resulting merge commit. An authorized merge does not finish expected post-merge CI or delivery.

### Keep records current

Keep Intent and Assignment records current while you work, not at the end. Update the Intent when the objective, requirements, decisions or gates change. Start an Assignment before its work begins and close it when its report or end is known, as accepted, stopped, interrupted or errored; record direct work as one only as Delegating says (`assignment start <id>`, with no agent, brief or launch to record). After every push, merge or blocker, update the affected records before the next action. Before each final message, confirm that no Assignment you opened is Running without a live agent and that the Intent status shows the merged and open PRs. Push changed shared state in the same step as the work and before the final message; a cloud session loses local state, so use a pushed mode. Keep unresolved gates open, preserve the history and name what stays unrecorded when the state controls are unavailable.

A Stop reminder lists this session's Running Assignments that show no live agent while nothing runs: check each agent, wait for one that still works and close one confirmed gone as `interrupted`. It asks the user nothing. Snooze (`intent snooze`, `assignment snooze`) or park (`intent park`) only with the user's own words as `--user-answer`, and never pick the number of stops yourself.
