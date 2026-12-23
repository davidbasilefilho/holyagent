import { afterAll, describe, expect, test } from "bun:test"
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { partOf } from "./test-cache.ts"

const repository = join(import.meta.dir, "..")
const root = mkdtempSync(join(tmpdir(), "holyagent-test-cache-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

test("the parts hold every file once and take about as long as each other", () => {
  const durations = { a: 900, b: 500, c: 300, d: 100 }
  const parts = [1, 2].map((index) =>
    partOf(["a", "b", "c", "d"], { index, count: 2 }, durations).toSorted(),
  )
  expect(parts).toEqual([["a"], ["b", "c", "d"]])
})

describe("a saved result", () => {
  /** Runs `one.test.ts` of the fixture as CI does, in a process of its own, as Vite+ needs. */
  const run = async () => {
    const script = `import { cachedTest } from ${JSON.stringify(join(repository, "scripts/test-cache.ts"))}
process.exit(await cachedTest(["one.test.ts"], ${JSON.stringify(root)}))`
    const result = await $`${process.execPath} -e ${script}`.quiet().nothrow()
    return {
      code: result.exitCode,
      repeated: result.stdout.toString().includes("cache hit, replaying"),
    }
  }

  test("is repeated until a file the test read changes, and a failure is not saved", async () => {
    mkdirSync(join(root, "node_modules"))
    symlinkSync(
      join(repository, "node_modules/vite-plus"),
      join(root, "node_modules/vite-plus"),
      process.platform === "win32" ? "junction" : "dir",
    )
    copyFileSync(join(repository, "vite.config.ts"), join(root, "vite.config.ts"))
    writeFileSync(join(root, "package.json"), '{ "name": "fixture", "private": true }')
    writeFileSync(join(root, "value.txt"), "1")
    writeFileSync(
      join(root, "one.test.ts"),
      `import { expect, test } from "bun:test"
test("reads", async () => expect(await Bun.file("value.txt").text()).toBe("1"))`,
    )
    expect(await run()).toEqual({ code: 0, repeated: false })
    expect(await run()).toEqual({ code: 0, repeated: true })
    writeFileSync(join(root, "value.txt"), "2")
    expect(await run()).toEqual({ code: 1, repeated: false })
    expect(await run()).toEqual({ code: 1, repeated: false })
  }, 60_000)
})
