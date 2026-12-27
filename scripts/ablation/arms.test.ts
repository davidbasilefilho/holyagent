import { describe, expect, test } from "bun:test"
import { readFile, stat } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { generate } from "../../packages/integrations/claude/src/generate.ts"
import {
  SKILL_CATEGORIES,
  skillCategories,
} from "../../packages/runtime/src/instructions/skills.ts"
import { buildArm, buildArms, stageOneArms } from "./arms.ts"
import { pluginFiles, withRepo, withScratch } from "./testing.ts"

const generated = await generate()
const DIST = "packages/integrations/claude/dist"

const paths = (files: ReadonlyArray<{ readonly path: string }>) => files.map((file) => file.path)
const built = (filter: "full" | "domain-only" | "minimal") =>
  Effect.runPromise(buildArm(generated, filter))

describe("the arms of the generated plugin", () => {
  test("domain-only holds the standalone category skills and no agents, hooks, scripts or settings", async () => {
    const domain = await built("domain-only")
    const categories = await Effect.runPromise(skillCategories())
    const skills = new Set(categories.flatMap((category) => category.skills))
    const kept = paths(domain).filter((path) => path !== ".claude-plugin/plugin.json")
    expect(new Set(kept.map((path) => path.split("/")[1]))).toEqual(skills)
    expect(kept.every((path) => path.startsWith("skills/"))).toBe(true)
    expect(paths(domain).some((path) => /^(agents|hooks|scripts)\//.test(path))).toBe(false)
    expect(SKILL_CATEGORIES.map(({ name }) => name)).toEqual(categories.map(({ name }) => name))
  })

  test("domain-only takes each skill from its category plugin, so no skill names the root", async () => {
    const domain = await built("domain-only")
    for (const file of domain.filter((entry) => entry.path.startsWith("skills/"))) {
      const source = generated.find(
        (candidate) =>
          candidate.path.endsWith(`/${file.path}`) && !candidate.path.includes("/holyagent/"),
      )
      expect(source?.content).toBe(file.content)
    }
  })
})

describe("an arm is a git ref with a filter", () => {
  test("builds the arms of a past commit outside the repository and never reads the working tree", async () => {
    await withRepo(async (repo) => {
      await repo.write(pluginFiles("1"), [`${DIST}/holyagent/scripts/holyagent`])
      const first = await repo.commit("first build")
      await repo.write(pluginFiles("2"))
      await repo.commit("second build")
      await repo.write({ [`${DIST}/holyagent/agents/holyagent.md`]: "uncommitted\n" })
      await withScratch(async (scratch) => {
        const arms = await Effect.runPromise(buildArms(repo.dir, stageOneArms(first), scratch))
        expect(arms.map((arm) => arm.name)).toEqual(["full", "domain-only", "minimal"])
        expect(new Set(arms.map((arm) => arm.commit))).toEqual(new Set([first]))
        expect(
          await readFile(join(scratch, "full", ".claude-plugin", "plugin.json"), "utf8"),
        ).toContain('"version":"1"')
        // The uncommitted edit of the working tree is not in the arm.
        expect(await readFile(join(scratch, "full", "agents", "holyagent.md"), "utf8")).toContain(
          "Plan the work as Intents",
        )
        expect(((await stat(join(scratch, "full", "scripts", "holyagent"))).mode & 0o111) > 0).toBe(
          true,
        )
        expect(
          await readFile(join(scratch, "domain-only", "skills", "web-design", "SKILL.md"), "utf8"),
        ).toContain("Layout, spacing and motion")
      })
    })
  })

  test("refuses a folder inside the repository, an arm folder that exists and a ref with no commit", async () => {
    await withRepo(async (repo) => {
      await repo.write(pluginFiles())
      await repo.commit("build")
      const flipped = (ref: string, out: string) =>
        Effect.runPromise(Effect.flip(buildArms(repo.dir, stageOneArms(ref), out)))
      expect((await flipped("HEAD", join(repo.dir, "arms")))._tag).toBe("ArmFailed")
      expect((await flipped("nope", join(repo.dir, "..", "ablation-never")))._tag).toBe("ArmFailed")
      await withScratch(async (scratch) => {
        await Effect.runPromise(buildArms(repo.dir, stageOneArms("HEAD"), scratch))
        expect((await flipped("HEAD", scratch))._tag).toBe("ArmFailed")
      })
    })
  })
})
