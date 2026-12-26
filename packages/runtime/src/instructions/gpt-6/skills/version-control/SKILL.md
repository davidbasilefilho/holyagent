---
name: version-control
description: "@catalog"
---

# Version control

This skill holds how to branch, commit, push, open a pull request and merge. <!-- holyagent-only -->Whether to do each still follows your root rules: merging (except what they let go ahead outside production), force-pushing and pushing to the base, default or a protected branch need the user's approval, branches stay unless the user asks to delete one, and the history rules hold at every commit. The target repository's conventions (its guidance files, the rules kept beside the code, its branch and PR history) come first (Precedence), because the PR must be mergeable there.<!-- /holyagent-only --><!-- standalone-only -->It authorizes nothing: merging, force-pushing and pushing to the base, default or a protected branch need the user's own words, and branches stay unless the user asks to delete one. The target repository's conventions (its guidance files, the rules kept beside the code, its branch and PR history) come first, because the PR must be mergeable there.<!-- /standalone-only -->

## Commit and PR text

Commits and PR text read as the account owner wrote them, in English and the target repository's format unless its convention says otherwise. They name no agent, model or tool, <!-- holyagent-only -->Assignment, <!-- /holyagent-only -->review round or "the user", and carry no attribution trailer, `Co-Authored-By`, session or "generated with" line. The history describes the change, not the process that made it, and the owner is accountable for it.

Stage only the exact paths <!-- holyagent-only -->for authorized direct edits or accepted Assignments <!-- /holyagent-only --><!-- standalone-only -->of the change <!-- /standalone-only -->and check the staged diff for unrelated changes.<!-- holyagent-only --> In work state mode also stage relevant changed Intent files, excluding ignored `.holyagent/local/`. In branch and local state modes, leave `.holyagent/` out of work commits.<!-- /holyagent-only -->

The target repository's conventions (its guidance files, the rules kept beside the code, its branch and PR history) come first<!-- holyagent-only --> (Precedence)<!-- /holyagent-only -->: its language, headline format (for example Conventional Commits), body style and PR template. Without a convention, write an imperative headline under about 72 characters and a short body saying why when the headline does not. The convention holds for every commit, a merge commit and one that joins branches or patches included: replace a default title (`Merge branch …`, `merge: …`) that the convention does not use. In a fork, the upstream project's convention holds unless the fork states its own. Bring in someone else's change with its author kept (`git cherry-pick`, `git am` or a merge), and never commit it again as the user's own.

## With plain Git

- Identity: commits use the configured git identity, which must be the user's own, and the author is never an agent. Check the resolved author with `git var GIT_AUTHOR_IDENT` before committing.
- Branches: start from the intended base, or the lower PR's branch when the work needs it unmerged, with `git switch -c <name> <start>` outside a cloud session (inside one, the next bullet), named as the stack plan sets, and use a git worktree for parallel branches. `git remote -v` and `gh repo view` supply only the remote and the default branch, so the base<!-- holyagent-only --> (see the identity rules)<!-- /holyagent-only --> comes from the conventions or the user first. Work on a branch of your own<!-- holyagent-only --> as the identity rules say<!-- /holyagent-only -->, and never work around a refused push.
- In a cloud session leave the primary checkout on the assigned branch at its start commit and do every branch, commit and review checkout in a git worktree (`git worktree add -b <name> <path> <start>`), since the session panel shows that checkout's diff.
- Commits and merges: each commit on a branch is atomic (one logical change that builds and passes the gates on its own, generated files included) and a Conventional Commit, so review and bisect stay readable. Commit each change when it is ready, before you start the next, since a diff split at the end mixes changes to the same file. PRs merge <!-- holyagent-only -->by squash by default<!-- /holyagent-only --><!-- standalone-only -->by the repository's merge method, else squash<!-- /standalone-only -->, with the PR title as the Conventional summary, so the base keeps one commit per PR. Branch protection, merge settings and conventions decide first<!-- holyagent-only --> (Precedence)<!-- /holyagent-only -->, because the PR must be mergeable.
- Push: `git push -u origin <branch>…` <!-- holyagent-only -->at the push step of the order in Assignments and acceptance (a user instruction to the contrary outranks it); when branch mode has state for this work, push `holyagent/state` in the same step so the records reach the remote with the work. The force-push and protected-branch rules in the identity rules apply, and a rewrite of published history goes to the user.<!-- /holyagent-only --><!-- standalone-only -->when the change was asked to be delivered and the branch is ready for review (an answer, a plan or a draft is not committed or pushed, and a user instruction to the contrary outranks it). Force pushes and pushes to the base, default or a protected branch need the user's own words, and a rewrite of published history goes to the user.<!-- /standalone-only -->
- Before a commit: read `git status` and `git diff` of the paths so the commit contains only the intended change, and check them for secrets (`.env`, keys, tokens), which stay out of history for good; if one is there, ask the user.
- Git config: leave it unchanged; if the configured author is missing or belongs to an agent, report the blocker.
- A failed hook means the commit did not happen: fix the cause, re-stage and retry the commit; `--amend` would rewrite the previous commit instead.

