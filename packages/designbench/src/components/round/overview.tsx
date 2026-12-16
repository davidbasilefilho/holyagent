/** @jsxImportSource react */

import { formatCost, formatDuration, formatScore, shortCommit } from "../../lib/format.ts"
import { criterionLabel } from "../../lib/rubric.ts"
import { CONDITIONS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { RunRow } from "../../shared/data.ts"
import { CRITERION_IDS } from "../../shared/rubric.ts"
import { ConditionName, ScoreMeter } from "../status.tsx"

/** One fact of a run, as the text the table shows. */
type Fact = readonly [label: string, read: (run: RunRow) => string]

const FACTS: ReadonlyArray<Fact> = [
  ["Gates passed", (run) => `${run.gatesPassed} of 6`],
  [
    "Session",
    (run) =>
      run.exit.detail === null ? run.exit.status : `${run.exit.status}: ${run.exit.detail}`,
  ],
  ["Turns", (run) => String(run.turns)],
  ["Cost", (run) => formatCost(run.costUsd)],
  ["Duration", (run) => formatDuration(run.durationSeconds)],
  ["Model", (run) => `${run.model}, effort ${run.effort}`],
  [
    "HolyAgent",
    (run) =>
      run.holyagent === "none"
        ? "not installed"
        : `${run.holyagent.version} at ${shortCommit(run.holyagent.commit)}`,
  ],
]

/** The run means and facts of both conditions, then the 15 criterion means side by side. */
export function Overview({
  runs,
}: {
  readonly runs: Readonly<Record<Condition, RunRow | undefined>>
}) {
  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="facts" className="flex flex-col gap-4">
        <h2 id="facts" className="text-lg font-semibold">
          The two runs
        </h2>
        <div className="grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-2">
          {CONDITIONS.map((condition) => {
            const run = runs[condition]
            return (
              <div key={condition} className="flex flex-col gap-4">
                <ConditionName condition={condition} />
                <ScoreMeter
                  score={run?.judgeMean ?? null}
                  condition={condition}
                  label={`${condition} run mean`}
                />
                <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
                  {FACTS.map(([label, read]) => (
                    <div key={label} className="contents">
                      <dt className="text-ink-2">{label}</dt>
                      <dd>{run === undefined ? "no run recorded" : read(run)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )
          })}
        </div>
      </section>
      <section aria-labelledby="criteria" className="flex flex-col gap-4">
        <h2 id="criteria" className="text-lg font-semibold">
          Criterion means across the five visions
        </h2>
        <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
          {CRITERION_IDS.map((id) => (
            <li
              key={id}
              className="grid grid-cols-1 gap-3 px-4 py-3 sm:grid-cols-[minmax(9rem,1fr)_2fr_2fr] sm:items-center">
              <span className="text-sm font-medium">{criterionLabel(id)}</span>
              {CONDITIONS.map((condition) => {
                const score = runs[condition]?.criterionMeans?.[id] ?? null
                return (
                  <div key={condition} className="flex items-center gap-3">
                    <span className="w-24 shrink-0 text-xs text-ink-2 sm:hidden">
                      {condition === "baseline" ? "Baseline" : "HolyAgent"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <ScoreMeter
                        score={score}
                        condition={condition}
                        label={`${condition} ${criterionLabel(id)}`}
                      />
                    </div>
                  </div>
                )
              })}
            </li>
          ))}
        </ul>
        <p className="text-xs text-ink-2">
          Scores run from 0 to 1000; {formatScore(1000)} means no defect found at any width or
          state.
        </p>
      </section>
    </div>
  )
}
