import { Effect, Schema, SchemaIssue, SchemaTransformation } from "effect"

import { parseCsv } from "../routing/primary-data.ts"
import pricesCsv from "./data/api-prices.csv" with { type: "text" }

/**
 * The API list price table: what each model costs per million tokens on its vendor's own pricing
 * page, and the arithmetic that turns one request's usage into an API-equivalent cost. The CSV next
 * to this file is the record, written only by `scripts/pricing/`
 * (docs/maintain/pricing-refresh.md); every row carries its source URL and retrieval date, and a
 * price the page does not give is `missing`. Nothing here is estimated or taken from an aggregator,
 * and the routing data (which holds subscription cost, never an API price) stays separate.
 */

/** The providers whose own pricing page the table is read from. */
export const PROVIDERS = ["anthropic", "openai", "zai", "minimax", "moonshot"] as const

/** One provider of the price table. */
export type Provider = (typeof PROVIDERS)[number]

/**
 * The one page each provider's rows may come from: the vendor's own pricing page, or for Moonshot,
 * whose price list has no numbers in its Markdown, the page of the model. A row whose `source_url`
 * is anything else is refused when the table is decoded, and the refresh refuses to read anything
 * else.
 */
export const PRICE_PAGES: Readonly<Record<Provider, string>> = {
  anthropic: "https://platform.claude.com/docs/en/about-claude/pricing",
  openai: "https://developers.openai.com/api/docs/pricing",
  zai: "https://docs.z.ai/guides/overview/pricing",
  minimax: "https://platform.minimax.io/docs/pricing/overview",
  moonshot: "https://platform.kimi.ai/docs/guide/kimi-k3-2-flash-quickstart",
}

/** Whether `url` is the provider's own pricing page, the only primary source for its prices. */
export const isPrimarySource = (provider: Provider, url: string): boolean =>
  PRICE_PAGES[provider] === url

const MISSING = "missing"
const NONE = "none"
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** A price in USD per million tokens, or `missing` where the vendor's page gives none. */
export type Price = number | typeof MISSING

/**
 * A non-negative finite number cell. An empty cell is refused: `NumberFromString` alone reads it as
 * 0, which would turn a blank or hand-edited cell into a real price.
 */
const NumberCell = Schema.NonEmptyString.pipe(
  Schema.decodeTo(
    Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
    SchemaTransformation.numberFromString,
  ),
)

/** A number cell, or the literal an absent price is written as; the literal is tried first. */
const valueOr = <L extends Schema.Literal<string>>(absent: L) => Schema.Union([absent, NumberCell])

const PriceCell = valueOr(Schema.Literal(MISSING))

const PriceRowSchema = Schema.Struct({
  provider: Schema.Literals(PROVIDERS),
  model: Schema.NonEmptyString,
  tier: Schema.Literals(["standard", "long"]),
  above_prompt_tokens: valueOr(Schema.Literal(NONE)),
  input: PriceCell,
  cache_write_5m: PriceCell,
  cache_write_1h: PriceCell,
  cache_write_30m: PriceCell,
  cache_write_12h: PriceCell,
  cache_read: PriceCell,
  output: PriceCell,
  fast_input: PriceCell,
  fast_output: PriceCell,
  us_multiplier: Schema.Union([Schema.Literals([NONE, MISSING]), NumberCell]),
  web_search_per_1k: PriceCell,
  source_url: Schema.NonEmptyString,
  retrieved: Schema.String,
  note: Schema.String,
}).check(
  Schema.makeFilter((row) => {
    const name = `${row.provider} ${row.model} ${row.tier}`
    if (!isPrimarySource(row.provider, row.source_url))
      return `${name}: source_url ${row.source_url} is not ${row.provider}'s own pricing page (${PRICE_PAGES[row.provider]})`
    if (!DATE.test(row.retrieved))
      return `${name}: retrieved "${row.retrieved}" is not a YYYY-MM-DD date`
    if (row.model !== canonicalModel(row.model))
      return `${name}: the model id is not in canonical form`
    if ((row.tier === "long") !== (row.above_prompt_tokens !== NONE))
      return `${name}: only a long-tier row has above_prompt_tokens`
    return undefined
  }),
)

