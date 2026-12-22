# Points the families share when writing skill text

Read this before a family file. Each point holds for every family unless its family file says otherwise. Sources were fetched 2026-12-15 and are listed with their URLs in the family files and in `agent-skills-standard.md`; a label names one:

- SK Anthropic skill authoring best practices; AS agentskills.io best practices and description pages
- BP, F52 and O55 Anthropic prompting best practices and the pages for Claude Fable 5.2 and Opus 5.5
- O63 OpenAI "Using GPT-6.3", GPT-6 page OpenAI "Using GPT-6", C62 OpenAI "Prompting GPT-6.2 in Codex", BLOG OpenAI "Rethinking skills and prompts for GPT-6 Astra"
- KIMI Moonshot prompt best practices and agent guide, MM MiniMax text generation, GLM Z.ai coding best practices

"(inference)" marks a point no vendor page states for a family; the Agent Skills standard applies to every family. Kimi, MiniMax and GLM publish no skill guidance, so for them each point rests on the standard and on the Kimi prompt pages.

## Shared points

1. **Add only what the reader lacks.** A project convention, a non-obvious constraint, the one command to run. Leave out what code, a test or the model's own competence shows. (SK "Concise is key"; AS "Spending context wisely"; C62 "Keep your AGENTS.md lean"; BLOG "Up-to-date AGENTS.md"; KIMI agent guide "Break Down the Task": do not repeat tool behavior in a long prompt.)
2. **The description is the trigger.** Open with the situation ("Use when…"), name the user's intent and any neighbor skill it is not, and avoid first and second person. Say when to load it and, briefly, what the skill does; leave the procedure to the body. (SK "Writing effective descriptions"; AS "Optimizing descriptions"; BLOG "Better skills": a description that lists topic areas loads the skill for everything near them.)
3. **A minimal router plus progressive disclosure.** The body works alone for the common case and says when to read each reference. (SK "Progressive disclosure patterns"; AS "Spending context wisely"; BLOG "Better skills"; KIMI prompt guide "Categorize to Identify Instructions Relevant to User Queries".)
4. **State the outcome and the proof, and leave the route open.** The result, who it serves, how to verify it and where to stop; allow another route, ask before substituting a different result, and when a blocker stops part of the work finish the rest and say what was left. Fix a sequence only where an error is costly. (SK "degrees of freedom"; O63 "Task completion"; F52 "Finish the whole task"; BLOG "Persistence".)
5. **Remove one broad instruction at a time and compare on the same tasks.** A new skill starts as the smallest body that fixes an observed failure. (O63 "Prompting best practices"; F52 "Where to start"; SK "Build evaluations first"; AS "Refine with real execution"; KIMI, MM and GLM by inference.)
6. **Leave effort, thinking and tool parameters to the route.** No "think carefully", "think less" or "answer without deliberating" in a skill. (F52 "Instructions to think less"; O55 "Thinking instructions in chat system prompts"; C62 "Match reasoning effort to the task"; KIMI quickstart: thinking always on, effort a request field; MM "Thinking": always on; GLM thinking mode: forced on.)
7. **Scope every absolute and name the routine steps that need no approval.** A "never" is read as absolute, an "ask first" written for an earlier model can stop work you would approve, and stale cautions are deleted. (F52 "Keep caution from piling up", "Approvals"; BLOG "Decision boundaries"; KIMI, MM and GLM by inference.)
8. **Write the habit, not the limit or the worry.** A model told to stay within a count tallies it and trims what earned its place; told to avoid conflicts, or to take care again and again, it rehearses the worry while it works. Three kinds carry this risk: size limits (words, tokens, lines), conflict avoidance and repeated warnings. Name the reader and shape in place of a count, and the step at the point of action ("rebase before pushing") in place of "minimize conflicts", once. Most rules carry no such risk and stay plain. (F52 "Review prompts and harnesses designed for earlier models": a token budget raised cost and a hard style limit made prose choppy; BLOG "Decision boundaries": strong ask-first language is taken too seriously; KIMI prompt guide "Specify the Desired Length": word counts are "not highly precise". The effect on a writing agent is the maintainer's observation; no vendor page names it, so for GPT, Kimi, MiniMax and GLM it is inference.)
9. **No facts that go stale, one term per thing.** Look up dates, versions, limits and prices. (SK "Content guidelines".)
10. **Check on the models that will read it, smallest first.** A large model forgives what a small one needs spelled out, and guidance that helps one OpenAI model can overconstrain another. (SK "Test with all models you plan to use"; BLOG "Better skills"; O63: lean on evals.)

## Where the families differ

| Topic        | Claude                                                            | GPT                                                                                   | Kimi (MiniMax, GLM follow)                              | Write                                                                  |
| ------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------- |
| Steps        | Freedom by fragility (SK)                                         | Outcome and boundaries; a step list only where order decides (BLOG)                   | Spell out numbered steps (KIMI prompt guide)            | Number steps only where order or completeness decides, with the reason |
| Asking       | Confirm only risky or irreversible work; name routine steps (F52) | Do the authorized work so approval is the last step (GPT-6 page, BLOG)                | Silent                                                  | Say which decisions are the user's and that all else proceeds          |
| Output shape | Concise by default; ask for the shape (BP)                        | GPT-6 defaults to lists and Markdown; 6.2 is concise by default (GPT-6 and 6.2 pages) | Paragraph or bullet counts beat word counts (KIMI)      | Name the reader and the shape: a paragraph, then a list of findings    |
| Examples     | Three to five in `<example>` tags (BP)                            | Silent on skills                                                                      | One example for a style that is hard to describe (KIMI) | Headings for sections, an example only for a hard-to-describe style    |
| Updates      | Opening line and closing recap on request (F52)                   | An update about every 60 seconds if the app shows them (O63)                          | Silent                                                  | Say when an update is due, not how often                               |

## Stays out of skill text

- Effort, thinking, `tool_choice`, sampling, caching and message-history contracts: the host sets them per family.
- A model name in a skill meant for all; a rule for one family goes in that family's copy of the skill.
- Any instruction for the model to restate its reasoning or to hold findings until the end.
