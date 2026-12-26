import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { Data, Effect, Schema } from "effect"

import csv from "./plan-value.csv" with { type: "text" }
import type { ModelSpend } from "./schema.ts"

/** The page that says how much API use each subscription plan gives for its price. */
export const PLAN_VALUE_URL = "https://mypriors.com/subsidies"

/** The plans a run is priced on, by their monthly price in dollars. */
export const PLANS = { 100: "Claude Max 5x", 200: "Claude Ultra" } as const

const HEADER = "model,plan,fee_usd,api_multiple,source_url,retrieved"
const FILE = join(dirname(fileURLToPath(import.meta.url)), "plan-value.csv")

/** The page did not answer, or no longer holds the numbers in the form this reads. */
export class PlanValueFailed extends Data.TaggedError("PlanValueFailed")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${PLAN_VALUE_URL}: ${this.detail}`
  }
}

const PlanValue = Schema.Struct({
  /** The model as its API names it, such as `claude-opus-5-6`. */
  model: Schema.String,
  plan: Schema.String,
  feeUsd: Schema.NumberFromString.check(Schema.isGreaterThan(0)),
  /** The dollars of API use one dollar of the plan buys. */
  apiMultiple: Schema.NumberFromString.check(Schema.isGreaterThan(0)),
  source: Schema.String,
  retrieved: Schema.String,
})

/** What one plan gives of one model. */
export type PlanValue = typeof PlanValue.Type

const strict = { onExcessProperty: "error" } as const

const rows: ReadonlyArray<PlanValue> = csv
  .trim()
  .split("\n")
  .slice(1)
  .map((line) => {
    const [model, plan, feeUsd, apiMultiple, source, retrieved] = line.split(",")
    return Schema.decodeUnknownSync(
      PlanValue,
      strict,
    )({ model, plan, feeUsd, apiMultiple, source, retrieved })
  })

/**
 * What a session took of the plan of that price, in dollars: each model's API-equivalent cost
 * divided by what the plan gives of that model, which is how MyPriors prices a task. It assumes the
 * plan is used in full. `null` when a model has no recorded cost or MyPriors measures none for it.
 *
 * @example
 *   planCost(metrics.models, 100) // 0.11, for a session of $13.02 at API prices
 */
export const planCost = (
  models: Readonly<Record<string, Pick<ModelSpend, "costUsd">>>,
  feeUsd: keyof typeof PLANS,
  values: ReadonlyArray<PlanValue> = rows,
): number | null => {
  const spends = Object.entries(models)
  if (spends.length === 0) return null
  let total = 0
  for (const [name, { costUsd }] of spends) {
    const value = values.find(
      (entry) => name.replace(/-\d{8}$/, "") === entry.model && entry.feeUsd === feeUsd,
    )
    if (value === undefined || costUsd === null) return null
    total += costUsd / value.apiMultiple
  }
  return total
}

const Page = Schema.Struct({
  plan: Schema.String,
  feeUsd: Schema.Finite,
  models: Schema.Array(
    Schema.StructWithRest(Schema.Struct({ id: Schema.String, multiple: Schema.Finite }), [
      Schema.Record(Schema.String, Schema.Unknown),
    ]),
  ),
})

/** Reads the plans of {@link PLANS} out of the page's text. */
export const planValueCsv = (html: string, retrieved: string) =>
  Effect.gen(function* () {
    const text = html.replaceAll('\\"', '"')
    const lines: string[] = []
    for (const plan of Object.values(PLANS)) {
      const start = text.indexOf(`{"plan":"${plan}"`)
      const end = text.indexOf('],"median"', start)
      if (start < 0 || end < 0)
        return yield* new PlanValueFailed({ detail: `${plan} is not in the page` })
      const page = yield* Schema.decodeUnknownEffect(
        Schema.fromJsonString(Page),
        strict,
      )(`${text.slice(start, end)}]}`).pipe(
        Effect.mapError((error) => new PlanValueFailed({ detail: error.message })),
      )
      for (const { id, multiple } of page.models)
        lines.push(
          [
            id.replaceAll(".", "-"),
            page.plan,
            page.feeUsd,
            Number(multiple.toPrecision(6)),
            PLAN_VALUE_URL,
            retrieved,
          ].join(","),
        )
    }
    return `${[HEADER, ...lines].join("\n")}\n`
  })

/** Reads the page again and rewrites `plan-value.csv`. */
export const refreshPlanValue = Effect.gen(function* () {
  const html = yield* Effect.tryPromise({
    try: async (signal) => {
      const answer = await fetch(PLAN_VALUE_URL, { signal })
      return answer.ok ? await answer.text() : undefined
    },
    catch: (cause) => new PlanValueFailed({ detail: String(cause) }),
  })
  if (html === undefined) return yield* new PlanValueFailed({ detail: "the page was refused" })
  const text = yield* planValueCsv(html, new Date().toISOString().slice(0, 10))
  yield* Effect.promise(() => Bun.write(FILE, text))
  return text
})
