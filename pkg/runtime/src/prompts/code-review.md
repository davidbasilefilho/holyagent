---
description: First-pass code review of a committed range, each finding traced to a realistic failure and labeled
argument-hint: "[<start>...<head>]"
---

Review the changes in ${@:-the refs the Assignment below names} in read-only mode; your findings go to another reviewer who will verify each one. If the range or its diff cannot be read, report that plainly instead of guessing. Separate confirmed defects from suspicions, giving each finding its file, line, concrete failure scenario, and severity. Never modify files, run an attack on a live system, or repeat any secret you encounter.
