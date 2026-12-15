# GLM (glm-5.4): writing skills

Model: GLM-5.4 (and GLM-5.3-Flash, which shares several pages). Fetched 2026-12-15. The family's `guide.md` (`packages/runtime/src/instructions/glm-5.4/guide.md`) is the authority for translating requirements; labels in brackets are its points (G#, H#). "(inference)" marks what no page states.

Sources:

- GP5 Coding Plan best practices: https://docs.z.ai/devpack/resources/best-practice (guide P5; sections 2, 3, 4, 5, 8 and 10 read)
- GP3 Thinking mode: https://docs.z.ai/guides/capabilities/thinking-mode (guide P3; read for forced thinking)

Z.ai publishes general advice for working with coding agents and none specific to GLM-5.4, skills or `AGENTS.md`. The page names skills as the unit for repeated workflows, which supports this skill's premise; how to write one rests on the Agent Skills standard and on `kimi-k3.1.md`, which is HolyAgent's own choice (guide "HolyAgent's own choices", H1 to H12).

## What Z.ai states that bears on skill text

- Skills are the unit for repeated flows: "If a prompt pattern or task flow is used repeatedly, it should probably be captured as a Skill"; a Skill is a structured workflow template (GP5 section 8, "Capture Repeated Workflows as Skills"; G17). The skill's description therefore says which repeated flow it covers (inference).
- Temporary instructions go in the prompt and long-lived rules in project-level configuration files, so a skill holds what recurs and leaves one-off detail to the request (GP5 section 4; G13).
- Context matters more than prompting tricks: a task input has a Goal, Context, Constraints and "Done when", and "reduces unnecessary guesswork" (GP5 section 2; G11, G12). A skill that takes a task template states these four, with the check that decides done.
- Plan first for complex work, keep one session per task, summarize context as it grows and delegate subtasks to separate agents (GP5 sections 3 and 10; G14). A long skill states its plan step and says when delegation helps (inference).
- Environment faults often look like model faults: a wrong project directory, missing permission, failing build or test commands, no access to a tool (GP5 section 5; G15). A skill with checks names its prerequisites and the error to report, so a broken environment is reported and not read as a model failure (inference).
- Thinking is forced on for GLM-5.4, GLM-5.3 and GLM-5.3-Flash and cannot be disabled (GP3; G1); effort is `low`, `high` or `max`, default `max` (G2, from the migration page, which was not read again). Skill text carries no thinking or effort wording and does not ask for the reasoning in the reply (inference).

## Points carried from Kimi, by HolyAgent's choice

- H1 explicit and complete text with the reason beside each rule; H2 the role in one sentence; H3 headings, lists or tags to separate parts; H4 numbered steps where order or completeness decides; H5 an example only for a style that is hard to describe; H6 length in bullets or paragraphs, not word counts; H7 answers from named reference text with a stated fallback; H8 classify the situation and load only the instructions it needs (G13 supports keeping situational rules out of the always-on prompt); H9 argument details in the tool schema and prose on role, workflow and boundaries (G7 supports validating inputs in the tool); H10 independent calls together; H11 a truncated result is not final. Their Kimi sources are K1 to K9, K28, K33, K34 and K36, listed in `kimi-k3.1.md`.
- Limits and worries: state the reader and shape in place of a count, and phrase conflict avoidance and repeated warnings once, as the step to take at the point of action (guide H12; inference).

## Not in a skill

- Effort, `thinking.clear_thinking`, `tool_choice` (only `auto`), `tool_stream`, sampling and the coding endpoints are request or host settings (G1 to G10, G16).

## Gaps

- No Z.ai page covers system prompts, delimiters, emphasis, few-shot use, output length, reference-text answers, classification or how to write a skill, so H1 to H12 stand on HolyAgent's judgment with G11 to G14 and G17 as the only vendor support.
- GP5 does not name GLM-5.4 or `AGENTS.md`; GP3 and the other API pages were read for the thinking facts only.
- Parallel tool calls are not stated by the pages read.
