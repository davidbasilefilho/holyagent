import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { $ } from "bun"

import { RUN_OPTIONS } from "./main.ts"

describe("the run command's defaults", () => {
  const { values } = parseArgs({ args: [], options: RUN_OPTIONS, strict: true })

  test("a session may run for 90 minutes, and a plan limit is waited out for up to one 5-hour window", () => {
    expect(values["timeout-minutes"]).toBe("90")
    expect(Number(values["max-wait-minutes"])).toBeGreaterThanOrEqual(5 * 60)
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
})

describe("the publish command's credentials", () => {
  const main = join(import.meta.dir, "main.ts")
  // An explicit environment: the command must find nothing but what the test gives it.
  const publishWith = async (variables: Record<string, string>, ...args: Array<string>) => {
    const result = await $`${process.execPath} ${main} publish ${args}`
      .env({ PATH: process.env["PATH"] ?? "", ...variables })
      .nothrow()
      .quiet()
    return {
      code: result.exitCode,
      stderr: result.stderr.toString(),
      stdout: result.stdout.toString(),
    }
  }

  test("with no token it fails before any request, naming the missing variable", async () => {
    const result = await publishWith({}, "--all", "--account", "0".repeat(32))
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("CLOUDFLARE_API_TOKEN")
    expect(result.stdout).toBe("")
  })

  test("with a token but no account it names the missing account, and never prints the token", async () => {
    const token = "token-value-that-must-stay-secret"
    const result = await publishWith({ CLOUDFLARE_API_TOKEN: token }, "--all")
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("CLOUDFLARE_ACCOUNT_ID")
    expect(result.stderr).not.toContain(token)
    expect(result.stdout).not.toContain(token)
  })

  test("a round selection is required", async () => {
    const result = await publishWith({})
    expect(result.code).toBe(1)
    expect(result.stderr).toContain("--round")
  })
})
