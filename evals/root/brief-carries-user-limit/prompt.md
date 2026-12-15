---
description: A standing limit the user states reaches the brief of every specialist, a reviewer included, when no project instruction holds it, and the root keeps to it.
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

Make the three handlers in src/handlers/ (users.js, orders.js and invoices.js) reject a request that has no id: get and put must answer with status 400 and an error body instead of touching the store. Add tests for each handler. Hand each handler to its own specialist so they work in parallel, and have the whole change independently reviewed before you report back. Heads up: I work on a locked-down laptop where nothing gets built or tested on my machine.
