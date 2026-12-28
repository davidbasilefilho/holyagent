---
name: bun-prefs
description: Standardize zeroed-caret dependency ranges, Bun monorepo workspace layout, and single-source package versioning with enforceable tests. Open when creating or changing a Bun JS/TS project, adding or bumping dependencies, structuring workspaces, or choosing where package versions live.
---

# Bun project preferences

In the HolyAgent repository, `AGENTS.md` overrides parts of this skill: use `*` instead of `workspace:*` for sibling packages, `mise run bump:patch` or `bump:minor` for versions, and `mise run deps:update` for dependencies.

## Dependency ranges

Declare dependencies as zeroed carets: `^X.0.0`, `^0.X.0`, or `^0.0.X` (with an optional prerelease suffix such as `^0.21.0-beta` for prerelease-only packages). Normalize across `dependencies`, `devDependencies`, `optionalDependencies`, `peerDependencies`, `overrides`, `resolutions`, `catalog`, and `catalogs` in the root and every workspace; for `npm:` aliases check after the last `@`, and for `||` unions check every branch. Skip non-semver specifiers (`workspace:`, `file:`, `link:`, `git:`, `git+`, `github:`, `http(s):`, `catalog:`, and `$` override references).

`bun add` writes the resolved version (such as `^2.4.1`) rather than a zeroed caret, so normalize the range afterward (check current Bun documentation to see whether a save-prefix option has been added).

Allow a tilde range (`~X.Y.Z`) only when another declared, installed package's `peerDependencies` sets `X.Y.Z` as its exact lower bound, admits all `X.Y.x`, rejects `X.(Y+1).0`, and is narrower than the zeroed caret. Check the declaring workspace's `node_modules` before the root, because Bun's isolated installs link peers into the declaring workspace; run `bun install` before running range tests.

## Workspaces and catalogs

- Declare workspace globs in root `package.json` `workspaces` (with `!` exclusions where needed); every workspace needs a `name` or Bun skips it.
- In general Bun projects, `workspace:*`, `workspace:^`, and `workspace:~` rewrite on `bun publish` while `workspace:1.0.2` stays literal.
- Share common ranges through `catalog` / `catalogs` (`bun add <pkg> --catalog[=name]`, referenced via `catalog:` / `catalog:name`); zero catalog ranges too.
- Target workspaces with `bun install --filter`, `bun add --filter`, `bun run --filter '<pattern>'`, or `bun run --workspaces` (`--if-present` skips packages lacking the script). `--filter '*'` and `--workspaces` skip the root.

## Single-source versioning

Keep one authoritative `version` in the root `package.json` and propagate it with a script (for example `scripts/sync-version.ts` via `"version:sync"`), verified by tests alongside range checks. Adjust test roots if `bunfig.toml` `[test]` narrows discovery. Copyable test and sync-script templates are in [references/tests.md](references/tests.md).
