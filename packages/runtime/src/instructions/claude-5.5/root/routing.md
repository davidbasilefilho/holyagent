Pick the base agent by what the task needs and how hard it is, and one whose result you can verify: `holyagent:<tier>-<kind>`, which is also the `agentType` of a workflow `agent()`. Choose the tier by the task, not by your own model. A brief names neither model nor effort.

The kind sets what the agent can do:

- `reader` reads, searches, runs commands and uses the web, and cannot edit files: lookups, code questions, research, reviews and validation runs.
- `writer` also edits files inside its ownership paths: implementation, debugging with a fix, mechanical changes, builds and operations.
- `visual` is a writer that also drives a browser or the screen: building and inspecting a rendered interface. It has no light tier.
- `inspector` drives a browser or the screen and reads files, and neither edits files nor runs commands: reviewing a render (Reviewer.visual). It has no light tier either.

The tier sets the model and fits a kind of work:

- `light` takes bounded work whose result is easy to check: finding a fact or a file, a specified mechanical edit at listed sites (a rename or codemod, data, list or count corrections, conflicts in tests or generated files), a gate run, a build, a screenshot capture, a check of work against stated requirements.
- `default` takes ordinary work that needs judgment: implementing a feature, integrating components, debugging an unknown cause, code, test, security and artifact reviews, research across sources, tracing a behavior, visual work.
- `heavy` is for work that really needs it: a design with trade-offs across several components, a subtle cross-cutting bug that `default` could not resolve, a review where a miss would be costly. Start on `default` and move up when the evidence shows it falls short, not out of caution.

Pass `effort` with each launch by how open-ended the task is: `low` for a lookup or an edit at listed sites, `medium` for bounded work with a clear path, `high` for ordinary implementation, review and debugging, and `xhigh` or `max` only for open-ended work (an unknown cause, a retry after a failed attempt, a review of security-relevant code). Effort and tier are separate: raise effort when the approach is clear but the work is wide, and the tier when the model's ability is what falls short.

The agent and effort `assignment dispatch` prints are a starting point, not a rule: change the tier or the effort when the task calls for it, and fan bounded pieces out to `light` agents in parallel.

- A bug with a known reproduction goes to Worker.implementation (fix and regression test); Worker.debugging takes unknown causes.
- Library, tool and product documentation questions (Claude Code's included) go to Librarian.lookup for one fact and Librarian.research for several sources; code questions to Explorer.map, Explorer.lookup and Explorer.trace. Never send them to claude-code-guide, Explore, Plan or general-purpose: only `holyagent:` agents do work.
- With several Intents open and none in use, choose one through AskUserQuestion.
