/** @jsxImportSource react */
import { atCommit, formatCost, formatDuration, formatTokens } from "../../lib/format.ts"
import { CONDITION_LABELS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { RunMetrics, RunRow } from "../../shared/data.ts"
import { ConditionName, SHOWN_CONDITIONS } from "../outcome.tsx"
import { Table, TableHead, Td, Th, Tr } from "../ui/table.tsx"

/** One fact of a run, as the text the table shows. */
type Fact = readonly [label: string, read: (run: RunRow) => string]

const NOT_RECORDED = "not recorded"

/** A fact read from the run's measurements, or `not recorded` for a run that has none. */
const measured = (run: RunRow, read: (metrics: RunMetrics) => string): string =>
  run.metrics === null ? NOT_RECORDED : read(run.metrics)

const times = (count: number): string => (count === 1 ? "once" : `${count} times`)

const FACTS: ReadonlyArray<Fact> = [
  [
    "Session",
    (run) =>
      run.exit.detail === null ? run.exit.status : `${run.exit.status}: ${run.exit.detail}`,
  ],
  ["Model", (run) => `${run.model}, ${run.effort} effort`],
  [
    "HolyAgent",
    (run) =>
      run.holyagent === "none"
        ? "not installed"
        : atCommit(run.holyagent.version, run.holyagent.commit),
  ],
  ["Duration", (run) => formatDuration(run.durationSeconds)],
  [
    "Idle time",
    (run) =>
      measured(run, ({ idle }) =>
        idle === null
          ? NOT_RECORDED
          : idle.gaps === 0
            ? "none"
            : `${formatDuration(idle.seconds)} in ${idle.gaps === 1 ? "1 gap" : `${idle.gaps} gaps`}`,
      ),
  ],
  ["Turns", (run) => String(run.turns)],
  ["Wakes", (run) => measured(run, ({ wakes }) => (wakes === 0 ? "none" : times(wakes)))],
  [
    "Subagents",
    (run) =>
      measured(run, ({ subagents }) =>
        subagents.spawned === 0
          ? "none"
          : `${subagents.spawned} spawned${subagents.failed === 0 ? "" : `, ${subagents.failed} failed`}`,
      ),
  ],
  ["Output tokens", (run) => formatTokens(run.tokens.output)],
  ["Cache creation tokens", (run) => formatTokens(run.tokens.cacheCreation)],
  ["Cache read tokens", (run) => formatTokens(run.tokens.cacheRead)],
  ["API-equivalent cost", (run) => formatCost(run.costUsd)],
]

/**
 * What the cost row means. The runs use a subscription, so the figure is the tokens priced at the
 * API's rates, never an amount that was paid.
 */
const COST_NOTE =
  "API-equivalent cost is what the tokens would cost at API prices, not what was paid."

/** How each condition's session ran, side by side. */
export function RunFacts({
  runs,
}: {
  readonly runs: Readonly<Record<Condition, RunRow | undefined>>
}) {
  return (
    <div className="flex flex-col gap-3">
      <Table label="How each run went">
        <TableHead>
          <Th className="w-48">
            <span className="sr-only">Fact</span>
          </Th>
          {SHOWN_CONDITIONS.map((condition) => (
            <Th key={condition}>
              <ConditionName condition={condition} className="text-ink" />
            </Th>
          ))}
        </TableHead>
        <tbody>
          {FACTS.map(([label, read]) => (
            <Tr key={label}>
              <Td lead className="t-label">
                {label}
              </Td>
              {SHOWN_CONDITIONS.map((condition) => {
                const run = runs[condition]
                return (
                  <Td
                    key={condition}
                    label={CONDITION_LABELS[condition]}
                    className="t-num max-sm:flex-1">
                    {run === undefined ? "no run recorded" : read(run)}
                  </Td>
                )
              })}
            </Tr>
          ))}
        </tbody>
      </Table>
      <p className="t-label font-normal">{COST_NOTE}</p>
    </div>
  )
}
