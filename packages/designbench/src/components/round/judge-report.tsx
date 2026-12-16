/** @jsxImportSource react */
import { IconPencil } from "@tabler/icons-react"
import { Activity } from "react"

import { criterionLabel } from "../../lib/rubric.ts"
import { CONDITION_LABELS, CONDITIONS, VISIONS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { JudgeNoteRow, JudgeScoreRow, RunRow } from "../../shared/data.ts"
import { CRITERION_IDS } from "../../shared/rubric.ts"
import { OriginLink } from "../origin-link.tsx"
import { ScoreMeter } from "../status.tsx"
import { Select } from "../ui/select.tsx"

/** The picks that decide which vision's report is shown. */
export interface ReportPick {
  readonly condition: Condition
  readonly vision: number
}

/**
 * The judge's structured report for one vision of one run: a score and a line of evidence per
 * criterion, then ranked defects.
 */
export function JudgeReport({
  round,
  run,
  scores,
  notes,
  pick,
  onPick,
}: {
  readonly round: string
  readonly run: RunRow | undefined
  readonly scores: ReadonlyArray<JudgeScoreRow>
  readonly notes: ReadonlyArray<JudgeNoteRow>
  readonly pick: ReportPick
  readonly onPick: (next: ReportPick) => void
}) {
  const mine = scores
    .filter((row) => row.condition === pick.condition && row.vision === pick.vision)
    .toSorted(
      (a, b) =>
        CRITERION_IDS.indexOf(a.criterion as (typeof CRITERION_IDS)[number]) -
        CRITERION_IDS.indexOf(b.criterion as (typeof CRITERION_IDS)[number]),
    )
  const critique = notes
    .filter((row) => row.condition === pick.condition && row.vision === pick.vision)
    .toSorted((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
  const judge = mine[0]?.evaluator ?? null
  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-xl">
        <Select
          label="Condition"
          value={pick.condition}
          onValueChange={(value) => {
            const condition = CONDITIONS.find((candidate) => candidate === value)
            if (condition !== undefined) onPick({ ...pick, condition })
          }}
          choices={CONDITIONS.map((condition) => ({
            value: condition,
            label: CONDITION_LABELS[condition],
          }))}
        />
        <Select
          label="Vision"
          value={String(pick.vision)}
          onValueChange={(value) => onPick({ ...pick, vision: Number(value) })}
          choices={VISIONS.map((vision) => ({
            value: String(vision),
            label: `Vision ${vision}${run?.visionMeans?.[vision - 1] === undefined ? "" : `, ${run.visionMeans[vision - 1]}`}`,
          }))}
        />
      </div>

      <Activity mode={mine.length === 0 ? "visible" : "hidden"}>
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-ink-2">
          The judge did not score this vision, so there is no report to read.
        </p>
      </Activity>

      <Activity mode={mine.length > 0 ? "visible" : "hidden"}>
        <section aria-labelledby="scores" className="flex flex-col gap-3">
          <h2 id="scores" className="text-lg font-semibold">
            Scores and evidence
          </h2>
          <p className="text-sm text-ink-2">Scored by {judge}.</p>
          <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
            {mine.map((row) => (
              <li
                key={row.id}
                className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-[12rem_9rem_1fr] md:gap-6">
                <span className="text-sm font-medium">{criterionLabel(row.criterion)}</span>
                <ScoreMeter
                  score={row.score}
                  condition={pick.condition}
                  label={`${criterionLabel(row.criterion)} score`}
                />
                <p className="text-sm text-ink-2">{row.note}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="critique" className="mt-8 flex flex-col gap-3">
          <h2 id="critique" className="text-lg font-semibold">
            Critique, ranked
          </h2>
          <Activity mode={critique.length === 0 ? "visible" : "hidden"}>
            <p className="text-sm text-ink-2">The judge named no defect for this vision.</p>
          </Activity>
          <ol className="flex flex-col gap-3">
            {critique.map((note) => (
              <li
                key={note.id}
                className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <h3 className="min-w-0 text-base font-semibold">{note.element}</h3>
                  <span className="text-sm text-ink-2">
                    {criterionLabel(note.criterion)}
                    {note.widths === null ? "" : `, at ${note.widths.join(" and ")} px`}
                    {note.optional ? ", optional" : ""}
                  </span>
                </div>
                <p className="text-sm">{note.note}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
                  <span>{note.rank === null ? "unranked" : `Rank ${note.rank}`}</span>
                  <Activity mode={note.pattern === null ? "hidden" : "visible"}>
                    <span>Pattern: {note.pattern}</span>
                  </Activity>
                  <OriginLink
                    to="/evaluate/$round"
                    params={{ round }}
                    search={{
                      condition: pick.condition,
                      vision: pick.vision,
                      criterion: note.criterion,
                    }}
                    className="ml-auto inline-flex min-h-11 items-center gap-1.5 font-medium text-ink underline-offset-4 hover:underline">
                    <IconPencil aria-hidden size={16} />
                    Respond to this point
                  </OriginLink>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </Activity>
    </div>
  )
}
