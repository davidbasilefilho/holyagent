---
name: project-records
description: "@catalog"
---

# Project records

HolyAgent stores project work records for a repository: Intents (objective, requirements, status), Assignments (work delegated to specialists), and saved hillclimbs.

## Storage modes

Records use one of three storage modes:

- `branch`: records live on a dedicated branch (`holyagent/state` by default) in its own worktree, committed on every change and never placed on work branches.
- `work`: `.holyagent/` lives on the work branch, and `holyagent-cli vcs commit` stages it alongside work commits.
- `local`: records stay on this machine only, hidden via `.git/info/exclude`, and are never committed or pushed.

Mode configuration follows this precedence: clone git config, then user global git config for that repository, then `.holyagent/config.json` on the remote's default branch. The working-tree copy of `.holyagent/config.json` is never read, so an unmerged branch cannot move records.

## Choosing and changing modes

Before creating the first Intent in a repository without a configured mode, run `holyagent-cli state mode --choose`. It settles clear cases automatically and otherwise returns options to ask the person once.

In a public repository, both `branch` and `work` publish every Intent, status, Assignment, and their entire Git history to everyone permanently. `state mode --choose` warns about this and recommends `local` on public repositories outside cloud sessions. Without an explicit choice, records stay `local`, except in cloud sessions (`CLAUDE_CODE_REMOTE=true`) where local files disappear when the container stops, so `local` is omitted there.

Choosing `branch` in a repository the person controls also authorizes creating and pushing that state branch, and only that branch, from every session, cloud included. Writing the mode into `.holyagent/config.json` on the default branch, or leaving the mode of a repository the person does not control that already tracks `.holyagent/`, requires a yes from the person.

To change settings later, `holyagent-cli state mode <mode>` moves existing records to the new mode; `holyagent-cli state branch <name>` only changes the branch name without moving records.

## Writing and syncing

Only `holyagent-cli` writes records. Hand-editing `.holyagent/` or running plain git on the state branch bypasses its lock and privacy checks.

`holyagent-cli state sync` fetches, merges, and pushes the state branch without force-pushing, stopping on conflicts.

## Records and local notes

A project record holds only impersonal technical facts about this repository that a stranger needs to continue the work, written in neutral engineering terms. In a public repository, both current records and every past commit remain publicly readable, so editing a record later does not erase what was already pushed.

Never write any of the following into any record field (objective, requirements, status, Assignment briefs or reports, close reasons, or cleanup/audit records):

- direct quotes or wording from the person in any language, or timestamps and personal reasons for when they spoke;
- their routine, games, breaks, AI plan or quota limits, passwords or sudo incidents, or personal machine details;
- names of other repositories, private projects, or cross-repository threads;
- live thread, conversation, or scratchpad identifiers;
- details about other people or facts copied from local notes.

Put personal, cross-project, and machine-specific facts only in local notes (`holyagent-cli note add`), which stay on this machine and are read by later sessions there. Express machine findings relevant to the project as impersonal technical facts (for example, "fails on Linux with 16 GB of memory").

On write, and again via redaction during `state sync`, `holyagent-cli` automatically refuses home folders (Unix, macOS, Windows, and WSL paths), email addresses, the git author name, unambiguous secrets and credentials (tokens, API keys, private key headers), and live session, thread, conversation, or scratchpad identifiers. Everything else—quotes, routine, plan use, other project names, and personal context—relies on your judgment.
