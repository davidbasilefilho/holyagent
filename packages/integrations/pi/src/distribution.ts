import { join } from "node:path"

import { Effect } from "effect"

import {
  type DistributionError,
  type ExpectedFile,
  expectedSkillFiles,
  verifyDistribution,
} from "../../../runtime/src/instructions/distribution.ts"
import { type InstructionsError, listTree } from "../../../runtime/src/instructions/requirements.ts"
import { PI_SKILLS_FOLDER } from "../../../runtime/src/pi/skills.ts"
import { EXTRA_PI_FAMILIES, familySkills } from "./families.ts"
import { DIST_DIRECTORY, PI_FAMILY } from "./files.ts"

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
