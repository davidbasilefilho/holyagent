---
name: update
description: "@catalog"
---

# Update HolyAgent

A session keeps the HolyAgent it started with, so an update reaches it only in a new session, or in the same one where the interface has started it again since. This skill updates HolyAgent with no work lost on the way: it writes the open work of every session into the state, checks it, updates, and closes the sessions it wrote down. The user's request to update is their ask for these steps and for nothing beyond them. When they only want to know whether there is a new version, run `holyagent doctor` and answer.

## Find the sessions

List the sessions that use HolyAgent in every project, the stopped ones included, with what the host offers: in T3 Code `t3_thread_list` with `allProjects`, page by page; elsewhere the host's own list of sessions or agents. Where it offers none, work with this session and the open Intents, and tell the user which sessions you cannot see. Keep the ones with work open: a request not finished, code not pushed, a pull request being followed, a question waiting.

## Write down each one's work

The record goes to the project the session worked in: run `holyagent-cli` from that project's folder and follow the `state-mode` skill. A new session has to be able to go on from it alone, so it holds:

- each request as its points, not quoted, with its limits and the decisions taken;
- what is done, and the code that is not pushed, by branch;
- the pull requests the session followed, because closing it ends that;
- the next step, what waits for the user, and whether they told it to stop.

Ask a session that is working to finish its current step, write its own record and end its turn. For a stopped one, read its conversation and write the record yourself, without waking it.

## Check, then update

1. Compare each record with the end of its conversation, and correct what is missing. Run `holyagent-cli state sync` in each project that keeps its state on a branch.
2. Run `holyagent doctor`: it lists the integrations that are on, the ones that are off and the command for each install that is behind. Update every one that is on, one at a time, and leave the others off. The commands are `holyagent update` for Pi and the global commands, `claude plugin update holyagent@holyagent --scope <its scope>` for Claude Code, and `npm install -g holyagent@<channel>` followed by `holyagent setup agy` or `holyagent setup codex` for those two. Keep the release channel the user has. A cloud session gets its version from the environment, so there a new session is the update.
3. Confirm the new version with `holyagent doctor`. When the update fails, close no session, and report the failed line with its fix.

## Close the sessions

Settle each session whose record you checked, the way its interface allows: `t3_thread_organize` with `settle` in T3 Code, archive where that exists. That keeps the conversation and can be undone; never delete one. Where the interface has neither, name the ones the user can close.

Leave open, and say why, a session whose record failed, one with a command running and one that waits for the user's answer. This session closes last, after its report.

## Report

Say which version each integration has now and which integrations are off, then list each project with its open work and what waits for the user, and the sessions left open. End by saying that the work goes on in a new session in each project, and that asking it to take things up again is enough, because the `catch-up` skill starts from the state. Ask through the host's native question tool only what one of these steps could not settle.
