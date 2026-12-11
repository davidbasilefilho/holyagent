---
name: methods
description: "@catalog"
---

# Methods by kind of work

Each reference holds how one kind of Assignment is done well. Your brief and your Assignment name the kind of work; read the reference that matches it before you act, and none otherwise. Work that fits no reference needs only the conduct in your prompt.

- [debugging](references/debugging.md): a failure whose cause is unknown, diagnosed from evidence and then repaired.
- [code-review](references/code-review.md): reviewing a change's code, its tests, or a change against its stated requirements.
- [security-review](references/security-review.md): reviewing a change for security vulnerabilities.
- [changes](references/changes.md): a specified mechanical transformation, a refactor, or connecting components across a named seam.
- [operations](references/operations.md): a local build or operational task, a render target for visual work, or a validation run of stated criteria.
- [research](references/research.md): a documentation question, research across sources, or locating, mapping or tracing code.
- [library-documentation](references/library-documentation.md): a library fact that may have changed (an API, flag, default or version) and decides the work.
- [visual](references/visual.md): building or reshaping a rendered interface, or reviewing a render.
- [instruction-text](references/instruction-text.md): writing instruction text or a context file, or reviewing an artifact.

`holyagent <command>` means `bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" <command>`.
