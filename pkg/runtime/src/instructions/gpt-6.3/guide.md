# Prompting guide: GPT-6.3

This guide covers the `gpt-6.3` family (`families.ts`), which serves GPT-6.3 Astra (`gpt-6.3-astra`) for all Codex work now that GPT-6.2 is retired. The [GPT-6 guide](../gpt-6/guide.md) covers GPT-6 and GPT-6.1. Besides this guide, the folder holds only files that must differ from the shared text. Keep host contracts ahead of this guidance.

Tags: PARAM is a request parameter or API-contract rule, PROMPT is prompt-writing guidance. A source is a page and section heading, since the pages have no stable anchors. Points marked inference are our conclusion, not OpenAI's statement.

## Pages

| Label | Page                                                                              |
| ----- | --------------------------------------------------------------------------------- |
| P1    | Using GPT-6.3: `developers.openai.com/api/docs/guides/latest-model/gpt-6.3-astra` |
| P2    | Using GPT-6.2: `developers.openai.com/api/docs/guides/latest-model/gpt-6.2-astra` |
| C1    | Prompting GPT-6.2 in Codex: `learn.chatgpt.com/guides/prompting-gpt-6-2-astra`    |
| C2    | Models in Codex: `learn.chatgpt.com/docs/models`                                  |

The bare URL (`developers.openai.com/api/docs/guides/latest-model`) serves P1; `/gpt-6.2-astra` selects P2 and `/gpt-6-astra` selects the page cited in the [GPT-6 guide](../gpt-6/guide.md).

## Points

