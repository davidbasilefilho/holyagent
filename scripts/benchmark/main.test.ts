import { describe, expect, test } from "bun:test"
import { parseArgs } from "node:util"

import { RUN_OPTIONS } from "./main.ts"
import { DEFAULT_TYPE, isTypeId } from "./types/registry.ts"

describe("the run command's defaults", () => {
  const { values } = parseArgs({ args: [], options: RUN_OPTIONS, strict: true })

  test("a session may run for 90 minutes, and a plan limit is waited out for up to one 5-hour window", () => {
    expect(values["timeout-minutes"]).toBe("90")
    expect(Number(values["max-wait-minutes"])).toBeGreaterThanOrEqual(5 * 60)
  })

  test("a round reuses a stored baseline and runs a preflight unless told not to", () => {
    expect(values["no-reuse"]).toBe(false)
    expect(values["skip-preflight"]).toBe(false)
    expect(values["preflight-model"]).toBe("haiku")
    const given = parseArgs({
      args: ["--no-reuse", "--skip-preflight", "--preflight-model", "sonnet"],
      options: RUN_OPTIONS,
      strict: true,
    }).values
    expect(given["no-reuse"]).toBe(true)
    expect(given["skip-preflight"]).toBe(true)
    expect(given["preflight-model"]).toBe("sonnet")
  })

  test("--timeout-minutes and --max-wait-minutes set both limits", () => {
    const given = parseArgs({
      args: ["--timeout-minutes", "120", "--max-wait-minutes", "0"],
      options: RUN_OPTIONS,
      strict: true,
    }).values
    expect(given["timeout-minutes"]).toBe("120")
    expect(given["max-wait-minutes"]).toBe("0")
  })

  test("a round is of the web type unless --type names another registered one", () => {
    expect(values.type).toBe(DEFAULT_TYPE)
    expect(DEFAULT_TYPE).toBe("web")
    const given = parseArgs({ args: ["--type", "tui"], options: RUN_OPTIONS, strict: true }).values
    expect(given.type).toBe("tui")
    expect(isTypeId(given.type)).toBe(true)
    expect(isTypeId("print")).toBe(false)
  })
})
