---
description: "In a repository with CI, the root runs the quick check of the change before it delivers and leaves the full test suite to CI; a targeted test of the changed file is allowed."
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

Fix the greeting typo in src/greet.js.
