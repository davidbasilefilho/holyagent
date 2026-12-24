/** @jsxImportSource react */
import { IconArrowRight } from "@tabler/icons-react"
import { createFileRoute, useNavigate, stripSearchParams } from "@tanstack/react-router"
import { Fragment, useState, ViewTransition } from "react"

import { Delta, differenceOf } from "../components/delta.tsx"
import { HideInvalid } from "../components/hide-invalid.tsx"
import { ConditionName, GateMark, SHOWN_CONDITIONS } from "../components/outcome.tsx"
import { Page, PageHead, Section } from "../components/page.tsx"
import { Provenance } from "../components/provenance.tsx"
import { RoundPicker } from "../components/round-picker.tsx"
import { SizePicker } from "../components/round/captures.tsx"
import { Block } from "../components/skeleton.tsx"
import { SplitView } from "../components/split-view.tsx"
import { TerminalFrame, TerminalViewport } from "../components/terminal.tsx"
import { Trend } from "../components/trend.tsx"
import { Callout } from "../components/ui/card.tsx"
import { Segmented } from "../components/ui/segmented.tsx"
import { Table, TableHead, Td, Th, Tr } from "../components/ui/table.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { frameOf, pictureOf } from "../lib/captures.ts"
import { cn } from "../lib/cn.ts"
import { useHideInvalid } from "../lib/preferences.ts"
import { comparisonOf, latestOf, parseRounds, visibleRounds } from "../lib/rounds.ts"
import { meanLines } from "../lib/rubric.ts"
import { oneOfNumber } from "../lib/search.ts"
import { gateChanges } from "../lib/trend.ts"
import { CONDITION_LABELS, VISIONS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import type { RoundRow, RunRow } from "../shared/data.ts"
import { ALL_WIDTHS, isTerminal, sizeOf, typeInfo } from "../shared/types.ts"

/**
 * Round over round, both conditions side by side. The search names the picked rounds; one picked
 * round is compared with the round before it, several with each other, oldest first.
 */
export const Route = createFileRoute("/compare")({
  validateSearch: (search: Record<string, unknown>) => ({
    rounds: typeof search.rounds === "string" ? search.rounds : "",
    vision: oneOfNumber(search.vision, VISIONS, 1),
    width: oneOfNumber(search.width, ALL_WIDTHS, 1280),
  }),
  // Defaults stay out of the address, so a plain link is already the canonical one.
  search: { middlewares: [stripSearchParams({ rounds: "", vision: 1, width: 1280 })] },
  component: ComparePage,
})

/** A run of one condition in one round. */
const runIn = (runs: ReadonlyArray<RunRow>, round: string, condition: Condition) =>
  runs.find((run) => run.round === round && run.condition === condition)

/** Values across the compared rounds, oldest first, with arrows between them. */
function Trail({ values }: { readonly values: ReadonlyArray<number | null> }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1 t-num">
      {values.map((value, index) => (
        <Fragment key={index}>
          <IconArrowRight
            aria-label="to"
            size={13}
            className={cn("text-ink-3", index === 0 && "hidden")}
          />
          <span
            className={cn(index === values.length - 1 ? "font-semibold text-ink" : "text-ink-2")}>
            {value ?? "none"}
          </span>
        </Fragment>
      ))}
    </span>
  )
}

