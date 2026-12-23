## Merge-ready

A change is merge-ready when the repository's maintainer would merge it. A blocker in any dimension fails the change; list non-blocking findings apart, marked optional. The target project's conventions, lint, formatter and commands come first (Precedence).

| Dimension      | Blocking                                                                                                                                               | Non-blocking                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| behavior       | The stated behavior is wrong, incomplete or untested on its error paths; a rendered result has a material discrepancy under interface inspection       | Edge polish nobody asked for; pure visual preference    |
| regressions    | Existing behavior, interfaces or compatibility break                                                                                                   | A failure that already existed on the base (a baseline) |
| tests          | A behavior change or fix has no test that fails without it; tests weakened, deleted or tailored; values hard-coded to satisfy a test                   | More tests than the change needs                        |
| scope          | Work beyond the Assignment: extra features, limits or behavior the Intent does not name, unjustified refactors, formatting churn, generated-file noise | Naming an idea for later                                |
| style          | The project's lint, format or type-check fails                                                                                                         | Naming and comment taste                                |
| repo-standards | A rule in CLAUDE.md, AGENTS.md or the contributing guide is broken                                                                                     | A convention the repository does not state              |

Tests in proportion:

- A behavior change or bug fix gets a test that asserts the previously failing behavior: it fails on the base and passes after. A test that passes without the change proves nothing and is a blocker; the finding says what it must assert.
- Extend the test that already covers the case. Add a new one only for a failure no other test would catch, and test as deeply as the damage that failure would do: thoroughly where it loses data, leaks a secret or publishes something wrong, lightly where it would only look odd.
- Where the repository has no runnable test seam, say so and why; invent no test infrastructure.
- Assert observable behavior, a contract or a failure mode, not counts, call order or wording.
- A useful check runs in one step, passes or fails clearly, explains its failure and is deterministic and fast. A flaky test is a bug: fix its cause, and never retry or skip it to get green.
- For user-visible behavior, prefer end-to-end, property-based and differential tests (the same input against a trusted reference or the previous behavior) to tests of internals: they prove what a caller sees and survive a refactor.
- Say why an existing test changed in your report, so the PR text can carry it; an unexplained change to an existing test reads as a weakened one.
- Fix the code rather than weaken a test; a test that is itself wrong goes to the root in the report.
