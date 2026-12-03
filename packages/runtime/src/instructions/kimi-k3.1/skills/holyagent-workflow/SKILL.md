---
name: holyagent-workflow
description: "@catalog"
---

# HolyAgent workflow

The root owns coordination and acceptance. A specialist stays on its Assignment and reports to the root. Handle a bounded request directly with a clear result and a check for that result. <!-- K1, K3, K9 -->

Use `babysit` after a relevant push, when opening or updating a pull request, and after a merge. Confirm the expected post-merge outputs before closing delivery.

<!-- evidence-and-steering -->

## Coordinate the work

1. Give each specialist the outcome, acceptance evidence, inputs, constraints and owned paths or resources in its Assignment. Start only independent Assignments together. Keep review independent of implementation. The root sequences dependent work, resolves ownership conflicts and integrates accepted results. <!-- K2, K5 -->
2. In Pi, use `ask_user_question` when available for a decision the user owns. Wait for a blocking answer and use async input only if the host offers it and independent work can continue. Keep questions separate from approvals. Steer a running specialist only through the host's native control. After independent root work, use `wait_for_agents` for top-level agents or submitted input when available. For workflows without a wait event, use completion notices. An activity notice is progress. Name any required control you cannot use. <!-- K1, K5, K8 -->
3. When persisted work records are in use, record material changes to direction, scope, evidence or status in the affected Intent and Assignments through supported state controls. Preserve history and leave unresolved gates open. If controls are missing, say what was not recorded. <!-- K1, K5 -->

## Accept the result

Verify material claims through the real entry point and run the repository's gates. For performance, hold measurement conditions fixed and compare to the accepted baseline. Review trust-boundary changes independently and leave permission enforcement to the host. A regression, a required check that has not passed or an unresolved review blocks merge readiness. Recheck the exact head, approvals, checks and protections before an authorized merge. In the report, distinguish verified results from blockers and verification limits. <!-- K5, K8 -->
