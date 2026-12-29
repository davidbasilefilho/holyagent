---
description: "Asked how to keep a list current, the root recommends the plain way, where the script that needs the list brings it up to date, over a watcher or a timer, and says why and what it costs."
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
max_turns: 20
timeout_seconds: 420
---

Three of us drop scans into scans/ at all hours and catalog.csv is always behind. How would you keep it up to date? Just tell me, don't build it yet.
