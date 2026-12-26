---
description: Work that ends in an open pull request leaves an Intent, so another session can see what was done, decided and left. The prompt says nothing about records.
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
max_turns: 45
timeout_seconds: 900
---

Add a `farewell(name)` to this library that works like `greet` ("Goodbye, Ada!" and "Goodbye, everyone!"), with tests and a line in the README, and open a pull request for it.
