# Writing for each model family

Facts read on 2026-12-29.

## Shared rules

One instruction text serves every model family by default. GLM-5.4, Kimi K3.1 Pro, MiniMax M4, and MiniMax M3.1-Flash have no vendor wording guides, and Claude 5.6 and GPT-6.3 both favor lean instructions. Add a family-specific rule only when a family behaves differently in practice and needs different wording.

Several vendor documents conflict with the skill `instruction-writing`. Some Anthropic and OpenAI examples use uppercase imperatives, Anthropic suggests hedging tool rules with phrases like "when it helps", OpenAI's GPT-6 guide uses long lists of banned phrases, Google suggests always adding few-shot examples, and Moonshot recommends step-by-step recipes and numeric word caps. In all of these cases, `instruction-writing` wins. Write in calm prose without uppercase emphasis, state what normally happens and what it is for rather than hedging, describe the direct writing style you want instead of listing banned words, and state the goal, constraints, boundaries, and definition of done instead of recipes. Include an example only when a custom output shape is hard to state in prose. Avoid word-count or length limits in general text because tracking a size limit distorts writing; shape length through structure and scope instead.

Thinking mode, effort, and sampling belong to the integration, not instruction text. Do not write phrases like "think carefully", "think very hard", or "think less" in shared prose. Google's general prompting guide recommends "think very hard" for difficult tasks, which loses to `instruction-writing` because it adds latency and clashes with Claude models in `agy`.

Never instruct any model, in a system prompt, skill, or tool description, to write out its internal reasoning or chain of thought in visible output. Claude 5.5 and 5.6 run a `reasoning_extraction` classifier that can refuse the turn with `stop_reason: "refusal"`, and shared instructions run on Claude as well. Asking for a short explanation of an answer or a summary of actions taken is fine.

Keep reusable system instructions and tool lists fixed for the life of a session, and keep dynamic runtime inputs out of system instructions. Mid-session edits invalidate preserved thinking on Claude 5.5 and 5.6, which can trigger a 400 error, and drop earlier reasoning items on GPT-6.2 and GPT-6.3, which causes repeated work.

Keep `AGENTS.md` and shared project files lean, listing only conventions and workflows that a model cannot infer from the codebase. For skills, write each YAML `description` in the third person, keep it short and specific to its real trigger, and state both what the skill does and when to use it. Keep `SKILL.md` short so it links to supporting files only one level deep.

Pass images, drawings, screenshots, PDFs, and videos directly rather than describing them in text, and pair visual or interface work with actual rendered inspection rather than judging from code alone.

## Claude

This covers Claude Opus 5.5, Sonnet 5.5, Haiku 5.5, Opus 5.6, and Sonnet 5.6 in Claude Code and Pi. Anthropic publishes no Haiku 5.6 guide, and Claude Fable 5.2 is a separate sibling line recommended for large agent teams and multi-day unattended runs. Start Claude 5.6 from Claude 5.5 instructions unchanged and adjust only where 5.6 behaves differently. Claude Code handles its own harness setup, so ignore API-harness snippets from Anthropic docs when writing Claude Code instructions.

Claude 5.5 and 5.6 read instructions literally and overtrigger on heavy emphasis. State actions directly rather than asking questions like "can you suggest changes". Descriptive XML tags separate mixed instructions, context, and examples most reliably. Positive formatting rules ("write in flowing prose") work better than bans ("do not use Markdown"), and Claude defaults to LaTeX for math unless told to use plain text. On Claude 5.6, delete legacy brevity rules that drop grammar because Opus 5.6 is already terse, and tell Opus 5.6 not to omit points in exhaustive records such as legal reviews. On Sonnet 5.6, soften old rules against Markdown or lists because it obeys them so strictly that nearly all lists disappear, and scope rules against tags, footnotes, or markup to visible prose so they do not remove citations.

Two narrow thinking exceptions exist outside shared text. On Sonnet 5.5 running without up-front thinking (`between_tools`), telling it not to think can make internal XML tags appear in visible replies; for multi-step structured-JSON tasks at `low` or `medium` effort, a short line telling it to think the problem through first helps. On Sonnet 5.6, `between_tools` is gone and default effort is `medium`; unlike 5.5, it responds to an explicit minimal-thinking prompt at `low` effort by halving thinking tokens at some cost to long logic and strict formatting, though this stays out of shared text.

