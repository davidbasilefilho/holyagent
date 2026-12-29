import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"

import { claudeConfigDirectory } from "@holyagent/core/setup/environment.ts"
import { Effect } from "effect"

import { workflowsAvailable } from "../src/cli/config.ts"

describe("the user's Claude Code settings folder", () => {
  test("CLAUDE_CONFIG_DIR wins, then HOME, then the operating system's home", () => {
    expect(claudeConfigDirectory({ CLAUDE_CONFIG_DIR: "/cfg", HOME: "/h" })).toBe("/cfg")
    expect(claudeConfigDirectory({ HOME: "/h" })).toBe(join("/h", ".claude"))
    expect(claudeConfigDirectory({}, () => "/os-home")).toBe(join("/os-home", ".claude"))
    expect(claudeConfigDirectory({})).toBe(join(homedir(), ".claude"))
    expect(claudeConfigDirectory({ HOME: "", CLAUDE_CONFIG_DIR: "" }, () => "/fallback")).toBe(
      join("/fallback", ".claude"),
    )
  })

  test("workflows read the same explicit or HOME profile as setup", async () => {
    const config = await mkdtemp(join(tmpdir(), "holyagent-claude-config-"))
    const project = await mkdtemp(join(tmpdir(), "holyagent-claude-project-"))
    try {
      await writeFile(join(config, "settings.json"), '{"disableWorkflows":true}')
      expect(
        await Effect.runPromise(workflowsAvailable({ CLAUDE_CONFIG_DIR: config }, project)),
      ).toBe(false)
      const native = { HOME: config }
      expect(await Effect.runPromise(workflowsAvailable(native, project))).toBe(true)
      await mkdir(join(config, ".claude"))
      await writeFile(join(config, ".claude", "settings.json"), '{"enableWorkflows":false}')
      expect(await Effect.runPromise(workflowsAvailable(native, project))).toBe(false)
    } finally {
      await Promise.all([
        rm(config, { recursive: true, force: true }),
        rm(project, { recursive: true, force: true }),
      ])
    }
  })
})
