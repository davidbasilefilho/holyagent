/** @jsxImportSource react */
import { formatCost, formatDuration, shortCommit } from "../../lib/format.ts"
import { CONDITION_LABELS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { RunRow } from "../../shared/data.ts"
import { ConditionName, SHOWN_CONDITIONS } from "../outcome.tsx"
import { Table, TableHead, Td, Th, Tr } from "../ui/table.tsx"

/** One fact of a run, as the text the table shows. */
type Fact = readonly [label: string, read: (run: RunRow) => string]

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
        : `${run.holyagent.version} at ${shortCommit(run.holyagent.commit)}`,
  ],
  ["Turns", (run) => String(run.turns)],
  ["Duration", (run) => formatDuration(run.durationSeconds)],
  ["Cost", (run) => formatCost(run.costUsd)],
]

/** How each condition's session ran, side by side. */
export function RunFacts({
  runs,
}: {
  readonly runs: Readonly<Record<Condition, RunRow | undefined>>
}) {
  return (
    <Table label="How each run went">
      <TableHead>
        <Th className="w-40">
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
  )
}
