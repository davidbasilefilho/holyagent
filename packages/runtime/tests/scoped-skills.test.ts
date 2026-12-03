import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { CLAUDE_SKILLS } from "../../integrations/claude/src/agents.ts"
import { ROUTES } from "../src/domain/route.ts"
import { FAMILIES } from "../src/instructions/families.ts"
import {
  OWNED_SKILLS,
  skillFiles,
  skillRouter,
  validateOwnedSkills,
} from "../src/instructions/skills.ts"
import { piSkillAccess } from "../src/pi/skills.ts"

describe("owned skill routing", () => {
  test.each(FAMILIES)("maps every and only relevant skill for each role in %s", async (family) => {
    const access = family === "claude-5.5" ? CLAUDE_SKILLS : piSkillAccess(family, "/package")
    const files = await Effect.runPromise(skillFiles(family, (source) => source))
    expect(() => validateOwnedSkills(files)).not.toThrow()
    for (const role of ["root", ...ROUTES.map((route) => route.roleTask)]) {
      const router = skillRouter(role, access)
      if (role !== "root" && OWNED_SKILLS.some((entry) => entry.roles.includes(role)))
        expect(router).toContain(access.load)
      if (role === "root") expect(router).not.toContain(access.load)
      for (const entry of OWNED_SKILLS) {
        expect(router.includes(access.reference(entry.name))).toBe(entry.roles.includes(role))
        if (entry.roles.includes(role))
          expect(files.some((file) => file.path === `${entry.name}/SKILL.md`)).toBe(true)
      }
    }
    const root = skillRouter("root", access)
    expect(root).toContain(access.reference("holyagent-workflow"))
    expect(root).not.toContain("# HolyAgent workflow")
    expect(root).toContain("Delegate library documentation lookup")
    for (const role of ["root", "Worker.operations", "Worker.validation", "Worker.visual"])
      expect(skillRouter(role, access)).toContain(access.reference("hillclimb"))
    for (const { roleTask } of ROUTES)
      expect(skillRouter(roleTask, access)).not.toContain(access.reference("holyagent-workflow"))
  })

  test("names a Claude skill by its native name and a Pi skill by the path of its family's file", () => {
    expect(CLAUDE_SKILLS.reference("hillclimb")).toBe("`holyagent:hillclimb`")
    expect(skillRouter("root", CLAUDE_SKILLS)).not.toContain("SKILL.md")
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

test("only the native GPT-6.2 projection includes Codex runtime settings and hosted root sections", async () => {
  const native = await Effect.runPromise(
    skillFiles("gpt-6.2", () => "test source", undefined, { host: "codex" }),
  )
  const shared = await Effect.runPromise(skillFiles("gpt-6.2", () => "test source"))
  expect(native.map(({ path }) => path)).toEqual(shared.map(({ path }) => path))
  for (const { path, content } of native) {
    const defaultContent = shared.find((file) => file.path === path)?.content ?? ""
    if (path !== "holyagent-workflow/SKILL.md") {
      expect(content).toBe(defaultContent)
      continue
    }
    for (const section of [
      "`timeout_ms: 1200000` when the tool schema allows it",
      "## Evidence arbitration",
      "## Visual work",
      "## Shared render target",
      "Your final pass decides visual acceptance",
    ]) {
      expect(content).toContain(section)
      expect(defaultContent).not.toContain(section)
    }
    for (const rendered of [content, defaultContent]) {
      expect(rendered).toContain(
        "Treat an activity notification as progress, not a finished result.",
      )
      expect(rendered).toContain("Stop work whose authorization was withdrawn.")
      expect(rendered).not.toMatch(/<!--|-->/)
    }
    expect(content).not.toContain("<!-- skill-router -->")
    expect(content.match(/^## Evidence and steering$/gm)).toHaveLength(1)
  }
})