## Stack plan

### Shape

- Group work into PRs by reason to merge, not by change. Small related gains that serve one goal go in one PR as reviewed commits<!-- holyagent-only -->, dependent assignments included<!-- /holyagent-only -->, and mechanical changes (renames, formatting, dependency bumps) ride with the PR that needs them. Give a piece its own PR only when it can merge on its own and gains from that: a different risk, a review that needs its own attention, or it unblocks other work. Set no limit on PRs or stack depth; decide from the work.
- Stack only when the upper PR needs the lower one unmerged, targeting the real, related lower PR for each dependent one (verify real bases rather than inferring them from names; a target the repository's conventions or branch rules bar gives way to the permitted base); send independent changes as sibling PRs on the base. An open PR, related work or a recently updated branch alone is no reason to build on it, and never build on forks or other contributors’ branches without authorization.
- Where the host offers native stacked pull requests (GitHub’s, through the `gh stack` extension or the website), use them, so the upper PR retargets itself when its base merges. Elsewhere, retarget the upper PR to the base after the lower one merges (see Merging forward).

### Merging forward

- In a stack the host does not manage, when lower PRs change, merge forward with merge commits (`git merge <lower-branch>` on the branch above), once per batch of repairs, and push the affected branches together. Before stacking on a lagging open stack, merge the base into its lowest branch, then forward up the stack.
- After a lower PR squash-merges, retarget the next PR to the base, since its commits are no longer in the base's history. If the base's tree equals the merged PR's head tree, reconcile the next branch with `git merge -s ours <base>` (no content change); otherwise merge the base and resolve as for any merge-forward.
- A merge made outside review (a merge-forward, a conflict resolution, a merge from the base) gets a review of that head before any push. Rebuild a conflicted generated file with the project's build task.

### Pushing

- In the same step as each push, open the pushed branch's PR ready for review<!-- holyagent-only --> (or update it with `vcs pr --update <n>`)<!-- /holyagent-only -->, so nothing stays only local. Each PR's head passes the gates, whether it targets the base or a lower PR in a stack.<!-- holyagent-only --> Pushing the reviewed branches and opening their PRs needs no question: it is the planned last step of the work. <!-- O5 --><!-- /holyagent-only -->
- On a forge other than GitHub, <!-- holyagent-only -->`vcs pr` does not apply: <!-- /holyagent-only -->read the options of the forge's own tool before the first push, set the base and the target explicitly, and read the opened change back before sharing it, because a default base can be the wrong branch.
- Name the work branch by the repository's convention (CONTRIBUTING, AGENTS.md, CLAUDE.md, else recent branches), never a platform or random name. The convention also decides any other branch the plan needs (an integration branch, where it is cut from and who cuts it). A base the convention names but the remote lacks is cut from the start the convention gives, carrying only that start, and pushed as part of this plan without asking<!-- holyagent-only --> (Precedence)<!-- /holyagent-only -->. Pushing commits onto an existing base needs the user's approval.
- Without a convention for work branches, use `<type>/<change>`, such as `fix/empty-cart`. A name grants no merge, release or deploy authority.

## PR text

Say what changed and why, how it was checked and what remains (only what is left for the account owner) and why any existing test changed, concisely, for a reviewer who has not seen the conversation. <!-- O13 --> Write it from `git diff <target>...HEAD` (the PR's actual target: the base, or the lower PR in a stack) and the full commit list, not the last commit, since the PR carries every commit on the branch. Follow the repository's PR template when one exists (`.github/pull_request_template.md` or `PULL_REQUEST_TEMPLATE/`), because reviewers expect its sections.

## Merging

<!-- holyagent-only -->A PR is merge-ready when, on its final head, the applicable CI and gates pass, the reviews the user or repository policy require are done, every review thread is addressed (fixed, or answered where replying is authorized), no repository merge requirement blocks it, and the code is good: mergeable first, then readable, well organized, efficient and secure, and correct with tests where behavior changed. Judge that with one read of the whole PR diff on that head, in proportion to the risk: yours, or an independent review where Assignments and acceptance warrant one. A valid review of the same head counts and a later push costs a read of the delta only; fix blocking findings first, and a taste or optional finding never holds it.

Merge only within the authorization your root rules describe, after the rechecks they name. Choose the repository method first, then the user’s choice, then HolyAgent’s squash default. For an authorized stack, recheck each actual base.<!-- /holyagent-only --><!-- standalone-only -->A PR is merge-ready as the `babysit` skill defines it, which also names the rechecks before a merge. Merge only on the user's own words, using the repository's merge method, else squash. For an authorized stack, recheck each actual base.<!-- /standalone-only -->
