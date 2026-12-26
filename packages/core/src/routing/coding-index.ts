import {
  AA_BENCHMARKS,
  AA_COMPONENT_ROWS,
  BENCHMARKS,
  COMPONENT_ROWS,
  type IndexComponent,
} from "./primary-data.ts"

/**
 * The Coding Agent Index at every reasoning effort, by the current method of Artificial Analysis
 * (AA): the equal-weight mean of FrontierCode, Terminal-Bench and SWE-Atlas-QnA.
 *
 * Only a score from the benchmark's own publisher is measured. A component its publisher has not
 * run at an effort is estimated and says so, and an index with an estimated component is an
 * estimate that names it. AA's own runs feed the estimates only: AA grades the same tasks
 * differently (SWE-Atlas-QnA reads about 1.24 times higher at its publisher), so an AA score never
 * enters an index as it is.
 */

/**
 * What a component's score rests on.
 *
 * - `publisher`: the publisher's own score, the only measured one.
 * - `aa-ratio`: the publisher's score at max times AA's ratio between the effort and max.
 * - `curve`: the publisher's score at max carried to the effort by the fitted curve.
 * - `calibrated`: AA's score at the effort times the publisher-over-AA ratio of the harness.
 */
export type Basis = "publisher" | "aa-ratio" | "curve" | "calibrated"

/** One component's score at one effort; every basis but `publisher` is an estimate. */
export interface ComponentScore {
  readonly score: number
  readonly mark: "measured" | "estimated"
  readonly basis: Basis
}

/** The index of one harness, model and effort, with its components and which are estimated. */
export interface EffortIndex {
  readonly score: number
  /** `measured` only where all three components are. */
  readonly mark: "measured" | "estimated"
  readonly estimated: ReadonlyArray<IndexComponent>
  readonly components: Readonly<Record<IndexComponent, ComponentScore>>
}

/** One score of one component, as {@link codingIndex} takes it. */
export interface Score {
  readonly harness: string
  readonly model: string
  readonly effort: string
  readonly component: IndexComponent
  readonly score: number
}

/**
 * How far the curve lands from one variant AA ran, on AA's scale, with the curve fitted without any
 * point of that model.
 */
export interface CurveMiss {
  readonly harness: string
  readonly model: string
  readonly effort: string
  /** AA's index of the variant. */
  readonly actual: number
  /** The index with all three components carried by the curve. */
  readonly estimated: number
  /** The index with FrontierCode as AA scored it: the curve is used on the other two only. */
  readonly estimatedTwo: number
}

/** The three components, in the order of AA's method. */
export const COMPONENTS: ReadonlyArray<IndexComponent> = [
  "frontierCode",
  "terminalBench",
  "sweAtlasQna",
]

/**
 * The AA index at max a model needs to enter the calibration. The publisher-over-AA ratio of a weak
 * model is an outlier (SWE-Atlas-QnA: 1.83 for Haiku 5.5, index 29.6, against 1.16 to 1.39 for the
 * other Claude Code models), and the models it is applied to have an index above 50.
 */
const CALIBRATION_FLOOR = 40

const TOP = "max"

const mean = (values: ReadonlyArray<number>): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length

type PerComponent<A> = Readonly<Record<IndexComponent, A>>

const perComponent = <A>(of: (component: IndexComponent) => A): PerComponent<A> => ({
  frontierCode: of("frontierCode"),
  terminalBench: of("terminalBench"),
  sweAtlasQna: of("sweAtlasQna"),
})

/** One variant AA ran at an effort and at max, whose FrontierCode levels the publisher has. */
interface Point {
  readonly harness: string
  readonly model: string
  readonly effort: string
  /** `ln(FrontierCode(effort) / FrontierCode(max))`, from the publisher. */
  readonly x: number
  readonly run: PerComponent<number>
  readonly top: PerComponent<number>
}

/** The least-squares slope through the origin of a component over the points. */
const slope = (points: ReadonlyArray<Point>, component: IndexComponent): number =>
  points.reduce((sum, { x, run, top }) => sum + x * Math.log(run[component] / top[component]), 0) /
  points.reduce((sum, { x }) => sum + x * x, 0)

/**
 * Builds the index per effort over the publishers' scores and AA's own runs.
 *
 * The curve is `ln(component(e) / component(max)) = k * ln(FrontierCode(e) / FrontierCode(max))`:
 * FrontierCode is the publisher's, the one component measured at every effort, and `k` is fitted
 * per component by least squares over the variants AA ran both at the effort and at max.
 */
