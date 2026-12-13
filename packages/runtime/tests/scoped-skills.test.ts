import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { CLAUDE_SKILLS } from "../../integrations/claude/src/agents.ts"
import { ROUTES } from "../src/domain/route.ts"
import { FAMILIES } from "../src/instructions/families.ts"
import {
  OWNED_SKILLS,
  skillFiles,
  skillRouter,
  SPECIALIST_SKILL_TIMING,
  validateOwnedSkills,
} from "../src/instructions/skills.ts"
import { piSkillAccess } from "../src/pi/skills.ts"

describe("owned skill routing", () => {
  test.each(FAMILIES)("maps every and only relevant skill for each role in %s", async (family) => {
    const access = family === "claude-5.5" ? CLAUDE_SKILLS : piSkillAccess(family, "/package")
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

  test.each(FAMILIES)(
    "has no router for the root, which learns the skills from the host's skill list, in %s",
    (family) => {
      const access = family === "claude-5.5" ? CLAUDE_SKILLS : piSkillAccess(family, "/package")
      expect(skillRouter("root", access)).toBe("")
      for (const entry of OWNED_SKILLS) expect(entry.roles).not.toContain("root")
    },
  )

  test.each(FAMILIES)(
    "routes hillclimb only to the roles and kinds that change or validate work, not to a reader, in %s",
    (family) => {
      const access = family === "claude-5.5" ? CLAUDE_SKILLS : piSkillAccess(family, "/package")
      const hillclimb = access.reference("hillclimb")
      for (const role of ["Worker.validation", "writer", "visual"])
        expect(skillRouter(role, access)).toContain(hillclimb)
      // A reader and an inspector cannot change files, so the loop is not theirs to run.
      for (const role of ["reader", "inspector"])
        expect(skillRouter(role, access)).not.toContain(hillclimb)
    },
  )

  test.each(FAMILIES)(
    "routes the platform design skills to the inspectors, which judge renders, in %s",
    (family) => {
      const access = family === "claude-5.5" ? CLAUDE_SKILLS : piSkillAccess(family, "/package")
      const router = skillRouter("inspector", access)
      for (const name of ["web-design", "mobile-design", "desktop-design", "tui-design", "methods"])
        expect(router).toContain(access.reference(name))
    },
  )

  test.each(FAMILIES)(
    "tells a specialist to load a matching skill itself, without waiting for its brief, in %s",
    (family) => {
      const access = family === "claude-5.5" ? CLAUDE_SKILLS : piSkillAccess(family, "/package")
      const router = skillRouter("Worker.visual", access)
      expect(access.load).toContain(SPECIALIST_SKILL_TIMING)
      expect(router).toContain(
        "before acting on that part of the work and without waiting for the brief to name it",
      )
      expect(router).toContain(access.reference("web-design"))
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
    const files = await Effect.runPromise(skillFiles("claude-5.5", (source) => source))
    expect(() =>
      validateOwnedSkills([...files, { path: "performance/SKILL.md", content: "" }]),
    ).toThrow("no routing map entry")
    expect(() =>
      validateOwnedSkills(files.filter((file) => file.path !== "babysit/SKILL.md")),
    ).toThrow("is missing")
  })
})

test.each(FAMILIES)(
  "the %s dev-server skill holds the root's visual rules in its HolyAgent copy only",
  async (family) => {
    const copy = async (variant: "holyagent" | "standalone") =>
      (
        await Effect.runPromise(skillFiles(family, () => "test source", undefined, { variant }))
      ).find(({ path }) => path === "dev-server/SKILL.md")?.content ?? ""
    const holyagent = await copy("holyagent")
    const standalone = await copy("standalone")
    for (const rule of ["## Visual work", "Your final pass decides visual acceptance"]) {
      expect(holyagent).toContain(rule)
      expect(standalone).not.toContain(rule)
    }
    for (const rendered of [holyagent, standalone]) expect(rendered).not.toMatch(/<!--|-->/)
  },
)