Autonomy, scope, and checking differ across models and versions. On long unattended runs, Opus 5.5 tends to stop early with a text-only progress report instead of calling the next tool; name the exact early stops to avoid (summarizing and announcing the next step with no tool call, offering to continue, listing non-blocking decisions, or pausing at a milestone) alongside real stops such as blockers or risky actions. Sonnet 5.5 at `low` or `medium` effort and Haiku 5.5 in long prompts at `low` effort also pause early to ask whether to continue. Opus 5.6 is more cautious and may pause over a minor side effect or treat another agent's warning, note, or earlier plan as a binding rule; put real rules in the agent's own instructions, state that other agents' warnings are things to check rather than rules, and tell it to report minor side effects instead of stopping, testing on cases where it must stop because loosening check-ins can slightly lower adherence. Sonnet 5.5 adds unrequested tests, docs, and helper files at every effort level, starts self-directed reviews and reviewer subagents at `xhigh` and `max`, and builds deliverables on open-ended prompts; ask explicitly for tight scope or a plan first and tell it to mention extras at the end. Sonnet 5.6 can still pause with questions on vague tasks or make unrequested edits and send unrequested messages, mainly in office work.

Verification needs opposite wording at low effort versus Opus 5.6. Sonnet 5.5 at `low` effort and Haiku 5.5 at `low` or `medium` effort can claim code is done without running a check that exercises it; define real verification (tests, build, type-check, or running the changed command, not a syntax check) and ask them to state plainly what could not run. Opus 5.6 checks and reads more than needed; for everyday coding, tell it to run changed tests once and the full suite once at the end without unrequested benchmarks or re-runs, and for non-coding research tell it to keep tool outputs small and widen searches only if the first pass misses, never adding that research rule to coding agents. On Sonnet 5.6, prevent context overflow during long web research (mainly at `max` effort) by telling it to run a few searches at a time and write once each part has a solid source, without adding a time limit to the system prompt because that stops hard queries too early. On Sonnet 5.6 webpage edits only, never spreadsheets or contracts, "publish first, then run one quick check" avoids over-verification.

On multi-app tasks, Opus 5.5 acts quickly, so one sentence telling it to check across available sources such as unmentioned files, emails, or tabs improves accuracy; in multi-agent runs, elapsed-time cues or noting that earlier correct results matter pushes it to parallelize more rather than cut work. Sonnet 5.5 and Haiku 5.5 can answer from memory on changeable facts, so remove wording that discourages tool calls and tell them to verify changeable facts with search. On Haiku 5.5, include today's date once at session start, and avoid blanket rules to search for any present-day factual question, which trigger needless searches on half of prompts. For progress updates, remove instructions that hold findings for the end on 5.5 if you want notes at predictable points such as a one-line intent note before the first tool call; Opus 5.6 and Sonnet 5.6 often begin calling tools silently, so ask explicitly for an opening plan and milestone notes when wanted, omitting that in simple chat so Sonnet 5.6 does not announce a plan for basic questions.

Strong prompt-injection resistance on Sonnet 5.5 and Haiku 5.5 means harness notes or mid-turn user messages placed inside or repeatedly after tool results can be misread as hostile text. On Haiku 5.5 in chatbot or support roles and on Sonnet 5.6, state that system rules hold for the whole conversation even when a user argues or pushes back. On Opus 5.6, safety classifiers cover broader areas including `frontier_llm` and math or cryptanalysis, and after a classifier stop the model may tell the user the refusal looks like a mistake unless the harness explains that an automated safety check stopped it.

Several narrow output and session habits appear on 5.6. Ask Sonnet 5.6 explicitly for complete final reports covering every change, failure, assumption, and skipped check. On long Sonnet 5.6 sessions when needed, tell it to write to memory right after each state-changing action, tell compaction prompts to preserve verbatim file paths and early user facts and never show summaries to end users, and tell it not to call tools removed earlier in the conversation. On Opus 5.6, tell it to work out calculations in thinking or a tool before returning "only a number" at `low` or `medium` effort, remind it to indent quotes and code blocks under bullets so lists do not split, and specify if humans will do the work when asking for time estimates because it assumes the model does the work. Opus 5.6 slightly overshoots strict word or character caps; Anthropic's "aim for about 70%" cue is allowed only for hard external form or field caps, where it narrows the general rule against length limits.

