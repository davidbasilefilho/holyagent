/** @jsxImportSource react */
import { cn } from "../lib/cn.ts"
import { axisOf, shareOf, shortRound } from "../lib/trend.ts"
import { CONDITION_LABELS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import type { RoundRow } from "../shared/data.ts"
import { CONDITION_FILL, CONDITION_TEXT } from "./outcome.tsx"

/** One condition's run mean in each compared round, oldest first. */
export interface Series {
  readonly condition: Condition
  readonly values: ReadonlyArray<number | null>
}

/**
 * Each condition's run mean round after round, drawn as one line per condition over the rounds
 * oldest first, with the score written at every point. The scale is zoomed to the scores, so a move
 * shows at its true size. The names are in the legend beside it and the scores in a table for a
 * screen reader, so color is never the only sign. The plot is plain boxes and one stretched path,
 * so its text keeps its size at any width.
 */
export function Trend({
  rounds,
  series,
}: {
  readonly rounds: ReadonlyArray<RoundRow>
  readonly series: ReadonlyArray<Series>
}) {
  const count = rounds.length
  const axis = axisOf(series.flatMap((line) => line.values))
  const column = (index: number) => ((index + 0.5) / count) * 100
  // At each round the higher score is written above its point and the lower one below, so two
  // close scores never write over each other.
  const placeOf = (index: number, condition: Condition): "above" | "below" => {
    const here = series.find((line) => line.condition === condition)?.values[index] ?? null
    const others = series
      .filter((line) => line.condition !== condition)
      .map((line) => line.values[index] ?? null)
      .filter((value): value is number => value !== null)
    if (here === null || others.length === 0) return "above"
    const rival = Math.max(...others)
    return here > rival || (here === rival && condition === series[0]?.condition)
      ? "above"
      : "below"
  }
  return (
    <div role="group" aria-label="Run mean by round" className="flex flex-col gap-2">
      <div aria-hidden className="flex gap-3">
        <div className="relative w-9 shrink-0">
          <div className="absolute inset-x-0 top-6 bottom-6">
            {axis.ticks.map((tick) => (
              <span
                key={tick}
                className="absolute right-0 translate-y-1/2 t-label font-normal t-num text-ink-3"
                style={{ bottom: `${shareOf(tick, axis) * 100}%` }}>
                {tick}
              </span>
            ))}
          </div>
        </div>
        <div className="relative h-64 min-w-0 flex-1 sm:h-72">
          <div className="absolute inset-x-0 top-6 bottom-6">
            {axis.ticks.map((tick) => (
              <span
                key={tick}
                className="absolute inset-x-0 border-t border-line"
                style={{ bottom: `${shareOf(tick, axis) * 100}%` }}
              />
            ))}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible">
              {series.map((line) => (
                <polyline
                  key={line.condition}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  className={CONDITION_TEXT[line.condition]}
                  points={line.values
                    .flatMap((value, index) =>
                      value === null
                        ? []
                        : [`${column(index)},${100 - shareOf(value, axis) * 100}`],
                    )
                    .join(" ")}
                />
              ))}
            </svg>
            {series.flatMap((line) =>
              line.values.map((value, index) => {
                if (value === null) return null
                const place = placeOf(index, line.condition)
                return (
                  <span
                    key={`${line.condition}-${index}`}
                    className="absolute size-0"
                    style={{ left: `${column(index)}%`, bottom: `${shareOf(value, axis) * 100}%` }}>
                    <span
                      className={cn(
                        "absolute top-0 left-0 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface",
                        CONDITION_FILL[line.condition],
                      )}
                    />
                    <span
                      className={cn(
                        "absolute -translate-x-1/2 t-num text-[0.9375rem] leading-none font-semibold whitespace-nowrap",
                        place === "above" ? "bottom-3" : "top-3",
                      )}>
                      {value}
                    </span>
                  </span>
                )
              }),
            )}
          </div>
        </div>
      </div>
      <div aria-hidden className="flex gap-3">
        <div className="w-9 shrink-0" />
        <div
          className="grid min-w-0 flex-1"
          style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
          {rounds.map((round) => (
            <span key={round.id} className="truncate text-center t-label">
              {shortRound(round.id)}
            </span>
          ))}
        </div>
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
