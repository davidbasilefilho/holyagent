import { existsSync } from "node:fs"
import { mkdir, realpath, rm, stat } from "node:fs/promises"
import { join, relative } from "node:path"

import { $ } from "bun"

import { usedBy, type Graph } from "./test-graph.ts"

/**
 * Where Vite+ keeps the results it can give again. The jobs `tests` and `macos-tests` of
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

/** The files that decide what every test runs on. */
const SETUP = [
  "bun.lock",
  "bunfig.toml",
  "mise.lock",
  "mise.toml",
  "package.json",
  "tsconfig.json",
  "vite.config.ts",
  "scripts/test-setup.ts",
]

/**
 * A digest for each test file of the files it uses and of those every test runs on. A test that can
 * read any file has none.
 */
export const digestsOf = async (
  files: ReadonlyArray<string>,
  root: string,
  graph: Graph,
): Promise<ReadonlyMap<string, string>> => {
  const hashes = new Map<string, Promise<string>>()
  const hashOf = (path: string) => {
    const known = hashes.get(path)
    if (known !== undefined) return known
    const hash = Bun.file(join(root, path))
      .bytes()
      .then((bytes) => new Bun.CryptoHasher("sha256").update(bytes).digest("hex"))
    hashes.set(path, hash)
    return hash
  }
  /** The path itself, or for a link to a folder the files of the repository in that folder. */
  const filesAt = async (path: string): Promise<ReadonlyArray<string>> => {
    const place = join(root, path)
    if (!(await stat(place)).isDirectory()) return [path]
    const folder = relative(await realpath(root), await realpath(place))
    return [...graph.files].filter((file) => file.startsWith(`${folder}/`))
  }
  const setup = SETUP.filter((path) => graph.files.has(path))
  const digest = async (file: string) => {
    const reached = await Promise.all([...usedBy(graph, file), ...setup].map(filesAt))
    const used = [...new Set(reached.flat())].toSorted()
    const lines = await Promise.all(used.map(async (path) => `${path} ${await hashOf(path)}`))
    return new Bun.CryptoHasher("sha256").update([file, ...lines].join("\n")).digest("hex")
  }
  return new Map(
    await Promise.all(
      files
        .filter((file) => !graph.scanning.has(file))
        .map(async (file) => [file, await digest(file)] as const),
    ),
  )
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

/** The files that a report of `bun test` in the JUnit format has without a failure. */
const passedFiles = (report: string): ReadonlySet<string> => {
  const suites = [...report.matchAll(/<testsuite [^>]*?file="([^"]*)"[^>]*? failures="(\d+)"/g)]
  const failed = new Set(suites.filter(([, , count]) => count !== "0").map(([, file]) => file))
  return new Set(suites.flatMap(([, file = ""]) => (failed.has(file) ? [] : [file])))
}

/**
 * Runs the test files that did not pass before with the same digest, all in one `run` of `bun
 * test`, and returns its exit code. It stands in for {@link cachedTest} on macOS, where no program
 * can watch what those of the system read, such as the shell and Git.
 */
export const digestedTest = async (
  files: ReadonlyArray<string>,
  root: string,
  digests: ReadonlyMap<string, string>,
  run: (args: ReadonlyArray<string>) => Promise<number>,
): Promise<number> => {
  const folder = join(root, RESULTS, "digests")
  const recordOf = (file: string) => {
    const digest = digests.get(file)
    return digest === undefined ? undefined : join(folder, digest)
  }
  const pending = files.filter((file) => {
    const record = recordOf(file)
    return record === undefined || !existsSync(record)
  })
  console.log(
    `${files.length - pending.length} of ${files.length} test files passed before with the same files`,
  )
  if (pending.length === 0) return 0
  const report = join(folder, "report.xml")
  await mkdir(folder, { recursive: true })
  await rm(report, { force: true })
  const code = await run([
    "--reporter=junit",
    `--reporter-outfile=${report}`,
    ...pending.map((file) => `./${file}`),
  ])
  const passed = existsSync(report) ? passedFiles(await Bun.file(report).text()) : new Set<string>()
  for (const file of pending) {
    const record = recordOf(file)
    if (record !== undefined && passed.has(file)) await Bun.write(record, `${file}\n`)
  }
  return code
}
