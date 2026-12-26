/** @jsxImportSource react */
import { IconPencil } from "@tabler/icons-react"

import { cn } from "../../lib/cn.ts"
import { scoreLabel } from "../../lib/rubric.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { JudgeNoteRow, JudgeScoreRow } from "../../shared/data.ts"
import { GROUP_IDS, groupOf } from "../../shared/groups.ts"
import { CRITERION_IDS } from "../../shared/rubric.ts"
import type { TypeId } from "../../shared/types.ts"
import { OriginLink } from "../origin-link.tsx"
import { ConditionName, SHOWN_CONDITIONS } from "../outcome.tsx"
import { Card } from "../ui/card.tsx"
import { Table, TableHead, Td, Th, Tr } from "../ui/table.tsx"

/** The search that opens the group a criterion belongs to, or none for a criterion without one. */
const answerGroup = (criterion: string): { readonly group?: string } => {
  const group = groupOf(criterion)
  return group === undefined ? {} : { group }
}

/**
 * The judge's report on one vision of both builds: the score and line of evidence on every group
 * (or criterion, for a round judged before groups) side by side, then each build's defects in the
 * order the judge ranked them. The criteria are named as the round type's own rubric names them.
 */
export function JudgeReport({
  type,
  round,
  vision,
  scores,
  notes,
}: {
  readonly type: TypeId
  readonly round: string
  readonly vision: number
  readonly scores: ReadonlyArray<JudgeScoreRow>
  readonly notes: ReadonlyArray<JudgeNoteRow>
}) {
  const scoreOf = (condition: Condition, criterion: string) =>
    scores.find(
      (row) => row.condition === condition && row.vision === vision && row.criterion === criterion,
    )
  const critique = (condition: Condition) =>
    notes
      .filter((row) => row.condition === condition && row.vision === vision)
      .toSorted((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
  const scored = scores.some((row) => row.vision === vision)
  const byGroup = scores.some((row) => GROUP_IDS.some((id) => id === row.criterion))
  const rows: ReadonlyArray<string> = byGroup ? GROUP_IDS : CRITERION_IDS
  return (
    <div className="flex flex-col gap-12">
      <p className={cn("t-body text-ink-2", scored && "hidden")}>
        The judge did not score this vision.
      </p>
      <Table label={`Judge scores of vision ${vision}`} className={cn(!scored && "hidden")}>
        <TableHead>
          <Th className="w-44">{byGroup ? "Group" : "Criterion"}</Th>
          {SHOWN_CONDITIONS.map((condition) => (
            <Th key={condition}>
              <ConditionName condition={condition} className="text-ink" />
            </Th>
          ))}
        </TableHead>
        <tbody>
          {rows.map((criterion) => (
            <Tr key={criterion}>
              <Td className="align-top font-semibold">{scoreLabel(criterion, type)}</Td>
              {SHOWN_CONDITIONS.map((condition) => {
                const row = scoreOf(condition, criterion)
                return (
                  <Td key={condition} className="align-top">
                    <p className="t-body">
                      <span className="mr-2 t-num font-semibold">{row?.score ?? "none"}</span>
                      <span className="text-ink-2">{row?.note ?? ""}</span>
                    </p>
                  </Td>
                )
              })}
            </Tr>
          ))}
        </tbody>
      </Table>

      <section aria-labelledby="critique" className="flex flex-col gap-4">
        <h2 id="critique" className="t-section">
          Defects, as the judge ranked them
        </h2>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {SHOWN_CONDITIONS.map((condition) => {
            const points = critique(condition)
            return (
              <div key={condition} className="flex flex-col gap-3">
                <ConditionName condition={condition} />
                <p className={cn("t-body text-ink-2", points.length > 0 && "hidden")}>
                  No defect named for this vision.
                </p>
                <ol className="flex flex-col gap-3">
                  {points.map((note) => (
                    <Card as="li" key={note.id} className="flex flex-col gap-2 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="min-w-0 t-body font-semibold">
                          <span className="mr-2 t-num text-ink-3">{note.rank ?? "–"}</span>
                          {note.element}
                        </h3>
                        <span className="shrink-0 t-label font-normal">
                          {scoreLabel(note.criterion, type)}
                        </span>
                      </div>
                      <p className="t-body text-ink-2">{note.note}</p>
                      <OriginLink
                        to="/evaluate/$round"
                        params={{ round }}
                        search={{ vision, ...answerGroup(note.criterion) }}
                        className={cn(
                          "press -mx-1.5 inline-flex h-8 w-fit items-center gap-1.5 rounded-md px-1.5 text-[0.8125rem] font-semibold text-ink hover:bg-ink/6 active:bg-ink/10",
                          // Only HolyAgent's visions are evaluated; the baseline is opened beside them.
                          condition !== "holyagent" && "hidden",
                        )}>
                        <IconPencil aria-hidden size={16} />
                        Answer in Evaluate
                      </OriginLink>
                    </Card>
                  ))}
                </ol>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
