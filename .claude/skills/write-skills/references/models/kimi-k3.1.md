# Kimi (kimi-k3.1): writing skills

Model: Kimi K3.1 Pro. Fetched 2026-12-15. The family's `guide.md` (`packages/runtime/src/instructions/kimi-k3.1/guide.md`) is the authority for translating requirements; labels in brackets are its points (K#). MiniMax and GLM start from this file (see `minimax-m4.md`, `glm-5.4.md`). "(inference)" marks what no page states.

Sources:

- P1 Best Practices for Prompts: https://platform.kimi.ai/docs/guide/prompt-best-practice (read at the sections cited)
- P2 Kimi K3.1 Pro quickstart: https://platform.kimi.ai/docs/guide/kimi-k3-1-pro-quickstart (read for thinking and effort)
- P3 Build an Agent with Kimi K3: https://platform.kimi.ai/docs/guide/use-kimi-k3-to-setup-agent (read at the sections cited; its example uses `kimi-k3`, not K3.1 Pro)

The pages carry no dates and no guidance on skills, `AGENTS.md` or instruction files. Skill structure for this family rests on the Agent Skills standard (`agent-skills-standard.md`); the points below are the prompt-writing points that bear on skill text (inference for that application).

## Writing the body

- Make instructions explicit and complete, because "the model can't read your mind": the details, the context, and the format wanted, shown (P1 "Write Clear Instructions"; K1, K2). The reason beside a rule lets the reader apply it beyond the example (inference).
- Name the role in one sentence when it changes behavior (P1 "Requesting the Model to Assume a Role Can Yield More Accurate Output"; K3).
- Separate parts that need different handling with headings, XML tags or triple quotes (P1 "Using Delimiters in Your Request…"; K4).
- Spell out the steps of a task as numbered steps; explicit steps are easier to follow and give better output (P1 "Clearly Define the Steps Needed to Complete the Task"; K5). Keep this to tasks where order or completeness decides (inference, from shared point 4).
- Give examples of the output wanted: general guidance with a few examples is "usually more efficient than showing all permutations of the task", and few-shot suits styles that are hard to describe (P1 "Provide Examples of Desired Output to the Model"; K6).
- State length as paragraphs or bullets: word counts are "not highly precise", and the model follows a set number of paragraphs or bullets better (P1 "Specify the Desired Length of the Model's Output"; K7). The same logic favors the reader and shape over any count (inference).
- Ground answers in supplied material: the skill names the file or source to read first and what to say when the answer is absent (P1 "Guide the Model to Use Reference Text to Answer Questions"; K8).

## Structure and tools

- Classify the situation first and give only the instructions that class needs: one skill per task class, detail in reference files (P1 "Categorize to Identify Instructions Relevant to User Queries"; K9; P3 "Break Down the Task"; K25).
- Split work into retrieve, analyze and deliver, and let the model plan and judge while tools do retrieval and deterministic work: a script in the skill does the deterministic step (P3 "Break Down the Task"; K25; the script is an inference).
- Keep prose on role, workflow and quality boundaries; leave argument details in the tool's schema, and do not replace schema constraints with prompt text (P3 "Design the Prompt", "Run and Troubleshoot"; K28, K36).
- Add constraints incrementally as format, compliance or audience change, not as one long list written first (P3 "Design the Prompt"; K29).
- Expose only the tools the task needs and avoid overlapping ones: the skill names the one tool or command for a job (P3 "Custom Tools and Optimization"; K37).
- Treat a truncated result as a failure and return a failed call's error while the other calls continue (P3 "Complete Agent Loop"; K33, K34).

## Not in a skill

- Thinking is always on and cannot be disabled; effort is the top-level `reasoning_effort` (`low`, `high`, `max`, default `max`), and reasoning arrives separately as `reasoning_content` (P2 "Reasoning effort", "FAQ"; K12, K13, K17). Skill text carries no effort or thinking wording and does not ask for the reasoning in the reply; ask for a short summary of actions (inference).
- `tool_choice`, `temperature`, `top_p`, caching and message-history contracts belong to the host (P2; K14, K15, K21, K23).

## Phrasing limits and worries

- A word or size count invites the model to tally it; the reader and shape do the same job. Conflict avoidance and repeated warnings are phrased as the step at the point of action, once (inference; shared point 8). K7 is the page's own caution about counts.

## Gaps

- P1 is generic prompt advice, not specific to K3. P3 uses `kimi-k3`; its guidance is assumed to apply to K3.1, which the pages do not say.
- P4 (tool-calling best practices) was not re-read for this file; K40 to K45 stay in the guide only.
