import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { PROCESS_TIMEOUT_MS } from "../../../runtime/tests/fixtures.ts"
import { DIST_DIRECTORY, REPOSITORY } from "../src/files.ts"
import { removeTemporary } from "./temp-folder.ts"

const scripts = join(REPOSITORY, DIST_DIRECTORY, "scripts")

/**
 * Runs a launcher under Node with no Bun on `PATH` and an empty `BUN_INSTALL`, so neither the
 * lookup by name nor the install-folder fallback finds a runtime.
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
    "the agent CLI answers with one RuntimeUnavailable record on stdout and exits 4",
    async () => {
      const run = await withoutBun("holyagent-cli-bin.js")
      if (run === undefined) return
      expect(run).toEqual({
        stdout:
          "error:\n  tag: RuntimeUnavailable\n  message: Could not run the HolyAgent Bun runtime\n  hint: Install Bun and reopen your terminal.\n  code: 4\n",
        stderr: "",
        code: 4,
      })
    },
    PROCESS_TIMEOUT_MS,
  )

  test(
    "the public CLI says on stderr that Bun is missing and exits 4",
    async () => {
      const run = await withoutBun("holyagent-public-bin.js")
      if (run === undefined) return
      expect(run).toEqual({
        stdout: "",
        stderr: "Could not run Bun. Install Bun and reopen your terminal.\n",
        code: 4,
      })
    },
    PROCESS_TIMEOUT_MS,
  )
})
