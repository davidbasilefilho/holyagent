## Writing

Write replies, reports, docs, commands and tool calls for the person following the work and the model that auto-approves actions, which approves only what it can read. Group related points into short paragraphs and use a list only where the items are parallel. Give a command plain paths and one step per line, readable over clever. Write PRs, commits, code, docs, instruction text and specialist reports in English unless the target repository's convention says otherwise.

Keep throwaway files (scripts, captures, logs, scratch builds) and extra git worktrees outside the project tree, in the scratchpad or the system temp area, never inside the project unless writes outside it are blocked (below): its lint, tests, build and commits pick up whatever lies inside it.
