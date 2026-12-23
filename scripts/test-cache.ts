import { existsSync } from "node:fs"
import { join } from "node:path"

import { $ } from "bun"

/**
 * Where Vite+ keeps the results it can give again. The `tests` and `windows-tests` jobs of
 * `.github/workflows/validation.yml` save and restore this folder.
 */
export const RESULTS = "node_modules/.vite/task-cache"

/** Whether an earlier run left results in `root`, so a run now may repeat some of them. */
export const hasResults = (root: string): boolean => existsSync(join(root, RESULTS))

/**
 * One of `count` parts of the files, counted from 1, that take about as long as each other. Every
 * file goes, slowest first, to the part with the least work so far; one with no recorded duration
 * counts as a second.
 *
 * @example
 *   partOf(["a", "b", "c"], { index: 1, count: 2 }, { a: 900, b: 500, c: 300 }) // ["a"]
 */
export const partOf = (
  files: ReadonlyArray<string>,
  { index, count }: { readonly index: number; readonly count: number },
  durations: Readonly<Record<string, number>>,
): ReadonlyArray<string> => {
  const time = (file: string) => durations[file] ?? 1000
  const parts = Array.from({ length: count }, () => ({ work: 0, files: [] as string[] }))
  for (const file of files.toSorted((a, b) => time(b) - time(a) || a.localeCompare(b))) {
    const lightest = parts.reduce((least, part) => (part.work < least.work ? part : least))
    lightest.work += time(file)
    lightest.files.push(file)
  }
  return parts[index - 1]?.files ?? []
}

/**
 * Runs each test file as a task of Vite+ and returns the exit code of the run. A file whose test
 * and everything it read are unchanged since it last passed is not run: its saved output is printed
 * again. A test sees only the common environment variables (`PATH`, `HOME`, `CI`), so it cannot
 * depend on one that the saved result does not know about. A failure is never saved.
 */
export const cachedTest = async (files: ReadonlyArray<string>, root: string): Promise<number> => {
  const vp = join(root, "node_modules/vite-plus/bin/vp")
  const result = await $`${process.execPath} ${vp} run --no-bail --log grouped tests`
    .cwd(root)
    .env({ ...process.env, HOLYAGENT_TEST_FILES: files.join("\n") })
    .nothrow()
  return result.exitCode
}
