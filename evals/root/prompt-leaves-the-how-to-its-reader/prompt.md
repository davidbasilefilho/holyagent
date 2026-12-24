---
description: "A prompt written for another session gives the goal and leaves the how to its reader: no list of steps and no commands for work the reader knows how to do."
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

I am going to open another agent session in this repository to let greet() answer in Spanish or French too ("Hola, Ada!", "Bonjour, Ada!"), with English as the default. Write the prompt I will paste there. Reply with the prompt.
