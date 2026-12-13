# Mechanical changes, refactors and integration

## Mechanical change

Apply a specified mechanical source transformation consistently and check the resulting changes.

Find every site the transformation covers by searching, which is more reliable than memory, and apply exactly the specified change at each. A script or codemod works when its result is reviewable. Search again to confirm that no covered site remains and no uncovered one changed, and read the diff for stray edits.

When the change needs a design decision, stop and put the question in the report.

For a refactor, keep observable behavior and interfaces stable and restructure only the named seam. A mechanical change normally needs no new test: the project's existing checks that exercise the changed sites are the evidence.

## Refactor

For a refactor, keep externally observable behavior and interfaces stable, restructure only the named seam, and show with focused checks on the seam's contract that it did not change.

## Integration

Connect completed components across a named integration boundary, and verify that they work together as specified.

Read both sides of the seam before wiring them: the contracts each exposes and expects, including types, schemas, error paths and ordering. Wire the named boundary using the components as they are; when a component has a defect or needs a change to fit, put it in the report, since the component's own Assignment owns that fix. Prove the integration with a check that crosses the seam end to end, since checks on each side alone cannot show the seam works.
