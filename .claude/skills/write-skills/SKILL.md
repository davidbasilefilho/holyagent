---
name: write-skills
description: Use when a skill that HolyAgent distributes is written, changed, reviewed or trimmed (its SKILL.md, description or references), whatever the model family. Holds the Agent Skills rules, the points the families share and one sourced guide for each family. A family's root or specialist text belongs to the requirements skill.
---

# Writing distributed skills

HolyAgent ships each skill once per model family, from `packages/runtime/src/instructions/<family>/skills/<skill>/`, or from the base family's folder when the family inherits the file. A skill is done when each family's copy loads on its trigger, works from its body alone and was checked on that family's smallest model. Each family's `guide.md` stays the authority for translating requirements; the files below hold only the skill-text subset and cite that guide's labels.

Read first:

- [references/shared-points.md](references/shared-points.md): the points every family agrees on, and where they differ.
- [references/agent-skills-standard.md](references/agent-skills-standard.md): fields, limits and layout, when you set up or validate a skill.

Then read the file of each family the skill ships to:

- [references/models/claude-5.5.md](references/models/claude-5.5.md): Claude Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5, and the base of Claude 5.6 (Opus 5.6, Sonnet 5.6), which adds only the skill files that points G85 and up of its `guide.md` change.
- [references/models/gpt-6.md](references/models/gpt-6.md): GPT-6 Astra, GPT-6.1 Sol and Terra, GPT-6 Luna.
- [references/models/gpt-6.2.md](references/models/gpt-6.2.md): GPT-6.2 Sol and Astra, and the text that serves GPT-6.3.
- [references/models/gpt-6.3.md](references/models/gpt-6.3.md): GPT-6.3 Astra, which has a guide and no text of its own.
- [references/models/kimi-k3.1.md](references/models/kimi-k3.1.md): Kimi K3.1 Pro, the base for MiniMax and GLM.
- [references/models/minimax-m4.md](references/models/minimax-m4.md): MiniMax-M4, which has no vendor skill guidance.
- [references/models/glm-5.4.md](references/models/glm-5.4.md): GLM-5.4.

## Rules

- Start from the outcome: the situation, the result and the proof. Add what the model lacks, such as a convention, a non-obvious constraint or the one command to run.
- Write the description as the trigger: the situation first ("Use when…"), the user's intent, and the neighbor skill it is not, with no first or second person. Say when to load it and, briefly, what the skill does; leave the procedure to the body.
- Name the skill as its directory: lowercase letters, digits and single hyphens, no `anthropic` or `claude`, a noun or gerund phrase and never `helper` or `utils`. Use only `name` and `description` unless another field earns its place.
- Make the body work alone. Move what only some cases need into `references/`, link each file once from `SKILL.md` with the condition to read it, and keep references one level deep: a reference links to no other file.
- Match freedom to fragility: one default, an exact command or order where an error is costly, a goal and a boundary where several routes work. Number steps where order or completeness decides, with a check for a step that can fail silently.
- Write the habit that gives the result, once, at the point of action. Size limits, conflict avoidance and repeated warnings make a model fight itself, so name the reader and shape in place of a count and the step to take in place of "avoid conflicts". Most rules carry no such risk and stay plain.
- Give the reason beside each rule, scope every "never", and name the routine steps that need no approval.
- Leave out effort and thinking wording, model parameters, API contracts and facts that change, which the reader looks up. Use one term per thing. Keep a family or model name out of a shared skill; a rule for one family goes in that family's copy.
- Put deterministic work in `scripts/` with clear error messages, and follow the `instruction-writing` skill (`packages/runtime/src/instructions/claude-5.5/skills/instruction-writing/SKILL.md`) for the rest.

## Steps

1. Before the body, write three realistic prompts that should load the skill, one near-miss that should not, and the proof each needs.
2. Write the smallest body that fixes what the prompts show, or for an existing skill remove one rule at a time and compare on the same prompts.
3. Run `skills-ref validate <skill directory>`, or check by hand against the standard: name equals directory, description and body within its limits, only spec fields.
4. Read the description alone and confirm it says when to load. Reread the body against the family files: each label cited exists in that family's `guide.md`, no fact goes stale, and no rule is a size limit, conflict avoidance or repeated warning phrased as a worry.
5. Run the prompts with and without the skill on the smallest model of each family it ships to; where no runner exists for a family, run them by hand and report that family as unchecked.
6. Run `bunx --no-install mise run build` and `bunx --no-install mise run verify`; the build copies the skill's files into the plugin.
