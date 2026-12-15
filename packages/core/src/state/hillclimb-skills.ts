import { rm, rmdir } from "node:fs/promises"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { renderSkill, type SkillFileState, skillFileState } from "../domain/hillclimb-skill.ts"
import { type Hillclimb, HillclimbSkillRefused, skillName } from "../domain/hillclimb.ts"
import { commitFile, io, readText } from "./files.ts"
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

/** A folder a skill is generated into: `claude` for Claude Code, `agents` for Pi and Codex. */
export type SkillHarness = (typeof SKILL_TARGETS)[number]["harness"]

/** The comment line above the patterns holyagent adds to the clone's exclude file. */
const EXCLUDE_MARK = "# added by holyagent (generated hillclimb skills)"

/** The exclude patterns of the generated skills, rooted at the work tree. */
const EXCLUDE_ENTRIES = SKILL_TARGETS.map(({ folder }) => `/${folder}/${skillName("*")}/`)

/** The harness whose folder a host reads: Claude Code its own, Pi and Codex the shared one. */
export const harnessOf = (host: "claude" | "pi" | "codex"): SkillHarness =>
  host === "claude" ? "claude" : "agents"

/** The state of a skill file on disk, or `missing` when there is none. */
export type SkillStatus = SkillFileState | "missing"

/** One generated skill file of a hillclimb. */
export interface SkillFile {
  readonly harness: SkillHarness
  /** The path from the work tree, `/`-separated. */
  readonly path: string
  readonly status: SkillStatus
}

const pathOf = (folder: string, name: string) => `${folder}/${skillName(name)}/SKILL.md`

/**
 * Reads where each skill of a hillclimb stands in the work tree, judged against what its record
 * renders now.
 */
export const skillFiles = (root: string, record: Hillclimb) =>
  Effect.forEach(SKILL_TARGETS, ({ harness, folder }) =>
    Effect.gen(function* () {
      const path = pathOf(folder, record.name)
      const text = yield* readText(join(root, path))
      return {
        harness,
        path,
        status: text === undefined ? "missing" : skillFileState(text, renderSkill(record)),
      } satisfies SkillFile
    }),
  )

/**
 * Fails when writing the skills of a hillclimb would overwrite a file it must not: a skill
 * HolyAgent did not generate, or a generated one edited by hand (unless `force`, which replaces the
 * latter).
 */
export const requireWritable = (files: ReadonlyArray<SkillFile>, force: boolean) => {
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
  readonly kept: ReadonlyArray<{ readonly path: string; readonly reason: "edited" | "foreign" }>
}

/**
 * Removes the generated skills of a hillclimb from the work tree. Only a skill HolyAgent generated
 * and nobody edited goes (an edited one too with `force`); an edited or foreign file stays and is
 * reported. The exclude patterns stay, since another work tree of the clone may still hold skills.
 */
export const removeSkills = (root: string, record: Hillclimb, force: boolean) =>
  Effect.gen(function* () {
    const files = yield* skillFiles(root, record)
    const removed: Array<string> = []
    const kept: Array<{ path: string; reason: "edited" | "foreign" }> = []
    for (const file of files) {
      if (file.status === "missing") continue
      if (file.status === "foreign" || (file.status === "edited" && !force)) {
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
