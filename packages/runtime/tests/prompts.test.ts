import { describe, expect, test } from "bun:test"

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
