/** @jsxImportSource react */
import { atCommit, formatCost, formatDuration, formatTokens } from "../../lib/format.ts"
import { ARM_CONDITION, RUN_CONDITION_LABELS } from "../../shared/benchmark.ts"
import type { Condition, RunCondition } from "../../shared/benchmark.ts"
import type { RunMetrics, RunRow } from "../../shared/data.ts"
import { NOT_RECORDED } from "../../shared/provenance.ts"
import { ConditionName, SHOWN_CONDITIONS } from "../outcome.tsx"
import { Table, TableHead, Td, Th, Tr } from "../ui/table.tsx"

/** One fact of a run, as the text the table shows. */
type Fact = readonly [label: string, read: (run: RunRow) => string]

/** A fact read from the run's measurements, or `not recorded` for a run that has none. */
const measured = (run: RunRow, read: (metrics: RunMetrics) => string): string =>
  run.metrics === null ? NOT_RECORDED : read(run.metrics)

const times = (count: number): string => (count === 1 ? "once" : `${count} times`)

/** A time of the session in minutes and seconds, or `not recorded` for one that was not measured. */
const timed = (seconds: number | null | undefined): string =>
  seconds === null || seconds === undefined ? NOT_RECORDED : formatDuration(seconds)

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`

/** What a run took of a plan of that price, in dollars and as a share of its month. */
const ofPlan = (cost: number | null, feeUsd: number): string =>
  cost === null
    ? NOT_RECORDED
    : `$${cost.toFixed(3)} (${((cost / feeUsd) * 100).toFixed(2)}% of the month)`

/** A count of tokens with what it costs, or with a note that its cost was not recorded. */
const spent = (tokens: number, cost: number | undefined): string =>
  `${formatTokens(tokens)}, ${
    cost === undefined
      ? `cost ${NOT_RECORDED}`
      : cost > 0 && cost < 0.005
        ? "under $0.01"
        : formatCost(cost)
  }`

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
  ["Wall time", (run) => formatDuration(run.metrics?.wallSeconds ?? run.durationSeconds)],
  ["Main agent active", (run) => measured(run, ({ activeSeconds }) => timed(activeSeconds))],
  ["Waiting for agents", (run) => measured(run, ({ waitSeconds }) => timed(waitSeconds))],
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
  [
    "Turns, all resumes",
    (run) =>
      measured(run, ({ parts }) =>
        parts === null || parts < 2
          ? String(run.turns)
          : `${run.turns} over ${plural(parts, "part")} (the start and ${plural(parts - 1, "resume")})`,
      ),
  ],
  [
    "Model calls",
    (run) =>
      measured(run, ({ calls }) =>
        calls === null
          ? NOT_RECORDED
          : `${calls.root + calls.subagent} (${calls.root} main agent, ${calls.subagent} subagents)`,
      ),
  ],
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
  [
    "Permission denials",
    (run) => measured(run, ({ denials }) => (denials === 0 ? "none" : String(denials))),
  ],
  ["Input tokens", (run) => spent(run.tokens.input, run.tokenCosts?.input)],
  ["Cache read tokens", (run) => spent(run.tokens.cacheRead, run.tokenCosts?.cacheRead)],
  ["Cache write tokens", (run) => spent(run.tokens.cacheCreation, run.tokenCosts?.cacheWrite)],
  ["Output tokens", (run) => spent(run.tokens.output, run.tokenCosts?.output)],
  ["API-equivalent cost", (run) => formatCost(run.costUsd)],
  ["Cost on Claude Max 5x ($100)", (run) => ofPlan(run.maxCostUsd, 100)],
  ["Cost on Claude Ultra ($200)", (run) => ofPlan(run.ultraCostUsd, 200)],
  [
    "Cost by role",
    (run) =>
      measured(run, ({ roles }) =>
        roles === null
          ? NOT_RECORDED
          : roles
              .map(({ role, agents, costUsd }) =>
                role === "root"
                  ? `main agent ${formatCost(costUsd)}`
                  : `${role} ${formatCost(costUsd)} (${plural(agents, "agent")})`,
              )
              .join(", "),
      ),
  ],
  [
    "Render browser",
    ({ render }) =>
      render === null
        ? NOT_RECORDED
        : render.headless === "launched"
          ? `${render.version ?? "unknown version"} (${render.source}), headless launch worked`
          : `${render.source}, headless launch failed: ${render.detail ?? "no detail"}`,
  ],
]

/**
 * What the cost row means. The runs use a subscription, so the figure is the tokens priced at the
 * API's rates, never an amount that was paid.
 */
const COST_NOTE =
  "API-equivalent cost is what the tokens would cost at API prices, not what was paid, and the four kinds of token add up to it. Subscription cost is the part of a Claude Max plan the session took, from MyPriors' measure of how much API use the plan gives for its price; it assumes the plan is used in full. Input is the part of the prompts that was neither read from the cache nor written to it. Wall time is the whole session; the main agent's active time and its waiting for agents add up to it, and turns, active time and waiting are summed over every resume."

/**
 * How each condition's session ran, side by side. A round that ran the Sonnet-builder arm shows it
 * as a third column.
 */
export function RunFacts({
  runs,
}: {
  readonly runs: Readonly<Record<Condition, RunRow | undefined>> &
    Readonly<Partial<Record<RunCondition, RunRow | undefined>>>
}) {
  const columns: ReadonlyArray<RunCondition> =
    runs[ARM_CONDITION] === undefined ? SHOWN_CONDITIONS : [...SHOWN_CONDITIONS, ARM_CONDITION]
  return (
    <div className="flex flex-col gap-3">
      <Table label="How each run went">
        <TableHead>
          <Th className="w-48">
            <span className="sr-only">Fact</span>
          </Th>
          {columns.map((condition) => (
            <Th key={condition}>
              {condition === ARM_CONDITION ? (
                <span className="font-semibold text-ink">{RUN_CONDITION_LABELS[condition]}</span>
              ) : (
                <ConditionName condition={condition} className="text-ink" />
              )}
            </Th>
          ))}
        </TableHead>
        <tbody>
          {FACTS.map(([label, read]) => (
            <Tr key={label}>
              <Td lead className="t-label">
                {label}
              </Td>
              {columns.map((condition) => {
                const run = runs[condition]
                return (
                  <Td
                    key={condition}
                    label={RUN_CONDITION_LABELS[condition]}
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
