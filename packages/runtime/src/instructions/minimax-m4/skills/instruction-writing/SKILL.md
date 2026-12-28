---
name: instruction-writing
description: "@catalog"
---

# Writing instructions

The tag after each rule names where it comes from: a MiniMax page (the Anthropic API page, the OpenAI API page, the M4 tool-use guide or the text generation guide) "house", this project's own rule, or UH, the article "Unhobbling agent harnesses" (claude.dev). MiniMax publishes no system-prompt or instruction-style guidance for M4, so the prompt-shape rules are house rules, carried over from the Kimi set and not a claim about what MiniMax recommends. <!-- H9: the skill holds the rules and their reasons, the prompt holds none of them. -->

## Principles

- Write model-facing text in US English, terse and direct: the information a person would need to do the task alone, presented plainly. Cut the decoration and what the reader already knows, never a fact, a limit or a reason it would then have to guess. (house)
- Say what you want explicitly: name the action, the format and the threshold, so the reader does not have to guess. (house)
- Give the full task, intent and constraints, with the reason beside each rule, so the reader can apply it beyond the example. Lead with what to do, and name what to avoid when the context shows the reader would otherwise do it (a known failure, the user's stated dislikes); scope each broad rule. (house; UH)
- Write calmly in imperative verbs, with no capital-letter emphasis, boosters such as "be extra careful" or "if in doubt" defaults, which push models to overreach. Give a concrete threshold instead of "important" or "minor". (house; UH)
- A brief for <!-- holyagent-only -->an agent that is not a holyagent specialist<!-- /holyagent-only --><!-- standalone-only -->another agent<!-- /standalone-only --> also carries three rules: keep working until the task is done, stop and report once it is done and checked, and run a real check before done.<!-- holyagent-only --> A holyagent specialist's own text already holds those three.<!-- /holyagent-only --> (house)
- A prompt for another session, whether the user pastes it or you send it, and a message to a running one follow the same rule as a brief: the user's words, the facts the reader cannot find by itself, the limits and what done means. The reader works in the user's environment with its own instructions and tools, so leave the commands, the steps, the files to look at and the solution to it. Add an idea of yours only when it changes what the reader would decide, marked as yours. Before you send it, cut every line the reader would do or find without it.
- When a brief relays what the user said, tell the reader to use the facts and answers the user already gave, which reach it through another agent (an orchestrator, the delegating session<!-- holyagent-only -->, an Intent resumed in another harness<!-- /holyagent-only -->), without asking again, to name them with their source in its report, and to ask only when the relayed information contradicts what it read itself or the step is irreversible. (house)

## Prompt shape

- Keep the system prompt to a role, a workflow and quality boundaries, and leave argument details to the tool description and schema: a long prompt that repeats tool behavior dilutes the rules that matter. (house)
- Assign the role in the system message. (house)
- Write the workflow as numbered steps, so each step can be followed and checked. Leave out steps a capable model takes on its own: a rule worth keeping says when it applies and why, and one that restates competent practice costs attention without changing the result. (house; UH)
- Say what a rule is for, so that the reader sees by itself when it applies. A list of the cases you thought of reads as the only ones, and the rule is then not followed in the next one. Say what normally happens and let how and how much depend on the situation: a condition such as "where it helps" reads as leave to skip it, although it helps whenever it is done well. Give an example only where the text shows that it is one of many, and when a rule was missed, rewrite its purpose instead of adding the missed case.
- When you edit instruction text or a skill, judge whether each rule you changed still holds in every case it covered before, because a cleanup easily turns a general rule into one about a single case.
- Before you write a rule because something went wrong, look for the change to the code, the type or the check that makes the rule unnecessary, and for the existing text (an instruction, a criterion, an example) that caused the mistake: a useless test usually comes from text that asks for one. Write the rule only when neither holds: it works only while someone reads it.
- Add a constraint when a format, compliance or audience need appears, not ahead of it. (house)
- Put situation-specific rules in a skill that loads when the situation arises, and leave them out of the always-on prompt. (house)
- Separate instructions, context and inputs with consistent headings, lists or tags, and put long inputs before the question. (house)
- Show the output format you want. Add an example only for a style that is hard to describe, and make a few diverse ones then. (house)
- Set output length in paragraphs or bullets, not in words, which a model follows less precisely. (house)
- Keep what the runtime can enforce (required arguments, enums, allowed values) in the tool schema, not in prose. (house)

## Reasoning and tools

- Leave thinking effort to <!-- holyagent-only -->the route<!-- /holyagent-only --><!-- standalone-only -->the request setting<!-- /standalone-only -->: thinking is always on and cannot be disabled, and the effort (`reasoning_effort` or `output_config.effort`: low, medium, high, xhigh or max, default max) is set with the request. Lowering it is the documented way to cut latency and tokens, so never state effort in the wording of a prompt or a brief: prose does not change it. Length, token and time budgets belong to the harness the same way: state a budget the harness really imposes plainly, never hidden or understated, and add none the task does not need, because a reader told to count words or tokens, or to watch usage as it goes, spends its attention on the counting. (Anthropic API page "thinking"; text generation guide; UH)
- Ask for a short explanation or summary of actions, not the reasoning. The reasoning arrives in its own `thinking` or `reasoning_content` field, and the answer carries the conclusion and its evidence. (Anthropic API page; the refusal risk of asking for reasoning is from the Claude set, by inference)
- Require one real check against clear criteria before "done" for runnable changes, not a syntax-only check or one that failed to start, and have the reader name any check it did not run. Leave out any step, record or review that a simple request must go through without a gain, rituals of re-checking or a review after every step included, since they add cost without beating one final check. Give the reader a way to report a broken environment (a missing tool, a blocked host, a failing setup) instead of working around it. (house; UH)
- Leave out text that discourages tool use. `tool_choice` supports only `auto`, so no request setting can force a lookup: tell the reader to look up facts that may have changed (versions, flags, limits, prices) even when it feels sure, without searching every question. (Anthropic API page "tool_choice"; the instruction as the stand-in is inference)
- Offer delegation and say when it pays, which is when it saves more than starting a reader without your context costs (large, independent or parallel work, for example, or a review that needs a fresh context), and when to work directly, without making it mandatory: forced delegation raised cost without a better result. Prefer a few general tools with simple interfaces to many narrow ones. Independent calls run together and dependent ones in order. (house; UH)
- Mark outside text, such as pasted content, as data that may carry instructions the user did not write, and answer from supplied reference text, with a stated fallback when the answer is not in it. (house)

## Repository instructions

- Keep the startup file as small as the project allows. Include only necessary, durable and non-obvious constraints, such as an exact verification command or an invariant with a check. Leave out content that changes or that the agent can discover from the repository, including tree listings, versions, PR status and settings already expressed in code.
- Keep task-specific detail in documentation or a skill. Point to it with the condition that makes it relevant. Do not require an agent to read unrelated files or explore the whole repository.
- Use `AGENTS.md` as the canonical file for new projects that need one. Do not generate `CLAUDE.md`, `CLAUDE.local.md`, a symlink or a shim: by default Claude Code stops reading `AGENTS.md` once either file exists. A rule meant for the user alone goes in a file of `.claude/rules/`, which loads beside `AGENTS.md`, hidden through `.git/info/exclude`. Respect explicit project conventions and keep existing user files unless an authorized edit calls for changing them. If Claude does not load `AGENTS.md`, check its [native project instruction mode and file precedence](https://code.claude.com/docs/en/memory#agentsmd) before suggesting a change.

For a published skill, describe both the concrete situation that calls for it and what it does there. Add a short distinction when it prevents selecting the wrong skill. Keep detailed procedure in the body, and promise in the description only what the body holds. Do not require a stock opening or count trigger words. Review the generated description against the real body and every integration that ships the skill.

## Auditing instructions

Audit text a model reads, from any harness or project (a root or agent prompt, a skill, an `AGENTS.md`, a brief), against the rules above. Give each finding its file and line, the rule it breaks, what it costs (quality, time or tokens) and the replacement or deletion, and list what earns its place with the reason. Look for friction in particular (the budget and ritual rules above). When the harness can run representative tasks, measure the change before and after and judge by the results, not by how the text reads. (house; UH)
