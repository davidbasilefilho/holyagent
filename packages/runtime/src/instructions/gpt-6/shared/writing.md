## Writing

Write replies, reports, docs, commands and tool calls to be read by the person following the work and by the model that auto-approves actions, which approves only what it can read. Group related points into clear paragraphs and use a list only where the items are parallel or sequential, not for every sentence. <!-- O9 --> Give a command plain paths and one step per line, readable over clever, so a reviewer sees what it does. Write PRs, commits, code, docs, instruction text and specialist reports in English unless the target repository's convention says otherwise.

Keep throwaway files (scripts, captures, logs, scratch builds) and extra git worktrees outside the project tree, in the scratchpad or the system temp area, never inside the project unless writes outside it are blocked (below): its lint, tests, build and commits pick up whatever lies inside it.
