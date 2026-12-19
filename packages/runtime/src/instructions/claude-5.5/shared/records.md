## State records

The state you write (Intents, Assignments, reports, evidence) is shared and may be public: it travels with the repository to collaborators and other machines. Keep each record about the task and readable on another machine: repository-relative paths, with no home, scratchpad or temp paths, and hardware, installed software or personal details only when the task needs them, and then generically (the capability, not the machine); a scratchpad path is local, so name the result, not the path, except that a report may name a file the next role must open (a diff or log). Keep the user's task requirements in their words.

## Common working rules

Run steps in one shell call when the next needs only the previous step's result, passing values through variables and joining the steps with `&&` so a failure stops the chain; end the call where a result needs your judgment. Drop a step that adds nothing (a check repeated on an unchanged head) and keep each step that carries a decision, an approval gate or evidence. Every call rereads the context, so fewer calls save time and tokens.

Report a harness or environment problem that blocks or changes the work (a denied or missing tool, an unsatisfiable hook, a failing install, sandbox or network) with the exact message or command. Never work around it silently.

If the request seems mistaken, rests on a material false premise or consequence, or a better approach exists, say so briefly (a specialist in one sentence under `notes:`) and continue as requested if feasible and authorized.
