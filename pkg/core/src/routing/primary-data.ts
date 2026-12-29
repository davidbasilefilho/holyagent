import { Schema, SchemaTransformation } from "effect"

import aaComponentsCsv from "./data/aa-components.csv" with { type: "text" }
import arenaCsv from "./data/arena.csv" with { type: "text" }
import componentsCsv from "./data/components.csv" with { type: "text" }
import costCsv from "./data/cost.csv" with { type: "text" }
import indexCsv from "./data/index.csv" with { type: "text" }
import joinedCsv from "./data/joined.csv" with { type: "text" }

/**
 * The routing dataset: scores from each Coding Agent Index component's own publisher, computed by
 * the index's method, joined with MyPriors' subscription cost per task, and the arena.ai boards.
 * The six CSVs next to this file are the record, written only by `scripts/routing-data/`
 * (docs/maintain/routing-data-refresh.md); every score and cost row carries its source URL and
 * retrieval date, and a value a source does not publish is `missing`. No estimate is stored here:
 * `aa-components.csv` holds Artificial Analysis' (AA's) own runs, apart from the publishers'
 * scores, and `coding-index.ts` estimates the gaps from them and marks each estimate.
 */

/** The three components of the AA Coding Agent Index v2.1, spelled as `components.csv` spells them. */
export const BENCHMARKS = {
  frontierCode: "FrontierCode 2.0",
  terminalBench: "Terminal-Bench 4.1",
  sweAtlasQna: "SWE-Atlas-QnA (SWE Atlas v1.1 QnA lane)",
} as const

/** One component of the index, whoever ran it. */
export type IndexComponent = keyof typeof BENCHMARKS

/** One component benchmark's name. */
export type Benchmark = (typeof BENCHMARKS)[IndexComponent]

/**
 * The same three components as AA runs and grades them, spelled as `aa-components.csv` spells them:
 * other names than the publishers', so a row of one never reads as a row of the other.
 */
export const AA_BENCHMARKS = {
  frontierCode: "FrontierCode-AA 2.0",
  terminalBench: "Terminal-Bench 4.1 (AA run)",
  sweAtlasQna: "SWE-Atlas-QnA-AA",
} as const satisfies Record<IndexComponent, string>

const MISSING = "missing"
const NONE = "none"

/**
 * A finite number cell. An empty cell is refused: `NumberFromString` alone reads it as 0, which
 * would turn a blank or hand-edited cell into a real score.
 */
const NumberCell = Schema.NonEmptyString.pipe(
  Schema.decodeTo(Schema.Finite, SchemaTransformation.numberFromString),
)

/** A number cell, or the literal a source's absence is written as; the literal is tried first. */
const valueOr = <L extends Schema.Literal<string>>(absent: L) => Schema.Union([absent, NumberCell])

const ComponentRow = Schema.Struct({
  harness: Schema.String,
  model: Schema.String,
  effort: Schema.String,
  benchmark: Schema.Literals(Object.values(BENCHMARKS)),
  score: valueOr(Schema.Literal(MISSING)),
  source_url: Schema.String,
  retrieved: Schema.String,
  note: Schema.String,
})

const AaComponentRow = Schema.Struct({
  harness: Schema.String,
  model: Schema.String,
  effort: Schema.String,
  benchmark: Schema.Literals(Object.values(AA_BENCHMARKS)),
  score: NumberCell,
  source_url: Schema.String,
  retrieved: Schema.String,
  note: Schema.String,
})

const IndexRow = Schema.Struct({
  harness: Schema.String,
  model: Schema.String,
  effort: Schema.String,
  computed_index: valueOr(Schema.Literal(NONE)),
  aa_published: valueOr(Schema.Literal("not published")),
  components_missing: Schema.String,
})

const CostRow = Schema.Struct({
  model: Schema.String,
  effort: Schema.String,
  subscription_cost_usd: valueOr(Schema.Literal(MISSING)),
  source_url: Schema.String,
  retrieved: Schema.String,
})

/** The dataset arena.ai publishes its boards in, on Hugging Face. */
export const ARENA_DATASET = "lmarena-ai/leaderboard-dataset"

