import { join } from "node:path"

import { Effect } from "effect"

import {
  appendOutput,
  bunTest,
  mayReuse,
  modeOf,
  parseRunOptions,
  plan,
  planOptions,
  printable,
  reuseTests,
  type Selection,
} from "./test-impact.ts"

const repoRoot = join(import.meta.dir, "..")

/** The tracked list of test files whose result can depend on the host operating system. */
export const OS_SENSITIVE_LIST = join(import.meta.dir, "os-sensitive-tests.txt")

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

/**
 * The listed entries a run covers: all of them for the full suite, and on a pull request the ones
 * whose file the change can affect ({@link plan}), so a change to an unrelated module skips them.
 */
export const entriesToRun = (
  entries: ReadonlyArray<OsSensitiveEntry>,
  selection: Selection,
): OsSensitiveEntry[] => {
  if (selection.mode !== "impact") return [...entries]
  const chosen = new Set(selection.tests)
  return entries.filter(({ file }) => chosen.has(file))
}

/**
 * Run the whole files in one `bun test` and each file with a name pattern in its own, so the
 * pattern selects tests in that file only. Every run happens even when an earlier one fails, and
 * the exit code is the first failure. `--shard <i>/<n>` runs one part of the list. A pull request
 * run, or `--base <ref>`, runs only the entries the change can affect (`scripts/test-impact.ts`);
 * every other run covers the whole list. `--reuse` repeats saved results where that is allowed.
 * Once everything passed it writes the step output `mode-<i>`, as `scripts/test-impact.ts` does.
 */
const main = async (args: ReadonlyArray<string>): Promise<number> => {
  const options = parseRunOptions(args)
  if (options === undefined) {
    console.error('Expected at most "--base <ref>", "--shard <i>/<n>" and "--reuse"')
    return 2
  }
  const { base, shard, reuse } = options
  const run = planOptions(process.env, base)
  const listed = parseOsSensitiveList(await Bun.file(OS_SENSITIVE_LIST).text())
  if (listed.length === 0) {
    console.error(`${OS_SENSITIVE_LIST} lists no test files`)
    return 1
  }
  const selection = await Effect.runPromise(plan(repoRoot, run))
  const entries = entriesToRun(listed, selection)
  console.log(
    printable(
      selection.mode === "impact"
        ? `Test impact: ${selection.reason}; ${entries.length} of ${listed.length} OS-sensitive entries are affected`
        : `Test impact: running every OS-sensitive file, because ${selection.reason}`,
    ),
  )
  if (entries.length === 0) console.log("No OS-sensitive test file is affected.")
  const reuses = reuse === true && mayReuse(run)
  const mode = modeOf(selection, reuses, repoRoot)
  const whole = entries.filter((entry) => entry.pattern === undefined).map(({ file }) => file)
  const codes: number[] = []
  if (whole.length > 0)
    codes.push(
      reuses
        ? await reuseTests(whole, repoRoot, shard)
        : await bunTest(
            whole.map((file) => `./${file}`),
            true,
            repoRoot,
            shard,
          ),
    )
  // An entry with a pattern is a run of its own, so the shards take turns at them, from the last one.
  const patterned = entries.filter((entry) => entry.pattern !== undefined)
  for (const [at, { file, pattern = "" }] of patterned.entries())
    if (shard === undefined || shard.count - (at % shard.count) === shard.index)
      codes.push(await bunTest([`./${file}`, "-t", pattern], false, repoRoot))
  const code = codes.find((code) => code !== 0) ?? 0
  const output = shard === undefined ? "mode" : `mode-${shard.index}`
  if (code === 0)
    await Effect.runPromise(appendOutput(process.env["GITHUB_OUTPUT"], [`${output}=${mode}`]))
  return code
}

if (import.meta.main) process.exit(await main(Bun.argv.slice(2)))
