# State files

HolyAgent remembers its work in small JSON files under `.holyagent/`, one per record. An **Intent** records what you asked for. An **Assignment** records one piece of work under it. Because they are files, another session or another tool can pick the work up where it stopped.

Look at them with `holyagent-cli status`, `intent show` and `assignment show`. Change them only through the CLI, never by hand. Which folder or branch they live in is your choice: see [Where your task records live](usage.md#where-your-task-records-live).

## What is in the folder

| Record     | Path below `.holyagent/`                                                               |
| ---------- | -------------------------------------------------------------------------------------- |
| Intent     | `intents/<slug>-<id without intent->/intent.json`                                      |
| Assignment | `intents/<intent folder>/assignments/<role-task>-<slug>-<id without assignment->.json` |
| Branch     | `intents/<intent folder>/branches/<id without branch->.json`                           |
| Pull       | `intents/<intent folder>/pulls/<id without pull->.json`                                |
| Hillclimb  | `hillclimbs/<name>.json`                                                               |

A file name leaves out the kind, because the folder already says it. The id inside the record, and in every command, is whole: `intent-0mg8k2x1a-7f3q`. The role task is the agent's role, such as `worker-implementation`. An empty slug leaves out its hyphen.

A [hillclimb](hillclimbs.md) travels with the state, but your approval of it does not. Approvals stay in `holyagent/hillclimb-approvals.json` of the clone's git common directory, or in the state folder's `local/hillclimb-approvals.json` when the folder is not a Git repository. That way no checkout, fetched branch or commit can bring its own approval. `hillclimbs/` must be a real directory; a link or a file in its place is refused before anything is read or written.

## Editing records

`intent update` and `assignment update` change one field or one list item at a time. You can make several changes in one call, and they apply together or not at all. The record is checked as a whole before anything is written.

| Record     | Lists you can edit                                                                                                                    | Flags                                                                                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intent     | `requirements`, the goal's assumptions and the lines of the status                                                                    | `--add-requirement`, `--remove-requirement`, `--remove-requirement-at`, `--replace-requirement <n=text>`. For assumptions, `--assumption` adds one and the rest follow the same shape, as `--replace-status-line <n=text>` and its siblings do |
| Assignment | `scope`, `constraints`, `criteria`, `evidence`, `ownershipPaths`, `operationalResources`, `dependencies`, `independentFrom`, `serves` | `--add-<list>`, `--remove-<list>`, `--remove-<list>-at`, `--replace-<list>`                                                                                                                                                                    |

You remove an item by its position or its exact text. Positions count from 1, and always mean the list as it was before the call.

An Assignment's `objective`, `followUpOf` and `screen` are single values, and `--clear-follow-up-of` clears the second. An Intent's `status` is one value too: `--status` replaces it whole.

Over JSON (the internal `scripts/holyagent.js`), a list takes `{"add": [item], "remove": [position or text], "replace": [{"at": n, "with": item}]}`. On an Intent the fields are `editRequirements` and `editAssumptions`; on an Assignment, the list's own name. `requirements` replaces the whole list, and `[]` clears it.

An edit is refused when it is ambiguous or does nothing: replacing the whole list and editing items at once, naming an item twice, a position outside the list, a text that matches no item or several, or a change that leaves the list as it was.

### What you cannot edit

Some fields belong to other commands, and an edit that names one is refused with the reason.

- **On an Intent:** `slug`, which names the folder, and `createdAt`. `revision` moves only with a material update or a reopen. `state` and `closeReason` belong to `intent close` and `intent reopen`, `council` to `intent council`, `baseline` to `intent baseline`, and `snooze` and `parked` to their own commands. `goal` is changed through the flags for its criteria and assumptions.
- **On an Assignment:** `roleTask`, `intentId`, `intentRevision`, `slug`, `state`, `specialist`, `result`, `acceptance`, `usage`, `snooze`, `council` and `createdAt`. Dispatch, start, record, close and accept own them.

### When an Assignment can still change

Only a Ready Assignment can be edited, under an open Intent and planned against its current revision. Once dispatched, it is the brief its agent holds and what its result is judged by. Editing a Running one fails with `InvalidTransition` (exit 3); stop it and plan a follow-up with `followUpOf`. In a finished one you can only change the wording, with `--objective`, `--replace-scope` and `--replace-constraint`, for example when a record quotes someone or holds something private.

An edited Assignment must still be a valid one. A writer needs an ownership path or an operational one, criteria and evidence labels are unique, there is at least one criterion, everything it refers to exists in the Intent, and it cannot depend on itself, directly or in a circle. A closed Intent cannot be updated, and a change to its goal criteria counts as material.

## When an Intent is meant to ship

`ship` says when you plan to deliver an Intent: a release version such as `0.5.1`, `future` for a later release you have not chosen, or `whenever` for something with no priority.

Set it with `--ship <value>` on `intent create` or `intent update`, and remove it with `--clear-ship` (`"ship": null` over JSON). It is a plan, not a requirement, so changing it does not move the revision. `status` lists open Intents by it: the earliest release first, then `future`, then `whenever`, then those without one.

To require it in a project, turn on [`intents.requireShip`](settings.md#the-groups). Then `intent create` without `--ship`, and `--clear-ship`, are refused with `ShipRequired`. Open Intents that already lack one are marked, never blocked.

## Who did the work

An Assignment records this in two parts.

**`role`** is what the root said the agent would be, in its own words: `--role '<name> for <focus>'`, for example `security reviewer for the setup undo paths`. It holds the `name`, an optional `focus`, and the `kind` of work (`reader`, `writer`, `visual` or `inspector`), which comes from the route so it always matches the agent's tools. Without a statement, the name comes from the role task (`implementation worker`). You can edit it while the Assignment is Ready.

**`specialist`** is the launch as it ran: the agent id, the `tier` and `kind` of the base agent when the launch named it, the `model` and the `effort`. When the launch passed no model or effort, you see the agent's default. It also keeps the `dispatchedTier` that dispatch suggested and, when the launch went above it, the `raiseReason` that `assignment raise` recorded.

On Pi and Codex the record also names the `host`, and the model and effort are that host's own, such as `openai-codex/gpt-6.3-astra` at `xhigh`. They come from the launch. Failing that, Pi uses the dispatched route or the `pi.routes` row, and Codex uses the installed profile of the agent, `agents/holyagent-<agent>.toml`.

You see `unknown` when nothing says what ran: when `pi.enable` is false, when there is no readable profile, or in a record from before these fields existed. An older Codex record whose agent id has an unusual form may still show a Claude model name.

## What the work cost

Closing an Assignment in Claude Code also measures what its agent used, from its transcript in the Claude projects folder. The figures go in `usage`:

| Field              | Meaning                                                                 |
| ------------------ | ----------------------------------------------------------------------- |
| `input`            | Uncached input tokens                                                   |
| `cacheRead`        | Tokens read from the cache                                              |
| `cacheWrite`       | Tokens written to the cache                                             |
| `output`           | Output tokens                                                           |
| `calls`            | Model responses, each counted once                                      |
| `apiEquivalentUsd` | What those calls would cost through the API at the vendors' list prices |
| `unpricedCalls`    | Calls whose model has no listed price, left out of the cost             |

The cost is for comparing work. It is not a bill. `status` and `intent show` add the figures up per Intent, and `assignment show` prints one Assignment's. No instruction, route or reminder reads them.

The record holds only numbers, never the transcript's path or text. Nothing is recorded, and the close goes ahead, when the transcript is missing, unreadable, empty or over 64 MiB. Pi, Codex and workflow agents are not measured.

## What the council did

When the optional [council](settings.md#council-keys) takes part, an Assignment or an Intent keeps a `council` list with one step per run: `{ member, role, launch, startedAt, finishedAt?, outcome, result }`.

- `member` is `claude`, `pi` or `codex`, and `role` is `delegate`, `review` or `opine`.
- `launch` holds the `host`, `provider`, `model`, `effort` and `profile`. The host must be the member.
- `outcome` is how the run was judged: `accepted`, `rejected`, `failed` or `stopped`.
- `result` is what came back, or why it failed.

Steps are added one at a time, by `assignment council <id>` in any state of the Assignment, and `intent council [id]` on an open Intent. An Intent takes only `opine` steps, because a delegate or a review belongs to the Assignment it served. `assignment update` and `intent update` refuse the field, and a step with unknown fields is refused.

Over JSON, pass the step as `--input '<json>'` or on standard input. The agent CLI takes flags: `--member`, `--role`, `--provider`, `--model`, `--effort`, `--profile` (default `normal`), `--started-at`, `--finished-at`, `--outcome` and `--result`. The list is a record only; nothing reads it to choose or decide.

## Carrying the state branch

In `branch` mode every change is committed on the state branch. That puts nothing on the remote yet, so a session records its work whatever branches it may push. `holyagent-cli state sync` carries that branch to and from `origin`:

1. It commits any pending records, and stops if the state worktree has other uncommitted changes.
2. It fetches `origin/<state branch>`. A clone that has no state branch yet makes its worktree from the remote one (`how: checkout`).
3. If the remote is ahead, it fast-forwards. If both moved, it merges (`how: merge`).
4. It pushes what the remote lacks, with a plain `git push`. It never forces, and no repository hook runs.

Choosing `branch` in your own repository is your yes to that push, for every session and for this branch alone. A cloud session that may push one work branch pushes the state branch too, because its records would otherwise be lost with the container.

| What went wrong                                         | What happens                                                                                                                            |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| The merge conflicts, or the histories share nothing     | The merge is aborted, your branch stays as it was, and it exits 3 naming the files. Resolve them in the state worktree and run it again |
| The remote rejects the push (protection, a server hook) | It exits 3 with the remote's own words                                                                                                  |
| The network or the sign-in fails                        | It exits 4                                                                                                                              |

The result gives `mode`, `branch`, `remote`, the number of commits `pulled` and `pushed`, `how`, `head` and a `note` that says what moved.

In `work` mode, pushing the work branch carries the records. In `local` mode they stay out of Git. In both, the command only says so and exits 0.

## Sharing records between versions

Update HolyAgent on every clone before you share a state branch. An older CLI refuses a record with a field it does not know, such as `usage`, `ship` or `host`, and reports renamed files as misplaced. The other way round is safe: a newer CLI reads older records as they are.

### Older file names

File names used to repeat the kind (`intents/<slug>-intent-<id>/`, `branches/branch-<id>.json`). The first command of a newer CLI renames them in place. In `branch` mode that is one commit, `chore(state): rename <n> records without their kind`; in the other modes nothing is committed.

It is safe to interrupt, because the next run finishes it and both names can be read meanwhile. If the lock is busy or the folder cannot be written, the names wait for later.

Two cases need you. If one record exists under both names with different content, the command fails with both paths, and nothing more moves until you delete one copy. Identical copies become one by themselves. A file that cannot be read, or that never followed the old naming, stays where it is and is reported.
