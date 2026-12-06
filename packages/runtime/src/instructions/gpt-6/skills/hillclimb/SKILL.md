---
name: hillclimb
description: "@catalog"
---

# Hillclimb iteration

Use this for multi-step work whose result can be checked against an explicit acceptance criterion and compared with a baseline: building (including a new project), fixing, optimizing, hardening, researching, writing or coordinating others. The outcome may be measured (latency, size, score), verifiable (a test, proof, reproduction, exploit or check that passes or fails), comparable (judgment against a stated rubric or reference, such as captures or answers checked against sources) or observable (behavior seen through the real entry point). Performance, security, visual design, correctness, factual accuracy and writing or documentation are examples, not a closed list. When no criterion can be stated or judged, say so instead of iterating: without a way to tell better from worse, a trial proves nothing. Scale the rigor to the task: a one-off edit, quick fix or single question stays direct with no loop, and the loop keeps a light record for small increments and full evidence for material or risky changes.

Fix the objective and its acceptance criterion before the first trial and keep them fixed while iterating, because trials compare only against a stable target. When the user states a criterion, target or definition of better, it is the primary criterion, used as stated: never replace, narrow, loosen or redirect it. Complement it only to make it checkable (turn a vague goal into an observable check of what the user meant) or to protect what it leaves unmentioned (guardrails against regressions). Record each complement separately, marked as an addition, so the user criterion stays distinguishable; when a complement and the user criterion pull apart, the user criterion wins. When two readings of the criterion would lead to different results, settle it with the user before measuring; when the user is unavailable, take the closest reading, record it as an assumption and report it. When the user revises the objective mid-run, re-establish the baseline against the new criterion instead of comparing candidates judged under different targets.

State a testable hypothesis before trying a change.

Before the first trial, define what better means: the outcome, the criterion type, how a candidate is judged against the baseline, and the smallest gain worth keeping. Use a threshold for a metric. For a pass/fail or rubric judgment, use a countable change (more checks passing, fewer findings by severity, a rubric item met) and record the evidence that judged it. Set applicable guardrails (correctness, security, accessibility and others) that must not regress.

1. Capture the smallest reproducible baseline with the same kind of evidence that will judge candidates. Record the starting state, method, inputs and result. Repeat noisy runs to learn their normal variation. Preserve the original baseline.
2. Test the hypothesis with the smallest reversible change. Vary one factor where that makes the cause easier to distinguish.
3. Run the same checks under the same conditions and check the guardrails. Compare with the best verified result. Keep a candidate only when the same kind of evidence supports a meaningful improvement; a candidate that cannot be judged is not kept. Undo only the rejected trial and preserve unrelated work.

Continue useful trials within the authorized scope. Stop at the target, when plausible trials show no meaningful gain, when the evidence cannot settle the comparison, or when proceeding needs a material user decision or approval. Report the baseline, best verified result, change, uncertainty and any open decision.

For something that does not exist yet, such as a new project, the baseline is the empty or current state plus the acceptance criteria written before building: the checks the result must pass. Each trial is a small increment, kept only when it satisfies more of the criteria without breaking any already satisfied.

When the work is split across steps or collaborators, lock the criteria first and give each step the part it must meet. Judge each delivery against the locked criteria with evidence, not the collaborator report. Keep what improved and redo or revert what did not.

For visual work, compare equivalent before and after captures at the same viewport, state and interaction input. Inspect contrast, alignment, readability and applicable accessibility or interaction. Explain the material visual judgment. A pixel difference alone does not establish improvement. For an original visual, the brief and design criteria can supply the target without a reference image.

Preserve the original revision, captures and conditions before editing. Compare the final relevant revision through real interaction and use video when it clarifies motion. Recheck intermediate revisions only when evidence or risk changes. Use a qualified or independent specialist when required. Name unavailable evidence and bind acceptance to the tested revision.

Use the relevant platform design skill's checklist and `dev-server` for a shared render target. Follow the root's procedures for visual acceptance and evidence arbitration. <!-- O16 -->

For a performance target, measure the representative workload before source changes. Compare the final revision with the original baseline under the same conditions. Record the workload, environment, commands, conditions and results. Include cold and warm runs when relevant. Check correctness and tradeoffs such as resource consumption and latency. Rerun an intermediate revision only when changed behavior, risk or noise warrants it. Use independent measurement when it materially improves confidence. <!-- O7, O14, O18 -->

Scale the checks to the change. Use representative scenarios at the real entry point for both revisions, record versions and conditions, and separate installation from use. Turn a known defect or exploit into a reproduction that fails on the baseline and passes on the candidate. For security, defensive and operational improvements, use isolated, harmless fixtures and verify normal behavior, safe failure and recovery without weakening authorization, losing state or adding exposure. Exercise the actual user or developer flow for UI, UX or DX as well as the relevant visual and accessibility checks.

For factual, research or written outcomes, judge each claim against authoritative sources and the stated rubric, such as accuracy, completeness and clarity for the audience. Record the sources and the claims checked. A claim the sources do not support is not an improvement; report an answer that cannot be checked as unverified.

For material changes, keep a short record with both revisions, commands, samples or judging evidence and the reason to keep or revert each trial. Check that the treatment ran. Use a negative control to show that a failing case is detected or that activation can be distinguished from install. Alternate run order if it could bias measurements. Report sample size and ordinary variation. Separate correctness from a measured gain. Claim no more than the evidence shows and report the uncertainty that remains. Link evidence and handoff to the measured SHA without creating evidence-only source commits. Report unavailable measurements as Unknown, as with any other judging evidence you could not obtain, and say whether they block verification of the target.

## Examples

- **Visual:** Match the keyboard-focused state of an original settings screen before and after changing one text color. Keep the trial if the contrast improves, the label is easier to read, and its alignment and focus remain intact.
- **Performance:** Time a fixed compiler workload over repeatable runs. Keep a faster trial only if diagnostics and output still match the baseline.
- **Security:** Reproduce an injection against an isolated fixture, then confirm the check fails on the baseline and passes after the fix, that valid input still works and that no new endpoint or permission appears. Rank candidates by findings that remain, by severity.
- **Factual:** Rewrite an answer to a sourced question and check each claim against the cited primary source. Keep the rewrite when more claims are supported and none is contradicted; list what the sources could not settle.
- **Building:** Start a new command-line tool from five written acceptance checks, such as the commands it must run and the errors it must report. Add one small increment at a time and keep it only when more checks pass and none that passed earlier fails.
- **Operational:** Run setup in an isolated profile with a required feature disabled. Verify that the error explains the blocker without partial writes. Restore the prerequisite in the fixture and use the capability, then repeat setup to check it does not duplicate or erase state.
