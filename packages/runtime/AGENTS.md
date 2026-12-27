# Instruction text

Load the `instruction-writing` skill before changing any of it. When an agent got something wrong, first find the text that already covers it and why it did not work: the fix is usually in the code or in that text. Add a rule only for what neither holds.

Change instruction text requirements-first, so the requirements stay the source and the model sets cannot drift from them: edit `src/instructions/requirements/` before any family's files, then translate and cover each id in every family listed in `src/instructions/families.ts`.

Keep each prompt section in its own file, so a situation loads only the sections it needs. The steps, and what is particular to a skill, are in `docs/maintain/development.md`, and the tests name what is missing.
