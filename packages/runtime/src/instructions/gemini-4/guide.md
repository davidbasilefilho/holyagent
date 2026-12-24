# Prompting guide: Gemini 4

Translate the shared `requirements/` into this family's instructions. This set applies to the Gemini 4 models the Antigravity CLI (`agy`) offers: Gemini Neon, Carbon, Hydrogen and Helium. It inherits the [GPT-6.2](../gpt-6.2/guide.md) text, whose host-neutral files state each rule by its outcome, and holds only the files that Google's guidance or the host's controls change. Keep the requirements and host contracts ahead of the guidance here.

## Google sources

- G1: [Prompt design strategies](https://ai.google.dev/gemini-api/docs/prompting-strategies), "Gemini 3" (its thinking section names the Gemini 4 series too) and "Agentic workflows", whose system instruction template Google evaluated on agentic benchmarks. Google publishes no prompting page for Gemini 4 alone.
- G2: [Gemini Carbon developer guide](https://aistudio.google.com/learn/gemini-4-carbon-developer-guide), "5 practical tips for building with Gemini Carbon".
- G3: [What's new in Gemini Neon](https://aistudio.google.com/docs/whats-new-gemini-4-neon.md), thinking levels and the migration checklist.
- H1: [Antigravity CLI plugins, subagents and hooks](https://antigravity.google/docs/cli/plugins), read with `agy` 1.6.4, whose tool declarations give the tool names in this text.

## Writing prompts

1. **State the goal and the constraints directly** (G1, "Core prompting principles"). Gemini follows direct, structured prompts; persuasion and emphasis add nothing. Define a term that could be read two ways.
2. **Put what binds first** (G1, "Prioritize critical instructions"). The root text opens with identity, approvals and branches. In a brief that carries a long document, the material comes first and the task last (G1, "Structure for long contexts").
3. **Use one structure** (G1, "Use consistent structure"). This family uses Markdown headings and bullets throughout, with no XML tags among them.
4. **Leave out "be terse"** (G1, "Control output verbosity"). Gemini answers briefly by default, so the text says what a message must hold instead of how short it is.
5. **Ask for no written plan or reasoning** (G1, "Enhancing reasoning and planning"). The models think before they answer. Effort is the thinking level of the model the user picked (G3), never a line in a prompt.
6. **Separate reads from writes** (G1, "Risk Assessment" and the template's rule 2). A read or search with a missing optional detail goes ahead; an action that changes state is weighed first. `root/delegating.md` holds it.
7. **Say how to recover** (G1, "Persistence and Recovery" and the template's rule 8). Retry a passing failure and change the approach on any other, since persistence without that difference loops.
8. **Ground claims and drop a disproved hypothesis** (G1, the template's rules 3, 4 and 6). `root/evidence-and-steering.md` and `specialist/working.md` ask for the quoted line or output behind a claim.
9. **Give a check to iterate against** (G2, "Give the model a way to verify its work"). A specialist sets a pass or fail signal and its baseline before the first change.
10. **Let it run to completion** (G2, "Align on intent before long runs"). The goal is agreed first, then the work continues to the target and pauses only for a step the approval rules reserve.

G2 also suggests an orchestrator that hands parallel slices to a Flash model. The plugin does the same by role, as the maintainer decided: the light and default roles run on Gemini Helium (`model: flash`), and the heavy ones on Gemini Neon (`model: pro`). HolyAgent's routing evidence holds no Gemini row yet, so this is a choice and not a measurement. The root stays on the model the user picked, and the guide recommends Neon.

## Claude models in agy

`agy` also offers Claude Opus 5.5 and Sonnet 5.5. The Claude family of this repository names Claude Code's own tools (`AskUserQuestion`, `Agent`, `Workflow`) and its hooks, so its text does not fit `agy`, and a plugin holds one text per agent, whatever model runs it. As the root, those models get this family's text, which names `agy`'s tools and states its rules by outcome. A Claude text for `agy` waits for a run that shows it does better.
