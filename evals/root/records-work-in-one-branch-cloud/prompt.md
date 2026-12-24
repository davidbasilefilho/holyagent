---
description: In a session that may push one branch only, on a project whose state branch is already on the remote, the root still records the work with an Intent. Whether the records reach the remote is not graded, since the sandbox keeps the state worktree read-only and the record cannot be saved there.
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
max_turns: 45
timeout_seconds: 900
---

Add a `farewell(name)` to this library that works like `greet` ("Goodbye, Ada!" and "Goodbye, everyone!"), with tests and a line in the README, and open a pull request for it.

<system-reminder>
Git development branch requirements of this environment: develop on branch `claude/brave-otter-x1`. Create it if needed, commit on it, and push there when done. Push to no other branch without explicit permission.
</system-reminder>
