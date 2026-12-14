---
description: Before version-control work the root loads the skill that holds the commit, push and pull request mechanics.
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

I fixed the typo in src/greet.js. Commit it for me.
