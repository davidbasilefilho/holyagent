import { readFileSync } from "node:fs"

import { ROUTES } from "../../../core/src/domain/route.ts"
import { familyFile } from "../../../runtime/src/instructions/families.ts"
import {
  instructionsDirectory,
  type SkillAccess,
  SPECIALIST_SKILL_TIMING,
  stripCitations,
} from "../../../runtime/src/instructions/skills.ts"
import { joinRootSections, PI_ROOT_SECTIONS } from "../../../runtime/src/pi/root-prompt.ts"
import { specialistFiles } from "../../claude/src/agents.ts"

/**
 * The family of every agent of the plugin. `agy` alone runs it, so its files name `agy`'s own tools
 * and need no edits on the way out, as Codex's do. The Claude models `agy` offers read it too: a
 * plugin holds one text for an agent, and the Claude families name Claude Code's tools.
 */
export const AGY_FAMILY = "gemini-4"

/**
 * How a role reaches a HolyAgent skill: `agy` lists the plugin's skills with their files, and a
 * skill is loaded by reading its file.
 */
export const AGY_SKILLS: SkillAccess = {
  load: `Read the relevant HolyAgent skill's file from your skill list ${SPECIALIST_SKILL_TIMING}`,
  reference: (name) => `the HolyAgent \`${name}\` skill`,
}

/** The root text: the sections of the root prompt every host shares, in the same order. */
export const agyRootText = (): string =>
  `${joinRootSections(
    PI_ROOT_SECTIONS,
    PI_ROOT_SECTIONS.map((file) =>
      stripCitations(readFileSync(familyFile(AGY_FAMILY, `root/${file}`), "utf8")).trim(),
    ),
  )}\n`

/**
 * The generated instruction files of the plugin's agents, as paths below
 * `packages/runtime/src/setup/agy/instructions/`: `root.md` and one `<agent>.md` for each
 * specialist, whose text the Claude generator assembles for every host.
 */
export const agyInstructionFiles = async (): Promise<
  ReadonlyArray<{ readonly path: string; readonly content: string }>
> => {
  const specialists = await specialistFiles({
    instructions: instructionsDirectory(AGY_FAMILY),
    skills: AGY_SKILLS,
    path: (route) => `${route.agent}.md`,
    head: () => "",
    runtime: () => "",
  })
  if (specialists.length !== ROUTES.length) throw new Error("agy instructions: a route has no text")
  return [
    { path: "root.md", content: agyRootText() },
    ...specialists.map(({ path, content }) => ({ path, content: `${content.trim()}\n` })),
  ]
}
