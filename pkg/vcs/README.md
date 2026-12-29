# vcs

The steps of version control that carry a rule of their own: a commit of named paths, the author of a clone and a pull
request on GitHub. Whatever is refused reads the same in every version of HolyAgent.

```blood
let done = vcs.commit(vcs.CommitRequest { root, messages: ["Fix the parser"], paths: ["src/parser.c"], is_cloud: false })?
std.sys.Stdio.write_out("${done.branch} ${done.commit[..7]}: ${done.files} files\n")?
```

Git and `gh` run as the person has them set up, with their hooks, signing and credential. Nothing here pushes, merges or
writes a record.

## Steps

| Function                         | Does                                                                              |
| -------------------------------- | --------------------------------------------------------------------------------- |
| `commit(request)`                | Commits the named paths as the person, and nothing that was staged beside them    |
| `send_pull(request)`             | Opens a pull request from the current branch, or changes the one `update` numbers |
| `set_author(root, name, email)`  | Sets the author of a clone in its own settings, for a cloud session               |
| `clean_message(text)`            | A text without what an agent adds to it                                           |
| `forbidden_phrases(text, words)` | The phrases about the user or the agent in it, without the allowed `words`        |
| `allowed_words(root)`            | The words the project allows, else those of the person                            |

`commit` and `send_pull` clean and check their texts themselves. The values of a `PullRequest` are as the command line
has them, so what is missing or wrong is refused here with the usage.

`is_cloud` is for a claude.ai cloud session of Claude Code (`CLAUDE_CODE_REMOTE=true`), where the author is checked and
the committer is the platform's. In any other host it is false, and `set_author` is not offered.

## What the caller records and tells

An Intent records `branch` and `commit` of a `Committed`, and `number`, `url`, `branch`, `base` and `is_created` of a
`Pulled`. The step has happened by then, so a record that fails must not fail the command.

`notice` is there when `.holyagent/config.json` changes where the records go against the default branch. It is for
whoever asked for the step, and holds the rule to decide by.

## Failures

| Failure    | Means                                                                                                    |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| `Error`    | The step is refused or failed. `tag`, `message`, `hint` and `exit_code` give what a command shows        |
| `HandOver` | Only TypeScript can read the settings, the place of the records or a file. Nothing was committed or sent |

A message can hold what a hook printed, on several lines and with control characters, so the caller makes both visible.

`allowed_words` checks the `vcs` section of the two config files and the names of the others. A wrong value in another
section is not noticed, while the TypeScript version refuses to commit with one.

`tests/both.test.ts` gives both versions the same requests in copies of one repository, with a `gh` that only takes notes.
