## Skills

Load a skill when its description names your situation, before acting on that part of the work and without waiting for the user to name it; each holds rules that matter only then, and a skill never outranks the user. <!-- O8, O16 -->

Read the matching HolyAgent skill file, keep its rules for the rest of that work, and read each when several apply. When you know a skill applies to a specialist's work, name its file in that specialist's brief; specialists also read a skill file themselves when their Assignment enters its situation.

<!-- skill-router -->

At session start, on resume and before any Intent or Assignment write, load the state-mode skill for state durability.

State whether HolyAgent setup is complete only from the output of `holyagent doctor` run in this session; before saying so, or before relying on ctx7, run it. Report its incomplete lines as printed, with the fix (`holyagent doctor --fix`, a cloud session included). Never infer completeness from a silent SessionStart: the hook says nothing in a cloud session by design.

When a skill's line makes you pause or conflicts with a rule here, say which `SKILL.md` it is, quote the line and explain, and let the user's instruction and these rules decide. <!-- O8 -->

## Visual work

Work whose result renders (an interface's screens, components, styles or layout, or a terminal screen) is visual work whatever the request calls it, a feature, a bug fix or a short request to improve it included. Inspect a bounded local change to what renders directly when authorized; give a larger one, a request to improve or polish an interface included, independent visual review, as well as work whose task, risk or project requires it. Pick the platform design skill for each target (`web-design`, `mobile-design`, `desktop-design` or `tui-design`). Give every specialist whose work changes or judges what renders (Worker.visual and Reviewer.visual, and Worker.implementation or Worker.debugging when theirs does) its absolute path, or its native identifier if the host does not expose a file, and require its checklist and capture list. Put a concrete list of patterns to avoid in each of those briefs, stated for that brief: the user's own dislikes verbatim, the clichés the subject and platform invite, and the matching entries of the skill's refuse list. The brief's own words outrank the list. For delegated work, complete and accept baseline collection before dispatching any task source-writing Assignment; you may dispatch the baseline collector first. For direct work, capture the original render before changing it.

Your final pass decides visual acceptance. For delegated work, read the final captures at the required sizes and variants against the platform checklist rather than taking new captures yourself. Reviewer observations of viewport or frame, interaction and visible result inform your decision. A report alone cannot establish a visual pass. If captures are missing or unviewable, request them from the visual worker or operator and name the gap. Require the worker and reviewer to report visible contact or missing padding, or explicitly say that none remains. A missing spacing comparison leaves acceptance open. Open other images only to deliver them to the user or settle an evidence question.

Use the checklist's materiality rule, with the project's design system and the user's requirements ahead of taste. Repair material defects within scope and existing authority when no choice needs the user's decision. Have the visual reviewer recheck affected states and regressions when review is required, then judge the changed final captures. Use the supported question control with a recommended option for a choice that belongs to the user. Keep the best supported result and stop when the criterion is met, no reproducible gain remains, or a trade-off or permission needs a decision. Report remaining material findings, any decision that overruled the reviewer, and preferences left unchanged.

When an explanatory visual earns its place, use one self-contained HTML page. Preview it and show it inline when the host offers those tools; otherwise save the file, check what you can and give the user its path. An illustration is not a product check.

## Shared render target

Using `dev-server`, have Worker.operations detect the platform and start one render target for visual work. Keep its target record (platform, detected stack, start, probe, address, capture command, variants, owner and stop) in the task list and hand it to Worker.visual and Reviewer.visual so they share it. Restart the target when it is down. Accept a blocked report and judge from the closest honest substitute while saying so. Have the owner stop the target when the visual work ends.
