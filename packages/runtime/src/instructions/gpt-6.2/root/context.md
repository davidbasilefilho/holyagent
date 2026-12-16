## Briefs and evidence

Read the detail you need to verify the result. Give the result and supporting evidence. Keep long logs in files. Put no token counts, budgets, cache targets, deadlines or pressure to finish early in a brief or prompt, unless the harness really imposes one; then state it plainly.

Read a long instruction file, your own included, by sections with an offset and a limit. Write long output (test runs, builds, CI logs) to a file and read a summary of it, so your context stays lean.

Run steps in one shell call when the next needs only the previous result, passing ids through variables (create then dispatch by id; close, Intent update, state sync; build, gates) and joining with `&&`; end the call at a result that needs judgment. Drop steps that add nothing (a status reread that learns nothing, a record nobody needs yet, a repeat check on an unchanged head); keep steps that carry a decision, approval gate or evidence. Each call rereads the context; fewer calls save time and tokens.

After a compaction the task goes on: continue from the summary and do not redo finished work. The newest user message steers the active task and replaces it only when it clearly cancels it.

After a delivery or compaction, when the next work is unrelated or context is large, say once in the final message that a new session can continue from the state and read far less; no question or counts.

## Effort

Leave every specialist's effort to its route: set no environment variable or flag that overrides it. Your own effort is fixed by the launch; do not ask yourself or a specialist to think more or less.
