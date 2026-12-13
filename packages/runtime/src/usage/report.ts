import {
  addTokens,
  type MediaEvent,
  NO_TOKENS,
  type ParsedSession,
  type TokenCounts,
  totalTokens,
  type UsageEvent,
  type UsageSource,
} from "./event.ts"

/** Tokens with their sum, for a total or a model. */
export interface TokenSummary {
  readonly tokens: TokenCounts
  /** The four parts added up. */
  readonly total: number
}

/** The usage of one provider and model. */
export interface ModelUsage extends TokenSummary {
  readonly provider: string
  readonly model: string
  /** Model responses. Usage recorded beside them adds to `tokens` and is not counted here. */
  readonly turns: number
  /** The mean tokens of one response of this model, from the responses alone. */
  readonly perTurn: TokenCounts
}

/** The usage of one provider over all of its models. */
export interface ProviderUsage extends TokenSummary {
  readonly provider: string
  readonly turns: number
}

/** The cumulative tokens of the responses up to and including one. */
export interface SeriesPoint {
  /** The 1-based position of the response, in time order. */
  readonly turn: number
  readonly at: string | undefined
  readonly provider: string
  readonly model: string
  readonly cumulative: TokenCounts
  readonly cumulativeTotal: number
}

/** The images and videos the sessions sent as input. */
export interface MediaCounts {
  readonly images: number
  readonly videos: number
}

/** What {@link usageReport} returns. */
export interface UsageReport extends TokenSummary {
  /** The session files read. */
  readonly sessions: number
  /** Lines that could not be read: not JSON, or not the shape of a host's record. */
  readonly skippedLines: number
  /** Session files that could not be read. */
  readonly unreadableFiles: number
  /** Model responses, each counted once however many files or lines repeat it. */
  readonly turns: number
  /** The mean tokens of one response, from the responses alone. */
  readonly perTurn: TokenCounts
  /** Every provider and model, the most tokens first. */
  readonly models: ReadonlyArray<ModelUsage>
  /** Every provider, the most tokens first. */
  readonly providers: ReadonlyArray<ProviderUsage>
  /** Image and video inputs over every source. */
  readonly media: MediaCounts
  /** The same inputs by host. */
  readonly mediaBySource: Readonly<Record<UsageSource, MediaCounts>>
  /** The cumulative tokens after each response, in time order. */
  readonly series: ReadonlyArray<SeriesPoint>
}

const summary = (tokens: TokenCounts): TokenSummary => ({ tokens, total: totalTokens(tokens) })

const mean = (tokens: TokenCounts, turns: number): TokenCounts =>
  turns === 0
    ? NO_TOKENS
    : {
        uncachedInput: Math.round(tokens.uncachedInput / turns),
        cacheRead: Math.round(tokens.cacheRead / turns),
        cacheWrite: Math.round(tokens.cacheWrite / turns),
        output: Math.round(tokens.output / turns),
      }

const time = (at: string | undefined): number => (at === undefined ? Infinity : Date.parse(at))

/** One record of each key: a record a resumed or forked session copied is counted once. */
const unique = <T extends { readonly key: string; readonly source: UsageSource }>(
  rows: ReadonlyArray<T>,
): ReadonlyArray<T> => [...new Map(rows.map((row) => [`${row.source}:${row.key}`, row])).values()]

const sumMedia = (rows: ReadonlyArray<MediaEvent>): MediaCounts => ({
  images: rows.reduce((sum, row) => sum + row.images, 0),
  videos: rows.reduce((sum, row) => sum + row.videos, 0),
})

interface Group {
  readonly provider: string
  readonly model: string
  tokens: TokenCounts
  turnTokens: TokenCounts
  turns: number
}

/**
 * The token accounting over parsed session files: totals, per provider and model, per-turn means
 * and the cumulative series. Pure. Totals count every usage record; the per-turn means and the
 * series count the model responses only. A record or an input that two files both hold counts once.
 * `unreadableFiles` is carried into the report. Holds counts, provider and model names and
 * timestamps, and nothing of the messages.
 */
