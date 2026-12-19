import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { Effect } from "effect"

import { main, REGISTER_OPTIONS } from "./main.ts"
import { evalFiles, pluginFiles, withRepo, withScratch } from "./testing.ts"

const exit = (args: ReadonlyArray<string>) => Effect.runPromise(main(args))

describe("the register command's defaults", () => {
  const { values } = parseArgs({ args: [], options: REGISTER_OPTIONS, strict: true })

  test("three repeats, a margin of 10 percentage points and the requirement id as the prune unit", () => {
    expect(values.repeats).toBe("3")
    expect(values.delta).toBe("10")
    expect(values["prune-unit"]).toBe("requirement-id")
  })

  test("no cost ceiling, which the maintainer sets", () => {
    expect(values["max-cost-usd"]).toBeUndefined()
  })
})

describe("the command line", () => {
  test("an unknown command, a missing flag and an unknown flag exit 1", async () => {
    expect(await exit(["nope"])).toBe(1)
    expect(await exit(["arms", "--ref", "HEAD"])).toBe(1)
    expect(await exit(["arms", "--bogus"])).toBe(1)
  })

  test("arms builds the three arms of a ref and writes the per-file words", async () => {
    await withRepo(async (repo) =>
      withScratch(async (scratch) => {
        await repo.write({ ...pluginFiles(), ...evalFiles() })
        await repo.commit("build")
        const out = join(scratch, "arms")
        expect(await exit(["arms", "--repository", repo.dir, "--ref", "HEAD", "--out", out])).toBe(
          0,
        )
        const sizes = JSON.parse(await readFile(join(out, "size.json"), "utf8")) as Array<{
          name: string
          words: number
          files: Array<{ path: string; words: number }>
        }>
        expect(sizes.map((entry) => entry.name)).toEqual(["full", "domain-only", "minimal"])
        expect(sizes[0]?.files.map((file) => file.path)).toContain("agents/holyagent.md")
        expect(sizes[2]?.words).toBe(0)
      }),
    )
  })

  test("arms refuses a folder inside the repository", async () => {
    await withRepo(async (repo) => {
      await repo.write(pluginFiles())
      await repo.commit("build")
      expect(
        await exit([
          "arms",
          "--repository",
          repo.dir,
          "--ref",
          "HEAD",
          "--out",
          join(repo.dir, "arms"),
        ]),
      ).toBe(1)
    })
  })

  test("register, verify and report fail until their inputs exist", async () => {
    await withRepo(async (repo) => {
      await repo.write({ ...pluginFiles(), ...evalFiles() })
      await repo.commit("build")
      expect(await exit(["register", "--repository", repo.dir, "--id", "x", "--ref", "HEAD"])).toBe(
        1,
      )
      expect(await exit(["verify", "--repository", repo.dir, "--registration", "none.json"])).toBe(
        1,
      )
      expect(await exit(["report", "--repository", repo.dir, "--registration", "none.json"])).toBe(
        1,
      )
    })
  })
})
