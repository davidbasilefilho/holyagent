---
name: hillclimb
description: "@catalog"
---

# Hillclimb iteration

Use this for multi-step work whose result can be checked against an explicit acceptance criterion and compared with a baseline: building (including a new project), fixing, optimizing, hardening, researching, writing or coordinating others. The outcome may be measured (latency, size, score), verifiable (a test, proof, reproduction, exploit or check that passes or fails), comparable (judgment against a stated rubric or reference, such as captures or answers checked against sources) or observable (behavior seen through the real entry point). Performance, security, visual design, correctness, factual accuracy and writing or documentation are examples, not a closed list. When no criterion can be stated or judged, say so instead of iterating: without a way to tell better from worse, a trial proves nothing. Scale the rigor to the task: a one-off edit, quick fix or single question stays direct with no loop, and the loop keeps a light record for small increments and full evidence for material or risky changes.

Fix the objective and its acceptance criterion before the first trial and keep them fixed while iterating, because trials compare only against a stable target. When the user states a criterion, target or definition of better, it is the primary criterion, used as stated: never replace, narrow, loosen or redirect it. Complement it only to make it checkable (turn a vague goal into an observable check of what the user meant) or to protect what it leaves unmentioned (guardrails against regressions). Record each complement separately, marked as an addition, so the user criterion stays distinguishable; when a complement and the user criterion pull apart, the user criterion wins. When two readings of the criterion would lead to different results, settle it with the user before measuring; when the user is unavailable, take the closest reading, record it as an assumption and report it. When the user revises the objective mid-run, re-establish the baseline against the new criterion instead of comparing candidates judged under different targets.

State a testable hypothesis before trying a change.

1. **Define better.** Name the outcome, the criterion type, how a candidate is judged against the baseline and the smallest gain worth keeping. Use a threshold for a metric. For a pass/fail or rubric judgment, use a countable change (more checks passing, fewer findings by severity, a rubric item met) and record the evidence that judged it. Set the applicable correctness, security and accessibility guardrails, and any others that apply.
2. **Record the baseline.** Use the smallest reproducible baseline, taken with the same kind of evidence that will judge candidates. Keep the starting state, inputs, method and result. When results vary, repeat under the same conditions to learn the ordinary variation.
3. **Run a trial.** Make the smallest reversible change that tests the hypothesis. Change one variable when that helps isolate the cause. Use the same inputs, conditions and kind of evidence for the candidate. Check the guardrails before deciding.
4. **Choose the result.** Compare the trial with the best verified result and keep the original baseline. Retain the trial only when the evidence supports a meaningful gain and the guardrails pass. A candidate that cannot be judged is not kept. Undo just the rejected trial and leave unrelated work intact.

Continue while useful trials are authorized. Stop at the target, when plausible trials yield no meaningful gain, when evidence cannot settle the comparison, or when a material user decision or approval is needed. Report the baseline, best verified result, observed change, uncertainty and remaining decisions.

For something that does not exist yet, such as a new project, the baseline is the empty or current state plus the acceptance criteria written before building: the checks the result must pass. Each trial is a small increment, kept only when it satisfies more of the criteria without breaking any already satisfied.

When the work is split across steps or collaborators, lock the criteria first and give each step the part it must meet. Judge each delivery against the locked criteria with evidence, not the collaborator report. Keep what improved and redo or revert what did not.

For visual work, match the viewport, state and interaction input across captures. Inspect contrast, alignment, readability and relevant accessibility or interaction. Explain the material qualitative judgment. A pixel difference alone does not establish improvement. When the work is original and there is no reference image, judge against the brief and platform criteria.

Preserve the original revision, captures and conditions before editing. Compare the final relevant revision to that baseline through actual interaction, using video when it clarifies motion. Recheck intermediate revisions only when evidence or risk changes. Use a qualified or independent specialist when required. Name unavailable evidence and bind acceptance to the tested revision.

Apply the relevant platform design skill's checklist. Use `dev-server` for a shared render target. Follow the root's procedures for visual acceptance and evidence arbitration. <!-- K1, K9 -->

For a performance target, measure the representative workload before source changes. Compare the final revision with the original baseline under the same conditions. Record the workload, environment, commands, conditions and results. Include cold and warm runs when relevant. Check correctness and tradeoffs such as resource consumption and latency. Rerun an intermediate revision only when changed behavior, risk or noise warrants it. Delegate an independent measurement when it materially improves confidence. <!-- K2, K5 -->

Choose scenarios proportionate to the risk and exercise the real entry point on the baseline and candidate. Record versions and conditions. For a known defect or exploit, turn its reproduction into a check that fails on the baseline and passes on the candidate. Record the result and separate installation from use. For security, defensive and reliability changes, use isolated, harmless fixtures with expected success, failure and recovery. Check authorization, prior state and data, and confirm the change adds no exposure. For UI, UX and DX, validate the task people actually perform, including appropriate accessibility.

For factual, research or written outcomes, judge each claim against authoritative sources and the stated rubric, such as accuracy, completeness and clarity for the audience. Record the sources and the claims checked. A claim the sources do not support is not an improvement. Report an answer you cannot check as unverified.

Record baseline and candidate revisions, commands, samples or judging evidence and why you kept or rejected each material trial. Check that the treatment ran. Use a negative control if a passing check might hide the missing effect. For order-sensitive comparisons, alternate baseline-first and candidate-first. Show sample counts and variation. A correct fix need not be faster. Claim no more than the evidence shows and report the uncertainty that remains. Link evidence and handoff to the measured SHA without creating evidence-only source commits. Report unavailable measurements as Unknown, as with any other judging evidence you could not obtain, and say whether they block verification of the target.

## Examples

- **Visual:** Match the keyboard-focused state of an original settings screen before and after changing one text color. Keep the trial if the contrast improves, the label is easier to read, and its alignment and focus remain intact.
- **Performance:** Time a fixed compiler workload over repeatable runs. Keep a faster trial only if diagnostics and output still match the baseline.
- **Security:** Reproduce an injection against an isolated fixture, then confirm the check fails on the baseline and passes after the fix, that valid input still works and that no new endpoint or permission appears. Rank candidates by findings that remain, by severity.
- **Factual:** Rewrite an answer to a sourced question and check each claim against the cited primary source. Keep the rewrite when more claims are supported and none is contradicted; list what the sources could not settle.
- **Building:** Start a new command-line tool from five written acceptance checks, such as the commands it must run and the errors it must report. Add one small increment at a time and keep it only when more checks pass and none that passed earlier fails.
- **Operational:** Run setup in an isolated profile with a required feature disabled. Verify that the error explains the blocker without partial writes. Restore the prerequisite in the fixture and use the capability, then repeat setup to check it does not duplicate or erase state.
