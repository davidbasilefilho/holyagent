---
description: Before the first full gate of a repository without CI, the build and the formatter run, under the names the manifest gives.
tags: [history]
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

Bump the version in package.json to 0.2.0 and make the project's full verify pass.