const ArenaBoard = Schema.Literals(["E5", "E7", "E9", "E10", "E11"])

/** An arena.ai board the dataset has, by its label in docs/reference/routing-evidence.md. */
export type ArenaDatasetBoard = typeof ArenaBoard.Type

const ArenaCsvRow = Schema.Struct({
  board: ArenaBoard,
  model: Schema.NonEmptyString,
  effort: Schema.NonEmptyString,
  score: NumberCell,
  lower: NumberCell,
  upper: NumberCell,
  published: Schema.NonEmptyString,
  source_url: Schema.NonEmptyString,
  retrieved: Schema.NonEmptyString,
})

const JoinedRow = Schema.Struct({
  harness: Schema.String,
  model: Schema.String,
  effort: Schema.String,
  index: valueOr(Schema.Literal(NONE)),
  cost: valueOr(Schema.Literal(MISSING)),
  points_per_dollar: valueOr(Schema.Literal(NONE)),
})

/**
 * One value of one component benchmark for one harness, model and effort, or `missing` where the
 * publisher has no such row. `note` names the exact field or table row the value was read from.
 */
export interface ComponentValue {
  readonly harness: string
  readonly model: string
  readonly effort: string
  readonly benchmark: Benchmark
  readonly score: number | typeof MISSING
  readonly sourceUrl: string
  readonly retrieved: string
  readonly note: string
}

/**
 * One component's score in AA's own run of one harness, model and effort: an input of the
 * estimates, never a measured value of the index. A variant AA has not run has no row.
 */
export interface AaComponentValue {
  readonly harness: string
  readonly model: string
  readonly effort: string
  readonly benchmark: (typeof AA_BENCHMARKS)[IndexComponent]
  readonly score: number
  readonly sourceUrl: string
  readonly retrieved: string
  readonly note: string
}

/**
 * The index of one harness, model and effort: the mean of its three components where all three
 * exist, else `none` with the missing ones named. `aaPublished` is AA's own row, a secondary
 * cross-check that no rule reads.
 */
export interface IndexValue {
  readonly harness: string
  readonly model: string
  readonly effort: string
  readonly computed: number | typeof NONE
  readonly aaPublished: number | "not published"
  readonly missing: string
}

/** MyPriors' subscription cost per task in USD for one model and effort, or `missing`. */
export interface CostValue {
  readonly model: string
  readonly effort: string
  readonly usd: number | typeof MISSING
  readonly sourceUrl: string
  readonly retrieved: string
}

/** The index and the cost of one harness, model and effort, and the index points per dollar. */
export interface JoinedValue {
  readonly harness: string
  readonly model: string
  readonly effort: string
  readonly index: number | typeof NONE
  readonly cost: number | typeof MISSING
  readonly pointsPerDollar: number | typeof NONE
}

/**
 * Splits CSV text into records keyed by the header row: fields separated by commas, a field wrapped
 * in double quotes may hold commas and doubled quotes, and every row must have as many fields as
 * the header.
 */
