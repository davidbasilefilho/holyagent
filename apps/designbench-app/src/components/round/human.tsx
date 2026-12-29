/** @jsxImportSource react */
import { IconArrowDownRight, IconArrowUpRight, IconEqual } from "@tabler/icons-react"

import { cn } from "../../lib/cn.ts"
import { VISION_COUNT } from "../../shared/benchmark.ts"
import type { RunRow } from "../../shared/data.ts"
import { HUMAN_GROUPS, VERSUS } from "../../shared/groups.ts"
import type { Versus } from "../../shared/groups.ts"
import type { HumanEvaluation } from "../../shared/human.ts"
import { ScoreBar } from "../outcome.tsx"
import { Table, TableHead, Td, Th, Tr } from "../ui/table.tsx"

const MARK_LOOK: Readonly<
  Record<Versus, { readonly icon: typeof IconEqual; readonly tone: string; readonly word: string }>
> = {
  better: { icon: IconArrowUpRight, tone: "text-pass", word: "better" },
  equal: { icon: IconEqual, tone: "text-ink-2", word: "equal" },
  worse: { icon: IconArrowDownRight, tone: "text-fail", word: "worse" },
}

/**
 * How many visions the evaluator marked better than, equal to and worse than the baseline's: each
 * an icon and a count with its word, so a reader scans the three counts and color is never the only
 * sign. A count of none is quieter.
 */
export function MarkTally({
  marks,
  className,
}: {
  readonly marks: Readonly<Record<Versus, number>>
  readonly className?: string
}) {
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-4 gap-y-1", className)}>
      {[...VERSUS].reverse().map((mark) => {
        const { icon: Icon, tone, word } = MARK_LOOK[mark]
        return (
          <span
            key={mark}
            className={cn(
              "inline-flex items-center gap-1 t-num text-[0.875rem]",
              marks[mark] === 0 ? "text-ink-3" : "font-semibold",
            )}>
            <Icon aria-hidden size={16} className={marks[mark] === 0 ? "text-ink-3" : tone} />
            {marks[mark]}
            <span className="font-normal text-ink-2">{word}</span>
          </span>
        )
      })}
    </span>
  )
}

/** A mean and its bar, the cell both score columns use. */
function Score({ value }: { readonly value: number | null }) {
  return (
    <span className="grid grid-cols-[2.5rem_1fr] items-center gap-3">
      <span className="t-num">{value ?? "none"}</span>
      <ScoreBar score={value} condition="holyagent" />
    </span>
  )
}

/**
 * One human evaluator's scores of HolyAgent's visions: the run mean and the mean of each group a
 * person scores, each beside the judge's mean of the same group, and how the evaluator marked the
 * visions against the baseline's. The Brief is the judge's alone, so it is not here.
 */
export function HumanTable({
  evaluation,
  run,
}: {
  readonly evaluation: HumanEvaluation
  readonly run: RunRow | undefined
}) {
  const judged = HUMAN_GROUPS.map((group) => ({
    group,
    mean: run?.groupMeans?.[group.id] ?? null,
  }))
  // The judge's mean over the same groups, so that the two run means cover the same criteria.
  const judgeMean = judged.every((line) => line.mean !== null)
    ? Math.round(
        judged.reduce((sum, line) => sum + (line.mean ?? 0) * line.group.criteria.length, 0) /
          judged.reduce((sum, line) => sum + line.group.criteria.length, 0),
      )
    : null
  return (
    <Table label={`Scores of ${evaluation.name} against the judge's`}>
      <TableHead>
        <Th>Group</Th>
        <Th className="w-[24%]">Human</Th>
        <Th className="w-[24%]">Judge</Th>
        <Th>Human against the baseline</Th>
      </TableHead>
      <tbody>
        {evaluation.groups.map((line) => (
          <Tr key={line.id}>
            <Td lead className="font-semibold">
              {line.label}
              <span
                className={cn(
                  "ml-2 t-label font-normal t-num",
                  line.scored === VISION_COUNT && "hidden",
                )}>
                {line.scored} of {VISION_COUNT} visions
              </span>
            </Td>
            <Td label="Human" className="max-sm:flex-1">
              <Score value={line.mean} />
            </Td>
            <Td label="Judge" className="max-sm:flex-1">
              <Score value={judged.find((item) => item.group.id === line.id)?.mean ?? null} />
            </Td>
            <Td label="Human against the baseline" className="max-sm:basis-full">
              <MarkTally marks={line.marks} />
            </Td>
          </Tr>
        ))}
        <Tr>
          <Td lead className="font-semibold">
            Run mean
          </Td>
          <Td label="Human" className="font-semibold max-sm:flex-1">
            <Score value={evaluation.mean} />
          </Td>
          <Td label="Judge" className="font-semibold max-sm:flex-1">
            <Score value={judgeMean} />
          </Td>
          <Td label="Human against the baseline" className="max-sm:basis-full">
            <MarkTally marks={evaluation.marks} />
          </Td>
        </Tr>
      </tbody>
    </Table>
  )
}
