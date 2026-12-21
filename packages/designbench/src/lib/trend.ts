import type { Condition } from "../shared/benchmark.ts"
import type { GateResult, RoundRow, RunRow } from "../shared/data.ts"
import { typeInfo } from "../shared/types.ts"

/**
 * A round's id without its year and month, so a chart label reads `web-4` where the list reads
 * `2026-12-web-4`.
 *
 * @example
 *   shortRound("2026-12-web-4") // "web-4"
 */
export const shortRound = (id: string): string => id.replace(/^\d{4}-\d{2}-/, "")

/** The vertical scale of a trend: its bounds and the values a grid line is drawn at. */
export interface Axis {
  readonly min: number
  readonly max: number
  readonly ticks: ReadonlyArray<number>
}

/**
 * The 0 to 1000 score scale zoomed to the values it has to show: its bounds fall on steps of 100
 * with some room around the data, and it never spans less than 200 points, so a small move reads as
 * a small move and not as a cliff.
 */
export const axisOf = (values: ReadonlyArray<number | null>): Axis => {
  const known = values.filter((value): value is number => value !== null)
  if (known.length === 0) return { min: 0, max: 1000, ticks: [0, 500, 1000] }
  let min = Math.max(0, Math.floor((Math.min(...known) - 25) / 100) * 100)
  let max = Math.min(1000, Math.ceil((Math.max(...known) + 25) / 100) * 100)
  if (max - min < 200) {
    min = Math.max(0, max - 200)
    max = min + 200
  }
  const step = max - min > 500 ? 200 : 100
  const ticks: Array<number> = []
  for (let tick = min; tick <= max; tick += step) ticks.push(tick)
  return { min, max, ticks }
}

/** Where a value falls on an axis, from 0 at its bottom to 1 at its top. */
export const shareOf = (value: number, axis: Axis): number =>
  (value - axis.min) / (axis.max - axis.min)

/** One gate of one condition that did not come out the same in every compared round. */
export interface GateChange {
  readonly gate: string
  readonly condition: Condition
  /** The gate's result in each compared round, oldest first. */
  readonly results: ReadonlyArray<GateResult["status"]>
}

/**
 * The gates whose result moved between the compared rounds, for each condition: a gate that came
 * out the same in every round says nothing about a change, so it is left out. A round with no run
 * of the condition counts its gates as skipped.
 */
export const gateChanges = (
  rounds: ReadonlyArray<RoundRow>,
  runs: ReadonlyArray<RunRow>,
  conditions: ReadonlyArray<Condition>,
): ReadonlyArray<GateChange> => {
  const type = rounds.at(-1)?.type
  if (type === undefined) return []
  return typeInfo(type).gates.flatMap((gate) =>
    conditions.flatMap((condition): ReadonlyArray<GateChange> => {
      const results = rounds.map(
        (round) =>
          runs.find((run) => run.round === round.id && run.condition === condition)?.gates[gate.id]
            ?.status ?? "skipped",
      )
      return results.every((result) => result === results[0])
        ? []
        : [{ gate: gate.label, condition, results }]
    }),
  )
}
