import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { AGENT_PROFILE } from "../src/cli/agent-commands.ts"
import { CODEX_CLOUD_SETUP } from "../src/cli/codex-cloud.ts"
import { COMMANDS } from "../src/cli/commands.ts"
import { runWith } from "../src/cli/engine.ts"
import { HOOK_PROFILE } from "../src/cli/hook-commands.ts"
import { run } from "../src/cli/program.ts"
import type { Host } from "../src/cli/types.ts"

const host = (cwd: string): Host => ({
  cwd,
  env: { HOME: cwd },
  stdin: Effect.succeed(""),
})

describe("the entries that load only the commands of their surface", () => {
  test("the agent profile is the full command set without setup, doctor, hook and browser-server, and then the Codex cloud setup", () => {
    const expected = [
      ...COMMANDS.filter(
        ({ path: [group] }) =>
          group !== "setup" && group !== "doctor" && group !== "hook" && group !== "browser-server",
      ),
      CODEX_CLOUD_SETUP,
    ]
    expect(AGENT_PROFILE.commands.map(({ path }) => path.join(" "))).toEqual(
      expected.map(({ path }) => path.join(" ")),
    )
    for (const [at, command] of expected.entries()) expect(AGENT_PROFILE.commands[at]).toBe(command)
  })

  test("the hook profile is exactly the hook group of the full command set", () => {
    const hooks = COMMANDS.filter(({ path: [group] }) => group === "hook")
    expect(hooks.length).toBeGreaterThan(0)
    expect(HOOK_PROFILE.commands).toHaveLength(hooks.length)
    for (const [at, command] of hooks.entries()) expect(HOOK_PROFILE.commands[at]).toBe(command)
  })

  test("the hook profile answers help and an unknown hook exactly as the full command set does", async () => {
    for (const argv of [
      ["hook"],
      ["hook", "--help"],
      ["hook", "nonsense"],
      ["hook", "subagent-start", "--help"],
    ]) {
      const lean = await Effect.runPromise(runWith(argv, host(process.cwd()), "host", HOOK_PROFILE))
      const full = await Effect.runPromise(run(argv, host(process.cwd()), "host"))
      expect({ argv, ...lean }).toEqual({ argv, ...full })
    }
  })

  test("the handoff command no longer exists on any surface", async () => {
    expect(COMMANDS.some(({ path }) => path[0] === "handoff")).toBe(false)
    const result = await Effect.runPromise(run(["handoff"], host(process.cwd()), "agent"))
    expect(result.code).toBe(2)
    expect(result.stdout).toContain("Unknown command handoff")
  })
})
