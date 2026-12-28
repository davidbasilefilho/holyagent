import { join } from "node:path"

import { Effect } from "effect"

import {
  DistributionError,
  type ExpectedFile,
  expectedSkillFiles,
  expectedStandaloneFiles,
  verifyDistribution,
} from "../../../runtime/src/instructions/distribution.ts"
import { type InstructionsError, listTree } from "../../../runtime/src/instructions/files.ts"
import { skillCategories } from "../../../runtime/src/instructions/skills.ts"
import { CLAUDE_FAMILY, DIST_DIRECTORY, PLUGIN_NAME, SKILLS_FOLDER } from "./files.ts"

/** The folder that marks a plugin's root, and holds its manifest. */
const MANIFEST_FOLDER = ".claude-plugin"

/**
 * The files of the built plugins that the Claude family's instruction sources and the plugin's own
 * setup skill account for, as paths relative to {@link DIST_DIRECTORY}: every skill of the family
 * as a native skill below `holyagent/skills/`, and, for each category of standalone skills, its
 * plugin manifest and its skills' files below `<category>/skills/`.
 */
export const expectedClaudeFiles = (): Effect.Effect<
  ReadonlyArray<ExpectedFile>,
  InstructionsError
> =>
  Effect.gen(function* () {
    const skills = yield* expectedSkillFiles(CLAUDE_FAMILY, `${PLUGIN_NAME}/${SKILLS_FOLDER}`)
    const standalone = yield* expectedStandaloneFiles(CLAUDE_FAMILY, SKILLS_FOLDER)
    const categories = yield* skillCategories()
    return [
      ...skills,
      { path: `${PLUGIN_NAME}/${SKILLS_FOLDER}/setup/SKILL.md` },
      ...categories.flatMap(({ name, skills: members }) => [
        { path: `${name}/${MANIFEST_FOLDER}/plugin.json` },
        ...standalone
          .filter(({ skill = "" }) => members.includes(skill.split("/")[0] ?? ""))
          .map(({ skill = "" }) => ({ path: `${name}/${SKILLS_FOLDER}/${skill}`, skill })),
      ]),
    ]
  })

/**
 * What is wrong with the layout of the built plugins, as one line for each problem, in a stable
 * order. `output` lists every file below {@link DIST_DIRECTORY} as a path relative to it, and
 * `plugins` names the plugin folders, each directly below it.
 *
 * - **nested plugin**: a `.claude-plugin/` folder anywhere but at a plugin folder's root, which a
 *   marketplace rejects, because a plugin folder must not contain another plugin.
 * - **outside a plugin**: a file that is not inside one of the plugin folders.
 */
export const layoutProblems = (
  output: ReadonlyArray<string>,
  plugins: ReadonlyArray<string>,
): ReadonlyArray<string> => {
  const problems: Array<string> = []
  for (const path of output.toSorted()) {
    const [folder = "", ...rest] = path.split("/")
    if (!plugins.includes(folder) || rest.length === 0) problems.push(`outside a plugin: ${path}`)
    const nested = rest.indexOf(MANIFEST_FOLDER)
    if (nested > 0) problems.push(`nested plugin: ${path}`)
  }
  return problems
}

/**
 * Checks the plugins built below `root` (a repository root) against the family's instruction
 * sources: it fails when a skill file is missing from its place, sits in another place or is left
 * over from an earlier layout, when a plugin folder holds another plugin's `.claude-plugin/`, or
 * when a file sits outside every plugin folder.
 */
export const verifyClaudeDistribution = (
  root: string,
): Effect.Effect<void, DistributionError | InstructionsError> =>
  Effect.gen(function* () {
    const expected = yield* expectedClaudeFiles()
    const categories = yield* skillCategories()
    const plugins = [PLUGIN_NAME, ...categories.map(({ name }) => name)]
    const { files } = yield* listTree(join(root, DIST_DIRECTORY))
    const layout = layoutProblems(files, plugins)
    if (layout.length > 0)
      return yield* Effect.fail(new DistributionError({ harness: "Claude Code", problems: layout }))
    yield* verifyDistribution("Claude Code", expected, files, [
      `${PLUGIN_NAME}/${SKILLS_FOLDER}`,
      ...categories.map(({ name }) => name),
    ])
  })
