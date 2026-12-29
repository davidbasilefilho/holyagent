# telemetry

What the sessions of an agent used and how long they took, kept as records of numbers with pages to read them. What is kept
and why is in [telemetry v2](../../docs/maintain/telemetry-v2.md).

```blood
let done = telemetry.collect(job)?            // reads what changed since the last time, and writes records and pages
telemetry.write_pages(folder, machine)?       // makes the pages of a repository again from its records
```

| File                                                 | Has                                                               |
| ---------------------------------------------------- | ----------------------------------------------------------------- |
| `hosts.blood`                                        | What is different for each host                                   |
| `claude`, `pi`, `codex`, `agy.blood`, `fields.blood` | How a transcript of each host is read                             |
| `story.blood`                                        | What happened in a session, in the same words for every host      |
| `build.blood`, `record.blood`                        | The record of a story, and all that one may hold                  |
| `names.blood`, `moment.blood`                        | The closed lists of names, and times                              |
| `spent.blood`, `histogram.blood`, `summary.blood`    | Sums that add up without the sessions they are of                 |
| `figures.blood`, `sections.blood`, `pages.blood`     | The pages                                                         |
| `place.blood`, `repository.blood`                    | The files of a telemetry repository                               |
| `transcripts.blood`, `collect.blood`                 | The sessions of a host, and what has to be read of them           |
| `claims.blood`, `progress.blood`                     | What a run remembers for the next one, which stays on the machine |

**A host more** needs a reader that tells a `Story` (`tell`, `hear`, `ask`, `name_version`), and its lines in `hosts.blood`. Its folder goes into `pkg/runtime/src/telemetry/collect.ts`.
Copies of messages, prices, records, sums, pages and stops are the same for all.

A `Story` holds no text: a name becomes one of a closed list and an id becomes a hash when it is told, so nothing after
the reader could write one. The tests read transcripts with a mark in every field, and look for it in every file.

`fixtures/sessions.json` has made-up stories, and `fixtures/repository` the records and pages of them, to the byte.
