import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { planCost, planValueCsv } from "./plan-value.ts"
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

describe("the cost of a session on a subscription", () => {
  const values = [
    {
      model: "claude-opus-5-6",
      plan: "Max",
      feeUsd: 100,
      apiMultiple: 100,
      source: "",
      retrieved: "",
    },
    {
      model: "claude-haiku-5-5",
      plan: "Max",
      feeUsd: 100,
      apiMultiple: 50,
      source: "",
      retrieved: "",
    },
  ]

  test("divides each model's cost by what the plan gives of it, and never guesses one", () => {
    const opus = { "claude-opus-5-6": { costUsd: 13 } }
    expect(
      planCost({ ...opus, "claude-haiku-5-5-20261001": { costUsd: 1 } }, 100, values),
    ).toBeCloseTo(0.15)
    expect(planCost({ ...opus, "claude-other-1": { costUsd: 1 } }, 100, values)).toBeNull()
    expect(planCost({}, 100, values)).toBeNull()
    expect(planCost(opus, 200, values)).toBeNull()
  })

  test("reads both plans of the page and refuses a page without one", async () => {
    const page = String.raw`{\"id\":\"anthropic\",\"name\":\"Anthropic\",\"plans\":[{\"plan\":\"Claude Max 5x\",\"feeUsd\":100,\"models\":[{\"id\":\"claude-opus-5.6\",\"name\":\"Opus 5.6\",\"multiple\":116.81970047}],\"median\":84},{\"plan\":\"Claude Ultra\",\"feeUsd\":200,\"models\":[{\"id\":\"claude-opus-5.6\",\"name\":\"Opus 5.6\",\"multiple\":114.63026}],\"median\":84}]}`
    expect(await Effect.runPromise(planValueCsv(page, "2026-12-26"))).toEndWith(
      "claude-opus-5-6,Claude Max 5x,100,116.82,https://mypriors.com/subsidies,2026-12-26\nclaude-opus-5-6,Claude Ultra,200,114.63,https://mypriors.com/subsidies,2026-12-26\n",
    )
    const error = await Effect.runPromise(Effect.flip(planValueCsv("<html>", "2026-12-26")))
    expect(error.message).toContain("not in the page")
  })
})
