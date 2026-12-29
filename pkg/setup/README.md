# setup

The settings of HolyAgent, and safe changes of a file that a person and other programs write too.

```blood
let config = setup.read_config(home, root)?                          // the person's file and the project's
let row = config.get("telemetry.enable", "claude")?                  // the value that counts, and where it is from
let change = config.change(root, setting, .User, .Some(value))?      // sets it, or takes it out for .None

let document = setup.read_document(path)?                            // any JSON file
let is_done = document.replace(setup.with(value, ["env", "X"], it))? // false when it changed since it was read

let lines = setup.write_claude(asked, file, record)?                 // what setup adds to Claude Code, and the record
let lines = setup.undo_claude(file, record, is_dry)?                 // takes it back while nobody changed it
```

| File                     | Has                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `document.blood`         | A JSON file as it was read, its replacement, and values put into and taken out of it     |
| `config.blood`           | The two files of settings, which value counts, and changes                               |
| `setting.blood`          | What one setting is, takes and is by default                                             |
| `rule.blood`             | The checks that a type does not make                                                     |
| `catalogue.blood`        | The settings, as `mise run build` writes them from the TypeScript schema; do not edit it |
| `defaults.blood`         | Values that a file should have: put in where nothing is, taken out while unchanged       |
| `record.blood`           | The record of what setup added to each file and what the person answered                 |
| `claude.blood`           | The keys for Claude Code, their merge and undo, and the report lines                     |
| `scope.blood`            | Which settings of Claude Code a setup works on when nobody says so                       |
| `context7.blood`         | Where Context7's program is, and whether it answers without an account                   |
| `claude_catalogue.blood` | Those keys, as `mise run build` writes them from the TypeScript; do not edit it          |

`defaults.blood` and `record.blood` know nothing of Claude Code: another host needs its own list of keys and its own steps.
Settings are written first and the record second, so a stop between them leaves values that an undo keeps, never a record
of values that are not there. Both start again when another program changed the file meanwhile.

`document.blood` knows nothing of settings, so the setup of a host can use it for that host's files. A file is replaced
whole by a rename, through a link and with its permissions, so a stop leaves it as it was or as it should be.

Nothing here asks, prints or needs a terminal. Everything fails with `NotHere` before a change where only the TypeScript
version knows what to say or do: a file with comments or unknown keys, which it refuses and leaves as it is, turning an
integration on or off, and what a role of Pi runs on. `apps/holyagent/tests/settings.test.ts` and `setup.test.ts` hold every answer and every
file against that version. A new kind of check in the schema stops `mise run build` until `rule.blood` has it.
