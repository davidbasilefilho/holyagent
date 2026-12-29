# Instruction text

Open the `instruction-writing` skill before creating, editing, moving, or removing any model-facing instruction text. Full procedures live in [docs/maintain/development.md#instruction-text](../../docs/maintain/development.md#instruction-text).

## Authoring model and rewrites

A strong writer agent drafts every new or rewritten instruction in a clean room from the facts, aim, and limits, never the current text, because writers keep wording they see. Asking it not to look fails: an agent with HolyAgent installed receives current instructions before its brief. Only `bunx --no-install mise run write:clean <brief> <output>` counts: it starts the writer in an empty folder without HolyAgent, project, or personal rules and fails if HolyAgent text leaks in.

Check the draft fact by fact without rewording it; address missing or wrong facts in the brief for another run. Today the writer is Gemini 4 Neon at high effort through `agy`, chosen by the maintainer on 2026-12-28 for the clearest writing. Keep that date and reason here to compare later models.

## Workflow and layout

- Edit `pkg/runtime/src/instructions/shared/`, which every family listed in `pkg/runtime/src/instructions/families.ts` reads. A family folder holds only a file that has to differ, and its `guide.md`.
