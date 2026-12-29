import { afterAll, describe, expect, test } from "bun:test"
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { isolatedGitEnv } from "./git.ts"
import { digestedTest, digestsOf, partOf } from "./test-cache.ts"
import { buildGraph, type Graph } from "./test-graph.ts"
import { bunTest } from "./test-impact.ts"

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
      "dir",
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

describe("a result saved by the files a test can reach", () => {
  test("is known until one of them changes, and a failure is not saved", async () => {
    const root = mkdtempSync(join(tmpdir(), "holyagent-test-digest-"))
    try {
      const files = ["one.test.ts", "two.test.ts"]
      const reads = (value: string) =>
        `import { expect, test } from "bun:test"\n\nimport { value } from "./${value}.ts"\n\ntest("reads", () => expect(value).toBe(1))\n`
      writeFileSync(join(root, "package.json"), '{ "name": "fixture", "private": true }')
      writeFileSync(join(root, "a.ts"), "export const value = 1\n")
      writeFileSync(join(root, "b.ts"), "export const value = 1\n")
      writeFileSync(join(root, "one.test.ts"), reads("a"))
      writeFileSync(join(root, "two.test.ts"), reads("b"))
      await $`git init --quiet && git add -A`.cwd(root).env({ ...process.env, ...isolatedGitEnv })
      /** The exit code and the test files that ran. */
      const run = async () => {
        const graph = await Effect.runPromise(buildGraph(root))
        const ran: string[] = []
        const code = await digestedTest(
          files,
          root,
          await digestsOf(files, root, graph),
          (args) => {
            ran.push(...args.filter((arg) => arg.startsWith("./")))
            return bunTest(args, true, root)
          },
        )
        return { code, ran }
      }
      expect(await run()).toEqual({ code: 0, ran: ["./one.test.ts", "./two.test.ts"] })
      expect(await run()).toEqual({ code: 0, ran: [] })
      writeFileSync(join(root, "a.ts"), "export const value = 2\n")
      writeFileSync(join(root, "b.ts"), "export const value = 1 // edited\n")
      expect(await run()).toEqual({ code: 1, ran: ["./one.test.ts", "./two.test.ts"] })
      expect(await run()).toEqual({ code: 1, ran: ["./one.test.ts"] })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 60_000)

  test("follows a link to a folder to the files in it", async () => {
    const root = mkdtempSync(join(tmpdir(), "holyagent-test-digest-"))
    try {
      mkdirSync(join(root, "real"))
      writeFileSync(join(root, "real/a.txt"), "1")
      symlinkSync("real", join(root, "link"), "dir")
      const graph = {
        files: new Set(["link", "one.test.ts", "real/a.txt"]),
        edges: new Map([["one.test.ts", new Set(["link"])]]),
        scanning: new Set<string>(),
      } as never as Graph
      writeFileSync(join(root, "one.test.ts"), "")
      const digest = async () => (await digestsOf(["one.test.ts"], root, graph)).get("one.test.ts")
      const before = await digest()
      expect(await digest()).toBe(before)
      writeFileSync(join(root, "real/a.txt"), "2")
      expect(await digest()).not.toBe(before)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test("is never known for a test that has no digest", async () => {
    const root = mkdtempSync(join(tmpdir(), "holyagent-test-digest-"))
    try {
      const calls: ReadonlyArray<string>[] = []
      const run = (args: ReadonlyArray<string>) => (calls.push(args), Promise.resolve(0))
      await digestedTest(["one.test.ts"], root, new Map(), run)
      await digestedTest(["one.test.ts"], root, new Map(), run)
      expect(calls).toHaveLength(2)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
