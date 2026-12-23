The mergeability rubric is fixed text in the instructions of every specialist that writes or reviews code, not a skill it may load. The bar for any change HolyAgent produces: the repository's maintainer would merge it.

- R-MERGE: Specialists that write or review code apply the mergeability rubric as fixed text: every writer and visual agent and every default or heavy reader in Claude Code, Worker.mechanical, implementation, integration, debugging and visual and Reviewer.code, testing and artifact elsewhere; a light reader explores, looks up or validates and carries none of it. The rubric is the six dimensions with blocking and non-blocking cases, and tests in proportion: a new test is seen failing before it passes, and a bug fix starts from the test that reproduces it (R-TEST-CHECK, R-TEST-KIND, R-TEST-CHANGE).

- R-MERGE-DIMENSIONS: Six dimensions in the style of FrontierCode 1.1 mergeability grading. Each Assignment's criteria cover the ones that apply, each criterion marked blocking or non-blocking. The runtime stores them as `behavior`, `regressions`, `tests`, `scope`, `style` and `repo-standards`.

  | Dimension      | What it asks                                                          | Blocking when                                                                                | Non-blocking when                       |
  | -------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------- |
  | behavior       | Does the change do what was asked, including error paths?             | Wrong, incomplete or unverified behavior                                                     | Polish beyond the request               |
  | regressions    | Does everything that worked still work?                               | Existing behavior, interfaces or compatibility break                                         | The failure already existed on the base |
  | tests          | Do tests protect the new behavior?                                    | A behavior change has no test that fails without it; a test is weakened, deleted or tailored | Extra coverage beyond need              |
  | scope          | Is every changed line called for?                                     | Extra features, invented limits, unjustified refactors, formatting churn, generated noise    | An idea named for later                 |
  | style          | Does it pass the project's lint, format and type-check and read well? | A gate fails                                                                                 | Naming and comment taste                |
  | repo-standards | Does it follow the project's stated rules and conventions?            | A rule in CLAUDE.md, AGENTS.md or the contributing guide is broken                           | An unstated convention                  |

- R-MERGE-BLOCKER: A blocker in any dimension fails the change. Acceptance needs support for every blocking criterion.
- R-TEST-CHECK: A useful check runs in one step, passes or fails clearly, explains its failure and is deterministic and fast. A flaky test is a bug to fix at its cause, never retried or skipped to get green.
- R-TEST-PLACE: Extend the test that already covers a case, and add one only for a failure no other test would catch. The depth of a test follows the damage that failure would do, since each test costs time on every later run.
- R-TEST-KIND: For user-visible behavior, prefer end-to-end, property-based and differential tests (the same input against a trusted reference or the previous behavior) to tests of internals, because they prove what a caller sees and survive a refactor.
- R-TEST-CHANGE: A change to an existing test comes with the reason in the specialist's report, from which the root carries it into the PR text (R-COMMIT-PR); an unexplained change reads as a weakened test.
