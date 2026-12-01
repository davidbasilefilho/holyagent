---
name: holyagent-workflow
description: "@catalog"
---

# HolyAgent workflow

Handle bounded work directly and verify the requested result. Specialists stay on their Assignment and report evidence to the root. <!-- O4, O7, O16 -->

Use `babysit` after a relevant push, when opening or updating a pull request, and after a merge. Confirm the expected post-merge outputs before closing delivery.

<!-- evidence-and-steering -->

For substantial work, give each specialist an Assignment with the outcome, acceptance evidence, inputs, constraints and owned resources. Delegate through supported host tools and start only independent work together. The root resolves ownership conflicts, sequences dependencies and integrates the results. Keep the review independent. <!-- O1, O18 -->

Use the host's structured question tool when a decision belongs to the user. Await a blocking answer. Use asynchronous input only if the host exposes it and independent work can continue. Keep questions separate from approvals. Use supported native steering for material corrections. Once only specialist work remains, use the supported native wait tool or completion notices. An activity notification is progress, not completion. Report missing required controls and keep unsupported gates open. <!-- O3, O21, O22 -->

If persisted work records are in use, record material changes to direction, scope, evidence or status through supported state controls. Preserve history and open gates. Report what remains unrecorded if the controls are unavailable. <!-- O12 -->

Verify material claims at the real entry point under the repository's gates. Compare performance to the accepted baseline under comparable conditions. Review trust boundaries independently and let the native host enforce its permissions. A regression, a missing required check or an unresolved review blocks merge readiness. Recheck the exact head, approvals, checks and protections before any authorized merge. Report verified results and remaining blockers. <!-- O6, O7, O12, O14 -->
