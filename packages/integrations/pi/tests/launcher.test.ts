import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { PROCESS_TIMEOUT_MS } from "../../../runtime/tests/fixtures.ts"
import packageJson from "../package.json" with { type: "json" }
import { DIST_DIRECTORY, REPOSITORY } from "../src/files.ts"
import { removeTemporary } from "./temp-folder.ts"

const scripts = join(REPOSITORY, DIST_DIRECTORY, "scripts")

/**
 * Runs a launcher under Node with no Bun on `PATH` and an empty `BUN_INSTALL`, so neither the
 * lookup by name nor the install-folder fallback finds Bun and the launcher falls back to Node.
 */
const withoutBun = async (launcher: string) => {
  const node = Bun.which("node")
  if (node === null) return undefined
  const empty = await mkdtemp(join(tmpdir(), "holyagent-launcher-"))
  try {
    const child = Bun.spawn([node, join(scripts, launcher), "--version"], {
      env: { PATH: empty, BUN_INSTALL: empty, SystemRoot: process.env["SystemRoot"] ?? "" },
      stdout: "pipe",
      stderr: "pipe",
    })
    return {
      stdout: await new Response(child.stdout).text(),
      stderr: await new Response(child.stderr).text(),
      code: await child.exited,
    }
  } finally {
    await removeTemporary(empty)
  }
}

describe("the package launchers without a Bun runtime", () => {
  test(
    "the agent CLI runs its bundle on Node and answers as it does on Bun",
    async () => {
      const run = await withoutBun("holyagent-cli-bin.js")
      if (run === undefined) return
      expect(run).toEqual({ stdout: `version: ${packageJson.version}\n`, stderr: "", code: 0 })
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "the public CLI runs its bundle on Node and answers as it does on Bun",
    async () => {
      const run = await withoutBun("holyagent-public-bin.js")
      if (run === undefined) return
      expect(run).toEqual({ stdout: `${packageJson.version}\n`, stderr: "", code: 0 })
    },
    PROCESS_TIMEOUT_MS,
  )
})