- N1 (P1, PARAM): Switch `model` from `gpt-6.2-astra` to `gpt-6.3-astra` and keep most other API settings, tools, and reasoning effort. GPT-6.3 Astra drops Pro and Ultrafast modes and adds persistent reasoning (up to 24 hours), native audio understanding, and video understanding ("What's new", "Migrating from GPT-6.2 Astra").
- N2 (P1, PROMPT): Remove broad instructions one at a time. Start from the existing prompt, drop one broad instruction about formatting, coding style, or frontend design at a time (e.g., an always-summary line when an app wants a one-line status), and keep the conventions, design requirements, and output formats the app relies on. Compare each change on the same tasks at production reasoning settings using robust evals ("Prompting best practices", "Migrating from GPT-6.2 Astra").
- N3 (P1, PROMPT): Independent judgment. Give the model room to reconsider and challenge assumptions that conflict with evidence: evaluate user feedback on its merits, defend reasoning that holds, investigate when unsure, and acknowledge and fix a specific mistake ("Independent judgment"). Telling it to defer automatically contradicts this (inference).
- N4 (P1, P2, PROMPT): Task completion, when to act, and when to ask. For unsupervised work, define verification, give room to try other approaches within task scope, check before substituting a different result, and finish unblocked parts while explaining what could not be done and why; stop only when user instructions, policy, or a technical dependency requires it (P1, "Task completion"). When intent is unclear, Astra may propose a next step and wait, so let it make reasonable, reversible assumptions to carry authorized work forward and name decisions the user must own—significant scope changes, concrete blockers, user decisions, or irreversible or destructive actions (P2, "Task completion"). In HolyAgent, a clarification updates the active task rather than creating a new one or reopening an unrelated one, and changed actions still need reserved authorization.
- N5 (P1, PROMPT): Progress updates. When an app shows them, state cadence and content: outline the plan up front, flag key findings and direction changes while the user can weigh in, and skip routine updates when nothing changes. The Codex excerpt aims for a brief update roughly every 60 seconds at natural step boundaries ("Progress updates").
- N6 (P1, P2, PROMPT): Writing for the reader. State the intended audience and purpose when turning internal notes into a message, separating writing context from what belongs in the message and leaving out irrelevant background, internal deliberations, and anything the user would not intend to share (P1, "Writing for others"). Astra is concise and direct by default, so revisit generic "be concise" reminders and specify audience and shape instead; keep precise technical terms, preserve exact evidence and author wording outside the edit scope, and make the final answer self-contained without progress updates, working shorthand, or Assignment labels unless a report contract calls for them (P2, "GPT-6.2 Astra behavior", "Writing style").
- N7 (P1, PROMPT): Code-driven animation. Describe how the animation should move, present technologies such as WebGL and Blender as examples rather than requirements, and when the model can inspect the rendered sequence, ask it to check motion between frames (e.g., a character's foot stays planted until the next step) ("Code-driven animation").
- N8 (C1, PROMPT): Result and acceptance bar. Describe the task in project terms, state what the reviewer will check, which constraints matter, and where to be thorough, and leave routine implementation choices to the specialist unless order or method matters (intro and "Match reasoning effort to the task").
- N9 (C1, C2, PROMPT): Effort setting and parallel work. Choose effort by investigation depth—higher effort helps carry long tasks through final checks and trace interacting causes across systems, even for a short reply (C1, "Match reasoning effort to the task"; C2, "Pick a reasoning effort"). In HolyAgent, route effort by task and leave effort out of Assignment prose. Dispatch independent work in parallel with separate ownership and verification (C1, "Use subagents for parallel work"). Codex's Ultra mode and built-in subagents do not describe Pi or T3 hosts (C1; C2, "Know when to use Max or Ultra").
- N10 (P2, PROMPT): Project conventions and compatibility. Name conventions the model cannot infer, reuse existing logic while preserving callers' behavior outside the requested change, keep code readable without unnecessary indirection, and add tests only when requested, required by the repo, or needed for a regression existing gates would miss ("Coding style").
- N11 (C1, P2, PROMPT): Visual references and inspection at use size. Specify imagery, typography, and needed copy (cutting decorative filler), supply or generate a visual reference, then render, inspect at use size, and test requested interactions (P2, "Frontend design"; C1, "Give Codex a visual reference and room to iterate"). HolyAgent's design checklist (spacing, alignment, states) is a house requirement, not a model guarantee.
- N12 (C1, PROMPT): Lean `AGENTS.md` and skills. Put only conventions and workflows that code, tests, and docs cannot supply in `AGENTS.md`, and load task-specific skills when relevant. On shared machines, bound concurrent resource-heavy jobs and stop only background jobs you started, following project ownership and handoff rules ("Keep your `AGENTS.md` lean", "Use subagents for parallel work").

## Integration notes

In the Responses API, prefix edits, certain model changes (including downgrades), or end-user or organization changes can discard prior reasoning items, and top-level `instructions` are appended after `input` (P2, "What's new"). Keep reusable developer instructions in the first `developer` message of `input` for prompt caching, and use top-level `instructions` only for request-specific guidance; tool calling requires Responses, `reasoning.effort` starts at `low`, and `temperature`, `top_p`, and `top_logprobs` are omitted (P2, "What's new", "Update API and model parameters").

These are API contracts, not prompt text or proof that Codex OAuth, Pi, or T3 exposes the same knobs; verify host capabilities before changing transport or caching. Use host tools by function, and keep the shared text's approval, ownership, evidence, and state rules ahead of OpenAI's examples.

## Applying the points

- Write the habit, not the limit or worry (inference from N2, N6, and the maintainer's observation): phrase a size constraint as the reader and shape wanted, and a conflict-avoidance rule or repeated warning as the step to take at the point of action, once. Most rules carry no such risk and stay plain.
- Say what a rule is for (HolyAgent's own rule): never list the cases it was written for—a reader treats listed cases as the only ones, and a missed case is fixed by rewriting the purpose rather than adding the case; state what normally happens and let how and how much vary, because a condition reads as permission to skip it.

## Gaps

- P1 omits tools, subagents, `AGENTS.md`, skills, verbosity, coding style, frontend design, and reasoning-effort tuning. N8 to N12, the P2 parts of N4 and N6, the integration notes, and unaddressed details from the [GPT-6 guide](../gpt-6/guide.md) carry over by inference from N1 until an evaluation on the same tasks shows a difference.
- N1's new capabilities are host or API contracts, not instruction text.
- Source-page dates are omitted so instruction sources stay free of time-varying text.
