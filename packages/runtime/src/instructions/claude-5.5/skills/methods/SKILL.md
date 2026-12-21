---
name: methods
description: "@catalog"
---

# Methods by kind of work

Each reference holds how one kind of Assignment is done well. Your brief and your Assignment name the kind of work; read the reference that matches it before you act, and for any review the `reviewing` reference as well, and none otherwise. Work that fits no reference needs only the conduct in your prompt.

- [debugging](references/debugging.md): a failure whose cause is unknown, diagnosed from evidence and then repaired (Worker.debugging).
- [code-review](references/code-review.md): reviewing a change's code, its tests, or a change against its stated requirements (Reviewer.code, Reviewer.testing, Reviewer.audit).
- [reviewing](references/reviewing.md): every review, read with the reference of its kind: the repository's review bar, the shape of a finding and the report, and when a quality finding blocks (every Reviewer role).
- [security-review](references/security-review.md): reviewing a change for security vulnerabilities (Reviewer.security).
- [changes](references/changes.md): a specified mechanical transformation, a refactor, or connecting components across a named seam (Worker.mechanical, Worker.integration, a refactor by Worker.implementation).
- [operations](references/operations.md): a local build or operational task, a render target for visual work, or a validation run of stated criteria (Worker.operations, Worker.validation).
- [research](references/research.md): a documentation question, research across sources, or locating, mapping or tracing code (Librarian.lookup, Librarian.research, Explorer.lookup, Explorer.map, Explorer.trace).
- [library-documentation](references/library-documentation.md): a library fact that may have changed (an API, flag, default or version) and decides the work (any role; Librarian, Worker.implementation, Worker.integration and Worker.debugging meet it most).
- [visual](references/visual.md): building or reshaping a rendered interface, or reviewing a render (Worker.visual, Reviewer.visual).
- [instruction-text](references/instruction-text.md): writing instruction text or a context file, or reviewing an artifact (Worker.implementation for instruction text, Reviewer.artifact).

`holyagent <command>` means `bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" <command>`.
