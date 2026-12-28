# Prompting guide: MiniMax M4

What MiniMax publishes for MiniMax-M4 (and MiniMax-M3.1-Flash, which shares the API pages) that bears on instruction text, with the page it comes from. A translation of `requirements/` into this family's folder follows this guide: apply each point that fits the file, and treat the points tagged PARAM or LOOP as the integration's concern unless a file's requirement names them.

MiniMax publishes no system-prompt guidance, no instruction-style guidance (literal against inferential reading, emphasis, XML or Markdown) and no agentic-coding failure-mode list for M4. This guide does not invent them. The text of this family starts from `kimi-k3.1` and keeps its prompt style; that style is HolyAgent's own choice (see "HolyAgent's own choices"), not a MiniMax recommendation.

Tags: PARAM is a request parameter or API-contract rule, PROMPT is prompt-writing guidance, LOOP is agent-loop or tool-design guidance. The pages give no anchors, so a source is a page and a topic. In the text of this family an `M#` tag cites a point below and an `H#` tag cites one of HolyAgent's own choices.

## Pages

| Label | Page                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------ |
| P1    | Text generation: `platform.minimax.io/docs/guides/text-generation`                               |
| P2    | Anthropic API compatibility: `platform.minimax.io/docs/api-reference/text-anthropic-api`         |
| P3    | OpenAI API compatibility: `platform.minimax.io/docs/api-reference/text-openai-api`               |
| P4    | M4 tool use and interleaved thinking: `platform.minimax.io/docs/guides/text-m3-function-call`    |
| P5    | M Plan, Claude Code: `platform.minimax.io/docs/m-plan/claude-code`                               |
| P6    | M Plan, Pi: `platform.minimax.io/docs/m-plan/pi`                                                 |
| P7    | M3.1-Flash local deployment: `platform.minimax.io/docs/guides/local-deploy-m3-1-flash`           |
| P8    | M2 agent generalization (M2-era): `platform.minimax.io/docs/guides/text-m2-agent-generalization` |
| B1    | MiniMax M4 announcement: `minimax.io/blog/m4`                                                    |

## Points

### Thinking

- M1 (P2, P5, PARAM): Thinking is always on for M4 and M3.1-Flash. A `thinking` setting of `disabled` returns 400, and `MAX_THINKING_TOKENS=0` has no effect. P5: "Thinking is always enabled for MiniMax-M4 and cannot be disabled."
- M2 (P1, P2, P3, PARAM): Effort is `low`, `medium`, `high`, `xhigh` or `max` (`reasoning_effort` on the OpenAI format, `output_config.effort` on the Anthropic format). The default is `max` for both models, and `none` is unsupported (400). Lowering effort is the documented way to cut latency and tokens (P1). P5 warns that some Claude Code versions send `xhigh` as `high` and says to use `max` for deeper thinking.
- M3 (P4, PARAM): M4 "thinks on demand", so a turn may carry no thinking field.
- M4 (P1, PARAM): `max_tokens` includes thinking tokens, so a low value can leave no text output.
- M5 (P1, PARAM): `reasoning_split=false` is unsupported on M4 and M3.1-Flash, so thinking always arrives separately from the answer, as `reasoning_content`.
- M6 (P2, P4, P8, PARAM): Return the complete assistant response on every later turn, thinking fields included (`thinking` or `reasoning_content`), unchanged. P4: keeping `reasoning_content` is "essential for achieving the model's best performance", and its example code notes that the fields "must be fully preserved, otherwise subsequent conversation will lose context". P2: "Return the block unchanged in multi-turn thinking conversations." P8 advises keeping the full history with its reasoning.
- M7 (P4, LOOP): M4 natively does interleaved thinking, reasoning between tool calls.

### Tools

- M8 (P2, PARAM): `tool_choice` supports only `auto` ("Partial support"). A request cannot force a tool call.
- M9 (P2, P3, P4, PARAM): Tool calls use `tool_use` and `tool_result` blocks tied by `tool_use_id` on the Anthropic format, and `tool_calls` (with `function.arguments` as a JSON string) and `role: "tool"` messages tied by `tool_call_id` on the OpenAI format.
- M10 (P7, PARAM): Self-hosted only: without `--reasoning-parser minimax-m3` and `--tool-call-parser minimax-m3`, raw `<mm:think>` and tool tokens leak into `content`.

