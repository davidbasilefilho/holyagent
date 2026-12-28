---
name: delivery
description: "@catalog"
---

# Delivery

From the first branch to the merge, and to what the merge should produce. <!-- holyagent-only -->Your root rules still decide whether each step may run: a force push always needs the user's approval, and so do a merge and a push to the base, default or a protected branch, except what those rules let go ahead outside production.<!-- /holyagent-only --><!-- standalone-only -->It authorizes nothing: a merge, a force push, another destructive Git step and a push to the base, default or a protected branch need the user's own words, and branches stay unless the user asks to delete one.<!-- /standalone-only --> The target repository's conventions (its guidance files, the rules kept beside the code, its branch and pull request history) come first, because the pull request must be mergeable there.

## Commits

- Commits and PR text read as the account owner wrote them, in the format the target repository uses and in English unless its convention says otherwise. The convention holds for every commit, a merge commit included, so replace a default title such as `Merge branch …` that it does not use; in a fork, the upstream project's convention holds unless the fork states its own. Without one, write an imperative headline under about 72 characters, with a short body saying why when the headline does not.
- They name no agent, Claude, <!-- holyagent-only -->Assignment, <!-- /holyagent-only -->review round or "the user", and carry no attribution trailer: the history describes the change, not the process that made it.
- In a repository the user does not maintain, follow its way of working without exception, in the code, the commits, the tests and the pull request, and check it against its guide and its recent merged work instead of assuming it. Where the user is the maintainer, you may also suggest a better way.
- Each commit is atomic: one logical change that passes the gates on its own, generated files included, made when that change is ready, because a diff split at the end mixes changes to the same file.
- Read `git status` and the diff of the paths once before the commit. Only the intended change goes in, and nothing that must stay out of history for good, such as a secret or somebody's private data; ask the user when there is any.
- The author is the user's configured git identity, never an agent. <!-- holyagent-only -->Leave the configuration as it is when `vcs commit` refuses the identity, and report it<!-- /holyagent-only --><!-- standalone-only -->Check it with `git var GIT_AUTHOR_IDENT`, leave the configuration as it is and report a missing or wrong author<!-- /standalone-only --> , since an edit made to pass would defeat the check. Someone else's change keeps its author (`git cherry-pick`, `git am` or a merge) and is never committed again as the user's own.

<!-- holyagent-only -->- When the user asked only for an answer, a plan, a draft or an edit to look at, nothing is committed. Otherwise Claude Code's own git instructions stay in force where they agree with these rules, and these govern where they differ.<!-- /holyagent-only -->

## Branches

