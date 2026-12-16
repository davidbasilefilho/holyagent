/** @jsxImportSource react */
import { Activity } from "react"

import { CONDITIONS, GATE_LABELS, GATES } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { RunRow } from "../../shared/data.ts"
import { ConditionName, GateMark } from "../status.tsx"
import { Collapsible } from "../ui/collapsible.tsx"

/**
 * The automatic gates of each run: one row per gate with its result, summary and the raw findings
 * behind it.
 */
export function Gates({
  runs,
}: {
  readonly runs: Readonly<Record<Condition, RunRow | undefined>>
}) {
  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
      {CONDITIONS.map((condition) => {
        const run = runs[condition]
        return (
          <section
            key={condition}
            aria-label={`${condition} gates`}
            className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">
              <ConditionName condition={condition} />
            </h2>
            <Activity mode={run === undefined ? "visible" : "hidden"}>
              <p className="text-sm text-ink-2">No run is recorded for this condition.</p>
            </Activity>
            <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
              {GATES.map((gate) => {
                const result = run?.gates[gate]
                return (
                  <li key={gate} className="flex flex-col gap-1 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                      <span className="text-sm font-medium">{GATE_LABELS[gate]}</span>
                      <GateMark status={result?.status ?? "skipped"} />
                    </div>
                    <p className="text-sm text-ink-2">{result?.summary ?? "no record"}</p>
                    <Activity
                      mode={
                        result !== undefined && result.findings.length > 0 ? "visible" : "hidden"
                      }>
                      <Collapsible label={`${result?.findings.length ?? 0} lines of findings`}>
                        <pre
                          tabIndex={0}
                          aria-label={`${GATE_LABELS[gate]} findings`}
                          className="mt-1 max-h-72 overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                          {(result?.findings ?? []).join("\n")}
                        </pre>
                      </Collapsible>
                    </Activity>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
