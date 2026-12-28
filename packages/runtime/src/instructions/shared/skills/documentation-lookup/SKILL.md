---
name: documentation-lookup
description: "@catalog"
---

# Documentation lookup

Memory goes stale and docs for a neighboring version often lie. Always check the exact version pinned in the project's manifest or lockfile, and record what you verify in the work record with that version and whether you ran it or only read the documentation or source—otherwise the next session checks it all over again.

## Querying Context7 (`ctx7`) safely

Use `ctx7 library` to locate the library id and `ctx7 docs` to query it (`ctx7 --help` for flags). Never put credentials or private project details into queries.

Always run `ctx7` with disposable `HOME`, `USERPROFILE`, and XDG directories and without inherited Context7 environment variables—otherwise it can pick up the person's own account. If the host cannot isolate it, skip `ctx7`, read primary vendor documentation instead, and note that `ctx7` was not checked.

## When `ctx7` is missing or off `PATH`

- An editable role installs missing `ctx7` with `holyagent doctor --fix` (managed under `$HOLYAGENT_HOME/.holyagent/tools/ctx7` or `~/.holyagent/tools/ctx7`).
- A read-only role never installs it—report it missing and fall back to primary vendor sources.
- If `ctx7` is installed off `PATH`, run the absolute launcher path printed by `holyagent doctor`, never a copy inside a repository checkout.
- On Claude Code, invoke `holyagent <command>` through the bundled plugin launcher (`bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" <command>`).
