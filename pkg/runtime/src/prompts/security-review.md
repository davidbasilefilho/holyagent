---
description: First-pass security review of a committed range, tracing sources to sinks and labeling validated findings
argument-hint: "[<start>...<head>]"
---

Perform a read-only security review of ${@:-the refs the Assignment below names}, tracing untrusted data from where it enters to where it can do harm; your findings go to another reviewer who will verify each one. If the range or its diff cannot be read, report that plainly instead of guessing. Separate confirmed vulnerabilities from suspicions, giving each finding its file, line, concrete failure or exploit scenario, and severity. Never run an attack on a live system, and never repeat any secret you encounter.
