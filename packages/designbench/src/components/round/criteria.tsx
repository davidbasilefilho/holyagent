/** @jsxImportSource react */
import { criterionLabel } from "../../lib/rubric.ts"
import { CONDITION_LABELS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { RunRow } from "../../shared/data.ts"
import { CRITERION_IDS } from "../../shared/rubric.ts"
import type { TypeId } from "../../shared/types.ts"
import { Delta, differenceOf } from "../delta.tsx"
import { ConditionName, SHOWN_CONDITIONS, ScoreBar } from "../outcome.tsx"
import { Table, TableHead, Td, Th, Tr } from "../ui/table.tsx"

/**
 * The 15 criterion means of both conditions side by side on the 0 to 1000 scale, with how far
 * HolyAgent is from the baseline on each. The labels are those of the round type's own rubric.
 */
export function CriteriaTable({
  type,
  runs,
}: {
  readonly type: TypeId
  readonly runs: Readonly<Record<Condition, RunRow | undefined>>
}) {
  const rows = CRITERION_IDS.map((id) => ({
    id: id as string,
    label: criterionLabel(id, type),
    value: (condition: Condition) => runs[condition]?.criterionMeans?.[id] ?? null,
  }))
  return (
    <Table label="Criterion means of both conditions">
      <TableHead>
        <Th>Criterion</Th>
        {SHOWN_CONDITIONS.map((condition) => (
          <Th key={condition} className="w-[30%]">
            <ConditionName condition={condition} className="text-ink" />
          </Th>
        ))}
        <Th align="end">HolyAgent against baseline</Th>
      </TableHead>
      <tbody>
        {rows.map((row) => (
          <Tr key={row.id}>
            <Td lead className="font-semibold">
              {row.label}
            </Td>
            {SHOWN_CONDITIONS.map((condition) => (
              <Td key={condition} label={CONDITION_LABELS[condition]} className="max-sm:flex-1">
                <span className="grid grid-cols-[2.5rem_1fr] items-center gap-3">
                  <span className="t-num">{row.value(condition) ?? "none"}</span>
                  <ScoreBar score={row.value(condition)} condition={condition} />
                </span>
              </Td>
            ))}
            <Td align="end" label="Against baseline">
              <Delta delta={differenceOf(row.value("baseline"), row.value("holyagent"))} />
            </Td>
          </Tr>
        ))}
        <Tr>
          <Td lead className="font-semibold">
            Run mean
          </Td>
          {SHOWN_CONDITIONS.map((condition) => (
            <Td
              key={condition}
              label={CONDITION_LABELS[condition]}
              className="t-num font-semibold max-sm:flex-1">
              {runs[condition]?.judgeMean ?? "none"}
            </Td>
          ))}
          <Td align="end" label="Against baseline">
            <Delta delta={differenceOf(runs.baseline?.judgeMean, runs.holyagent?.judgeMean)} />
          </Td>
        </Tr>
      </tbody>
    </Table>
  )
}
