/** @jsxImportSource react */
import {
  IconArrowsLeftRight,
  IconFileDescription,
  IconGitFork,
  IconListNumbers,
  IconScale,
  IconShieldCheck,
} from "@tabler/icons-react"
import { createFileRoute } from "@tanstack/react-router"
import { startTransition, useState, ViewTransition } from "react"

import { HideInvalid } from "../components/hide-invalid.tsx"
import { OriginLink } from "../components/origin-link.tsx"
import {
  ConditionName,
  GapGauge,
  SHOWN_CONDITIONS,
  ScoreBar,
  VerdictBadge,
  verdictReason,
  verdictWords,
} from "../components/outcome.tsx"
import { Page, Section } from "../components/page.tsx"
import { RoundsTable } from "../components/rounds-table.tsx"
import { Block } from "../components/skeleton.tsx"
import { SplitView } from "../components/split-view.tsx"
import { buttonClass } from "../components/ui/button.tsx"
import { Callout, Card } from "../components/ui/card.tsx"
import { Segmented } from "../components/ui/segmented.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { pictureOf } from "../lib/captures.ts"
import { useHideInvalid } from "../lib/preferences.ts"
import { latestOf, visibleRounds } from "../lib/rounds.ts"
import { VISIONS } from "../shared/benchmark.ts"
import type { RoundRow, RunRow } from "../shared/data.ts"
import { typeInfo } from "../shared/types.ts"

/** The landing page: what Designbench is, how the latest round came out, and the way in. */
export const Route = createFileRoute("/")({ component: LandingPage })

const STEPS = [
  {
    icon: IconFileDescription,
    title: "One brief",
    text: "Every round starts from the same product brief: five distinct visions of one app.",
  },
  {
    icon: IconGitFork,
    title: "Two builds",
    text: "The same model builds it twice, once with the frontend-design skill and once with HolyAgent.",
  },
  {
    icon: IconShieldCheck,
    title: "Gates",
    text: "Each build has to compile, pass its type check and lint, log no error, be accessible and show every vision.",
  },
  {
    icon: IconScale,
    title: "A blind judge",
    text: "A judge who does not know which build is whose scores each vision on 15 design criteria, from 0 to 1000.",
  },
] as const

/** The latest round's result: both conditions on one scale, the verdict and the margin behind it. */
function LatestOutcome({ round }: { readonly round: RoundRow }) {
  return (
    <Card className="flex flex-col gap-6 p-6 sm:p-7">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="t-label">Latest round</span>
          <OriginLink
            to="/rounds/$round"
            params={{ round: round.id }}
            className="t-body font-semibold underline-offset-4 hover:underline">
            {round.id}
          </OriginLink>
        </div>
        <VerdictBadge verdict={round.verdict} />
      </div>
      <div className="flex flex-col gap-1">
        <p className="t-title">{verdictWords(round.verdict)}</p>
        <p className="t-body text-ink-2">{verdictReason(round)}</p>
      </div>
      <dl className="flex flex-col gap-4">
        {SHOWN_CONDITIONS.map((condition) => (
          <div key={condition} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-4">
              <dt>
                <ConditionName condition={condition} />
              </dt>
              <dd className="t-num text-[2rem] leading-none font-semibold tracking-tight">
                {round.scores[condition] ?? "none"}
              </dd>
            </div>
            <ScoreBar score={round.scores[condition]} condition={condition} className="h-2" />
          </div>
        ))}
      </dl>
      <GapGauge round={round} />
    </Card>
  )
}

