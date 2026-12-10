import { join } from "node:path"

import { $ } from "bun"

const repoRoot = join(import.meta.dir, "..")

/** The tracked list of test files whose result can depend on the host operating system. */
export const OS_SENSITIVE_LIST = join(import.meta.dir, "os-sensitive-tests.txt")

/**
 * Per-file durations that let `--parallel` start the slowest files first; `mise run test:timings`
 * refreshes it.
 */
const TIMINGS = "scripts/test-timings.json"

/** One listed test file; `pattern` limits the run to the tests whose full name matches it. */
export interface OsSensitiveEntry {
  readonly file: string
  readonly pattern?: string
}

/**
 * The entries in the list text: `path` or `path :: pattern` per line, with the path relative to the
 * repository root. Blank lines and lines starting with `#` are skipped.
 */
export const parseOsSensitiveList = (text: string): OsSensitiveEntry[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => {
      const [file = "", ...rest] = line.split(" :: ")
      const pattern = rest.join(" :: ").trim()
      return pattern === "" ? { file: file.trim() } : { file: file.trim(), pattern }
    })

/** Run `bun test` with `args` in the repository root and return its exit code. */
const bunTest = async (args: ReadonlyArray<string>, parallel = false): Promise<number> => {
  const options = parallel ? ["--parallel", `--timings=${TIMINGS}`] : []
  const result = await $`${process.execPath} test --timeout 30000 ${options} ${args}`
    .cwd(repoRoot)
    .nothrow()
  return result.exitCode
}

/**
 * Run the whole files in one `bun test` and each file with a name pattern in its own, so the
 * pattern selects tests in that file only. Bun Shell escapes each path and pattern as one argument,
 * and a `./` prefix on each path makes Bun read it as one file rather than a filter. Every run
 * happens even when an earlier one fails, and the exit code is the first failure.
 */
const main = async (): Promise<number> => {
  const entries = parseOsSensitiveList(await Bun.file(OS_SENSITIVE_LIST).text())
  if (entries.length === 0) {
    console.error(`${OS_SENSITIVE_LIST} lists no test files`)
    return 1
  }
  const whole = entries.filter((entry) => entry.pattern === undefined)
  const codes =
    whole.length === 0
      ? []
      : [
          await bunTest(
            whole.map(({ file }) => `./${file}`),
            true,
          ),
        ]
  for (const { file, pattern } of entries)
    if (pattern !== undefined) codes.push(await bunTest([`./${file}`, "-t", pattern]))
  return codes.find((code) => code !== 0) ?? 0
}

if (import.meta.main) process.exit(await main())
