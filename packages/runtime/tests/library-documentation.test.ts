import { expect, test } from "bun:test"
import { join } from "node:path"

import { agentFiles, specialistFiles } from "../../integrations/claude/src/agents.ts"
import { ROUTES } from "../src/domain/route.ts"
import { FAMILIES, type Family } from "../src/instructions/families.ts"
import { instructionsDirectory } from "../src/instructions/skills.ts"
import { PI_ROOT_PROMPTS } from "../src/pi/root-prompt.ts"
import { piSkillAccess } from "../src/pi/skills.ts"

test("the read-only library lookup instructions are one reference of the methods skill in every family, and no role prompt holds them", async () => {
  for (const family of FAMILIES) {
    const prompts = await specialistFiles({
      instructions: instructionsDirectory(family),
      skills: piSkillAccess(family, "$HOLYAGENT"),
      path: ({ roleTask }) => roleTask,
      head: () => "",
      runtime: () => "",
    })
    expect(prompts.map(({ path }) => path)).toEqual(ROUTES.map(({ roleTask }) => roleTask))
    for (const { path, content } of prompts) {
      const subject = `${family} ${path}`
      expect(content, subject).toContain("Distinguish observed verification from inference")
      expect(content, subject).not.toContain("## Evidence arbitration")
      expect(content, subject).not.toContain("## Library documentation")
      expect(content, subject).toContain("methods")
    }
    const lookup = await Bun.file(
      join(
        instructionsDirectory(family),
        "skills",
        "methods",
        "references",
        "library-documentation.md",
      ),
    ).text()
    const subject = `${family} library-documentation`
    expect(lookup, subject).toMatch(/`ctx7 library`[\s\S]+?`ctx7 docs`/)
    expect(lookup, subject).not.toContain("`ctx7 --version`")
    expect(lookup, subject).toMatch(/primary (?:documentation|docs|sources)/)
    expect(lookup, subject).toMatch(
      /blocked[\s\S]+?(?:missing|unavailable|unverified) Context7 check/,
    )
    expect(lookup, subject).toMatch(/(?:read-only.*unauthenticated|unauthenticated read-only)/)
    expect(lookup, subject).toMatch(
      /credentials and private project details|private project details in the query/,
    )
    expect(lookup, subject).not.toMatch(/`ctx7 (?:login|setup)`/)
    expect(lookup, subject).toMatch(
      /`ctx7` is missing[\s\S]+?`holyagent doctor --fix`[\s\S]+?then continue/,
    )
  }
})

test("roots arbitrate evidence through the root-internal orchestration skill, without loading a standalone skill", async () => {
  const claude = (await agentFiles()).find(({ path }) => path.endsWith("/agents/holyagent.md"))
  const roots = { Claude: claude?.content ?? "", ...PI_ROOT_PROMPTS }
  for (const [name, content] of Object.entries(roots)) {
    expect(content, name).not.toContain("## Library documentation")
    // Evidence arbitration moved out of the root text into the orchestration skill, which ships
    // only to the root; the root points to it.
    expect(content, name).not.toContain("## Evidence arbitration")
    expect(content, name).toMatch(/`orchestration` skill[^.]*evidence arbitration/)
    const family = name === "Claude" ? "claude-5.5" : name
    const skill = await Bun.file(
      join(instructionsDirectory(family as Family), "skills", "orchestration", "SKILL.md"),
    ).text()
    const sections = skill.split("## Evidence arbitration")
    expect(sections, name).toHaveLength(2)
    const arbitration = sections[1]?.split(/^## /m)[0] ?? ""
    for (const clue of [
      "reproduction",
      "baseline and workload",
      "viewport, interaction and visible result",
      "Reviewer.artifact",
      "options",
      "hypothesis",
    ])
      expect(arbitration, name).toContain(clue)
    expect(arbitration, name).toMatch(/Unknown.*(?:pass|Passed)/i)
  }
})
