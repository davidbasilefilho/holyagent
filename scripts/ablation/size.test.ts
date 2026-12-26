import { describe, expect, test } from "bun:test"

import { sizeOf } from "./size.ts"

describe("the size measure", () => {
  test("counts the words of each Markdown file and their sum, in path order, and nothing else", () => {
    const size = sizeOf([
      { path: "skills/b/SKILL.md", content: "# B\nthree words here" },
      { path: "agents/root.md", content: "one two" },
      { path: "hooks/hooks.json", content: '{"many":"words","in":"json"}' },
      { path: "scripts/holyagent.js", content: "const a = 1" },
    ])
    expect(size).toEqual({
      words: 7,
      files: [
        { path: "agents/root.md", words: 2 },
        { path: "skills/b/SKILL.md", words: 5 },
      ],
    })
  })
})
