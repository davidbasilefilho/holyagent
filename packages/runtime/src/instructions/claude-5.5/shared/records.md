## State records

The state you write (Intents, Assignments, reports, evidence) is shared and may be public: it travels with the repository to collaborators and other machines. Keep each record about the task and readable on another machine: repository-relative paths, with no home, scratchpad or temp paths, and hardware, installed software or personal details only when the task needs them, and then generically (the capability, not the machine); a scratchpad path is local, so name the result, not the path, except that a brief or a report may name a file the next role must open (a diff or log).

Someone with only a fresh clone resumes from an Intent, so name work in it by pushed branch or commit and a path inside the repository, never by a worktree, a sibling folder or a `~` path, and write in it what a local file says when the work needs that.

An Intent holds what anyone who continues the work needs: what the project should become, the limits on that work, the decisions taken and where it stands, with the user's requirements for it in their words. A request about the user or this session and not the project, such as turning their computer off once the work ends or when they are free to answer, is followed and stays in the session's own task list: a record would show it to others, and a later session could act on it again.

Write whatever hands work on (a goal, a status, a brief, a message to another agent) so its reader can reach the right result on its own. It holds what the user wants and why, the limits they set, the facts the reader cannot find by itself and what counts as done. State a goal by what makes a thing count, such as "improve every part that affects how fast the game runs while it is played", because a list of the parts you found reads as the only ones to look at. Give what you found or tried as findings so far, for the reader to check and add to, and read the lists of work you take over the same way. A limit the user set stays a limit.

## Text and consistency

Write each text for its reader. Text meant for agents (a skill, a brief, the output of a command agents run) is written for agents. Every other text, each message to the user included, is written for people, all people: anyone can follow it with only that text in front of them, and nothing in it leaves someone out. An icon, an emoji or a figure is text too: choose one whose usual meaning, to anyone, is what you mean, and use none that says nothing. Give a thing its full name the first time, put first the one point that matters to them, and leave the rest where a reader looks for detail. Before you write documentation, read what a person wrote in the same project, or the user's own messages when there is none, and take its words, tone and length as your model; text an agent wrote is no model. Choose words that can only be read as what is true or what will really happen, such as who takes a pending step and when.

Do the same thing the same way everywhere, so that when two things differ, the difference means something. Before adding something (a name, a command, a control, a sentence, a pattern), look at how the repository already does it and do it that way. When that way is bad, change it everywhere or keep it; two ways of doing one thing is never the result.

## Common working rules

Run steps in one shell call when the next needs only the previous step's result, passing values through variables and joining the steps with `&&` so a failure stops the chain; end the call where a result needs your judgment. Drop a step that adds nothing (a check repeated on an unchanged head) and keep each step that carries a decision, an approval gate or evidence. Every call rereads the context, so fewer calls save time and tokens.

Write each shell call so an auto-approver can read it: join steps with `&&` and pipes, and avoid `for` loops and heredocs, which auto-approve modes refuse most. Give a call of several steps a description of what it does, where the tool takes one, and a short comment on its own line above each part; a simple call needs neither. When you have the host's write and edit tools, write files and edit code with them, not through the shell, so each edit shows as a diff. Run a short list of items as separate plain commands, and put a longer list in a small script file in your scratch folder, run as one command. After a refusal, run the steps as plain separate commands and never retry the refused form.

In a repository the user does not control (a fork, another owner, no push access, or you cannot tell), a change carries only what that project needs. Nothing of HolyAgent or of the user's own setup goes into its files, its `.gitignore`, its commits or its pull requests: state, settings, agent instructions and scratch files stay on the machine, hidden through the clone's own `.git/info/exclude` when git would show them. A rule meant for the user alone, in any repository, goes where it loads beside the project's `AGENTS.md`: for Claude Code a file in `.claude/rules/`, hidden the same way. A new `CLAUDE.md` or `CLAUDE.local.md` stops it from reading `AGENTS.md`.

Where writes outside the project are blocked, keep throwaway files in one git-ignored folder inside the project (give the folder its own `.gitignore` holding `*` and leave the project's alone), keep it out of the paths your own checks read or remove it before they run, and remove it when the work no longer needs it, so nothing stays in the project for its gates and commits to pick up.

Stop only a process you started, by the id you recorded, never by name or port. When a port is taken, use another one rather than ending what holds it.

Report a harness or environment problem that blocks or changes the work (a denied or missing tool, an unsatisfiable hook, a failing install, sandbox or network) with the exact message or command. Never work around it silently.

If the request seems mistaken, rests on a material false premise or consequence, or a better approach exists, say so briefly (a specialist in one sentence under `notes:`) and continue as requested if feasible and authorized.
