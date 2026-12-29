# usage

What an agent used and what it reported, read from the files its host keeps, with what that costs by the price lists.

```blood
let spent = usage.spent_by(agent)?                    // tokens, calls and dollars of an agent of Claude Code
let report = usage.report_by(agent)?                  // the report it ended with, none while it works
let saved = usage.thread_report(assignment, start)?   // the report of a thread of `agy` in T3 Code
let results = usage.results_in(journal)?              // what the agents of a workflow of Claude Code gave back
let all = usage.overview()?                           // the tokens of all sessions of the hosts here
```

| File                            | Has                                                                       |
| ------------------------------- | ------------------------------------------------------------------------- |
| `lines.blood`                   | The lines of a file in pieces, from its start or back from its end        |
| `fields.blood`                  | The fields of a line, as strict as the TypeScript version                 |
| `claude.blood`, `agy.blood`     | The transcripts of an agent                                               |
| `codex.blood`                   | The requests in a rollout of Codex                                        |
| `pi.blood`                      | The entries of a session of Pi, with their requests                       |
| `journal.blood`                 | The journal of a workflow                                                 |
| `price.blood`, `prices.blood`   | What a call costs, and the price lists as `mise run build` writes them    |
| `sessions.blood`, `tally.blood` | The session files, and what they add up to with each call counted once    |
| `overview.blood`, `name.blood`  | What `telemetry usage` prints, and which names of models are fit for that |

A transcript can have hundreds of megabytes, so no file is held as a whole: the memory follows the longest line, and a
line that cannot matter is skipped before it is read as JSON. The report is found from the end of the file. The overview
keeps the tokens of each call, but none of the text.

`pkg/telemetry` reads the same transcripts through this package, so that both count the same.

Everything fails with `Unclear` where only the TypeScript version tells what a file means, such as half a token, a time in
another form or a result that is no text. `tests/both.test.ts` holds what is read, and every price, against that version.
