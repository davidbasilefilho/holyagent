import { expect, test } from "bun:test"

import { Effect } from "effect"

import {
  OWNED_SKILLS,
  SKILL_CATEGORIES,
  skillCategories,
  STANDALONE_SKILLS,
} from "../src/instructions/skills.ts"

const categoryOf = (name: string) => OWNED_SKILLS.find((entry) => entry.name === name)?.standalone

test("the categories are design, iteration, delivery and prompting, in marketplace order", () => {
  expect(SKILL_CATEGORIES.map(({ name }) => name)).toEqual([
    "design",
    "iteration",
    "delivery",
    "prompting",
  ])
  for (const { name, description } of SKILL_CATEGORIES)
    expect({ name, described: description.length > 0 }).toEqual({ name, described: true })
})

test("dev-server joins design, babysit, user-busy and version-control join delivery, instruction-writing joins prompting", () => {
  expect(categoryOf("dev-server")).toBe("design")
  expect(categoryOf("babysit")).toBe("delivery")
  expect(categoryOf("user-busy")).toBe("delivery")
  expect(categoryOf("version-control")).toBe("delivery")
  expect(categoryOf("instruction-writing")).toBe("prompting")
  expect(categoryOf("hillclimb")).toBe("iteration")
})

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
    delivery: ["babysit", "user-busy", "version-control"],
    prompting: ["instruction-writing"],
  })
})
