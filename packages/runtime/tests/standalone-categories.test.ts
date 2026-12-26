import { expect, test } from "bun:test"

import { Effect } from "effect"

import { OWNED_SKILLS, skillCategories, STANDALONE_SKILLS } from "../src/instructions/skills.ts"

const categoryOf = (name: string) => OWNED_SKILLS.find((entry) => entry.name === name)?.standalone

test("state-mode stays root-internal because it needs HolyAgent state", async () => {
  expect(categoryOf("state-mode")).toBeUndefined()
  expect(STANDALONE_SKILLS).not.toContain("state-mode")
  const categories = await Effect.runPromise(skillCategories())
  expect(categories.flatMap(({ skills }) => skills)).not.toContain("state-mode")
  expect(
    Object.fromEntries(categories.map(({ name, skills }) => [name, [...skills].toSorted()])),
  ).toEqual({
    design: ["desktop-design", "dev-server", "mobile-design", "tui-design", "web-design"],
    iteration: ["hillclimb"],
    delivery: ["babysit", "version-control"],
    prompting: ["instruction-writing"],
  })
})