export const usageReport = (
  sessions: ReadonlyArray<ParsedSession>,
  unreadableFiles = 0,
): UsageReport => {
  const events = unique(sessions.flatMap(({ usage }) => usage))
  const groups = new Map<string, Group>()
  for (const event of events) {
    const id = `${event.provider}\u0000${event.model}`
    const group = groups.get(id) ?? {
      provider: event.provider,
      model: event.model,
      tokens: NO_TOKENS,
      turnTokens: NO_TOKENS,
      turns: 0,
    }
    group.tokens = addTokens(group.tokens, event.tokens)
    if (event.turn) {
      group.turnTokens = addTokens(group.turnTokens, event.tokens)
      group.turns += 1
    }
    groups.set(id, group)
  }
  const models = [...groups.values()]
    .map(({ provider, model, tokens, turnTokens, turns }): ModelUsage => ({
      provider,
      model,
      turns,
      ...summary(tokens),
      perTurn: mean(turnTokens, turns),
    }))
    .toSorted(
      (a, b) =>
        b.total - a.total || a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model),
    )
  const providers = [...Map.groupBy(models, ({ provider }) => provider)]
    .map(([provider, rows]): ProviderUsage => {
      const tokens = rows.reduce((sum, row) => addTokens(sum, row.tokens), NO_TOKENS)
      return { provider, turns: rows.reduce((sum, row) => sum + row.turns, 0), ...summary(tokens) }
    })
    .toSorted((a, b) => b.total - a.total || a.provider.localeCompare(b.provider))
  const turnEvents: ReadonlyArray<UsageEvent> = events
    .filter(({ turn }) => turn)
    .toSorted((a, b) => time(a.at) - time(b.at))
  let running = NO_TOKENS
  const series = turnEvents.map((event, index): SeriesPoint => {
    running = addTokens(running, event.tokens)
    return {
      turn: index + 1,
      at: event.at,
      provider: event.provider,
      model: event.model,
      cumulative: running,
      cumulativeTotal: totalTokens(running),
    }
  })
  const media = unique(sessions.flatMap((session) => session.media))
  const all = events.reduce((sum, event) => addTokens(sum, event.tokens), NO_TOKENS)
  const turnTokens = turnEvents.reduce((sum, event) => addTokens(sum, event.tokens), NO_TOKENS)
  return {
    sessions: sessions.length,
    skippedLines: sessions.reduce((sum, session) => sum + session.skipped, 0),
    unreadableFiles,
    turns: turnEvents.length,
    ...summary(all),
    perTurn: mean(turnTokens, turnEvents.length),
    models,
    providers,
    media: sumMedia(media),
    mediaBySource: {
      claude: sumMedia(media.filter(({ source }) => source === "claude")),
      pi: sumMedia(media.filter(({ source }) => source === "pi")),
      codex: sumMedia(media.filter(({ source }) => source === "codex")),
    },
    series,
  }
}

/** The report as indented JSON, for a machine reader. */
export const renderUsageJson = (report: UsageReport): string => JSON.stringify(report, null, 2)

/** The most points of the cumulative series the text rendering shows. */
const SERIES_POINTS = 8

const n = (value: number): string => value.toLocaleString("en-US")

const parts = (tokens: TokenCounts): string =>
  `uncached input ${n(tokens.uncachedInput)}, cache read ${n(tokens.cacheRead)}, cache write ${n(tokens.cacheWrite)}, output ${n(tokens.output)}`

/** Evenly spaced points of the series, always ending with the last. */
const sampled = (series: ReadonlyArray<SeriesPoint>): ReadonlyArray<SeriesPoint> => {
  if (series.length <= SERIES_POINTS) return series
  const picks = new Set(
    Array.from({ length: SERIES_POINTS }, (_, index) =>
      Math.round((index * (series.length - 1)) / (SERIES_POINTS - 1)),
    ),
  )
  return series.filter((_, index) => picks.has(index))
}

/**
 * The report as plain text: the totals, each provider and model, the per-turn means, the media
 * inputs and a sample of the cumulative series (the whole series is in the JSON).
 */
export const renderUsageText = (report: UsageReport): string => {
  const unreadable =
    report.unreadableFiles > 0
      ? [
          `${n(report.unreadableFiles)} session files could not be read (not a regular file, too large or denied)`,
        ]
      : []
  const skipped =
    report.skippedLines > 0
      ? [`${n(report.skippedLines)} lines could not be read and were skipped`]
      : []
  if (report.turns === 0 && report.total === 0)
    return [
      `No token usage found in ${n(report.sessions)} session files.`,
      ...unreadable,
      ...skipped,
    ].join("\n")
  return [
    `${n(report.turns)} turns in ${n(report.sessions)} session files; ${n(report.total)} tokens`,
    ...unreadable,
    ...skipped,
    `Total: ${parts(report.tokens)}`,
    `Per turn: ${parts(report.perTurn)}`,
    "",
    "By provider and model:",
    ...report.models.flatMap((row) => [
      `  ${row.provider} ${row.model}: ${n(row.total)} tokens in ${n(row.turns)} turns`,
      `    ${parts(row.tokens)}`,
      `    per turn: ${parts(row.perTurn)}`,
    ]),
    "",
    `Inputs: ${n(report.media.images)} images, ${n(report.media.videos)} videos`,
    ...(report.series.length === 0
      ? []
      : [
          "",
          "Cumulative tokens by turn:",
          ...sampled(report.series).map(
            (point) => `  turn ${n(point.turn)}: ${n(point.cumulativeTotal)}`,
          ),
        ]),
  ].join("\n")
}