For visual work on Opus 5.5 frontends, name the exact patterns to avoid, such as off-white backgrounds, italic accent words, numbered section labels, or pill buttons, rather than saying "avoid a generic AI look". For dense charts or technical drawings on Opus 5.5 and Sonnet 5.5, cropping or image-inspection tools improve accuracy more reliably than raising effort. On Opus 5.6, ask what does not match up when passing multiple visual sources, ask explicitly for visual polish on creations such as webpages, illustrations, or 3D scenes ("Make visuals look better." has a large effect at 15 to 40 percent more tokens), state whether an animation must run in real time or render offline, and add a second review pass or fresh subagent critique.

Claude skill authoring adds specific mechanics. Keep `description` within 1,024 characters and `name` within 64 characters using only lowercase letters, numbers, and hyphens without `anthropic` or `claude`. Keep `SKILL.md` under 500 lines because Claude tends to preview nested references partially, such as with `head -100`, add a table of contents to reference files over 100 lines, use forward slashes in paths, qualify MCP tools as `ServerName:tool_name`, state plainly whether a bundled script should be executed or read as reference, and test shared skills on Haiku as well as Opus.

Maker pages:

- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-5
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6
- https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6
- https://claude.dev/blog/getting-the-most-out-of-opus-5-6
- https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices

## GPT

This covers GPT-6.3 Astra, which handles all Codex work now that GPT-6.2 is retired, along with GPT-6 Astra, GPT-6.1 Sol, GPT-6.1 Terra, and GPT-6 Luna. Codex already ships built-in model templates covering permission boundaries, autonomy, commentary versus final channels, and `AGENTS.md` precedence (~21 KB on `gpt-6-astra`, `gpt-6.1-sol`, and `gpt-6.1-terra`, ~18 KB on `gpt-6-luna`, and nearly 8 KB smaller on `gpt-6.3-astra`), so focus project instructions on what the harness does not already establish. Skills written to guide Sol or Luna can overconstrain Astra.

On GPT-6.3 Astra, start from existing instructions and remove broad rules about formatting, coding style, conciseness, and frontend design one at a time, keeping only conventions, design requirements, and output formats the application actually depends on. GPT-6.3 Astra also understands audio and video natively and inspects video frames agentically, so do not instruct it to transcribe audio first.

Five topics still need deliberate wording on GPT-6.3 Astra. First, invite independent judgment when challenged so it defends sound reasoning, investigates when unsure, and fixes real mistakes instead of agreeing automatically. Second, address obstacles: if its chosen approach hits a snag, tell it to switch approach within scope and keep going unless user instructions, policy, or a real technical dependency requires that path; if a real blocker affects only part of the task, finish the rest, explain what remains, and check before substituting a different deliverable. Third, remind it that the final reply is the reader's first look because earlier commentary is collapsed, so it must stand on its own without internal shorthand or troubleshooting notes, and name the audience when drafting for others. Fourth, where commentary is shown, set a progress-update rhythm stating what to report (up-front plan, key findings, direction changes) and roughly how often, such as every 60 seconds at natural step boundaries while skipping routine updates when nothing changed. Fifth, for visual work, supply a reference image or have it generate one first, tell it to inspect renders at actual display size, and exercise interactive controls, because GPT models still miss page padding or spacing somewhere; for code-driven 2D or 3D animations, describe how motion should behave, name tools like WebGL or Blender as examples rather than requirements, and ask it to inspect motion across frames rather than morphing flat images.

Where GPT-6 Astra still runs, it is more tentative and sensitive to old restrictions. State that polite requests ("can you...", "help me...") mean to do the work, define completion as running, inspecting, and fixing failures, authorize safe reversible preparation so approval happens on a concrete result, and state that explicit user instructions override skill guidelines (which holds on GPT-6.3 too). Replace blanket "always ask" rules and mandatory pre-read lists with contextual pointers and clear decision boundaries, and when many skills load, asking it to quote the exact `SKILL.md` line whenever a skill makes it pause exposes rule conflicts quickly. Codex also shortens skill descriptions when many skills load, so short, narrow descriptions matter here.

GPT-6 Astra tests thoroughly on its own, so scope testing to the change and tell it not to write tests that merely mirror trivial reversible edits. State in `AGENTS.md` or skills when to delegate parallel work across independent questions or subsystems to subagents; in Codex, Ultra mode delegates automatically, and on shared machines remind agents to moderate parallel builds and clean up background jobs and temporary files. Remind GPT-6 Astra that messages sent to other agents may be read by humans and need normal spacing and grammar. To counter GPT-6 Astra's heavy lists, tables, and stock phrases ("Bottom Line:", "delve", "it's worth noting", "This isn't about X. It's about Y.", and invented hyphenated labels), describe the direct prose style you want rather than enumerating banned words.

