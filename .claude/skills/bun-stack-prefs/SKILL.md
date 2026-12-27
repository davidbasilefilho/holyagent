---
name: bun-stack-prefs
description: Use when setting up, configuring or editing the toolchain of a Bun-based JavaScript or TypeScript project, including runtime API choices, deploys to Cloudflare Workers or Convex, linting, formatting, type checking, testing and package scripts. Applies the user's preferences for Bun APIs, oxlint, oxlint-tsgolint, oxfmt, tsrs, bun test and bun scripts.
---

# Bun Stack Preferences

Toolchain defaults for Bun-based JavaScript and TypeScript projects. Dependency range format, monorepo layout, and versioning belong to `bun-prefs` (load it too whenever adding packages so every declaration follows its range rule). For bumping dependencies, load `upgrade-deps`.

Where a repository's own instructions (such as `AGENTS.md`) override one of these defaults, the repository rules win.

## Rules

1. **Use Bun runtime APIs on Bun; keep shared or non-Bun code portable.** Code that runs only on Bun can use Bun APIs directly (`file`, server, password, SQL, and similar). Code deployed to runtimes that lack them (Cloudflare Workers, Convex, edge targets) uses web standards and only the `node:` modules that target documents, with Bun-only calls isolated behind an adapter. Check the target's runtime docs and consider `portablejs/portable` for missing web-standard building blocks. Details in [Runtime](references/runtime.md).
2. **Lint and format with `oxlint`, `oxlint-tsgolint`, and `oxfmt`.** Enable `options.typeAware` and `options.typeCheck` in `oxlint`, require JSDoc on public API only, and turn on the built-in plugins the project needs (`eslint`, `typescript`, `unicorn`, `oxc`, `import`, plus framework/domain plugins where relevant). Configure `oxfmt` with `bracketSameLine`, `jsdoc`, `sortImports`, and `sortPackageJson` enabled (plus `sortTailwindcss` when using Tailwind). Details and caveats in [Lint and format](references/lint-and-format.md).
3. **Type-check with `tsrs`.** Use the native `tsrs` binary on supported platforms and `@tsrs/wasm` elsewhere. Leave dependencies or workspaces that rely on another type checker alone. Selection script and caveats in [Type check and scripts](references/typecheck-and-scripts.md).
4. **Test with `bun test`** using `*.test.ts` files, keeping the tests from `bun-prefs` in the suite.
5. **Define tasks as `package.json` scripts run with `bun run`** (`lint`, `format`, `typecheck`, `test`, `dev`, `start`, `build`, and project tasks). Combine independent scripts with `bun run --parallel` and ordered ones with `bun run --sequential`. Details in [Type check and scripts](references/typecheck-and-scripts.md).

## Applying this

- Check the project's runtime targets, frameworks (React, Tailwind), monorepo layout, and existing configs before choosing plugins or portability boundaries. Confirm unclear deploy targets first, since they govern Rule 1.
- Install dev dependencies, normalize ranges per `bun-prefs`, write configs and scripts from the references, and run `lint`, `format:check`, `typecheck`, and `test`. Fix findings in code rather than loosening config.

## Caveats

- `oxlint`, `oxfmt`, `tsrs`, and `portablejs/portable` move quickly and some parts are alpha or experimental (`tsrs` is not production-ready, and `oxlint` JS plugins are alpha). Check current docs for options, flags, or platform facts marked "verify" in the references, report maturity caveats, and never hide failures caused by these tools.

## References

- [Runtime](references/runtime.md): Bun APIs vs portable code, deploy target notes, and `portablejs/portable`.
- [Lint and format](references/lint-and-format.md): `oxlint` and `oxfmt` configs, plugins, JSDoc setup, and caveats.
- [Type check and scripts](references/typecheck-and-scripts.md): `tsrs` native and wasm selection, starting script set, and `--parallel`/`--sequential`.
