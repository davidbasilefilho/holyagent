---
name: bun-stack-prefs
description: Choose runtime APIs, deploy-target portability boundaries, linting, formatting, type checking, and scripts for a Bun JS/TS project. Open when setting up or changing a Bun project's toolchain or deciding between Bun APIs and web-standard APIs.
---

# Bun stack preferences

In the HolyAgent repository, `AGENTS.md` overrides this skill: use Bun's built-in `bun check`, `bun lint` (with `eslint-plugin-jsdoc`), `bun fmt`, and `mise run` tasks instead of standalone `oxlint`, `oxfmt`, or `tsrs`.

## Runtime portability

- Code that runs only on Bun uses Bun APIs directly.
- Shared packages and code targeting non-Bun runtimes (edge runtimes, Workers, Convex, or Node) stick to web standards (`fetch`, `Request`, `Response`, `Headers`, `URL`, streams, `TextEncoder`, `crypto.subtle`, `atob`/`btoa`) and only the `node:` modules the target supports, isolating Bun-specific calls behind adapters.

## Scripts and flags

In `package.json` scripts, Bun's `--parallel` and `--sequential` accept globs and combine with `--filter` or `--workspaces` (`--if-present` skips missing scripts). By default a failure stops siblings (`--no-exit-on-error` keeps them running). `--filter` respects workspace dependency order; `--parallel` and `--sequential` do not. Place Bun flags right after `bun`, before the script name (such as `bun --watch run dev`).

## Standalone toolchain notes

For projects using standalone `oxlint`, `oxfmt`, `tsrs`, or targeting Workers, Convex, or Vercel Edge, read [references/tools.md](references/tools.md) and verify versions and flags against current documentation before relying on them.
