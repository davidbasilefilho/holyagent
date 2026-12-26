import { existsSync } from "node:fs"
import { join } from "node:path"

/**
 * The model families whose instruction sets are supported, each a folder of this directory that
 * mirrors `requirements/` file for file, by itself or together with its base (see
 * {@link FAMILY_BASES}). The scaffold and the tests read this one list.
 *
 * A family folder may hold `guide.md` alone before it is listed, and the mirror and coverage tests
 * apply to listed families only.
 */
export const FAMILIES = [
  "claude-5.5",
  "claude-5.6",
  "kimi-k3.1",
  "gpt-6",
  "gpt-6.2",
  "minimax-m4",
  "glm-5.4",
  "gemini-4",
] as const

/** A supported model family: an entry of {@link FAMILIES}. */
export type Family = (typeof FAMILIES)[number]

/**
 * The families that inherit another family's text, each with its base. Such a family's folder holds
 * only the files that differ from the base's, and {@link holderOf} finds the rest, so a new model
 * whose guidance changes a few rules adds those files and no copies.
 */
export const FAMILY_BASES: Readonly<Partial<Record<string, Family>>> = {
  "claude-5.6": "claude-5.5",
  "gemini-4": "gpt-6.2",
}

/**
 * The families a Pi session can run on, which a provider profile names: the Pi package's default is
 * `kimi-k3.1`, Codex selects the GPT instruction family for the active model, and MiniMax and GLM
 * models (direct or through OpenCode Go) select `minimax-m4` and `glm-5.4`.
 */
export type PiFamily = Extract<Family, "kimi-k3.1" | "gpt-6" | "gpt-6.2" | "minimax-m4" | "glm-5.4">

/** The folder that holds the requirements and every family folder, as an absolute path. */
export const INSTRUCTIONS_ROOT = import.meta.dirname

/** The folder of {@link INSTRUCTIONS_ROOT} that holds the requirements, which a family mirrors. */
export const REQUIREMENTS_FOLDER = "requirements"

/** The guide every family folder holds at its root; it is not mirrored by a requirements file. */
export const GUIDE_FILE = "guide.md"

/**
 * Whether a file of a family folder, as a path relative to it with `/` separators, has a file of
 * the same path in `requirements/`: every Markdown file except the guide. Anything else, such as
 * `root-core.ts`, is code or the guide and stays outside the mirror.
 */
export const isMirrored = (path: string): boolean => path.endsWith(".md") && path !== GUIDE_FILE

/** The absolute path of a family folder, or of `requirements/` for {@link REQUIREMENTS_FOLDER}. */
export const folderOf = (name: string, root: string = INSTRUCTIONS_ROOT): string => join(root, name)

/**
 * The family whose folder holds a file of `family`: the family itself when it has the file or has
 * no base, else its base. Every reader of family files finds them through here, so inheritance has
 * one rule.
 *
 * @example
 *   holderOf("claude-5.6", "root/identity.md") // "claude-5.5" while 5.6 has no copy of it
 */
export const holderOf = (
  family: Family,
  path: string,
  root: string = INSTRUCTIONS_ROOT,
): Family => {
  const base = FAMILY_BASES[family]
  return base === undefined || existsSync(join(folderOf(family, root), path))
    ? family
    : holderOf(base, path, root)
}

/** The absolute path of the file that gives a family `path`, its own or its base's. */
export const familyFile = (
  family: Family,
  path: string,
  root: string = INSTRUCTIONS_ROOT,
): string => join(folderOf(holderOf(family, path, root), root), path)
