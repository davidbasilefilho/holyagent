import type { Family } from "../instructions/families.ts"
import { SPECIALIST_SKILL_TIMING, type SkillAccess } from "../instructions/skills.ts"

/**
 * The folder of the Pi package that holds its skills: one folder of native skills for each model
 * family, `skills/<family>/<name>/SKILL.md`. The extension adds the folder of the family the active
 * model selects as a skill path when Pi discovers resources, so a session lists one variant of each
 * skill.
 */
export const PI_SKILLS_FOLDER = "skills"

/**
 * How a Pi role reaches a skill: by the path of its file in the package. A specialist's prompt
 * replaces Pi's own, so it lists no skills, and a path works for it as it does for the root. `root`
 * is the package folder or its placeholder.
 */
export const piSkillAccess = (family: Family, root: string): SkillAccess => ({
  load: `Read the relevant skill file ${SPECIALIST_SKILL_TIMING}`,
  reference: (name) => `\`${root}/${PI_SKILLS_FOLDER}/${family}/${name}/SKILL.md\``,
})
