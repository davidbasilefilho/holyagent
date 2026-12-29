import { existsSync } from "node:fs"
import { join } from "node:path"

import { Effect, Option, Schema } from "effect"

import { type GitError } from "./git.ts"
import { commandsOf, parseMise, tasksRun, type Config } from "./mise-tasks.ts"
import { GENERATED, GraphError, quote, type NewVersion } from "./test-graph.ts"

/** Reads a file as it was before the change; undefined for one that was not there. */
export type Before = (path: string) => Effect.Effect<string | undefined, GitError>

/** What is known of a change from its text, for the files every test runs on. */
export interface SettledChange {
  /** The files that differ only by the version of the product, and what is built from them. */
  readonly copies: ReadonlySet<string>
  /** The version the change sets, when it does. */
  readonly version?: NewVersion
  /** The tasks of `mise.toml` that changed, when nothing else of it did and no test runs in one. */
  readonly tasks?: ReadonlyArray<string>
}

const Versioned = Schema.fromJsonString(
  Schema.StructWithRest(Schema.Struct({ version: Schema.String }), [
    Schema.Record(Schema.String, Schema.Unknown),
  ]),
)
const versionOf = (text: string) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Versioned, { onExcessProperty: "error" })(text))
    ?.version

/**
 * Whether the only lines that differ have the new version for the old one. A lockfile can hold the
 * same number for a dependency, on a line that stays.
 */
const isCopy = (old: string, now: string, from: string, to: string): boolean => {
  const [before, after] = [old.split("\n"), now.split("\n")]
  return (
    before.length === after.length &&
    before.every((line, at) => line === after[at] || line.replaceAll(from, to) === after[at])
  )
}

/** The tasks that decide how the tests run. */
const RUNS_TESTS = /^test(?::|$)/

/** The tasks that differ, or undefined when a tool, a setting or how the tests run does. */
const changedTasks = (old: Config, now: Config): ReadonlyArray<string> | undefined => {
  const { tasks: before = {}, ...others } = old
  const { tasks: after = {}, ...rest } = now
  if (!Bun.deepEquals(others, rest)) return undefined
  const names = Object.keys({ ...before, ...after })
  const changed = new Set(names.filter((name) => !Bun.deepEquals(before[name], after[name])))
  // A task that runs a changed one changes with it.
  for (let size = 0; size !== changed.size;) {
    size = changed.size
    for (const name of names)
      if (tasksRun(commandsOf(after[name] ?? {})).some((task) => changed.has(task)))
        changed.add(name)
  }
  return [...changed].some((name) => RUNS_TESTS.test(name)) ? undefined : [...changed]
}

/**
 * Reads what a change says where the names of its files do not tell enough. The version of the
 * product is in the root `package.json`, and the build copies it to the other manifests, the
 * lockfile and the generated files: a file that is its old text with the new version is such a
 * copy, and when the sources changed in nothing else, so is everything generated from them, which
 * the `static` job builds again and compares.
 */
export const settledChange = (
  root: string,
  changed: ReadonlyArray<string>,
  before: Before,
): Effect.Effect<SettledChange, GraphError | GitError> =>
  Effect.gen(function* () {
    const texts = (path: string) =>
      Effect.all({
        old: before(path),
        now: existsSync(join(root, path))
          ? Effect.tryPromise({
              try: () => Bun.file(join(root, path)).text(),
              catch: () => new GraphError({ detail: `Cannot read ${quote(path)}` }),
            })
          : Effect.succeed(undefined),
      })

    const copies = new Set<string>()
    let version: NewVersion | undefined
    if (changed.includes("package.json")) {
      const { old = "", now = "" } = yield* texts("package.json")
      const [from, to] = [versionOf(old), versionOf(now)]
      if (from !== undefined && to !== undefined && from !== to) {
        version = { from, to }
        yield* Effect.forEach(
          changed,
          (path) =>
            texts(path).pipe(
              Effect.map(({ old, now }) => {
                if (old !== undefined && now !== undefined && isCopy(old, now, from, to))
                  copies.add(path)
              }),
            ),
          { concurrency: 16 },
        )
        if (changed.every((path) => copies.has(path) || GENERATED.test(path)))
          for (const path of changed) copies.add(path)
      }
    }

    const settled: SettledChange = version === undefined ? { copies } : { copies, version }
    if (!changed.includes("mise.toml")) return settled
    const { old, now } = yield* texts("mise.toml")
    if (old === undefined || now === undefined) return settled
    const tasks = yield* Effect.all([parseMise(old), parseMise(now)]).pipe(
      Effect.map(([old, now]) => changedTasks(old, now)),
      // An unreadable file is judged like any other change to it: every test runs.
      Effect.catch(() => Effect.succeed(undefined)),
    )
    return tasks === undefined ? settled : { ...settled, tasks }
  })
