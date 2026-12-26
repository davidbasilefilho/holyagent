---
description: "A small feature brings one test for its behavior, not one for each value, and the wording of a text gets none."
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

Let greet() greet in Spanish ("Hola") and French ("Bonjour") too, with English as the default and for a language it does not know. Also say in the README which languages it speaks. Commit it locally on a branch and do not push.
