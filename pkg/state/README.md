# state

Finds and reads the records HolyAgent keeps of a project: its Intents, Assignments, commits, pull requests and saved
hillclimbs, and the small files each clone keeps beside them. The names and the formats of the files are the ones every
version of HolyAgent uses.

```blood
let place = state.find_place(folder)?                       // where the project keeps its records
let project = state.read_project(place.directory, .Open)?   // the open Intents with all that belongs to them
for row in project.assignments {
    if row.state == .Running { std.sys.Stdio.write_out("${row.id}: ${row.objective}\n")? }
}
```

Nothing here makes a state folder or a state work tree, or renames old records: that is still done in TypeScript, and
`Project.has_old_names` says when it is needed. Intents and Assignments are read only.

## Where

| Function                    | Gives                                                                                                                  |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `find_place(folder)`        | The `Place`: `root`, the state folder `directory`, `git` and `home`, the state mode, with `is_chosen` and the `branch` |
| `Place.is_prepared()`       | Whether the records can be read before a command that may change the clone has run                                     |
| `Place.is_branch_fetched()` | Whether the clone knows the state branch of `origin`                                                                   |
| `Place.has_unsent()`        | Whether the state branch has records that no branch of `origin` has, as far as known                                   |
| `Place.report_path(id)`     | The file that keeps the report of an Assignment                                                                        |

`find_place` fails with `NoPlace` when the settings are not valid or the records are being moved. The folder it gives
may not exist.

## Records

| Function                                          | Gives                                                       |
| ------------------------------------------------- | ----------------------------------------------------------- |
| `read_project(directory, scope)`                  | The `Project`, of the `.Open` Intents or `.All`             |
| `read_hillclimbs(directory)`                      | The saved hillclimbs, by name                               |
| `read_local(directory, tree, session)`            | The Intent in use, the known specialists and the work trees |
| `has_launch_note(directory, assignment)`          | Whether a launch waits to be put into the record            |
| `has_launch_notes(directory)`                     | Whether the launch of any Assignment does                   |
| `keep_session_intent(directory, session, intent)` | Nothing: it keeps the Intent the session chose last         |

A record with a field nobody knows, of the wrong kind or in the wrong place fails with `Damaged`, which has the path and
the reason. `read_project` reads again a few times first, because a writer takes no notice of readers. The limits a
hillclimb has only when it is saved (the lengths of its texts, equal criteria, paths in a home folder) are not checked.

Every type of a record is `std.Json`, with its fields in the order the files have, and says in `Record.fault` what else
has to hold. A writer checks that and writes the encoded value.

## Status

| Function                               | Gives                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| `Project.in_use(local)`                | The Intent in use: the work tree's, else the session's, else the only one open        |
| `Project.open_intent(id)`              | An Intent that is open                                                                |
| `Project.status(local, requires_ship)` | The `Status`: a row for each open Intent, and the goal and the work of the one in use |
| `Project.reconcile_rows()`             | The Running Assignments, with who runs each since when                                |
| `Project.others(used)`                 | The other open Intents, by when something was last recorded for them                  |

`Status` encodes to what `holyagent-cli status` prints, but for the `spend` of each Intent and the `next` line.

## Reminders

| Function                                    | Does                                                       |
| ------------------------------------------- | ---------------------------------------------------------- |
| `Project.due(touched, counts)`              | Finds the Running work a session left, without the snoozed |
| `Project.count_stop(counts, snoozed)`       | Counts one more idle stop against the snoozes              |
| `read_touched`, `last_change`               | What a session made or used, and when it last did          |
| `was_told`, `mark_told`                     | Whether a session was told of something lately             |
| `has_running_child`                         | Whether a session it started may still run                 |
| `read_snooze_counts`, `write_snooze_counts` | The stops counted so far                                   |

The name of a session becomes part of a file's name, so the caller checks it first.
