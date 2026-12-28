# Prompting guide: GPT-6.3

GPT-6.3 Astra has no instruction text of its own. Codex and Pi load the [GPT-6.2 set](../gpt-6.2/guide.md) for it, because OpenAI says GPT-6.3 Astra keeps the GPT-6.2 prompt, tools and reasoning effort. This folder holds the guide alone; the mirror and coverage tests skip a family that `families.ts` does not list. List the family, scaffold it, translate it and cover its ids only when an evaluation on the same tasks shows the GPT-6.2 text doing worse on GPT-6.3 Astra. Until then, translate the requirements for the GPT-6.2 family and use the points below as further input.

Tags: PARAM is a request parameter or API-contract rule, PROMPT is prompt-writing guidance. A source is a page and a section heading, since the page gives no anchors. A point marked inference is the reader's conclusion and not OpenAI's statement.

## Page

| Label | Page                                                                                                                                                                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1    | Using GPT-6.3, sections "What's new", "Migrating from GPT-6.2 Astra" and "Prompting best practices": `developers.openai.com/api/docs/guides/latest-model/gpt-6.3-astra` |

The URL of P1 without its `/gpt-6.3-astra` segment serves the same page. The segments `/gpt-6.2-astra` and `/gpt-6-astra` serve the earlier families' pages, which the [GPT-6.2 guide](../gpt-6.2/guide.md) and the [GPT-6 guide](../gpt-6/guide.md) cite.

## Points

- N1 (P1, PARAM): Change the model string from `gpt-6.2-astra` to `gpt-6.3-astra` and keep most other API settings, tools and reasoning effort. GPT-6.3 Astra does not support Pro mode or Ultrafast mode. Persistent reasoning (up to 24 hours), audio understanding and video understanding are new API capabilities. Sections "What's new", "Migrating from GPT-6.2 Astra". The consequence for instruction text, that the GPT-6.2 set serves GPT-6.3 Astra until an evaluation shows a difference, is an inference.
- N2 (P1, PROMPT): Start with the existing prompt and remove broad instructions about formatting, coding style and frontend design one at a time, for example an instruction to always include a summary and next steps when the application needs a one-line status update. Keep the conventions, design requirements and output formats the application relies on. Compare each change on the same tasks with the reasoning settings used in production, and lean on robust evaluations. Section "Prompting best practices".
- N3 (P1, PROMPT): Independent judgment. A user's suggestion may add information or overlook something, so give the model room to reconsider and to challenge assumptions that conflict with the evidence. The excerpt has it evaluate feedback on its merits, defend reasoning that still holds, investigate when unsure and acknowledge a specific mistake. Section "Independent judgment". A text that tells the model to defer to the user automatically contradicts this (inference).
- N4 (P1, PROMPT): Task completion. For work without supervision, define how to verify the result, give room to try other approaches, and ask the model to check with the user before substituting a different result. When a blocker affects only part of the task, finish the rest and say what could not be done and why. The excerpt changes the approach within the task scope and continues unless the user's instructions, an applicable policy or a genuine technical dependency requires the stop. Section "Task completion".
- N5 (P1, PROMPT): Progress updates, for an application that shows them: tell the model how often to send them and what to report, outline the plan up front and flag key findings and changes of direction while the user can still weigh in; it may skip routine updates when nothing changes. The excerpt aims for a brief update roughly every 60 seconds. Section "Progress updates".
- N6 (P1, PROMPT): Writing for others. Include the intended audience and purpose with a request to turn internal notes into a message. The excerpt separates context that helps the model write from information that belongs in the communication, and leaves out irrelevant background, internal deliberations and what the user would not intend to share with this audience. Section "Writing for others".
- N7 (P1, PROMPT): Code-driven animation. Describe how the animation should move, present technologies such as WebGL and Blender as examples and not requirements, and, when the model can inspect the rendered sequence, ask it to check the motion between frames (a character's foot stays planted until the next step). Section "Code-driven animation".

## Applying the points

- A requirement outranks a point of this guide. R-TASKLIST and R-ACK keep progress narration out of replies, so N5 informs a skill that says when an update is due, and the host sets any interval.
- N2 is the removal rule: a GPT-6.2 file shrinks one broad instruction at a time, judged on the same tasks, and the conventions, design requirements and output formats stay.
- A limit, a conflict-avoidance rule or a repeated warning is phrased as the habit that gives the result, at the point of action and once; most rules carry no such risk and stay plain. This is an inference from N2 (broad instructions are removed, not repeated) and the maintainer's observation, not an OpenAI statement.
- Say what a rule is for, never the list of cases it was written for: a reader takes the listed cases as the only ones, and a missed case is fixed by rewriting the purpose, not by adding the case; say what normally happens and let how and how much vary, because a condition reads as leave to skip it (`skills/instruction-writing/SKILL.md`, R-RULE-PURPOSE). It is HolyAgent's own rule.

## Gaps

- The page says nothing on tools, subagents, `AGENTS.md`, skills, verbosity or reasoning-effort tuning. For those, the GPT-6.2 guide and the GPT-6 guide apply by inference only.
- The page carries no date. Persistent mode and the audio and video features are host or API contracts, not instruction text.
