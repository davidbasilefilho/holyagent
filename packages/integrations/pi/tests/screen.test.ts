import { describe, expect, test } from "bun:test"

import { CUA_DRIVER_NAME, CUA_DRIVER_SERVER } from "@holyagent/core/config/capabilities.ts"
import { defaultConfig } from "@holyagent/core/config/schema.ts"
import { Effect } from "effect"

import { refuseUnassignedDesktop, registerScreenServers, screenServers } from "../src/screen.ts"

const DEFAULTS = await Effect.runPromise(defaultConfig)
const withFeatures = (features: Record<string, unknown>) => ({
  ...DEFAULTS,
  pi: { ...DEFAULTS.pi, features: { ...DEFAULTS.pi.features, ...features } },
})

describe("the servers a screen specialist registers", () => {
  test("a switched-off capability adds none, and neither does the MCP extension being off", () => {
    expect(screenServers(withFeatures({ browserUse: false }), "normal")).toEqual([
      CUA_DRIVER_SERVER,
    ])
    expect(screenServers(withFeatures({ browserUse: false }), "headless")).toEqual([])
    // Pi's MCP extension runs the servers: with `--no-mcp` there is nothing to register them with.
    expect(screenServers(withFeatures({ mcp: false }), "normal")).toEqual([])
    expect(screenServers(withFeatures({ mcp: false }), "headless")).toEqual([])
  })
})

describe("registering them", () => {
  const NEUTRAL = "/home/user"
  // The launcher the extension supplies: Bun on the bundled runtime's `browser-server` command.
  const LAUNCH = () => ({ command: "/bin/bun", args: ["holyagent.js", "browser-server"] })
  const recorder = (fail?: (name: string) => Error | undefined) => {
    const calls: Array<{ name: string; config: unknown }> = []
    return {
      calls,
      register: (name: string, config: unknown) => {
        const error = fail?.(name)
        if (error !== undefined) throw error
        calls.push({ name, config })
      },
    }
  }

  test("only graphical visual specialists register the official desktop transport", () => {
    for (const [agent, authorized] of [
      ["default-visual", true],
      ["default-inspector-screen", true],
      ["default-writer-screen", false],
      ["default-visual-headless-screen", false],
      [undefined, false],
    ] as const) {
      const { calls, register } = recorder()
      registerScreenServers(register, agent, [CUA_DRIVER_SERVER], NEUTRAL, LAUNCH)
      expect(calls).toHaveLength(authorized ? 1 : 0)
      if (authorized)
        expect(calls[0]).toMatchObject({
          name: CUA_DRIVER_NAME,
          config: {
            command: "cua-driver",
            args: ["mcp"],
            cwd: NEUTRAL,
            exposure: "hidden",
            toolExposure: { get_window_state: "direct" },
          },
        })
    }
    const event = (tool: string) => ({ toolName: `mcp__${CUA_DRIVER_NAME}__${tool}` })
    expect(refuseUnassignedDesktop(event("get_window_state"), true)).toBeUndefined()
    expect(refuseUnassignedDesktop(event("get_window_state"), false)?.block).toBe(true)
    expect(refuseUnassignedDesktop(event("install_extension"), true)?.block).toBe(true)
    expect(refuseUnassignedDesktop(event("run_script"), true)?.block).toBe(true)
    expect(refuseUnassignedDesktop({ toolName: "computer_use_click" }, true)?.block).toBe(true)
  })
})
