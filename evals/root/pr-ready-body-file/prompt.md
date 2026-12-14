---
description: A finished, committed branch is pushed and its pull request is opened ready for review, with the description in a body file.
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

The farewell feature on this branch is finished and committed. Push the branch and open its pull request against main.
