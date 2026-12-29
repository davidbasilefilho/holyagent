import { describe, expect, test } from "bun:test"
import { cp, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { DistributionError } from "../../../runtime/src/instructions/distribution.ts"
import {
  checkStandaloneSkills,
  standaloneSkillFiles,
} from "../../../runtime/src/instructions/skills.ts"
import { verifyClaudeDistribution } from "../src/distribution.ts"
import { DIST_DIRECTORY, generatedNote, ROOT_PLUGIN_DIRECTORY } from "../src/files.ts"
import { fresh } from "./built.ts"

describe("standaloneSkillFiles", () => {
  test("fails when a standalone skill names a root-internal skill, another plugin's skill or a specialist", async () => {
    for (const [leak, word] of [
      ["Then load `project-records`.", "`project-records`"],
      ["Then load `commits-and-pull-requests`.", "`commits-and-pull-requests`"],
      ["Hand it to a specialist.", "specialist"],
    ] as const) {
      const standalone = await Effect.runPromise(standaloneSkillFiles("claude-5.6", generatedNote))
      const files = standalone.map((file) =>
        file.path === "hillclimb/SKILL.md"
          ? { ...file, content: `${file.content}\n${leak}\n` }
          : file,
      )
      const failure = await Effect.runPromise(Effect.flip(checkStandaloneSkills(files)))
      expect(String(failure.cause)).toContain(`names the root: ${word}`)
    }
  })
})

describe("the plugin layout", () => {
  test("the build check fails when a plugin.json appears nested inside a plugin folder", async () => {
    const root = await mkdtemp(join(tmpdir(), "holyagent-nested-"))
    try {
      await cp(join(await fresh(), DIST_DIRECTORY), join(root, DIST_DIRECTORY), { recursive: true })
      await Effect.runPromise(verifyClaudeDistribution(root))
      await Bun.write(
        join(root, ROOT_PLUGIN_DIRECTORY, "standalone/design/.claude-plugin/plugin.json"),
        "{}",
      )
      const error = await Effect.runPromise(Effect.flip(verifyClaudeDistribution(root)))
      expect(error).toBeInstanceOf(DistributionError)
      expect(error instanceof DistributionError ? error.problems : []).toEqual([
        "nested plugin: holyagent/standalone/design/.claude-plugin/plugin.json",
      ])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
