/** @jsxImportSource react */
import { cn } from "../../lib/cn.ts"
import { CONDITION_LABELS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { RunRow } from "../../shared/data.ts"
import { NOT_RECORDED } from "../../shared/provenance.ts"
import { typeInfo } from "../../shared/types.ts"
import type { TypeId } from "../../shared/types.ts"
import { ConditionName, GateMark, SHOWN_CONDITIONS } from "../outcome.tsx"
import { Collapsible } from "../ui/collapsible.tsx"
import { Table, TableHead, Td, Th, Tr } from "../ui/table.tsx"

/**
 * The automatic gates of both runs side by side: each gate's result, its summary and the raw
 * findings behind it, opened in place. The rows are the gates of the round's type.
 */
export function GatesTable({
  type,
  runs,
}: {
  readonly type: TypeId
  readonly runs: Readonly<Record<Condition, RunRow | undefined>>
}) {
  return (
    <Table label="Gates of both runs">
      <TableHead>
        <Th className="w-48">Gate</Th>
        {SHOWN_CONDITIONS.map((condition) => (
          <Th key={condition}>
            <ConditionName condition={condition} className="text-ink" />
          </Th>
        ))}
      </TableHead>
      <tbody>
        {typeInfo(type).gates.map((gate) => (
          <Tr key={gate.id}>
            <Td lead className="align-top font-semibold">
              {gate.label}
            </Td>
            {SHOWN_CONDITIONS.map((condition) => {
              const result = runs[condition]?.gates[gate.id]
              const findings = result?.findings ?? []
              return (
                <Td
                  key={condition}
                  label={CONDITION_LABELS[condition]}
                  className="align-top max-sm:basis-full">
                  <div className="flex flex-col gap-1">
                    <GateMark status={result?.status ?? "skipped"} />
                    <p className="t-body text-ink-2">{result?.summary ?? NOT_RECORDED}</p>
                    <div className={cn(findings.length === 0 && "hidden")}>
                      <Collapsible label={`${findings.length} lines of findings`}>
                        <pre
                          tabIndex={0}
                          aria-label={`${gate.label} findings`}
                          className="mt-1 max-h-72 overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-[0.75rem] leading-relaxed whitespace-pre-wrap">
                          {findings.join("\n")}
                        </pre>
                      </Collapsible>
                    </div>
                  </div>
                </Td>
              )
            })}
          </Tr>
        ))}
      </tbody>
    </Table>
  )
}
