import { join } from "node:path"

import { Effect } from "effect"

import {
  type DistributionError,
  type ExpectedFile,
  expectedSkillFiles,
  verifyDistribution,
} from "../../../runtime/src/instructions/distribution.ts"
import { type InstructionsError, listTree } from "../../../runtime/src/instructions/requirements.ts"
import { STANDALONE_SKILLS } from "../../../runtime/src/instructions/skills.ts"
import { DIST_DIRECTORY, SKILLS_FOLDER } from "./files.ts"

/** The folder of the plugin that holds the standalone skill plugins. */
const STANDALONE_FOLDER = "standalone"

/**
 * The files of the built plugin that the Claude family's instruction sources and the plugin's own
 * setup skill account for, as paths relative to the plugin folder: every skill of the family as a
 * native skill below `skills/`, and, for each standalone skill, its plugin manifest and the same
 * files below `standalone/<name>/skills/`.
 */
export const expectedClaudeFiles = (): Effect.Effect<
  ReadonlyArray<ExpectedFile>,
  InstructionsError
> =>
  expectedSkillFiles("claude-5.5", SKILLS_FOLDER).pipe(
    Effect.map((skills) => [
      ...skills,
      { path: `${SKILLS_FOLDER}/setup/SKILL.md` },
      ...STANDALONE_SKILLS.flatMap((name) => [
        { path: `${STANDALONE_FOLDER}/${name}/.claude-plugin/plugin.json` },
        ...skills
          .filter(({ skill = "" }) => skill.split("/")[0] === name)
          .map(({ skill = "" }) => ({
            path: `${STANDALONE_FOLDER}/${name}/${SKILLS_FOLDER}/${skill}`,
            skill,
          })),
      ]),
    ]),
  )

/**
 * Checks the plugin built below `root` (a repository root) against the family's instruction
 * sources: it fails when a skill file is missing from its place, sits in another place or is left
 * over from an earlier layout.
 */
export const verifyClaudeDistribution = (
  root: string,
): Effect.Effect<void, DistributionError | InstructionsError> =>
  Effect.gen(function* () {
    const expected = yield* expectedClaudeFiles()
    const { files } = yield* listTree(join(root, DIST_DIRECTORY))
    yield* verifyDistribution("Claude Code", expected, files, [SKILLS_FOLDER, STANDALONE_FOLDER])
  })
