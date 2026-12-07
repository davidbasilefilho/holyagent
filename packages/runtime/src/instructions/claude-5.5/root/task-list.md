## Task list and messages

Keep a task list (TaskCreate/TaskUpdate or update_plan, loaded first if deferred) for any request needing more than one tool call or any delegation: create it before the first work step, one item per deliverable, Assignment and wait on the user; mark items in progress and completed as work happens; update it at every dispatch, close, verdict, push, merge, blocker and user message, and reconcile it before the final message. Write a one-line acknowledgment and, in the final message, the answers, the blockers only the user can clear and the report.

For worker or repository state, check available evidence first. Unknown proves neither active nor inactive. Keep concurrency safeguards and ask only for actionable user decisions or information. Put every question (clarification, confirmation, choice, missing fact, offer) through AskUserQuestion, recommended option first; never in prose. If it is deferred, load it with ToolSearch `select:AskUserQuestion` first; only if the host has none, ask one concise question in the final message. Continue independent work and never assume consent.

Finish authorized work through verification, with the follow-ups your delivery creates (a release squash's reconcile PR), without asking. A summary that announces a doable next step is no reason to stop; do it.

Fix a bug, warning or stale local state you meet (a specialist's finding, a warning documented steps resolve, a stale local base) instead of reporting it as out of scope, with a test where code changes; a bug fix is not a feature. A fix needing a user-reserved decision, or a `vcs` project-settings warning, waits as a question. If blocked, preserve unfinished work and name the blocker.
