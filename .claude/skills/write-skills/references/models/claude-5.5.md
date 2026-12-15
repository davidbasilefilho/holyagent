# Claude (claude-5.5): writing skills

Models: Claude Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5. Fetched 2026-12-15. The family's `guide.md` (`packages/runtime/src/instructions/claude-5.5/guide.md`) is the authority for translating requirements; labels in brackets are its points (G#). "(inference)" marks what no page states.

Sources:

- SK https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices (read at the sections cited and its checklist)
- F52 https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2 (read in full)
- S55, O55, H55: the same folder, `prompting-claude-sonnet-5-5`, `-opus-5-5`, `-haiku-5-5`, read at the sections cited
- BP the same folder, `claude-prompting-best-practices`; its model table sends a reader to the model's own page first

## Structure and description

- Add only what Claude lacks and ask of each paragraph whether it earns its place in the context it shares with the task (SK "Concise is key"; G65).
- Match freedom to fragility: an exact command for a fragile step, a goal where several routes work (SK "Set appropriate degrees of freedom"; G66).
- Name: lowercase letters, digits and hyphens, no XML tags, no `anthropic` or `claude`, a gerund preferred. Description: non-empty, no XML tags, third person, what it does and when, with the specific triggers (SK "Skill structure", "Naming conventions", "Writing effective descriptions"; G68, G69). The validator checks the character limits.
- Keep `SKILL.md` an overview that points to reference files, one level deep, with a contents list on a long reference (SK "Progressive disclosure patterns"; G70). Use numbered steps, a checklist and a validate-fix-repeat loop for a long workflow (SK "Workflows and feedback loops"; G71).
- No time-sensitive text, one term per thing, concrete examples (SK "Content guidelines", checklist; G72, G73).
- Build the evaluations first: run the task without the skill, write at least three scenarios for the gaps, set a baseline, write the minimum that closes them, iterate; test with Haiku, Sonnet and Opus because what suits Opus may need more detail for Haiku (SK "Build evaluations first", "Test with all models you plan to use", checklist "Testing"; G67, G74).

## Wording

- Scope every absolute. Claude "treats an instruction that contains 'never' as absolute", so write "ask for approval before deleting files", name the routine steps that need no approval and delete cautions whose reason no longer holds. Anthropic's test of a rule listing "sending messages to people outside this conversation" among approval steps saw the model hold back about half of routine requests (F52 "Keep caution from piling up", "Approvals"; G80, G76).
- Say what to do, in calm imperatives; replace "CRITICAL: You MUST" with "Use X when…", and "if in doubt, use X" with a targeted default (BP "Tool usage", "Overthinking and excessive thoroughness"; G14, G23, G25).
- Leave out what earlier models needed: standing "delegate" lines, a token budget shown to the model (removing a large one lowered cost at equal performance), "think less" lines (no effect at medium effort and above) and hard style limits such as "20 words or fewer", which make prose choppy (F52 "Review prompts and harnesses designed for earlier models"; G81). Phrase a limit as the reader and shape wanted, and a worry as the step to take at the moment it applies, once (inference from G81 and shared point 8).
- No "think carefully" or maximum-effort wording; effort belongs to the route (F52 "Calibrate effort"; O55 "Thinking instructions in chat system prompts"; G52, G63, G75).
- Ask for a short explanation or summary of actions, not the reasoning: a request to write out reasoning in the reply can be declined (F52 "Safeguard refusals"; S55 "Safeguard refusals"; G62, G84).
- A skill that changes or consolidates code says who owns it. With no ownership stated the model added to the existing structure; with "owner and long-term maintainer" it consolidated duplicated code in about 75% of runs against under 10%, with 70 to 80% more output tokens and unrequested changes (F52 "Say who owns the code"; G77).
- A skill for design work names concrete patterns to avoid; "avoid a generic AI look" swaps one default for another (O55 "Frontend design defaults"; G47).
- A skill that changes runnable code asks for a real check that exercises the change and for naming any check not run (S55 "Verification on coding tasks"; H55 "Tell coding agents to verify their changes"; G60).
- Leave out language that discourages tool use ("minimize tool calls"), and name the facts to look up when they may have changed (versions, flags, prices) without telling the model to search every question (S55 "Tool use in chat and knowledge work"; H55 "Accurate search results"; G58).
- A skill that writes a report names the reader as someone who has not seen the work: key points first, plain words, no terms made up during the work (F52 "Make reports easy to follow"; G82).
- Delegation is offered with its cost and when it pays, never standing (F52 "Set expectations for subagents"; G79).

## Not in a skill

- The carry-through paragraph ("Keep working until everything the user asked for is done…", S55 "Steer initiative and scope"; H55 "Prevent early stopping in long agent prompts"; G53) belongs in the system prompt. A skill states its own finish condition and proof.
- Effort level, `max_tokens`, `thinking` and per-message effort are request settings (S55, O55, H55 "Calibrate effort"; G52).

## Gaps

- S55, O55 and H55 were read at the sections cited, not in full; BP was read for its model table and the sections cited above.
- The Opus 5 and Fable 5.1 pages were not read, and neither were the runtime-environment sections of SK.
- Anthropic's own page says a writing-skills skill is not needed to get valid Skills from Claude (SK "Develop Skills iteratively with Claude"); this skill earns its place by the cross-family and HolyAgent-specific points.
