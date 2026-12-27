import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { FAMILIES } from "../../../runtime/src/instructions/families.ts"
import {
  DESIGN_CORE_MARKER,
  DESIGN_SKILLS,
  MATERIALITY_MARKER,
} from "../../../runtime/src/instructions/skills.ts"
import { isClaude } from "../../../runtime/tests/family-files.ts"
import { generate } from "../src/generate.ts"
import { ROOT } from "./built.ts"

const read = (path: string) => readFileSync(join(ROOT, path), "utf8")

describe("the platform design skills", () => {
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

test("no generated file holds a marker line the build had to replace", async () => {
  const markers: ReadonlyArray<string> = [MATERIALITY_MARKER, DESIGN_CORE_MARKER]
  for (const { path, content } of await generate())
    expect({ path, left: content.split("\n").filter((line) => markers.includes(line)) }).toEqual({
      path,
      left: [],
    })
})
