---
name: project-records
description: "@catalog"
---

# Project records

HolyAgent keeps records of a project's work: Intents (what was asked, requirements, status), Assignments (work given to specialists), and saved hillclimbs.

## Modes

- `branch`: records are on a branch of their own (`holyagent/state` by default) in a work tree of their own, committed at every change and never on a work branch.
- `work`: `.holyagent/` is on the work branch and `holyagent-cli vcs commit` stages it.
- `local`: records stay on this machine, hidden in `.git/info/exclude`.

The mode is read from the clone's git settings, then from the person's global git settings for that repository, then from `.holyagent/config.json` on the default branch of the remote. It is never read from the copy in the work tree, so an unmerged branch cannot move the records.

## Choosing and changing the mode

In a repository without a mode, `holyagent-cli state mode --choose` comes before the first Intent. It settles clear cases by itself and otherwise returns the choices to ask the person once, without a recommendation. Without a choice, records stay `local`, except in a cloud session (`CLAUDE_CODE_REMOTE=true`): local records are lost when the session ends, so `local` is never chosen there.

Choosing `branch` in a repository the person controls is also the yes for pushing that branch, and only that one, from every session. Writing the mode into `.holyagent/config.json` on the default branch, or leaving the mode of a repository the person does not control that already tracks `.holyagent/`, needs a yes.

`holyagent-cli state mode <mode>` moves the records along. `holyagent-cli state branch <name>` moves nothing.

## Writing and syncing

Only `holyagent-cli` writes the records. Editing `.holyagent/` by hand or running git on the state branch goes around its lock and its checks.

`holyagent-cli state sync` carries the records to the remote and brings those of other machines without force, stopping on a conflict.

## What goes in a record

A record holds project facts that a stranger needs to go on with the work, in your own words. In a public repository everyone can read the records and their history, so a later correction does not take back what was pushed.

A record does not hold the person's own words, their routine, plans and use of them, other things on their computer, or other people. Those go to local notes (`holyagent-cli note add`), which stay on this machine and are seen by later sessions there. A finding made on this machine is written as a project fact ("fails on Linux with 16 GB of memory"), tied to nobody. The program refuses home folders, emails, and the git name by itself; the rest is your judgment.
