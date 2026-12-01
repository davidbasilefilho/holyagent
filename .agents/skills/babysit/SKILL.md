---
name: babysit
description: "Use after pushing commits that trigger CI, opening or updating a pull request, or merging one. Follow CI and reviews, resolve actionable failures and feedback, and verify required checks and expected outputs after an authorized merge."
---

# Babysit delivery

Start after pushing commits that trigger CI, opening or updating a pull request, or merging one. Do not wait for another request. Record repository, ref, exact SHA, expected checks and authorized outputs. Choose the matching path. Get the expected outputs from the request and repository workflow, not from assumptions.

## Exact-revision CI and outputs

For a standalone push, follow its commit without assuming a PR or publication. For a PR, use this same check procedure for its current head and then for its resulting merge commit.

- Find runs and artifacts for that exact revision, event and ref. Use a supported watcher or a completion notification with bounded waits. Do not chase the newest run on a moving branch. Missing evidence is Unknown, active work is Pending, and a skipped check proves nothing about its behavior.
- Diagnose failures on the current attempt. Fix reversible, in-scope causes and revalidate the new exact SHA. Confirm a suspected baseline failure rather than labeling it environmental. Respect approval, permissions, required gates and the scope of any retry.
- Verify each expected output where it is delivered. A green build is not publication. If a release or package was expected, verify its exact version, revision and availability through the authoritative release or registry surface. Keep tracking until every expected item is verified or has a named blocker.
- With no PR, finish when that commit's applicable checks and expected outputs are verified or blocked. Do not create a PR or wait for a merge just to finish monitoring.

## Pull requests and merge

Bind the PR to its repository, source, base and exact head SHA. Read branch protections, required approvals and reviews, external findings, unresolved threads and mergeability. Verify reviewer claims against the exact revision, preserve review independence, fix material in-scope findings and record the evidence. Revalidate affected checks and reviews when the head or base changes. Do not reuse a green check or review from a different revision.

- Merge only within existing authorization and through the configured path, once the current head and all applicable reviews and gates are ready. Immediately before the write, recheck head, base, protection and readiness. If a gate is missing, leave the PR open and record the blocker. Do not bypass approvals or protections.
- If merge is not authorized, finish the in-scope head checks and reviews, then leave the PR open. Record the head and the missing authorization or other blocker. Do not claim post-merge work or wait for a merge the user did not request.
- After an authorized merge, verify the resulting commit on the target ref. Use that exact merge or squash SHA for post-merge CI and every expected authorized release or other output. A confirmed merge is a transition, not completion when follow-up outputs are expected. Do not use the old PR head for post-merge verification.

## State and handoff

Update the persisted Intent for durable changes in objective, constraints, contract or gate. Update affected Assignments for owner, execution state, blocker and material evidence. Preserve the recorded history.

If the turn cannot continue, use only authorized durable monitoring actually available. Record the responsible owner, repo, ref, SHA, expected checks or outputs, pending evidence and the completion condition in the affected Assignment or direct-work Intent. If no durable mechanism exists, report the blocker and say monitoring did not continue.
