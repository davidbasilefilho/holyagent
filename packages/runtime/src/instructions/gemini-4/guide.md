# Prompting guide: Gemini 4

Translate the shared `requirements/` into this family's instructions. This set applies to the Gemini 4 models the Antigravity CLI (`agy`) offers: Gemini Neon, Carbon, Hydrogen and Helium. It inherits the [GPT-6.2](../gpt-6.2/guide.md) text, whose host-neutral files state each rule by its outcome, and holds only the files that Google's guidance or the host's controls change. Keep the requirements and host contracts ahead of the guidance here.

## Google sources

- G1: [Prompt design strategies](https://ai.google.dev/gemini-api/docs/prompting-strategies), "Gemini 3" (its thinking section names the Gemini 4 series too) and "Agentic workflows", whose system instruction template Google evaluated on agentic benchmarks. It is the page Google's other guides send a reader to; none covers prompting for Gemini 4 alone.
- G2: [Gemini Carbon developer guide](https://aistudio.google.com/learn/gemini-4-carbon-developer-guide), "5 practical tips for building with Gemini Carbon".
- G3: [What's new in Gemini Neon](https://aistudio.google.com/docs/whats-new-gemini-4-neon.md), thinking levels and the migration checklist.
- G4: [Developer's guide to Gemini Neon](https://docs.cloud.google.com/gemini/platform/models/guides/gemini-4-neon), "Thinking levels" and "Parameters, function calling, and chat validation".
- G5: [Developer's guide to Gemini Helium](https://docs.cloud.google.com/gemini/platform/models/guides/gemini-helium), "Use cases", "Thinking levels, thought summaries, and thought signatures" and "Function calling rules".
- G6: [Engineer prompts for agents](https://docs.cloud.google.com/gemini/docs/discover/engineer-agentic-prompts), for Gemini in general: its examples run Gemini 2.5 and its thinking section stops at Gemini 3.
- G7: [Choosing a model](https://aistudio.google.com/docs/choosing-a-model), "When to choose each model" and "Pair models in multi-step workflows".
- G8: [What's new in Gemini Helium](https://aistudio.google.com/docs/whats-new-gemini-helium), the migration notes.
- H1: [Antigravity CLI plugins, subagents and hooks](https://antigravity.google/docs/cli/plugins), read with `agy` 1.6.4, whose tool declarations give the tool names in this text.
- H2: [Prompting and instructions](https://antigravity.google/docs/learn/prompting), Google's prompting page for coding agents, with the [CLI best practices](https://antigravity.google/docs/cli/best-practices).
- H3: [Verification and guardrails](https://antigravity.google/docs/learn/verification-and-guardrails), "Failure modes unit tests miss" and "Catch hallucinations before they ship".
- H4: [Skills](https://antigravity.google/docs/skills) and [Rules](https://antigravity.google/docs/rules), "Size limits and token budgets".

## Writing prompts

1. **State the goal and the constraints directly** (G1, "Core prompting principles"). Gemini follows direct, structured prompts; persuasion and emphasis add nothing. Define a term that could be read two ways.
2. **Put what binds first** (G1, "Prioritize critical instructions"). The root text opens with identity, approvals and branches. In a brief that carries a long document, the material comes first and the task last (G1, "Structure for long contexts").
3. **Use one structure** (G1, "Use consistent structure"). This family uses Markdown headings and bullets throughout, with no XML tags among them. G6 groups system instructions in tags such as `<rules>`, and calls them a convention the API does not know. G1 accepts either form and asks for one, and the files inherited from GPT-6.2 are Markdown.
4. **Leave out "be terse"** (G1, "Control output verbosity"). Gemini answers briefly by default, so the text says what a message must hold instead of how short it is.
5. **Ask for no written plan or reasoning** (G1, "Enhancing reasoning and planning"). The models think before they answer. Effort is the thinking level of the model the user picked (G3), never a line in a prompt.
6. **Separate reads from writes** (G1, "Risk Assessment" and the template's rule 2). A read or search with a missing optional detail goes ahead; an action that changes state is weighed first. `root/delegating.md` holds it.
7. **Say how to recover** (G1, "Persistence and Recovery" and the template's rule 8). Retry a passing failure and change the approach on any other, since persistence without that difference loops.
8. **Ground claims and drop a disproved hypothesis** (G1, the template's rules 3, 4 and 6). `root/evidence-and-steering.md` and `specialist/working.md` ask for the quoted line or output behind a claim.
9. **Give a check to iterate against** (G2, "Give the model a way to verify its work"). A specialist sets a pass or fail signal and its baseline before the first change.
10. **Let it run to completion** (G2, "Align on intent before long runs"). The goal is agreed first, then the work continues to the target and pauses only for a step the approval rules reserve.
11. **Put no loose text before a call** (G4 and G5, their function calling rules). Both pages ask for no commentary right before a tool call, so `root/delegating.md` and `specialist/working.md` say to make the call alone. Paragraphs are separated by a blank line, as they ask too.
12. **Ask for plain report lines, never raw JSON** (G5, "Function calling rules", and G8). Prompting for raw JSON can give an empty answer or a broken call; the specialist's report is lines of text.
13. **Give the brief all it needs** (G5, "Thinking levels, thought summaries, and thought signatures"). What one model reasoned does not reach another, so a brief from Neon to a Helium specialist states the facts and decisions it depends on.
14. **Name four things in a brief** (H2, "Four parts of an effective prompt"): the goal, the files in scope, the limits and a check to run. H2 traces edits to unrelated files to a brief that never said what to leave alone, so `root/dispatch.md` asks for that line too.
15. **Ground an API in the project** (H2, "Prompt failure modes", and H3). A guessed flag or signature is a failure Google names for these models, and a mocked test does not catch it. `specialist/working.md` sends the writer to the manifest, the installed source or the documentation. H3's other two habits, keeping tests honest and looking at what renders, are already rules of the inherited text.
16. **Say what a rule is for** (HolyAgent's own rule, R-RULE-PURPOSE). Never give the list of cases it was written for: a reader takes the listed cases as the only ones, and a missed case is fixed by rewriting the purpose, not by adding the case; say what normally happens and let how and how much vary, because a condition reads as leave to skip it (`skills/instruction-writing/SKILL.md`, R-RULE-PURPOSE).

## Models by tier

The maintainer decided it: Neon for the root and the heavy agents, Helium for the light and default ones. An agent file cannot name either: Google's server decides what `flash` and `pro` run. On a signed-in account with `agy` 1.6.4 they were Hydrogen and Helium, so the light and default agents take `pro`, and the heavy ones take `inherit`, which is the root's Neon. Google says the same: run Helium as a worker under Neon for long or complex work, and keep complex architecture, deep research and intricate debugging on Neon (G5, "Use cases"). G7 gives the same pairing. Both think at high by default (G4, G5). `agy` 1.6.4 asked high for a specialist that inherits, and extra high for `pro` on that account. HolyAgent's routing evidence holds no Gemini row yet, so this is a choice and not a measurement. The root stays on the model the user picked, and the guide recommends Neon. G7 keeps Carbon for work of many hours and for a problem Neon is stuck on. Only the user can choose it, for the root, and the heavy agents then run on it too.

## Limits of the host

`agy` returns at most 800 lines or 46,080 bytes of a file per read, and cuts a preloaded skill body at 24,000 bytes. The names and descriptions of skills, agents and connected tools share 20,000 tokens, and past that the largest lose their description (H4). The plugin uses about a quarter of it, and `packages/integrations/agy/tests/plugin.test.ts` holds both the file sizes and that share.

## Claude models in agy

`agy` also offers Claude Opus 5.5 and Sonnet 5.5. The Claude family of this repository names Claude Code's own tools (`AskUserQuestion`, `Agent`, `Workflow`) and its hooks, so its text does not fit `agy`, and a plugin holds one text per agent, whatever model runs it. As the root, those models get this family's text, which names `agy`'s tools and states its rules by outcome. A Claude text for `agy` waits for a run that shows it does better.
