/**
 * Extractors for the routing-data refresh (docs/maintain/routing-data-refresh.md). Every source is
 * a Next.js app that embeds its data in the HTML as `self.__next_f.push([1,"..."])` chunks; the
 * functions below turn a rendered page into the records `build.ts` joins. They read page text as
 * data and never act on it.
 *
 * Every record is decoded with Effect Schema before anything reads it, and a record that does not
 * fit fails with a {@link SourceDecodeError} that names the source, so a source that renamed a
 * field stops the refresh instead of writing a wrong number. The decoders use `onExcessProperty:
 * "error"` on the fields they read and let the other fields of each third-party object through
 * unchecked (see `open`): the pages carry many fields the dataset does not read, and decoding those
 * would fail the refresh for changes that do not matter.
 */
import { Data, Effect, Option, Schema } from "effect"

/**
 * A source's embedded data is missing, is not valid JSON or does not have the shape the refresh
 * reads.
 */
export class SourceDecodeError extends Data.TaggedError("SourceDecodeError")<{
  /** The source whose data failed to decode, as the error message names it. */
  readonly source: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `${this.source}: ${this.detail}`
  }
}

/** The names the sources go by in error messages. */
export const SOURCE_NAMES = {
  cognition: "FrontierCode 2.0 leaderboard (cognition.com)",
  terminalBench: "Terminal-Bench 4.1 leaderboard (hub.harborframework.com)",
  scale: "SWE Atlas leaderboard (labs.scale.com)",
  aa: "Coding Agent Index page (artificialanalysis.ai)",
  myPriors: "MyPriors model page (www.mypriors.com)",
  arena: "arena.ai leaderboard dataset (huggingface.co)",
} as const

const strict = { onExcessProperty: "error" } as const

/**
 * A struct that names the fields the refresh reads and lets any other field of the third-party
 * object through unchecked: the pattern the other scripts' decoders use.
 */
export const open = <F extends Schema.Struct.Fields>(fields: F) =>
  Schema.StructWithRest(Schema.Struct(fields), [Schema.Record(Schema.String, Schema.Unknown)])

/** Decodes one record of `source`, or fails naming it. */
export const decodeFrom = <A>(
  source: string,
  schema: Schema.Decoder<A>,
  input: unknown,
): Effect.Effect<A, SourceDecodeError> =>
  Schema.decodeUnknownEffect(
    schema,
    strict,
  )(input).pipe(
    Effect.mapError((error) => new SourceDecodeError({ source, detail: error.message })),
  )

const parseJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown))
const parseJsonObject = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
)

/** Joins and unescapes the Next.js flight chunks of a rendered page into one text blob. */
export const flightText = (
  source: string,
  html: string,
): Effect.Effect<string, SourceDecodeError> =>
  Effect.forEach(
    [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)],
    (match) => decodeFrom(source, Schema.fromJsonString(Schema.String), `"${match[1] ?? ""}"`),
  ).pipe(Effect.map((chunks) => chunks.join("")))

/**
 * The text from `start` (which holds an opening brace or bracket) to its matching closer, skipping
 * string contents, or `undefined` where it never closes.
 */
export const balanced = (text: string, start: number): string | undefined => {
  let depth = 0
  let inString = false
  for (let at = start; at < text.length; at++) {
    const char = text[at]
    if (inString) {
      if (char === "\\") at++
      else if (char === '"') inString = false
    } else if (char === '"') inString = true
    else if (char === "{" || char === "[") depth++
    else if (char === "}" || char === "]") {
      depth--
      if (depth === 0) return text.slice(start, at + 1)
    }
  }
  return undefined
}

/** The innermost object that holds `at` and parses as JSON with the key `key` at its top level. */
const enclosingObject = (
  text: string,
  at: number,
  key: string,
): Record<string, unknown> | undefined => {
  let start = at
  for (let tries = 0; tries < 2000 && start > 0; tries++) {
    start = text.lastIndexOf("{", start - 1)
    if (start < 0) return undefined
    const candidate = balanced(text, start)
    if (candidate === undefined || start + candidate.length <= at) continue
    const parsed = parseJsonObject(candidate)
    // not a whole object yet: keep widening
    if (Option.isSome(parsed) && key in parsed.value) return parsed.value
  }
  return undefined
}

const CognitionRecord = open({
  payload: open({
    harness: Schema.Record(Schema.String, Schema.String),
    data: Schema.Record(
      Schema.String,
      Schema.Record(
        Schema.String,
        open({ main: open({ new_score: Schema.Finite, correct: Schema.Finite }) }),
      ),
    ),
  }),
})

/** Cognition's FrontierCode leaderboard payload: each model's harness, and its scores per effort. */
export type CognitionPayload = (typeof CognitionRecord.Type)["payload"]

