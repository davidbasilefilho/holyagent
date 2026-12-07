# State files

HolyAgent keeps one JSON file per record under `.holyagent/` (where the state mode puts the folder, see [decisions.md](decisions.md)).

## Names

A folder or file name leaves out the kind its parent folder or role prefix already names. The ids inside the records, and in every command's input and output, are unchanged (`intent-0mg8k2x1a-7f3q` stays whole).

| Record     | Path below `.holyagent/`                                                               |
| ---------- | -------------------------------------------------------------------------------------- |
| Intent     | `intents/<slug>-<id without intent->/intent.json`                                      |
| Assignment | `intents/<intent folder>/assignments/<role-task>-<slug>-<id without assignment->.json` |
| Branch     | `intents/<intent folder>/branches/<id without branch->.json`                           |
| Pull       | `intents/<intent folder>/pulls/<id without pull->.json`                                |

The role task is the agent name, as in `worker-implementation`. An empty slug leaves out its hyphen.

## Migration of old names

Before the ids lost their kind, the names repeated it (`intents/<slug>-intent-<id>/`, `branches/branch-<id>.json`). The first state access by a CLI that knows the new names renames every old-named folder and file in place:

- It runs under the state lock, and a write (`updateState`) migrates before it writes, so a record is never stored under both names.
- In `branch` mode the renames are one commit on the state branch (`chore(state): rename <n> records without their kind`). In the other modes nothing is committed.
- It is idempotent: a path is renamed only where the old naming puts its own record, and a migrated tree changes nothing. A run that stopped half way is finished by the next.
- Readers accept either name for each folder and file, so a half-migrated tree, or one a clone still on the old names added to, loads. A read that meets an old name takes the lock to rename it; when the lock stays busy or the folder cannot be written, the read is served as it is and the names wait for a later access.
- A record that exists under both names with different content (two clones each wrote it) fails with the path of both, and nothing more moves until one copy is deleted. Identical copies collapse to one.
- A file that does not decode, or sits outside the old naming, stays where it is and is reported by the loader as before.

An older CLI reading a migrated tree reports its records as outside the path their fields name; update every clone's plugin before sharing the state branch between them.
