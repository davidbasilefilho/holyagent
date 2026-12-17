import { Schema } from "effect"

/**
 * The fixed upper bounds of each histogram scale, inclusive, in the unit the scale names. A
 * histogram of a scale has one count per bound and one more for the values above the last bound.
 * Changing a bound changes what stored counts mean, so it is a schema change (`schema: 3`).
 */
export const SCALES = {
  /** Milliseconds: every latency and the duration of a prompt. */
  ms: [
    100, 250, 500, 1000, 2000, 5000, 10000, 30000, 60000, 120000, 300000, 600000, 1800000, 3600000,
  ],
  /** Tokens of the four types together, per prompt. */
  tokens: [1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000, 5000000, 10000000],
  /** Micro-dollars of API-equivalent cost, per prompt. */
  usd: [
    10000, 50000, 100000, 250000, 500000, 1000000, 2500000, 5000000, 10000000, 25000000, 50000000,
  ],
  /** Small counts per prompt: tool calls and autonomous turns. */
  count: [0, 1, 2, 4, 8, 16, 32, 64, 128],
  /** A share from 0 to 1: the cache hit of a prompt. */
  ratio: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
} as const satisfies Record<string, ReadonlyArray<number>>

/** The name of a histogram scale. */
export type Scale = keyof typeof SCALES

/** A count that a record holds: a whole number, zero or more. */
export const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))

/** A histogram of one scale: one count per bound of the scale, then the overflow count. */
export interface Histogram<S extends Scale = Scale> {
  readonly scale: S
  readonly counts: ReadonlyArray<number>
}

/** The schema of a histogram of `scale`, which refuses a count list of another length. */
export const HistogramOf = <S extends Scale>(scale: S) =>
  Schema.Struct({
    scale: Schema.Literal(scale),
    counts: Schema.Array(Count).check(
      Schema.makeFilter(
        (counts: ReadonlyArray<number>) =>
          counts.length === SCALES[scale].length + 1 ||
          `a ${scale} histogram has ${SCALES[scale].length + 1} counts`,
      ),
    ),
  })

/** An empty histogram of `scale`. */
export const emptyHistogram = <S extends Scale>(scale: S): Histogram<S> => ({
  scale,
  counts: Array.from({ length: SCALES[scale].length + 1 }, () => 0),
})

// A float share such as 0.1 + 0.2 lands a hair above its bound; the slack keeps it in the bucket.
const SLACK = 1e-9

/** The bucket a value falls in: the first bound at or above it, else the overflow bucket. */
export const bucketOf = (scale: Scale, value: number): number => {
  const bounds: ReadonlyArray<number> = SCALES[scale]
  const index = bounds.findIndex((bound) => value <= bound + SLACK)
  return index === -1 ? bounds.length : index
}

/** The histogram with one more value counted. */
export const observe = <S extends Scale>(histogram: Histogram<S>, value: number): Histogram<S> => {
  const index = bucketOf(histogram.scale, value)
  return {
    scale: histogram.scale,
    counts: histogram.counts.map((count, at) => (at === index ? count + 1 : count)),
  }
}

/**
 * Two histograms of the same scale added bucket by bucket. The sum is commutative and associative,
 * so histograms merge in any order and an aggregate's counts are exact.
 */
export const addHistograms = <S extends Scale>(a: Histogram<S>, b: Histogram<S>): Histogram<S> => ({
  scale: a.scale,
  counts: a.counts.map((count, at) => count + (b.counts[at] ?? 0)),
})

/** Every value a histogram counted. */
export const histogramTotal = (histogram: Histogram): number =>
  histogram.counts.reduce((sum, count) => sum + count, 0)

/**
 * The bucket that holds quantile `q` (0 to 1) of a histogram: its upper bound, or `undefined` for
 * the overflow bucket, so a percentile is an upper bound and never an exact value. `null` for an
 * empty histogram.
 */
export const quantileBound = (histogram: Histogram, q: number): number | undefined | null => {
  const total = histogramTotal(histogram)
  if (total === 0) return null
  const target = Math.max(1, Math.ceil(q * total))
  const bounds: ReadonlyArray<number> = SCALES[histogram.scale]
  let seen = 0
  for (const [index, count] of histogram.counts.entries()) {
    seen += count
    if (seen >= target) return bounds[index]
  }
  return undefined
}

/** Where the numbers of a latency came from. */
export const LatencySource = Schema.Literals(["transcript", "rollout", "session", "hook", "signal"])
/** One source of a latency. */
export type LatencySource = typeof LatencySource.Type

/**
 * A latency: the number of measurements, their sum and maximum in milliseconds, their `ms`
 * histogram and the sources they came from (one in a session file, sorted and unique, more than one
 * once harnesses are merged). The mean is `sumMs / count`; percentiles come from the histogram.
 */
export const Dist = Schema.Struct({
  count: Count,
  sumMs: Count,
  maxMs: Count,
  histogram: HistogramOf("ms"),
  sources: Schema.Array(LatencySource),
}).check(
  Schema.makeFilter(
    (dist) =>
      (histogramTotal(dist.histogram) === dist.count &&
        dist.maxMs <= dist.sumMs &&
        dist.sources.length > 0 &&
        dist.sources.every((source, at) => at === 0 || (dist.sources[at - 1] ?? "") < source)) ||
      "a latency counts each measurement once in its histogram, keeps its maximum within its sum and names its sources in order",
  ),
)
/** A latency, as {@link Dist} decodes it. */
export type Dist = typeof Dist.Type

/** A latency of one measurement of `ms` milliseconds, rounded to a whole, non-negative number. */
export const distOf = (ms: number, source: LatencySource): Dist => {
  const value = Math.max(0, Math.round(ms))
  return {
    count: 1,
    sumMs: value,
    maxMs: value,
    histogram: observe(emptyHistogram("ms"), value),
    sources: [source],
  }
}

const unionSorted = <T extends string>(a: ReadonlyArray<T>, b: ReadonlyArray<T>): Array<T> =>
  [...new Set([...a, ...b])].toSorted()

/** Two latencies merged: counts, sums and histograms added, the larger maximum, both sources. */
export const addDists = (a: Dist, b: Dist): Dist => ({
  count: a.count + b.count,
  sumMs: a.sumMs + b.sumMs,
  maxMs: Math.max(a.maxMs, b.maxMs),
  histogram: addHistograms(a.histogram, b.histogram),
  sources: unionSorted(a.sources, b.sources),
})

/** Two latencies that may be absent merged; absent means not measured, which is not zero. */
export const addOptionalDists = (a: Dist | undefined, b: Dist | undefined): Dist | undefined =>
  a === undefined ? b : b === undefined ? a : addDists(a, b)

/** The mean of a latency in milliseconds, or `null` when it has no measurement. */
export const meanMs = (dist: Dist): number | null =>
  dist.count === 0 ? null : dist.sumMs / dist.count
