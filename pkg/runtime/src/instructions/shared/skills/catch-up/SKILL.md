---
name: catch-up
description: "@catalog"
---

# Catch-up

A catch-up brings HolyAgent's Intents, pull requests, and work trees back in line with what is actually there. Start only after the previous session has stopped, beginning with `holyagent-cli state sync` and a fetch.

## What decides

Records and notes go out of date while other sessions and other people keep working, so what is in the repository and on the forge decides, not the record. A recorded check counts only while the version it ran on is still the one in use.

## Outside projects and versions

Check an outside project that this one depends on or follows only when it is named in this project's files or records. Look only at release notes and merged pull requests since the last catch-up, and only for what helps, breaks, or makes open work here unnecessary. Record the version or date checked up to.

Compare pinned languages, tools, and packages with their newest releases, and record what an update would take. Put whether to update into one question at the end, with what each update gives and costs.

## Intents and cleanup

Leave alone work that another session is doing now and work the person paused. Close finished or superseded work with the evidence for it; work that only looks finished stays open or goes into the one question at the end. `holyagent-cli intent close` closes the Intent in use, so `holyagent-cli intent use <id>` comes first. `intent park` pauses an Intent and needs the person's words.

Close your own pull request if another one replaced it, with a comment that says why; leave someone else's open. Remove a work tree when everything in it is merged or saved elsewhere, and remove a branch proven merged. Keep stashes and anything with work found nowhere else. Archive sessions rather than deleting them, and never while a session runs something or waits for the person.

## Next work

The catch-up is not the end of the turn. After it, continue with the highest-priority work that remains.