/** The rows as a table: no row twice, and a long tier only beside its standard row. */
const PriceTable = Schema.Array(PriceRowSchema).check(
  Schema.makeFilter((rows) => {
    const seen = new Set<string>()
    for (const row of rows) {
      const name = `${row.provider} ${row.model} ${row.tier}`
      if (seen.has(name)) return `${name}: the row appears twice`
      seen.add(name)
    }
    for (const row of rows)
      if (row.tier === "long" && !seen.has(`${row.provider} ${row.model} standard`))
        return `${row.provider} ${row.model}: a long tier without a standard row`
    return undefined
  }),
)

/**
 * The prices of one model in one tier, in USD per million tokens. The `standard` tier is every
 * request; the `long` tier replaces it for a request whose prompt is over `abovePromptTokens`.
 * `cacheWrite5m` and `cacheWrite1h` are Anthropic's two write retentions, `cacheWrite30m` and
 * `cacheWrite12h` OpenAI's; a harness reports only the first pair, so the second is kept for the
 * record and prices nothing. `fastInput` and `fastOutput` are the fast-mode prices. `usMultiplier`
 * is the factor of `inference_geo: "us"`: `none` where the model has no such option and is always
 * priced as listed, `missing` where the page gives none. `webSearchPer1k` is USD per 1,000
 * searches.
 */
export interface PriceRow {
  readonly provider: Provider
  readonly model: string
  readonly tier: "standard" | "long"
  readonly abovePromptTokens: number | null
  readonly input: Price
  readonly cacheWrite5m: Price
  readonly cacheWrite1h: Price
  readonly cacheWrite30m: Price
  readonly cacheWrite12h: Price
  readonly cacheRead: Price
  readonly output: Price
  readonly fastInput: Price
  readonly fastOutput: Price
  readonly usMultiplier: number | typeof NONE | typeof MISSING
  readonly webSearchPer1k: Price
  readonly sourceUrl: string
  readonly retrieved: string
  readonly note: string
}

/**
 * The model id the table keys on: lowercase, without a provider prefix, `[1m]` suffix or date. A
 * Kimi K3 model has the name Kimi Code gives it (`k3.2-flash`), since the API's `kimi-k3.2-flash`
 * is the same model.
 */
export const canonicalModel = (id: string): string => {
  const base = id
    .trim()
    .toLowerCase()
    .replace(/\[[^\]]*\]$/, "")
  return base
    .slice(base.lastIndexOf("/") + 1)
    .replace(/-\d{8}$/, "")
    .replace(/^kimi-(?=k3)/, "")
}

/**
 * Decodes the text of an `api-prices.csv`. Fails with the schema's error on a row that does not fit
 * (an unknown column and an empty price cell included), on a `source_url` that is not the
 * provider's own pricing page, on a date that is not a date, and on a duplicate row.
 */
export const decodePriceRows = (
  text: string,
): Effect.Effect<ReadonlyArray<PriceRow>, Schema.SchemaError> =>
  Effect.gen(function* () {
    const records = yield* Effect.try({
      try: () => parseCsv(text),
      catch: (cause) =>
        new Schema.SchemaError(
          new SchemaIssue.InvalidValue({
            message: cause instanceof Error ? cause.message : String(cause),
          }),
        ),
    })
    const decoded = yield* Schema.decodeUnknownEffect(PriceTable, { onExcessProperty: "error" })(
      records,
    )
    const rows = decoded.map((row): PriceRow => ({
      provider: row.provider,
      model: row.model,
      tier: row.tier,
      abovePromptTokens: row.above_prompt_tokens === NONE ? null : row.above_prompt_tokens,
      input: row.input,
      cacheWrite5m: row.cache_write_5m,
      cacheWrite1h: row.cache_write_1h,
      cacheWrite30m: row.cache_write_30m,
      cacheWrite12h: row.cache_write_12h,
      cacheRead: row.cache_read,
      output: row.output,
      fastInput: row.fast_input,
      fastOutput: row.fast_output,
      usMultiplier: row.us_multiplier,
      webSearchPer1k: row.web_search_per_1k,
      sourceUrl: row.source_url,
      retrieved: row.retrieved,
      note: row.note,
    }))
    return rows
  })

