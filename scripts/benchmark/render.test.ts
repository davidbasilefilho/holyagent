import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { probeRender, type RenderProbe } from "./render.ts"

const machine = (overrides: Partial<RenderProbe> = {}): RenderProbe => ({
  launch: async () => ({ version: "136.0.7103.25" }),
  playwrightExecutable: () => "/home/me/.cache/ms-playwright/chromium/chrome",
  exists: () => true,
  home: "/home/me",
  ...overrides,
})

const probe = (env: Record<string, string | undefined>, overrides?: Partial<RenderProbe>) =>
  Effect.runPromise(probeRender(env, machine(overrides)))

describe("probeRender", () => {
  test("records Playwright's browser, its version and a successful headless launch, with home shown as ~", async () => {
    expect(await probe({})).toEqual({
      source: "playwright",
      executable: "~/.cache/ms-playwright/chromium/chrome",
      version: "136.0.7103.25",
      headless: "launched",
    })
  })

  test("prefers the browser BENCHMARK_BROWSER names", async () => {
    const found = await probe({ BENCHMARK_BROWSER: "/opt/chrome/chrome" })
    expect(found).toMatchObject({ source: "BENCHMARK_BROWSER", executable: "/opt/chrome/chrome" })
  })

  test("records the machine's Chrome, with no executable, when Playwright has none and the launch works", async () => {
    expect(await probe({}, { exists: () => false })).toEqual({
      source: "system-chrome",
      executable: null,
      version: "136.0.7103.25",
      headless: "launched",
    })
  })

  test("records a failed launch with its first line, and no version", async () => {
    const found = await probe(
      {},
      {
        launch: async () => {
          throw new Error("\nlaunch failed in /home/me/.cache/x\nsecond line")
        },
      },
    )
    expect(found).toEqual({
      source: "playwright",
      executable: "~/.cache/ms-playwright/chromium/chrome",
      version: null,
      headless: "failed",
      detail: "launch failed in ~/.cache/x",
    })
  })

  test("records no browser at all when none is found and the launch fails", async () => {
    const found = await probe(
      {},
      {
        exists: () => false,
        launch: async () => {
          throw new Error("no browser")
        },
      },
    )
    expect(found).toMatchObject({ source: "none", executable: null, headless: "failed" })
  })
})
