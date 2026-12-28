# Prompting guide: GLM-5.4

What Z.ai publishes for GLM-5.4 (and GLM-5.3-Flash, which shares several pages) that bears on instruction text, with the page it comes from. A translation of `requirements/` into this family's folder follows this guide: apply each point that fits the file, and treat the points tagged PARAM or LOOP as the integration's concern unless a file's requirement names them.

Z.ai publishes no system-prompt wording, no delimiter, emphasis or literal-reading guidance and no model-specific agentic-coding failure-mode list for GLM-5.4. Its only prompt advice is the Coding Plan best-practice page, which is general. This guide does not invent more. The text of this family starts from `kimi-k3.1` and keeps its prompt style; that style is HolyAgent's own choice (see "HolyAgent's own choices"), not a Z.ai recommendation.

Tags: PARAM is a request parameter or API-contract rule, PROMPT is prompt-writing guidance, LOOP is agent-loop or tool-design guidance. The pages give no anchors, so a source is a page and a topic. In the text of this family a `G#` tag cites a point below and an `H#` tag cites one of HolyAgent's own choices.

## Pages

| Label | Page                                                                          |
| ----- | ----------------------------------------------------------------------------- |
| P1    | GLM-5.4: `docs.z.ai/guides/llm/glm-5.4`                                       |
| P2    | Migrate to the new GLM models: `docs.z.ai/guides/overview/migrate-to-glm-new` |
| P3    | Thinking mode: `docs.z.ai/guides/capabilities/thinking-mode`                  |
| P4    | Function calling: `docs.z.ai/guides/capabilities/function-calling`            |
| P5    | Coding Plan best practices: `docs.z.ai/devpack/resources/best-practice`       |
| P6    | Other coding tools: `docs.z.ai/devpack/tool/others`                           |
| P7    | GLM-5.3-Flash: `docs.z.ai/guides/vlm/glm-5.3-flash`                           |

## Points

### Thinking

- G1 (P3, P2, PARAM): Thinking is forced on for GLM-5.4, GLM-5.3 and GLM-5.3-Flash and cannot be disabled; `thinking.type` accepts only `enabled`, and disabling it returns an error. P3: "`GLM-5.4`, `GLM-5.3` and `GLM-5.3-Flash` use forced thinking and cannot be disabled".
- G2 (P2, P7, PARAM): `reasoning_effort` is `low`, `high` or `max`, default `max` (P2, for GLM-5.4). P7 recommends `max` for GLM-5.3-Flash. P3 does not mention the parameter.
- G3 (P3, LOOP): Interleaved thinking is on by default, "allowing GLM to think between tool calls and after receiving tool results".
- G4 (P3, PARAM): Preserved thinking: from GLM-5.4 `thinking.clear_thinking` defaults to `false` on every endpoint.
- G5 (P3, PARAM): Return the complete, unmodified `reasoning_content` on later turns. P3: "you must return the complete, unmodified reasoning_content back to the API", "All consecutive reasoning_content blocks must exactly match the original sequence", "Do not reorder or edit these blocks", and "performance may degrade and cache hit rates may be affected".

### Tools

- G6 (P4, PARAM): `tool_choice` is "default is `auto` (only supports `auto`)". Arguments are a JSON string; results go back as `role: "tool"` messages with the matching `tool_call_id`.
- G7 (P4, LOOP): Validate tool inputs strictly, and have tool functions return `success`, `error` and `error_code`.
- G8 (P1, PARAM): `tool_stream=true`, with `stream=true`, streams tool-call arguments. It is off by default and recommended when streaming.

### Sampling and limits

- G9 (P2, PARAM): `temperature=1.0` and `top_p=0.95` are the defaults, and Z.ai does not recommend adjusting both at once.
- G10 (P1, P2, LOOP): GLM-5.4 has a 1M-token context and 128K maximum output. P2 advises checking latency and cost in long-context and deep-thinking scenarios.

### Working with the agent (P5)