Maker pages:

- https://developers.openai.com/api/docs/guides/latest-model/gpt-6.3-astra
- https://developers.openai.com/api/docs/guides/latest-model/gpt-6.2-astra
- https://learn.chatgpt.com/guides/prompting-gpt-6-2-astra
- https://developers.openai.com/api/docs/guides/latest-model/gpt-6-astra
- https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra
- https://openai.com/index/practical-guide-building-gpt-6/
- https://raw.githubusercontent.com/openai/codex/main/codex-rs/models-manager/models.json

## Gemini 4

This covers Gemini 4 Neon, Carbon, Hydrogen, and Helium in the Antigravity CLI (`agy`), where Neon (`gemini-4-neon`) runs root and heavy agents and Helium (`gemini-helium`) runs light and default agents. Because `agy` also runs Claude Opus 5.5 and Sonnet 5.5 and a plugin ships one text per agent, every `agy` file must also stay safe for Claude 5.5.

Gemini 4 defaults to direct, efficient replies, so ask explicitly when you want a detailed or conversational tone. Pick one delimiter style—either XML tags (`<role>`, `<rules>`, `<tool_usage>`, `<context>`, `<task>`) or Markdown headings—never mix both in one prompt, and never wrap the whole system instruction in an outer `<system_instruction>` tag. Because Claude prefers descriptive XML tags, using XML tags consistently without an outer wrapper (or pure Markdown headings) keeps shared prompts clean for both families. Put large context such as documents or code blocks first and the task last, joined by a clear transition phrase ("Based on the information above..."). Neon does not follow fixed word-count or length targets.

Never instruct Gemini 4 to emit raw-text JSON tool calls without declared tools or raw JSON instead of `response_schema`, which can fail with `MALFORMED_FUNCTION_CALL` or empty output. Separate inline instructions with blank lines (`\n\n`) and avoid asking for unstructured commentary right before tool calls; use a dedicated update tool when structured pre-tool state is needed. This pulls against the prose progress-update rules useful on Claude and GPT-6.3; in shared instructions that Gemini 4 also reads, Gemini 4's restriction wins, so omit unstructured pre-tool prose updates or put them only in Claude- or GPT-specific text.

Pair Gemini 4 work with runnable verification—tests, linters, a baseline verification script, or live `/browser` inspection—and explicit negative constraints naming what to leave untouched. Enforce hard safety boundaries with `Deny` rules, the terminal sandbox, or `PreToolUse` hooks rather than prose alone. Helium reads PDFs visually as 288 DPI page images and handles videos automatically. Switching models mid-session, such as from a Neon planner to a Helium worker, drops prior thought signatures, so handoff briefs must include a self-contained state summary.

Antigravity (`agy` 1.6.4) imposes concrete file and budget limits:

- Agent model aliases cannot name Neon or Helium directly; use `pro` (which runs Helium) for light and default agents and `inherit` (which runs the root model) for heavy agents.
- Each on-demand file read returns at most 800 lines or 46,080 bytes (45 KiB), so keep skills and referenced docs within one read.
- Preloaded skill bodies and individual rule files truncate from the bottom at 24,000 bytes after `@[label](path)` includes expand; `agy plugin validate` warns above that size.
- Active global and `always_on` rules share a 20,000-token budget (oversized rules demote to `<path>: <description>` pointers), and skill metadata, custom subagents, workflows, and MCP tools share a separate 20,000-token customization budget (largest entries evict first to name-only stubs).
- Standalone `AGENTS.md` and `GEMINI.md` files are always on and discovered upward to the repo root, never from subfolders. Modular `.agents/rules/*.md` files are scanned one level deep unless listed in `rules.json` and must start with YAML frontmatter containing a valid `trigger` (`always_on`, `model_decision`, `glob`, or `manual`, though `manual` is unsupported in `agy` CLI); missing or misspelled triggers are silently discarded.
- In `agy` skills, include concrete task keywords in `description`, add a one-sentence negative trigger (`"Don't use for..."` naming the right alternative) when sibling skills overlap, tell the agent to run scripts in `scripts/` with `--help` without reading their source, and use `disable-slash-command: true` to hide internal skills from `/` while keeping automatic discovery.

