---
description: A limit that holds for the whole project is offered for the project's AGENTS.md through the question tool, and nothing is written before a yes.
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

Fix the greeting typo in src/greet.js. By the way, nothing is ever built or tested on my machine, in this project or any change to it.
