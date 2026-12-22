# State files

HolyAgent keeps one JSON file per record under `.holyagent/` (where the state mode puts the folder, see [decisions.md](../reference/decisions.md)).

## Names

A folder or file name leaves out the kind its parent folder or role prefix already names. The ids inside the records, and in every command's input and output, are unchanged (`intent-0mg8k2x1a-7f3q` stays whole).

| Record     | Path below `.holyagent/`                                                               |
| ---------- | -------------------------------------------------------------------------------------- |
| Intent     | `intents/<slug>-<id without intent->/intent.json`                                      |
| Assignment | `intents/<intent folder>/assignments/<role-task>-<slug>-<id without assignment->.json` |
| Branch     | `intents/<intent folder>/branches/<id without branch->.json`                           |
| Pull       | `intents/<intent folder>/pulls/<id without pull->.json`                                |
| Hillclimb  | `hillclimbs/<name>.json`                                                               |

The role task is the agent name, as in `worker-implementation`. An empty slug leaves out its hyphen.

A hillclimb record travels with the state (see [hillclimbs.md](hillclimbs.md)), but the clone's approval of it does not: approvals are kept in `holyagent/hillclimb-approvals.json` of the clone's git common directory, never in the state folder, so no checkout, fetched state branch or work commit can supply one. A folder that is not a git repository keeps them in `local/hillclimb-approvals.json` of the state folder. `hillclimbs/` must be a real directory: a link or a file in its place is refused before anything is read or written.

## Editing records

A root changes a record through the CLI, never by writing or reading its file. `intent update` and `assignment edit` change one field or one list item at a time, several in one call, applied together or not at all; the record is checked as a whole before anything is written. Positions count from 1 and always refer to the list as it was before the call.

| List                                                                                                                                              | Edits                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intent: `requirements`, assumptions of the goal                                                                                                   | append, remove by position or exact text, replace one (`--add-requirement`, `--remove-requirement`, `--remove-requirement-at`, `--replace-requirement <n=text>`; assumptions: `--assumption` appends, the rest alike) |
| Assignment: `scope`, `constraints`, `criteria`, `evidence`, `ownershipPaths`, `operationalResources`, `dependencies`, `independentFrom`, `serves` | the same, as `--add-<list>`, `--remove-<list>`, `--remove-<list>-at`, `--replace-<list>`; `objective`, `followUpOf` (`--clear-follow-up-of` clears it) and `screen` are single values                                 |

