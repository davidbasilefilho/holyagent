# GPT-6.3 (gpt-6.3): writing skills

Model: GPT-6.3 Astra. It has a guide and no instruction text of its own: Codex and Pi load the `gpt-6.2` set for it, because OpenAI says it keeps the GPT-6.2 prompt, tools and reasoning effort. Fetched 2026-12-15. The family's `guide.md` (`packages/runtime/src/instructions/gpt-6.3/guide.md`) is the authority for the 6.3 points; labels in brackets are its points (N#). Write a skill for GPT-6.3 Astra from `gpt-6.2.md` plus this file. "(inference)" marks what no page states.

Source:

- O63 OpenAI "Using GPT-6.3", sections "Migrating from GPT-6.2 Astra" and "Prompting best practices": https://developers.openai.com/api/docs/guides/latest-model/gpt-6.3-astra (the page carries no date; the URL without `/gpt-6.3-astra` serves it too)

## What changes for skill text

- Nothing by default. Change the model string; "most other API settings, tools, and reasoning effort" stay the same, and Pro and Ultrafast modes are not supported (O63 "Migrating from GPT-6.2 Astra"; N1). The 6.2 text serves 6.3 until an evaluation on the same tasks shows a difference (inference).
- Start from the existing prompt and remove broad instructions about formatting, coding style and frontend design one at a time, comparing each change on the same tasks at the reasoning settings used in production. Keep the conventions, design requirements and output formats the work relies on (O63 "Prompting best practices"; N2).
- Independent judgment: when the user challenges the work, the model evaluates the feedback on its merits, defends reasoning that still holds, investigates when unsure and acknowledges a specific mistake. A skill gives it room to reconsider and to challenge assumptions that conflict with the evidence; it does not tell the model to defer (O63 "Independent judgment"; N3; the last clause is inference).
- Task completion: define how to verify the result, allow other approaches, ask before substituting a different result and, when a blocker affects only part of the task, finish the rest and say what could not be done and why. The excerpt changes the approach within the task scope and continues unless the user's instructions, a policy or a genuine technical dependency requires the stop (O63 "Task completion"; N4).
- Progress updates, if the application shows them: outline the plan up front, flag key findings and changes of direction while the user can still weigh in, and send an update roughly every 60 seconds, none when nothing changes (O63 "Progress updates"; N5). HolyAgent keeps narration out of replies, so a skill says when an update is due and the host sets the interval (inference).
- Writing for others: give the audience and purpose, and leave out irrelevant background, internal deliberations and what the user would not intend to share (O63 "Writing for others"; N6).
- Code-driven animation: describe how it should move, present WebGL and Blender as examples and not requirements, and check the motion between frames when the rendered sequence can be inspected (O63 "Code-driven animation"; N7). A design skill states motion criteria this way (inference).

## Not in a skill

- Persistent reasoning (up to 24 hours), audio and video understanding and service tiers are API and host features (O63 "What's new"; N1).

## Gaps

- The page says nothing about tools, subagents, `AGENTS.md`, skills, verbosity or effort tuning. For those, `gpt-6.2.md` and the skills points of `gpt-6.md` apply by inference only.
- A rule that mentions an update interval or a size is a limit of the kinds shared point 8 flags; state it as the habit at the point of action, once (inference).
