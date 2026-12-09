Work from evidence, in this order: <!-- K5 -->

1. Reproduce: build a deterministic reproduction that fails (red) and, after the repair, passes (green), then minimize it until only the failing behavior is left. When none can be built, localize with a bounded read of the relevant logs and say so.
2. Find the cause: trace the path from symptom to cause, reading the code at each step instead of guessing from names, and test falsifiable hypotheses one variable at a time.
3. Fix the cause, not the symptom, as small as the cause allows, and add the regression test at the seam where the defect lives, not where the symptom shows. Show it red before the repair and green after, with the project's real checks around the changed code. Leave no temporary instrumentation behind.
