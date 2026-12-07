import { join } from "node:path"

import { Effect } from "effect"

import {
  DistributionError,
  type ExpectedFile,
  expectedSkillFiles,
  verifyDistribution,
} from "../../../runtime/src/instructions/distribution.ts"
import { type InstructionsError, listTree } from "../../../runtime/src/instructions/requirements.ts"
import { STANDALONE_SKILLS } from "../../../runtime/src/instructions/skills.ts"
import { PI_SKILLS_FOLDER } from "../../../runtime/src/pi/skills.ts"
import { EXTRA_PI_FAMILIES, familySkills } from "./families.ts"
import { DIST_DIRECTORY, PI_FAMILY, STANDALONE_DIRECTORY } from "./files.ts"

/**
 * The skill files of the built package that the instruction sources account for, as paths relative
 * to the package folder: every skill of each family the package carries, below `skills/<family>/`.
 */
export const expectedPiFiles = (): Effect.Effect<ReadonlyArray<ExpectedFile>, InstructionsError> =>
  Effect.forEach([PI_FAMILY, ...EXTRA_PI_FAMILIES], (family) =>
    expectedSkillFiles(family, familySkills(family)),
  ).pipe(Effect.map((perFamily) => perFamily.flat()))

/**
 * Checks the package built below `root` (a repository root) against the instruction sources of its
 * families: it fails when a skill file is missing from its place, sits in another place or is left
 * over from an earlier layout.
 */
export const verifyPiDistribution = (
  root: string,
): Effect.Effect<void, DistributionError | InstructionsError> =>
  Effect.gen(function* () {
    const expected = yield* expectedPiFiles()
    const { files } = yield* listTree(join(root, DIST_DIRECTORY))
    yield* verifyDistribution("Pi and T3", expected, files, [PI_SKILLS_FOLDER])
  })

/**
 * The files of the built standalone package that the instruction sources account for, as paths
 * relative to the package folder: its manifest and each standalone skill of the package's family
 * below `skills/<name>/`.
 */
export const expectedPiStandaloneFiles = (): Effect.Effect<
  ReadonlyArray<ExpectedFile>,
  InstructionsError
> =>
  expectedSkillFiles(PI_FAMILY, PI_SKILLS_FOLDER).pipe(
    Effect.map((skills) => [
      { path: "package.json" },
      ...skills.filter(({ skill = "" }) => STANDALONE_SKILLS.includes(skill.split("/")[0] ?? "")),
    ]),
  )

/**
 * Checks the standalone package built below `root` (a repository root): it fails when a skill file
 * is missing, sits in another place or is left over, which includes any skill that is not
 * standalone, and when the package holds a file that is neither its manifest nor a skill.
 */
export const verifyPiStandaloneDistribution = (
  root: string,
): Effect.Effect<void, DistributionError | InstructionsError> =>
  Effect.gen(function* () {
    const expected = yield* expectedPiStandaloneFiles()
    const { files } = yield* listTree(join(root, STANDALONE_DIRECTORY))
    const wanted = new Set(expected.map(({ path }) => path))
    const stray = files.filter(
      (path) => !wanted.has(path) && !path.startsWith(`${PI_SKILLS_FOLDER}/`),
    )
    if (stray.length > 0)
      return yield* Effect.fail(
        new DistributionError({
          harness: "Pi standalone",
          problems: stray.toSorted().map((path) => `left over: ${path}`),
        }),
      )
    yield* verifyDistribution("Pi standalone", expected, files, [PI_SKILLS_FOLDER])
  })
