---
name: bun-prefs
description: Use when creating or changing a JavaScript or TypeScript project that runs on Bun, when adding, bumping or declaring any dependency, when structuring a monorepo, or when choosing where package versions live. Applies the user's preferences for dependency range format, Bun workspace layout and single-source versioning, and adds the tests that enforce them.
---

# Bun Preferences

Rules for how Bun projects declare dependencies, lay out monorepos, and own their version, so ranges stay compatible without silent drift and versions never diverge across packages. For the toolchain around them (runtime APIs, linting, formatting, type checking, scripts), load `bun-stack-prefs`. For bumping dependencies across ecosystems, load `upgrade-deps`.

Where a repository's own instructions (such as `AGENTS.md`) override one of these defaults, the repository rules win.

## Rules

1. **Declare zeroed caret ranges** so packages stay on the newest compatible release within their semver line instead of accidentally pinning a patch version or drifting inconsistently. Every declared dependency, dev dependency, optional dependency, peer dependency, override, resolution, and catalog entry uses `^X.0.0`, `^0.X.0`, or `^0.0.X` (with an optional prerelease suffix such as `^0.21.0-beta` for packages that publish only prereleases). Avoid tilde, exact, `>=`, `*`, and tag ranges except where the peer-range exception below requires one.
   - **Peer-range exception.** When another declared and installed package's `peerDependencies` narrows the acceptable versions below the zeroed caret (for example `better-auth >=1.7.16 <1.8.0`), declare that narrower tilde range (`~1.7.16`) so the install does not admit versions the peer rejects. The range test checks `node_modules` to confirm a peer really requires it, so run `bun install` before `bun test`.
   - `bun add` writes the resolved version (such as `^2.4.1`) rather than a zeroed caret. Normalize the written range after adding or bumping a dependency, then run the range test. Check current Bun docs before stating no save-prefix config key exists.
   - Keep the range-format test from [Tests](references/tests.md) in the default `bun test` run and CI so drift fails immediately.
2. **Use Bun workspaces for monorepos** so sibling packages install and resolve together. Put globs in the root `package.json` `workspaces` field (`packages/*` for libraries, `apps/*` for deployables, plus any other needed directories such as `tooling/*` or `services/*`). Give every workspace a `name` (Bun skips matched manifests without one) and reference siblings with `workspace:*` so internal dependencies never pin a stale copy.
3. **Keep one source of truth for versions** so package versions never drift apart. Define the version in one place (default: root `package.json` `version`), propagate it with a sync script, and reference siblings via `workspace:*`. If a project already has a single source, reuse it and adapt the test and sync script to match. Keep the single-version test from [Tests](references/tests.md) in `bun test` and CI.

## Applying this

- Inspect the project first (single package or monorepo, existing `workspaces` globs, version source, and tests) and reuse what already exists.
- Add the helper, tests, and `scripts/sync-version.ts` from [Tests](references/tests.md), adapting only where the project layout requires it, and wire `"version:sync": "bun scripts/sync-version.ts"` in the root `package.json`.
- Run `bun test` and confirm it passes (and fails when a range or version is intentionally broken). When bumping dependencies, follow `upgrade-deps` and re-normalize ranges before running tests.

## Caveats

- Verify flags, config keys, or workspace features marked "verify" in the references against current Bun docs before relying on them, and report when you could not verify.
- If a project needs a range shape the regex rejects, confirm with the user and update it in one place in the test.

## References

- [Tests](references/tests.md): copyable range-format test, single-version test, shared helper, sync script, and skipped specifiers.
- [Workspaces and versions](references/workspaces-and-versions.md): workspace globs, catalogs, `workspace:` publishing behavior, and versioning details.
