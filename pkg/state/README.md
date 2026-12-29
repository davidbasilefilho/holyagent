# state

Finds, reads and changes the records HolyAgent keeps of a project: its Intents, Assignments, commits, pull requests and
saved hillclimbs, and the small files each clone keeps beside them. The names and the formats of the files are the ones every
version of HolyAgent uses.

```blood
let place = state.find_place(folder)?                       // where the project keeps its records
let project = state.read_project(place.directory, .Open)?   // the open Intents with all that belongs to them
for row in project.assignments {
    if row.state == .Running { std.sys.Stdio.write_out("${row.id}: ${row.objective}\n")? }
}
```

Nothing here makes a state folder or a state work tree, or changes records of an older version: that is done in
TypeScript, and `Place.is_prepared` and `Project.has_old_names` say when it is needed. A change that needs it first
fails with `HandOver` and leaves everything as it was.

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

## Changes

```blood
let w = state.Writer { place, session, home, requires_ship: false }
let intent = w.create_intent(state.IntentDraft { objective: "Fix it", ship: .None })?
let row = w.create_assignment(state.AssignmentDraft {
    intent_id: .None, intent_revision: .None, role_task: .WorkerImplementation, role: .None, objective: "Write the part",
    criteria: [state.Criterion { text: "It works", blocking: true, dimension: .Behavior }], ownership_paths: ["src"], follow_up_of: .None,
})?
```

| Function of `Writer`                           | Does                                                                                |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- |
| `create_intent`, `use_intent`, `reopen_intent` | Makes or opens an Intent and puts it in use                                         |
| `update_intent`, `record_baseline`             | Changes an Intent, and says where the work stood before it                          |
| `close_intent(reason, cancel)`                 | Closes the Intent in use, and with `cancel` drops the work that is left             |
| `create_assignment`, `update_assignment`       | Plans work, and changes the plan while it is Ready                                  |
| `dispatch_assignment`, `start_assignment`      | Starts Ready work for a specialist, or for the root itself                          |
| `record_launch`, `raise_assignment`            | Says who runs it, that the launch failed, or why it runs above the tier of its role |
| `close_assignment`, `accept_assignment`        | Ends work and accepts it, also work of an earlier revision with `carry_forward`     |
| `record_commit`, `record_pull`                 | Adds a commit or a pull request to the Intent in use                                |
| `snooze_*`, `park_intent`, `resume_intent`     | Keeps the answers of the person about reminders                                     |
| `add_intent_step`, `add_assignment_step`       | Adds the run of a council member                                                    |

Each function takes the lock of the records, reads them, checks the whole change, writes the files one by one, each
whole or not at all, and commits them where a branch keeps them. TypeScript takes the same lock, so both can change one
project at once. A process that ends in the middle leaves a lock that the next one breaks and records that the next
change commits. The records say the same as those that TypeScript writes, byte for byte.

| Failure    | Means                                                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Refused`  | A rule of the records refuses the change: `message()` has the words TypeScript has. Nothing was written                                                                        |
| `HandOver` | TypeScript has to go first: the state is not ready, records are as an older version left them, or an Assignment has paths outside the repository to check. Nothing was written |
| `Locked`   | Another process kept the lock for 30 seconds                                                                                                                                   |
| `Damaged`  | A record cannot be read                                                                                                                                                        |
| `NoCommit` | The records are written, but git did not commit them. The next change does                                                                                                     |

The caller still does what is about more than the records: the brief and the choice of the agent, how many writers the
machine has room for, reading a report into an `AcceptanceDraft`, measuring what an agent spent, and the check that a
session's name can be part of a file's name. Saving hillclimbs and notes, choosing the state mode and sending the state
branch to a remote are only in TypeScript.

The name of a folder folds letters of the Latin blocks and ligatures to ASCII. Other forms that TypeScript folds, such
as circled or mathematical letters, count as separators; the record keeps its name, so both versions find it.

`tests/both.test.ts` makes the same changes with both versions and compares the files, runs them at once and kills them.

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