/**
 * The object that starts `{"payload":{"models":` in Cognition's flight text, as its payload. Only
 * the `harness` and `data` parts are read, so only they are decoded; the model and effort lists
 * pass through.
 */
export const cognitionPayload = (
  flight: string,
): Effect.Effect<CognitionPayload, SourceDecodeError> => {
  const start = flight.indexOf('{"payload":{"models":')
  const text = start < 0 ? undefined : balanced(flight, start)
  const parsed = text === undefined ? Option.none() : parseJson(text)
  if (Option.isNone(parsed))
    return Effect.fail(
      new SourceDecodeError({
        source: SOURCE_NAMES.cognition,
        detail: "the leaderboard payload is not in the page",
      }),
    )
  return decodeFrom(SOURCE_NAMES.cognition, CognitionRecord, parsed.value).pipe(
    Effect.map(({ payload }) => payload),
  )
}

const TerminalBenchRecord = open({
  id: Schema.String,
  rank: Schema.Finite,
  metadata: open({
    model_display: open({ label: Schema.String }),
    agent_display: open({ label: Schema.String }),
    reasoning_effort: Schema.String,
  }),
  metrics: open({
    accuracy: Schema.NullOr(Schema.Finite),
    accuracy_ci95_half_width: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
    n_trials: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  }),
})

/** One Terminal-Bench leaderboard entry, as the Harbor hub embeds it. */
export type TerminalBenchEntry = typeof TerminalBenchRecord.Type

/**
 * Every leaderboard entry (an object holding `"metrics":{"accuracy"`) in the Harbor hub's flight
 * text that has an accuracy. An entry that does not decode fails the extraction.
 */
export const terminalBenchEntries = (
  flight: string,
): Effect.Effect<ReadonlyArray<TerminalBenchEntry>, SourceDecodeError> =>
  Effect.gen(function* () {
    const entries: Array<TerminalBenchEntry> = []
    const seen = new Set<string>()
    let at = flight.indexOf('"metrics":{"accuracy"')
    while (at >= 0) {
      const found = enclosingObject(flight, at, "metrics")
      const id = found === undefined ? undefined : JSON.stringify(found).slice(0, 400)
      if (found !== undefined && id !== undefined && !seen.has(id)) {
        seen.add(id)
        const entry = yield* decodeFrom(SOURCE_NAMES.terminalBench, TerminalBenchRecord, found)
        if (entry.metrics.accuracy !== null) entries.push(entry)
      }
      at = flight.indexOf('"metrics":{"accuracy"', at + 10)
    }
    return entries
  })

const ScaleVariantRecord = open({
  key: Schema.String,
  label: Schema.String,
  entries: Schema.Array(
    open({
      model: Schema.String,
      score: Schema.Finite,
      rank: Schema.Finite,
      confidenceInterval_upper: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
    }),
  ),
})

/** One tab of Scale's SWE Atlas leaderboard. */
export type ScaleVariant = typeof ScaleVariantRecord.Type

/** Scale's leaderboard: every tab as the page embeds it (for the dump), and the QnA tab decoded. */
export interface ScaleAtlas {
  readonly tabs: ReadonlyArray<Readonly<Record<string, unknown>>>
  readonly qna: ScaleVariant
}

/**
 * The tabs (`overall`, `qna`, `testwriting`, `refactoring`) in Scale's flight text. Only the QnA
 * tab is read, so only it is decoded in full; the others are checked for a `key` and kept as is.
 */
export const scaleAtlas = (flight: string): Effect.Effect<ScaleAtlas, SourceDecodeError> =>
  Effect.gen(function* () {
    const start = flight.indexOf('"variants":[')
    const text = start < 0 ? undefined : balanced(flight, start + '"variants":'.length)
    const parsed = text === undefined ? Option.none() : parseJson(text)
    if (Option.isNone(parsed))
      return yield* new SourceDecodeError({
        source: SOURCE_NAMES.scale,
        detail: "the leaderboard tabs are not in the page",
      })
    const tabs = yield* decodeFrom(
      SOURCE_NAMES.scale,
      Schema.Array(open({ key: Schema.String })),
      parsed.value,
    )
    const qna = tabs.find(({ key }) => key === "qna")
    if (qna === undefined)
      return yield* new SourceDecodeError({
        source: SOURCE_NAMES.scale,
        detail: "the page has no QnA tab",
      })
    return { tabs, qna: yield* decodeFrom(SOURCE_NAMES.scale, ScaleVariantRecord, qna) }
  })

const AaRecord = open({
  id: Schema.String,
  displayLabel: Schema.String,
  indexScore: Schema.NullOr(Schema.Finite),
  evals: Schema.Array(
    open({
      evaluationDatasetSlug: Schema.String,
      mean: open({ reward: Schema.NullOr(Schema.Finite) }),
    }),
  ),
})