export const codingIndex = (scores: {
  readonly publisher: ReadonlyArray<Score>
  readonly aa: ReadonlyArray<Score>
}) => {
  const lookup = (rows: ReadonlyArray<Score>) => {
    const id = (...parts: ReadonlyArray<string>) => parts.join("|")
    const found = new Map(
      rows.map((row) => [id(row.harness, row.model, row.effort, row.component), row.score]),
    )
    return (harness: string, model: string, effort: string, component: IndexComponent) =>
      found.get(id(harness, model, effort, component))
  }
  const publisher = lookup(scores.publisher)
  const aa = lookup(scores.aa)

  /** AA's three components of a variant, or `undefined` unless it has them all above 0. */
  const aaRun = (harness: string, model: string, effort: string) => {
    const run = perComponent((component) => aa(harness, model, effort, component) ?? 0)
    // The curve and the ratios divide and take logarithms, so a score of 0 cannot take part.
    return COMPONENTS.every((component) => run[component] > 0) ? run : undefined
  }
  const effortRatio = (harness: string, model: string, effort: string): number | undefined => {
    const at = publisher(harness, model, effort, "frontierCode") ?? 0
    const top = publisher(harness, model, TOP, "frontierCode") ?? 0
    return at > 0 && top > 0 ? Math.log(at / top) : undefined
  }

  const variants = [
    ...new Map(
      scores.aa.map(({ harness, model, effort }) => [
        `${harness}|${model}|${effort}`,
        { harness, model, effort },
      ]),
    ).values(),
  ]
  const points = variants.flatMap(({ harness, model, effort }): ReadonlyArray<Point> => {
    const run = aaRun(harness, model, effort)
    const top = aaRun(harness, model, TOP)
    const x = effortRatio(harness, model, effort)
    return effort === TOP || run === undefined || top === undefined || x === undefined
      ? []
      : [{ harness, model, effort, x, run, top }]
  })
  const fitted = points.some(({ x }) => x !== 0)
  /** The curve's `k` per component, or `undefined` without a point to fit it on. */
  const curve = fitted ? perComponent((component) => slope(points, component)) : undefined

  const misses = points.flatMap(
    ({ harness, model, effort, x, run, top }): ReadonlyArray<CurveMiss> => {
      const rest = points.filter((point) => point.model !== model)
      if (!rest.some((point) => point.x !== 0)) return []
      const carried = perComponent((name) => top[name] * Math.exp(slope(rest, name) * x))
      return [
        {
          harness,
          model,
          effort,
          actual: mean(Object.values(run)),
          estimated: mean(Object.values(carried)),
          estimatedTwo: mean([run.frontierCode, carried.terminalBench, carried.sweAtlasQna]),
        },
      ]
    },
  )

  /**
   * The publisher's score over AA's at max for each model of a harness that has both and whose AA
   * index reaches {@link CALIBRATION_FLOOR}.
   */
  const calibration = (
    harness: string,
    component: IndexComponent,
  ): ReadonlyArray<{ readonly model: string; readonly ratio: number }> =>
    variants.flatMap(({ harness: on, model, effort }) => {
      if (on !== harness || effort !== TOP) return []
      const run = aaRun(harness, model, TOP)
      const own = publisher(harness, model, TOP, component)
      return run === undefined || own === undefined || mean(Object.values(run)) < CALIBRATION_FLOOR
        ? []
        : [{ model, ratio: own / run[component] }]
    })

  const estimate = (score: number, basis: Exclude<Basis, "publisher">): ComponentScore => ({
    score,
    mark: "estimated",
    basis,
  })

  /**
   * One component at one effort: the publisher's score where it has one, else the estimate the data
   * allows, else `undefined`. FrontierCode is never estimated: it is what the curve runs on.
   */
  const component = (
    harness: string,
    model: string,
    effort: string,
    name: IndexComponent,
  ): ComponentScore | undefined => {
    const own = publisher(harness, model, effort, name)
    if (own !== undefined) return { score: own, mark: "measured", basis: "publisher" }
    if (name === "frontierCode") return undefined
    const top = publisher(harness, model, TOP, name)
    const run = aaRun(harness, model, effort)
    if (top === undefined) {
      const ratios = calibration(harness, name).map(({ ratio }) => ratio)
      return run === undefined || ratios.length === 0
        ? undefined
        : estimate(run[name] * mean(ratios), "calibrated")
    }
    const aaTop = aaRun(harness, model, TOP)
    if (run !== undefined && aaTop !== undefined)
      return estimate((top * run[name]) / aaTop[name], "aa-ratio")
    const x = effortRatio(harness, model, effort)
    return x === undefined || curve === undefined
      ? undefined
      : estimate(top * Math.exp(curve[name] * x), "curve")
  }

  /**
   * The index of a harness, model and effort, or `undefined` where a component can be neither read
   * nor estimated.
   */
  const at = (harness: string, model: string, effort: string): EffortIndex | undefined => {
    const frontierCode = component(harness, model, effort, "frontierCode")
    const terminalBench = component(harness, model, effort, "terminalBench")
    const sweAtlasQna = component(harness, model, effort, "sweAtlasQna")
    if (frontierCode === undefined || terminalBench === undefined || sweAtlasQna === undefined)
      return undefined
    const components = { frontierCode, terminalBench, sweAtlasQna }
    const estimated = COMPONENTS.filter((name) => components[name].mark === "estimated")
    return {
      score: mean(COMPONENTS.map((name) => components[name].score)),
      mark: estimated.length === 0 ? "measured" : "estimated",
      estimated,
      components,
    }
  }

  return { at, calibration, curve, misses }
}

const scoresOf = (
  names: PerComponent<string>,
  rows: ReadonlyArray<
    Omit<Score, "component" | "score"> & {
      readonly benchmark: string
      readonly score: number | "missing"
    }
  >,
): ReadonlyArray<Score> =>
  rows.flatMap(({ harness, model, effort, benchmark, score }) => {
    const component = COMPONENTS.find((name) => names[name] === benchmark)
    return component === undefined || score === "missing"
      ? []
      : [{ harness, model, effort, component, score }]
  })

/** The index per effort over the routing dataset. */
export const CODING_INDEX = codingIndex({
  publisher: scoresOf(BENCHMARKS, COMPONENT_ROWS),
  aa: scoresOf(AA_BENCHMARKS, AA_COMPONENT_ROWS),
})
