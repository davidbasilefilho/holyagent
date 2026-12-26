import { describe, expect, test } from "bun:test"

import { CUA_DRIVER_NAME, CUA_DRIVER_SERVER } from "@holyagent/core/config/capabilities.ts"
import { piPackageSpecifier } from "@holyagent/core/config/pi-packages.ts"
import { defaultConfig } from "@holyagent/core/config/schema.ts"
import { HEADLESS_SCREEN_AGENT_SUFFIX, SCREEN_AGENT_SUFFIX } from "@holyagent/core/domain/route.ts"
import { Effect } from "effect"

import {
  refuseUnassignedDesktop,
  registerScreenServers,
  screenServers,
  withoutBrowserUseInT3,
} from "../src/screen.ts"
import { SCREEN_SPECIALIST_NAMES, SPECIALIST_NAMES } from "../src/specialists.ts"

const DEFAULTS = await Effect.runPromise(defaultConfig)
const withFeatures = (features: Record<string, unknown>) => ({
  ...DEFAULTS,
  pi: { ...DEFAULTS.pi, features: { ...DEFAULTS.pi.features, ...features } },
})

const REGISTRY = ["--registry=https://registry.npmjs.org/"]
const BROWSE = {
  name: "browse",
  command: "npx",
  args: [
    ...REGISTRY,
    "--@opencode:registry=https://registry.npmjs.org/",
    "-y",
    `@opencode/browse@${piPackageSpecifier("@opencode/browse")}`,
    "mcp",
  ],
}

test("every specialist may launch in both screen forms, under the names its agent files carry", () => {
  expect(SCREEN_SPECIALIST_NAMES).toEqual(
    SPECIALIST_NAMES.flatMap((name) => [
      `${name}${SCREEN_AGENT_SUFFIX}`,
      `${name}${HEADLESS_SCREEN_AGENT_SUFFIX}`,
    ]),
  )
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

describe("the servers in a session T3 hosts", () => {
  test("the normal form's browse stays", () => {
    expect(withoutBrowserUseInT3(screenServers(DEFAULTS, "normal"), true)).toEqual([
      CUA_DRIVER_SERVER,
      BROWSE,
    ])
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
      ["worker-visual", true],
      ["reviewer-visual-screen", true],
      ["worker-implementation-screen", false],
      ["worker-visual-headless-screen", false],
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

  test("a failure is returned with the server's name and the others still register", () => {
    const { calls, register } = recorder((name) =>
      name === "first" ? new Error("invalid name") : undefined,
    )
    const result = registerScreenServers(
      register,
      "explorer-map-screen",
      [
        { name: "first", command: "a", args: [] },
        { name: "second", command: "b", args: ["x"] },
      ],
      NEUTRAL,
      LAUNCH,
    )
    expect(result).toEqual({ registered: ["second"], failures: ["first: invalid name"] })
    expect(calls).toEqual([{ name: "second", config: { command: "b", args: ["x"] } }])
  })
})
