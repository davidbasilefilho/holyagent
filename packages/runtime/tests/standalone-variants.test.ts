import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { FAMILIES } from "../src/instructions/families.ts"
import {
  checkStandaloneSkills,
  forVariant,
  skillFiles,
  STANDALONE_SKILLS,
  standaloneSkillFiles,
} from "../src/instructions/skills.ts"

const failure = (text: string) =>
  String(Effect.runSync(Effect.flip(forVariant(text, "standalone", "src"))).cause)

describe("forVariant", () => {
  test("fails on an unclosed, stray, mismatched or nested marker", () => {
    expect(failure("a <!-- holyagent-only -->b")).toContain("unclosed")
    expect(failure("a <!-- /holyagent-only -->b")).toContain("misplaced")
    expect(failure("<!-- holyagent-only -->a<!-- /standalone-only -->")).toContain("misplaced")
    expect(
      failure(
        "<!-- holyagent-only --><!-- standalone-only -->a<!-- /standalone-only --><!-- /holyagent-only -->",
      ),
    ).toContain("misplaced")
  })
})

describe.each(FAMILIES)("the standalone skills of %s", (family) => {
  test("drop the HolyAgent-only text the HolyAgent copy keeps, markers included", async () => {
    const note = (source: string) => source
    const standalone = await Effect.runPromise(standaloneSkillFiles(family, note))
    const holyagent = await Effect.runPromise(skillFiles(family, note))
    const paths = (files: ReadonlyArray<{ path: string }>) => files.map(({ path }) => path)
    // The reference is about Intents alone, so no standalone copy has it.
    expect(paths(holyagent)).toContain("hillclimb/references/saved-hillclimbs.md")
    expect(paths(standalone)).not.toContain("hillclimb/references/saved-hillclimbs.md")
    for (const { path, content } of standalone)
      expect({
        path,
        markers: /<!-- \/?(?:holyagent|standalone)-only -->|saved-hillclimbs/.test(content),
      }).toEqual({ path, markers: false })
  })
})

describe("the standalone dependency check", () => {
  test("rejects a leak into any skill", async () => {
    const files = await Effect.runPromise(standaloneSkillFiles("claude-5.6", (source) => source))
    for (const skill of STANDALONE_SKILLS) {
      const leaking = files.map((file) =>
        file.path === `${skill}/SKILL.md`
          ? { ...file, content: `${file.content}\nAsk the Worker.operations specialist.\n` }
          : file,
      )
      const failure = await Effect.runPromise(Effect.flip(checkStandaloneSkills(leaking)))
      expect(failure.path).toBe(`${skill}/SKILL.md`)
    }
  })
})
