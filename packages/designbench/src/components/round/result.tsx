/** @jsxImportSource react */
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"
import { atCommit, formatWhen } from "../../lib/format.ts"
import { VISION_COUNT } from "../../shared/benchmark.ts"
import type { RoundRow } from "../../shared/data.ts"
import { humanLead } from "../../shared/human.ts"
import type { HumanEvaluation, HumanLead } from "../../shared/human.ts"
import { NOT_RECORDED } from "../../shared/provenance.ts"
import { typeInfo } from "../../shared/types.ts"
import {
  ConditionName,
  GapGauge,
  SHOWN_CONDITIONS,
  ScoreBar,
  VerdictBadge,
  verdictReason,
} from "../outcome.tsx"
import { Provenance } from "../provenance.tsx"
import { Card } from "../ui/card.tsx"

const GRID =
  "grid grid-cols-1 gap-8 p-6 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-10"

const BIG = "t-num text-[2.75rem] leading-none font-semibold tracking-tight"

/** What a human's marks say in one line, the counterpart of the judge's verdict reason. */
export const leadReason = (lead: HumanLead): string => {
  if (lead.total === 0) return "No vision is marked against the baseline yet."
  if (lead.verdict === "holyagent")
    return `Better than the baseline in ${lead.better} of ${lead.total} comparisons.`
  if (lead.verdict === "baseline")
    return `Worse than the baseline in ${lead.worse} of ${lead.total} comparisons.`
  return `Better in ${lead.better} and worse in ${lead.worse} of ${lead.total} comparisons.`
}

/** The column of a result that says who produced it, how it came out and why. */
function Verdict({
  who,
  name,
  badge,
  reason,
  children,
}: {
  readonly who: string
  readonly name: string
  readonly badge: ReactNode
  readonly reason: string
  readonly children?: ReactNode
}) {
  return (
    <div className="flex flex-col justify-between gap-4 lg:border-l lg:border-line lg:pl-10">
      <div className="flex flex-col items-start gap-3">
        <p className="flex flex-col gap-0.5">
          <span className="t-label">{who}</span>
          <span className="t-body font-semibold">{name}</span>
        </p>
        {badge}
        <p className="t-body text-ink-2">{reason}</p>
      </div>
      {children}
    </div>
  )
}

/**
 * The outcome of the round. The judge's result leads: both run means on one scale, the gap against
 * the margin and the verdict. A round with a human evaluation shows each evaluator's result as a
 * row of the same layout and weight (score, comparison with the baseline, evaluator and lead), so
 * the person's own score reads as a result beside the judge's, never as a footnote.
 */
export function RoundOutcome({
  round,
  humans,
}: {
  readonly round: RoundRow
  readonly humans: ReadonlyArray<HumanEvaluation>
}) {
  const judged = SHOWN_CONDITIONS.map((condition) => (
    <div key={condition} className="flex flex-col gap-3">
      <ConditionName condition={condition} />
      <span className={BIG}>{round.scores[condition] ?? "none"}</span>
      <ScoreBar score={round.scores[condition]} condition={condition} className="h-2" />
      <span className="t-label font-normal t-num">
        {round.gates[condition]?.passed ?? 0}
        {` of ${round.gates[condition]?.total ?? typeInfo(round.type).gates.length} gates passed`}
      </span>
    </div>
  ))
  const holyagent =
    round.holyagent === null
      ? NOT_RECORDED
      : atCommit(round.holyagent.version, round.holyagent.commit)
  if (humans.length === 0)
    return (
      <Card className={GRID}>
        {judged}
        <div className="flex flex-col justify-between gap-4 lg:border-l lg:border-line lg:pl-10">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 t-body">
            <dt className="t-label leading-6">Judge</dt>
            <dd>{round.judge === null ? "none" : round.judge.id}</dd>
            <dt className="t-label leading-6">HolyAgent</dt>
            <dd className="t-num">{holyagent}</dd>
            <dt className="t-label leading-6">Started</dt>
            <dd className="t-num">{formatWhen(round.startedAt)}</dd>
          </dl>
          <Provenance round={round} />
          <GapGauge round={round} />
        </div>
      </Card>
    )
  return (
    <Card className="divide-y divide-line overflow-hidden">
      <div className={GRID}>
        {judged}
        <Verdict
          who="Judge"
          name={round.judge === null ? "none" : round.judge.id}
          badge={<VerdictBadge verdict={round.verdict} />}
          reason={verdictReason(round)}>
          <GapGauge round={round} />
        </Verdict>
      </div>
      {humans.map((human) => {
        const lead = humanLead(human)
        const share = lead.total === 0 ? null : (lead.better / lead.total) * 1000
        return (
          <div key={human.evaluator} className={cn(GRID)}>
            <div className="flex flex-col gap-3">
              <ConditionName condition="holyagent" />
              <span className={BIG}>{human.mean ?? "none"}</span>
              <ScoreBar score={human.mean} condition="holyagent" className="h-2" />
              <span className="t-label font-normal t-num">
                {human.finished} of {VISION_COUNT} visions finished
              </span>
            </div>
            <div className="flex flex-col gap-3">
              <span className="t-body font-semibold">Better than the baseline</span>
              <span className={BIG}>
                {lead.better}
                <span className="ml-2 text-[1.0625rem] font-normal text-ink-3">
                  of {lead.total}
                </span>
              </span>
              <ScoreBar score={share} condition="holyagent" className="h-2" />
              <span className="t-label font-normal t-num">
                {lead.equal} equal, {lead.worse} worse
              </span>
            </div>
            <Verdict
              who="Human"
              name={human.name}
              badge={<VerdictBadge verdict={lead.verdict} />}
              reason={leadReason(lead)}
            />
          </div>
        )
      })}
      <dl className="flex flex-wrap gap-x-10 gap-y-1.5 px-6 py-4 t-body sm:px-7">
        <div className="flex gap-3">
          <dt className="t-label leading-6">HolyAgent</dt>
          <dd className="t-num">{holyagent}</dd>
        </div>
        <div className="flex gap-3">
          <dt className="t-label leading-6">Started</dt>
          <dd className="t-num">{formatWhen(round.startedAt)}</dd>
        </div>
      </dl>
      <Provenance round={round} className="px-6 py-3 sm:px-7" />
    </Card>
  )
}
