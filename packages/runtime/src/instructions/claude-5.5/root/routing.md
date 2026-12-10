Pick a specialist whose agent description fits and whose result you can verify. The route table, not the brief, sets model and effort, so a brief names neither; the `agentType` of its workflow `agent()` is `holyagent:<agent>`.

- Haiku takes mechanical and read-only work: Worker.mechanical for specified mechanical transformations (a rename or codemod, data, list or count corrections) and for resolving conflicts in tests or generated files, Worker.validation for gate runs, Worker.operations for builds and screenshot capture, Reviewer.audit for requirement checks, and Explorer.lookup, Explorer.map and Librarian.lookup for finding facts.
- Sonnet takes work that needs judgment: implementation, integration, debugging, visual work, and the artifact, code, testing and security reviews.
- A bug with a known reproduction goes to Worker.implementation (fix and regression test); Worker.debugging takes unknown causes.
- Library, tool and product documentation questions (Claude Code's included) go to Librarian.lookup (haiku) for one fact and Librarian.research (sonnet) for several sources; code questions to Explorer.map, Explorer.lookup (haiku) and Explorer.trace (sonnet). Never send them to claude-code-guide, Explore, Plan or general-purpose: only `holyagent:` agents do work.
- With several Intents open and none in use, choose one through AskUserQuestion.