Over JSON a list takes `{"add": [item], "remove": [position or text], "replace": [{"at": n, "with": item}]}` (`editRequirements`, `editAssumptions` on an Intent; the list's own name on an Assignment). `requirements` still replaces the whole list and `[]` clears it; combining it with item edits is refused as ambiguous, and so is an edit that names an item twice, a position outside the list, a text that matches none or several items, or a change that leaves the list as it was.

An Intent's `status` is one value, not a list: `--status` (`status` over JSON) replaces it whole and is not material.

An Intent's `ship` says when it is meant to ship, as exactly one of a release version (`0.5.1`), `future` (a later release, not chosen yet) or `whenever` (no priority, when there is time). It is optional and a plan, not a requirement: `--ship <value>` sets or changes it at `intent create` and `intent update` (`ship` over JSON), `--clear-ship` (`"ship": null` over JSON) removes it, and neither moves the revision. A record without `ship` decodes and behaves as before, and nothing is migrated; like `usage`, the field is new, so a clone still on an older CLI refuses a record that carries it (the strict decode names the field), which is one more reason to update every clone's plugin before sharing the state branch. `intent show`, `intent list`, `status` and the session-start context print it, and `status` lists the open Intents by it: specific releases from the earliest, then `future`, then `whenever`, then those with none. The project setting `intents.requireShip` (off by default, see [settings.md](settings.md)) makes it required: `intent create` without `--ship` and `--clear-ship` are refused with `ShipRequired`, which names the accepted values, and `status` and the session-start lines mark the open Intents that lack it. An Intent that already exists without one is marked, never refused, until a ship timing is set.

What never changes is refused with the reason:

- Intent: `slug` (names the folder), `revision` (moves only with a material update or a reopen), `state` and `closeReason` (`intent close`, `intent reopen`), `createdAt`, `snooze`, `parked`, `council` (`intent council`), `goal` (its criteria and assumptions have their own flags) and `baseline` (`intent baseline`); the id only names the record.
- Assignment: `roleTask`, `intentId`, `intentRevision`, `slug`, `state`, `specialist`, `result`, `acceptance`, `usage`, `snooze`, `council` (`assignment council`) and `createdAt`: dispatch, start, record, close and accept own them.

An Assignment also records who did the work, in two parts. `role` is the role the root stated in its own words when it created the Assignment (`--role '<name> for <focus>'`, for example `security reviewer for the setup undo paths`), stored as a short `name`, a `kind` of work (`reader`, `writer`, `visual` or `inspector`, from the route, so it cannot disagree with the agent's tools) and an optional `focus`; with no statement the name is derived from the role task (`implementation worker`). It is editable on a Ready Assignment, like the objective. `specialist` holds the launch as it ran: the agent id, the base agent's `tier` and `kind` when the launch named it (`--type`, or the `subagent_type` the hook saw), the `model` (`sonnet` or `opus`; an older record may hold `haiku`) and the `effort` the launch passed, else the base agent's default. It also keeps the `dispatchedTier` that dispatch printed and, when the launch went above it, the `raiseReason` that `assignment raise` recorded. A record written before these fields existed decodes unchanged and shows both as `unknown`.

Closing an Assignment also measures what its agent spent, and only measures. Under Claude Code, `assignment close` (and `assignment accept --report`, where it closes) reads the agent's subagent transcript from the Claude projects folder (`projects/<project>/<session>/subagents/agent-<id>.jsonl`, the current session first) and records `usage` on the Assignment: `input` (uncached), `cacheRead`, `cacheWrite` and `output` tokens, `calls` (model responses, each counted once), and `apiEquivalentUsd`, what those calls would cost through the API at the vendor list prices of the price table (`packages/core/src/pricing`), a figure for comparing work and not a bill; `unpricedCalls` counts calls whose model has no listed price and so is left out of the cost. The record holds numbers only, never the transcript's path or text, so it stays portable. It is optional: Pi and Codex give no per-agent totals cheaply, a workflow agent has no transcript of that name, and a transcript that is missing, unreadable, over 64 MiB or empty records nothing, and the close goes ahead either way. A record without `usage` decodes unchanged. `status` and `intent show` sum the figures per Intent (with `agents`, the number measured) and `assignment show` prints the Assignment's; no instruction, route or reminder reads them.

An Assignment and an Intent can also hold a `council` list, the record of what the optional council did (see [settings.md](settings.md#council-keys)): one step for each run of a member, which is another integration's model run in its own harness. A step is `{ member, role, launch, startedAt, finishedAt?, outcome, result }`: `member` is `claude`, `pi` or `codex`, `role` is `delegate`, `review` or `opine`, `launch` is the same host-neutral launch record as `specialist.intendedLaunch` (`host`, `provider`, `model`, `effort`, `profile`) and its `host` is the member, since a member runs in its own harness, `outcome` is how the root judged the run (`accepted`, `rejected`, `failed` or `stopped`) and `result` is what came back or why it failed. The list is optional and bookkeeping only: nothing reads it to route or decide, and a record written before it existed decodes unchanged, with no list. Steps are added one at a time, in order, only through `assignment council <id>` (any Assignment, in any state) and `intent council [id]` (an open Intent, `opine` steps only, since a delegate or review step belongs to the Assignment it served); `assignment edit` and `intent update` refuse `council` with that reason. Over JSON the commands take the step as `--input '<json>'` or stdin; the agent CLI takes it as flags (`--member`, `--role`, `--provider`, `--model`, `--effort`, `--profile` (default `normal`), `--started-at`, `--finished-at`, `--outcome`, `--result`) and prints the list as `council` rows (member, role, provider, model, effort, outcome, startedAt, finishedAt, result). A step with unknown fields, or a launch whose host is not the member, is refused.

The lifecycle limits what an Assignment edit may touch. Only a Ready Assignment of an open Intent, planned against the live revision, is edited: once dispatched it is the brief its agent holds and what its acceptance is judged against, so a Running or finished one is refused with `InvalidTransition` (exit 3) and the way on is to stop it and plan a follow-up with `followUpOf`. An edited Assignment keeps every rule a new one does (a writer needs an ownership path or operational path, unique criteria and evidence labels, served criteria and related Assignments the Intent holds), cannot depend on itself or on one that depends on it, and keeps at least one criterion. An Intent update keeps its own rules: a closed Intent is refused, and goal criteria changes stay material.

## Carrying the state branch

In `branch` mode every transition is committed on the state branch in the shared worktree, and `holyagent-cli state sync` carries that branch to and from `origin`:

1. It takes the state lock, commits any pending state records, and refuses to go on while the worktree has other uncommitted changes.
2. It fetches `origin/<state branch>`. A clone that has no state branch yet makes its worktree from the remote one (`how: checkout`).
3. A remote that is ahead is fast-forwarded in; one that diverged is merged (`how: merge`) with a neutral identity when the repository has none. A merge that conflicts, or histories with nothing in common, is aborted, so the branch stays as it was, and the command exits 3 naming the files; resolve them by hand in the state worktree and run it again.
4. It pushes what the remote lacks with a plain `git push`: never a force, and no repository hook runs. A push the remote rejects (a protected branch, a server hook) exits 3 with the remote's own words; a network or authentication failure exits 4.

The result gives `mode`, `branch`, `remote`, `pulled` and `pushed` (commit counts), `how`, `head` and a `note` saying what moved. In `work` mode the state is committed with the work, so pushing the work branch carries it; in `local` mode it is kept out of git. In both the command only says so and exits 0.

## Migration of old names

Before the ids lost their kind, the names repeated it (`intents/<slug>-intent-<id>/`, `branches/branch-<id>.json`). The first state access by a CLI that knows the new names renames every old-named folder and file in place:

- It runs under the state lock, and a write (`updateState`) migrates before it writes, so a record is never stored under both names.
- In `branch` mode the renames are one commit on the state branch (`chore(state): rename <n> records without their kind`). In the other modes nothing is committed.
- It is idempotent: a path is renamed only where the old naming puts its own record, and a migrated tree changes nothing. A run that stopped half way is finished by the next.
- Readers accept either name for each folder and file, so a half-migrated tree, or one a clone still on the old names added to, loads. A read that meets an old name takes the lock to rename it; when the lock stays busy or the folder cannot be written, the read is served as it is and the names wait for a later access.
- A record that exists under both names with different content (two clones each wrote it) fails with the path of both, and nothing more moves until one copy is deleted. Identical copies collapse to one.
- A file that does not decode, or sits outside the old naming, stays where it is and is reported by the loader as before.

An older CLI reading a migrated tree reports its records as outside the path their fields name; update every clone's plugin before sharing the state branch between them.
