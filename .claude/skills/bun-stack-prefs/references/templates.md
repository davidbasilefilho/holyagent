# Templates

## .oxlintrc.json

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["eslint", "typescript", "unicorn", "oxc", "import", "jsdoc", "promise"],
  "jsPlugins": [{ "name": "jsdoc-js", "specifier": "eslint-plugin-jsdoc" }],
  "categories": { "correctness": "error", "suspicious": "warn" },
  "options": { "typeAware": true, "typeCheck": true },
  "rules": {
    "jsdoc-js/require-jsdoc": ["error", { "publicOnly": true }],
    "jsdoc/check-tag-names": "error",
    "jsdoc/empty-tags": "error",
    "jsdoc/require-param": "error",
    "jsdoc/require-returns": "error"
  },
  "ignorePatterns": ["dist"]
}
```

## .oxfmtrc.json

```json
{
  "$schema": "./node_modules/oxfmt/configuration_schema.json",
  "bracketSameLine": true,
  "jsdoc": true,
  "sortImports": true,
  "sortPackageJson": true,
  "sortTailwindcss": true
}
```

## scripts/typecheck.ts

```ts
// Runs tsrs natively where a prebuilt binary exists, and the wasm build elsewhere.
const NATIVE = new Set(["darwin-arm64", "linux-x64", "linux-arm64"]);
const native = NATIVE.has(`${process.platform}-${process.arch}`);
const cmd = native
  ? ["bunx", "tsrs", "--noEmit", "--fast", ...Bun.argv.slice(2)]
  : ["bunx", "@tsrs/wasm", "--noEmit", "-p", ".", ...Bun.argv.slice(2)];
const { exited } = Bun.spawn(cmd, { stdio: ["inherit", "inherit", "inherit"] });
process.exit(await exited);
```

## package.json scripts

```json
{
  "scripts": {
    "build": "bun build ./src/index.ts --outdir dist",
    "check": "bun run --parallel lint format:check typecheck test",
    "dev": "bun --watch run src/index.ts",
    "format": "oxfmt",
    "format:check": "oxfmt --check",
    "lint": "oxlint",
    "lint:fix": "oxlint --fix",
    "start": "bun run src/index.ts",
    "test": "bun test",
    "typecheck": "bun scripts/typecheck.ts",
    "verify": "bun run --sequential format lint test",
    "version:sync": "bun scripts/sync-version.ts"
  }
}
```
