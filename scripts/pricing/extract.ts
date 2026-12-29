/**
 * Reads each vendor's pricing page (as the Markdown rendering of the page itself) into price rows
 * (docs/maintain/pricing-refresh.md). Every reader checks the page's table headers and the facts it
 * applies to every row (the data-residency multiplier, the web-search price, the long-context
 * threshold) and fails when one changed, so a redesigned page stops the refresh instead of shifting
 * a column into a wrong price.
 */
import { Data, Effect } from "effect"

import {
  canonicalModel,
  PRICE_PAGES,
  type Price,
  type PriceRow,
  type Provider,
} from "../../pkg/core/src/pricing/prices.ts"

/** A page no longer has the table, header or sentence a reader depends on. */
export class SourceChanged extends Data.TaggedError("SourceChanged")<{
  readonly source: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.source}: ${this.detail}`
  }
}

/** A table of a Markdown page: its header cells and the cells of each row. */
export interface Table {
  readonly header: ReadonlyArray<string>
  readonly rows: ReadonlyArray<ReadonlyArray<string>>
}

const cells = (line: string): ReadonlyArray<string> =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim())

const SEPARATOR = /^\|[\s:|-]+\|$/

/**
 * The tables under the Markdown heading `heading` (for example `## Model pricing`), up to the next
 * heading of the same or a higher level. A table is a run of lines that start with `|`, its second
 * line the separator.
 */
