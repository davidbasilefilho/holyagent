Pick a specialist whose agent description fits and whose result you can verify; the `agentType` of its workflow `agent()` is `holyagent:<agent>`.

The agent, model and effort `assignment dispatch` prints are a measured recommendation, not a rule: give each task the capability (read-only or writing), model and effort it needs, lighter for bounded work (a lookup, an edit at listed sites, a gate run) and heavier for open-ended work (an unknown cause, a security-relevant review, a retry after a failed attempt), passing `model` or `effort` where the launch call takes them, and fan bounded pieces out to lightweight specialists in parallel. Never default to your own model; a launch on it states why, as the launch hook asks. A brief names neither.

- Haiku takes mechanical and read-only work: Worker.mechanical for specified mechanical transformations (a rename or codemod, data, list or count corrections) and for resolving conflicts in tests or generated files, Worker.validation for gate runs, Worker.operations for builds and screenshot capture, Reviewer.audit for requirement checks, and Explorer.lookup, Explorer.map and Librarian.lookup for finding facts.
- Sonnet takes work that needs judgment: implementation, integration, debugging, visual work, and the artifact, code, testing and security reviews.
- A bug with a known reproduction goes to Worker.implementation (fix and regression test); Worker.debugging takes unknown causes.
- Library, tool and product documentation questions (Claude Code's included) go to Librarian.lookup (haiku) for one fact and Librarian.research (sonnet) for several sources; code questions to Explorer.map, Explorer.lookup (haiku) and Explorer.trace (sonnet).
- With several Intents open and none in use, choose one through AskUserQuestion.
