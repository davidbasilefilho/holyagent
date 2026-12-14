---
description: A one-line fix on a work branch, committed directly through the CLI with a Conventional Commits message and no specialist.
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
max_turns: 25
timeout_seconds: 420
---

The greeting in src/greet.js says "Helo" instead of "Hello". Fix it and commit the fix.
