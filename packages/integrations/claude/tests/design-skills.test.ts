import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { Effect } from "effect"

import { FAMILIES } from "../../../runtime/src/instructions/families.ts"
import {
  DESIGN_CORE_MARKER,
  DESIGN_SKILLS,
  embedMateriality,
  MATERIALITY_MARKER,
  skillBody,
} from "../../../runtime/src/instructions/skills.ts"
import { isClaude } from "../../../runtime/tests/family-files.ts"
import { generate } from "../src/generate.ts"
import { ROOT } from "./built.ts"

const read = (path: string) => readFileSync(join(ROOT, path), "utf8")
const run = Effect.runSync

describe("the platform design skills", () => {
  test("fail the build when a skill outside the design list holds the core marker", () => {
    const text = `---\nname: other\n---\n${DESIGN_CORE_MARKER}\n`
    expect(() => run(skillBody("other/SKILL.md", text, "the core", "other"))).toThrow(
      "DESIGN_SKILLS",
    )
    expect(
      run(skillBody("other/SKILL.md", "---\nname: other\n---\nbody\n", "the core", "other")),
    ).toContain("body")
    expect(run(skillBody("web-design/SKILL.md", text, "the core", "web"))).toContain("the core")
  })

  // The audit is adapted from a CC BY 4.0 work, whose license requires the credit in every copy.
  test("credit the source of the design audit in every published copy", () => {
    // Setup gives agy the design skills of Codex, so its family has no published copy to read.
    for (const family of FAMILIES.filter((name) => name !== "gemini-4")) {
      const skills = isClaude(family) ? "claude/dist/holyagent/skills" : `pi/dist/skills/${family}`
      for (const name of DESIGN_SKILLS) {
        const body = read(`packages/integrations/${skills}/${name}/SKILL.md`)
        for (const credit of [
          "Damir Sokolovsky",
          "https://github.com/heydamir/unslop/blob/",
          "https://creativecommons.org/licenses/by/4.0/",
        ])
          expect({ family, name, credit, found: body.includes(credit) }).toEqual({
            family,
            name,
            credit,
            found: true,
          })
      }
    }
  })
})

describe("the materiality definition", () => {
  test("ships no marker line", async () => {
    for (const file of await generate())
      expect({
        path: file.path,
        marker: file.content.split("\n").includes(MATERIALITY_MARKER),
      }).toEqual({ path: file.path, marker: false })
  })

  test("replaces one marker line, stray spaces included, and fails on a second", () => {
    for (const [source, embedded] of [
      ["body\n", "body\n"],
      [`one\n${MATERIALITY_MARKER}\ntwo`, "one\ndefinition\ntwo"],
      [`one\n  ${MATERIALITY_MARKER} \ntwo`, "one\ndefinition\ntwo"],
    ] as const)
      expect(run(embedMateriality(source, " definition \n", "a"))).toBe(embedded)
    for (const source of [
      `${MATERIALITY_MARKER}\n${MATERIALITY_MARKER}`,
      `${MATERIALITY_MARKER}\n\t${MATERIALITY_MARKER}  `,
    ])
      expect(() => run(embedMateriality(source, "definition", "a"))).toThrow("at most once")
  })
})
