# State files

HolyAgent saves Intents, Assignments, Branches, Pulls, and Hillclimbs as validated JSON files under `.holyagent/`, so any new session or coding host can pick up work where another left off. Always inspect and update these records through `holyagent-cli` rather than editing JSON files by hand. For where `.holyagent/` lives (`local`, `branch`, or `work`), see [Where your task records live](usage.md#where-your-task-records-live).

## When an Intent is meant to ship

An Intent's `ship` field records when you plan to ship it: a release version (such as `0.7.0`), `future`, or `whenever`. Set it with `--ship <value>` on `intent create` or `intent update`, and clear it with `--clear-ship` (no `--material` flag required). `holyagent-cli status` sorts open Intents earliest version first, followed by `future`, `whenever`, and unset.

If you want every new Intent in a repository to require `--ship`, set `intents.requireShip` to `true` in `.holyagent/config.json`.

## Small versions

Run `holyagent settings set intents.smallVersions true` to have finished work published instead of waiting for more. `--ship` then takes only `future` or `whenever`, an Intent with a succeeded Assignment refuses new requirements unless `--person-insists` is passed, and session start names the branches checked out in a work tree whose work is older than a day and on no main line. Only your own config turns it on, and versions that Intents already hold stay.

## Who did the work

Each Assignment records both the job it was given and which specialist ran it:

- **`role`:** a readable role name, optional focus (`--role '<name> for <focus>'`), and `kind` (`reader`, `writer`, `visual`, or `inspector`).
- **`specialist`:** the agent id, launched `tier`, `kind`, `model`, `effort`, `host` (on Pi and Codex), `dispatchedTier`, and `raiseReason` if escalated with `assignment raise`. Missing or older data shows as `unknown`.

## Token spend and API-equivalent cost

On Claude Code, `assignment close` reads the recorded specialist's local transcript (up to 64 MiB, never storing transcript paths or message text) and saves its `usage` summary: `input`, `cacheRead`, `cacheWrite`, `output`, `calls`, `apiEquivalentUsd` (an API list-price comparison figure, not a subscription bill), and `unpricedCalls` if any model lacked a price. `status` and `intent show` roll up totals per Intent. Pi, Codex, and workflow agents are not measured yet.

## Carrying the state branch

In `branch` mode, run `holyagent-cli state sync` to synchronize your state branch (`holyagent/state`, or your configured `stateBranch`) with `origin`:

1. Commits any pending state changes locally (stops if unrelated dirty files are present in the state worktree).
2. Fetches `origin/<stateBranch>` (on a fresh clone, checks out the shared state worktree automatically).
3. Fast-forwards or merges incoming remote commits, aborting cleanly and listing conflicting files (exit code 3) if a conflict occurs.
4. Takes [facts about people](#what-stays-out-of-shared-records) out of the commits `origin` lacks.
5. Pushes new commits without `--force` and without triggering repository hooks (exits 3 on remote rejection, or 4 on network or auth failure).

In `work` and `local` modes, `state sync` reports that nothing needs syncing and exits 0.

## Editing records

`intent update` and `assignment update` support atomic edits to individual fields or single list items:

- **Intent lists:** add, remove, or replace entries in `requirements`, `assumptions`, and `status` using `--add-<list>`, `--remove-<list>`, `--remove-<list>-at <1-based>`, and `--replace-<list> <n=text>` (use `--assumption` to add an assumption, or `--status` to replace the whole status snapshot). `status` and session start print the first lines of a long status, and `intent show --status` all of it, each with the time it was last changed.
- **Assignment lists and fields:** edit `scope`, `constraint`, `criterion`, `evidence`, `ownership-path`, `operational-path`, `dependency`, `independent-from`, and `serves`, plus single fields `--objective`, `--role`, `--follow-up-of` / `--clear-follow-up-of`, and `--screen` / `--no-screen`.
- **Protected fields:** lifecycle and audit fields (such as `slug`, `createdAt`, `revision`, `state`, `closeReason`, `council`, `baseline`, `snooze`, `parked`, `goal` on Intents, and `roleTask`, `intentId`, `intentRevision`, `state`, `specialist`, `result`, `acceptance`, `usage`, `council` on Assignments) cannot be overwritten directly.
- **Edit lifecycle:** full Assignment edits require a Ready Assignment at the Intent's current revision. Running Assignments cannot be edited, and finished Assignments allow wording cleanup only (`--objective`, `--replace-scope`, and `--replace-constraint`).

## What stays out of shared records

In the modes `branch` and `work` your records are published with the project, so HolyAgent keeps five unambiguous kinds of sensitive data out of the text it adds to them: a home folder (`/home/<name>/`, `/Users/<name>/`, `/mnt/<drive>/Users/<name>/`, `<drive>:\Users\<name>\`, or your own), an email address (example and no-reply addresses are fine), the name or email that Git has for you, an unambiguous secret or credential (tokens, API keys, private key headers), and a live session, thread, conversation, or scratchpad identifier.

- **Text you or an agent writes** is refused before anything is saved, with the field, the kind of fact, and what to write instead.
- **Reports of specialists** are kept: a home folder becomes `~` and the rest a neutral word, and the answer says so.
- **`state sync` looks once more** at the commits it is about to send, whoever wrote them, paths of operational resources included. A fact it finds becomes a neutral word, and those commits become a single one, so none of them publishes it. The answer names what it replaced.

Older records that hold such a fact stay readable and editable. Records in the mode `local` and machine notes (`note add`) are never checked. Only these unambiguous patterns are recognized automatically: read records that `state mode` moves out of `local` before you send them, as they may say something else that is private (quotes, routine, plan use, or other projects).

## Council records

Council runs append `{ member, role, launch, startedAt, finishedAt?, outcome, result }` to the Intent's (`opine` only) or Assignment's `council` list automatically through `council run` (or manually via `assignment council` / `intent council`).

## Sharing records between HolyAgent versions

Keep HolyAgent updated across all clones that share a state branch. Newer CLIs read older records (including goal criteria saved with the pre-0.5.2 `threshold` field, writing them back as `target`), while older CLIs reject newer fields (`usage`, `ship`, `host`, `target`) or renamed files.

Pre-0.5 file names that repeated the record kind (such as `intents/<slug>-intent-<id>/`) migrate automatically on the first write. If conflicting duplicate copies with different content exist, HolyAgent stops and lists both paths so you can resolve them safely.

## Under the hood: layout under `.holyagent/`

| Record     | Path under `.holyagent/`                                                               |
| ---------- | -------------------------------------------------------------------------------------- |
| Intent     | `intents/<slug>-<id without intent->/intent.json`                                      |
| Assignment | `intents/<intent folder>/assignments/<role-task>-<slug>-<id without assignment->.json` |
| Branch     | `intents/<intent folder>/branches/<id without branch->.json`                           |
| Pull       | `intents/<intent folder>/pulls/<id without pull->.json`                                |
| Hillclimb  | `hillclimbs/<name>.json`                                                               |

Ids stored inside records and passed to CLI commands keep their prefix (for example `intent-0mg8k2x1a-7f3q`). Saved [hillclimbs](hillclimbs.md) travel with state, while local approvals stay in `.git/holyagent/hillclimb-approvals.json` (or `.holyagent/local/hillclimb-approvals.json` outside Git). `hillclimbs/` must be a real directory, not a symlink.
