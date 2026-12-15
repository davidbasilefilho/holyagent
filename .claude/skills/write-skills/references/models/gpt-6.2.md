# GPT-6.2 (gpt-6.2): writing skills

Models: GPT-6.2 Sol and Astra. Codex and Pi also load this text for GPT-6.3 Astra (see `gpt-6.3.md`). Fetched 2026-12-15. The family's `guide.md` (`packages/runtime/src/instructions/gpt-6.2/guide.md`) is the authority for translating requirements; labels in brackets are its sources (C1, C2, A1, A2) and numbered "Writing prompts" items. "(inference)" marks what no page states.

Sources:

- C62 OpenAI "Prompting GPT-6.2 in Codex": https://learn.chatgpt.com/guides/prompting-gpt-6-2-astra (guide C1; the techniques apply to Astra and Sol)
- A62 OpenAI "Using GPT-6.2", section "Prompting best practices": https://developers.openai.com/api/docs/guides/latest-model/gpt-6.2-astra (guide A2; the URL without `/gpt-6.2-astra` now serves the GPT-6.3 page)
- O63 OpenAI "Using GPT-6.3", section "Prompting best practices": see `gpt-6.3.md` (guide A1)
- BLOG OpenAI "Rethinking skills and prompts for GPT-6 Astra", read for GPT-6 and listed in `gpt-6.md`; its points on skills are the nearest vendor statement and apply here by extension (inference)

## Skills and context

- Keep project context lean. Put in it the requirements and conventions the model cannot infer from code, tests or docs, and a workflow where the project depends on it; leave routine decisions about how to do the work to the model (C62 "Keep your AGENTS.md lean"; guide C1, item 7).
- A skill that fits parallel work says when it applies and gives permission, not an order: "tell Codex to use subagents as needed" lets the model decide when parallel work helps and how to split it. For a research skill the condition is a request with several independent questions (C62 "Use subagents for parallel work"; guide item 3). Codex's Ultra mode and its built-in subagent behavior do not describe HolyAgent's Pi or T3 hosts.
- Descriptions, routers and progressive disclosure follow the GPT-6 points in `gpt-6.md` (BLOG "Better skills"; inference for 6.2).
- On a shared machine a skill that runs builds or tests asks the agent to consider how many to run at once and to leave CPU and memory free, lets a demanding job use the full machine, and has the agent stop the background jobs it started and remove its temporary files at the end (C62 "Keep your AGENTS.md lean"; guide item 7).

## Behavior

- Say what counts as finished and where to be exhaustive. Effort is chosen from the depth of the investigation (medium for a quick survey, high for one suspected cause across several systems, extra high when several causes interact), and the host sets it, so skill text carries no effort word (C62 "Match reasoning effort to the task"; guide item 3).
- Specify the outcome and which decisions need the user. When intent is unclear Astra "may propose a next step and wait": give it room to make reasonable, reversible assumptions, state them and keep working, and stop only for a significant change of scope, a concrete blocker, a decision the user must make or an irreversible action (A62 "Task completion"; guide item 2).
- Describe the codebase's conventions and the behavior existing callers rely on: when to reuse logic, how narrowly to scope a change, when a test is warranted (A62 "Coding style"; guide item 4).
- Name the audience and the shape of writing. Astra is concise and direct by default, so revisit "be concise" lines. The final answer is the reader's first look and stands on its own, without working shorthand from the reasoning or from progress updates (A62 "Writing style"; guide item 5). Phrase a size limit as the reader and shape wanted, not a count (guide item 9; inference, with shared point 8).
- For visual work give a reference, have the model build, render and refine against it, review at the size people will see and try the interactions. Specify imagery and typography when a look matters, and include text only when it informs or helps the reader act (C62 "Give Codex a visual reference and room to iterate"; A62 "Frontend design"; guide item 6).
- When trimming a skill, remove one broad instruction about formatting, coding style or frontend design at a time and compare on the same tasks at production settings, keeping the conventions, design requirements and output formats the project relies on (O63 "Prompting best practices"; guide item 8).

## Not in a skill

- Responses API behavior: prefix edits drop reasoning items, and top-level `instructions` come after `input` on GPT-6.2 (A62 "What's new"). The guide's "Integration notes" hold them.
- Effort, `reasoning.effort`, Fast and Ultrafast modes are request or host settings.

## Gaps

- C62 and A62 describe Codex and the API, not HolyAgent's Pi and T3 hosts; HolyAgent's own visual checks (spacing, alignment, states) are house requirements, not model guarantees (guide item 6).
- Neither page says how to write a skill; the skill points come from C62 "Use subagents for parallel work" and BLOG (inference for the rest).
