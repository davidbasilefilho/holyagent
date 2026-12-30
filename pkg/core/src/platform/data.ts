import { createHash } from "node:crypto"
import { globSync } from "node:fs"
// A namespace import: Bun has no `stripTypeScriptTypes`, and a named import of it would not load.
import * as nodeModule from "node:module"
import { isAbsolute, join, matchesGlob } from "node:path"
import { crc32 as nodeCrc32 } from "node:zlib"

import { parse as smolToml } from "smol-toml"

import { bunRuntime } from "./bun.ts"

/** The SHA-256 digest of a text or bytes, in hex: `Bun.CryptoHasher` on Bun, `node:crypto` on Node. */
export const sha256Hex = (data: string | Uint8Array): string => {
  const bun = bunRuntime()
  return bun === undefined
    ? createHash("sha256").update(data).digest("hex")
    : bun.CryptoHasher.hash("sha256", data, "hex")
}

/** The CRC-32 of bytes, unsigned: `Bun.hash.crc32` on Bun, `zlib.crc32` on Node. */
export const crc32 = (data: Uint8Array): number => {
  const bun = bunRuntime()
  return bun === undefined ? nodeCrc32(data) : bun.hash.crc32(data)
}

// The escape sequences Bun's `stripANSI` removes, which Node's `util.stripVTControlCharacters`
// leaves in part: an operating-system command (`ESC ]`) ends at a bell or a string terminator; a
// device-control, start-of-string, privacy-message or application-command string (`ESC P`, `X`,
// `^`, `_`) ends at a string terminator only; either one that never ends takes the rest of the
// text. A control sequence (`ESC [`) has parameters, intermediates and a final character. Any
// other escape is the escape, its intermediates and one final character. The one-byte forms of
// these (`U+009B`, `U+009D`, `U+0090` and the others) are the same.
const STRING_END = "(?:\\u001b\\\\|\\u009c)"
const ANSI = new RegExp(
  [
    `(?:\\u001b\\]|\\u009d)[\\s\\S]*?(?:\\u0007|${STRING_END}|$)`,
    `(?:\\u001b[PX^_]|[\\u0090\\u0098\\u009e\\u009f])[\\s\\S]*?(?:${STRING_END}|$)`,
    "(?:\\u001b\\[|\\u009b)[0-?]*[ -/]*(?:[@-~]|$)",
    "\\u001b[ -/]*[0-~]?",
  ].join("|"),
  "g",
)

/**
 * A text with its ANSI escape sequences removed: `Bun.stripANSI` on Bun, the same sequences on
 * Node.
 */
export const stripAnsi = (text: string): string => {
  const bun = bunRuntime()
  return bun === undefined ? text.replace(ANSI, "") : bun.stripANSI(text)
}

// `smol-toml` builds its tables without a prototype; Bun's parser gives ordinary objects.
const plain = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(plain)
  if (typeof value !== "object" || value === null) return value
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === null || prototype === Object.prototype
    ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]))
    : value
}

/**
 * A TOML document as plain data: `Bun.TOML.parse` on Bun, the `smol-toml` package on Node. Throws
 * on a document that is not TOML.
 */
export const readToml = (text: string): unknown => {
  const bun = bunRuntime()
  return bun === undefined ? plain(smolToml(text)) : bun.TOML.parse(text)
}

/** {@link readToml} as a promise, which rejects on a document that is not TOML. */
export const parseToml = async (text: string): Promise<unknown> => readToml(text)

// A text with the dot that starts each of its segments swapped for a character no pattern names, so
// that a wildcard may match it: Bun's `*` and `**` match dotfiles, Node's `matchesGlob` does not.
const undotted = (text: string): string => text.replaceAll(/(^|[\\/])\./g, "$1\u0001")

const nodeGlobMatch = (pattern: string, text: string): boolean => {
  // A leading `!` negates the rest, each one again, but `!(` opens an extended glob.
  if (pattern.startsWith("!") && !pattern.startsWith("!("))
    return !nodeGlobMatch(pattern.slice(1), text)
  // Bun matches a name, never a name with a trailing slash that the pattern does not end in.
  if (/[\\/]$/.test(text) && !/(?:[\\/]|\*\*)$/.test(pattern)) return false
  return matchesGlob(text, pattern) || matchesGlob(undotted(text), pattern)
}

/**
 * Whether a whole text matches a glob pattern: `Bun.Glob` on Bun; `path.matchesGlob` on Node, with
 * Bun's differences closed: `*` and `**` match names that start with a dot, a leading `!` negates
 * the pattern, and a text with a trailing slash matches only a pattern that ends in a slash or
 * `**`.
 */
export const globMatch = (pattern: string, text: string): boolean => {
  const bun = bunRuntime()
  return bun === undefined ? nodeGlobMatch(pattern, text) : new bun.Glob(pattern).match(text)
}

// Node's scan lists the folder it starts in for `**`, and the folder before `/**`; Bun's does not.
const nodeGlobPaths = (pattern: string, cwd: string): ReadonlyArray<string> => {
  const base = pattern.endsWith("/**") ? join(cwd, pattern.slice(0, -3)) : cwd
  return globSync(pattern, { cwd })
    .map((path) => (isAbsolute(path) ? path : join(cwd, path)))
    .filter((path) => path !== base && path !== cwd)
}

/**
 * The paths below `cwd` that match a glob pattern, as absolute paths, folders included, and none
 * below a folder whose name starts with a dot: `Bun.Glob` on Bun, `fs.globSync` on Node. A folder
 * that cannot be read is skipped on both runtimes, so one closed folder does not hide the rest: Bun
 * stops its scan there with `EACCES`, and the scan is made again the way Node makes it.
 */
