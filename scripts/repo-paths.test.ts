import { describe, expect, test } from "bun:test"
import { resolve } from "node:path"

import { $ } from "bun"

import { MAX_PATH_LENGTH, trackedPaths, violations } from "./repo-paths.ts"

const repoRoot = resolve(import.meta.dir, "..")

/** True when `repoRoot` is the top of a git work tree, false for a `git archive` export. */
const isWorkTreeRoot = async (): Promise<boolean> => {
  const prefix = await $`git rev-parse --show-prefix`.cwd(repoRoot).quiet().nothrow()
  return prefix.exitCode === 0 && prefix.stdout.toString().trim() === ""
}

describe("violations", () => {
  test("accepts a path of exactly the limit and rejects one character more", () => {
    expect(violations(["a".repeat(MAX_PATH_LENGTH)])).toEqual([])
    expect(violations(["a".repeat(MAX_PATH_LENGTH + 1)])).toHaveLength(1)
  })

  test("rejects any path under .holyagent/ but the project settings, and accepts lookalikes", () => {
    expect(violations([".holyagent/config.json"])).toEqual([])
    expect(violations([".holyagent/intents/a.json", ".holyagent/config.json.bak"])).toHaveLength(2)
    expect(violations([".holyagentx/config.json", "docs/.holyagent"])).toEqual([])
  })
})

describe.skipIf(!(await isWorkTreeRoot()))("this repository", () => {
  test("tracks no path over the limit and nothing under .holyagent/ but its settings", async () => {
    expect(violations(await trackedPaths(repoRoot))).toEqual([])
  })
})
