import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

/**
 * Scans of source text for two habits the code rules ask for: a decode that names its policy for
 * excess properties, and a test that binds no fixed port. Both read text and no types, so they miss
 * a decode that is hidden behind a helper, and `source-policy.test.ts` lists what each flags today.
 * A third check, of who may start a process directly, asks the linter instead.
 */

/** A call of one of the decoders of Effect Schema, as `Schema.` followed by its name. */
const DECODE_CALL = /\bSchema\.decode(?:Unknown)?(?:Sync|Effect|Option|Exit|Promise|Result)?\(/g

/** A fixed port: `port: 3000` or `listen(3000)`, where `0` asks the system for a free one. */
const FIXED_PORT = /\bport:\s*(?!0\b)\d+|\blisten\(\s*(?!0\b)\d+/g

/** The index after the string or template literal that opens at `at`. */
const afterString = (source: string, at: number): number => {
  const quote = source[at]
  let index = at + 1
  while (index < source.length && source[index] !== quote) index += source[index] === "\\" ? 2 : 1
  return index + 1
}

/**
 * The index of the parenthesis that closes the one at `open`, or -1; strings and comments are
 * skipped.
 */
const closing = (source: string, open: number): number => {
  let depth = 0
  let index = open
  while (index < source.length) {
    const char = source[index]
    if (char === "/" && source[index + 1] === "/") {
      const end = source.indexOf("\n", index)
      if (end === -1) return -1
      index = end
    } else if (char === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2)
      if (end === -1) return -1
      index = end + 2
    } else if (char === '"' || char === "'" || char === "`") index = afterString(source, index)
    else {
      if (char === "(") depth++
      else if (char === ")" && --depth === 0) return index
      index++
    }
  }
  return -1
}

/** The 1-based line of `index` in `source`. */
const lineOf = (source: string, index: number): number => source.slice(0, index).split("\n").length

/**
 * The lines of `source` where a Schema decode names no `onExcessProperty`, neither in its own
 * arguments, nor in the arguments of the call it returns, nor in an options constant of the file
 * that the call passes. `"ignore"` counts as a choice: what the rule asks for is that the decode
 * says whether a field it does not know is an error.
 *
 * @example
 *   decodesWithoutExcessPolicy(text) // [12, 40]: the decodes at lines 12 and 40 name no policy
 */
export const decodesWithoutExcessPolicy = (source: string): ReadonlyArray<number> =>
  [...source.matchAll(DECODE_CALL)].flatMap((match) => {
    const open = match.index + match[0].length - 1
    const end = closing(source, open)
    if (end === -1) return []
    const returned = /^\s*\(/.exec(source.slice(end + 1))
    const returnedEnd = returned === null ? -1 : closing(source, end + returned[0].length)
    const text = source.slice(open, Math.max(end, returnedEnd) + 1)
    if (text.includes("onExcessProperty")) return []
    const options = [...text.matchAll(/,\s*([A-Za-z_]\w*)\s*,?\s*\)/g)].map(([, name]) => name)
    const named = options.some((name) =>
      new RegExp(`\\b${name}\\b[^=\\n]*=\\s*\\{[^}]*onExcessProperty`).test(source),
    )
    return named ? [] : [lineOf(source, match.index)]
  })

/** The lines of `source` that bind a fixed port, `port: 3000` or `listen(3000)`; port 0 passes. */
export const fixedPortLines = (source: string): ReadonlyArray<number> =>
  [...source.matchAll(FIXED_PORT)].map((match) => lineOf(source, match.index))

/** The rules of `.oxlintrc.json` that ban starting a process outside `spawnProcess`. */
const DIRECT_SPAWN_RULES = [
  "no-restricted-imports",
  "no-restricted-modules",
  "no-restricted-properties",
] as const

/** The part of `.oxlintrc.json` that decides who may start a process directly. */
export interface DirectSpawnConfig {
  /** The rules that ban it, as the repository sets them for every file. */
  readonly rules: Readonly<Record<string, unknown>>
  /** The files the override of the ban lists: the ones allowed to start a process directly. */
  readonly allowed: ReadonlyArray<string>
}

/**
 * Reads from the text of `.oxlintrc.json` the rules that ban a direct start of a process and the
 * files its override frees from them.
 *
 * @example
 *   directSpawnConfig(text).allowed // ["packages/core/src/platform/process.ts", ...]
 */
export const directSpawnConfig = (text: string): DirectSpawnConfig => {
  const config = JSON.parse(text) as {
    rules?: Record<string, unknown>
    overrides?: Array<{ files?: Array<string>; rules?: Record<string, unknown> }>
  }
  const rules = Object.fromEntries(
    DIRECT_SPAWN_RULES.map((name) => [name, config.rules?.[name]] as const),
  )
  const freed = (config.overrides ?? []).filter(({ rules: set }) =>
    DIRECT_SPAWN_RULES.every((name) => set?.[name] === "off"),
  )
  return { rules, allowed: freed.flatMap(({ files }) => files ?? []) }
}

/**
 * How many times each of `files` (relative to `root`) starts a process directly, as `bun lint`
 * finds them with only the ban rules of `config` and no exception: an import or `require` of
 * `child_process`, an import of `spawn` or `spawnSync` from `bun`, and a use of `Bun.spawn` or
 * `Bun.spawnSync`, by scope, so a comment, a string or a type that names one is not a use. A use
 * the linter reports twice at one position counts once. Files with none are left out.
 */
export const directSpawns = async (
  root: string,
  files: ReadonlyArray<string>,
  config: DirectSpawnConfig,
): Promise<Record<string, number>> => {
  const scratch = await mkdtemp(join(tmpdir(), "direct-spawns-"))
  try {
    const path = join(scratch, "oxlintrc.json")
    await writeFile(path, JSON.stringify({ plugins: ["eslint"], rules: config.rules }))
    const linted =
      await $`${process.execPath} lint --no-script -c ${path} --no-ignore --format unix ${files}`
        .cwd(root)
        .quiet()
        .nothrow()
    const counts: Record<string, number> = {}
    for (const line of new Set(linted.stdout.toString().split("\n"))) {
      const match = /^([^:\s][^:]*):\d+:\d+: .*\(no-restricted-[a-z]+\)\]$/.exec(line)
      if (match?.[1] !== undefined) counts[match[1]] = (counts[match[1]] ?? 0) + 1
    }
    if (linted.exitCode !== 0 && Object.keys(counts).length === 0)
      throw new Error(`bun lint failed: ${linted.stderr.toString()}${linted.stdout.toString()}`)
    return counts
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}
