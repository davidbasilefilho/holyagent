---
name: update
description: "@catalog"
---

# Update HolyAgent

## When to update

A notice of a newer version does not start an update on its own. Other open sessions may be in the middle of work, so tell the person and let them decide.

A session keeps the version it started with until a new one begins. In a cloud session, starting a new session is the update.

## Saving open sessions

Before updating anything, save whatever open sessions hold only in themselves, such as unpushed changes, pull requests they follow, and steps still to do. Put project state into the project's records and run `holyagent-cli state sync`; put state tied to this computer into local notes. Read stopped sessions from their transcripts instead of waking them up to ask.

## Running the update

`holyagent doctor` shows what is installed, behind, or wrongly set for each host, with the exact command for each. `holyagent update` updates npm and Pi installs, takes `--version` and `--dry-run`, and refuses to go back to an older version. Other hosts use the command `holyagent doctor` prints. Integrations that are off stay off, and the release channel stays as it is.

## After updating

Run `holyagent doctor` again afterwards. Close sessions only when the update worked and their work is saved, keeping any session open if it is running something or waiting for the person. Close your own session last.
