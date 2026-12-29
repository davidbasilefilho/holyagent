/**
 * The runtime layer: the only code that must also run on Node and still reaches Bun's own APIs.
 * Each function uses Bun when the process runs on it (the default and fastest path) and Node's own
 * APIs otherwise, with the same results (TOML is read by `smol-toml` on Node, loaded only there).
 * What one runtime has and the other lacks (Bun's scheduler, its FFI) answers as missing on Node.
 * `scripts/node-runtime.test.ts` fails when code that must run on Node uses `Bun`, a `bun` module
 * or Bun's own `import.meta` fields outside this folder; see "Code that runs on Node" in
 * `docs/maintain/development.md`.
 */
export { bunRuntime, isBun, runtimeName, type RuntimeName } from "./bun.ts"
export {
  crc32,
  globMatch,
  globPaths,
  isSemver,
  matchedVersionOrder,
  parseToml,
  resolveModule,
  semverOrder,
  sha256Hex,
  stripAnsi,
  transpileTypeScript,
  transpilesTypeScriptOnly,
} from "./data.ts"
export {
  fileExists,
  fileSize,
  fileStat,
  readByteRange,
  readBytes,
  readJson,
  readStdin,
  readText,
  readTextPrefix,
  removeFile,
  writeFileAt,
} from "./files.ts"
export {
  type CommandResult,
  cronScheduler,
  type CronScheduler,
  importBunFfi,
  isEntry,
  mainScript,
  runCommand,
  type SpawnOptions,
  spawnProcess,
  spawnProcessSync,
  type StdioMode,
  type Subprocess,
  type SyncResult,
  which,
} from "./process.ts"
