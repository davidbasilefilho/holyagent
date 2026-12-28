---
name: catch-up
description: "@catalog"
---

# Catch up

This skill takes earlier work up again from HolyAgent's state: it finds out what became of each piece, closes what is finished, brings the records up to date and goes on with the rest. The user's request, in whatever words, is their ask for all of that and for nothing beyond it: your root rules still decide every push, merge and destructive step. <!-- O3: the decision boundary is stated once, with what stays the user's. -->

Take the scope from the request. One piece of work named or meant: that one. A general one ("catch me up", "I'm back", "let's go on"): everything open in the project. A question that only asks where things stand ("what happened to this?") gets its answer first; then go on with the rest, unless the user only wanted to know or told you to stop.

## Read the state

Run `holyagent-cli state sync`, then `holyagent-cli intent list`, and read the status of each open Intent in scope with `holyagent-cli intent show <id>`, which also lists the branches and pull requests it recorded. Add the user's own open pull requests, patches and issues that no Intent holds, and join what is about the same work. Where a record lacks something the work needs, read the conversation it came from when the host lets you.

## Does it still matter?

Decide from the repository and the host, not from memory of the task or its date. Fetch before reading any branch. The work is finished when one of these holds:

- Its own pull request is merged or closed (`gh pr view <number> --json state,mergedAt,closedAt`).
- The problem is already fixed on the default branch: the commits or the behavior the task set out to produce are there, and the check that showed the problem now passes.
- Something replaced it: a later Intent, or a pull request or branch of someone else (`gh pr list --search <terms>`), covers the same change and is open or merged.

The commands here are GitHub's. On another forge, a mailing list or a patch site, use its own tool or page for the same step.

Work that none of these settles goes on. Leave alone, and say so, what the user told you to stop or parked, what waits for their answer, and what another live session may be doing (recent activity suggests it).

## Close what is finished

Close it yourself when the evidence is there, with the reason and its link on each. Ask through the host's native question tool only about what looks finished and has no evidence, all in one question.

1. Close each pull request, patch or issue of the user's that is still open, with a comment saying why and without `--delete-branch` (`gh pr close <number> --comment "<reason and evidence>"`). Someone else's, one the task only took over included, stays open unless the user names it.
2. Remove each recorded worktree that holds no uncommitted change (`git worktree list`, then `git worktree remove <path>`); report one with changes and leave it. An unrecorded branch, stash or worktree stays.
3. Delete a branch only when the user asked for it, local or remote. Where the work left branches that are worth removing, suggest it with the reason and the risk, as your root rules say, and remove them only on a yes.
4. Settle the Intent with `holyagent-cli intent close <id> --reason "<why, with the evidence>"`, adding `--cancel "<reason>"` when Assignments are still open.
5. Settle the sessions whose work is over, those an agent opened included, the way their interface allows: `t3_thread_organize` with `settle` in T3 Code, archive elsewhere. Snooze one whose work is paused. One that runs a command or waits for the user's answer stays as it is, and none is deleted.

## Update the records

Correct what is out of date in the Intents that stay open, and add what they lack: the requirements, what landed, the limits, the next action. Then run `holyagent-cli state sync` again.

## Go on

Take up what can move now, the most urgent first (the earliest release, then the latest activity), without asking which. Update its branch against its base the way the repository does, which is normally a merge of the base into the branch and never a rewrite of published history without the user's approval; the `delivery` skill holds the merge and push rules. Work in the task's own worktree, and in a cloud session never in the primary checkout. Rerun the check that proves the task, then take its next step, unless that step needs the user's decision.

Before you start, say in a line or two what you closed and what you took up. The final report is for someone who has not seen the work:

- Closed: each piece and why.
- Going on: what the work is, where it stands and its next step.
- Waiting for you: each decision or access, and what it holds up.