export const globPaths = (pattern: string, cwd: string): ReadonlyArray<string> => {
  const bun = bunRuntime()
  if (bun === undefined) return nodeGlobPaths(pattern, cwd)
  try {
    return [...new bun.Glob(pattern).scanSync({ cwd, absolute: true, onlyFiles: false })]
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== "EACCES" && code !== "EPERM") throw error
    return nodeGlobPaths(pattern, cwd)
  }
}

/** A version that semver can order: three numbers, an optional prerelease and build. */
const SEMVER =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+[0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*)?$/

const NUMERIC = /^\d+$/

const compareIdentifiers = (left: string, right: string): number => {
  const leftNumber = NUMERIC.test(left)
  const rightNumber = NUMERIC.test(right)
  if (leftNumber && rightNumber) return Math.sign(Number(left) - Number(right))
  if (leftNumber) return -1
  if (rightNumber) return 1
  return left < right ? -1 : left > right ? 1 : 0
}

/**
 * Semver precedence of two versions a pattern already matched, on either runtime: the three numbers
 * by value, a release above any of its prereleases, prerelease identifiers one by one (numbers by
 * value and below words). Each match holds the numbers in groups 1 to 3 and the prerelease in 4, so
 * a caller with a pattern of its own keeps it, and a number of any size compares, where
 * `Bun.semver.order` throws above 64 bits.
 */
export const matchedVersionOrder = (a: RegExpExecArray, b: RegExpExecArray): -1 | 0 | 1 => {
  const sign = (value: number) => (value < 0 ? -1 : value > 0 ? 1 : 0)
  for (const at of [1, 2, 3] as const) {
    const order = sign(Number(a[at]) - Number(b[at]))
    if (order !== 0) return order
  }
  const first = a[4]?.split(".")
  const second = b[4]?.split(".")
  if (first === undefined || second === undefined)
    return first === second ? 0 : first === undefined ? 1 : -1
  for (let at = 0; at < Math.min(first.length, second.length); at += 1) {
    const order = sign(compareIdentifiers(first[at] ?? "", second[at] ?? ""))
    if (order !== 0) return order
  }
  return sign(first.length - second.length)
}

const nodeSemverOrder = (left: string, right: string): -1 | 0 | 1 => {
  const a = SEMVER.exec(left.trim())
  const b = SEMVER.exec(right.trim())
  if (a === null || b === null) return a === null ? (b === null ? 0 : -1) : 1
  return matchedVersionOrder(a, b)
}

/**
 * Orders two versions by semver precedence: -1 when `left` is older, 1 when newer, 0 when equal.
 * `Bun.semver.order` on Bun; on Node the same rules, with a text that is not a version below every
 * version.
 */
export const semverOrder = (left: string, right: string): -1 | 0 | 1 => {
  const bun = bunRuntime()
  return bun === undefined ? nodeSemverOrder(left, right) : bun.semver.order(left, right)
}

/** Whether a text is one semver version, as `Bun.semver.satisfies(text, text)` answers on Bun. */
export const isSemver = (text: string): boolean => {
  const bun = bunRuntime()
  return bun === undefined ? SEMVER.test(text.trim()) : bun.semver.satisfies(text, text)
}

/**
 * The file a module specifier names when imported from a folder: `Bun.resolveSync` on Bun, Node's
 * CommonJS resolution from that folder on Node. Throws when nothing resolves.
 */
export const resolveModule = (specifier: string, folder: string): string => {
  const bun = bunRuntime()
  return bun === undefined
    ? nodeModule.createRequire(join(folder, "noop.js")).resolve(specifier)
    : bun.resolveSync(specifier, folder)
}

let transpiler: Bun.Transpiler | undefined

// The installed typings of Node list the `strip` mode only. Node 22.13 to 25 also have `transform`;
// later releases dropped it again, so it is tried once and remembered.
const nodeStrip = nodeModule.stripTypeScriptTypes as unknown as (
  code: string,
  options?: { readonly mode: "transform" | "strip" },
) => string
let nodeTransforms: boolean | undefined

const nodeTranspile = (code: string): string => {
  if (nodeTransforms !== false) {
    try {
      const out = nodeStrip(code, { mode: "transform" })
      nodeTransforms = true
      return out
    } catch (error) {
      if ((error as { code?: string }).code !== "ERR_INVALID_ARG_VALUE") throw error
      nodeTransforms = false
    }
  }
  return nodeStrip(code)
}

/**
 * Whether TypeScript-only constructs (enums, parameter properties, namespaces) compile on this
 * runtime: always on Bun, and on Node only where `module.stripTypeScriptTypes` still offers
 * transform mode (22.13 to 25); elsewhere Node strips types and refuses those constructs.
 */
export const transpilesTypeScriptOnly = (): boolean => {
  if (bunRuntime() !== undefined) return true
  if (nodeTransforms === undefined) {
    try {
      nodeTranspile("enum E { A }\n")
    } catch {
      nodeTransforms = false
    }
  }
  return nodeTransforms === true
}

/**
 * TypeScript as JavaScript: Bun's transpiler on Bun, which removes types and compiles what only
 * TypeScript has (enums, parameter properties, namespaces); `module.stripTypeScriptTypes` on Node,
 * in transform mode where the Node has it (22.13 to 25), which compiles the same, else in strip
 * mode, which refuses those constructs (see {@link transpilesTypeScriptOnly}). Throws on code
 * TypeScript's grammar rejects.
 */
export const transpileTypeScript = (code: string): string => {
  const bun = bunRuntime()
  if (bun === undefined) return nodeTranspile(code)
  transpiler ??= new bun.Transpiler({ loader: "ts" })
  return transpiler.transformSync(code)
}
