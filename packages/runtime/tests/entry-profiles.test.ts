import { describe, expect, test } from "bun:test"

import { AGENT_PROFILE } from "../src/cli/agent-commands.ts"
import { AGY_SESSION_START, AGY_STOP, AGY_TOOL_GATE } from "../src/cli/agy-session-hook.ts"
import { CODEX_CLOUD_SETUP } from "../src/cli/codex-cloud.ts"
import { COMMANDS } from "../src/cli/commands.ts"
import { HOOK_PROFILE } from "../src/cli/hook-commands.ts"
import { SETUP_STATUS } from "../src/cli/setup-status.ts"

describe("the entries that load only the commands of their surface", () => {
  test("the agent profile is the full command set without setup, doctor, hook and browser-server, and then the Codex cloud setup, setup status and the hooks of agy", () => {
    const expected = [
      ...COMMANDS.filter(
        ({ path: [group] }) =>
          group !== "setup" && group !== "doctor" && group !== "hook" && group !== "browser-server",
      ),
      CODEX_CLOUD_SETUP,
      SETUP_STATUS,
      AGY_SESSION_START,
      AGY_TOOL_GATE,
      AGY_STOP,
    ]
    expect(AGENT_PROFILE.commands.map(({ path }) => path.join(" "))).toEqual(
      expected.map(({ path }) => path.join(" ")),
    )
    for (const [at, command] of expected.entries()) expect(AGENT_PROFILE.commands[at]).toBe(command)
  })

  test("the hook profile is the telemetry and hook groups of the full command set, in its order", () => {
    // `telemetry usage` and `telemetry context` load heavier modules and stay out of the hook entry.
    const expected = COMMANDS.filter(
      ({ path: [group, sub] }) =>
        group === "hook" || (group === "telemetry" && sub !== "usage" && sub !== "context"),
    )
    expect(expected.filter(({ path: [group] }) => group === "hook").length).toBeGreaterThan(0)
    expect(expected.filter(({ path: [group] }) => group === "telemetry").length).toBeGreaterThan(0)
    expect(HOOK_PROFILE.commands).toHaveLength(expected.length)
    for (const [at, command] of expected.entries()) expect(HOOK_PROFILE.commands[at]).toBe(command)
  })
})