### Sampling and context

- M11 (P2, P7, PARAM): On the hosted API `temperature` is fixed at 1 and `top_p` at 0.95. `top_k`, `stop_sequences`, the presence and frequency penalties and `logit_bias` are ignored, and `n` supports 1 only. P7 gives `temperature=1.0` and `top_p=0.95` as the self-host recommendation.
- M12 (P1, B1, LOOP): Both models have a 1M-token context window. B1 reports that M4 coded continuously over "more than 4,000 tool calls".
- M13 (P5, P6, LOOP): For Claude Code, P5 recommends the `MiniMax-M4[1m]` model, `CLAUDE_CODE_EFFORT_LEVEL=max` and `CLAUDE_CODE_AUTO_COMPACT_WINDOW=524288` (compaction at 512K tokens of the 1M window), and warns that stale `ANTHROPIC_*` variables override the settings file. These are Claude Code settings. P6 gives Pi only `pi --provider minimax --model MiniMax-M4` with the key in `MINIMAX_API_KEY`, and no reasoning or compatibility settings.
- M14 (P8, LOOP): The M2 post says performance "dropped sharply" when the agent scaffold changed. It is M2-era and says nothing about M4.

## HolyAgent's own choices

MiniMax gives no prompt-writing advice for M4, so the prompt style of this family is carried over from `kimi-k3.1`, where Moonshot's generic guide backs it, and applied here on HolyAgent's own judgment. These points are not MiniMax guidance and are tagged `H#` in the text. A reviewer who finds evidence that M4 reads one of them differently changes it here first.

- H1: Make instructions explicit and put every detail the reader needs in the text, with the reason beside each rule (`kimi-k3.1` K1, K2).
- H2: Name the role in the first sentence of a prompt (K3).
- H3: Separate parts of the input with headings, lists or tags (K4).
- H4: Spell out the steps of a task as numbered steps (K5).
- H5: Give an example only for a style that is hard to describe (K6).
- H6: Set length in bullets or paragraphs, not word counts (K7).
- H7: Answer from supplied reference text, with a stated fallback (K8).
- H8: Classify the situation first and load only the instructions it needs (K9).
- H9: Keep argument details in the tool schema and the system prompt on role, workflow and boundaries (K28, K36).
- H10: Run independent tool calls together so one failure leaves the other results visible (K34).
- H11: Treat truncated output as not final (K33).
- H12: State the reader and shape in place of a size count, and phrase a conflict-avoidance rule or a repeated warning once, as the step to take at the point of action (K7 and the maintainer's observation that a model told to stay under a limit, or to avoid conflicts, rehearses the worry while it works).
- H13: Say what a rule is for, never the list of cases it was written for: a reader takes the listed cases as the only ones, and a missed case is fixed by rewriting the purpose, not by adding the case; say what normally happens and let how and how much vary, because a condition reads as leave to skip it (`skills/instruction-writing/SKILL.md`, R-RULE-PURPOSE).

## Where thinking and tool rules live

The integration, not the instruction text, carries M1 to M9 and M11: it sets the effort, returns each assistant message with its thinking unchanged, sends only `auto` for `tool_choice` and leaves the sampling parameters alone. The text carries only what a prompt can: `root/context.md` leaves effort to the route (M1, M2) and `skills/instruction-writing/SKILL.md` records the effort, reasoning-channel and `tool_choice` facts for people who write prompts.

## Gaps

- No MiniMax page covers system prompts, instruction style, delimiters, few-shot use, output length, reference-text answers, classification, skills or `AGENTS.md` for M4 or M3.1-Flash, so H1 to H12 stand on HolyAgent's judgment.
- Parallel tool calls are not addressed by the pages read; the tool guide's examples read only the first call.
- No M4 or M3.1-Flash failure-mode list is published. B1 says only that "a substantial gap remains compared with the very best overseas models" and that cyber capabilities were reduced in the public release.
- B1 says the open weights are expected "within the next few weeks" and links no model card, and the tech report at `github.com/MiniMax-AI/MiniMax-M4` was not read.
- M3.1-Flash rests on the shared pages above; its own announcement (`minimax.io/blog/minimax-m31f`) and the prompt-caching, structured-output and vision pages were not read.
- The pages carry no dates except the release notes, and no date is recorded here. They were read through a page fetcher, so quotations are as that tool returned them.
