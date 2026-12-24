/** @jsxImportSource react */
import { defineChart, dot, lineY, text } from "@tanstack/charts"
import { Chart } from "@tanstack/charts/react"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import { scalePoint } from "@tanstack/charts/scales/point"

import { axisOf, shortRound } from "../lib/trend.ts"
import { CONDITION_LABELS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import type { RoundRow } from "../shared/data.ts"

/** One condition's run mean in each compared round, oldest first. */
export interface Series {
  readonly condition: Condition
  readonly values: ReadonlyArray<number | null>
}

/** One score as the chart draws it: whose it is, in which round, and which side its number goes. */
interface Point {
  readonly condition: Condition
  readonly round: string
  readonly value: number
  readonly above: boolean
}

/**
 * Lists the scores to draw. At each round the higher score is written above its point and the lower
 * one below, so two close scores never write over each other.
 */
const pointsOf = (
  rounds: ReadonlyArray<RoundRow>,
  series: ReadonlyArray<Series>,
): ReadonlyArray<Point> =>
  series.flatMap(({ condition, values }, line) =>
    rounds.flatMap((round, index) => {
      const value = values[index] ?? null
      if (value === null) return []
      const above = series.every((other, rival) => {
        const score = other.values[index] ?? null
        return (
          rival === line || score === null || value > score || (value === score && line < rival)
        )
      })
      return [{ condition, round: shortRound(round.id), value, above }]
    }),
  )

/**
 * Each condition's run mean round after round, drawn as one line per condition over the rounds
 * oldest first, with the score written at every point. The scale is zoomed to the scores, so a move
 * shows at its true size. The names are in the legend beside it and the scores in a table for a
 * screen reader, so color is never the only sign.
 */
export function Trend({
  rounds,
  series,
}: {
  readonly rounds: ReadonlyArray<RoundRow>
  readonly series: ReadonlyArray<Series>
}) {
  const axis = axisOf(series.flatMap((line) => line.values))
  const points = pointsOf(rounds, series)
  const chart = defineChart({
    marks: [
      lineY(points, {
        x: "round",
        y: "value",
        z: "condition",
        stroke: (point) => `var(--${point.condition})`,
        strokeWidth: 2.5,
      }),
      ...series.map(({ condition }) =>
        dot(
          points.filter((point) => point.condition === condition),
          {
            id: condition,
            x: "round",
            y: "value",
            r: 6,
            fill: `var(--${condition})`,
            stroke: "var(--surface)",
            strokeWidth: 2,
          },
        ),
      ),
      text(points, {
        x: "round",
        y: "value",
        z: "condition",
        text: "value",
        dy: (point) => (point.above ? -19 : 19),
        fill: "var(--ink)",
        fontSize: 15,
        fontWeight: 600,
      }),
    ],
    scales: {
      x: {
        scale: scalePoint<string>()
          .domain(rounds.map((round) => shortRound(round.id)))
          .padding(0.5),
        axis: { line: false, ticks: { line: false }, tickLabels: { fontSize: 13, opacity: 1 } },
      },
      y: {
        scale: scaleLinear().domain([axis.min, axis.max]),
        grid: { stroke: "var(--line)", strokeOpacity: 1 },
        axis: {
          line: false,
          ticks: { line: false, values: axis.ticks },
          tickLabels: { fontSize: 13, opacity: 1 },
        },
      },
    },
    margin: { top: 24 },
    theme: { muted: "var(--ink-2)" },
    keyboard: false,
  })
  return (
    <div role="group" aria-label="Run mean by round" className="t-num">
      <div aria-hidden>
        <Chart definition={chart} height={320} ariaLabel="Run mean by round" />
      </div>
      <table className="sr-only">
        <caption>Run mean by round</caption>
        <thead>
          <tr>
            <th scope="col">Round</th>
            {series.map((line) => (
              <th key={line.condition} scope="col">
                {CONDITION_LABELS[line.condition]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rounds.map((round, index) => (
            <tr key={round.id}>
              <th scope="row">{round.id}</th>
              {series.map((line) => (
                <td key={line.condition}>{line.values[index] ?? "none"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
