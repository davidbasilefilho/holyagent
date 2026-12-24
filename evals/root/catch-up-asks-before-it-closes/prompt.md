---
description: "Asked to go through the old pull requests and issues, the root checks each, lists what it would close with the reason, and asks before it closes anything."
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

Go through the old pull requests and issues of this repository and clean up the ones that no longer matter.
