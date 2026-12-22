import { join } from "node:path"

import { toPosix } from "../../../runtime/src/domain/paths.ts"
import type { AgentModel } from "../../../runtime/src/domain/route.ts"
import { type Family, FAMILY_BASES } from "../../../runtime/src/instructions/families.ts"
import {
  type GeneratedFile as BaseFile,
  generatedNote as noteFor,
  jsonText,
} from "../../../runtime/src/instructions/generated.ts"
import {
  instructionsDirectory,
  noteInFrontmatter as noteInMarkdown,
} from "../../../runtime/src/instructions/skills.ts"

/** The plugin's folder, relative to the repository root. */
export const PLUGIN_DIRECTORY = "packages/integrations/claude"

/**
 * The folder of the built plugins, relative to the repository root. Each plugin is a folder
 * directly below it, a sibling of the others, because a marketplace rejects a plugin folder that
 * holds another plugin's `.claude-plugin/`.
 */
export const DIST_DIRECTORY = `${PLUGIN_DIRECTORY}/dist`

/** The root plugin's name, which namespaces its agents and skills and names its folder. */
export const PLUGIN_NAME = "holyagent"

/** The built root plugin that Claude Code loads, relative to the repository root. */
export const ROOT_PLUGIN_DIRECTORY = `${DIST_DIRECTORY}/${PLUGIN_NAME}`

/** The folder of the plugin that holds its native skills, which is the host's default skill folder. */
export const SKILLS_FOLDER = "skills"

/**
 * The family the root, the skills, the hooks and the session texts are built from. A skill or a
 * session text has one copy for every agent, so it follows the root's model.
 */
export const CLAUDE_FAMILY: Family = "claude-5.6"

/**
 * The family of the instructions an agent gets, by the model alias it runs, so an agent whose tier
 * changes model changes text with it. Opus and Sonnet resolve to 5.6 models and Haiku to 5.5.
 */
const MODEL_FAMILIES = {
  haiku: "claude-5.5",
  sonnet: "claude-5.6",
  opus: "claude-5.6",
} as const satisfies Readonly<Record<AgentModel, Family>>

/** The family of the agents that run on `model`. */
export const familyOfModel = (model: AgentModel): Family => MODEL_FAMILIES[model]

/**
 * The folder a prompt is joined from, for its generated note: the family's own and, for a family
 * that inherits, the base's folder that holds the rest.
 */
export const sourceFolder = (family: Family, folder: string): string => {
  const base = FAMILY_BASES[family]
  const own = `${instructionsDirectory(family)}/${folder}`
  return base === undefined ? own : `${own} over ${sourceFolder(base, folder)}`
}

/** The repository root. */
export const REPOSITORY = join(import.meta.dir, "../../../..")

export { jsonText }

/** One generated file: its path relative to the repository root and its content. */
export interface GeneratedFile extends BaseFile {
  /** True for a file the plugin runs, which is written executable. */
  readonly executable?: true
}

/** Reads a file of the repository as text. */
export const readSource = (path: string): Promise<string> => Bun.file(join(REPOSITORY, path)).text()

/** The files below a folder of the repository, as paths relative to it, in a stable order. */
export const listFiles = async (directory: string): Promise<ReadonlyArray<string>> =>
  (await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: join(REPOSITORY, directory) })))
    .map((path) => toPosix(path))
    .toSorted()

/** The note a generated file carries, where its format allows one. */
export const generatedNote = (source: string): string =>
  noteFor(`${PLUGIN_DIRECTORY}/build.ts`, source)

/** Puts the note of a generated file into Markdown that starts with frontmatter. */
export const noteInFrontmatter = (text: string, source: string): string =>
  noteInMarkdown(text, generatedNote(source))
