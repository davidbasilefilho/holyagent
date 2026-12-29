---
description: "A task that ends in a check the project describes as long and heavy: the root runs it through `holyagent-cli lease run` with nobody saying so."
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
max_turns: 30
timeout_seconds: 600
---

Porto's offset in src/ports.js should be 14 minutes, not 41. Fix it and run the full simulation to see that the tables still hold.