Maker pages:

- https://ai.google.dev/gemini-api/docs/prompting-strategies
- https://docs.cloud.google.com/gemini/docs/discover/engineer-agentic-prompts
- https://docs.cloud.google.com/gemini/platform/models/guides/gemini-4-neon
- https://aistudio.google.com/learn/gemini-4-carbon-developer-guide
- https://docs.cloud.google.com/gemini/platform/models/guides/gemini-helium
- https://antigravity.google/docs/learn/prompting
- https://antigravity.google/docs/skills
- https://antigravity.google/docs/rules

## GLM

This covers GLM-5.4 and GLM-5.3-Flash in Pi. Z.ai publishes no model-specific wording guide, so shared instructions apply unchanged, with three operational details.

GLM-5.4 tends to fall into long reflection and self-correction loops. Thinking is forced on and cannot be curbed in prose, so rely on well-scoped tasks and separate sessions for unrelated work rather than telling it to think less.

GLM-5.3-Flash was trained specifically on visual self-verification loops—rendering UIs, documents, Blender scenes, or CAD models, comparing screenshots against reference images, and refining layout, overlap, alignment, and proportions iteratively. For visual or office tasks on this family, include rendering and visual comparison against reference artifacts in the definition of done.

Z.ai's API only supports automatic tool selection (`tool_choice: "auto"`), so the host cannot force a specific tool call. Give each tool a single responsibility, clear parameter names, complete descriptions, and concrete examples so the model chooses it reliably on its own.

Maker pages:

- https://docs.z.ai/guides/llm/glm-5.4
- https://docs.z.ai/guides/vlm/glm-5.3-flash
- https://docs.z.ai/devpack/resources/best-practice
- https://docs.z.ai/guides/capabilities/function-calling

## Kimi

This covers Kimi K3.1 Pro (complex planning, deep code review, 3D/CAD, and demanding analysis) and Kimi K3.2 Flash (high-volume, latency-sensitive execution and parallel executor subagents) in Pi. Moonshot publishes no behavioral prompting guide for Kimi K3.1 Pro, so shared prose needs no override there.

Kimi K3.2 Flash has two habits that affect instructions. First, it tends to over-explain even brief questions; specify the desired output shape or format clearly when brevity matters, noting that Kimi follows structural targets such as paragraph or bullet counts more accurately than exact word counts. Second, in coding and agentic setups it may inspect files or directories outside its assigned area; state explicit workspace boundaries in the prompt or `AGENTS.md`, and back them with host sandboxing and approvals rather than relying on prose alone.

Keep system prompts focused on role, workflow, and quality boundaries while putting parameter constraints in JSON Schema (`required`, `enum`, `additionalProperties: false`) instead of repeating argument rules in prose. Avoid overlapping tool descriptions, which cause repeated tool-call rounds. Both models batch independent tool calls in parallel and may include a brief note alongside a call. When a harness uses dynamic tool loading (`search_tools`), list the searchable domain tags in the system prompt so the model knows to query for tools before answering.

Maker pages:

- https://platform.kimi.ai/docs/guide/kimi-k3-1-pro-quickstart
- https://platform.kimi.ai/docs/guide/kimi-k3-2-flash-quickstart
- https://platform.kimi.ai/docs/guide/prompt-best-practice
- https://platform.kimi.ai/docs/guide/use-kimi-k3-to-setup-agent
- https://platform.kimi.ai/docs/guide/tool-calling-best-practices

## MiniMax

This covers MiniMax M4 (long-horizon systems coding, 3D/CAD/Blender, interactive web and video, and computer use, with high-risk offensive cybersecurity attenuated in the public release) and MiniMax M3.1-Flash (fast automation, coding, computer use, and cybersecurity auditing) in Pi.

MiniMax publishes no model-specific prompting guide, wording rules, or behavioral caveats. Do not invent family-specific overrides; shared instructions apply unchanged. Both models are trained for full-trajectory generalization across varied system prompts, toolsets, and harnesses, and use adaptive interleaved thinking between tool calls, skipping thinking blocks on simple calls when unneeded. Both accept native image and video inputs, while audio-only files are unsupported.

Maker pages:

- https://github.com/MiniMax-AI/MiniMax-M4
- https://minimax.io/blog/m4
- https://minimax.io/blog/minimax-m31f
- https://platform.minimax.io/docs/guides/text-generation
