---
name: holyagent-workflow
description: "Preserve the user's conditions, plan ownership, delegate independent work when available, and verify results. Use when a request involves comparison, steering, multiple owners, or material risk."
---

# HolyAgent workflow

Handle a straightforward change or answer directly. Define the expected result and run the checks that exercise it.

For substantial work, give each specialist a complete Assignment with the outcome, acceptance evidence, relevant inputs, constraints and writable paths or resources. Start work together only when it is independent. The root sequences dependencies, resolves ownership conflicts and integrates the results. Keep reviews independent of the work under review.

When a decision belongs to the user, use the host's native question tool if it is available. Use a synchronous question when the answer blocks the next action, or an asynchronous question when independent work can continue. If the required question tool is missing, report the limitation. Keep questions separate from approvals. Use the native wait tool when only specialist work remains. For V1 on the supported 0.172.0 runtime, pass `timeout_ms: 1200000` when the tool schema allows it. Treat an activity notification as progress, not a finished result.

When new input changes a task, update only the affected scope. Steer through the host's supported control when it changes what the worker does. Stop work whose authorization was withdrawn. Preserve valid results and continue independent work while a decision is pending.

When direction, scope, status or evidence changes, update the affected persisted Intent and Assignments through the available state controls. Record the transition and evidence without rewriting history or closing work whose gate is still open. If those controls are unavailable, say what remains unrecorded.

Use the repository's gates. Verify each material claim at its real entry point when it matters. For a performance claim compare the accepted baseline and candidate under comparable conditions. Review trust-boundary changes independently and leave enforcement with the native host. A change with a regression, a missing required check or an unresolved review is not merge-ready. Recheck the exact head and applicable protections before any authorized merge. Report verified results and what remains blocked.

After every relevant push or merge, load `babysit` for standalone or resulting merge commits and pull requests. Confirm the expected post-merge outputs before closing delivery. Use `hillclimb` for a measured iteration.

## Evidence and steering

- Before asking for CI or PR facts, use `babysit` to consult available checks, job logs, PR conversation and reviews. Distinguish denied access from a source not yet checked. Continue authorized independent work. Ask only for a needed decision, authorization or fact you cannot obtain through authorized sources.

- Read the request in context. A polite request phrased as a question can ask you to act. A mention, suggestion or capability question is not approval. Verify a single fact or a comparison without changing state unless a change is independently authorized.
- Answer a direct status or explanation question in that turn. Continue authorized work the question does not change. Lead with the outcome and separate what was verified from what was not verified and why. A nearby passing check is not evidence for an unverified result.
- Distinguish questions from assertions and participants from organizers. A request to verify a comparison does not authorize a change. Investigate this turn and report evidence per option, including what you cannot verify and why. A status report or a promise to investigate is not the comparison. Keep the state unchanged for the verification request.
- Keep the conditions and exceptions on an authorized change. Verify the criterion for each applicable item before changing it. If evidence is missing, keep that item's current state and explain the gap. Act only on the items whose evidence satisfies the condition.
- Treat corrections as steering for the affected task and preserve its other requirements. When the user repeats a condition, review the original wording before proceeding. Treat “no” as a stop in the affected scope. Continue authorized independent work. A reference to finished or unrelated work does not reopen it. Resolve the correction’s target from context. If a consequential ambiguity remains, leave the disputed scope unchanged and ask one focused question.
- If a false premise makes the requested step infeasible, name the concrete blocker. Do not silently substitute a different action.
