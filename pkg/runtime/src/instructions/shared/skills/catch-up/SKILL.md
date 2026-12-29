---
name: catch-up
description: "@catalog"
---

# Catch up

HolyAgent records work as Intents. A catch-up brings a project's Intents, pull requests, and work trees back in line with what is really there.

## Starting

Start a catch-up only after the previous session has stopped. `holyagent-cli state sync` and a fetch come first.

Records and notes grow old while other sessions and other people go on, so what is really in the repository and on the forge decides, not the record. A recorded check counts only while the version it ran on is still the one in use.

## Outside projects

Look at an outside project that this project depends on or follows when it is named in this project's files or records. Check only what changed since the last catch-up in release notes and merged pull requests, and keep only what helps, breaks, or makes open work here unnecessary. The record says up to which version or date it was checked.

When this project carries changes of its own on top of another project, as a fork with patches does, check every carried change against what the original has done since: whether it was taken in, replaced, or solved another way, which a tool that compares patches does not see. Tell the person, without asking, which carried changes are no longer needed and why, how many stay, and which were compared only by a tool or not at all.

## Pinned releases

Compare pinned languages, tools, and packages with their newest releases, and record what an update would take. Put whether to update into the one question at the end, with what each update gives and costs.

## Intents

Close finished or superseded work with the evidence for it. Work that only looks finished stays open or goes into the one question at the end. Leave alone work that another session is doing now and work the person paused.

`holyagent-cli intent close` closes the Intent in use, so `holyagent-cli intent use <id>` comes first. `intent park` pauses an Intent and needs the person's words.

## Pull requests, work trees, and sessions

Close your own pull request if another pull request replaced it, with a comment that says why. Leave someone else's pull request open.

Remove a work tree when everything in it is merged or saved elsewhere, and remove a branch proven merged. Keep stashes and anything with work found nowhere else.

Archive a session rather than deleting it, and do not archive one while it is running something or waiting for the person.

## After the catch-up

After the catch-up, continue with the highest-priority remaining work. The catch-up is not the end of the turn.
