/** @jsxImportSource react */
import {
  IconArrowLeft,
  IconArrowsLeftRight,
  IconGavel,
  IconLayoutList,
  IconPhoto,
  IconShieldCheck,
} from "@tabler/icons-react"
import { createFileRoute, useNavigate, stripSearchParams } from "@tanstack/react-router"
import { ViewTransition } from "react"

import { EvaluateLink } from "../components/evaluate/start.tsx"
import { OriginLink } from "../components/origin-link.tsx"
import {
  ConditionName,
  DeprecatedBadge,
  GapGauge,
  SHOWN_CONDITIONS,
  ScoreBar,
  VerdictBadge,
  verdictReason,
} from "../components/outcome.tsx"
import { Page, PageHead, Section } from "../components/page.tsx"
import { RoundCaptures } from "../components/round/captures.tsx"
import { CriteriaTable } from "../components/round/criteria.tsx"
import { RunFacts } from "../components/round/facts.tsx"
import { GatesTable } from "../components/round/gates.tsx"
import { HumanTable } from "../components/round/human.tsx"
import { JudgeReport } from "../components/round/judge.tsx"
import { Block } from "../components/skeleton.tsx"
import { buttonClass } from "../components/ui/button.tsx"
import { Callout, Card } from "../components/ui/card.tsx"
import { Segmented } from "../components/ui/segmented.tsx"
import { Tabs } from "../components/ui/tabs.tsx"
import { useBenchmark, useHuman } from "../db/hooks.ts"
import { cn } from "../lib/cn.ts"
import { formatWhen, shortCommit } from "../lib/format.ts"
import { useHideInvalid } from "../lib/preferences.ts"
import { previousOf, visibleRounds } from "../lib/rounds.ts"
import { oneOf, oneOfNumber } from "../lib/search.ts"
import { VISION_COUNT, VISIONS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import type { RoundRow, RunRow } from "../shared/data.ts"
import { isDeprecated } from "../shared/deprecated.ts"
import { humanEvaluations } from "../shared/human.ts"
import type { HumanEvaluation } from "../shared/human.ts"
import { ALL_WIDTHS, sizeOf, typeInfo } from "../shared/types.ts"

const TABS = ["summary", "judge", "gates", "captures"] as const

/**
 * One round, both conditions side by side: the outcome, the criteria, the judge's report, the gates
 * and the captures. The search names the tab, the vision and the capture width in view.
 */
export const Route = createFileRoute("/rounds/$round")({
  validateSearch: (search: Record<string, unknown>) => ({
    tab: oneOf(search.tab, TABS, "summary"),
    vision: oneOfNumber(search.vision, VISIONS, 1),
    width: oneOfNumber(search.width, ALL_WIDTHS, 1280),
  }),
  // Defaults stay out of the address, so a plain link is already the canonical one.
  search: { middlewares: [stripSearchParams({ tab: "summary", vision: 1, width: 1280 })] },
  component: RoundPage,
})

/**
 * The outcome of the round: both run means on one scale, the gap against the margin, who judged
 * and, apart from the judge, each human evaluator's run mean.
 */
function Outcome({
  round,
  humans,
}: {
  readonly round: RoundRow
  readonly humans: ReadonlyArray<HumanEvaluation>
}) {
  return (
    <Card className="grid grid-cols-1 gap-8 p-6 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-10">
      {SHOWN_CONDITIONS.map((condition) => (
        <div key={condition} className="flex flex-col gap-3">
          <ConditionName condition={condition} />
          <span className="t-num text-[2.75rem] leading-none font-semibold tracking-tight">
            {round.scores[condition] ?? "none"}
          </span>
          <ScoreBar score={round.scores[condition]} condition={condition} className="h-2" />
          <span className="t-label font-normal t-num">
            {round.gates[condition]?.passed ?? 0}
            {` of ${round.gates[condition]?.total ?? typeInfo(round.type).gates.length} gates passed`}
          </span>
        </div>
      ))}
      <div className="flex flex-col justify-between gap-4 lg:border-l lg:border-line lg:pl-10">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 t-body">
          <dt className="t-label leading-6">Judge</dt>
          <dd>{round.judge === null ? "none" : round.judge.id}</dd>
          <dt className="t-label leading-6">HolyAgent</dt>
          <dd className="t-num">
            {round.holyagent === null
              ? "none"
              : `${round.holyagent.version} at ${shortCommit(round.holyagent.commit)}`}
          </dd>
          <dt className="t-label leading-6">Started</dt>
          <dd className="t-num">{formatWhen(round.startedAt)}</dd>
          {humans.map((human) => (
            <div key={human.evaluator} className="contents">
              <dt className="t-label leading-6">Human</dt>
              <dd>
                <span className="t-num font-semibold">{human.mean}</span>{" "}
                <span className="text-ink-2">by {human.name}</span>
              </dd>
            </div>
          ))}
        </dl>
        <GapGauge round={round} />
      </div>
    </Card>
  )
}

function RoundPage() {
  const { round: id } = Route.useParams()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const data = useBenchmark()
  const human = useHuman()
  const hideInvalid = useHideInvalid()
  const round = data.rounds.find((row) => row.id === id)
  const previous = previousOf(id, visibleRounds(data.rounds, hideInvalid))
  const runOf = (condition: Condition): RunRow | undefined =>
    data.runs.find((run) => run.round === id && run.condition === condition)
  const runs = { baseline: runOf("baseline"), holyagent: runOf("holyagent") }
  const humans = humanEvaluations(human.scores, id)
  const set = (patch: Partial<typeof search>) =>
    void navigate({ search: (current) => ({ ...current, ...patch }), replace: true })

  if (!data.ready)
    return (
      <Page className="flex flex-col gap-8">
        <Block className="h-12 w-72" />
        <Block className="h-56" />
      </Page>
    )
  if (round === undefined)
    return (
      <Page className="flex flex-col gap-6">
        <PageHead title={`No round called ${id}`} lead="It is not among the recorded rounds." />
        <OriginLink to="/rounds" className={cn(buttonClass("quiet"), "w-fit")}>
          <IconArrowLeft aria-hidden size={18} />
          All rounds
        </OriginLink>
      </Page>
    )

  const visionChoices = VISIONS.map((vision) => ({
    value: String(vision),
    label: `Vision ${vision}`,
  }))
  const visionPicker = (
    <Segmented
      label="Vision"
      value={String(search.vision)}
      onValueChange={(value) => set({ vision: Number(value) })}
      choices={visionChoices}
    />
  )

  return (
    <Page className="flex flex-col gap-10">
      <PageHead
        eyebrow={
          <OriginLink
            to="/rounds"
            className="press -mx-1.5 inline-flex h-8 items-center gap-1.5 rounded-md px-1.5 t-label hover:bg-ink/6 hover:text-ink">
            <IconArrowLeft aria-hidden size={16} />
            Rounds
          </OriginLink>
        }
        title={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {round.id}
            <VerdictBadge verdict={round.verdict} />
            <DeprecatedBadge className={cn(!isDeprecated(round.id) && "hidden")} />
          </span>
        }
        lead={verdictReason(round)}
        actions={
          <>
            <OriginLink
              to="/compare"
              search={{ rounds: round.id }}
              aria-disabled={previous === undefined}
              className={cn(buttonClass("quiet"), previous === undefined && "pointer-events-none")}>
              <IconArrowsLeftRight aria-hidden size={18} />
              {previous === undefined ? "No earlier round" : `Against ${previous.id}`}
            </OriginLink>
            <EvaluateLink round={round.id} variant="primary" />
          </>
        }
      />
      <Callout
        tone="error"
        title="This round is invalid"
        className={cn(round.invalid === null && "hidden")}>
        {round.invalid}
      </Callout>
      <Outcome round={round} humans={humans} />
      <Tabs
        label="Parts of the round"
        value={search.tab}
        onValueChange={(tab) => set({ tab: oneOf(tab, TABS, "summary") })}
        items={[
          {
            value: "summary",
            label: "Summary",
            icon: <IconLayoutList aria-hidden size={18} />,
            panel: (
              <div className="flex flex-col gap-12">
                <Section id="criteria" title="Criterion means across the five visions">
                  <CriteriaTable type={round.type} runs={runs} />
                </Section>
                <Block className={cn("h-64", human.ready && "hidden")} />
                {humans.map((evaluation) => (
                  <Section
                    key={evaluation.evaluator}
                    id={`human-${evaluation.evaluator}`}
                    title={`Human evaluation by ${evaluation.name}`}
                    aside={
                      <span className="t-label font-normal t-num">
                        {evaluation.finished} of {VISION_COUNT} visions finished
                      </span>
                    }>
                    <HumanTable evaluation={evaluation} run={runs.holyagent} />
                  </Section>
                ))}
                <p
                  className={cn(
                    "-mt-8 max-w-[60ch] t-label font-normal",
                    humans.length === 0 && "hidden",
                  )}>
                  Human run means cover the four groups a person scores. The Brief stays with the
                  judge, so the judge's figure in these tables leaves it out too.
                </p>
                <Section id="runs" title="How each run went">
                  <RunFacts runs={runs} />
                </Section>
              </div>
            ),
          },
          {
            value: "judge",
            label: "Judge",
            icon: <IconGavel aria-hidden size={18} />,
            panel: (
              <Section id="judge" title={`Vision ${search.vision}`} aside={visionPicker}>
                <ViewTransition key={search.vision} enter="vt-swap" exit="vt-swap" default="none">
                  <JudgeReport
                    type={round.type}
                    round={round.id}
                    vision={search.vision}
                    scores={data.judgeScores.filter((row) => row.round === id)}
                    notes={data.judgeNotes.filter((row) => row.round === id)}
                  />
                </ViewTransition>
              </Section>
            ),
          },
          {
            value: "gates",
            label: "Gates",
            icon: <IconShieldCheck aria-hidden size={18} />,
            panel: <GatesTable type={round.type} runs={runs} />,
          },
          {
            value: "captures",
            label: "Captures",
            icon: <IconPhoto aria-hidden size={18} />,
            panel: (
              <Section id="captures" title={`Vision ${search.vision}`} aside={visionPicker}>
                <RoundCaptures
                  type={round.type}
                  runs={runs}
                  vision={search.vision}
                  width={sizeOf(round.type, search.width).width}
                  onWidth={(width) => set({ width })}
                />
              </Section>
            ),
          },
        ]}
      />
    </Page>
  )
}
