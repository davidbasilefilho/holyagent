import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

import type { Context } from "@holyagent/core"
import { Effect } from "effect"

import { CAPABILITIES } from "../src/native/catalog.ts"
import { HILLCLIMB_STATE_MODE_NOTICE } from "../src/native/hillclimb.ts"
import { cleanup, GIT_ENV, initRepo, scratch, seed, sh } from "./vcs-fixtures.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))
afterEach(cleanup)

const draft = {
  name: "faster-build",
  title: "Faster build",
  trigger: "the build is slow and the work is to make it faster",
  objective: "Cut the build time without changing what it produces.",
  criteria: [
    {
      text: "The build takes under 30 seconds on a clean checkout",
      source: "user",
      kind: "metric",
      checks: ["k1"],
    },
  ],
  checks: [{ id: "k1", judges: "the build time", how: "command", command: "bun run build" }],
  levers: ["the bundler options"],
  frozen: [],
  stop: { target: "the build takes under 30 seconds" },
  record: "docs/faster-build",
}

const supported = (name: string) => {
  const capability = CAPABILITIES[name]
  if (capability?.kind !== "supported") throw new Error(`${name} is not a supported native call`)
  return capability
}

const contextIn = async (mode?: string): Promise<Context> => {
  const dir = await initRepo()
  await seed(dir, { "a.txt": "a\n" })
  if (mode !== undefined) await sh(dir, ["git", "config", "holyagent.stateMode", mode])
  const home = await scratch("holyagent-hillclimb-home-")
  return {
    cwd: dir,
    env: { HOME: home, ...GIT_ENV },
    host: "pi",
    authorize: () => true,
    execution: { host: "pi", workflowsAvailable: false },
  }
}

describe("the native hillclimb calls", () => {
  test("classify every hillclimb command: approval stays with the CLI, the rest are tools", () => {
    for (const name of [
      "hillclimb save",
      "hillclimb list",
      "hillclimb show",
      "hillclimb remove",
      "hillclimb start",
    ])
      expect(CAPABILITIES[name]?.kind, name).toBe("supported")
    const approve = CAPABILITIES["hillclimb approve"]
    expect(approve?.kind).toBe("unsupported")
    expect(approve?.kind === "unsupported" ? approve.reason : "").toContain("user's own words")
  })

  test("a native save saves, approves and generates the skill, and carries the notice while the mode is unset", async () => {
    const context = await contextIn()

    const saved = (await Effect.runPromise(
      supported("hillclimb save").run(context, draft),
    )) as Record<string, unknown>

    expect(saved).toMatchObject({
      name: "faster-build",
      state: "approved",
      skillChanged: true,
      read: ".agents/skills/hillclimb-faster-build/SKILL.md",
      notice: HILLCLIMB_STATE_MODE_NOTICE,
    })
    expect(await readFile(join(context.cwd, String(saved["read"])), "utf8")).toContain(
      "name: hillclimb-faster-build",
    )
  })
})
