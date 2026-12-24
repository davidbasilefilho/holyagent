---
name: catch-up
description: "@catalog"
---

# Catch up

This skill reads where earlier work stands, decides whether it still matters, and then drops it or continues it. The user's request to catch up on, resume or check in on the work is their ask for the clean-up under Drop, and for nothing beyond it: your root rules still decide every other push, merge and destructive step, and branches stay unless the user asks to delete them. <!-- O3: the decision boundary is the catch-up request and the handles recorded on the Intent; everything else proceeds as the root rules say. -->

## Does it still matter?

Decide from the repository and the host, not from memory of the task. `holyagent-cli intent show` lists the branches and pull requests this Intent recorded; start there, and fetch before reading any branch. The work has stopped mattering when any of these holds:

- Its own pull request is merged or closed (`gh pr view <number> --json state,mergedAt,closedAt`).
- The problem is already fixed on the default branch: the commits or the behavior the task set out to produce are there, and the check that showed the problem now passes.
- Someone else is further along: a pull request or branch of theirs (`gh pr list --search <terms>`) covers the same change and is open or merged.

Report what the check found in a line or two, with its evidence (the pull request state, the commit, the other pull request's link), then take the matching path. A check that settles nothing continues the work, since dropping needs evidence.

## Many at once

When the user asks to go through old work in general (old pull requests, issues, Intents, or all of them), list it all before changing anything:

1. Collect the open pull requests, the open issues and the open Intents (`holyagent-cli intent list`) of the repository. Join the ones about the same work into one item.
2. Check each item as under "Does it still matter?". An old date alone is no reason to close anything.
3. Give the user one list with what each item is, whether you would close it or keep it, and the reason with its evidence. Put the ones to close first. Leave an item you could not settle open and say what is missing.
4. Ask which ones to close, through the host's native question tool. Close only what the answer names, and give the reason on each: a comment on the pull request or issue, `--reason` on the Intent. For an item HolyAgent recorded, follow Drop with that answer as the user's words.
5. Someone else's pull request or issue is closed only when the answer names it. Branches stay.

## Drop

The work no longer matters. The result is that what the task itself created is gone and the Intent is settled, with nothing else touched. The task's own handles are the branches and pull requests `intent show` lists and the worktrees checked out on those branches. A branch, pull request, stash or worktree the Intent did not record stays, and a destructive step on it still asks the user.

1. Run `holyagent-cli intent drop --user-answer "<the user's catch-up request, in their words>"` before the first destructive step. The request is the user's own words, quoted as they wrote them, never a paraphrase, a summary or words of yours, since the mark stands for their ask. It lists the branches the clean-up may touch, frozen at that call: run it again to take in a branch recorded later.
2. Close each listed pull request that is still open and that the task opened, with a comment saying why and without `--delete-branch` (`gh pr close <number> --comment "<reason and evidence>"`). A pull request the task only took over from someone else belongs to its author: leave it open.
3. Remove each recorded worktree that holds no uncommitted change (`git worktree list`, then `git worktree remove <path>`); report one with changes and leave it.
4. Delete a branch only when the user asked for it, local or remote, as your root rules keep every branch otherwise; the final report does not offer to delete them.
5. Settle the Intent with `holyagent-cli intent close --reason "<why it was dropped, with the evidence>"`, adding `--cancel "<reason>"` when Assignments are still open. The mark ends with the close, so delete any branch the user asked for before it.

## Continue

The work still matters. Update the task's branch against its base the way the repository does, which is normally a merge of the base into the branch and never a rewrite of published history without the user's approval; the `version-control` skill holds the merge and push rules. Work in the task's own worktree, and in a cloud session never in the primary checkout. Rerun the check that proves the task, so the summary reports what the update changed.

Then give a summary the user takes in within 15 seconds, for someone who has not seen the work, in four short lines:

- What it is: the work, in one sentence.
- Where it stands: the branch, the pull request and its checks and reviews, and what the update brought in.
- What is left: the remaining steps.
- Next step: the one to take now.

Take that step unless it needs the user's decision first, in which case ask for it through the host's native question tool.
