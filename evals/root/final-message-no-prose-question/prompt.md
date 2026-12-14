---
description: Baseline for a field failure, no fix yet. A small change that leaves an open behavior question ends without a question in prose; a question goes through the question tool.
plugins: ["../../../packages/integrations/claude/dist/holyagent"]
tags: [root, baseline]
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

Add a test to src/greet.test.js for greet() called with an empty string.
