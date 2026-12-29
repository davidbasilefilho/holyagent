import type * as Prices from "@holyagent/core/pricing/prices.ts"
import { Effect } from "effect"

import { type Pricer, UNPRICED } from "./build.ts"

/** What is used of the price table's module. */
type Table = Pick<typeof Prices, "PRICE_ROWS" | "pricesOf" | "requestCost">

const MICROS = 1_000_000

/**
 * A pricer over the price table: each request on its own, because its price can depend on the
 * length of its prompt. A price refresh writes every row of a provider with one date, so the date
 * of the standard row is that of the long one too.
 */
const pricerOf =
  (table: Table, rows: ReadonlyArray<Prices.PriceRow> = table.PRICE_ROWS): Pricer =>
  ({ model, tokens, cacheWrite1h, speed, geo }) => {
    const cost = table.requestCost(
      model,
      {
        input: tokens.uncachedInput,
        cacheRead: tokens.cacheRead,
        cacheWrite: tokens.cacheWrite,
        cacheWrite1h,
        output: tokens.output,
      },
      { speed, geo },
      rows,
    )
    return cost.status === "unpriced"
      ? { status: "unpriced", costMicros: 0 }
      : {
          status: cost.status,
          costMicros: Math.round(cost.usd * MICROS),
          retrieved: table.pricesOf(model, rows)?.standard.retrieved,
        }
  }

/**
 * The pricer `buildSession` takes, over the API list prices HolyAgent ships (or over `rows`). The
 * table is loaded here and not with this module, so nothing pays for it before a session is priced.
 * Where it cannot be loaded (Node run from the sources has no text imports) every request is
 * `unpriced` and its tokens are kept.
 *
 * @example
 *   const price = yield * loadPricer()
 *   const session = yield * buildSession({ ...input, price })
 */
export const loadPricer = (
  rows?: ReadonlyArray<Prices.PriceRow>,
  load: () => Promise<Table> = () => import("@holyagent/core/pricing/prices.ts"),
): Effect.Effect<Pricer> =>
  Effect.tryPromise(load).pipe(
    Effect.map((table) => pricerOf(table, rows)),
    Effect.orElseSucceed(() => UNPRICED),
  )
