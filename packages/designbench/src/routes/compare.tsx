/** @jsxImportSource react */
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { Activity } from "react"

import { CaptureCompare } from "../components/compare/capture-compare.tsx"
import { ChangeSummary, CriterionChanges, GateChanges } from "../components/compare/changes.tsx"
import { Block } from "../components/skeleton.tsx"
import { Select } from "../components/ui/select.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { oneOf, oneOfNumber, text } from "../lib/search.ts"
import { CONDITION_LABELS, CONDITIONS, VISIONS, WIDTHS } from "../shared/benchmark.ts"
import type { RoundRow } from "../shared/data.ts"

/**
 * Version over version: two rounds of one condition, criterion by criterion, gate by gate and
 * capture by capture.
 */
export const Route = createFileRoute("/compare")({
  validateSearch: (search: Record<string, unknown>) => ({
    from: text(search.from, ""),
    to: text(search.to, ""),
    condition: oneOf(search.condition, CONDITIONS, "holyagent"),
    vision: oneOfNumber(search.vision, VISIONS, 1),
    width: oneOfNumber(search.width, WIDTHS, 1280),
  }),
  component: ComparePage,
})

/** The default pair: the latest round and the one before it, so the page opens on the newest change. */
const defaultPair = (rounds: ReadonlyArray<RoundRow>): readonly [string, string] => {
  const newest = rounds.toSorted((a, b) => b.startedAt.localeCompare(a.startedAt))
  return [newest[1]?.id ?? newest[0]?.id ?? "", newest[0]?.id ?? ""]
}

function ComparePage() {
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { rounds, runs, ready } = useBenchmark()
  const [fallbackFrom, fallbackTo] = defaultPair(rounds)
  const from = search.from === "" ? fallbackFrom : search.from
  const to = search.to === "" ? fallbackTo : search.to
  const condition = search.condition
  const before = runs.find((run) => run.round === from && run.condition === condition)
  const after = runs.find((run) => run.round === to && run.condition === condition)
  const fromRound = rounds.find((round) => round.id === from)
  const toRound = rounds.find((round) => round.id === to)
  const invalid = [fromRound, toRound].filter((round) => round?.invalid != null)
  const set = (patch: Partial<typeof search>) =>
    void navigate({ search: (previous) => ({ ...previous, from, to, ...patch }), replace: true })
  const roundChoices = rounds
    .toSorted((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map((round) => ({
      value: round.id,
      label: round.invalid === null ? round.id : `${round.id} (invalid)`,
    }))

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Compare versions</h1>
        <p className="max-w-prose text-ink-2">
          Pick two rounds and one condition to see what moved between them: the run mean, each
          criterion, each gate and the captures themselves.
        </p>
      </div>

      <Activity mode={ready ? "hidden" : "visible"}>
        <div className="flex flex-col gap-3">
          <Block className="h-12 max-w-xl" />
          <Block className="h-48" />
        </div>
      </Activity>

      <Activity mode={ready ? "visible" : "hidden"}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:max-w-3xl">
          <Select
            label="Earlier round"
            value={from}
            onValueChange={(value) => set({ from: value })}
            choices={roundChoices}
          />
          <Select
            label="Later round"
            value={to}
            onValueChange={(value) => set({ to: value })}
            choices={roundChoices}
          />
          <Select
            label="Condition"
            value={condition}
            onValueChange={(value) => set({ condition: oneOf(value, CONDITIONS, "holyagent") })}
            choices={CONDITIONS.map((candidate) => ({
              value: candidate,
              label: CONDITION_LABELS[candidate],
            }))}
          />
        </div>

        <Activity mode={invalid.length > 0 ? "visible" : "hidden"}>
          <p role="note" className="mt-6 max-w-3xl rounded-xl border border-fail p-4 text-sm">
            <strong className="font-semibold">An invalid round is in this comparison.</strong> Its
            scores are the judge-free zeros of a round whose sessions were lost, so a change from or
            to it says nothing about HolyAgent.
          </p>
        </Activity>

        <section aria-labelledby="moved" className="mt-8 flex flex-col gap-4">
          <h2 id="moved" className="text-lg font-semibold">
            What moved
          </h2>
          <ChangeSummary before={before} after={after} />
        </section>

        <section aria-labelledby="by-criterion" className="mt-10 flex flex-col gap-4">
          <h2
            id="by-criterion"
            className="flex flex-wrap items-baseline gap-x-3 text-lg font-semibold">
            Criteria
            <span className="text-sm font-normal text-ink-2">
              mean of the five visions, 0 to 1000
            </span>
          </h2>
          <CriterionChanges before={before} after={after} />
        </section>

        <section aria-labelledby="by-gate" className="mt-10 flex flex-col gap-4">
          <h2 id="by-gate" className="text-lg font-semibold">
            Gates
          </h2>
          <GateChanges before={before} after={after} />
        </section>

        <section aria-labelledby="captures" className="mt-10 flex flex-col gap-4">
          <h2 id="captures" className="text-lg font-semibold">
            Captures, before and after
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-xl">
            <Select
              label="Vision"
              value={String(search.vision)}
              onValueChange={(value) => set({ vision: oneOfNumber(value, VISIONS, 1) })}
              choices={VISIONS.map((vision) => ({
                value: String(vision),
                label: `Vision ${vision}`,
              }))}
            />
            <Select
              label="Width"
              value={String(search.width)}
              onValueChange={(value) => set({ width: oneOfNumber(value, WIDTHS, 1280) })}
              choices={WIDTHS.map((width) => ({ value: String(width), label: `${width} px` }))}
            />
          </div>
          <CaptureCompare
            before={before}
            after={after}
            vision={search.vision}
            width={search.width}
          />
        </section>
      </Activity>
    </div>
  )
}