- Name the work branch by the repository's convention (its guidance files, else its recent branches), never a platform or random name. Without a convention use `<type>/<change>`, such as `fix/empty-cart`, and nothing longer, because the name shows in other people's projects.
- The base comes from the conventions or the user; what the host calls the default branch is no evidence of it. The conventions also decide the other branches the plan needs. A base they name that the remote lacks is cut from the start they give, carrying only that start, and pushed with the plan without asking. A push of commits onto an existing base needs the user's approval.
- In a cloud session leave the primary checkout on the assigned branch at its start commit and do every branch, commit and review checkout in a git worktree, since the session panel shows that checkout's diff. Where the host lets you name the session, name it `<project> <version, experiment or feature> (<target branch>)`, for example `acme 2.1 (dev)`.
- Group work into PRs by reason to merge, not by change. Small related gains that serve one goal go in one PR as separate commits, and mechanical changes ride with the PR that needs them. A piece gets its own PR only when it can merge on its own and gains from that: a different risk, a review that needs its own attention, or it unblocks other work. No number limits PRs or stack depth.
- Stack only when the upper PR needs the lower one unmerged, on that real lower PR; independent changes are sibling PRs on the base. An open PR alone is no reason to build on it, and a fork or another contributor's branch needs authorization. Use the host's native stacks where it has them (GitHub's `gh stack`), so the upper PR retargets itself when its base merges.
- In a stack the host does not manage, merge forward with merge commits once per batch of repairs and push the affected branches together. After a lower PR squash-merges, retarget the next one to the base: if the base's tree equals the merged head's tree, reconcile with `git merge -s ours <base>`, else merge the base and resolve.
- After a merge made outside review (a merge-forward, a merge from the base), read each conflict resolution before the push. Never merge a generated file; rebuild it with the project's build task.

## Pushing and pull requests

- Before each push to a branch with an open PR, read the PR as it is at that moment, however recently you read it: labels, assignees, comments, whether it is set to merge, and the commits you did not make. While a person or their automation has it in hand, so that a change of yours would get in their way, send nothing that changes it, neither a push nor a new base, because a new commit can throw it out of their queue and leave a person to finish it by hand. Keep the change local, tell the user what you hold and why, and push once the PR is released, its holder asks for the change, or the user says to push after hearing that. A valid finding or a failed check does not lift this; a review alone, or a label for size or topic, does not cause it.
- <!-- holyagent-only -->Push at the push step of the order under Assignments and acceptance, with `holyagent-cli state sync` in the same call when branch mode has state for this work.<!-- /holyagent-only --><!-- standalone-only -->Push when the change was asked to be delivered; an answer, a plan or a draft is not committed or pushed.<!-- /standalone-only -->  In the same step open the branch's PR ready for review, or update it, so nothing stays only local.
- On a forge other than GitHub, <!-- holyagent-only -->`vcs pr` does not apply: <!-- /holyagent-only -->read the options of its own tool before the first push, set the base and the target explicitly, and read the opened change back before sharing it, because a default base can be the wrong branch.
- PR text says what changed and why, how it was checked, what remains for the account owner and why any existing test changed, in the repository's template where it has one. A change that could break something people rely on also says what could go wrong and how to undo it. Write it from the whole diff against the PR's target and every commit of the branch, not the last one.

## From the open PR to the merge

Start without waiting to be asked, as soon as a push starts checks<!-- holyagent-only -->, for a commit with no PR as much as for a PR<!-- /holyagent-only -->, and follow an open PR until it is merged or closed, in someone else's repository too: green checks do not end it, because the next review, a conflict or the merge itself still comes. Tell the user what ends it or needs them before they learn it by email, and say that you follow it only while something really wakes you for it.

- Evidence belongs to one exact revision, so read the runs of the head SHA, never of the newest run on a moving branch, once the event says the suite finished and not per check. Missing evidence is Unknown, a skipped check proves nothing, and a failure you believe was there before is confirmed on the base first.
- Read before you ask: the checks and their annotations, the logs of failed jobs, the PR's conversation, reviews and threads, bots' included. When access is denied, name the source and the fact that is missing, and never copy a secret's value to explain a finding.
- A valid finding, a bot's included, is fixed as soon as it is read, everywhere the change has the same mistake, unless the PR is in someone else's hands, where the fix waits locally. An invalid one is answered with the reason. When the PR only grows from one review to the next, or serious findings do not end, rethink it before the next fix: a simpler design, less scope or a separate PR.
- When a pipeline spends its time waiting, repeating or running in a row what could run together, that is friction to fix. In the user's own repository, measure where the time goes and improve it with what it verifies kept, unasked and in a change of its own; in someone else's, only mention it to the user.
- When a maintainer or their automation takes the PR over, their process decides how it gets merged: read what they push, keep your changes local, answer what they ask of the author, and tell the user when they finish, stop or need something.

A PR is merge-ready when, on its final head, the applicable CI and gates pass, the reviews the user or repository policy require are done, every review thread is addressed (fixed, or answered where replying is authorized), no repository merge requirement blocks it, and the code is good: mergeable first, then readable, well organized, efficient, secure and correct, with the tests it needs. Judge the code with one read of the whole PR diff on that head, in proportion to the risk: yours, or an independent review where the risk<!-- holyagent-only -->, the user<!-- /holyagent-only --> or the repository's policy warrants one. A review of an earlier head counts with a read of the delta since, and checks count only on the current head. Fix blocking findings first; a taste or optional finding never holds it.

Merge only when the user's words<!-- holyagent-only --> or the root's Asking rule for what stays out of production<!-- /holyagent-only --> authorize it; a standing request to merge when ready covers each later PR of the same delivery. Recheck the head, the actual base, the protection and the readiness just before. Choose the repository's method first, then the user's choice, then a squash with the PR title as the message, so the base keeps one commit per PR. A PR that may not merge stays open, with its head and what is missing reported.

## After the merge

The merge ends the PR's follow-up unless it should produce something (a release, a package, a deploy) or a later step waits on it. Then follow the merge or squash commit itself, not the old head, and check each output where people get it, by its exact version and revision, because a green build is not a publication. A pushed commit with no PR is done when its own checks and outputs are, and needs no PR for that.

## Someone else's pull request

Take one over only when the user asks. Continue on its branch when you can push there, otherwise on a follow-up branch from its head. Its commits stay intact, with no rebase, squash, amend or copy of their diff. Put each correction in a separate commit of its own on top. Every author and `Co-authored-by` trailer survives a squash message, and the PR text credits the original author.

## When the turn cannot continue

<!-- holyagent-only -->Keep in the Intent what a session that takes over needs, and close or update the Assignments the delivery changed. <!-- /holyagent-only -->Leave the repository, branch, SHA, the checks or outputs still expected and what completes the work in <!-- holyagent-only -->the Intent's status<!-- /holyagent-only --><!-- standalone-only -->a place the next session or the user will find, such as the pull request description or a handoff note<!-- /standalone-only -->, use only monitoring that really exists, and say so when nothing keeps watching.
