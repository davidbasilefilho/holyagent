import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { encodeBaseline } from "./schema.ts"
import { aBaseline, aRow, at } from "./testing.ts"

const MAIN = join(import.meta.dir, "main.ts")

let directory = ""

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "history-main-"))
  const rows = [
    aRow(1, { mergedAt: at(2), files: ["a"] }),
    aRow(2, { mergedAt: at(4), titleType: "fix", files: ["a"], fixOf: 1, title: "fix: two" }),
  ]
  await writeFile(join(directory, "baseline-2026-12-31.json"), encodeBaseline(aBaseline(rows)))
})

afterAll(async () => {
  await rm(directory, { recursive: true, force: true })
})

const run = async (...args: string[]) => {
  const result = await $`bun ${MAIN} ${args}`.quiet().nothrow()
  // The words are the test's concern, and a terminal or a task runner can turn colors on.
  const err = Bun.stripANSI(result.stderr.toString())
  return { code: result.exitCode, out: result.stdout.toString(), err }
}

describe("command line", () => {
  test("collect refuses to rewrite the baseline of the day, before it reads anything", async () => {
    const today = join(directory, `baseline-${new Date().toISOString().slice(0, 10)}.json`)
    await writeFile(today, "{}")
    const result = await run(
      "collect",
      "--since",
      "2026-11-26",
      "--cut",
      "2026-12-19T17:52:00Z",
      "--repo",
      "o/r",
      "--out",
      directory,
    )
    await rm(today)
    expect(result.code).toBe(1)
    expect(result.err).toContain("a committed baseline is never rewritten")
  })
})