/** One AA agent variant: its label, its index and its mean reward per component (all 0 to 1). */
export type AaVariant = typeof AaRecord.Type

/** AA's short repeat of a variant, for the page's best and default efforts: it adds nothing. */
const AaSummary = Schema.Struct({
  id: Schema.String,
  effortLabel: Schema.String,
  indexScore: Schema.NullOr(Schema.Finite),
  costUsd: Schema.NullOr(Schema.Finite),
  hasTieredPricing: Schema.Boolean,
})
const isAaSummary = (value: unknown): value is typeof AaSummary.Type =>
  Option.isSome(Schema.decodeUnknownOption(AaSummary, { onExcessProperty: "error" })(value))

/**
 * Every AA agent variant (an object with an `indexScore` key) in the flight text of AA's page. A
 * summary is passed over; one whose variant is not on the page fails the extraction.
 */
export const aaVariants = (
  flight: string,
): Effect.Effect<ReadonlyArray<AaVariant>, SourceDecodeError> =>
  Effect.gen(function* () {
    const variants: Array<AaVariant> = []
    const summarized = new Set<string>()
    let at = flight.indexOf('"indexScore"')
    while (at >= 0) {
      const found = enclosingObject(flight, at, "indexScore")
      if (isAaSummary(found)) summarized.add(found.id)
      else if (found !== undefined)
        variants.push(yield* decodeFrom(SOURCE_NAMES.aa, AaRecord, found))
      at = flight.indexOf('"indexScore"', at + 12)
    }
    const lost = [...summarized].filter((id) => !variants.some((variant) => variant.id === id))
    if (lost.length > 0)
      return yield* new SourceDecodeError({
        source: SOURCE_NAMES.aa,
        detail: `the page summarizes variants it does not hold: ${lost.join(", ")}`,
      })
    return variants
  })

/** One MyPriors cost row: the unrounded subscription cost per task at an effort. */
export interface CostRow {
  readonly effort: string
  readonly score: number | null
  readonly costUsd: number | null
}

/** What one MyPriors model page holds about cost. */
export interface MyPriorsCosts {
  readonly slug: string
  readonly url: string
  readonly status: number | string | null
  /** `subscription` is the only basis whose numbers are used. */
  readonly costBasis: string | null
  readonly rows: ReadonlyArray<CostRow>
  /** The rounded rows the page shows, to compare with `rows` by eye. */
  readonly visible: ReadonlyArray<{
    readonly effort: string
    readonly score: string
    readonly cost: string
  }>
}

const costCell = (
  slug: string,
  name: string,
  text: string,
): Effect.Effect<number | null, SourceDecodeError> =>
  text.startsWith('"')
    ? Effect.succeed(null)
    : decodeFrom(
        `${SOURCE_NAMES.myPriors} ${slug}`,
        Schema.NumberFromString.check(Schema.isFinite()),
        text,
      ).pipe(
        Effect.mapError(
          (error) =>
            new SourceDecodeError({ source: error.source, detail: `${name}: ${error.detail}` }),
        ),
      )

/**
 * Reads the effort rows (`{"id":"<slug>@<effort>",...,"costUsd":...}`) and the cost basis out of a
 * MyPriors model page's flight text, and the visible rows out of its rendered text.
 */
export const myPriorsCosts = (
  slug: string,
  url: string,
  status: number | string | null,
  html: string,
  text: string,
): Effect.Effect<MyPriorsCosts, SourceDecodeError> =>
  Effect.gen(function* () {
    const flight = yield* flightText(`${SOURCE_NAMES.myPriors} ${slug}`, html)
    const escaped = slug.replaceAll(".", "\\.")
    const rows = new Map<string, CostRow>()
    const pattern = new RegExp(
      `\\{"id":"${escaped}@(\\w+)","modelId":"${escaped}","name":"[^"]*","effort":"\\w+","score":([0-9.]+|"\\$undefined"),"costUsd":([0-9.e-]+|"\\$undefined")`,
      "g",
    )
    for (const match of flight.matchAll(pattern)) {
      const [, effort = "", score = "", cost = ""] = match
      rows.set(effort, {
        effort,
        score: yield* costCell(slug, "score", score),
        costUsd: yield* costCell(slug, "costUsd", cost),
      })
    }
    const visible = [
      ...text.matchAll(
        /\n(max|xhigh|high|medium|low|minimal|none|default)\nscore\n([0-9.]+)(?:\nstep\n[^\n]+)?\ncost\n([^\n]+)/g,
      ),
    ].map((match) => ({ effort: match[1] ?? "", score: match[2] ?? "", cost: match[3] ?? "" }))
    return {
      slug,
      url,
      status,
      costBasis: /"costBasis":"(\w+)"/.exec(flight)?.[1] ?? null,
      rows: [...rows.values()],
      visible,
    }
  })
