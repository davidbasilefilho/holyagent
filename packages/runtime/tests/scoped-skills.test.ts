import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { ROUTES } from "../src/domain/route.ts"
import { FAMILIES } from "../src/instructions/families.ts"
import {
  guidanceRouter,
  OWNED_GUIDANCE,
  skillFiles,
  validateOwnedGuidance,
} from "../src/instructions/skills.ts"

describe("owned guidance routing", () => {
  test.each(FAMILIES)("maps every and only relevant path for each role in %s", async (family) => {
    const files = await Effect.runPromise(skillFiles(family, (source) => source))
    expect(() => validateOwnedGuidance(files)).not.toThrow()
    for (const role of ["root", ...ROUTES.map((route) => route.roleTask)]) {
      const router = guidanceRouter(role, family, "/package")
      if (role !== "root" && OWNED_GUIDANCE.some((entry) => entry.roles.includes(role)))
        expect(router).toContain("Read the relevant guidance when its situation applies.")
      if (role === "root")
        expect(router).not.toContain("Read the relevant guidance when its situation applies.")
      for (const entry of OWNED_GUIDANCE) {
        const path = `/package/guidance/${family}/${entry.name}/SKILL.md`
        expect(router.includes(path)).toBe(entry.roles.includes(role))
        if (entry.roles.includes(role))
          expect(files.some((file) => file.path === `${entry.name}/SKILL.md`)).toBe(true)
      }
    }
    const root = guidanceRouter("root", family, "/package")
    expect(root).toContain(`/guidance/${family}/holyagent-workflow/SKILL.md`)
    expect(root).not.toContain("# HolyAgent workflow")
    expect(guidanceRouter("root", family, "/package")).toContain(
      "Delegate library documentation lookup",
    )
    for (const role of ["root", "Worker.operations", "Worker.validation", "Worker.visual"])
      expect(guidanceRouter(role, family, "/package")).toContain(
        `/guidance/${family}/hillclimb-iteration/SKILL.md`,
      )
    for (const { roleTask } of ROUTES)
      expect(guidanceRouter(roleTask, family, "/package")).not.toContain(
        `/guidance/${family}/holyagent-workflow/SKILL.md`,
      )
  })

  test("rejects an unmapped skill and a missing mapped skill", async () => {
    const files = await Effect.runPromise(skillFiles("claude-5.5", (source) => source))
    expect(() =>
      validateOwnedGuidance([...files, { path: "performance/SKILL.md", content: "" }]),
    ).toThrow("no routing map entry")
    expect(() =>
      validateOwnedGuidance(files.filter((file) => file.path !== "ci-watch/SKILL.md")),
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
    expect(content).not.toContain("<!-- owned-guidance -->")
    expect(content.match(/^## Evidence and steering$/gm)).toHaveLength(1)
  }
})
