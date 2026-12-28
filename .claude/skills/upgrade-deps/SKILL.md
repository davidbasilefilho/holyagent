---
name: upgrade-deps
description: Upgrade project dependencies cleanly in two distinct modes—lockfile only within declared ranges, or bumping declared ranges to latest in zeroed-caret or equivalent interval form and relocking—across package managers and ecosystems. Open when upgrading dependencies in any repository.
---

# Upgrade dependencies

In the HolyAgent repository, `AGENTS.md` overrides this skill: update dependencies only through `mise run deps:update` (preview with `-- --dry-run`, verify with `mise run deps:check`).

## Choose the mode first

Every upgrade is one of two modes:

1. **Lockfile only**: advance resolved versions within the already declared ranges without changing manifest ranges.
2. **Bump ranges and relock**: move declared ranges to the latest releases using zeroed-caret syntax (`^A.0.0`, `^0.B.0`, or `^0.0.C`, or the ecosystem's equivalent interval) and relock—while preserving peer-narrowed ranges (such as `~1.7.16`) unless the constraining peer moved too.

If the request does not make the mode clear, ask before editing. Never write a bare two-part caret for `0.x` npm dependencies (`^0.y` allows patches only; write `^0.y.0`).

## Ecosystem commands and range syntax

Look up the repository's package manager in [references/ecosystems.md](references/ecosystems.md), and verify any unfamiliar flag against current documentation before running it.
