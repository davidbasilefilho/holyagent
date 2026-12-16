/** @jsxImportSource react */
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { Activity, useState } from "react"

import { Workbench } from "../components/evaluate/workbench.tsx"
import type { Draft, Place } from "../components/evaluate/workbench.tsx"
import { OriginLink } from "../components/origin-link.tsx"
import { Block } from "../components/skeleton.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { oneOf, oneOfNumber } from "../lib/search.ts"
import { CONDITIONS, VISIONS } from "../shared/benchmark.ts"
import { CRITERION_IDS } from "../shared/rubric.ts"

/**
 * The evaluator workbench of one round; the search names the condition, vision and criterion in
 * view.
 */
export const Route = createFileRoute("/evaluate/$round")({
  validateSearch: (search: Record<string, unknown>) => ({
    condition: oneOf(search.condition, CONDITIONS, "baseline"),
    vision: oneOfNumber(search.vision, VISIONS, 1),
    criterion: oneOf<string>(search.criterion, CRITERION_IDS, "design-system"),
  }),
  component: EvaluatePage,
})

function EvaluatePage() {
  const { round: id } = Route.useParams()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { rounds, ready } = useBenchmark()
  const round = rounds.find((row) => row.id === id)
  const [draft, setDraft] = useState<Draft>({ width: 1280, region: undefined, about: undefined })

  const place: Place = search
  const onPlace = (next: Partial<Place>) => {
    // A region and a reply belong to the vision and criterion they were made on.
    setDraft((current) => ({ ...current, region: undefined, about: undefined }))
    void navigate({ search: (previous) => ({ ...previous, ...next }), replace: true })
  }
  const onDraft = (next: Partial<Draft>) => setDraft((current) => ({ ...current, ...next }))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Evaluate {id}</h1>
        <p className="max-w-prose text-ink-2">
          Score one criterion at a time with up to five stars, and attach a note to the element on
          the capture or to a point the judge made.{" "}
          <OriginLink
            to="/rounds/$round"
            params={{ round: id }}
            className="font-medium text-ink underline underline-offset-4">
            Read the round
          </OriginLink>
        </p>
      </div>
      <Activity mode={ready ? "hidden" : "visible"}>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_26rem]">
          <Block className="h-96" />
          <Block className="h-96" />
        </div>
      </Activity>
      <Activity mode={ready && round === undefined ? "visible" : "hidden"}>
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-ink-2">
          There is no round called {id}, so there is nothing to evaluate.
        </p>
      </Activity>
      <Activity mode={round === undefined ? "hidden" : "visible"}>
        <Workbench round={id} place={place} draft={draft} onPlace={onPlace} onDraft={onDraft} />
      </Activity>
    </div>
  )
}
