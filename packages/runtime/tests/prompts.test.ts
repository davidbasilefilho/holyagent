import { describe, expect, test } from "bun:test"

import { PROMPT_TEMPLATES } from "../src/prompts/index.ts"

describe("the first-pass prompt templates", () => {
  test("are the code-review and security-review templates, each with the frontmatter Pi reads", () => {
    expect(PROMPT_TEMPLATES.map((template) => template.name)).toEqual([
      "code-review",
      "security-review",
    ])
    for (const template of PROMPT_TEMPLATES) {
      const head = template.head.join("\n")
      expect({ name: template.name, head: /^description: \S/m.test(head) }).toEqual({
        name: template.name,
        head: true,
      })
      expect(head).toMatch(/^argument-hint: /m)
    }
  })
})

describe("the dependency direction", () => {
  test("no runtime source imports an integration package", async () => {
    const importers: Array<string> = []
    for await (const path of new Bun.Glob("**/*.ts").scan({ cwd: `${import.meta.dir}/../src` }))
      if (
        /from "(\.\.\/)+integrations\//.test(
          await Bun.file(`${import.meta.dir}/../src/${path}`).text(),
        )
      )
        importers.push(path)
    expect(importers).toEqual([])
  })
})