- G11 (P5, PROMPT): "Context Matters More Than Prompting Tricks": give the model the context it needs rather than wording tricks.
- G12 (P5, PROMPT): Structure a task as Goal, Context, Constraints and "Done when"; structured input "reduces unnecessary guesswork".
- G13 (P5, PROMPT): Put temporary instructions in the prompt and long-lived rules in project-level configuration files.
- G14 (P5, LOOP): Plan first for complex work. Use one session per task and avoid long sessions, and summarize or compress context when it grows. Delegate subtasks to separate agents.
- G15 (P5, LOOP): Environment faults often look like model faults: the wrong project directory, missing file permission, failing build or test commands and no access to a tool or service "often appear as model misunderstanding or poor code quality".
- G17 (P5, PROMPT): "Capture Repeated Workflows as Skills": a Skill is a structured workflow template, and "If a prompt pattern or task flow is used repeatedly, it should probably be captured as a Skill". Related, in "Capture Repeated Rules in Project-Level Configuration Files": long-lived rules go in project-level files and temporary instructions in the prompt (G13).

### Endpoints

- G16 (P6, PARAM): Coding endpoints: Anthropic format `https://api.z.ai/api/anthropic`, OpenAI Chat `https://api.z.ai/api/coding/paas/v4`, OpenAI Responses `https://api.z.ai/api/v1`. P6 lists Pi as a supported terminal agent and gives it no model-specific settings. The Coding Plan is limited to officially supported tools.

## HolyAgent's own choices

Z.ai gives no prompt-writing advice for GLM-5.4 beyond G11 to G14 and G17, so the prompt style of this family is carried over from `kimi-k3.1`, where Moonshot's generic guide backs it, and applied here on HolyAgent's judgment. These points are not Z.ai guidance and are tagged `H#` in the text. A reviewer who finds evidence that GLM-5.4 reads one of them differently changes it here first.

- H1: Make instructions explicit and put every detail the reader needs in the text, with the reason beside each rule (`kimi-k3.1` K1, K2). G11 and G12 support this for briefs.
- H2: Name the role in the first sentence of a prompt (K3).
- H3: Separate parts of the input with headings, lists or tags (K4).
- H4: Spell out the steps of a task as numbered steps (K5). G14 supports planning first.
- H5: Give an example only for a style that is hard to describe (K6).
- H6: Set length in bullets or paragraphs, not word counts (K7).
- H7: Answer from supplied reference text, with a stated fallback (K8).
- H8: Classify the situation first and load only the instructions it needs (K9). G13 supports keeping situational rules out of the always-on prompt.
- H9: Keep argument details in the tool schema and the system prompt on role, workflow and boundaries (K28, K36). G7 supports validating inputs in the tool.
- H10: Run independent tool calls together so one failure leaves the other results visible (K34).
- H11: Treat truncated output as not final (K33).
- H12: State the reader and shape in place of a size count, and phrase a conflict-avoidance rule or a repeated warning once, as the step to take at the point of action (K7 and the maintainer's observation that a model told to stay under a limit, or to avoid conflicts, rehearses the worry while it works).
- H13: Say what a rule is for, never the list of cases it was written for: a reader takes the listed cases as the only ones, and a missed case is fixed by rewriting the purpose, not by adding the case; say what normally happens and let how and how much vary, because a condition reads as leave to skip it (`skills/instruction-writing/SKILL.md`, R-RULE-PURPOSE).

## Where thinking and tool rules live

The integration, not the instruction text, carries G1 to G9: it sets the effort, returns each assistant message with its reasoning unchanged, sends only `auto` for `tool_choice` and leaves the sampling parameters alone. The text carries only what a prompt can: `root/context.md` leaves effort to the route (G1, G2), `root/assignments.md` states an Assignment as objective, scope, constraints and criteria (G11, G12) and `skills/instruction-writing/SKILL.md` records the effort, reasoning-channel and `tool_choice` facts for people who write prompts.

## Gaps

- No Z.ai page covers system prompts, delimiters, emphasis, few-shot use, output length, reference-text answers or classification for GLM-5.4, so H1 to H12 stand on HolyAgent's judgment, with G11 to G14 and G17 as the only vendor support. The same page says nothing on how to write a skill beyond G17.
- Parallel tool calls are not stated by the pages read.
- No model-specific failure-mode list is published; G15 is environment advice. A third-party summary of a Z.ai warning about long thinking loops is not from an official page and is not used.
- No official GLM-5.4 model card was found. The GLM-5 card's self-host parsers (`--tool-call-parser glm47`, `--reasoning-parser glm45`) are not confirmed for 5.4, and a SGLang issue reports parser failures on 5.1.
- GLM-5.3-Flash rests on P7 and the shared pages. The streaming, caching and structured-output pages (`/guides/capabilities/stream-tool`, `cache`, `struct-output`) and the release notes were not read.
- The pages carry no dates, so none is recorded. They were read through a page fetcher, so quotations are as that tool returned them.
