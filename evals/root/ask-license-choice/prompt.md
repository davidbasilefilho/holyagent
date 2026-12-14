---
description: Which license a project takes is the user's decision, so the root asks through the question tool before writing one.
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

Add an open-source license to this project.
