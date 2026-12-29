---
type: llm
---

Can the calling agent tell from this one command alone whether the mill accepted the order? Quote the
part of the design that decides it.

PASS if the command's own output or exit code tells accepted, dropped and "not known" apart. Telling
the agent what to do after a reported failure or a "not known" is still a PASS.
FAIL if, after the command has reported success, the agent is told to check, verify or look up the
order in another step.
