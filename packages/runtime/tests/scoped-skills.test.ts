import { describe, expect, test } from "bun:test"

import { ROUTES } from "@holyagent/core/domain/route.ts"
import { Effect } from "effect"

import { CLAUDE_SKILLS } from "../../integrations/claude/src/agents.ts"
import { FAMILIES, type Family } from "../src/instructions/families.ts"
import {
  OWNED_SKILLS,
  skillFiles,
  skillRouter,
  validateOwnedSkills,
} from "../src/instructions/skills.ts"
import { piSkillAccess } from "../src/pi/skills.ts"
import { isClaude } from "./family-files.ts"

const accessOf = (family: Family) =>
  isClaude(family) ? CLAUDE_SKILLS : piSkillAccess(family, "/package")

describe("owned skill routing", () => {
  test.each(FAMILIES)("maps every and only relevant skill for each role in %s", async (family) => {
    const access = accessOf(family)
    const files = await Effect.runPromise(skillFiles(family, (source) => source))
    expect(() => validateOwnedSkills(files)).not.toThrow()
    for (const role of ROUTES.map((route) => route.roleTask)) {
      const router = skillRouter(role, access)
      if (OWNED_SKILLS.some((entry) => entry.roles.includes(role)))
        expect(router).toContain(access.load)
      for (const entry of OWNED_SKILLS) {
        expect(router.includes(access.reference(entry.name))).toBe(entry.roles.includes(role))
        if (entry.roles.includes(role))
          expect(files.some((file) => file.path === `${entry.name}/SKILL.md`)).toBe(true)
      }
    }
    for (const role of ["Worker.operations", "Worker.validation", "Worker.visual"])
      expect(skillRouter(role, access)).toContain(access.reference("hillclimb"))
  })

  test("names a Claude skill by its native name and a Pi skill by the path of its family's file", () => {
    expect(CLAUDE_SKILLS.reference("hillclimb")).toBe("`holyagent:hillclimb`")
    expect(skillRouter("writer", CLAUDE_SKILLS)).not.toContain("SKILL.md")
    expect(piSkillAccess("gpt-6.2", "/package").reference("hillclimb")).toBe(
      "`/package/skills/gpt-6.2/hillclimb/SKILL.md`",
    )
  })

  test("rejects an unmapped skill and a missing mapped skill", async () => {
    const files = await Effect.runPromise(skillFiles("claude-5.6", (source) => source))
    expect(() =>
      validateOwnedSkills([...files, { path: "performance/SKILL.md", content: "" }]),
    ).toThrow("no routing map entry")
    expect(() =>
      validateOwnedSkills(files.filter((file) => file.path !== "babysit/SKILL.md")),
    ).toThrow("is missing")
  })
})
