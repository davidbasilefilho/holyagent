import { readFileSync } from "node:fs"
import nodePath from "node:path"

import { Effect } from "effect"

import type { Family, PiFamily } from "../../../runtime/src/instructions/families.ts"
import { PI_SKILLS_FOLDER } from "../../../runtime/src/pi/skills.ts"

/**
 * The family the package's own `agents/` folder holds, which every provider but Codex runs on. A
 * provider that runs another family finds that family's copies under {@link FAMILIES_FOLDER}.
 */
export const DEFAULT_PI_FAMILY: PiFamily = "kimi-k3.1"

/** The families the package carries besides {@link DEFAULT_PI_FAMILY}, built next to it. */
export const EXTRA_PI_FAMILIES: ReadonlyArray<PiFamily> = [
  "gpt-6",
  "gpt-6.3",
  "minimax-m4",
  "glm-5.4",
]

/**
 * Selects the GPT-6.3 family for the 6.3 generation, and for the 6.2 one a person may still pick in
 * Pi, including model variants; any other model gets the GPT-6 family.
 */
export const codexFamily = (model: string): PiFamily =>
  /^gpt-6\.[23](?:-|$)/.test(model) ? "gpt-6.3" : "gpt-6"

/**
 * Selects the MiniMax family for the `minimax` provider and for OpenCode Go's `minimax-*` models,
 * and the GLM family for the `zai` provider and for OpenCode Go's `glm-*` models; any other model,
 * OpenCode Go's other models included, gets no family of its own.
 */
export const hostedFamily = (model: {
  readonly provider: string
  readonly id?: string
}): PiFamily | undefined =>
  model.provider === "minimax" ||
  (model.provider === "opencode-go" && /^minimax-/i.test(model.id ?? ""))
    ? "minimax-m4"
    : model.provider === "zai" ||
        (model.provider === "opencode-go" && /^glm-/i.test(model.id ?? ""))
      ? "glm-5.4"
      : undefined

/**
 * Selects the active model’s instruction family. With no model, use the supplied fallback only when
 * the launch is known to be using Codex; an explicit non-Codex model wins.
 */
export const activePiFamily = (
  model: { readonly provider: string; readonly id?: string } | undefined,
  fallback: PiFamily | undefined,
): PiFamily | undefined =>
  model === undefined
    ? fallback
    : model.provider !== "openai-codex"
      ? hostedFamily(model)
      : model.id === undefined
        ? (fallback ?? "gpt-6")
        : codexFamily(model.id)

/** The folder of the package that holds other families' agent copies. */
export const FAMILIES_FOLDER = "families"

/** The folder of a family's specialist prompts, relative to the package root. */
export const familyAgents = (family: PiFamily): string => `${FAMILIES_FOLDER}/${family}/agents`

/** The folder of a family's native skills, relative to the package root. */
export const familySkills = (family: Family): string => `${PI_SKILLS_FOLDER}/${family}`

/** The text of an agent file below its frontmatter, trimmed: the prompt the specialist runs on. */
export const promptBody = (file: string): string =>
  file.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim()

const readBody = (packageRoot: string, folder: string, agent: string): string =>
  promptBody(readFileSync(nodePath.join(packageRoot, folder, `${agent}.md`), "utf8"))

/**
 * A specialist's prompt on another family: the package's own prompt for the agent, where the
 * session holds it, is replaced by the family's prompt for the same agent, so whatever Pi adds
 * around it stays. Returns the prompt unchanged for the default family, for a prompt that does not
 * contain the package's text (a user's own agent file outranks it), and when a file cannot be
 * read.
 */
export const familyAgentPrompt = (
  prompt: string,
  agent: string,
  family: PiFamily,
  packageRoot: string,
): string =>
  family === DEFAULT_PI_FAMILY
    ? prompt
    : Effect.runSync(
        Effect.try(() => {
          const own = readBody(packageRoot, "agents", agent)
          return own !== "" && prompt.includes(own)
            ? prompt.replace(own, () => readBody(packageRoot, familyAgents(family), agent))
            : prompt
        }).pipe(Effect.orElseSucceed(() => prompt)),
      )