export const tablesUnder = (text: string, heading: string): ReadonlyArray<Table> => {
  const lines = text.split("\n")
  const start = lines.findIndex((line) => line.trim() === heading)
  if (start < 0) return []
  const level = heading.length - heading.replace(/^#+/, "").length
  const tables: Array<Table> = []
  let run: Array<string> = []
  const close = () => {
    const [head, separator, ...body] = run
    if (head !== undefined && separator !== undefined && SEPARATOR.test(separator))
      tables.push({ header: cells(head), rows: body.map(cells) })
    run = []
  }
  for (const line of lines.slice(start + 1)) {
    const mark = /^(#+)\s/.exec(line)
    if (mark !== null && (mark[1]?.length ?? 0) <= level) break
    if (line.trim().startsWith("|")) run.push(line.trim())
    else close()
  }
  close()
  return tables
}

const MISSING = "missing"

const joinNote = (parts: ReadonlyArray<string>): string => parts.join("; ")

const same = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): boolean =>
  left.length === right.length && left.every((cell, at) => cell === right[at])

const baseRow = (provider: Provider, model: string, retrieved: string, note: string): PriceRow => ({
  provider,
  model,
  tier: "standard",
  abovePromptTokens: null,
  input: MISSING,
  cacheWrite5m: MISSING,
  cacheWrite1h: MISSING,
  cacheWrite30m: MISSING,
  cacheWrite12h: MISSING,
  cacheRead: MISSING,
  output: MISSING,
  fastInput: MISSING,
  fastOutput: MISSING,
  usMultiplier: MISSING,
  webSearchPer1k: MISSING,
  sourceUrl: PRICE_PAGES[provider],
  retrieved,
  note,
})

const rounded = (value: number): number => Number(value.toFixed(9))

// ---------------------------------------------------------------------------------------------
// Anthropic: https://platform.claude.com/docs/en/about-claude/pricing

const ANTHROPIC = "Anthropic pricing page"
const ANTHROPIC_HEADER = [
  "Model",
  "Base input tokens",
  "5m cache writes",
  "1h cache writes",
  "Cache hits and refreshes",
  "Output tokens",
]
const FAST_HEADER = ["Model", "Input", "Output"]

const anthropicPrice = (cell: string, unit: string): number | undefined => {
  const match = new RegExp(`^\\$(\\d+(?:\\.\\d+)?)${unit}$`).exec(
    cell.replace(/<sup>.*?<\/sup>/g, "").trim(),
  )
  return match?.[1] === undefined ? undefined : Number(match[1])
}

interface Named {
  readonly id: string
  readonly name: string
  readonly version: readonly [number, number]
  readonly rest: string
}

const anthropicModel = (cell: string): Named | undefined => {
  const text = cell.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim()
  const match = /^(Claude (Fable|Mythos|Opus|Sonnet|Haiku) (\d+)(?:\.(\d+))?)\b\s*(.*)$/.exec(text)
  if (match === null) return undefined
  const [, name = "", family = "", major = "0", minor, rest = ""] = match
  return {
    id: canonicalModel(`claude-${family}-${major}${minor === undefined ? "" : `-${minor}`}`),
    name,
    version: [Number(major), Number(minor ?? 0)],
    rest,
  }
}

/** The Anthropic rows: the model table, the fast-mode table and the facts applied to all rows. */
export const anthropicRows = (
  text: string,
  retrieved: string,
): Effect.Effect<ReadonlyArray<PriceRow>, SourceChanged> =>
  Effect.gen(function* () {
    const fail = (detail: string) => Effect.fail(new SourceChanged({ source: ANTHROPIC, detail }))

    const usMatch = /`inference_geo` parameter incurs a (\d+(?:\.\d+)?)x multiplier/.exec(text)?.[1]
    const geoFloor =
      /Models earlier than Claude (\d+)\.(\d+) don.t support the `inference_geo`/.exec(text)
    const searchMatch = /web search costs \*\*\$(\d+(?:\.\d+)?) USD per ([\d,]+) searches\*\*/.exec(
      text,
    )
    if (usMatch === undefined || geoFloor === null)
      return yield* fail("the data-residency multiplier and its first model version are not stated")
    if (searchMatch === null) return yield* fail("the web search price is not stated")
    const usMultiplier = Number(usMatch)
    const floor: readonly [number, number] = [Number(geoFloor[1]), Number(geoFloor[2])]
    const webSearchPer1k = rounded(
      (Number(searchMatch[1]) * 1000) / Number((searchMatch[2] ?? "").replaceAll(",", "")),
    )

    const modelTable = tablesUnder(text, "## Model pricing").find((table) =>
      same(table.header, ANTHROPIC_HEADER),
    )
    if (modelTable === undefined)
      return yield* fail(`no "Model pricing" table with the header ${ANTHROPIC_HEADER.join(" | ")}`)

    const fastTable = tablesUnder(text, "### Fast mode pricing").find((table) =>
      same(table.header, FAST_HEADER),
    )
    if (fastTable === undefined)
      return yield* fail(`no "Fast mode pricing" table with the header ${FAST_HEADER.join(" | ")}`)
    const fast = new Map<string, { readonly input: number; readonly output: number }>()
    for (const [name = "", input = "", output = ""] of fastTable.rows) {
      const model = anthropicModel(name)
      const inPrice = anthropicPrice(input, " USD / MTok")
      const outPrice = anthropicPrice(output, " USD / MTok")
      if (model === undefined || inPrice === undefined || outPrice === undefined)
        return yield* fail(`a fast mode row does not read: ${name} | ${input} | ${output}`)
      fast.set(model.id, { input: inPrice, output: outPrice })
    }

    const rows: Array<PriceRow> = []
    const long = new Map<string, number>()
    for (const [nameCell = "", ...prices] of modelTable.rows) {
      const model = anthropicModel(nameCell)
      const numbers = prices.map((cell) => anthropicPrice(cell, " / MTok"))
      if (model === undefined || numbers.length !== 5 || numbers.some((n) => n === undefined))
        return yield* fail(`a model row does not read: ${nameCell}`)
      const [input, write5m, write1h, read, output] = numbers as ReadonlyArray<number>
      const tierMatch = /^\(for prompts (up to|over) ([\d,]+) tokens\)$/.exec(model.rest)
      const threshold = tierMatch === null ? null : Number((tierMatch[2] ?? "").replaceAll(",", ""))
      const isLong = tierMatch?.[1] === "over"
      if (rows.some((row) => row.model === model.id && row.tier === (isLong ? "long" : "standard")))
        return yield* fail(`${model.name} appears twice`)
      if (threshold !== null) {
        const known = long.get(model.id)
        if (known !== undefined && known !== threshold)
          return yield* fail(`${model.name} has two different long-context thresholds`)
        long.set(model.id, threshold)
      }
      const speeds = isLong ? undefined : fast.get(model.id)
      rows.push({
        ...baseRow(
          "anthropic",
          model.id,
          retrieved,
          joinNote([
            `Model pricing row "${model.name}${tierMatch === null ? "" : ` ${model.rest}`}"`,
            ...(speeds === undefined ? [] : ["Fast mode pricing"]),
            "Data residency pricing",
            "Web search tool",
          ]),
        ),
        tier: isLong ? "long" : "standard",
        abovePromptTokens: isLong ? threshold : null,
        input: input ?? MISSING,
        cacheWrite5m: write5m ?? MISSING,
        cacheWrite1h: write1h ?? MISSING,
        cacheRead: read ?? MISSING,
        output: output ?? MISSING,
        fastInput: speeds?.input ?? MISSING,
        fastOutput: speeds?.output ?? MISSING,
        usMultiplier:
          model.version[0] > floor[0] ||
          (model.version[0] === floor[0] && model.version[1] >= floor[1])
            ? usMultiplier
            : "none",
        webSearchPer1k,
      })
    }
    for (const id of fast.keys())
      if (!rows.some((row) => row.model === id))
        return yield* fail(`the fast mode table prices ${id}, which the model table does not list`)
    for (const row of rows)
      if (row.tier === "long" && !rows.some((r) => r.model === row.model && r.tier === "standard"))
        return yield* fail(`${row.model} has a long-context row without its standard row`)
    return rows
  })

// ---------------------------------------------------------------------------------------------
// OpenAI: https://developers.openai.com/api/docs/pricing

const OPENAI = "OpenAI pricing page"

const TOKEN_COLUMNS = {
  input: "Short context input",
  output: "Short context output",
  cacheRead: "Short context cached input",
  write30m: "Short context 30m write",
  write12h: "Short context 12h write",
  longInput: "Long context input",
  longOutput: "Long context output",
  longCacheRead: "Long context cached input",
  longWrite30m: "Long context 30m write",
  longWrite12h: "Long context 12h write",
} as const

const SIMPLE_COLUMNS = { input: "Input", output: "Output", cacheRead: "Cached input" } as const

const openaiPrice = (cell: string): Price | undefined => {
  if (cell === "-") return MISSING
  const match = /^\$(\d+(?:\.\d+)?)$/.exec(cell)
  return match?.[1] === undefined ? undefined : Number(match[1])
}

/** The OpenAI rows of the "Standard pricing data" tables, with the short and long context prices. */
export const openaiRows = (
  text: string,
  retrieved: string,
): Effect.Effect<ReadonlyArray<PriceRow>, SourceChanged> =>
  Effect.gen(function* () {
    const fail = (detail: string) => Effect.fail(new SourceChanged({ source: OPENAI, detail }))

    // The page has stated the threshold in thousands ("Long context: >272K input tokens") and in
    // full ("Above 272,000 input tokens, Long rates apply"); both name the same prompt length.
    const thousands = /Long context: >([\d,]+)K input tokens/.exec(text)?.[1]
    const tokens = /Above ([\d,]+) input tokens, Long rates apply/.exec(text)?.[1]
    const searchMatch = /Web search \(incl\. images\) \| \$(\d+(?:\.\d+)?) \/ 1k calls/.exec(
      text,
    )?.[1]
    if (thousands === undefined && tokens === undefined)
      return yield* fail("the long-context threshold is not stated")
    if (searchMatch === undefined) return yield* fail("the web search price is not stated")
    const threshold =
      thousands === undefined
        ? Number((tokens ?? "").replaceAll(",", ""))
        : Number(thousands.replaceAll(",", "")) * 1000
    const webSearchPer1k = Number(searchMatch)
    // Search content of these models is billed as a fixed block of tokens, which a per-search
    // price does not describe, so their search price stays missing.
    const special = new Set(
      /For `([^`]+)` and `([^`]+)` with the non-preview web search tool, search content tokens are billed as a fixed block/
        .exec(text)
        ?.slice(1, 3) ?? [],
    )

    const tables = tablesUnder(text, "### Standard pricing data")
    if (tables.length === 0) return yield* fail('no table under "Standard pricing data"')
    const rows: Array<PriceRow> = []
    for (const table of tables) {
      const at = (name: string) => table.header.indexOf(name)
      const wide = Object.values(TOKEN_COLUMNS).every((name) => at(name) >= 0)
      const simple = Object.values(SIMPLE_COLUMNS).every((name) => at(name) >= 0)
      if (table.header[0] !== "Model" || (!wide && !simple))
        return yield* fail(`a table has an unknown header: ${table.header.join(" | ")}`)
      for (const row of table.rows) {
        const id = /^([a-z0-9][a-z0-9.-]*)/.exec(row[0] ?? "")?.[1]
        if (id === undefined) return yield* fail(`a model row does not read: ${row.join(" | ")}`)
        const value = (name: string): Price | undefined => openaiPrice(row[at(name)] ?? "")
        const model = canonicalModel(id)
        if (rows.some((existing) => existing.model === model))
          return yield* fail(`${model} appears twice`)
        const search = special.has(id) ? MISSING : webSearchPer1k
        const note = (tier: string) =>
          joinNote([`Standard pricing data row "${row[0] ?? id}"`, tier, "Web search tool"])
        const names = wide ? Object.values(TOKEN_COLUMNS) : Object.values(SIMPLE_COLUMNS)
        const values = names.map(value)
        if (values.some((price) => price === undefined))
          return yield* fail(`a price does not read in the row of ${id}: ${row.join(" | ")}`)
        if (!wide) {
          rows.push({
            ...baseRow("openai", model, retrieved, note("standard tier")),
            input: value(SIMPLE_COLUMNS.input) ?? MISSING,
            output: value(SIMPLE_COLUMNS.output) ?? MISSING,
            cacheRead: value(SIMPLE_COLUMNS.cacheRead) ?? MISSING,
            webSearchPer1k: search,
          })
          continue
        }
        rows.push({
          ...baseRow("openai", model, retrieved, note("short context")),
          input: value(TOKEN_COLUMNS.input) ?? MISSING,
          output: value(TOKEN_COLUMNS.output) ?? MISSING,
          cacheRead: value(TOKEN_COLUMNS.cacheRead) ?? MISSING,
          cacheWrite30m: value(TOKEN_COLUMNS.write30m) ?? MISSING,
          cacheWrite12h: value(TOKEN_COLUMNS.write12h) ?? MISSING,
          webSearchPer1k: search,
        })
        const longPrices = [
          value(TOKEN_COLUMNS.longInput),
          value(TOKEN_COLUMNS.longOutput),
          value(TOKEN_COLUMNS.longCacheRead),
        ]
        if (longPrices.some((price) => typeof price === "number"))
          rows.push({
            ...baseRow("openai", model, retrieved, note("long context")),
            tier: "long",
            abovePromptTokens: threshold,
            input: value(TOKEN_COLUMNS.longInput) ?? MISSING,
            output: value(TOKEN_COLUMNS.longOutput) ?? MISSING,
            cacheRead: value(TOKEN_COLUMNS.longCacheRead) ?? MISSING,
            cacheWrite30m: value(TOKEN_COLUMNS.longWrite30m) ?? MISSING,
            cacheWrite12h: value(TOKEN_COLUMNS.longWrite12h) ?? MISSING,
            webSearchPer1k: search,
          })
      }
    }
    return rows
  })

// ---------------------------------------------------------------------------------------------
// Z.ai: https://docs.z.ai/guides/overview/pricing

const ZAI = "Z.ai pricing page"
const ZAI_HEADER = ["Model", "Input", "Cached Input", "Cached Input Storage", "Output"]

const zaiPrice = (cell: string): number | undefined => {
  const match = /^\\?\$(\d+(?:\.\d+)?)$/.exec(cell)
  return match?.[1] === undefined ? undefined : Number(match[1])
}

/** The Z.ai rows of the "Latest Models" and "Text Models" tables, and the web search price. */
export const zaiRows = (
  text: string,
  retrieved: string,
): Effect.Effect<ReadonlyArray<PriceRow>, SourceChanged> =>
  Effect.gen(function* () {
    const fail = (detail: string) => Effect.fail(new SourceChanged({ source: ZAI, detail }))

    const tools = tablesUnder(text, "### Built-in Tools").find((table) =>
      same(table.header, ["Tool", "Cost"]),
    )
    const search = tools?.rows.find(([tool]) => tool === "Web Search")?.[1]
    const perUse = /^\\?\$(\d+(?:\.\d+)?) \/ use$/.exec(search ?? "")?.[1]
    if (perUse === undefined) return yield* fail('the "Web Search" price per use is not stated')
    const webSearchPer1k = rounded(Number(perUse) * 1000)

    const rows: Array<PriceRow> = []
    for (const heading of ["### Latest Models", "### Text Models"]) {
      const table = tablesUnder(text, heading).find((candidate) =>
        same(candidate.header, ZAI_HEADER),
      )
      if (table === undefined)
        return yield* fail(`no table under "${heading}" with the header ${ZAI_HEADER.join(" | ")}`)
      for (const [name = "", input = "", cached = "", , output = ""] of table.rows) {
        const model = canonicalModel(name)
        const prices = [zaiPrice(input), zaiPrice(cached), zaiPrice(output)]
        if (model === "" || prices.some((price) => price === undefined))
          return yield* fail(
            `a model row does not read: ${name} | ${input} | ${cached} | ${output}`,
          )
        if (rows.some((row) => row.model === model)) return yield* fail(`${model} appears twice`)
        rows.push({
          ...baseRow(
            "zai",
            model,
            retrieved,
            joinNote([
              `${heading.slice(4)} row "${name}"`,
              "Cached Input Storage is free for a limited time, a price the page does not give",
              "Built-in Tools Web Search",
            ]),
          ),
          input: prices[0] ?? MISSING,
          cacheRead: prices[1] ?? MISSING,
          output: prices[2] ?? MISSING,
          webSearchPer1k,
        })
      }
    }
    return rows
  })

// ---------------------------------------------------------------------------------------------
// MiniMax: https://platform.minimax.io/docs/pricing/overview

const MINIMAX = "MiniMax pricing page"
const MINIMAX_HEADER = [
  "Model",
  "Input $ / M tokens",
  "Output $ / M tokens",
  "Prompt caching Read $ / M tokens",
]

const minimaxPrice = (cell: string): number | undefined => {
  const match = /^\\?\$(\d+(?:\.\d+)?)$/.exec(cell)
  return match?.[1] === undefined ? undefined : Number(match[1])
}

/** The MiniMax rows of the "Official Models" table. */
export const minimaxRows = (
  text: string,
  retrieved: string,
): Effect.Effect<ReadonlyArray<PriceRow>, SourceChanged> =>
  Effect.gen(function* () {
    const fail = (detail: string) => Effect.fail(new SourceChanged({ source: MINIMAX, detail }))
    const unbold = (cell: string) => cell.replaceAll("**", "").replace(/\\\$/g, "$").trim()
    const table = tablesUnder(text, "### Official Models").find((candidate) =>
      same(candidate.header.map(unbold), MINIMAX_HEADER),
    )
    if (table === undefined)
      return yield* fail(`no "Official Models" table with the header ${MINIMAX_HEADER.join(" | ")}`)
    const rows: Array<PriceRow> = []
    for (const [name = "", input = "", output = "", cached = ""] of table.rows) {
      // A row whose name continues past the bold model name ("**MiniMax-M4** US Hosting (by
      // partners)") prices another endpoint of that model, which the table does not model.
      const bold = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(name.trim())
      if (bold !== null && (bold[2] ?? "") !== "") continue
      const model = canonicalModel(name.replaceAll("**", ""))
      const prices = [minimaxPrice(input), minimaxPrice(output), minimaxPrice(cached)]
      if (model === "" || prices.some((price) => price === undefined))
        return yield* fail(`a model row does not read: ${name} | ${input} | ${output} | ${cached}`)
      if (rows.some((row) => row.model === model)) return yield* fail(`${model} appears twice`)
      rows.push({
        ...baseRow(
          "minimax",
          model,
          retrieved,
          `Official Models row "${name.replaceAll("**", "")}"`,
        ),
        input: prices[0] ?? MISSING,
        output: prices[1] ?? MISSING,
        cacheRead: prices[2] ?? MISSING,
      })
    }
    return rows
  })

// ---------------------------------------------------------------------------------------------
// Moonshot: https://platform.kimi.ai/docs/guide/kimi-k3-2-flash-quickstart

const MOONSHOT = "Moonshot K3.2 Flash page"

/**
 * The K3.2 Flash row, from the sentence of its own page that states the price. Moonshot's price
 * list draws its numbers with a script, so its Markdown has none and the other models stay out.
 */
export const moonshotRows = (
  text: string,
  retrieved: string,
): Effect.Effect<ReadonlyArray<PriceRow>, SourceChanged> => {
  const price = String.raw`\\?\$(\d+(?:\.\d+)?) / MTok`
  const match = new RegExp(
    `^\`(kimi-k3\\.2-flash)\` uses flat pay-as-you-go pricing .*?: ${price} for input, ${price} for output, and ${price} for cached input\\b`,
    "m",
  ).exec(text)
  if (match === null)
    return Effect.fail(
      new SourceChanged({
        source: MOONSHOT,
        detail: "the sentence with the K3.2 Flash price is not in the page",
      }),
    )
  const [, model = "", input, output, cached] = match
  return Effect.succeed([
    {
      ...baseRow(
        "moonshot",
        canonicalModel(model),
        retrieved,
        `Performance and cost efficiency, the price sentence of "${model}"; it gives no cache write price`,
      ),
      input: Number(input),
      output: Number(output),
      cacheRead: Number(cached),
    },
  ])
}

/** The reader of each provider's page. */
export const READERS: Readonly<
  Record<
    Provider,
    (text: string, retrieved: string) => Effect.Effect<ReadonlyArray<PriceRow>, SourceChanged>
  >
> = {
  anthropic: anthropicRows,
  openai: openaiRows,
  zai: zaiRows,
  minimax: minimaxRows,
  moonshot: moonshotRows,
}
