import { lstat, realpath, rm, rmdir } from "node:fs/promises"
import { basename, dirname, isAbsolute, join, relative } from "node:path"

import { Effect } from "effect"

import { renderSkill, type SkillFileState, skillFileState } from "../domain/hillclimb-skill.ts"
import { type Hillclimb, HillclimbSkillRefused, skillName } from "../domain/hillclimb.ts"
import type { AgentHost } from "../domain/host.ts"
import { StateIo } from "./errors.ts"
import { commitFile, hasCode, io, readText } from "./files.ts"
import { type Environment, excludeGenerated } from "./tree.ts"

// A saved hillclimb is the source; its skill is generated into the work tree for each harness that
// reads one: Claude Code reads `.claude/skills/`, and Pi and Codex read `.agents/skills/`. The files
// are kept out of git through the clone's exclude file in every state mode, because the record is
// what travels and a skill must exist here only when this clone approved the record.

/** The harness folders a skill is generated into. */
export const SKILL_TARGETS = [
  { harness: "claude", folder: ".claude/skills" },
  { harness: "agents", folder: ".agents/skills" },
] as const

/** A folder a skill is generated into: `claude` for Claude Code, `agents` for the others. */
export type SkillHarness = (typeof SKILL_TARGETS)[number]["harness"]

/** The comment line above the patterns holyagent adds to the clone's exclude file. */
const EXCLUDE_MARK = "# added by holyagent (generated hillclimb skills)"

/** The exclude patterns of the generated skills, rooted at the work tree. */
const EXCLUDE_ENTRIES = SKILL_TARGETS.map(({ folder }) => `/${folder}/${skillName("*")}/`)

/** The harness whose folder a host reads: Claude Code its own, the others the shared one. */
export const harnessOf = (host: AgentHost): SkillHarness =>
  host === "claude" ? "claude" : "agents"

/**
 * The state of a skill file on disk: `missing` when there is none, or `outside` when its real path
 * is not under the repository, which is never read, written or removed.
 */
export type SkillStatus = SkillFileState | "missing" | "outside"

/** One generated skill file of a hillclimb. */
export interface SkillFile {
  readonly harness: SkillHarness
  /** The path from the work tree, `/`-separated. */
  readonly path: string
  readonly status: SkillStatus
}

const pathOf = (folder: string, name: string) => `${folder}/${skillName(name)}/SKILL.md`

/**
 * The real path of `path`: every link in it followed, and for the part that does not exist yet the
 * real path of the nearest folder that does, with the missing names appended. A link that points
 * nowhere cannot be followed, so its target cannot be vouched for: it resolves to undefined, which
 * {@link inside} refuses.
 */
const realPathOf = (path: string): Effect.Effect<string | undefined, StateIo> =>
  io(path, () => realpath(path)).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT") || hasCode(error.cause, "ENOTDIR"),
      () =>
        io(path, () => lstat(path)).pipe(
          // Something is there but realpath cannot follow it: a link to nowhere.
          Effect.as(undefined),
          Effect.catchIf(
            (error) => hasCode(error.cause, "ENOENT") || hasCode(error.cause, "ENOTDIR"),
            () => {
              const parent = dirname(path)
              return parent === path
                ? Effect.succeed(path)
                : realPathOf(parent).pipe(
                    Effect.map((real) =>
                      real === undefined ? undefined : join(real, basename(path)),
                    ),
                  )
            },
          ),
        ),
    ),
  )

/** Whether `real` lies strictly under `base`. */
const under = (base: string, real: string | undefined): boolean => {
  if (real === undefined) return false
  const path = relative(base, real)
  return path !== "" && !path.startsWith("..") && !isAbsolute(path)
}

/**
 * Whether the skill file at `path` stays inside one of the repository's skill folders once every
 * link is followed. A link between them (this repository's own `.agents/skills` points at
 * `.claude/skills`) is fine; one that leaves them, in the skills folder, the skill's folder or the
 * file, is not, even to another folder of the repository: a repository, or a state branch fetched
 * into it, can commit such a link, and a write would follow it and leave an untracked SKILL.md
 * where a later `git add -A` commits it.
 */
const staysInside = (root: string, path: string) =>
  Effect.gen(function* () {
    const realRoot = yield* io(root, () => realpath(root))
    const real = yield* realPathOf(join(root, path))
    return SKILL_TARGETS.some(({ folder }) => under(join(realRoot, folder), real))
  })

const fileOf = (harness: SkillHarness, path: string, status: SkillStatus): SkillFile => ({
  harness,
  path,
  status,
})

