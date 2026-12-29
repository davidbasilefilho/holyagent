# Instruction text

Open the `instruction-writing` skill before creating, editing, moving, or removing any model-facing instruction text. Full procedures live in [docs/maintain/development.md#instruction-text](../../docs/maintain/development.md#instruction-text).

## Authoring model and rewrites

Assign every new or rewritten instruction text to a strong writer in a clean room, giving only the facts, aim, and limits, never the current text; seeing it keeps old phrasing. Check the result fact by fact without rewording it. Today use Gemini 4 Neon at high effort through `agy`, chosen by the maintainer on 2026-12-28 for the clearest writing. Keep this date and reason here so a later model can be compared against it.

## Workflow and layout

- Edit `pkg/runtime/src/instructions/shared/`, which every family listed in `pkg/runtime/src/instructions/families.ts` reads. A family folder holds only a file that has to differ, and its `guide.md`.
