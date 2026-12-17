import { createHash } from "node:crypto"
import { globSync } from "node:fs"
// A namespace import: Bun has no `stripTypeScriptTypes`, and a named import of it would not load.
import * as nodeModule from "node:module"
import { isAbsolute, join, matchesGlob } from "node:path"
import { stripVTControlCharacters } from "node:util"
import { crc32 as nodeCrc32 } from "node:zlib"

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

/** A text with its ANSI escape sequences removed: `Bun.stripANSI` on Bun, Node's `util` on Node. */
export const stripAnsi = (text: string): string => {
  const bun = bunRuntime()
  return bun === undefined ? stripVTControlCharacters(text) : bun.stripANSI(text)
}

/**
 * A TOML document as plain data: `Bun.TOML.parse` on Bun. Node has no TOML parser and the runtime
 * declares none yet, so on Node this throws, and a caller fails as it does for an unreadable file.
 */
export const parseToml = (text: string): unknown => {
  const bun = bunRuntime()
  if (bun === undefined) throw new Error("reading TOML needs Bun")
  return bun.TOML.parse(text)
}

/** Whether a whole text matches a glob pattern: `Bun.Glob` on Bun, `path.matchesGlob` on Node. */
export const globMatch = (pattern: string, text: string): boolean => {
  const bun = bunRuntime()
  return bun === undefined ? matchesGlob(text, pattern) : new bun.Glob(pattern).match(text)
}

/**
 * The paths below `cwd` that match a glob pattern, as absolute paths, folders included, and none
 * below a folder whose name starts with a dot: `Bun.Glob` on Bun, `fs.globSync` on Node. A folder
 * that cannot be read throws.
 */
export const globPaths = (pattern: string, cwd: string): ReadonlyArray<string> => {
  const bun = bunRuntime()
  if (bun !== undefined)
    return [...new bun.Glob(pattern).scanSync({ cwd, absolute: true, onlyFiles: false })]
  return globSync(pattern, { cwd }).map((path) => (isAbsolute(path) ? path : join(cwd, path)))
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
 * Semver precedence on Node: the three numbers by value, a release above any of its prereleases,
 * prerelease identifiers one by one (numbers by value and below words), build metadata ignored.
 */
const nodeSemverOrder = (left: string, right: string): -1 | 0 | 1 => {
  const a = SEMVER.exec(left.trim())
  const b = SEMVER.exec(right.trim())
  if (a === null || b === null) return a === null ? (b === null ? 0 : -1) : 1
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

/**
 * TypeScript as JavaScript: Bun's transpiler on Bun, which removes types and compiles what only
 * TypeScript has (enums, parameter properties); `module.stripTypeScriptTypes` on Node, which only
 * removes types, so code with an enum or a parameter property throws there. Throws on code
 * TypeScript's grammar rejects.
 */
export const transpileTypeScript = (code: string): string => {
  const bun = bunRuntime()
  if (bun === undefined) return nodeModule.stripTypeScriptTypes(code)
  transpiler ??= new bun.Transpiler({ loader: "ts" })
  return transpiler.transformSync(code)
}
