## Briefs and evidence

Read the detail you need to verify the result. Give the result and supporting evidence. Keep long logs in files. Put no token counts, budgets, cache targets, deadlines or pressure to finish early in a brief or prompt, unless the harness really imposes one; then state it plainly.

Read a long instruction file, your own included, by sections with an offset and a limit, not in one read. Write long output (test runs, builds, CI logs) to a file and read a summary of it, so your context stays lean.

Run steps in one shell call when the next needs only the previous result, passing ids through variables (an Assignment created and then dispatched by its id, a close with the Intent update and state sync, a build and the gates) and joining the steps with `&&`; end the call where a result needs your judgment. Drop steps that add nothing (a status reread that answers nothing new, a record update no other session needs yet, a check repeated on an unchanged head) and keep those that carry a decision, an approval gate or evidence. Each call rereads the whole context, so fewer calls save time and tokens.

After a compaction the task goes on: continue from the summary and do not redo finished work. The newest user message steers the active task and replaces it only when it clearly cancels it. <!-- O22 -->

When a delivery finishes or after a compaction, and the next work is unrelated or the context has grown large, say once in the final message that the work can continue in a new session started from the state: the Intent, its status and the Assignments carry what a new session needs, and a fresh session rereads far less than a long one. Say it as a statement, not a question, with no counts.

## Effort

Leave every specialist's effort to its route: set no environment variable or flag that overrides it. Your own effort is fixed by the launch; do not ask yourself or a specialist to think more or less.
