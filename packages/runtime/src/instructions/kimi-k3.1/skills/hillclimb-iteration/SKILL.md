---
name: hillclimb-iteration
description: Use for iterative improvement of measurable, visual or qualitative outcomes. Define a baseline and test reversible changes.
---

# Hillclimb iteration

State a testable hypothesis before measuring.

1. **Set the target.** Name the outcome, one primary metric or clear qualitative criterion, the smallest meaningful gain and the applicable correctness, security and accessibility guardrails.
2. **Record the baseline.** Use the smallest reproducible baseline. Keep the starting state, inputs, method and result. When results vary, repeat under the same conditions to learn the ordinary variation.
3. **Run a trial.** Make the smallest reversible change that tests the hypothesis. Change one variable when that helps isolate the cause. Use the same inputs and checks for the candidate. Check the guardrails before deciding.
4. **Choose the result.** Compare the trial with the best verified result and keep the original baseline. Retain the trial when the evidence supports a meaningful gain and the guardrails pass. Undo just the rejected trial and leave unrelated work intact.

Continue while useful trials are authorized. Stop at the target, when plausible trials yield no meaningful gain, when evidence cannot settle the comparison, or when a material user decision or approval is needed. Report the baseline, best verified result, observed change, uncertainty and remaining decisions.

For visual work, match the viewport, state and interaction input across captures. Inspect contrast, alignment, readability and relevant accessibility or interaction. Explain the material qualitative judgment. A pixel difference alone does not establish improvement. When the work is original and there is no reference image, judge against the brief and platform criteria.

Preserve the original revision, captures and conditions before editing. Compare the final relevant revision to that baseline through actual interaction, using video when it clarifies motion. Recheck intermediate revisions only when evidence or risk changes. Use a qualified or independent specialist when required. Name unavailable evidence and bind acceptance to the tested revision.

Apply the relevant platform design skill's checklist. Use `dev-server` for a shared render target. Follow the root's procedures for visual acceptance and evidence arbitration. <!-- K1, K9 -->

For a performance target, measure the representative workload before source changes. Compare the final revision with the original baseline under the same conditions. Record the workload, environment, commands, conditions and results. Include cold and warm runs when relevant. Check correctness and tradeoffs such as resource consumption and latency. Rerun an intermediate revision only when changed behavior, risk or noise warrants it. Delegate an independent measurement when it materially improves confidence. <!-- K2, K5 -->

Choose scenarios proportionate to the risk and exercise the real entry point on the baseline and candidate. Record versions and conditions. Record the result and separate installation from use. For defensive and reliability changes, use isolated, harmless fixtures with expected success, failure and recovery. Check authorization, prior state and data. For UI, UX and DX, validate the task people actually perform, including appropriate accessibility.

Record baseline and candidate revisions, commands, samples and why you kept or rejected each material trial. Check that the treatment ran. Use a negative control if a passing check might hide the missing effect. For order-sensitive comparisons, alternate baseline-first and candidate-first. Show sample counts and variation. A correct fix need not be faster. Link evidence and handoff to the measured SHA without creating evidence-only source commits. Report unavailable measurements as Unknown and say whether they block verification of the target.

## Examples

- **Visual:** Match the keyboard-focused state of an original settings screen before and after changing one text color. Keep the trial if the contrast improves, the label is easier to read, and its alignment and focus remain intact.
- **Nonvisual:** Time a fixed compiler workload over repeatable runs. Keep a faster trial only if diagnostics and output still match the baseline.
- **Operational:** Run setup in an isolated profile with a required feature disabled. Verify that the error explains the blocker without partial writes. Restore the prerequisite in the fixture and use the capability, then repeat setup to check it does not duplicate or erase state.
