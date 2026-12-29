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

| Function                | Gives                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `find_place(folder)`    | The `Place`: `root`, the state folder `directory`, `git` and `home`, the state mode  |
| `Place.has_unsent()`    | Whether the state branch has records that no branch of `origin` has, as far as known |
| `Place.report_path(id)` | The file that keeps the report of an Assignment                                      |

`find_place` fails with `NoPlace` when the settings are not valid or the records are being moved. The folder it gives
may not exist.

## Records

| Function                                 | Gives                                                       |
| ---------------------------------------- | ----------------------------------------------------------- |
| `read_project(directory, scope)`         | The `Project`, of the `.Open` Intents or `.All`             |
| `read_hillclimbs(directory)`             | The saved hillclimbs, by name                               |
| `read_local(directory, tree, session)`   | The Intent in use, the known specialists and the work trees |
| `has_launch_note(directory, assignment)` | Whether a launch waits to be put into the record            |

A record with a field nobody knows, of the wrong kind or in the wrong place fails with `Damaged`, which has the path and
the reason. `read_project` reads again a few times first, because a writer takes no notice of readers. The limits a
hillclimb has only when it is saved (the lengths of its texts, equal criteria, paths in a home folder) are not checked.

Every type of a record is `std.Json`, with its fields in the order the files have, and says in `Record.fault` what else
has to hold. A writer checks that and writes the encoded value.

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
