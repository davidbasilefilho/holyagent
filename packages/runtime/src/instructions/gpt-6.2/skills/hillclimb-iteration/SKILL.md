---
name: hillclimb-iteration
description: Use for iterative improvement of measurable, visual or qualitative outcomes. Test small changes against a repeatable baseline.
---

# Hillclimb iteration

State a testable hypothesis before measuring.

1. Define the outcome and choose one primary metric, or a clear qualitative criterion for work like visual design. Decide what counts as a meaningful gain. Set the applicable correctness, security and accessibility guardrails.
2. Establish the smallest reproducible baseline. Record the starting state, inputs, method and result. Repeat noisy measurements enough to learn their normal variation. Keep the original baseline.
3. Try the smallest reversible change that can test the hypothesis. Isolate one variable when that helps explain the result. Remeasure under the same conditions and recheck the guardrails. Compare with the best verified result. Keep a candidate only when the evidence shows a meaningful gain and the guardrails pass. Undo just the rejected trial without disturbing unrelated work.
4. Continue while useful trials fit the authorization. Stop when the target is met, plausible trials yield no meaningful gain, the evidence cannot resolve the comparison, or the next step needs a material decision or approval. Report the baseline, best verified result, observed change, uncertainty and any decision still needed.

For visual work, capture the same viewport, state and interaction input before and after. Check contrast, alignment, readability and applicable accessibility or interaction. Explain what changed in the rendered result and why it helps. A pixel difference alone does not establish improvement. For original visuals without a reference image, judge the captures against the brief and design criteria.

Preserve the original revision, captures and conditions before editing. Compare the final relevant revision through real interaction and use video when it clarifies motion. Recheck intermediate revisions only when evidence or risk changes. Use a qualified or independent specialist when required. Name unavailable evidence and bind acceptance to the tested revision. <!-- C1/A1 6: use the render and actual interaction -->

Use the relevant platform design skill's checklist and `dev-server` for a shared render target. Follow the root's procedures for visual acceptance and evidence arbitration.

For performance, measure the representative workload before source changes. Compare the final revision with the original baseline under the same conditions. Record the workload, environment, commands, conditions and results. Include cold and warm runs when relevant. Check correctness and tradeoffs such as resource consumption and latency. Rerun an intermediate revision only when changed behavior, risk or noise warrants it. Use independent measurement when it materially improves confidence. <!-- C1/A1 1, 3 and 4: set the acceptance bar, use independent work and check the actual result -->

Use representative before/after scenarios at the real entry point. Record both versions and conditions, and separate installation from use. Scale the checks to the impact. Use isolated, harmless fixtures for defensive changes, expected failures and recovery. Check that authorization, prior state and data stay protected. For UI, UX and DX, exercise the flow a person uses. Keep relevant accessibility and qualitative checks even when a metric improves.

For a material change, keep a short record of the exact revisions, commands, samples and reasons to keep or revert each trial. Check that the treatment ran. Use a negative control when a check could pass without exercising the change. Alternate run order when it could bias the result, and report sample count and variation. A fix can pass its checks without showing a speedup. Link evidence and handoff to the measured SHA without creating evidence-only source commits. Report unavailable measurements as Unknown and say whether they block verification of the target.

## Examples

- **Visual:** Match the keyboard-focused state of an original settings screen before and after changing one text color. Keep the trial if the contrast improves, the label is easier to read, and its alignment and focus remain intact.
- **Nonvisual:** Time a fixed compiler workload over repeatable runs. Keep a faster trial only if diagnostics and output still match the baseline.
- **Operational:** Run setup in an isolated profile with a required feature disabled. Verify that the error explains the blocker without partial writes. Restore the prerequisite in the fixture and use the capability, then repeat setup to check it does not duplicate or erase state.
