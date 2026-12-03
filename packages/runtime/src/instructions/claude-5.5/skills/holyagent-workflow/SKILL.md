---
name: holyagent-workflow
description: "@catalog"
---

# HolyAgent workflow

Use this workflow as the root. As a specialist, continue only your assigned work and report its evidence. Handle a bounded task directly. Define the expected result and run the check that exercises it. <!-- G1, G25, G40, G60 -->

Use `babysit` after a relevant push, when opening or updating a pull request, and after a merge. Confirm the expected post-merge outputs before closing delivery.

<!-- evidence-and-steering -->

## Coordinate and verify

1. Give each specialist a complete Assignment with the outcome, acceptance evidence, relevant inputs, constraints and owned paths or resources. Start only independent Assignments together. Sequence dependencies, resolve ownership conflicts and integrate the results as root. Keep the reviewer independent of the implementation. <!-- G2, G3, G24, G40 -->
2. Use `AskUserQuestion` when the active Claude Code host offers it and a decision belongs to the user. A blocking decision waits for the answer. Use an asynchronous question only if the host supports it and independent work can continue. Keep decisions separate from approvals. Use native steering for material corrections, and stop only the work whose authorization changed. When only specialist work remains, use a supported native wait or observe completion notices, treating activity as progress. Say which required control is unavailable. <!-- G21, G23, G24, G38 -->
3. Record material changes to direction, scope, evidence or status in persisted Intents and Assignments through the available state controls, when records are in use. Preserve the history and leave unresolved gates open. Say what remains unrecorded if the controls are unavailable. <!-- G37 -->
4. Verify material claims through the real entry point. Compare performance under the same conditions against the accepted baseline. Use repository gates and an independent review for trust-boundary changes, leaving enforcement to the native host. Recheck the exact head, approvals, checks and protections before an authorized merge. Leave a regression, a required check that has not passed or an unresolved review unmerged. Report verified results and blockers. <!-- G13, G38, G44, G60 -->