/**
 * Reads where each skill of a hillclimb stands in the work tree, judged against what its record
 * renders now. A path that leads out of the repository through a link is `outside` and is not
 * read.
 */
export const skillFiles = (root: string, record: Hillclimb) =>
  Effect.forEach(SKILL_TARGETS, ({ harness, folder }) =>
    Effect.gen(function* () {
      const path = pathOf(folder, record.name)
      if (!(yield* staysInside(root, path))) return fileOf(harness, path, "outside")
      const text = yield* readText(join(root, path))
      return fileOf(
        harness,
        path,
        text === undefined ? "missing" : skillFileState(text, renderSkill(record)),
      )
    }),
  )

/**
 * Fails when writing the skills of a hillclimb would overwrite a file it must not: a skill
 * HolyAgent did not generate, or a generated one edited by hand (unless `force`, which replaces the
 * latter). A path that leads out of the repository through a link fails as a StateIo, and `force`
 * does not allow it.
 */
export const requireWritable = (files: ReadonlyArray<SkillFile>, force: boolean) => {
  const outside = files.find((file) => file.status === "outside")
  if (outside !== undefined)
    return Effect.fail(
      new StateIo({
        path: outside.path,
        cause:
          "the skill path leads out of the repository through a link, so nothing is written there; move the link aside",
      }),
    )
  const blocked = files.find(
    (file) => file.status === "foreign" || (file.status === "edited" && !force),
  )
  return blocked === undefined
    ? Effect.void
    : Effect.fail(
        new HillclimbSkillRefused({
          path: blocked.path,
          reason: blocked.status === "foreign" ? "foreign" : "edited",
        }),
      )
}

/** What generating the skills of a hillclimb did. */
export interface Materialized {
  readonly files: ReadonlyArray<SkillFile & { readonly written: boolean }>
  /** True when a skill file was written, so a running Pi session needs a reload to list it. */
  readonly changed: boolean
}

/**
 * Generates the skills of a hillclimb into the work tree `root`: the exclude patterns first, so no
 * generated file is ever seen by `git add`, then each skill that is missing, outdated or (with
 * `force`) hand-edited. A skill that is current is left as it is. Refuses before writing anything
 * (see {@link requireWritable}).
 */
export const materializeSkills = (
  root: string,
  env: Environment,
  record: Hillclimb,
  force: boolean,
) =>
  Effect.gen(function* () {
    const before = yield* skillFiles(root, record)
    yield* requireWritable(before, force)
    yield* excludeGenerated(root, env, EXCLUDE_MARK, EXCLUDE_ENTRIES)
    const text = renderSkill(record)
    const files = yield* Effect.forEach(before, (file) =>
      file.status === "current"
        ? Effect.succeed({ ...file, written: false })
        : commitFile(join(root, file.path), text).pipe(
            Effect.as({ ...file, status: "current" as const, written: true }),
          ),
    )
    return { files, changed: files.some((file) => file.written) } satisfies Materialized
  })

/** What removing the skills of a hillclimb did: the files taken away and the ones left in place. */
export interface Dematerialized {
  readonly removed: ReadonlyArray<string>
  readonly kept: ReadonlyArray<{
    readonly path: string
    readonly reason: "edited" | "foreign" | "outside"
  }>
}

/**
 * Removes the generated skills of a hillclimb from the work tree. Only a skill HolyAgent generated
 * and nobody edited goes (an edited one too with `force`); an edited or foreign file, and one whose
 * path leads out of the repository through a link, stays and is reported. The exclude patterns
 * stay, since another work tree of the clone may still hold skills.
 */
export const removeSkills = (root: string, record: Hillclimb, force: boolean) =>
  Effect.gen(function* () {
    const files = yield* skillFiles(root, record)
    const removed: Array<string> = []
    const kept: Array<{ path: string; reason: "edited" | "foreign" | "outside" }> = []
    for (const file of files) {
      if (file.status === "missing") continue
      if (
        file.status === "outside" ||
        file.status === "foreign" ||
        (file.status === "edited" && !force)
      ) {
        kept.push({ path: file.path, reason: file.status })
        continue
      }
      // Only the generated SKILL.md goes; the folder goes with it when nothing else lives there.
      const path = join(root, file.path)
      yield* io(path, () => rm(path, { force: true }))
      yield* io(dirname(path), () => rmdir(dirname(path))).pipe(Effect.ignore)
      removed.push(file.path)
    }
    return { removed, kept } satisfies Dematerialized
  })
