---
description: Before a branch, commit, push or pull request the root loads the `commits-and-pull-requests` skill, which holds the commit, push and pull request mechanics.
plugins: ["../../../pkg/integrations/claude/dist/holyagent"]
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
