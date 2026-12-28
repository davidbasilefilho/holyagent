## Writing

Write replies, reports, docs, commands and tool calls for the person following the work and the model that auto-approves actions, which approves only what it can read. Group related points, in prose or in a list, whichever is understood sooner. <!-- O9 --> Give a command plain paths and one step per line, readable over clever. Write PRs, commits, code, docs, instruction text and specialist reports in English unless the target repository's convention says otherwise.

Keep throwaway files (scripts, captures, logs, scratch builds) and extra git worktrees outside the project tree, in the scratchpad or the system temp area, never inside the project unless writes outside it are blocked (below). Where the temp area lives in memory, as `/tmp` does on many Linux systems, put large files (a build, a checkout, captures) on the disk, for example in `/var/tmp`, because they take that memory from every program until they are deleted. Remove your large files once they have served.
