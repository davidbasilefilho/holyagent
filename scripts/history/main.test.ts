import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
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
  test("render writes the README and --check passes until a baseline changes", async () => {
    expect((await run("render", "--dir", directory)).code).toBe(0)
    expect((await run("render", "--dir", directory, "--check")).code).toBe(0)
    const readme = join(directory, "README.md")
    await writeFile(readme, `${await readFile(readme, "utf8")}edited\n`)
    const stale = await run("render", "--dir", directory, "--check")
    expect(stale.code).toBe(1)
    expect(stale.err).toContain("out of date")
  })

  test("candidates reads the newest baseline of the folder and lists the missed bugs", async () => {
    const result = await run("candidates", "--dir", directory, "--kind", "missed-bug")
    expect(result.code).toBe(0)
    expect(result.out).toContain("Missed-bug candidates: 1")
    expect(result.out).not.toContain("Revert candidates")
  })

  test("a baseline that does not decode stops the command with its path", async () => {
    await writeFile(join(directory, "baseline-2027-01-01.json"), "{}")
    const result = await run("candidates", "--dir", directory)
    expect(result.code).toBe(1)
    expect(result.err).toContain("baseline-2027-01-01.json")
    await rm(join(directory, "baseline-2027-01-01.json"))
  })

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

  test("a missing or unknown option is a usage error, not a stack trace", async () => {
    const missing = await run("collect", "--cut", "2026-12-19T17:52:00Z")
    expect([missing.code, missing.err]).toEqual([1, "error: --since is required\n"])
    const unknown = await run("render", "--nope")
    expect(unknown.code).toBe(1)
    expect(unknown.err).toContain("error:")
    const kind = await run("candidates", "--dir", directory, "--kind", "x")
    expect(kind.err).toContain("--kind is revert or missed-bug")
  })
})