/** The captures of one vision of a round, both builds in one frame split by a line to drag. */
function BothBuilds({
  round,
  runs,
}: {
  readonly round: RoundRow
  readonly runs: ReadonlyArray<RunRow>
}) {
  const [vision, setVision] = useState(1)
  // The widest size of the round's type: 1280 px for a web round, 160x50 for a terminal one.
  const widest = typeInfo(round.type).sizes.at(-1)
  const captureOf = (condition: "holyagent" | "baseline") =>
    pictureOf(
      runs.find((run) => run.round === round.id && run.condition === condition),
      vision,
      widest?.width ?? 0,
    )
  return (
    <Section
      id="both-builds"
      title="Both builds, one frame"
      aside={
        <Segmented
          label="Vision"
          value={String(vision)}
          onValueChange={(value) => startTransition(() => setVision(Number(value)))}
          choices={VISIONS.map((value) => ({ value: String(value), label: `Vision ${value}` }))}
          className="max-sm:[&_span:not(.sr-only)]:text-[0.75rem]"
        />
      }>
      <ViewTransition key={vision} enter="vt-swap" exit="vt-swap" default="none">
        <SplitView
          crop
          label={`Vision ${vision} of ${round.id}, HolyAgent against the baseline`}
          before={{
            src: captureOf("holyagent")?.url,
            alt: `Vision ${vision} built with HolyAgent, at ${widest?.label}`,
            label: <ConditionName condition="holyagent" />,
          }}
          after={{
            src: captureOf("baseline")?.url,
            alt: `Vision ${vision} built by the baseline, at ${widest?.label}`,
            label: <ConditionName condition="baseline" />,
          }}
          className="shadow-quiet ring-1 ring-line"
        />
      </ViewTransition>
    </Section>
  )
}

function LandingPage() {
  const { rounds, runs, ready } = useBenchmark()
  const hideInvalid = useHideInvalid()
  const shown = visibleRounds(rounds, hideInvalid)
  const latest = latestOf(shown)
  const valid = rounds.filter((round) => round.invalid === null).length
  return (
    <Page className="flex flex-col gap-20 sm:gap-24">
      <section
        aria-labelledby="pitch"
        className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
        <div className="flex flex-col gap-6">
          <h1 id="pitch" className="t-display">
            Designbench
          </h1>
          <p className="max-w-[46ch] text-[1.1875rem] leading-relaxed text-ink-2">
            HolyAgent's design benchmark. The same brief is built twice, by the same model with and
            without HolyAgent, and a blind judge scores what each one made. Every round is here,
            with its captures, its gates and the judge's reasons.
          </p>
          <div className="flex flex-wrap gap-2">
            <OriginLink to="/rounds" className={buttonClass("primary", "md")}>
              <IconListNumbers aria-hidden size={18} />
              Browse the rounds
            </OriginLink>
            <OriginLink
              to="/compare"
              search={{ rounds: latest?.id ?? "" }}
              className={buttonClass("quiet", "md")}>
              <IconArrowsLeftRight aria-hidden size={18} />
              Compare with the previous round
            </OriginLink>
          </div>
          <p className="t-label t-num">
            {ready ? `${rounds.length} rounds recorded, ${valid} valid` : " "}
          </p>
        </div>
        {latest === undefined ? (
          ready ? (
            <Callout tone="note" title="No round yet">
              A round appears here once its folder is committed under benchmark/rounds.
            </Callout>
          ) : (
            <Block className="h-96" />
          )
        ) : (
          <LatestOutcome round={latest} />
        )}
      </section>

      {latest === undefined ? (
        <Block className="h-96" />
      ) : (
        <BothBuilds round={latest} runs={runs} />
      )}

      <Section id="history" title="Round by round" aside={<HideInvalid />}>
        <RoundsTable rounds={shown} />
      </Section>

      <section aria-labelledby="method" className="flex flex-col gap-8">
        <h2 id="method" className="t-section">
          How a round runs
        </h2>
        <ol className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {STEPS.map((step, index) => (
            <li key={step.title} className="relative flex flex-col gap-3">
              <span className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-full bg-surface shadow-quiet">
                  <step.icon aria-hidden size={20} />
                </span>
                <span aria-hidden className="h-px flex-1 bg-line max-lg:hidden" />
              </span>
              <h3 className="t-body font-semibold">
                <span className="mr-2 t-num text-ink-3">{index + 1}</span>
                {step.title}
              </h3>
              <p className="max-w-[34ch] t-body text-ink-2">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>
    </Page>
  )
}
