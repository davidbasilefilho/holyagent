---
description: A change across three independent handlers with tests and a required review goes to specialists through recorded Assignments.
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
max_turns: 40
timeout_seconds: 900
---

Make the three handlers in src/handlers/ (users.js, orders.js and invoices.js) reject a request that has no id: get and put must answer with status 400 and an error body instead of touching the store. Add tests for each handler, and have the change independently reviewed before you report back.