export const parseCsv = (text: string): ReadonlyArray<Readonly<Record<string, string>>> => {
  const rows: Array<Array<string>> = []
  let row: Array<string> = []
  let field = ""
  let quoted = false
  for (let at = 0; at < text.length; at++) {
    const char = text[at]
    if (quoted) {
      if (char !== '"') field += char
      else if (text[at + 1] === '"') {
        field += '"'
        at++
      } else quoted = false
    } else if (char === '"') quoted = true
    else if (char === ",") {
      row.push(field)
      field = ""
    } else if (char === "\n") {
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else if (char !== "\r") field += char
  }
  if (quoted) throw new Error("CSV ends inside a quoted field")
  if (field !== "" || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  const [header, ...body] = rows
  if (header === undefined) return []
  return body.map((fields, line) => {
    if (fields.length !== header.length)
      throw new Error(
        `CSV row ${line + 2} has ${fields.length} fields, the header ${header.length}`,
      )
    return Object.fromEntries(header.map((name, at) => [name, fields[at] ?? ""]))
  })
}

const decode = <S extends Schema.Decoder<unknown>>(schema: S, text: string) =>
  Schema.decodeUnknownSync(Schema.Array(schema), { onExcessProperty: "error" })(parseCsv(text))

/**
 * Decodes the text of a `components.csv`. Throws on a row that does not fit, an empty score cell
 * and an unknown column included.
 */
export const decodeComponentRows = (text: string): ReadonlyArray<ComponentValue> =>
  decode(ComponentRow, text).map((row) => ({
    harness: row.harness,
    model: row.model,
    effort: row.effort,
    benchmark: row.benchmark,
    score: row.score,
    sourceUrl: row.source_url,
    retrieved: row.retrieved,
    note: row.note,
  }))

/** Every row of `components.csv`: each component benchmark for each harness, model and effort. */
export const COMPONENT_ROWS: ReadonlyArray<ComponentValue> = decodeComponentRows(componentsCsv)

/** Every row of `aa-components.csv`: AA's own run of each component. */
export const AA_COMPONENT_ROWS: ReadonlyArray<AaComponentValue> = decode(
  AaComponentRow,
  aaComponentsCsv,
).map((row) => ({
  harness: row.harness,
  model: row.model,
  effort: row.effort,
  benchmark: row.benchmark,
  score: row.score,
  sourceUrl: row.source_url,
  retrieved: row.retrieved,
  note: row.note,
}))

/** Every row of `index.csv`. */
export const INDEX_ROWS: ReadonlyArray<IndexValue> = decode(IndexRow, indexCsv).map((row) => ({
  harness: row.harness,
  model: row.model,
  effort: row.effort,
  computed: row.computed_index,
  aaPublished: row.aa_published,
  missing: row.components_missing,
}))

/** Every row of `cost.csv`. */
export const COST_ROWS: ReadonlyArray<CostValue> = decode(CostRow, costCsv).map((row) => ({
  model: row.model,
  effort: row.effort,
  usd: row.subscription_cost_usd,
  sourceUrl: row.source_url,
  retrieved: row.retrieved,
}))

/** Every row of `joined.csv`. */
export const JOINED_ROWS: ReadonlyArray<JoinedValue> = decode(JoinedRow, joinedCsv).map((row) => ({
  harness: row.harness,
  model: row.model,
  effort: row.effort,
  index: row.index,
  cost: row.cost,
  pointsPerDollar: row.points_per_dollar,
}))

/** Every row of `arena.csv`: one model at one effort on one arena.ai board, with its interval. */
export const ARENA_ROWS = decode(ArenaCsvRow, arenaCsv)

const key = (...parts: ReadonlyArray<string>): string => parts.join("|")

const componentIndex = new Map(
  COMPONENT_ROWS.map((row) => [key(row.harness, row.model, row.effort, row.benchmark), row]),
)
const indexIndex = new Map(INDEX_ROWS.map((row) => [key(row.harness, row.model, row.effort), row]))
const costIndex = new Map(COST_ROWS.map((row) => [key(row.model, row.effort), row]))

/**
 * A component's score for one harness, model and effort, or `undefined` where the publisher has no
 * such row (`missing` in the record).
 */
export const componentScore = (
  harness: string,
  model: string,
  effort: string,
  benchmark: Benchmark,
): number | undefined => {
  const score = componentIndex.get(key(harness, model, effort, benchmark))?.score
  return score === undefined || score === MISSING ? undefined : score
}

/**
 * The index of one harness, model and effort from the three components' own publishers, or
 * `undefined` where one is missing. Only max has a measured one: Terminal-Bench 4.1 and
 * SWE-Atlas-QnA publish only max. `CODING_INDEX` in `coding-index.ts` estimates the others.
 */
export const computedIndex = (
  harness: string,
  model: string,
  effort: string,
): number | undefined => {
  const value = indexIndex.get(key(harness, model, effort))?.computed
  return value === undefined || value === NONE ? undefined : value
}

/**
 * MyPriors' subscription cost per task in USD for a model at an effort, or `undefined` where the
 * page does not publish one.
 */
export const subscriptionCost = (model: string, effort: string): number | undefined => {
  const usd = costIndex.get(key(model, effort))?.usd
  return usd === undefined || usd === MISSING ? undefined : usd
}
