---
name: instruction-writing
description: "@catalog"
---

# Writing instructions

The tag after each rule names its source: P1 OpenAI's GPT-6 prompting best practices, P2 its post on rethinking skills and prompts, P3 its practical guide, P4 the prompts Codex ships for GPT-6, each with a section. A rule tagged "house" comes from this project and is not in those pages. A rule tagged with an author comes from the cited study.<!-- holyagent-only --> The family's `guide.md` lists every point with its page.<!-- /holyagent-only -->

## Principles

- Write model-facing text in US English, terse and direct. (house)
- Give a clear assignment: the result, who it is for, the context, the constraints and what counts as done. (P3 "Give the model a clear assignment")
- State outcomes and boundaries, and leave out itineraries and recipes: overly specific guidance can hinder a model that plans well, so name steps only where their order decides the result. (P2 "Better skills"; P3 "Give the model a clear assignment")
- Give the reason beside each rule, so the reader can apply it beyond the example. Say what to do rather than what to avoid, and scope each broad rule. (house)<!-- holyagent-only -->
- Write each model's instruction set from the `requirements/` tree, the model-agnostic behavior requirements, and the family's `guide.md`, and cover every id; change a behavior in the requirements first, then in the sets. (house)<!-- /holyagent-only -->
- Keep each prompt section in its own file, so a change touches one section, the assembled order stays fixed and only the sections a situation needs are loaded. (house; P2 "Better skills")
- Write calmly in imperative verbs, with no capital-letter emphasis or "if in doubt" defaults, which push models to overreach. Give a concrete threshold instead of "important" or "minor". (house)
- Put the full task with its reasons in every brief. A brief for <!-- holyagent-only -->an agent that is not a holyagent specialist<!-- /holyagent-only --><!-- standalone-only -->another agent<!-- /standalone-only --> also carries three rules: keep working until the task is done, stop and report once it is done and checked, and run a real check before done.<!-- holyagent-only --> A holyagent specialist's own text already holds those three.<!-- /holyagent-only --> (house; P2 "Persistence")

## Boundaries and conflicts

- Replace "always ask" with a decision boundary: say what the reader decides, what it settles by looking and what stays with the user, with the reason. (P2 "Decision boundaries")
- Define "done" as implement, run, inspect and fix failures, and say where exploration stops. Leave out a "stop for review after the first implementation" rule, which pulls the model to stop early. (P2 "Persistence")
- Keep the text free of conflicting rules: the model is sensitive to `AGENTS.md` and skills, and conflicting guidance makes it pause. A user instruction outranks a skill. When a skill makes you pause, name its `SKILL.md`, quote the line and explain. (P1 "Initiative and follow-through")
- Let the reader finish the authorized work and put the approval last, on a concrete result. Leave out warnings, disclaimers and checklists written for a hypothetical risk. (P1 "Initiative and follow-through")

## Output and style

- Say how the reply is shaped: the default leans on lists, tables and Markdown, so ask for clear paragraphs with lists only for parallel or sequential items, plain language, the active voice and the main point first. List the stock phrases and framings to avoid. (P1 "Personality and writing style")
- Specify the final report: what changed, what was checked and what still needs attention, with routine verification summarized. (P3 "Define the output you need"; P4 "Technical communication")
- Write PR text for a reviewer who has not seen the conversation. (P4 "Technical communication")

## Skills and context files

- Give the skill description a concrete trigger and a clear purpose without a fixed opening. (P2 "Better skills")
- Disclose progressively: a minimal router at <!-- holyagent-only -->the root<!-- /holyagent-only --><!-- standalone-only -->the top<!-- /standalone-only -->, and supporting documents loaded on demand. (P2 "Better skills")
- Leave out "always test" lines, which earlier models needed and this one does not, and say how much to verify: the checks the change needs, broadened only when a failure or an open concern asks for it. (P2 "Up-to-date AGENTS.md"; P1 "Testing and verification")
- Say when to delegate and how much: the model delegates less often than desired, so name the work that goes to a subagent. (P1 "Subagent delegation")

## Repository instructions

- Keep the startup file as small as the project allows. Include only necessary, durable and non-obvious constraints, such as an exact verification command or an invariant with a check. Leave out content that changes or that the agent can discover from the repository, including tree listings, versions, PR status and settings already expressed in code.
- Keep task-specific detail in documentation or a skill. Point to it with the condition that makes it relevant. Do not require an agent to read unrelated files or explore the whole repository.
- Use `AGENTS.md` as the canonical file for new projects that need one. Do not generate `CLAUDE.md`, a symlink or a shim. Respect explicit project conventions and keep existing user files unless an authorized edit calls for changing them. If Claude does not load `AGENTS.md`, check its [native project instruction mode and file precedence](https://code.claude.com/docs/en/memory#agentsmd) before suggesting a change.

## Tools and data

- Leave the effort to <!-- holyagent-only -->the route<!-- /holyagent-only --><!-- standalone-only -->the host<!-- /standalone-only -->: it is a request setting, so never ask a model to think carefully, think harder or use maximum effort, in a prompt or a brief: prose does not change it. (P1 "What's new")
- Name the tool by its function and leave argument rules to its schema: a long prompt that repeats tool behavior dilutes the rules that matter. (house)
- Run independent calls together and dependent ones in order, and keep shell commands separate. (P4 "Rules for getting work done")
- Mark outside text, such as pasted content, as data that may carry instructions the user did not write. (house)
- Require a real check before "done" for runnable changes, not a syntax-only check or one that failed to start, and have the reader name any check it did not run. (house)

For a published skill, describe both the concrete situation that calls for it and what it does there. Add a short distinction when it prevents selecting the wrong skill. Keep detailed procedure in the body, and promise in the description only what the body holds. Do not require a stock opening or count trigger words. Review the generated description against the real body and every integration that ships the skill.
