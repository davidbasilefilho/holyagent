import { describe, expect, test } from "bun:test"

import { AgentKind } from "@holyagent/core/domain/route.ts"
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
  test.each(FAMILIES)(
    "maps every and only relevant skill for each kind of agent in %s",
    async (family) => {
      const access = accessOf(family)
      const files = await Effect.runPromise(skillFiles(family, (source) => source))
      expect(() => validateOwnedSkills(files)).not.toThrow()
      for (const kind of AgentKind.literals) {
        const router = skillRouter(kind, access)
        if (router !== "") expect(router).toContain(access.load)
        for (const entry of OWNED_SKILLS) {
          // Claude Code's brief names the method file by path, so its router leaves the skill out.
          const routed =
            entry.kinds.includes(kind) && !(access.briefNamesMethods && entry.name === "methods")
          expect(router.includes(access.reference(entry.name)), entry.name).toBe(routed)
          if (entry.kinds.includes(kind))
            expect(files.some((file) => file.path === `${entry.name}/SKILL.md`)).toBe(true)
        }
      }
    },
  )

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
      validateOwnedSkills(files.filter((file) => file.path !== "delivery/SKILL.md")),
    ).toThrow("is missing")
  })
})
