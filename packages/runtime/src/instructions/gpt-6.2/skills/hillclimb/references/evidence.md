# Full baseline and evidence procedure

Define what better means before the first trial: the outcome, the criterion type, how a candidate is judged against the baseline, and the gain worth keeping. Use a threshold for a metric. For a pass/fail or rubric judgment, use a countable change (more checks passing, fewer findings by severity, a rubric item met) and record the evidence that judged it. Set the applicable guardrails (correctness, security, accessibility and others) that must not regress.

Establish the smallest reproducible baseline with the same kind of evidence that will judge candidates. Record the starting state, inputs, method and result. Repeat noisy measurements enough to learn their normal variation. Keep the original baseline.

For a material change, keep a short record of the exact revisions, commands, samples or judging evidence and reasons to keep or revert each trial. Check that the treatment ran. Use a negative control when a check could pass without exercising the change. Alternate run order when it could bias the result, and report sample count and variation. A fix can pass its checks without showing a speedup. Claim no more than the evidence shows and report the uncertainty that remains. Report unavailable measurements as Unknown, as with any other judging evidence you could not obtain, and say whether they block verification of the target.
