import { existsSync } from "node:fs"
import { join } from "node:path"

/**
 * The model families HolyAgent serves. All of them read the text of {@link SHARED_FOLDER}; the
 * folder of a family, when it has one, holds the files that have to differ for it, at the same
 * paths. docs/maintain/model-families.md has what the makers advise whoever writes one.
 */
export const FAMILIES = [
  "claude-5.5",
  "claude-5.6",
  "kimi-k3.1",
  "gpt-6",
  "gpt-6.3",
  "minimax-m4",
  "glm-5.4",
  "gemini-4",
] as const

/** A supported model family: an entry of {@link FAMILIES}. */
export type Family = (typeof FAMILIES)[number]

/**
 * The families a Pi session can run on, which a provider profile names: the Pi package's default is
 * `kimi-k3.1`, Codex selects the GPT instruction family for the active model, and MiniMax and GLM
 * models (direct or through OpenCode Go) select `minimax-m4` and `glm-5.4`.
 */
export type PiFamily = Extract<Family, "kimi-k3.1" | "gpt-6" | "gpt-6.3" | "minimax-m4" | "glm-5.4">

/** The folder that holds the shared text and every family folder, as an absolute path. */
export const INSTRUCTIONS_ROOT = import.meta.dirname

/** The folder of {@link INSTRUCTIONS_ROOT} with the text that every family reads. */
export const SHARED_FOLDER = "shared"

/**
 * The folder that gives a family `path`: its own when it has the file, else {@link SHARED_FOLDER}.
 * Every reader of instruction files finds them through here.
 *
 * @example
 *   holderOf("claude-5.6", "root.md") // "shared" while 5.6 has no copy of it
 */
export const holderOf = (
  family: Family,
  path: string,
  root: string = INSTRUCTIONS_ROOT,
): Family | typeof SHARED_FOLDER => (existsSync(join(root, family, path)) ? family : SHARED_FOLDER)

/** The absolute path of the file that gives a family `path`, its own or the shared one. */
export const familyFile = (
  family: Family,
  path: string,
  root: string = INSTRUCTIONS_ROOT,
): string => join(root, holderOf(family, path, root), path)
