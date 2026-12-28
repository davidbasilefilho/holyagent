# Instruction text

Open the `instruction-writing` skill before creating, editing, moving, or removing any model-facing instruction text. Full procedures live in [docs/maintain/development.md#instruction-text](../../docs/maintain/development.md#instruction-text).

## Authoring model and rewrites

Since 2026-12-28, Gemini 4 Neon at high effort through `agy` writes the instruction text, because the maintainer found its writing the clearest. Keep this date and reason here so a later model can be compared against it. When rewriting instruction text, do it in a clean room from verified facts rather than editing the old phrasing.

## Workflow and layout

- Edit `packages/runtime/src/instructions/shared/`, which every family listed in `packages/runtime/src/instructions/families.ts` reads. A family folder holds only a file that has to differ, and its `guide.md`.