const HEADER = [
  "provider",
  "model",
  "tier",
  "above_prompt_tokens",
  "input",
  "cache_write_5m",
  "cache_write_1h",
  "cache_write_30m",
  "cache_write_12h",
  "cache_read",
  "output",
  "fast_input",
  "fast_output",
  "us_multiplier",
  "web_search_per_1k",
  "source_url",
  "retrieved",
  "note",
] as const

const csvCell = (value: string | number): string => {
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** The text of an `api-prices.csv` for `rows`, the inverse of {@link decodePriceRows}. */
export const encodePriceRows = (rows: ReadonlyArray<PriceRow>): string =>
  `${[
    HEADER.join(","),
    ...rows.map((row) =>
      [
        row.provider,
        row.model,
        row.tier,
        row.abovePromptTokens ?? NONE,
        row.input,
        row.cacheWrite5m,
        row.cacheWrite1h,
        row.cacheWrite30m,
        row.cacheWrite12h,
        row.cacheRead,
        row.output,
        row.fastInput,
        row.fastOutput,
        row.usMultiplier,
        row.webSearchPer1k,
        row.sourceUrl,
        row.retrieved,
        row.note,
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\n")}\n`

/** Every row of `api-prices.csv`; the module fails to load when the table breaks a rule. */
export const PRICE_ROWS: ReadonlyArray<PriceRow> = Effect.runSync(decodePriceRows(pricesCsv))

/** The standard row of a model and its long-prompt row, where the vendor lists one. */
export interface ModelPrices {
  readonly standard: PriceRow
  readonly long: PriceRow | undefined
}

/** The rows of `model` (any spelling {@link canonicalModel} reduces to the table's), or `undefined`. */
export const pricesOf = (
  model: string,
  rows: ReadonlyArray<PriceRow> = PRICE_ROWS,
): ModelPrices | undefined => {
  const id = canonicalModel(model)
  const standard = rows.find((row) => row.model === id && row.tier === "standard")
  if (standard === undefined) return undefined
  return {
    standard,
    long: rows.find(
      (row) => row.model === id && row.provider === standard.provider && row.tier === "long",
    ),
  }
}

/**
 * One request's tokens as the harnesses report them: `input` is uncached input, `cacheWrite` every
 * cache write and `cacheWrite1h` its one-hour part, `output` includes reasoning, and `webSearches`
 * counts server-side searches.
 */
export interface RequestUsage {
  readonly input: number
  readonly cacheRead: number
  readonly cacheWrite: number
  readonly cacheWrite1h?: number
  readonly output: number
  readonly webSearches?: number
}

/**
 * What a request used besides tokens: `geo` is the request's `inference_geo` (`us` costs the
 * model's multiplier, anything else lists as is) and `speed` its `speed` (`fast` takes the
 * fast-mode prices).
 */
export interface RequestOptions {
  readonly geo?: string | undefined
  readonly speed?: string | undefined
}

/**
 * The API-equivalent cost of one request. `priced` covers every token and search used. `partial` is
 * the part that has a price; `unpriced` names what the table gives no price for (a cache write of a
 * provider whose retention the harness does not report, a search with no price). `unpriced` carries
 * no amount: an unknown model or an unsupported modifier is never 0.
 */
export type RequestCost =
  | { readonly status: "priced"; readonly usd: number }
  | {
      readonly status: "partial"
      readonly usd: number
      readonly unpriced: ReadonlyArray<string>
    }
  | { readonly status: "unpriced"; readonly reason: string }

const PER_TOKENS = 1_000_000

const unpriced = (reason: string): RequestCost => ({ status: "unpriced", reason })

/**
 * Prices one request at list price. The prompt is the request's input, cache reads and cache
 * writes; a model with a long tier (Haiku 5.5, over 100,000 tokens) prices a request on its own at
 * the tier its prompt falls in, never an aggregate. Fast mode takes the fast input and output
 * prices, and the cache prices scale with them as the vendor's page says (the cache price is the
 * same share of the input price). `geo: "us"` multiplies every token price by the model's
 * multiplier, searches excepted. A model absent from `rows`, fast mode or a US request on a model
 * with no such price, and negative or non-integer usage give `unpriced`.
 */
export const requestCost = (
  model: string,
  usage: RequestUsage,
  options: RequestOptions = {},
  rows: ReadonlyArray<PriceRow> = PRICE_ROWS,
): RequestCost => {
  const counts = [
    usage.input,
    usage.cacheRead,
    usage.cacheWrite,
    usage.cacheWrite1h ?? 0,
    usage.output,
    usage.webSearches ?? 0,
  ]
  if (!counts.every((count) => Number.isInteger(count) && count >= 0))
    return unpriced("the usage holds a negative or non-integer count")
  const prices = pricesOf(model, rows)
  if (prices === undefined) return unpriced(`no price row for ${model}`)

  const prompt = usage.input + usage.cacheRead + usage.cacheWrite
  const threshold = prices.long?.abovePromptTokens ?? null
  const row =
    prices.long !== undefined && threshold !== null && prompt > threshold
      ? prices.long
      : prices.standard

  let input = row.input
  let output = row.output
  let cacheRead = row.cacheRead
  let cacheWrite5m = row.cacheWrite5m
  let cacheWrite1h = row.cacheWrite1h
  if (options.speed === "fast") {
    const { fastInput, fastOutput, input: base } = row
    if (
      row.tier === "long" ||
      typeof fastInput !== "number" ||
      typeof fastOutput !== "number" ||
      typeof base !== "number"
    )
      return unpriced(`no fast-mode price for ${model}`)
    const scale = (price: Price): Price =>
      typeof price === "number" ? (price * fastInput) / base : price
    input = fastInput
    output = fastOutput
    cacheRead = scale(row.cacheRead)
    cacheWrite5m = scale(row.cacheWrite5m)
    cacheWrite1h = scale(row.cacheWrite1h)
  }
  if (options.geo === "us") {
    if (row.usMultiplier === MISSING) return unpriced(`no inference_geo price for ${model}`)
    const factor = row.usMultiplier === NONE ? 1 : row.usMultiplier
    const apply = (price: Price): Price => (typeof price === "number" ? price * factor : price)
    input = apply(input)
    output = apply(output)
    cacheRead = apply(cacheRead)
    cacheWrite5m = apply(cacheWrite5m)
    cacheWrite1h = apply(cacheWrite1h)
  }

  const writes1h = Math.min(usage.cacheWrite1h ?? 0, usage.cacheWrite)
  const parts: ReadonlyArray<{
    readonly name: string
    readonly count: number
    readonly price: Price
    readonly per: number
  }> = [
    { name: "input", count: usage.input, price: input, per: PER_TOKENS },
    { name: "cacheRead", count: usage.cacheRead, price: cacheRead, per: PER_TOKENS },
    {
      name: "cacheWrite5m",
      count: usage.cacheWrite - writes1h,
      price: cacheWrite5m,
      per: PER_TOKENS,
    },
    { name: "cacheWrite1h", count: writes1h, price: cacheWrite1h, per: PER_TOKENS },
    { name: "output", count: usage.output, price: output, per: PER_TOKENS },
    { name: "webSearches", count: usage.webSearches ?? 0, price: row.webSearchPer1k, per: 1000 },
  ]
  let usd = 0
  const missing: Array<string> = []
  let priced = 0
  for (const { name, count, price, per } of parts) {
    if (count === 0) continue
    if (typeof price === "number") {
      usd += (count * price) / per
      priced++
    } else missing.push(name)
  }
  if (missing.length === 0) return { status: "priced", usd }
  if (priced === 0) return unpriced(`no price for ${missing.join(", ")} of ${model}`)
  return { status: "partial", usd, unpriced: missing }
}
