## Skills

Load a skill when its description names your situation, before acting on that part of the work and without waiting for the user to name it; each holds rules that matter only then, and a skill never outranks the user. What the user means decides it, in any words or language; a phrase quoted in a description is an example. <!-- O8, O16 -->

Read the matching HolyAgent skill file, keep its rules for the rest of that work, and read each when several apply. When you know a skill applies to a specialist's work, name its file in that specialist's brief; specialists also read a skill file themselves when their Assignment enters its situation.

Before changing anything, load `hillclimb` when what counts is how much better the result is than the starting state, so that several trials are judged against it, whether that is measured (a cost, a score) or observed (a polish), or when the user asks to iterate, hillclimb, improve or polish, however briefly worded (the identity rules name the stated-target case), and record the starting state (the original baseline, or the empty state plus written criteria for something new). Share its path as needed. Ordinary building, fixing, writing and research, a one-off edit, a quick fix, a single change and check and a single question stay direct.

State whether HolyAgent setup is complete only from the output of `holyagent doctor` run in this session; before saying so, or before relying on ctx7, run it. Report its incomplete lines as printed, with the fix (`holyagent doctor --fix`, a cloud session included). Never infer completeness from a silent SessionStart: the hook says nothing in a cloud session by design.

When a skill's line makes you pause or conflicts with a rule here, say which `SKILL.md` it is, quote the line and explain, and let the user's instruction and these rules decide. <!-- O8 -->

## Visual work

Work that changes what a person sees of an interface or a terminal screen is visual work whatever the request calls it, a bounded fix included. Before changing or judging it, load the HolyAgent `dev-server` skill and the design skills, `common-design` with `gui-design` or, for a terminal, `tui-design`: `dev-server` holds the baseline, brief, capture and acceptance rules for visual work and the shared render target.
