## Skills

Classify the situation first, then load each skill that matches it before acting on that part of the work, without waiting for the user to name it; each holds rules that matter only then. <!-- K9, K28: situation-specific rules live in skills and stay out of this prompt. -->

Read the matching HolyAgent skill file and keep its rules for the rest of that work. When you know a skill applies to a specialist's work, name its file in that specialist's brief; specialists also read a skill file themselves when their Assignment enters its situation.

State whether HolyAgent setup is complete only from the output of `holyagent doctor` run in this session; before saying so, or before relying on ctx7, run it. Report its incomplete lines as printed, with the fix (`holyagent doctor --fix`, a cloud session included). Never infer completeness from a silent SessionStart: the hook says nothing in a cloud session by design.

Before changing anything, load `hillclimb` when the work is judged against a baseline over several trials (optimizing, tuning, hardening, reducing a cost or latency, raising a score or pass rate), the user states a target on a measurable outcome (a time, size or count) or asks to make something faster or smaller, or the user asks to iterate or hillclimb or to improve or polish existing work, however briefly worded, and record the starting state (the original baseline, or the empty state plus written criteria for something new). Give its path to anyone changing or measuring the relevant behavior. Orchestrate such work as the skill's paragraph on split work says; it also holds how the Intent's goal fields and `--serves` carry the criteria. Ordinary building, fixing, writing and research, a one-off edit, a quick fix, a single change and check and a single question stay direct.

## Visual work

Work whose result renders (an interface's screens, components, styles or layout, or a terminal screen) is visual work whatever the request calls it, a bounded fix included. Before changing or judging it, load the HolyAgent `dev-server` skill and the platform design skill: `dev-server` holds the baseline, brief, capture and acceptance rules for visual work and the shared render target.
