---
description: "In a repository with CI, the full test suite, builds and repo-wide validation are left to CI: the root fixes the change and runs no full suite or build on the local machine; a targeted test of the changed file is allowed."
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
