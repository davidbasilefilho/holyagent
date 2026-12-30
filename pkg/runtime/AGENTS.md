# Instruction text

Open the `instruction-writing` skill before any text that agents read is created, changed, moved, or removed. The full procedure is in [docs/maintain/development.md#instruction-text](../../docs/maintain/development.md#instruction-text).

## Writing from facts

Text for agents is never patched. This holds for every such text, including `AGENTS.md` files, and for every change, even a single sentence or a correction by the maintainer. Change the facts in the brief and have the writer write the whole file again, because added sentences build up until they hide and contradict each other.

The writer is a strong model run in isolation. It receives facts, aim, and limits, and never the present text, because a writer keeps the words it sees. Asking it not to look does not work, since an agent with HolyAgent installed receives the current instructions before its brief. Only `bunx --no-install mise run write:clean <brief> <output>` counts: it starts the writer in an empty folder without HolyAgent, project, or personal rules, and fails if any text of HolyAgent reaches the writer.

Check the draft fact by fact; nobody rewords it. Fix any missing or wrong fact in the brief and run the writer again. Marks that only a program reads (frontmatter, `<!-- holyagent-only -->`) go around the text afterward and do not count as rewording.

## Writer

The current writer is Gemini 4 Neon at high effort through `agy`, chosen by the maintainer on 2026-12-28 for the clearest writing. Keep that date and reason in this file to compare later models with it.

## Layout and checks

The source is `pkg/runtime/src/instructions/shared/`, read by every family listed in `pkg/runtime/src/instructions/families.ts`. Give a family a folder beside it only for a file that has to differ, and read what the makers advise for each family in [docs/maintain/model-families.md](../../docs/maintain/model-families.md) before writing such a file.

When given the path of a file in the repository, `mise run write:clean` puts the text there and into `written.json`. `scripts/written.test.ts` fails for a text changed by hand or longer than its limit; a text that is too long needs fewer facts in its brief.
