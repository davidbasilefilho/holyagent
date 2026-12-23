import { describe, expect, test } from "bun:test"

import type { ModelSpend } from "./schema.ts"
import { tokenCosts } from "./token-cost.ts"

const spend = (overrides: Partial<ModelSpend> = {}): ModelSpend => ({
  input: 3800,
  output: 271_959,
  cacheCreation: 599_512,
  cacheRead: 14_675_380,
  cacheCreation5m: 0,
  cacheCreation1h: 599_512,
  costUsd: 13.185552,
  ...overrides,
})

const total = (costs: ReturnType<typeof tokenCosts>) =>
  Object.values(costs ?? {}).reduce((sum, cost) => sum + cost, 0)

describe("the cost of a session by kind of token", () => {
  test("prices each kind at the list price, and the kinds add up to the recorded cost", () => {
    const costs = tokenCosts({ "claude-opus-5-6": spend() })
    expect(costs?.input).toBeCloseTo(0.0152, 6)
    expect(costs?.cacheRead).toBeCloseTo(2.935076, 6)
    expect(costs?.cacheWrite).toBeCloseTo(4.796096, 6)
    expect(costs?.output).toBeCloseTo(5.43918, 6)
    expect(total(costs)).toBeCloseTo(13.185552, 6)
  })

  test("adds the models of a session with subagents", () => {
    const one = { "claude-opus-5-6": spend() }
    const two = { ...one, "claude-opus-5-5": spend() }
    expect(total(tokenCosts(two))).toBeCloseTo(2 * total(tokenCosts(one)), 6)
  })

  test("gives a write of an unrecorded lifetime what the other kinds leave of the cost", () => {
    const { cacheCreation5m: _short, cacheCreation1h: _long, ...older } = spend()
    expect(tokenCosts({ "claude-opus-5-6": older })?.cacheWrite).toBeCloseTo(4.796096, 6)
  })

  test("gives none when the prices do not explain the cost, or there is none", () => {
    expect(tokenCosts({ "claude-opus-5-6": spend({ costUsd: 20 }) })).toBeNull()
    expect(tokenCosts({ "claude-opus-5-6": spend({ costUsd: null }) })).toBeNull()
    expect(tokenCosts({ "claude-unknown": spend() })).toBeNull()
    expect(tokenCosts({})).toBeNull()
  })
})
