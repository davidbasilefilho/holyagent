---
name: upgrade-deps
description: Use when a project's dependencies need upgrading, whether only the lockfile or the declared version ranges too, in any package manager or language ecosystem. Upgrades the lockfile to the latest versions the declared ranges allow, or bumps the declared dependencies to the latest version in the bun-prefs range format and relocks.
---

# Upgrade Dependencies

Two upgrade modes that apply across package managers and ecosystems. Dependency range ownership lives in `bun-prefs`; test tooling lives in `bun-stack-prefs`.

Where a repository's own updater or instructions (such as `AGENTS.md`) govern dependency upgrades, follow those instead.

## Modes

1. **Lockfile only.** Advance the lockfile to the newest versions the existing declared ranges allow without changing declared ranges.
2. **Declared ranges and lockfile.** Bump every declared dependency to its latest version in the range format below, then update the lockfile to match.

"Update the lockfile" maps to mode 1; "upgrade the dependencies" or "to latest" maps to mode 2. If the request leaves the mode ambiguous, ask before editing.

## Range format

Write every declared dependency as a zeroed caret from the latest version `A.B.C` so packages stay on their compatible semver line instead of pinning a patch version:

| Latest | Declared |
|---|---|
| `A >= 1` | `^A.0.0` |
| `A = 0`, `B >= 1` | `^0.B.0` |
| `A = 0`, `B = 0` | `^0.0.C` |

**Peer-range exception.** When another package's `peerDependencies` narrows a dependency below the zeroed caret (for example `better-auth` declared `~1.7.16` because `@convex-dev/better-auth` requires `>=1.7.16 <1.8.0`), keep that peer range in mode 2 because `latest`-style bumps ignore peer constraints. Upgrade both packages together only when the constraining peer range moves, then write the new peer range.

For ecosystems without caret syntax, write the equivalent interval from [Ecosystems](references/ecosystems.md); when no exact equivalent exists, state what you wrote instead and why.

## Workflow

1. Locate every manifest and lockfile across all workspaces and ecosystems, and check each matching entry in [Ecosystems](references/ecosystems.md). Package managers change flags often, so verify commands marked **verify** against current docs (the reference was researched on 2026-11-04).
2. **Mode 1:** run the lockfile command. If the tool also rewrote declared ranges, restore them and relock so declarations stay unchanged.
3. **Mode 2:** bump declared dependencies to latest, review the manifest diff, normalize ranges to the format above, restore any peer-range dependency that the tool widened or moved (for example `bun update --latest` advancing `~1.7.16`), and relock.
4. Run the lockfile install, tests, type-check, lint, and build. Report any failure with its command and exit code.
5. Summarize what moved (old to new), what stayed behind and why, and any command that could not be verified.

## References

- [Ecosystems](references/ecosystems.md): per-package-manager commands for both modes, range equivalents, and unconfirmed flags.
