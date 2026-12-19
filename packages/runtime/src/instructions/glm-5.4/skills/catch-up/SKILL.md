---
name: catch-up
description: "@catalog"
---

# Catch up

This skill reads where earlier work stands, decides whether it still matters, and then drops it or continues it. The user's request to catch up on, resume or check in on the work is their ask for the clean-up under Drop, and for nothing beyond it: your root rules still decide every other push, merge and destructive step, and branches stay unless the user asks to delete them.

## Does it still matter?

Decide from the repository and the host, not from memory of the task. `holyagent-cli intent show` lists the branches and pull requests this Intent recorded; start there, and fetch before reading any branch. <!-- K5: explicit steps, since each check has its own command. -->

1. Its own pull request: merged or closed (`gh pr view <number> --json state,mergedAt,closedAt`).
2. The default branch: the commits or the behavior the task set out to produce are already there, and the check that showed the problem now passes.
3. Someone else: a pull request or branch of theirs (`gh pr list --search <terms>`) covers the same change and is open or merged.

If any of the three holds, the work no longer matters. Report what the check found in a line or two, with its evidence (the pull request state, the commit, the other pull request's link), then take the matching path. If none holds, or the check settles nothing, continue the work, since dropping needs evidence.

## Drop

The work no longer matters. Clean up what the task itself created, found only through what HolyAgent recorded on the Intent: the branches and pull requests `intent show` lists, and the worktrees checked out on those branches. A branch, pull request, stash or worktree the Intent did not record stays, and a destructive step on it still asks the user.

1. Run `holyagent-cli intent drop --user-request "<the user's catch-up request, in their words>"` before the first destructive step. The request is the user's own words, quoted as they wrote them, never a paraphrase, a summary or words of yours, since the mark stands for their ask. It marks the drop for this Intent and lists the branches the clean-up may touch, frozen at that call: a branch recorded later is not covered, and running it again takes it in. The list leaves out `main`, `master`, `dev`, the repository's default branch, the base of any recorded pull request and the branch of a pull request the task only took over. The destructive-Git prompt skips a step only when every target is one of those branches, in this repository.
2. Close each listed pull request that is still open and that the task opened, with a comment saying why and without `--delete-branch` (`gh pr close <number> --comment "<reason and evidence>"`). A pull request the task only took over from someone else belongs to its author: leave it open.
3. Remove each recorded worktree that holds no uncommitted change (`git worktree list`, then `git worktree remove <path>`); report one with changes and leave it.
4. Delete a branch only when the user asked for it, local or remote, as your root rules keep every branch otherwise; the final report does not offer to delete them.
5. Settle the Intent with `holyagent-cli intent close --reason "<why it was dropped, with the evidence>"`, adding `--drop "<reason>"` when Assignments are still open. The mark ends with the close, so delete any branch the user asked for before it.

## Continue

The work still matters.

1. Update the task's branch against its base the way the repository does, which is normally a merge of the base into the branch and never a rewrite of published history without the user's approval; the `version-control` skill holds the merge and push rules. Work in the task's own worktree, and in a cloud session never in the primary checkout.
2. Rerun the check that proves the task, so the summary reports what the update changed.
3. Give a summary the user takes in within 15 seconds, for someone who has not seen the work, in four short lines:
   - What it is: the work, in one sentence.
   - Where it stands: the branch, the pull request and its checks and reviews, and what the update brought in.
   - What is left: the remaining steps.
   - Next step: the one to take now.
4. Take that step unless it needs the user's decision first, in which case ask for it through `ask_user_question`.
