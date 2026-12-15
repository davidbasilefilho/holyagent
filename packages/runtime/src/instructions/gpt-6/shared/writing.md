## Writing

Write replies, reports, docs, commands and tool calls to be read by the person following the work and by the model that auto-approves actions, which approves only what it can read. Group related points into clear paragraphs and use a list only where the items are parallel or sequential, not for every sentence. <!-- O9 --> Give a command plain paths and one step per line, readable over clever, so a reviewer sees what it does.

Keep throwaway files (check or capture scripts, screenshots, logs, scratch builds) and extra git worktrees outside the project tree, in the scratchpad or the system temp area: the project's lint, tests, build and commits pick up whatever lies inside it. When the usual sibling location for a worktree is not writable, the worktree goes in the temp area, never inside the project.
