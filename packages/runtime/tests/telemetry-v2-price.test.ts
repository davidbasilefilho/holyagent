import { expect, test } from "bun:test"

import { PRICE_ROWS } from "@holyagent/core/pricing/prices.ts"
import { Effect } from "effect"

import { buildSession, type RequestEvent } from "../src/telemetry/v2/build.ts"
import { loadPricer } from "../src/telemetry/v2/price.ts"
import type { Tokens } from "../src/telemetry/v2/session.ts"

const AT = "2026-12-01T10:00:00.000Z"

const request = (
  model: string,
  [uncachedInput, cacheRead, cacheWrite, output]: readonly [number, number, number, number],
  more: Partial<RequestEvent> = {},
): RequestEvent => ({
  at: AT,
  kind: "request",
  model,
  tokens: { uncachedInput, cacheRead, cacheWrite, output } satisfies Tokens,
  cacheWrite1h: 0,
  agent: false,
  ...more,
})

// Each cost is worked out by hand from the vendor's price per million tokens, which makes a
// dollar per million one micro-dollar per token.
test.each<[string, RequestEvent, "priced" | "partial" | "unpriced", number]>([
  [
    "Opus 5.5 with one-hour cache writes",
    request("claude-opus-5-5", [27_802, 233_551_694, 2_279_410, 759_278], {
      cacheWrite1h: 2_279_410,
    }),
    "priced",
    80_242_387,
  ],
  [
    "Sonnet 5.5 with one-hour cache writes",
    request("claude-sonnet-5-5", [2048, 163_159_834, 2_611_118, 817_013], {
      cacheWrite1h: 2_611_118,
    }),
    "priced",
    34_934_681,
  ],
  [
    "Haiku 5.5 at the edge of its lower tier",
    request("claude-haiku-5-5", [20_000, 80_000, 0, 1000]),
    "priced",
    3300,
  ],
  ["Haiku 5.5 over it", request("claude-haiku-5-5", [20_000, 100_000, 0, 1000]), "priced", 17_500],
  [
    "Opus 5.5 in fast mode, in the US",
    request("claude-opus-5-5", [1000, 0, 0, 1000], { speed: "fast", geo: "us" }),
    "priced",
    52_800,
  ],
  [
    "fast mode on a model with no fast price",
    request("claude-sonnet-5-5", [1000, 0, 0, 1000], { speed: "fast" }),
    "unpriced",
    0,
  ],
  ["OpenAI", request("gpt-6.2-sol", [100_000, 100_000, 0, 100_000]), "priced", 1_210_000],
  ["OpenAI with a cache write", request("gpt-6.2-sol", [1000, 0, 5000, 100]), "partial", 3000],
  ["Z.ai", request("glm-5.4", [1_000_000, 0, 0, 0]), "priced", 1_400_000],
  ["MiniMax", request("minimax-m4", [0, 0, 0, 1_000_000]), "priced", 3_100_000],
  ["a model with no price", request("kimi-k3", [1000, 0, 0, 1000]), "unpriced", 0],
])("prices %s", async (_, event, status, costMicros) => {
  const price = await Effect.runPromise(loadPricer())
  expect(price(event)).toMatchObject({ status, costMicros })
})

const session = (price: Effect.Success<ReturnType<typeof loadPricer>>) =>
  Effect.runPromise(
    buildSession({
      harness: "claude",
      hostSessionId: "made-up",
      machine: "0123456789ab",
      environment: "local",
      os: "linux",
      versions: { holyagent: "0.5.3" },
      collectedAt: "2026-12-03T10:00:00.000Z",
      events: [
        { at: AT, kind: "input", delivery: "idle" },
        // Two short prompts, which together would pass the edge of the higher tier.
        request("claude-haiku-5-5", [80_000, 0, 0, 0]),
        request("claude-haiku-5-5", [80_000, 0, 0, 0]),
        request("kimi-k3", [10, 0, 0, 5]),
      ],
      price,
    }),
  )

test("a session adds up requests priced one by one and dates the prices it used", async () => {
  const older = PRICE_ROWS.map((row) => ({ ...row, retrieved: "2026-11-02" }))
  const built = await session(await Effect.runPromise(loadPricer(older)))
  expect(built.usage).toMatchObject({ costMicros: 16_000, pricedCalls: 2, unpricedCalls: 1 })
  expect(built.prices.retrieved).toBe("2026-11-02")
})

test("a table that cannot be loaded leaves every request unpriced and keeps its tokens", async () => {
  const built = await session(
    await Effect.runPromise(loadPricer(undefined, () => Promise.reject(new Error("no table")))),
  )
  expect(built.usage).toMatchObject({ calls: 3, unpricedCalls: 3, costMicros: 0, output: 5 })
  expect(built.usage.uncachedInput).toBe(160_010)
  expect(built.prices.retrieved).toBeNull()
})
