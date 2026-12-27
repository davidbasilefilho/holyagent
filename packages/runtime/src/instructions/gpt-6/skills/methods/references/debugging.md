# Debugging an unknown cause

Diagnose and repair a concrete failure or unexpected behavior whose cause is unknown, from evidence: a fix that skips the evidence repairs the wrong thing.

Diagnose from evidence before changing code. Reproduce: build a deterministic reproduction that fails (red) and, after the repair, passes (green), then minimize it until only the failing behavior is left. When none can be built, localize with a bounded read of the relevant logs and say so. Trace the path from symptom to cause, reading the code at each step instead of guessing from names, and test falsifiable hypotheses one variable at a time. Fix the cause, not the symptom, as small as the cause allows, and show it with the reproduction, red before the repair and green after, and with the project's real checks around the changed code. A reproduction worth keeping as a test sits at the seam where the defect lives, not where the symptom shows. Leave no temporary instrumentation behind.

After three failed fixes, stop and question the design instead of trying a fourth: report what the attempts showed and why the approach keeps failing. If the cause stays unresolved, report separately what is confirmed and what is hypothesis, with the evidence for each and the next check that would decide between them.
