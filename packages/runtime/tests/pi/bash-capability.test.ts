import { describe, expect, test } from "bun:test"

import type { Config } from "@holyagent/core/config/schema.ts"
import {
  BILLION_CONTEXT_GUARDRAILS_FILE,
  BILLION_CONTEXT_GUARDRAILS_OFF,
} from "@holyagent/core/pi/bash/guardrails.ts"
import { justBashEnvironment, justBashOn } from "@holyagent/core/pi/bash/settings.ts"
import { toolArgs, toolSettings } from "@holyagent/core/pi/tools.ts"

import { DEFAULT_CONFIG } from "../config/defaults.ts"

const withBash = (justBash: boolean, enable = true): Config => ({
  ...DEFAULT_CONFIG,
  pi: { ...DEFAULT_CONFIG.pi, enable, features: { ...DEFAULT_CONFIG.pi.features, justBash } },
})

describe("the just-bash capability entry", () => {
  test("sets Billion Context's guardrails in its file, only while Billion Context is on", () => {
    const patches = (config: Config) =>
      toolSettings(config).filter(
        (patch) => "guardrails" in patch.content && patch.file.includes("billion-context"),
      )
    expect(patches(withBash(true)).map((patch) => patch.content)).toEqual([
      BILLION_CONTEXT_GUARDRAILS_FILE,
    ])
    expect(patches(withBash(false))).toEqual([])
    expect(patches(withBash(true, false))).toEqual([])
    const noCompression: Config = {
      ...DEFAULT_CONFIG,
      pi: {
        ...DEFAULT_CONFIG.pi,
        features: { ...DEFAULT_CONFIG.pi.features, contextCompression: false },
      },
    }
    expect(patches(noCompression)).toEqual([])
  })
})

describe("Billion Context's bash guardrails", () => {
  test("are turned off in the environment of the root and every specialist while the shell is on", () => {
    expect(justBashOn(withBash(true))).toBe(true)
    expect(justBashEnvironment(withBash(true))).toEqual(BILLION_CONTEXT_GUARDRAILS_OFF)
    for (const key of ["root", "Explorer.map", "Worker.implementation"] as const)
      expect(toolArgs(withBash(true), key).env).toMatchObject(BILLION_CONTEXT_GUARDRAILS_OFF)
  })

  test("are left as they are while the capability or the extension is off", () => {
    for (const config of [withBash(false), withBash(true, false)]) {
      expect(justBashOn(config)).toBe(false)
      expect(justBashEnvironment(config)).toEqual({})
    }
    for (const name of Object.keys(BILLION_CONTEXT_GUARDRAILS_OFF))
      expect(toolArgs(withBash(false), "root").env).not.toHaveProperty(name)
  })
})
