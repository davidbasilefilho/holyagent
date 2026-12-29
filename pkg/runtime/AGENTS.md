# Instruction text

Open the `instruction-writing` skill before creating, changing, moving, or removing any text that agents read. The full procedure is in [docs/maintain/development.md#instruction-text](../../docs/maintain/development.md#instruction-text).

## No patching

Never patch text that agents read, including `AGENTS.md` files. This holds for every change, even a single sentence or a correction from the maintainer, because added sentences accumulate until they obscure and contradict each other. Change the facts in the brief and have the writer produce the whole file again.

Check the resulting draft fact by fact without rewording it. If a fact is missing or wrong, fix the brief and run the writer again. Markers that only a program reads, such as frontmatter and `<!-- holyagent-only -->`, are added around the text afterward and do not count as rewording.

## Writer

A strong model writes each file from only the facts, aim, and limits, without seeing the current text, because a writer keeps words it has seen. Asking an agent not to look does not work, since an agent with HolyAgent installed receives the current instructions before its brief. Only `bunx --no-install mise run write:clean <brief> <output>` counts: it starts the writer in an empty folder without HolyAgent, project, or personal rules, and fails if any HolyAgent text reaches the writer.

The current writer is Gemini 4 Neon at high effort through `agy`, chosen by the maintainer on 2026-12-28 for the clearest writing. Keep that date and reason in this file to compare later models with it.

## Layout

The source for instruction text is `pkg/runtime/src/instructions/shared/`, which every family listed in `pkg/runtime/src/instructions/families.ts` reads. A family folder holds only files that have to differ, and its `guide.md`.
