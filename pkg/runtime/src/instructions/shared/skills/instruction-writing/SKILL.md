---
name: instruction-writing
description: "@catalog"
---

# Instruction writing

These principles govern any text an agent reads: instructions, skills, briefs, records, and the output, help, and error messages of commands. Text for agents fails when each mistake adds another rule until rules obscure and contradict each other. A few clear ideas do more than many rules.

## What belongs

Include only what the reader cannot know or find and would get wrong without: the aim and its reason, real limits, facts from outside the project, and formats that a program reads. Remove any sentence the reader would not go wrong without. Steps, file lists, repeated rules, and background that changes nothing cost tokens on every read, become outdated, and replace judgment with a guess made before seeing the work.

Today's models do by themselves most of what earlier models had to be told, so a demand that restricts an agent needs the strongest reason. Do not ask in text for what a program can do or prevent. After a mistake, ask first whether code or a check makes a rule unnecessary, and second which existing text led to the mistake. Add or restore a demand only with proof: the same requests run with and without it on the models in use.

## Structure and voice

State what normally happens, why, and what varies, while stating real limits and formats exactly. A list of cases misses the case nobody thought of, and a hedge such as "when it helps" reads as permission to skip. Keep the voice plain and calm, without capitals for emphasis, threats, jargon, or invented words.

Give each idea one place, where it governs the most. Text loaded at every step must justify each sentence; what serves one kind of work belongs in a skill. Because some hosts show only a skill's name while others show its name and description, the name states the task and the description states what it does, when to open it, and when not to. One text serves all model families; add a difference for one family only when its maker's current guide asks for it.

## Drafting and testing

Have a strong model write the text in an empty place where it gets only the facts, the aim, and the limits, never the current text, because a writer keeps words it has seen and a promise not to look does not hold. Use the model with the clearest writing today (Gemini 4 Neon).<!-- holyagent-only --> With HolyAgent's own repository, use `mise run write:clean <brief> <output>`.<!-- /holyagent-only -->

Check the draft fact by fact against the brief. Fix anything wrong in the brief and write the whole text again instead of editing sentences into the draft; do the same after any later correction. Judge the text by what it is for: run the failing case again with the new text, along with a rough short message about something else and a plain question.
