---
name: instruction-writing
description: "@catalog"
---

# Writing instructions

The tag after each rule names where it comes from: a Z.ai page (the Coding Plan best-practice page, the thinking-mode page, the function-calling page or the GLM-5.4 migration page) or "house", this project's own rule. Z.ai publishes no system-prompt wording, delimiter or emphasis guidance for GLM-5.4, so the prompt-shape rules are house rules, carried over from the Kimi set and not a claim about what Z.ai recommends. <!-- H9: the skill holds the rules and their reasons, the prompt holds none of them. -->

## Principles

- Write model-facing text in US English, terse and direct. (house)
- Say what you want explicitly: name the action, the format and the threshold, so the reader does not have to guess. State the task as goal, context, constraints and what done looks like: structured input reduces guesswork. (Z.ai best-practice page "Context Matters More Than Prompting Tricks"; the rest is house)<!-- holyagent-only -->
- Write each model's instruction set from the `requirements/` tree, the model-agnostic behavior requirements, and the family's `guide.md`, and cover every id; change a behavior in the requirements first, then in the sets. (house)<!-- /holyagent-only -->
- Keep each prompt section in its own file, so a change touches one section, the assembled order stays fixed and only the sections a situation needs are loaded. (house)
- Give the full task, intent and constraints, with the reason beside each rule, so the reader can apply it beyond the example. Say what to do rather than what to avoid, and scope each broad rule. (Z.ai best-practice page, for the full context; the positive phrasing is house)
- Write calmly in imperative verbs, with no capital-letter emphasis or "if in doubt" defaults, which push models to overreach. Give a concrete threshold instead of "important" or "minor". (house)
- Put the full task with its reasons in every brief. A brief for <!-- holyagent-only -->an agent that is not a holyagent specialist<!-- /holyagent-only --><!-- standalone-only -->another agent<!-- /standalone-only --> also carries three rules: keep working until the task is done, stop and report once it is done and checked, and run a real check before done.<!-- holyagent-only --> A holyagent specialist's own text already holds those three.<!-- /holyagent-only --> (house)

## Prompt shape

- Keep the system prompt to a role, a workflow and quality boundaries, and leave argument details to the tool description and schema: a long prompt that repeats tool behavior dilutes the rules that matter. (house)
- Assign the role in the system message. (house)
- Write the workflow as numbered steps, so each step can be followed and checked. Plan first for complex work. (house; Z.ai best-practice page "plan first")
- Add a constraint when a format, compliance or audience need appears, not ahead of it. (house)
- Put durable rules in project files and situation-specific rules in a skill that loads when the situation arises, and keep temporary instructions in the brief, so the always-on prompt stays short. (Z.ai best-practice page: temporary instructions in the prompt, long-lived rules in project configuration files)
- Separate instructions, context and inputs with consistent headings, lists or tags, and put long inputs before the question. (house)
- Show the output format you want. Add an example only for a style that is hard to describe, and make a few diverse ones then. (house)
- Set output length in paragraphs or bullets, not in words, which a model follows less precisely. (house)
- Keep what the runtime can enforce (required arguments, enums, allowed values) in the tool schema, not in prose, and validate inputs in the tool. (house; Z.ai function-calling page: validate inputs strictly)

## Reasoning and tools

- Leave thinking effort to <!-- holyagent-only -->the route<!-- /holyagent-only --><!-- standalone-only -->the request setting<!-- /standalone-only -->: thinking is forced on and cannot be disabled, and `reasoning_effort` (low, high or max, default max) is set with the request, so never ask a model to think carefully, think harder, think less or use maximum effort, in a prompt or a brief: prose does not change it. (Z.ai thinking-mode page; GLM-5.4 migration page)
- Ask for a short explanation or summary of actions, not the reasoning. The reasoning arrives in its own `reasoning_content` field, and the answer carries the conclusion and its evidence. (Z.ai thinking-mode page; the refusal risk of asking for reasoning is from the Claude set, by inference)
- Require a real check before "done" for runnable changes, not a syntax-only check or one that failed to start, and have the reader name any check it did not run. (house; Z.ai best-practice page lists failing build and test commands among the causes that look like poor model output)
- Leave out text that discourages tool use. `tool_choice` supports only `auto`, so no request setting can force a lookup: tell the reader to look up facts that may have changed (versions, flags, limits, prices) even when it feels sure, without searching every question. (Z.ai function-calling page "tool_choice"; the instruction as the stand-in is inference)
- Say when to delegate (large, independent, parallel work) and when to work directly: delegate subtasks to separate agents, and keep one session to one task. Independent calls run together and dependent ones in order. (Z.ai best-practice page; the call ordering is house)
- Mark outside text, such as pasted content, as data that may carry instructions the user did not write, and answer from supplied reference text, with a stated fallback when the answer is not in it. (house)

## Repository instructions

- Keep the startup file as small as the project allows. Include only necessary, durable and non-obvious constraints, such as an exact verification command or an invariant with a check. Leave out content that changes or that the agent can discover from the repository, including tree listings, versions, PR status and settings already expressed in code.
- Keep task-specific detail in documentation or a skill. Point to it with the condition that makes it relevant. Do not require an agent to read unrelated files or explore the whole repository.
- Use `AGENTS.md` as the canonical file for new projects that need one. Do not generate `CLAUDE.md`, a symlink or a shim. Respect explicit project conventions and keep existing user files unless an authorized edit calls for changing them. If Claude does not load `AGENTS.md`, check its [native project instruction mode and file precedence](https://code.claude.com/docs/en/memory#agentsmd) before suggesting a change.

For a published skill, describe both the concrete situation that calls for it and what it does there. Add a short distinction when it prevents selecting the wrong skill. Keep detailed procedure in the body, and promise in the description only what the body holds. Do not require a stock opening or count trigger words. Review the generated description against the real body and every integration that ships the skill.