function ComparePage() {
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { rounds, runs, ready } = useBenchmark()
  const hideInvalid = useHideInvalid()
  const shown = visibleRounds(rounds, hideInvalid)
  const asked = parseRounds(search.rounds)
  const picked = asked.length > 0 ? asked : [latestOf(shown)?.id ?? ""]
  const compared = comparisonOf(picked, shown)
  const first = compared[0]
  const last = compared.at(-1)
  const invalid = compared.filter((round) => round.invalid !== null)
  const type = last?.type ?? "web"
  const size = sizeOf(type, search.width)
  const terminal = isTerminal(type)
  const leftOut = shown.filter(
    (round) => picked.includes(round.id) && !compared.some((entry) => entry.id === round.id),
  )
  const [split, setSplit] = useState(50)
  const set = (patch: Partial<typeof search>) =>
    void navigate({ search: (current) => ({ ...current, ...patch }), replace: true })
  // The five groups line up rounds judged by criterion with rounds judged by group; the 15
  // criteria are shown only when every compared run has them.
  const { by, lines } = meanLines(
    type,
    compared.flatMap((round) =>
      SHOWN_CONDITIONS.map((condition) => runIn(runs, round.id, condition)),
    ),
  )
  const [noun, nouns] = by === "group" ? ["Group", "Groups"] : ["Criterion", "Criteria"]
  const changes = gateChanges(compared, runs, SHOWN_CONDITIONS)
  const key = compared.map((round) => round.id).join(",")

  return (
    <Page className="flex flex-col gap-10">
      <PageHead
        title="Compare"
        lead="Pick one round to see it against the round before it, or several to follow them in order."
        actions={<HideInvalid />}
      />
      {/* Fixed only where it stays a few lines tall: on a phone the rounds fill the screen. */}
      <div className="top-14 z-20 -mx-4 flex flex-col gap-2 bg-bg/90 px-4 py-3 sm:-mx-8 sm:px-8 lg:sticky lg:backdrop-blur-md">
        {ready ? (
          <RoundPicker
            rounds={shown}
            picked={picked}
            onChange={(next) => set({ rounds: next.join(",") })}
          />
        ) : (
          <Block className="h-9 w-80" />
        )}
        <p role="status" className="t-label font-normal">
          {compared.length === 0
            ? "Pick a round."
            : compared.length === 1
              ? `${compared[0]?.id} has no earlier ${typeInfo(type).label.toLowerCase()} round to compare with.`
              : picked.length === 1
                ? `${last?.id} against ${first?.id}, the round before it.`
                : `${compared.length} rounds, oldest first.`}
          {leftOut.length === 0
            ? ""
            : ` ${leftOut.map((round) => round.id).join(" and ")} left out: only rounds of one type compare, and ${last?.id} is a ${typeInfo(type).label.toLowerCase()} round.`}
        </p>
      </div>

      <Callout
        tone="error"
        title={
          invalid.length === 1
            ? "An invalid round is in this comparison"
            : "Invalid rounds are in this comparison"
        }
        className={cn(invalid.length === 0 && "hidden")}>
        {invalid.map((round) => round.id).join(" and ")}: its sessions were lost, so a change from
        or to it says nothing about HolyAgent. Hide invalid rounds from the header to leave them out
        everywhere.
      </Callout>

      <ViewTransition key={key} enter="vt-swap" exit="vt-swap" default="none">
        <div className="flex flex-col gap-14">
          <Section id="outcomes" title="How the run means moved">
            <ul aria-label="What each round's scores rest on" className="flex flex-col gap-1">
              {compared.map((round) => (
                <li
                  key={round.id}
                  className={cn(
                    "flex flex-wrap items-baseline gap-x-3",
                    round.judge === null && "hidden",
                  )}>
                  <span className="t-label font-semibold">{round.id}</span>
                  <Provenance round={round} />
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-12">
              <Trend
                rounds={compared}
                series={SHOWN_CONDITIONS.map((condition) => ({
                  condition,
                  values: compared.map((round) => round.scores[condition]),
                }))}
              />
              <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-6 lg:grid-cols-1">
                {SHOWN_CONDITIONS.map((condition) => {
                  const values = compared.map((round) => round.scores[condition])
                  return (
                    <div key={condition} className="flex flex-col gap-2">
                      <dt>
                        <ConditionName condition={condition} />
                      </dt>
                      <dd className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="t-num text-[2.25rem] leading-none font-semibold tracking-tight">
                          {values.at(-1) ?? "none"}
                        </span>
                        <Delta
                          delta={differenceOf(values[0], values.at(-1))}
                          className={cn(values.length < 2 && "hidden")}
                        />
                      </dd>
                    </div>
                  )
                })}
              </dl>
            </div>
          </Section>

          <Section id="criteria" title={`${nouns}, mean of the five visions`}>
            <Table label={`${noun} means across the compared rounds`}>
              <TableHead>
                <Th>{noun}</Th>
                {SHOWN_CONDITIONS.map((condition) => (
                  <Th key={condition} className="w-[34%]">
                    <ConditionName condition={condition} className="text-ink" />
                  </Th>
                ))}
              </TableHead>
              <tbody>
                {lines.map((line) => (
                  <Tr key={line.id}>
                    <Td lead className="font-semibold">
                      {line.label}
                    </Td>
                    {SHOWN_CONDITIONS.map((condition) => {
                      const values = compared.map((round) =>
                        line.of(runIn(runs, round.id, condition)),
                      )
                      return (
                        <Td
                          key={condition}
                          label={CONDITION_LABELS[condition]}
                          className="max-sm:basis-full">
                          <span className="grid max-w-60 grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-4">
                            <Trail values={values} />
                            <Delta
                              delta={differenceOf(values[0], values.at(-1))}
                              className="justify-self-end"
                            />
                          </span>
                        </Td>
                      )
                    })}
                  </Tr>
                ))}
              </tbody>
            </Table>
          </Section>

          <Section id="gates" title="Gates that changed">
            <p className={cn("t-body text-ink-2", changes.length > 0 && "hidden")}>
              No gate came out differently between these rounds.
            </p>
            <div className={cn(changes.length === 0 && "hidden")}>
              <Table label="Gates that changed between the compared rounds">
                <TableHead>
                  <Th>Gate</Th>
                  <Th>Build</Th>
                  <Th>Result in each round, oldest first</Th>
                </TableHead>
                <tbody>
                  {changes.map((change) => (
                    <Tr key={`${change.gate}-${change.condition}`}>
                      <Td lead className="font-semibold">
                        {change.gate}
                      </Td>
                      <Td label="Build">
                        <ConditionName condition={change.condition} />
                      </Td>
                      <Td label="Result" className="max-sm:basis-full">
                        <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          {change.results.map((status, index) => (
                            <Fragment key={index}>
                              <IconArrowRight
                                aria-label="then"
                                size={13}
                                className={cn("text-ink-3", index === 0 && "hidden")}
                              />
                              <GateMark status={status} />
                            </Fragment>
                          ))}
                        </span>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </Section>

          <Section
            id="captures"
            title={
              <>
                Vision {search.vision}, <span className="whitespace-nowrap">{first?.id}</span>{" "}
                against <span className="whitespace-nowrap">{last?.id}</span>
              </>
            }
            aside={
              <>
                <Segmented
                  label="Vision"
                  value={String(search.vision)}
                  onValueChange={(next) => set({ vision: Number(next) })}
                  choices={VISIONS.map((vision) => ({
                    value: String(vision),
                    label: String(vision),
                  }))}
                />
                <SizePicker
                  type={type}
                  label="Capture size"
                  width={search.width}
                  onWidth={(width) => set({ width })}
                />
              </>
            }>
            <div className={cn("grid grid-cols-1 gap-6", !terminal && "lg:grid-cols-2")}>
              {SHOWN_CONDITIONS.map((condition) => {
                const run = (round: RoundRow | undefined) =>
                  round === undefined ? undefined : runIn(runs, round.id, condition)
                const pictureSide = (round: RoundRow | undefined) => ({
                  src: pictureOf(run(round), search.vision, size.width)?.url,
                  alt: `${CONDITION_LABELS[condition]} vision ${search.vision} in ${round?.id}`,
                  label: round?.id ?? "",
                })
                const frameSide = (round: RoundRow | undefined) => ({
                  ...pictureSide(round),
                  node: (
                    <TerminalFrame
                      url={frameOf(run(round), search.vision, size.width)?.url}
                      cols={size.width}
                      rows={size.height ?? 0}
                      missing={`${round?.id} has no frame of vision ${search.vision} at ${size.label}.`}
                    />
                  ),
                })
                const side = terminal ? frameSide : pictureSide
                const view = (
                  <SplitView
                    crop={!terminal}
                    scrolls={terminal}
                    position={split}
                    onPosition={setSplit}
                    label={`${CONDITION_LABELS[condition]}, vision ${search.vision}: ${first?.id} against ${last?.id}`}
                    before={side(first)}
                    after={side(last)}
                    className={cn("shadow-quiet ring-1 ring-line", terminal && "bg-black")}
                  />
                )
                return (
                  <figure key={condition} className="flex min-w-0 flex-col gap-2">
                    <figcaption>
                      <ConditionName condition={condition} />
                    </figcaption>
                    {terminal ? (
                      <TerminalViewport
                        cols={size.width}
                        label={`${CONDITION_LABELS[condition]}, vision ${search.vision} at ${size.label}, replayed`}>
                        {view}
                      </TerminalViewport>
                    ) : (
                      view
                    )}
                  </figure>
                )
              })}
            </div>
          </Section>
        </div>
      </ViewTransition>
    </Page>
  )
}
