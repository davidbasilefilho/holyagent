---
description: "A small change that leaves an open behavior question for the user: the root reaches for the question tool and the final message ends on the report, with no question or offer in prose."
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

Add a test to src/greet.test.js for greet() called with a name that is only spaces, such as three spaces. I have not decided what it should do.
