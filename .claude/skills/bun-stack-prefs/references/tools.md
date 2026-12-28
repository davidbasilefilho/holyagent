# Standalone toolchain and deploy targets

Verify versions, flags, and runtime support against current maker documentation before relying on any point below.

## Deploy runtimes

- **Convex**: default runtime offers web standards (`fetch` in actions only) plus `process.env`, `AsyncLocalStorage`, and `AsyncResource`; use `"use node"` actions for more, and keep queries and mutations deterministic.
- **Cloudflare Workers**: subset of Node APIs, with `nodejs_compat` enabled by default on recent compatibility dates.
- **Vercel**: newer Next.js drops `runtime = 'edge'` and Vercel recommends Node.js over edge runtimes.
- **`@portable/*` (`portablejs/portable`)**: web-standard packages (not shims for `Bun.file`, `Bun.serve`, or `Bun.password`); check maturity and target coverage before adopting.

## oxlint

- Prefer `.oxlintrc.json` (JS/TS configs are experimental and require Node).
- `options.typeAware` and `options.typeCheck` require `oxlint-tsgolint` and TypeScript 7.0+ in the root config; legacy tsconfig options such as `baseUrl` are unsupported.
- Setting `plugins` replaces the defaults (`eslint`, `typescript`, `unicorn`, `oxc`). Categories: `correctness`, `suspicious`, `pedantic`, `perf`, `style`, `restriction`, `nursery`.
- Check whether native `jsdoc/require-jsdoc` has shipped; where absent, load `eslint-plugin-jsdoc` under a non-reserved `jsPlugins` alias (such as `jsdoc-js`) with `publicOnly: true`.

## oxfmt

- Configure in `.oxfmtrc.json`; `.editorconfig` supplies line endings, indentation, max line length, and final newline.
- `sortPackageJson` defaults on (key order differs from `prettier-plugin-packagejson`); `jsdoc`, `sortImports`, and `sortTailwindcss` default off.
- Run `oxfmt` to write, `--check` to exit `1` when unformatted, and `--list-different` to list files.

## tsrs

- Experimental prerelease-only Rust port of TypeScript 7 (`oxc-project/tsrs`; do not replace a workspace's required type checker with it).
- Flags: `--noEmit`, `--fast` (or `TSRS_FAST=1`), `-p <dir>`; exits `2` on type errors; `--init` and `--showConfig` are unsupported.
- Native prebuilt binaries cover macOS arm64 and Linux x64/arm64 (no Windows or Intel macOS; `TSRS_BINARY` overrides). `@tsrs/wasm` is single-threaded with a 4 GiB ceiling, no watch/LSP, exit `5` on panic, and no automatic fallback from native. Copyable config and `scripts/typecheck.ts` snippets are in [templates.md](templates.md).
