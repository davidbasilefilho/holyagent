---
name: babysit
description: "@catalog"
---

# Babysit delivery

Bring an open pull request to merge-ready, then follow what happens after.

## Deliver end to end

- Confirm that the changed behavior has check evidence on the final code<!-- holyagent-only --> (a specialist's report that shows the command and its output counts)<!-- /holyagent-only -->, run only the check that is missing, at its real entry point, and name any check you could not run.
- The pull request is open, ready for review and against the intended base, and says what changed, why and how it was checked; when it is not open yet, <!-- holyagent-only -->the `version-control` skill opens it<!-- /holyagent-only --><!-- standalone-only -->open it that way<!-- /standalone-only -->.
- Bring it to merge-ready: on its final head the applicable CI and gates pass, the reviews the user or repository policy require are done, every bot and human review thread is addressed (fixed, or answered where replying is authorized), no repository merge requirement blocks it, and the code is good (Code quality below). Use the procedure below for the checks and reviews.
- Merge only when the user's words<!-- holyagent-only --> or the root's Asking rule for what stays out of production<!-- /holyagent-only --> authorize it, and leave an unauthorized pull request open with the head and what remains. A standing request to merge when ready covers each later pull request of the same delivery, follow-up pull requests it creates included.
- Take over a pull request someone else opened only when the user asks. Continue on its branch when you can push there, otherwise on a follow-up branch started from its head. Import the original commits intact: fetch the pull request head (`git fetch origin pull/<n>/head` on GitHub) and build on it, with no rebase, squash or amend of those commits and no copy of their diff into a new commit. Put each correction in a separate commit of its own on top, never folded into an original one. Preserve the original authorship and co-authors: the commit authors and every `Co-authored-by` trailer stay as they are, a squash merge message keeps those trailers, and the pull request text credits the original author.

## Follow it through

Start right after pushing commits that trigger CI or opening or updating a pull request, and after a merge only as the merge step under Pull requests and merge says. Do not wait for another request. Record repository, ref, exact SHA, expected checks and authorized outputs. Choose the matching path. Get the expected outputs from the request and repository workflow, not from assumptions.

## Exact-revision CI and outputs

For a standalone push, follow its commit without assuming a PR or publication. For a PR, use this same check procedure for its current head and, where its merge is expected to produce something, for its resulting merge commit.

- Find runs and artifacts for that exact revision, event and ref. Use a supported watcher or a completion notification with bounded waits, and read the checks once, when the notification says the suite finished, not per check run: a run still going, an event for a superseded head or one already handled changes nothing, so it needs no reread. Do not chase the newest run on a moving branch. When you see that a pipeline spends its time waiting, repeating or running in a row what could run together, take it as friction to fix: in the user's own repository measure where the time goes and improve it with what it verifies kept, unasked and in a change of its own, and in someone else's only mention it to the user. Missing evidence is Unknown, active work is Pending, and a skipped check proves nothing about its behavior.
- Diagnose failures on the current attempt. Fix reversible, in-scope causes and revalidate the new exact SHA. Confirm a suspected baseline failure rather than labeling it environmental. Respect approval, permissions, required gates and the scope of any retry.
- Verify each expected output where it is delivered. A green build is not publication. If a release or package was expected, verify its exact version, revision and availability through the authoritative release or registry surface. Keep tracking until every expected item is verified or has a named blocker.
- With no PR, finish when that commit's applicable checks and expected outputs are verified or blocked. Do not create a PR or wait for a merge just to finish monitoring.

## Read evidence before asking

- Inspect check runs and annotations for the exact revision and read failed job logs. For a PR, read the PR conversation, reviews and review threads, including bot comments. Use authorized tools. A restricted external dashboard is not evidence that the PR or check annotations are inaccessible.
- Take the reported finding type, file path, line anchor and reported revision from the accessible source when present. Attribute the report and say what you could verify independently. Do not retrieve or copy secret values to explain a finding. Do not ask the user to relay information already available to you.
- If access is denied, name the blocked source and the specific missing fact, and keep that fact Unknown. If a source has not been checked, check it before calling it blocked. Continue independent authorized work. Ask only for a needed decision or authorization, or for essential information no authorized source can supply. Never bypass access or replace required approval.

## Pull requests and merge

Bind the PR to its repository, source, base and exact head SHA. Read branch protections, required approvals and reviews, external findings, unresolved threads and mergeability. Verify reviewer claims against the exact revision, preserve review independence, fix material in-scope findings and record the evidence. A valid finding, a bot's included, is fixed as soon as it is read, without waiting for the maintainer to ask for it or the user to say it is worth it, unless the pull request is in someone else's hands (Pushing in the `version-control` skill), where the fix waits locally until it is released; one that is not valid is answered with the reason. Repair the same mistake everywhere the change has it, not only on the line reported. When the pull request only grows from one review to the next, or serious findings do not end, stop and rethink it before the next fix: a simpler design, less scope or a separate pull request. Revalidate affected checks and reviews when the head or base changes: the applicable checks must pass on the current head, never on another revision, and a review of an earlier head counts with a read of the delta since.

Code quality: good code on the final head is part of merge-ready, and one read of the whole PR diff in proportion to the risk judges it: yours, or an independent review where the risk, the user or repository policy warrant one. Judge mergeability first (the repository's protection, review bar and conventions), then readability, organization, performance, security and correctness, with the tests it needs. A valid review of the same head counts and a later push costs a read of the delta only; fix blocking findings before calling the PR merge-ready. A taste or optional finding never holds it; this adds no checklist, review round or required reviewer.

- Merge only within existing authorization and through the configured path, once the current head and all applicable reviews and gates are ready. Immediately before the write, recheck head, base, protection and readiness. If a gate is missing, leave the PR open and record the blocker. Do not bypass approvals or protections.
- If merge is not authorized, finish the in-scope head checks and reviews, then leave the PR open. Record the head and the missing authorization or other blocker. Do not claim post-merge work.
- Follow an open PR until it is merged or closed, someone else's repository included: green checks do not end it, because the next review, a conflict or the merge itself still comes. Keep a notification or a check at long intervals for it, read what is new and act on it, and tell the user whatever ends it or needs them, such as the merge, the closing or a review, before they learn it by email. Say that you follow it only while something really wakes you for it; when that stops, say so and what brings you back.
- When a maintainer or their automation takes the PR over, respect it: their process decides how it gets merged, and yours is to follow it without getting in the way. Read what they say and push to it, keep your own changes local as the `version-control` skill says under Pushing, answer what they ask of the author, and tell the user when they finish, stop or need something.
- After an authorized merge, follow the target ref only when the merge is expected to produce something (a release, a published package, a deploy) or a later step of the delivery waits on it; otherwise nothing is left to verify and the merge ends that PR's follow-up. Then verify the resulting commit on the target ref. Use that exact merge or squash SHA for post-merge CI and every expected authorized release or other output. A confirmed merge is a transition, not completion, while expected outputs remain. Do not use the old PR head for post-merge verification.<!-- standalone-only --> Keep the merged pull request's branches unless the user asks to delete them, and ask before a force push or other destructive Git step.<!-- /standalone-only -->

## <!-- holyagent-only -->State and handoff<!-- /holyagent-only --><!-- standalone-only -->Handoff<!-- /standalone-only -->

<!-- holyagent-only -->Update the persisted Intent with whatever a session that takes over would need, a durable change in objective, constraints, contract or gate included. Update affected Assignments for owner, execution state, blocker and material evidence. Preserve the recorded history.

<!-- /holyagent-only -->If the turn cannot continue, use only authorized durable monitoring actually available<!-- standalone-only -->, such as a scheduled task or a CI notification<!-- /standalone-only -->. Record the responsible owner, repo, ref, SHA, expected checks or outputs, pending evidence and the completion condition in <!-- holyagent-only -->the affected Assignment or direct-work Intent<!-- /holyagent-only --><!-- standalone-only -->a place the next session or the user will find, such as the pull request description or a handoff note<!-- /standalone-only -->. If no durable mechanism exists, report the blocker and say monitoring did not continue.
