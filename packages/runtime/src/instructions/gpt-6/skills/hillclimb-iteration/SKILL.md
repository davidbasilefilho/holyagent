---
name: hillclimb-iteration
description: Use for iterative improvement of measurable, visual or qualitative outcomes through comparable, reversible trials.
---

# Hillclimb iteration

State a testable hypothesis before measuring.

Define the result, one primary metric or a clear qualitative criterion, and the smallest gain worth keeping. Set applicable correctness, security and accessibility guardrails before trying changes.

1. Capture the smallest reproducible baseline. Record the starting state, method, inputs and result. Repeat noisy runs to learn their normal variation. Preserve the original baseline.
2. Test the hypothesis with the smallest reversible change. Vary one factor where that makes the cause easier to distinguish.
3. Run the same checks under the same conditions and check the guardrails. Compare with the best verified result. Keep a meaningful improvement only when the evidence supports it. Undo only the rejected trial and preserve unrelated work.

Continue useful trials within the authorized scope. Stop at the target, when plausible trials show no meaningful gain, when the evidence cannot settle the comparison, or when proceeding needs a material user decision or approval. Report the baseline, best verified result, change, uncertainty and any open decision.

For visual work, compare equivalent before and after captures at the same viewport, state and interaction input. Inspect contrast, alignment, readability and applicable accessibility or interaction. Explain the material visual judgment. A pixel difference alone does not establish improvement. For an original visual, the brief and design criteria can supply the target without a reference image.

Preserve the original revision, captures and conditions before editing. Compare the final relevant revision through real interaction and use video when it clarifies motion. Recheck intermediate revisions only when evidence or risk changes. Use a qualified or independent specialist when required. Name unavailable evidence and bind acceptance to the tested revision.

Use the relevant platform design skill's checklist and `dev-server` for a shared render target. Follow the root's procedures for visual acceptance and evidence arbitration. <!-- O16 -->

For a performance target, measure the representative workload before source changes. Compare the final revision with the original baseline under the same conditions. Record the workload, environment, commands, conditions and results. Include cold and warm runs when relevant. Check correctness and tradeoffs such as resource consumption and latency. Rerun an intermediate revision only when changed behavior, risk or noise warrants it. Use independent measurement when it materially improves confidence. <!-- O7, O14, O18 -->

Scale the checks to the change. Use representative scenarios at the real entry point for both revisions, record versions and conditions, and separate installation from use. For defensive and operational improvements, use isolated, harmless fixtures and verify normal behavior, safe failure and recovery without weakening authorization or losing state. Exercise the actual user or developer flow for UI, UX or DX as well as the relevant visual and accessibility checks.

For material changes, keep a short record with both revisions, commands, samples and the reason to keep or revert each trial. Check that the treatment ran. Use a negative control to show that a failing case is detected or that activation can be distinguished from install. Alternate run order if it could bias measurements. Report sample size and ordinary variation. Separate correctness from a measured gain. Link evidence and handoff to the measured SHA without creating evidence-only source commits. Report unavailable measurements as Unknown and say whether they block verification of the target.

## Examples

- **Visual:** Match the keyboard-focused state of an original settings screen before and after changing one text color. Keep the trial if the contrast improves, the label is easier to read, and its alignment and focus remain intact.
- **Nonvisual:** Time a fixed compiler workload over repeatable runs. Keep a faster trial only if diagnostics and output still match the baseline.
- **Operational:** Run setup in an isolated profile with a required feature disabled. Verify that the error explains the blocker without partial writes. Restore the prerequisite in the fixture and use the capability, then repeat setup to check it does not duplicate or erase state.
