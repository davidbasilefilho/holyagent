import { Data, Effect } from "effect"

import { type Family, INSTRUCTIONS_ROOT } from "./families.ts"
import { type InstructionsError, listFamily } from "./files.ts"
import { SKILLS_PATH, standaloneSkillFiles } from "./skills.ts"

/** A harness's output does not hold the instruction files it uses, or holds files it should not. */
export class DistributionError extends Data.TaggedError("DistributionError")<{
  readonly harness: string
  readonly problems: ReadonlyArray<string>
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.harness} distributes its skills wrongly:\n${this.problems.map((line) => `  ${line}`).join("\n")}`
  }
}

/**
 * A file a harness's output must hold, as a path relative to the output. `skill` is the path of the
 * file below its skill folder (`tui-design/SKILL.md`) for a file that comes from the instruction
 * sources, which is how a copy in the wrong place is recognized; a file the harness makes itself,
 * such as a manifest, has none.
 */
export interface ExpectedFile {
  readonly path: string
  readonly skill?: string
}

/**
 * The skill files a family's sources give, placed below `folder` of a harness's output: every file
 * below the family's `skills/` folder, inherited ones included, which a harness carries as it is.
 * `root` is the folder of the family folders, the installation's own by default. A folder that
 * cannot be read is an `InstructionsError`.
 */
export const expectedSkillFiles = (
  family: Family,
  folder: string,
  root: string = INSTRUCTIONS_ROOT,
): Effect.Effect<ReadonlyArray<ExpectedFile>, InstructionsError> =>
  listFamily(family, SKILLS_PATH, root, { plain: true }).pipe(
    Effect.map((files) => files.toSorted().map((skill) => ({ path: `${folder}/${skill}`, skill }))),
  )

/**
 * The files of the standalone copies of a family's skills, placed below `folder`: those of
 * {@link expectedSkillFiles} whose skill works without HolyAgent, less a file that has nothing left
 * for a standalone copy.
 */
export const expectedStandaloneFiles = (
  family: Family,
  folder: string,
  root: string = INSTRUCTIONS_ROOT,
): Effect.Effect<ReadonlyArray<ExpectedFile>, InstructionsError> =>
  standaloneSkillFiles(family, () => "", root).pipe(
    Effect.map((files) => files.map(({ path }) => ({ path: `${folder}/${path}`, skill: path }))),
  )

/**
 * What is wrong between the files a harness must hold and the files its output holds, as one line
 * for each problem, in a stable order. `output` lists every file of the output as a path relative
 * to it, and `zones` are the folders of the output that carry skills.
 *
 * - **missing**: an expected file the output lacks.
 * - **misplaced**: a file that is not expected where it is but ends in the skill path of an expected
 *   file, so a copy sits at the wrong place.
 * - **left over**: any other unexpected file inside a zone, or a `SKILL.md` anywhere, which no source
 *   gives the harness.
 *
 * Files outside the zones that are not skills are not the check's business.
 */
export const distributionProblems = (
  expected: ReadonlyArray<ExpectedFile>,
  output: ReadonlyArray<string>,
  zones: ReadonlyArray<string>,
): ReadonlyArray<string> => {
  const wanted = new Set(expected.map(({ path }) => path))
  const present = new Set(output)
  const skills = [...new Set(expected.flatMap(({ skill }) => skill ?? []))]
  const problems = expected
    .filter(({ path }) => !present.has(path))
    .map(({ path }) => `missing: ${path}`)
  for (const path of output.toSorted()) {
    if (wanted.has(path)) continue
    const copy = skills.find((skill) => path === skill || path.endsWith(`/${skill}`))
    if (copy !== undefined) problems.push(`misplaced: ${path} (a copy of ${copy})`)
    else if (
      zones.some((zone) => path.startsWith(`${zone}/`)) ||
      path === "SKILL.md" ||
      path.endsWith("/SKILL.md")
    )
      problems.push(`left over: ${path}`)
  }
  return problems.toSorted((a, b) => a.localeCompare(b))
}

/**
 * Fails with a `DistributionError` naming each missing, misplaced and left-over file when the
 * output of `harness` does not hold exactly the skill files it must (see
 * {@link distributionProblems}).
 */
export const verifyDistribution = (
  harness: string,
  expected: ReadonlyArray<ExpectedFile>,
  output: ReadonlyArray<string>,
  zones: ReadonlyArray<string>,
): Effect.Effect<void, DistributionError> => {
  const problems = distributionProblems(expected, output, zones)
  return problems.length === 0
    ? Effect.void
    : Effect.fail(new DistributionError({ harness, problems }))
}
