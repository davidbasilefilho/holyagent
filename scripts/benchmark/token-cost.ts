import type { Price } from "../../packages/core/src/pricing/prices.ts"
import { pricesOf } from "../../packages/core/src/pricing/prices.ts"
import type { ModelSpend } from "./schema.ts"

/** What each kind of token of a session costs at API prices, in dollars, every model together. */
export interface TokenCosts {
  readonly input: number
  readonly cacheRead: number
  readonly cacheWrite: number
  readonly output: number
}

/** How far the parts may sit from the recorded cost before they are taken as not explaining it. */
const TOLERANCE = 0.005

const priced = (tokens: number, price: Price): number | null =>
  tokens === 0 ? 0 : typeof price === "number" ? (tokens * price) / 1_000_000 : null

const spendCosts = (model: string, spend: ModelSpend): TokenCosts | null => {
  const row = pricesOf(model)?.standard
  if (row === undefined || spend.costUsd === null) return null
  const input = priced(spend.input, row.input)
  const cacheRead = priced(spend.cacheRead, row.cacheRead)
  const output = priced(spend.output, row.output)
  if (input === null || cacheRead === null || output === null) return null
  // Older records do not say which lifetime a write had, so its cost is what the rest leaves.
  const known = spend.cacheCreation5m !== undefined && spend.cacheCreation1h !== undefined
  const short = priced(spend.cacheCreation5m ?? 0, row.cacheWrite5m)
  const long = priced(spend.cacheCreation1h ?? 0, row.cacheWrite1h)
  if (short === null || long === null) return null
  const cacheWrite = known ? short + long : spend.costUsd - input - cacheRead - output
  const total = input + cacheRead + cacheWrite + output
  return cacheWrite < 0 || Math.abs(total - spend.costUsd) > spend.costUsd * TOLERANCE + 0.001
    ? null
    : { input, cacheRead, cacheWrite, output }
}

/**
 * Splits a session's recorded cost by kind of token, at the list prices of `api-prices.csv`. The
 * parts add up to the cost the session reported. `null` when they would not (a price that has
 * changed since, a model priced by the length of each prompt) or a model has no price or no
 * recorded cost, since a part that does not explain the total would mislead.
 *
 * @example
 *   tokenCosts(metrics.models)?.cacheWrite // 4.796096
 */
export const tokenCosts = (models: Readonly<Record<string, ModelSpend>>): TokenCosts | null => {
  const parts = Object.entries(models).map(([model, spend]) => spendCosts(model, spend))
  if (parts.length === 0) return null
  const sum = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }
  for (const part of parts) {
    if (part === null) return null
    sum.input += part.input
    sum.cacheRead += part.cacheRead
    sum.cacheWrite += part.cacheWrite
    sum.output += part.output
  }
  return sum
}
