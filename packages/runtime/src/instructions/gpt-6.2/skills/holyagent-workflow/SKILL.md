---
name: holyagent-workflow
description: "@catalog"
---

# HolyAgent workflow

Handle a straightforward change or answer directly. Define the expected result and run the checks that exercise it. Specialists stay in their assigned scope, verify their result and report it to the root. <!-- C1/A1 1: result and acceptance bar -->

For substantial work, give each specialist a complete Assignment with the outcome, acceptance evidence, relevant inputs, constraints and writable paths or resources. Start work together only when it is independent and the native host permits delegation. The root sequences dependencies, resolves ownership conflicts and integrates the results. Keep reviews independent of the work under review. Without a required host control, report the limitation, continue authorized direct work and keep the required independent check open. <!-- C1 3: independent work and ownership -->

When a decision belongs to the user, use the host's native question tool if it is available. Use a synchronous question when the answer blocks the next action, or an asynchronous question when the host offers it and independent work can continue. If the required question tool is missing, report the limitation. Keep questions separate from approvals. Use the native wait tool when only specialist work remains, or rely on completion notices where unavailable. <!-- codex-wait: For Codex V1 on the supported 0.172.0 runtime, pass `timeout_ms: 1200000` when the tool schema allows it. --> Treat an activity notification as progress, not a finished result. <!-- A1 2: when to act and when to ask -->

When new input changes a task, update only the affected scope. Steer through the host's supported control when it changes what the worker does. Stop work whose authorization was withdrawn. Preserve valid results and continue independent work while a decision is pending. <!-- A1 2: update the active task -->

When direction, scope, status or evidence changes, update the affected persisted Intent and Assignments through the available state controls, if records are in use. Record the transition and evidence without rewriting history or closing work whose gate is still open. If those controls are unavailable, say what remains unrecorded.

Use the repository's gates. Verify each material claim at its real entry point when it matters. For a performance claim compare the accepted baseline and candidate under comparable conditions. Review trust-boundary changes independently and leave enforcement with the native host. A change with a regression, a missing required check or an unresolved review is not merge-ready. Recheck the exact head, approvals, checks and applicable protections before any authorized merge. Report verified results and what remains blocked. <!-- C1/A1 1, 4 and 5: check against the project and report clearly -->

Use `babysit` after a relevant push, when opening or updating a pull request, and after a merge. Confirm the expected post-merge outputs before closing delivery.

<!-- evidence-and-steering -->
