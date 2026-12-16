import { describe, expect, test } from "bun:test"

import { $ } from "bun"

import { migratedD1 } from "./d1.ts"
import { GITHUB, NO_ROWS, rowCounts, workerCall } from "./worker.ts"

/**
 * Better Auth reads `NODE_ENV` once, when its module loads, and skips its callback URL check while
 * it is `test`. A test process cannot change that for itself, so outside production this file runs
 * itself in a child process whose `NODE_ENV` is `production` and expects the checks below to pass.
 */
if (process.env["NODE_ENV"] === "production") {
  describe("Better Auth in production", () => {
    test("refuses a callback URL on another site and accepts one on this site", async () => {
      const binding = await migratedD1()
      const call = workerCall({ DB: binding, ...GITHUB })
      const bad = await call("POST", "/api/auth/sign-in/social", {
        body: { provider: "github", callbackURL: "https://evil.example/steal" },
      })
      expect(bad.status).toBe(403)
      expect(bad.headers.getSetCookie().join("")).not.toContain("oauth_state")
      const good = await call("POST", "/api/auth/sign-in/social", {
        body: { provider: "github", callbackURL: "/" },
      })
      expect(good.status).toBe(200)
      expect(rowCounts(binding)).toEqual(NO_ROWS)
    })
  })
} else {
  test("the production checks pass with NODE_ENV=production", async () => {
    const result = await $`bun test ${import.meta.path}`
      .env({ ...process.env, NODE_ENV: "production" })
      .quiet()
      .nothrow()
    const output = `${result.stdout.toString()}${result.stderr.toString()}`
    expect(output).toMatch(/\b1 pass\b/)
    expect(output).toMatch(/\b0 fail\b/)
    expect(result.exitCode).toBe(0)
  }, 60_000)
}
