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

Records of an older version and records that have to be moved into the state branch are changed only in TypeScript. A
change that needs that first fails with `HandOver`, which says why, and leaves everything as it was.

## Where

| Function                    | Gives                                                                                                                  |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `find_place(folder)`        | The `Place`: `root`, the state folder `directory`, `git` and `home`, the state mode, with `is_chosen` and the `branch` |
| `Place.is_prepared()`       | Whether the records can be read before a command that may change the clone has run                                     |
| `Place.is_branch_fetched()` | Whether the clone knows the state branch of `origin`                                                                   |
| `Place.has_unsent()`        | Whether the state branch has records that no branch of `origin` has, as far as known                                   |
| `Place.report_path(id)`     | The file that keeps the report of an Assignment                                                                        |

`make_place(folder, make)` gives the same `Place` and makes it ready first: it hides the state folder from git in the mode
`local`, and in the mode `branch` makes the work tree of the state branch, from the branch here, else the one on
`origin`, else the base of the project. With `Make.IfKept` a project without records gets none, and `home` is
`.Branch(.None)`; a change that makes the first record asks for `Make.Always`.

`find_place` fails with `NoPlace` when the settings are not valid or the records are being moved. The folder it gives
may not exist.

## Modes

| Function                                                     | Does                                                                                                                       |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `read_mode(folder)`, `read_branch(folder)`                   | Says the state mode or the state branch, and who chose it: the clone, the person or the project                            |
| `set_mode(folder, mode, scope)`                              | Chooses the mode for the person or the clone. The records of the branch go with it: to every work tree in the mode `local` |
| `set_branch(folder, name, scope)`                            | Chooses the state branch                                                                                                   |
| `repository_to_ask(folder)`, `choose_mode(folder, scope, …)` | Finds the mode a project should have, or the question for the person. Neither writes anything                              |

This package has no network of its own, so the caller asks GitHub about `repository_to_ask` (`GET repos/<owner>/<name>`)
and gives the answer to `choose_mode` as `GitHubSays`. `ModeRefused` says why a choice was not taken.

## Sync

`sync(folder)` takes the commits the state branch has on `origin`, merges them where both sides have some, and sends the
rest. `Synced` says what moved, as `holyagent-cli state sync` prints it. Nothing is forced: `NotSynced` says what is in the
way, such as a conflict, a rejected push or changes outside the records. A merge is made as a commit before the branch
moves to it, so a sync that ends on the way leaves no merge half done; that needs git 2.38, and an older one is left to
TypeScript.

`Obstacle` is what git or a link in the way kept from being done, for all functions of this and the last section. Both
work in every version at once: they take the same locks and leave the same files.

## Records

| Function                                          | Gives                                                       |
| ------------------------------------------------- | ----------------------------------------------------------- |
| `read_project(directory, scope)`                  | The `Project`, of the `.Open` Intents or `.All`             |
| `Place.read(session, scope)`                      | The `Reading` as a change finds it: `project` and `local`   |
| `read_hillclimbs(directory)`                      | The saved hillclimbs, by name                               |
| `read_local(directory, tree, session)`            | The Intent in use, the known specialists and the work trees |
| `has_launch_note(directory, assignment)`          | Whether a launch waits to be put into the record            |
| `has_launch_notes(directory)`                     | Whether the launch of any Assignment does                   |
| `keep_session_intent(directory, session, intent)` | Nothing: it keeps the Intent the session chose last         |
| `Place.waiting_branches()`                        | The branches in work trees with old work on no main line    |

A record with a field nobody knows, of the wrong kind or in the wrong place fails with `Damaged`, which has the path and
the reason. `read_project` reads again a few times first, because a writer takes no notice of readers. `Place.read` also puts noted
launches into the records and fails with `HandOver` where a change would. `Place.follow` then keeps the Intent in use as the
one of the session, as each change does. The limits a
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
| `check_budget(id, writers, budget)`            | Refuses one more writer than the machine has room for                               |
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
| `NoCommit` | The records are written, at least in part, but did not get into a commit: `path` and `reason` say where and why. The next change commits them                                  |

## Facts about people

Where the records are published (`Home.Work` and `Home.Branch`), each change is judged before its first file is written:
text it adds with a home folder, an email address or the name git has for the person fails with
`Refused.PersonalFact`, which has the field and the kind but never the text. The result of a report, its evidence and
what a council member said get neutral words instead, and `close_assignment` and `accept_assignment` say so in
`Ended.notice`. Text that was in the record before is not judged. `fact.blood` has the rule and the words that are
nobody's; `pkg/core/src/domain/personal-fact.ts` is the same in TypeScript, and `tests/facts.json` tests both.

`Writer.acceptance_from` reads the evidence at the end of a report into an `AcceptanceDraft`. It fails with `Unclear` where
a criterion has no line or is named in other words, which TypeScript matches by meaning.

The caller still does what is about more than the records: the brief and the choice of the agent, how many writers the
machine has room for, measuring what an agent spent (the package `usage`), and the check that a session's name can be
part of a file's name.

The name of a folder folds letters of the Latin blocks and ligatures to ASCII. Other forms that TypeScript folds, such
as circled or mathematical letters, count as separators; the record keeps its name, so both versions find it.

`tests/both.test.ts` makes the same changes with both versions and compares the files, runs them at once and kills them.
The `tests/place-*.test.ts` files do it for the modes, the sync, the hillclimbs and the notes, with clones and bare remotes.

## Hillclimbs

| Function                                                                | Does                                                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `read_definition(text)`                                                 | Reads a `HillclimbDraft` from a Markdown file                             |
| `Writer.save_hillclimb(draft, is_forced)`                               | Saves it, approves it for this clone and makes its skill                  |
| `Writer.approve_hillclimb(name, answer, is_forced)`                     | Approves one from elsewhere with the words of the person                  |
| `Writer.remove_hillclimb(name, is_forced)`                              | Removes it, its approval and its skill in this work tree                  |
| `Writer.start_hillclimb(name, is_forced)`                               | Makes the Intent of a run of an approved one                              |
| `Place.hillclimbs()`, `skill_files(root, record)`                       | Gives all with whether this clone approved them, and where a skill stands |
| `skill_name(name)`, `Hillclimb.description()`, `Hillclimb.goal_text(…)` | Gives the texts for the skill and for a run by Codex                      |

A skill is written to `.claude/skills` and `.agents/skills`, out of git's sight. A file that somebody else wrote is never
replaced, and one changed by hand only with `is_forced`. The caller says what to do next with a new skill, and warns when
`HillclimbReady.approved` is more than a session should list.

## Notes

`add_note`, `machine_notes` and `remove_note` keep what only this machine needs to know, below the `home` they are given:
`HOLYAGENT_HOME` where it is set, else the home folder.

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
