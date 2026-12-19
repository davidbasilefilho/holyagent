import { chmod, mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import {
  DIST_DIRECTORY,
  type GeneratedFile,
  jsonText,
  PLUGIN_NAME,
} from "../../packages/integrations/claude/src/files.ts"
import { hashDirectory } from "../benchmark/assets.ts"
import { ArmFailed } from "./errors.ts"
import { type Filter, FILTERS } from "./schema.ts"
import { sizeOf } from "./size.ts"

/** A file of an arm: its path below the plugin folder, its text and whether the plugin runs it. */
export type ArmFile = Pick<GeneratedFile, "path" | "content" | "executable">

/** An arm to build: a name, the filter and the git ref whose committed plugin it filters. */
export interface ArmSpec {
  readonly name: string
  readonly filter: Filter
  readonly ref: string
}

/** An arm as built: its spec, the commit the ref resolved to, its folder, hash and words. */
export interface BuiltArm extends ArmSpec {
  readonly commit: string
  readonly directory: string
  readonly hash: string
  readonly words: number
  /** The words of each instruction file, for the per-file size measure. */
  readonly files: ReadonlyArray<{ readonly path: string; readonly words: number }>
}

/**
 * The three arms of the first stage, one ref with three filters, named by their filter: `full`,
 * `domain-only` and `minimal`.
 */
export const stageOneArms = (ref: string): ReadonlyArray<ArmSpec> =>
  FILTERS.map((filter) => ({ name: filter, filter, ref }))

/**
 * Parses `<name>=<filter>:<ref>` (for example `after=full:HEAD`), the form of `--arm`. A git ref
 * holds no `:`, so the first one ends the filter.
 */
export const parseArm = (text: string): Effect.Effect<ArmSpec, ArmFailed> => {
  const match = /^([A-Za-z0-9][A-Za-z0-9._-]{0,63})=([a-z-]+):(.+)$/.exec(text)
  const filter = FILTERS.find((candidate) => candidate === match?.[2])
  return match === null || filter === undefined
    ? Effect.fail(
        new ArmFailed({
          detail: `--arm ${text} is not <name>=<filter>:<ref>, with a filter of ${FILTERS.join(", ")}`,
        }),
      )
    : Effect.succeed({ name: match[1] ?? "", filter, ref: match[3] ?? "" })
}

const MINIMAL_MANIFEST = jsonText({
  name: "minimal",
  version: "0.0.0",
  description:
    "An empty plugin: it adds no agents, skills or hooks, so a session loads no instructions.",
})

const DOMAIN_MANIFEST = jsonText({
  name: "holyagent-domain",
  version: "0.0.0",
  description:
    "The standalone category skills of HolyAgent and nothing else: no agents, hooks or CLI.",
})

const MANIFEST = ".claude-plugin/plugin.json"

/**
 * One arm's files from the generated plugin files (`generate()`'s list, or the same files read from
 * a commit): `full` is the root plugin, as generated; `domain-only` is the skills of every
 * standalone category plugin, side by side in one plugin with a manifest of its own and no agents,
 * hooks, settings or scripts; `minimal` is a manifest and nothing else. A category plugin is every
 * folder below the dist folder but the root plugin's.
 */
export const buildArm = (
  generated: ReadonlyArray<ArmFile>,
  filter: Filter,
): Effect.Effect<ReadonlyArray<ArmFile>, ArmFailed> => {
  if (filter === "minimal") return Effect.succeed([{ path: MANIFEST, content: MINIMAL_MANIFEST }])
  const root = `${DIST_DIRECTORY}/${PLUGIN_NAME}/`
  if (filter === "full") {
    const files = generated
      .filter((file) => file.path.startsWith(root))
      .map((file) => ({ ...file, path: file.path.slice(root.length) }))
    return files.length === 0
      ? Effect.fail(new ArmFailed({ detail: `the generated files hold no ${root}` }))
      : Effect.succeed(files)
  }
  const skills: Array<ArmFile> = []
  for (const file of generated) {
    if (!file.path.startsWith(`${DIST_DIRECTORY}/`) || file.path.startsWith(root)) continue
    const inside = file.path
      .slice(DIST_DIRECTORY.length + 1)
      .split("/")
      .slice(1)
      .join("/")
    if (inside.startsWith("skills/")) skills.push({ ...file, path: inside })
  }
  const paths = skills.map((file) => file.path)
  const twice = paths.find((path, index) => paths.indexOf(path) !== index)
  if (twice !== undefined)
    return Effect.fail(new ArmFailed({ detail: `two category plugins both ship ${twice}` }))
  if (skills.length === 0)
    return Effect.fail(new ArmFailed({ detail: `the generated files hold no category skills` }))
  return Effect.succeed([
    { path: MANIFEST, content: DOMAIN_MANIFEST },
    ...skills.toSorted((a, b) => (a.path < b.path ? -1 : 1)),
  ])
}

const failed = (detail: string) => (cause: unknown) =>
  new ArmFailed({ detail: `${detail}: ${cause instanceof Error ? cause.message : String(cause)}` })

/**
 * The commit a ref names in the repository at `repository`; fails when it names none.
 *
 * @example
 *   resolveCommit("/path/to/repo", "main~3") // Effect<"3296fb4d…">
 */
export const resolveCommit = (repository: string, ref: string) =>
  Effect.tryPromise({
    try: async () =>
      (await $`git -C ${repository} rev-parse --verify ${`${ref}^{commit}`}`.quiet().text()).trim(),
    catch: () => new ArmFailed({ detail: `${ref} is not a commit of ${repository}` }),
  })

/**
 * The built plugins as `commit` committed them, in the shape of `generate()`'s file list: `git
 * archive` of the dist folder, read from a scratch folder that is removed afterwards. The working
 * tree is never read, so an arm is what the ref names and not what happens to be checked out. The
 * pre-commit hook and CI keep the committed dist equal to `generate()`.
 */
export const committedPlugins = (repository: string, commit: string) =>
  Effect.tryPromise({
    try: async () => {
      const scratch = await mkdtemp(join(tmpdir(), "ablation-archive-"))
      try {
        const archive =
          await $`git -C ${repository} archive --format=tar ${commit} ${DIST_DIRECTORY}`
            .quiet()
            .arrayBuffer()
        const result = await $`tar -x -C ${scratch} < ${new Response(archive)}`.quiet().nothrow()
        if (result.exitCode !== 0) throw new Error(result.stderr.toString())
        const base = join(scratch, DIST_DIRECTORY)
        const found = await readdir(base, { recursive: true, withFileTypes: true })
        const files: Array<GeneratedFile> = []
        for (const entry of found.filter((item) => item.isFile())) {
          const path = join(entry.parentPath, entry.name)
          const mode = (await stat(path)).mode
          files.push({
            path: `${DIST_DIRECTORY}/${relative(base, path).replaceAll("\\", "/")}`,
            content: await Bun.file(path).text(),
            ...((mode & 0o111) === 0 ? {} : { executable: true as const }),
          })
        }
        return files.toSorted((a, b) => (a.path < b.path ? -1 : 1))
      } finally {
        await rm(scratch, { recursive: true, force: true })
      }
    },
    catch: failed(`commit ${commit} does not commit the plugins at ${DIST_DIRECTORY}`),
  })

/** Writes an arm's files below `directory`, which must not exist yet. */
export const writeArm = (directory: string, files: ReadonlyArray<ArmFile>) =>
  Effect.tryPromise({
    try: async () => {
      if (await Bun.file(join(directory, MANIFEST)).exists())
        throw new Error("the folder already holds an arm; an arm is never rebuilt in place")
      for (const file of files) {
        const target = join(directory, file.path)
        await mkdir(dirname(target), { recursive: true })
        await Bun.write(target, file.content)
        if (file.executable) await chmod(target, 0o755)
      }
    },
    catch: failed(`cannot write the arm to ${directory}`),
  })

/** Whether `path` lies inside `parent`. */
const inside = (parent: string, path: string) => {
  const from = relative(resolve(parent), resolve(path))
  return from === "" || (!from.startsWith("..") && !isAbsolute(from))
}

/**
 * Builds each arm below `out`, a folder outside the repository, one folder per arm named by the
 * arm, and returns what each holds. Arms of one commit share one read of its plugins. The
 * repository's own dist folder is never touched, and an arm folder that exists is refused.
 */
export const buildArms = (repository: string, specs: ReadonlyArray<ArmSpec>, out: string) =>
  Effect.gen(function* () {
    if (inside(repository, out))
      return yield* new ArmFailed({
        detail: `${out} is inside the repository: build the arms in a folder outside it`,
      })
    const plugins = new Map<string, ReadonlyArray<GeneratedFile>>()
    const built: Array<BuiltArm> = []
    for (const spec of specs) {
      const commit = yield* resolveCommit(repository, spec.ref)
      const generated = plugins.get(commit) ?? (yield* committedPlugins(repository, commit))
      plugins.set(commit, generated)
      const files = yield* buildArm(generated, spec.filter)
      const directory = join(out, spec.name)
      yield* writeArm(directory, files)
      const hash = yield* hashDirectory(directory).pipe(
        Effect.mapError((error) => new ArmFailed({ detail: error.message })),
      )
      const size = sizeOf(files)
      built.push({ ...spec, commit, directory, hash, words: size.words, files: size.files })
    }
    return built
  })
