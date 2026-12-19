/** @jsxImportSource react */
import { IconArrowRight } from "@tabler/icons-react"
import { createFileRoute, useNavigate, stripSearchParams } from "@tanstack/react-router"
import { Fragment, useState, ViewTransition } from "react"

import { Delta, differenceOf } from "../components/delta.tsx"
import { OriginLink } from "../components/origin-link.tsx"
import {
  ConditionMark,
  ConditionName,
  DuelCell,
  GateMark,
  SHOWN_CONDITIONS,
  VerdictBadge,
  verdictReason,
} from "../components/outcome.tsx"
import { Page, PageHead, Section } from "../components/page.tsx"
import { RoundPicker } from "../components/round-picker.tsx"
import { SizePicker } from "../components/round/captures.tsx"
import { Block } from "../components/skeleton.tsx"
import { SplitView } from "../components/split-view.tsx"
import { TerminalFrame, TerminalViewport } from "../components/terminal.tsx"
import { Callout } from "../components/ui/card.tsx"
import { Segmented } from "../components/ui/segmented.tsx"
import { STRETCH, Table, TableHead, Td, Th, Tr } from "../components/ui/table.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { frameOf, pictureOf } from "../lib/captures.ts"
import { cn } from "../lib/cn.ts"
import { useHideInvalid } from "../lib/preferences.ts"
import { comparisonOf, latestOf, parseRounds, visibleRounds } from "../lib/rounds.ts"
import { meanLines } from "../lib/rubric.ts"
import { oneOfNumber } from "../lib/search.ts"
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
  const key = compared.map((round) => round.id).join(",")

  return (
    <Page className="flex flex-col gap-10">
      <PageHead
        title="Compare"
        lead="Pick one round to see it against the round before it, or several to follow them in order."
      />
      <div className="sticky top-14 z-20 -mx-4 flex flex-col gap-2 bg-bg/90 px-4 py-3 backdrop-blur-md sm:-mx-8 sm:px-8">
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
          <Section id="outcomes" title="Outcome of each round">
            <Table label="Outcome of each compared round">
              <TableHead>
                <Th>Round</Th>
                <Th>HolyAgent and baseline</Th>
                <Th className="max-md:hidden">Verdict</Th>
                {SHOWN_CONDITIONS.map((condition) => (
                  <Th key={condition} align="end" className="max-sm:hidden">
                    <span className="inline-flex items-center gap-1.5">
                      <ConditionMark condition={condition} />
                      {CONDITION_LABELS[condition]} change
                    </span>
                  </Th>
                ))}
              </TableHead>
              <tbody>
                {compared.map((round, index) => {
                  const before = compared[index - 1]
                  return (
                    <Tr key={round.id} interactive>
                      <Td lead>
                        <OriginLink
                          to="/rounds/$round"
                          params={{ round: round.id }}
                          data-stretch=""
                          className={cn("font-semibold whitespace-nowrap", STRETCH)}>
                          {round.id}
                        </OriginLink>
                      </Td>
                      <Td className="w-[32%] max-sm:basis-full">
                        <DuelCell round={round} />
                      </Td>
                      <Td className="max-md:hidden">
                        <div className="flex flex-col items-start gap-1.5">
                          <VerdictBadge verdict={round.verdict} />
                          <span className="t-label font-normal">{verdictReason(round)}</span>
                        </div>
                      </Td>
                      {SHOWN_CONDITIONS.map((condition) => (
                        <Td
                          key={condition}
                          align="end"
                          label={`${CONDITION_LABELS[condition]} change`}>
                          <Delta
                            delta={
                              before === undefined
                                ? null
                                : differenceOf(before.scores[condition], round.scores[condition])
                            }
                          />
                        </Td>
                      ))}
                    </Tr>
                  )
                })}
              </tbody>
            </Table>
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
                          <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                            <Trail values={values} />
                            <Delta delta={differenceOf(values[0], values.at(-1))} />
                          </span>
                        </Td>
                      )
                    })}
                  </Tr>
                ))}
              </tbody>
            </Table>
          </Section>

          <Section id="gates" title="Gates">
            <Table label="Gates across the compared rounds">
              <TableHead>
                <Th>Gate</Th>
                {compared.map((round) => (
                  <Th key={round.id}>{round.id}</Th>
                ))}
              </TableHead>
              <tbody>
                {typeInfo(type).gates.map((gate) => (
                  <Tr key={gate.id}>
                    <Td lead className="font-semibold">
                      {gate.label}
                    </Td>
                    {compared.map((round) => (
                      <Td key={round.id} label={round.id} className="max-sm:basis-full">
                        <span className="flex flex-wrap gap-x-4 gap-y-1">
                          {SHOWN_CONDITIONS.map((condition) => (
                            <span
                              key={condition}
                              className="inline-flex items-center gap-1.5 text-[0.8125rem] whitespace-nowrap text-ink-2">
                              <ConditionMark condition={condition} />
                              {CONDITION_LABELS[condition]}
                              <GateMark
                                compact
                                status={
                                  runIn(runs, round.id, condition)?.gates[gate.id]?.status ??
                                  "skipped"
                                }
                              />
                            </span>
                          ))}
                        </span>
                      </Td>
                    ))}
                  </Tr>
                ))}
              </tbody>
            </Table>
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
