# MiniMax (minimax-m4): writing skills

Model: MiniMax-M4 (and MiniMax-M3.1-Flash, which shares the API pages). Fetched 2026-12-15. The family's `guide.md` (`packages/runtime/src/instructions/minimax-m4/guide.md`) is the authority for translating requirements; labels in brackets are its points (M#, H#). "(inference)" marks what no page states.

Sources:

- MM1 Text generation, sections "Thinking", "Limitations", "Thinking & Context Preservation": https://platform.minimax.io/docs/guides/text-generation (guide P1; the tool-use page `text-m3-function-call` returned the same content)
- MM2 Anthropic API compatibility: https://platform.minimax.io/docs/api-reference/text-anthropic-api (guide P2; read for `tool_choice`)

MiniMax publishes no guidance on skills, `AGENTS.md`, system prompts or instruction style for M4 (guide "Gaps"). A skill for this family therefore starts from `kimi-k3.1.md`, which is HolyAgent's own choice (guide "HolyAgent's own choices", H1 to H11), and the Agent Skills standard. Every point below that is not a MiniMax fact is inference.

## What MiniMax states that bears on skill text

- Thinking is always on and cannot be turned off: `thinking: {"type": "disabled"}` or `effort: "none"` returns 400, and lowering the effort level is the documented way to cut latency and tokens. The default effort is `max` (MM1 "Thinking", "Limitations"; M1, M2). A skill carries no thinking or effort wording, and does not ask for the reasoning in the reply (inference).
- Thinking content comes back separately from the answer, as `reasoning_content` or a thinking block, so the reply holds only the final answer (MM1 "Thinking"; M5). A skill that wants an explanation asks for a short summary of actions (inference).
- M4 "thinks on demand": for a simple tool call it may call the tool without a thinking block (MM1 "Thinking & Context Preservation"; M3). Interleaved thinking lets it reason between tool calls and adjust its plan after each result, so a skill can order dependent calls and rely on the model to adapt (M7; inference).
- Keeping the complete previous response, thinking fields included, is how the reasoning chain stays intact across turns (MM1; M6). That is a host contract.
- `tool_choice` supports only `auto`, so a skill cannot force a lookup; it makes the lookup the first numbered step, with its reason (MM2; M8; inference).

## Points carried from Kimi, by HolyAgent's choice

- H1 explicit and complete text with the reason beside each rule; H2 the role in one sentence; H3 headings, lists or tags to separate parts; H4 numbered steps where order or completeness decides; H5 an example only for a style that is hard to describe; H6 length in bullets or paragraphs, not word counts; H7 answers from named reference text with a stated fallback; H8 classify the situation and load only the instructions it needs; H9 argument details in the tool schema and prose on role, workflow and boundaries; H10 independent calls together; H11 a truncated result is not final. Their Kimi sources are K1 to K9, K28, K33, K34 and K36, listed in `kimi-k3.1.md`.
- Limits and worries: H6 already prefers a shape to a count; extend it to conflict avoidance and repeated warnings, phrased once as the step to take at the point of action (guide H12; inference).

## Not in a skill

- Effort values, `max_tokens` (it includes thinking tokens), `reasoning_split`, sampling parameters and the self-host parsers are request or deployment settings (M2, M4, M5, M10, M11).

## Gaps

- No MiniMax page covers system prompts, instruction style, delimiters, examples, output length, reference text, classification or skills for M4, so H1 to H12 rest on HolyAgent's judgment, backed by Moonshot's generic prompt guide.
- Parallel tool calls are not addressed by the pages read; the tool guide's examples read only the first call.
- The M4 tech report and model card were not read.
