import { Schema } from "effect"

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

/**
 * What one delegated agent spent, as measured from the host's own transcript when its Assignment
 * closed: the four token counts, the model calls and the API-equivalent cost of those calls at the
 * vendor's list prices. Only numbers are kept, never a path, so the record stays portable. The cost
 * is what the same tokens would cost through the API: a measure for comparing work, not a bill, and
 * absent when no call has a list price. `unpricedCalls` counts the calls the price table cannot
 * price (an unknown model), whose cost the figure leaves out.
 */
export const AgentUsage = Schema.Struct({
  /** Input tokens that were neither read from nor written to the prompt cache. */
  input: Count,
  cacheRead: Count,
  cacheWrite: Count,
  output: Count,
  /** The model calls (API responses) the agent made. */
  calls: Count,
  /** The API-equivalent cost in USD of the calls that have a price; not a bill. */
  apiEquivalentUsd: Schema.optionalKey(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))),
  unpricedCalls: Schema.optionalKey(Count),
})
/** One agent's measured spend. */
export type AgentUsage = typeof AgentUsage.Type

const MICRO_USD = 1_000_000

/** A cost rounded to a millionth of a dollar, so sums of many small prices stay free of float noise. */
export const roundUsd = (usd: number): number => Math.round(usd * MICRO_USD) / MICRO_USD

/**
 * The sum of the measured spend of several Assignments, or undefined when none was measured. The
 * cost and the unpriced calls are present only when some part had them.
 */
export const sumUsage = (
  rows: ReadonlyArray<{ readonly usage?: AgentUsage | undefined }>,
): (AgentUsage & { readonly agents: number }) | undefined => {
  let total: AgentUsage | undefined
  let agents = 0
  for (const { usage } of rows) {
    if (usage === undefined) continue
    agents += 1
    const usd =
      usage.apiEquivalentUsd === undefined && total?.apiEquivalentUsd === undefined
        ? undefined
        : roundUsd((total?.apiEquivalentUsd ?? 0) + (usage.apiEquivalentUsd ?? 0))
    const unpriced = (total?.unpricedCalls ?? 0) + (usage.unpricedCalls ?? 0)
    total = {
      input: (total?.input ?? 0) + usage.input,
      cacheRead: (total?.cacheRead ?? 0) + usage.cacheRead,
      cacheWrite: (total?.cacheWrite ?? 0) + usage.cacheWrite,
      output: (total?.output ?? 0) + usage.output,
      calls: (total?.calls ?? 0) + usage.calls,
      ...(usd === undefined ? {} : { apiEquivalentUsd: usd }),
      ...(unpriced === 0 ? {} : { unpricedCalls: unpriced }),
    }
  }
  return total === undefined ? undefined : { ...total, agents }
}

/**
 * A spend as the views print it: the token counts, the calls and the API-equivalent cost under its
 * label. `agents` is the number of measured agents of a sum.
 */
export const usageView = (
  usage: AgentUsage & { readonly agents?: number },
): Record<string, number> => ({
  ...(usage.agents === undefined ? {} : { agents: usage.agents }),
  input: usage.input,
  cacheRead: usage.cacheRead,
  cacheWrite: usage.cacheWrite,
  output: usage.output,
  calls: usage.calls,
  ...(usage.apiEquivalentUsd === undefined ? {} : { apiEquivalentUsd: usage.apiEquivalentUsd }),
  ...(usage.unpricedCalls === undefined ? {} : { unpricedCalls: usage.unpricedCalls }),
})
