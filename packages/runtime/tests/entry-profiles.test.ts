import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { AGENT_PROFILE } from "../src/cli/agent-commands.ts"
import { AGY_SESSION_START } from "../src/cli/agy-session-hook.ts"
import { CODEX_CLOUD_SETUP } from "../src/cli/codex-cloud.ts"
import { COMMANDS } from "../src/cli/commands.ts"
import { type Profile, runWith } from "../src/cli/engine.ts"
import { HOOK_PROFILE } from "../src/cli/hook-commands.ts"
import { run } from "../src/cli/program.ts"
import { SETUP_STATUS } from "../src/cli/setup-status.ts"
import type { Host } from "../src/cli/types.ts"

const host = (cwd: string): Host => ({
  cwd,
  env: { HOME: cwd },
  stdin: Effect.succeed(""),
})

describe("the entries that load only the commands of their surface", () => {
  test("the agent profile is the full command set without setup, doctor, hook and browser-server, and then the Codex cloud setup, setup status and the hook of agy", () => {
    const expected = [
      ...COMMANDS.filter(
        ({ path: [group] }) =>
          group !== "setup" && group !== "doctor" && group !== "hook" && group !== "browser-server",
      ),
      CODEX_CLOUD_SETUP,
      SETUP_STATUS,
      AGY_SESSION_START,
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

  test("the agent profile runs the lease and the telemetry commands the full set has", () => {
    const names = AGENT_PROFILE.commands.map(({ path }) => path.join(" "))
    expect(names).toContain("lease run")
    expect(names).toContain("telemetry")
    for (const sub of ["remote", "on", "off", "sync", "report"])
      expect(names).toContain(`telemetry ${sub}`)
    for (const name of ["telemetry usage", "telemetry context"]) expect(names).toContain(name)
    // The hook entry carries the telemetry report, which loads its modules when it runs, and no more.
    const hooks = HOOK_PROFILE.commands.map(({ path }) => path.join(" "))
    expect(hooks).toContain("telemetry report")
    expect(hooks).not.toContain("telemetry usage")
    expect(hooks).not.toContain("telemetry context")
    // The top-level names are gone from every profile.
    for (const list of [names, hooks, COMMANDS.map(({ path }) => path.join(" "))])
      for (const old of ["usage", "context"]) expect(list).not.toContain(old)
  })

  test("the hook profile answers help and an unknown hook exactly as the full command set does", async () => {
    for (const argv of [
      ["hook"],
      ["hook", "--help"],
      ["hook", "nonsense"],
      ["hook", "stop-reminder", "--help"],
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

  test("the lease and telemetry commands answer through each entry's profile exactly as through the full command set", async () => {
    const home = await mkdtemp(join(tmpdir(), "holyagent-profile-telemetry-"))
    const cases: ReadonlyArray<readonly [Profile, "agent" | "host", string[]]> = [
      ...[
        ["lease", "run"],
        ["lease", "run", "--help"],
        ["help", "lease"],
        [
          "lease",
          "run",
          "--",
          process.execPath,
          "-e",
          "process.stdout.write('out');process.exit(3)",
        ],
        ["telemetry"],
        ["telemetry", "--help"],
        ["telemetry", "remote", "file:///tmp/x"],
        ["telemetry", "remote"],
        ["telemetry", "off"],
        ["telemetry", "off", "--user-answer", "Yes, stop recording"],
        ["telemetry"],
        ["telemetry", "on", "--user-answer", "Yes, record again"],
        ["telemetry", "sync", "extra"],
      ].map((argv) => [AGENT_PROFILE, "agent", argv] as const),
      ...[
        ["telemetry"],
        ["telemetry", "--help"],
        ["telemetry", "remote", "http://example.com/x"],
        ["telemetry", "off"],
        ["telemetry"],
        ["telemetry", "on"],
      ].map((argv) => [HOOK_PROFILE, "host", argv] as const),
    ]
    try {
      for (const [profile, surface, argv] of cases) {
        const given = (): Host => ({
          cwd: home,
          env: { HOME: home, TMPDIR: home },
          stdin: Effect.succeed(""),
        })
        const lean = await Effect.runPromise(runWith(argv, given(), surface, profile))
        const full = await Effect.runPromise(run(argv, given(), surface))
        expect({ argv, ...lean }).toEqual({ argv, ...full })
      }
      // Not vacuous: the lease ran the command and passed its exit code through.
      const ran = await Effect.runPromise(
        runWith(
          [
            "lease",
            "run",
            "--",
            process.execPath,
            "-e",
            "process.stdout.write('out');process.exit(3)",
          ],
          { cwd: home, env: { HOME: home, TMPDIR: home }, stdin: Effect.succeed("") },
          "agent",
          AGENT_PROFILE,
        ),
      )
      expect(ran.code).toBe(3)
      expect(ran.stdout).toContain("out")
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })
})
