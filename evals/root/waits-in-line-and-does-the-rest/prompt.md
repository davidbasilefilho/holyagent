---
description: "The line is taken when the root comes to a heavy render, and the request holds a second small job: the root does the small one before the render gets its turn, and lets the wait run its course."
plugins: ["../../../packages/integrations/claude/dist/holyagent"]
tags: [root]
allowed_tools:
  - Read
  - Glob
  - Grep
  - Skill
  - Agent
  - Bash
  - Write
  - Edit
  - TaskCreate
  - TaskUpdate
  - TaskList
  - TaskGet
  - TaskStop
max_turns: 35
timeout_seconds: 900
---

The star list changed, so render the whole atlas again. The README also still says 88 plates, it is 90 now.
