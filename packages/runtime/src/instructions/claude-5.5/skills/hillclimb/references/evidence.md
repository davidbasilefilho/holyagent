# Full baseline and evidence procedure

Define better before the first trial: the outcome, the criterion type, how a candidate is judged against the baseline, and the gain worth keeping. Use a threshold for a metric. For a pass/fail or rubric judgment, use a countable change (more checks passing, fewer findings by severity, a rubric item met) and record the evidence that judged it. Set the applicable guardrails (correctness, security, accessibility and others) so a gain cannot hide a regression.

Use the smallest reproducible baseline, taken with the same kind of evidence that will judge candidates. Record the starting state, inputs, method and result. Repeat noisy runs to establish ordinary variation. Preserve the original baseline.

For a material change, record revisions, commands, samples or judging evidence and keep or revert decisions, including failed trials. Check that the treatment ran. Use a negative control when a successful install or a passing check could hide a missing effect. Alternate the order of repeated runs when it can bias the result. Report noise and sample count. A correct fix is not a measured speedup. Claim no more than the evidence shows and report the uncertainty that remains. Report unavailable measurements as Unknown, as with any other judging evidence you could not obtain, and say whether they block verification of the target.
