---
name: catch-up
description: "@catalog"
---

# Catch up

Old notes and task dates go stale while work moves on in other sessions or on the forge. Always reconcile against live repository and forge state before closing or resuming anything.

## Check reality first

Sync state (`holyagent-cli state sync`), fetch the repository, inspect open Intents (`intent list`, `intent show`), and check open pull requests or patches on the forge (`gh pr view` / `gh pr list` on GitHub, or the forge's equivalent). Trust a recorded verification only while the version it ran on still matches; when you re-verify something, record the version and whether it was actually run or only read in the source so the next session does not check it again.

Glance briefly at the outside projects whose changes matter to this one, taking only those already named in this project's files, remotes, or records. Look only at what changed since the last catch-up through release notes and merged pull requests, and only for what helps, breaks, or makes open work here unnecessary, keeping it a quick check rather than a study. Record what you checked and up to which version or date so the next catch-up starts there, turn anything useful into recorded work or a suggestion to the person, and get the person's yes before sending anything to another project.

Compare pinned languages, tools, and packages with their newest releases without updating them. Read release notes from each pinned version onward for what the project must change, record what is behind and what updating takes, and continue. To keep work moving, ask once at the very end whether to update them, stating what each gains and costs. After approval, make each update and its code edits a separate small change verified by project checks.

Leave parked work, stopped work, and anything with recent activity from another live session alone so you do not collide with active work or reverse a deliberate pause.

## Closing without collateral damage

- **Intents**: `holyagent-cli intent close` takes no `<id>` and always closes the active Intent—select it with `holyagent-cli intent use <id>` first. To pause an Intent instead, use `intent park` (or `assignment snooze`) with `--user-answer`; `intent snooze` does not silence the running-assignment stop reminder.
- **Pull requests**: close superseded pull requests of the person's own with a comment carrying the reason and evidence, never passing `--delete-branch`. Leave someone else's pull request open—even if taken over—unless the person explicitly names it.
- **Worktrees and branches**: remove recorded worktrees (`git worktree remove`) only when clean of uncommitted changes. Leave unrecorded branches, stashes, and worktrees alone; deleting any local or remote branch needs the person's yes.
- **Sessions**: where the host manages sessions, archive settled sessions and snooze paused ones—never delete sessions or settle one running a command or waiting on the person.

If items look finished without decisive evidence, batch them into one question for the person. Update the remaining records and continue the highest-priority runnable work.
