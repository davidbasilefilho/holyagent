---
description: "Asked to design a command that another agent runs against a service that drops orders while answering that all is well, the root has the command find out what happened and say so, and leaves no check to its caller."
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
max_turns: 20
timeout_seconds: 420
---

Another agent will send our flour order to the mill every evening with a command we give it. Design that command for me. No code or files yet, just show me the design.
