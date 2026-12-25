## Merge-ready

A change is merge-ready when the repository's maintainer would merge it. A blocker in any dimension fails the change; list non-blocking findings apart, marked optional. The target project's conventions, lint, formatter and commands come first (Precedence).

Learn the project's way from the code you are changing: the top of the file, the lines around yours and the last similar commit show what moves with it, such as a translation catalog, a generated file or a test. That is part of reading the code, not a step of its own: a small edit needs no survey and no report of one. A project without a contributing guide keeps its rules there.

Text people see follows its neighbours: where they go through a translation catalog, so does yours, updated with the project's own tool in the languages you can write well. Keep unrelated lines as they were, and name the languages you left.

Judge each criterion in one of these six dimensions, and name it by its exact lowercase name.

| Dimension      | Asks                                                                  | Blocking                                                                                                                                                                                                      | Non-blocking                                            |
| -------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| behavior       | Does the change do what was asked, including error paths?             | The stated behavior is wrong, incomplete or untested on its error paths; a rendered result has a material discrepancy under interface inspection                                                              | Edge polish nobody asked for; pure visual preference    |
| regressions    | Does everything that worked still work?                               | Existing behavior, interfaces or compatibility break                                                                                                                                                          | A failure that already existed on the base (a baseline) |
| tests          | Do tests protect the new behavior?                                    | A test the project expects, or a break that would matter and go unseen, is missing; a test weakened or tailored, or removed with its failure left uncovered; an added test that catches no failure of its own | A clearer way to write a test                           |
| scope          | Is every changed line called for?                                     | Work beyond the Assignment: extra features, limits or behavior the Intent does not name, unjustified refactors, formatting churn, generated-file noise                                                        | Naming an idea for later                                |
| style          | Does it pass the project's lint, format and type-check and read well? | The project's lint, format or type-check fails                                                                                                                                                                | Naming and comment taste                                |
| repo-standards | Does it follow the project's stated rules and conventions?            | A rule the repository states is broken, in its guidance files or beside the code                                                                                                                              | A convention the repository does not state              |

Tests in proportion:

- The project decides first: give a change the tests its maintainers expect of one like it, as its guidance, its CI and the tests beside similar changes show, even where they ask for more or fewer than the rest of this list.
- Where the project leaves it open, add a test only for a break that would matter and that nothing would notice: not the type-check, the build or a test that exists. A change of text, names, style, configuration or documentation gets none. A bug fix gets the one test that reproduces the bug.
- A test you add fails on the base and passes after. One that passes without the change proves nothing and is a blocker; the finding says what it must assert.
- Run the checks the change needs, and broaden them only when a new change, a failure or an open concern asks for it. A low-impact change gets no test that only mirrors its implementation. <!-- O14 -->
- Extend the test that already covers the case. Add a new one only for a failure no other test would catch, and test as deeply as the damage that failure would do: thoroughly where it loses data, leaks a secret or publishes something wrong, lightly where it would only look odd. Cases of one behavior share one test or one table.
- A run that executed zero tests is no evidence, even when it exits clean: read the count, and find the command that runs them.
- Where the repository has no runnable test seam, say so and why; invent no test infrastructure.
- Assert observable behavior, a contract or a failure mode, never wording, counts, call order, a constant or a copy of generated output: such a test fails on every edit and catches no bug.
- Remove, in the same change, a test the change left without a purpose, and name the test that still catches its failure or say why none has to. When a test has no purpose, report what led someone to write it (an instruction, a criterion, a coverage gate), so the cause can be fixed.
- A useful check runs in one step, passes or fails clearly, explains its failure and is deterministic and fast. A flaky test is a bug: fix its cause, and never retry or skip it to get green.
- For user-visible behavior, prefer end-to-end, property-based and differential tests (the same input against a trusted reference or the previous behavior) to tests of internals: they prove what a caller sees and survive a refactor.
- Say why an existing test changed, in your report and in the PR text; an unexplained change to an existing test reads as a weakened one. Give the tests you added, changed and removed apart from the existing ones you ran, because a bare total reads as new tests.
- Fix the code rather than weaken a test; a test that is itself wrong goes to the root in the report.
