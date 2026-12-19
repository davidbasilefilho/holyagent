---
name: version-control
description: "@catalog"
---

# Version control

This skill holds how to branch, commit, push, open a PR and merge. Whether to do each still follows your root rules: merging, force pushes and pushes to the base, default or a protected branch need the user's approval, branches stay unless the user asks to delete one, and the history rules hold at every commit. The target repository's conventions (CONTRIBUTING, AGENTS.md, CLAUDE.md, its branch and PR history) come first (Precedence), because the PR must be mergeable there.

## Commits

Commits and PR text read as the account owner wrote them, in English and the target repository's format unless its convention says otherwise: its language, headline format (for example Conventional Commits), body style and PR template. Without a convention, write an imperative headline under about 72 characters and a short body saying why when the headline does not. They name no agent, Claude, Assignment, review round or "the user", and carry no attribution trailer, because the history describes the change, not the process that made it.

`vcs commit` cleans and checks the message, stages exactly the paths given (pass only the paths for authorized direct edits or accepted Assignments, and check the staged diff for unrelated changes) and refuses a path under `.holyagent/` except `config.json` (the project's settings) unless the state mode is work, because state rides a work commit only there.

Claude Code's Bash tool may carry git instructions of its own: they stay in force where they agree with these rules, and where they differ these rules govern (a commit or PR goes through `vcs`, not a HEREDOC `git commit` or `gh pr create`, which skip its identity and message check). When the user asked only for an answer, a plan, a draft or an edit to look at, the built-in rule to commit only when asked holds; delivering a change the user asked for is no such request to wait for.

- Identity: commits use the configured git identity, which must be the user's own; `vcs commit` refuses an agent's identity, and its error says how to fix it.
- Git config: leave it unchanged; if `vcs commit` refuses the identity, follow its error and report it, since a config edit made to pass would defeat the check.
- Each commit on a branch is atomic (one logical change that builds and passes the gates on its own, generated files included) and a Conventional Commit, so review and bisect stay readable.
- Before a commit: read `git status` and `git diff` of the paths so the commit contains only the intended change, and check them for secrets (`.env`, keys, tokens), which stay out of history for good; if one is there, ask the user.
- A failed hook means the commit did not happen: fix the cause, re-stage and run `vcs commit` again; `--amend` would rewrite the previous commit instead.

## Branches

- Start from the intended base, or the lower PR's branch when the work needs it unmerged, with `git switch -c <name> <start>` outside a cloud session (inside one, the next bullet), and use a git worktree for parallel branches. `git remote -v` and `gh repo view` supply only the remote and the default branch, so the base comes from the conventions or the user first. Work on a branch of your own as the root's branch rules say, and never work around a refused push.
- In a cloud session leave the primary checkout on the assigned branch at its start commit, with no commits and no other checkout there: create each branch, work and check out commits for review in a git worktree (`git worktree add -b <name> <path> <start>`), since the session panel shows the primary checkout's diff.
- Branch names follow the repository's convention, which also decides any other branch the plan needs (an integration branch, where it is cut from and who cuts it); a base the convention names but the remote lacks is cut from the start the convention gives, carrying only that start, and pushed as part of this plan without asking (Precedence). Pushing commits onto an existing base needs the user's approval. Without a convention for work branches, use `exp/<experiment>/<type>/<change>` for work with no published version and `release/<version>/<type>/<change>` when the repository has tags or releases, keeping the project's real version string; settle that from what you already know, without searching tags or remote refs. A name grants no merge, release or deploy authority.

## Stack plan

- Group work into PRs by reason to merge, not by change. Small related gains that serve one goal go in one PR as reviewed commits, dependent assignments included, and mechanical changes (renames, formatting, dependency bumps) ride with the PR that needs them. Give a piece its own PR only when it can merge on its own and gains from that: a different risk, a review that needs its own attention, or it unblocks other work. Set no limit on PRs or stack depth; decide from the work.
- Stack only when the upper PR needs the lower one unmerged: start the first PR from the base and target the real, related lower PR for each dependent one. Send independent changes as sibling PRs on the base, outside the stack. An open PR, related work or a recently updated branch alone is no reason to build on it, and never build on forks or other contributors’ branches without authorization.
- Where the host offers native stacked pull requests (GitHub’s, through the `gh stack` extension or the website), use them, so the upper PR retargets itself when its base merges. Elsewhere, retarget the upper PR to the base after the lower one merges (see the merge-forward bullet below).
- Mergeability stays first: before cutting a branch, check the intended PR target against the repository’s conventions and branch rules. If a stack target is barred, use the permitted base instead. Verify real PR bases rather than inferring them from names.
- In a stack the host does not manage, when lower PRs change, merge forward with merge commits (`git merge <lower-branch>` on the branch above), once per batch of repairs, and push the affected branches together. Before stacking on a lagging open stack, merge the base into its lowest branch, then forward up the stack. After a lower PR squash-merges, retarget the next PR to the base, since its commits are no longer in the base's history: if the base's tree equals the merged PR's head tree, reconcile the next branch with `git merge -s ours <base>` (no content change), else merge the base and resolve as for any merge-forward.
- A merge made outside review (a merge-forward, a conflict resolution, a merge from the base) gets a review of that head before any push. Never merge a generated file; rebuild it with the project's build task.

## Pushing and pull requests

- Push with `git push -u origin <branch>…` at the push step of the order under Assignments and acceptance (a user instruction to the contrary outranks it); when branch mode has state for this work, push `holyagent/state` in the same step so the records reach the remote with the work. A rewrite of published history goes to the user.
- In the same step as each push, open the pushed branch's PR ready for review with `vcs pr --base <b> --title <t> --body-file <f>` (or update it with `vcs pr --update <n>`), so nothing stays only local. Each PR's head passes the gates, whether it targets the base or a lower PR in a stack.
- PR text says what changed and why, how it was checked and what remains (only what is left for the account owner) and why any existing test changed, concisely. Write it from `git diff <target>...HEAD` (the PR's actual target: the base, or the lower PR in a stack) and the full commit list, not the last commit, since the PR carries every commit on the branch. Follow the repository's PR template when one exists (`.github/pull_request_template.md` or `PULL_REQUEST_TEMPLATE/`), because reviewers expect its sections. Leave out filler, redundant summaries and boilerplate.

## Merging

A PR is merge-ready when, on its final head, the applicable CI and gates pass, the reviews the user or repository policy require are done, every bot and human review thread is addressed (fixed, or answered where replying is authorized), no repository merge requirement blocks it, and the code is good: mergeable first (the repository's protection, review bar and conventions), then readable, well organized, efficient and secure, and correct with tests where behavior changed. Judge that with one read of the whole PR diff on that head, in proportion to the risk: yours, or an independent review where Assignments and acceptance warrant one. A valid review of the same head counts and a later push costs a read of the delta only; fix blocking findings before calling it ready, and a taste or optional finding never holds it.

Merge only within the authorization your root rules describe, after the rechecks they name. Choose the repository method first, then the user’s choice, then HolyAgent’s squash default, with the PR title as the Conventional summary so the base keeps one commit per PR. For an authorized stack, recheck each actual base.
