import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  anthropicRows,
  minimaxRows,
  openaiRows,
  zaiRows,
} from "../../../scripts/pricing/extract.ts"
import {
  execute,
  fetchPages,
  refreshFrom,
  type LoadedPage,
  type Reply,
} from "../../../scripts/pricing/refresh.ts"
import {
  canonicalModel,
  decodePriceRows,
  encodePriceRows,
  isPrimarySource,
  PRICE_PAGES,
  PRICE_ROWS,
  pricesOf,
  PROVIDERS,
  requestCost,
  type RequestCost,
  type RequestUsage,
} from "../src/pricing/prices.ts"

const run = <A, E>(effect: Effect.Effect<A, E>): Promise<A> => Effect.runPromise(effect)
const fails = <A, E>(effect: Effect.Effect<A, E>): Promise<E> =>
  Effect.runPromise(Effect.flip(effect))

const round = (value: number, places: number): number => Number(value.toFixed(places))

/** The USD of a request that must be fully priced. */
const usdOf = (cost: RequestCost): number => {
  if (cost.status !== "priced") throw new Error(`not priced: ${JSON.stringify(cost)}`)
  return cost.usd
}

const none = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 } as const
const MTOK = 1_000_000

describe("the table holds only vendor-page prices, each with its source and date", () => {
  test("every row names its provider's own pricing page and a retrieval date", () => {
    expect(PRICE_ROWS.length).toBeGreaterThan(0)
    for (const row of PRICE_ROWS) {
      expect(row.sourceUrl, `${row.provider} ${row.model}`).toBe(PRICE_PAGES[row.provider])
      expect(row.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
    for (const provider of PROVIDERS)
      expect(PRICE_ROWS.some((row) => row.provider === provider)).toBe(true)
  })

  test("the table text is the encoding of its rows, so no cell was edited by hand", async () => {
    const text = encodePriceRows(PRICE_ROWS)
    expect(await run(decodePriceRows(text))).toEqual(PRICE_ROWS)
  })

  test("a row from an aggregator, or with no retrieval date, is refused when the table is decoded", async () => {
    const text = encodePriceRows(PRICE_ROWS.slice(0, 2))
    const aggregator = text.replaceAll(
      PRICE_PAGES.anthropic,
      "https://artificialanalysis.ai/models/claude-opus-5-5",
    )
    expect((await fails(decodePriceRows(aggregator)))._tag).toBe("SchemaError")
    expect((await fails(decodePriceRows(aggregator))).message).toContain("own pricing page")
    const undated = text.replaceAll(/,\d{4}-\d{2}-\d{2},/g, ",,")
    expect((await fails(decodePriceRows(undated)))._tag).toBe("SchemaError")
  })

  test("a blank price cell is refused rather than read as 0, and so is an unknown column", async () => {
    const [header = "", first = ""] = encodePriceRows(PRICE_ROWS.slice(0, 1)).split("\n")
    const cells = first.split(",")
    cells[4] = ""
    expect((await fails(decodePriceRows(`${header}\n${cells.join(",")}\n`)))._tag).toBe(
      "SchemaError",
    )
    // A row with a field too many is refused too, as the schema's error.
    expect((await fails(decodePriceRows(`${header}\n${first},x\n`)))._tag).toBe("SchemaError")
    const extra = `${header},extra\n${first},x\n`
    expect((await fails(decodePriceRows(extra)))._tag).toBe("SchemaError")
  })

  test("a duplicate row is refused", async () => {
    const [header = "", first = ""] = encodePriceRows(PRICE_ROWS.slice(0, 1)).split("\n")
    expect((await fails(decodePriceRows(`${header}\n${first}\n${first}\n`)))._tag).toBe(
      "SchemaError",
    )
  })

  test("only a provider's own pricing page is a primary source", () => {
    expect(isPrimarySource("anthropic", PRICE_PAGES.anthropic)).toBe(true)
    expect(isPrimarySource("anthropic", PRICE_PAGES.openai)).toBe(false)
    expect(isPrimarySource("openai", "https://artificialanalysis.ai/models/gpt-6-2-sol")).toBe(
      false,
    )
  })
})

describe("an unknown model is unpriced, never 0", () => {
  test("a model the table lacks has no amount, even with no tokens", () => {
    for (const usage of [{ ...none, input: 1000 }, none]) {
      const cost = requestCost("claude-nothing-9", usage)
      expect(cost.status).toBe("unpriced")
      expect("usd" in cost).toBe(false)
    }
    expect(requestCost("kimi-k3.1-pro", { ...none, output: 5 }).status).toBe("unpriced")
  })

  test("the harness's spellings of a priced model find its row", () => {
    expect(canonicalModel("claude-opus-5-5[1m]")).toBe("claude-opus-5-5")
    expect(canonicalModel("anthropic/Claude-Haiku-4-5-20251001")).toBe("claude-haiku-4-5")
    const usage = { ...none, input: MTOK }
    for (const spelling of ["claude-opus-5-5", "claude-opus-5-5[1m]", "Claude-Opus-5-5"])
      expect(usdOf(requestCost(spelling, usage))).toBe(4)
    expect(usdOf(requestCost("claude-haiku-4-5-20251001", usage))).toBe(1)
  })
})

describe("Anthropic prices as the pricing page gives them", () => {
  test("the observed Opus 5.5 usage costs 80.2423868 USD and Sonnet 5.5 34.9346814 USD", () => {
    const opus: RequestUsage = {
      input: 27802,
      cacheRead: 233551694,
      cacheWrite: 2279410,
      cacheWrite1h: 2279410,
      output: 759278,
    }
    const sonnet: RequestUsage = {
      input: 2048,
      cacheRead: 163159834,
      cacheWrite: 2611118,
      cacheWrite1h: 2611118,
      output: 817013,
    }
    expect(round(usdOf(requestCost("claude-opus-5-5", opus)), 7)).toBe(80.2423868)
    expect(round(usdOf(requestCost("claude-sonnet-5-5", sonnet)), 7)).toBe(34.9346814)
  })

  test("5 minute and 1 hour cache writes are priced apart, and a write with no 1h part is all 5 minute", () => {
    const sonnet = { ...none, cacheWrite: MTOK }
    expect(usdOf(requestCost("claude-sonnet-5-5", sonnet))).toBe(2.5)
    expect(usdOf(requestCost("claude-sonnet-5-5", { ...sonnet, cacheWrite1h: MTOK }))).toBe(4)
    expect(
      round(usdOf(requestCost("claude-sonnet-5-5", { ...sonnet, cacheWrite1h: 400_000 })), 6),
    ).toBe(3.1)
  })

  test("a cache hit costs the model's own multiplier of its input price", () => {
    const hit = (model: string) => usdOf(requestCost(model, { ...none, cacheRead: MTOK }))
    const input = (model: string) => usdOf(requestCost(model, { ...none, input: MTOK }))
    // 0.05x on Opus 5.5 and Sonnet 5.5, 0.025x on Fable 5.2, 0.1x on the others.
    expect(round(hit("claude-opus-5-5") / input("claude-opus-5-5"), 6)).toBe(0.05)
    expect(round(hit("claude-sonnet-5-5") / input("claude-sonnet-5-5"), 6)).toBe(0.05)
    expect(round(hit("claude-fable-5-2") / input("claude-fable-5-2"), 6)).toBe(0.025)
    expect(round(hit("claude-opus-4-6") / input("claude-opus-4-6"), 6)).toBe(0.1)
    expect(hit("claude-opus-5-5")).toBe(0.2)
  })

  test("a 120k-prompt Haiku 5.5 request uses the higher tier, and 100,000 tokens stays in the lower", () => {
    // Prompt = input + cache reads + cache writes; the prompt is over 100,000 tokens.
    const long = { input: 20_000, cacheRead: 100_000, cacheWrite: 0, output: 1000 }
    expect(round(usdOf(requestCost("claude-haiku-5-5", long)), 9)).toBe(
      round((20_000 * 0.5 + 100_000 * 0.05 + 1000 * 2.5) / MTOK, 9),
    )
    const edge = { input: 20_000, cacheRead: 80_000, cacheWrite: 0, output: 1000 }
    expect(round(usdOf(requestCost("claude-haiku-5-5", edge)), 9)).toBe(
      round((20_000 * 0.1 + 80_000 * 0.01 + 1000 * 0.5) / MTOK, 9),
    )
    const over = { ...edge, cacheWrite: 1 }
    expect(usdOf(requestCost("claude-haiku-5-5", over))).toBeGreaterThan(
      usdOf(requestCost("claude-haiku-5-5", edge)) * 4,
    )
  })

  test("each request is priced on its own: two 60k requests are not one 120k request", () => {
    const half = { input: 10_000, cacheRead: 50_000, cacheWrite: 0, output: 500 }
    const whole = { input: 20_000, cacheRead: 100_000, cacheWrite: 0, output: 1000 }
    const apart = 2 * usdOf(requestCost("claude-haiku-5-5", half))
    const together = usdOf(requestCost("claude-haiku-5-5", whole))
    expect(together).toBeCloseTo(apart * 5, 9)
  })

  test("inference_geo us costs 1.1x on every token price of a 4.6-or-later model and nothing on searches", () => {
    const usage = {
      input: 1000,
      cacheRead: 5000,
      cacheWrite: 2000,
      cacheWrite1h: 500,
      output: 300,
      webSearches: 4,
    }
    const base = usdOf(requestCost("claude-opus-5-5", usage))
    const us = usdOf(requestCost("claude-opus-5-5", usage, { geo: "us" }))
    const searches = 4 * 0.01
    expect(us - searches).toBeCloseTo((base - searches) * 1.1, 12)
    expect(usdOf(requestCost("claude-opus-5-5", usage, { geo: "global" }))).toBe(base)
    // The higher Haiku 5.5 tier carries the multiplier too.
    const long = { input: 150_000, cacheRead: 0, cacheWrite: 0, output: 0 }
    expect(usdOf(requestCost("claude-haiku-5-5", long, { geo: "us" }))).toBeCloseTo(
      usdOf(requestCost("claude-haiku-5-5", long)) * 1.1,
      12,
    )
    // Models before 4.6 do not take the parameter and are always priced as listed.
    expect(usdOf(requestCost("claude-opus-4-5", usage, { geo: "us" }))).toBe(
      usdOf(requestCost("claude-opus-4-5", usage)),
    )
  })

  test("fast mode takes the fast prices, and cache and us prices stack on them", () => {
    const usage = {
      input: MTOK,
      cacheRead: MTOK,
      cacheWrite: MTOK,
      cacheWrite1h: MTOK / 2,
      output: MTOK,
    }
    // Opus 5.5 fast: $8 input, $40 output; cache read 0.05x, 5m write 1.25x, 1h write 2x of $8.
    const fast = usdOf(requestCost("claude-opus-5-5", usage, { speed: "fast" }))
    expect(round(fast, 6)).toBe(8 + 0.4 + (0.5 * 10 + 0.5 * 16) + 40)
    expect(usdOf(requestCost("claude-opus-5-5", usage, { speed: "fast", geo: "us" }))).toBeCloseTo(
      fast * 1.1,
      9,
    )
    expect(usdOf(requestCost("claude-opus-5-5", usage, { speed: "standard" }))).toBeLessThan(fast)
    // A model with no fast price is unpriced, not priced at its standard rate.
    const sonnet = requestCost("claude-sonnet-5-5", usage, { speed: "fast" })
    expect(sonnet.status).toBe("unpriced")
  })

  test("web search is $10 per 1,000 searches on top of the tokens", () => {
    const searches = { ...none, webSearches: 13 }
    expect(round(usdOf(requestCost("claude-haiku-5-5", searches)), 9)).toBe(0.13)
    expect(
      round(usdOf(requestCost("claude-opus-5-5", { ...none, input: MTOK, webSearches: 1000 })), 9),
    ).toBe(14)
  })
})

describe("OpenAI prices as the pricing page gives them", () => {
  const sol = "gpt-6.2-sol"

  test("input, cached input and output are priced at the short-context rates up to 272,000 prompt tokens", () => {
    const usage = { input: 100_000, cacheRead: 100_000, cacheWrite: 0, output: 100_000 }
    expect(round(usdOf(requestCost(sol, usage)), 9)).toBe(1.21)
    expect(round(usdOf(requestCost("gpt-6.3-astra", usage)), 9)).toBe(4.84)
    const edge = { input: 72_000, cacheRead: 200_000, cacheWrite: 0, output: 0 }
    expect(round(usdOf(requestCost(sol, edge)), 9)).toBe(
      round((72_000 * 2 + 200_000 * 0.1) / MTOK, 9),
    )
  })

  test("a prompt over 272,000 tokens uses the long-context rates for all three", () => {
    const usage = { input: 100_000, cacheRead: 172_001, cacheWrite: 0, output: 50_000 }
    expect(round(usdOf(requestCost(sol, usage)), 9)).toBe(
      round((100_000 * 4 + 172_001 * 0.2 + 50_000 * 15) / MTOK, 9),
    )
  })

  test("a cache write is unpriced because the harness does not say which retention applies", () => {
    const written = requestCost(sol, { input: 1000, cacheRead: 0, cacheWrite: 5000, output: 100 })
    expect(written.status).toBe("partial")
    if (written.status === "partial") {
      expect(written.unpriced).toEqual(["cacheWrite5m"])
      expect(written.usd).toBeCloseTo((1000 * 2 + 100 * 10) / MTOK, 12)
    }
    expect(requestCost(sol, { ...none, cacheWrite: 5000 }).status).toBe("unpriced")
  })

  test("a model whose page gives no cached-input price leaves cache reads unpriced", () => {
    expect(pricesOf("gpt-5.5-pro")?.standard.cacheRead).toBe("missing")
    expect(requestCost("gpt-5.5-pro", { ...none, cacheRead: 10 }).status).toBe("unpriced")
  })

  test("a US request or a fast request, which the page prices outside this table, is unpriced", () => {
    expect(requestCost(sol, { ...none, input: 10 }, { geo: "us" }).status).toBe("unpriced")
    expect(requestCost(sol, { ...none, input: 10 }, { speed: "fast" }).status).toBe("unpriced")
  })
})

describe("the refresh reads only the vendors' own pages", () => {
  let scratch = ""
  beforeEach(() => {
    scratch = mkdtempSync(join(tmpdir(), "holyagent-pricing-"))
  })
  afterEach(() => {
    rmSync(scratch, { recursive: true, force: true })
  })

  const ANTHROPIC_PAGE = `# Pricing

## Model pricing

| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |
| :---- | :---- | :---- | :---- | :---- | :---- |
| Claude Mythos 5.2 ([limited availability](https://support.claude.com/articles/14604842)) | $8 / MTok | $10 / MTok | $16 / MTok | $0.20 / MTok<sup>1</sup> | $40 / MTok |
| Claude Opus 5.5 | $4 / MTok | $5 / MTok | $8 / MTok | $0.20 / MTok<sup>2</sup> | $20 / MTok |
| Claude Opus 4.5 | $5 / MTok | $6.25 / MTok | $10 / MTok | $0.50 / MTok | $25 / MTok |
| Claude Haiku 5.5 (for prompts up to 100,000 tokens) | $0.10 / MTok | $0.125 / MTok | $0.20 / MTok | $0.01 / MTok | $0.50 / MTok |
| Claude Haiku 5.5 (for prompts over 100,000 tokens) | $0.50 / MTok | $0.625 / MTok | $1 / MTok | $0.05 / MTok | $2.50 / MTok |

## Feature-specific pricing

### Data residency pricing

For Claude 4.6 and later models, specifying US-only inference through the \`inference_geo\` parameter incurs a 1.1x multiplier on all token pricing categories.

Models earlier than Claude 4.6 don’t support the \`inference_geo\` parameter and always use standard pricing.

### Fast mode pricing

| Model | Input | Output |
| ----- | ----- | ----- |
| Claude Opus 5.5 | $8 USD / MTok | $40 USD / MTok |

### Batch processing

#### Web search tool

On the Claude API, web search costs **$10 USD per 1,000 searches**, plus standard token costs.
`

  const OPENAI_PAGE = `# Pricing

### Standard pricing data

| Model | Short context input | Short context output | Short context cached input | Short context 30m write | Short context 12h write | Long context input | Long context output | Long context cached input | Long context 30m write | Long context 12h write |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| gpt-6.2-sol | $2.00 | $10.00 | $0.10 | $2.50 | $5.00 | $4.00 | $15.00 | $0.20 | $5.00 | $10.00 |
| gpt-5.5-pro (<272K context length) | $30.00 | $180.00 | - | - | - | $60.00 | $270.00 | - | - | - |

| Model | Input | Output | Cached input |
| --- | --- | --- | --- |
| gpt-4o-mini | $0.15 | $0.60 | $0.075 |

### Fast pricing data

| Model | Input | Output | Cached input |
| --- | --- | --- | --- |
| gpt-4o-mini | $0.25 | $1.00 | $0.125 |

Short context: ≤272K input tokens. Long context: >272K input tokens.

| Web search | Web search (incl. images) | $10.00 / 1k calls + Search content tokens billed at model rates. |

For \`gpt-4o-mini\` and \`gpt-4.1-mini\` with the non-preview web search tool, search content tokens are billed as a fixed block of 8,000 input tokens per call.
`

  const ZAI_PAGE = `# Pricing

## Models

### Latest Models

| Model | Input | Cached Input | Cached Input Storage | Output |
| :- | :- | :- | :- | :- |
| GLM-5.4 | \\$1.4 | \\$0.26 | Limited-time Free | \\$4.4 |

### Text Models

| Model | Input | Cached Input | Cached Input Storage | Output |
| :- | :- | :- | :- | :- |
| GLM-5 | \\$1 | \\$0.2 | Limited-time Free | \\$3.2 |

### Built-in Tools

| Tool | Cost |
| :- | :- |
| Web Search | \\$0.01 / use |
`

  const MINIMAX_PAGE = `## LLM

### Official Models

| **Model** | **Input** \\$ / M tokens | **Output** \\$ / M tokens | **Prompt caching Read** \\$ / M tokens |
| :- | :-: | :-: | :-: |
| **MiniMax-M4** | \\$0.80 | \\$3.10 | \\$0.05 |
| **MiniMax-M4** US Hosting (by partners) | \\$1.20 | \\$4.65 | \\$0.075 |

### Third-Party Models

| **Model** | **Input** \\$ / M tokens | **Output** \\$ / M tokens | **Prompt caching Read** \\$ / M tokens |
| :- | :-: | :-: | :-: |
| **DeepSeek-Flash** (Peak) | \\$0.30 | \\$1.20 | \\$0.006 |
`

  const pages = (overrides: Partial<Record<string, Partial<LoadedPage>>> = {}) =>
    [
      { provider: "anthropic", url: PRICE_PAGES.anthropic, status: 200, text: ANTHROPIC_PAGE },
      { provider: "openai", url: PRICE_PAGES.openai, status: 200, text: OPENAI_PAGE },
      { provider: "zai", url: PRICE_PAGES.zai, status: 200, text: ZAI_PAGE },
      { provider: "minimax", url: PRICE_PAGES.minimax, status: 200, text: MINIMAX_PAGE },
    ].map((page) => ({ ...page, ...overrides[page.provider] })) as ReadonlyArray<LoadedPage>

  test("each page reads into the rows its tables say", async () => {
    const anthropic = await run(anthropicRows(ANTHROPIC_PAGE, "2026-12-15"))
    expect(anthropic.map((row) => `${row.model} ${row.tier}`)).toEqual([
      "claude-mythos-5-2 standard",
      "claude-opus-5-5 standard",
      "claude-opus-4-5 standard",
      "claude-haiku-5-5 standard",
      "claude-haiku-5-5 long",
    ])
    const opus = anthropic.find((row) => row.model === "claude-opus-5-5")
    expect(opus).toMatchObject({
      input: 4,
      cacheWrite5m: 5,
      cacheWrite1h: 8,
      cacheRead: 0.2,
      output: 20,
      fastInput: 8,
      fastOutput: 40,
      usMultiplier: 1.1,
      webSearchPer1k: 10,
      sourceUrl: PRICE_PAGES.anthropic,
      retrieved: "2026-12-15",
    })
    expect(anthropic.find((row) => row.model === "claude-opus-4-5")?.usMultiplier).toBe("none")
    expect(anthropic.find((row) => row.tier === "long")).toMatchObject({
      abovePromptTokens: 100_000,
      input: 0.5,
      output: 2.5,
    })

    const openai = await run(openaiRows(OPENAI_PAGE, "2026-12-15"))
    expect(openai.map((row) => `${row.model} ${row.tier}`)).toEqual([
      "gpt-6.2-sol standard",
      "gpt-6.2-sol long",
      "gpt-5.5-pro standard",
      "gpt-5.5-pro long",
      "gpt-4o-mini standard",
    ])
    expect(openai[1]).toMatchObject({ abovePromptTokens: 272_000, input: 4, cacheRead: 0.2 })
    expect(openai[2]?.cacheRead).toBe("missing")
    // Only the Standard tables are read, and the fixed-block search models have no search price.
    expect(openai[4]).toMatchObject({ input: 0.15, cacheRead: 0.075, webSearchPer1k: "missing" })
    expect(openai[0]?.webSearchPer1k).toBe(10)

    const zai = await run(zaiRows(ZAI_PAGE, "2026-12-15"))
    expect(zai.map((row) => row.model)).toEqual(["glm-5.4", "glm-5"])
    expect(zai[0]).toMatchObject({ input: 1.4, cacheRead: 0.26, output: 4.4, webSearchPer1k: 10 })

    const minimax = await run(minimaxRows(MINIMAX_PAGE, "2026-12-15"))
    expect(minimax).toHaveLength(1)
    expect(minimax[0]).toMatchObject({
      model: "minimax-m4",
      input: 0.8,
      cacheRead: 0.05,
      output: 3.1,
    })
  })

  test("a page whose table header changed stops the read instead of shifting a column", async () => {
    const changed = ANTHROPIC_PAGE.replace("5m cache writes", "5 minute cache writes")
    expect((await fails(anthropicRows(changed, "2026-12-15")))._tag).toBe("SourceChanged")
    const noFact = ANTHROPIC_PAGE.replace("incurs a 1.1x multiplier", "incurs a multiplier")
    expect((await fails(anthropicRows(noFact, "2026-12-15")))._tag).toBe("SourceChanged")
    expect(
      (await fails(openaiRows(OPENAI_PAGE.replace("Short context input", "Input"), "x")))._tag,
    ).toBe("SourceChanged")
  })

  test("the long-context threshold reads when the page states it in full tokens", async () => {
    const page = OPENAI_PAGE.replace(
      "Short context: ≤272K input tokens. Long context: >272K input tokens.",
      "For models and service tiers with **Long** rates, use **Short** for requests with up to 272,000 input tokens, including cached input. Above 272,000 input tokens, Long rates apply to all input and output tokens in that request.",
    )
    const openai = await run(openaiRows(page, "2026-12-21"))
    expect(openai[1]).toMatchObject({ tier: "long", abovePromptTokens: 272_000 })
  })

  test("a MiniMax row for another endpoint of a model is left out", async () => {
    const minimax = await run(minimaxRows(MINIMAX_PAGE, "2026-12-21"))
    expect(minimax.map((row) => row.model)).toEqual(["minimax-m4"])
  })

  test("a refresh writes a table that decodes and prices the page's models", async () => {
    const summary = await run(refreshFrom(pages(), scratch, "2026-12-15"))
    expect(summary.byProvider).toEqual({ anthropic: 5, openai: 5, zai: 2, minimax: 1 })
    const written = readFileSync(join(scratch, "api-prices.csv"), "utf8")
    const rows = await run(decodePriceRows(written))
    expect(rows).toHaveLength(13)
    expect(usdOf(requestCost("claude-opus-5-5", { ...none, input: MTOK }, {}, rows))).toBe(4)
  })

  test("the refresh refuses a page that is not the provider's own pricing page, and writes nothing", async () => {
    const aggregator = pages({
      anthropic: { url: "https://artificialanalysis.ai/models/claude-opus-5-5" },
    })
    const error = await fails(refreshFrom(aggregator, scratch, "2026-12-15"))
    expect(error._tag).toBe("NonPrimarySource")
    expect(existsSync(join(scratch, "api-prices.csv"))).toBe(false)
    // The right host with another page is refused too.
    const other = pages({ openai: { url: "https://developers.openai.com/api/docs/models" } })
    expect((await fails(refreshFrom(other, scratch, "2026-12-15")))._tag).toBe("NonPrimarySource")
  })

  test("a fetch that ends on another address is refused, and so is a command that returns one", async () => {
    const redirect = (url: string): Promise<Reply> =>
      Promise.resolve({
        status: 200,
        url: "https://example.com/pricing",
        text: () => Promise.resolve(url),
      })
    expect((await fails(fetchPages(scratch, redirect)))._tag).toBe("NonPrimarySource")
    const work = join(scratch, "work")
    const out = join(scratch, "out")
    const error = await fails(
      execute([work, out], {
        fetch: () => Effect.succeed(pages({ zai: { url: "https://z.ai/blog/glm-pricing" } })),
      }),
    )
    expect(error._tag).toBe("NonPrimarySource")
    expect(existsSync(join(out, "api-prices.csv"))).toBe(false)
  })

  test("a page that did not answer 200, or a model that lost its price, stops the refresh before it writes", async () => {
    const blocked = await fails(
      refreshFrom(pages({ openai: { status: 403 } }), scratch, "2026-12-15"),
    )
    expect(blocked._tag).toBe("SourceIncomplete")
    expect(existsSync(join(scratch, "api-prices.csv"))).toBe(false)

    await run(refreshFrom(pages(), scratch, "2026-12-15"))
    const before = readFileSync(join(scratch, "api-prices.csv"), "utf8")
    const without = pages({
      zai: { text: ZAI_PAGE.replace(/\| GLM-5 \|.*\n/, "") },
    })
    const lost = await fails(refreshFrom(without, scratch, "2026-12-16"))
    expect(lost._tag).toBe("SourceIncomplete")
    expect(lost.message).toContain("zai glm-5 standard")
    expect(readFileSync(join(scratch, "api-prices.csv"), "utf8")).toBe(before)
  })

  test("the refresh takes only a new, empty scratch directory", async () => {
    writeFileSync(join(scratch, "old.md"), "dump")
    const error = await fails(execute([scratch], { fetch: () => Effect.succeed(pages()) }))
    expect(error._tag).toBe("Usage")
    expect((await fails(execute([], { fetch: () => Effect.succeed(pages()) })))._tag).toBe("Usage")
  })
})
