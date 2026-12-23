/** @jsxImportSource react */
import { IconChevronRight } from "@tabler/icons-react"

import { useHuman, useSession } from "../../db/hooks.ts"
import { cn } from "../../lib/cn.ts"
import { formatWhen } from "../../lib/format.ts"
import { listed } from "../../lib/rounds.ts"
import type { RoundRow } from "../../shared/data.ts"
import { isDeprecated } from "../../shared/deprecated.ts"
import { OriginLink } from "../origin-link.tsx"
import { DeprecatedBadge } from "../outcome.tsx"
import { STRETCH, Table, TableHead, Td, Th, Tr } from "../ui/table.tsx"
import { groupsScored, resumeAt, visionEntries } from "./model.ts"
import { ProgressRing } from "./progress.tsx"
import { resumeLabel } from "./start.tsx"

/**
 * The rounds to choose from before evaluating, the current ones first and newest first. A whole row
 * opens its round where the evaluator stopped, and shows how much of it they have scored; anyone
 * who cannot evaluate has no progress to see.
 */
export function RoundChooser({ rounds }: { readonly rounds: ReadonlyArray<RoundRow> }) {
  const session = useSession()
  const human = useHuman()
  const evaluator = session.canEvaluate ? (session.user?.githubId ?? undefined) : undefined
  return (
    <Table label="Rounds to evaluate">
      <TableHead>
        <Th>Round</Th>
        <Th className={cn(evaluator === undefined && "hidden")}>Your progress</Th>
        <Th align="end">
          <span className="sr-only">Evaluate</span>
        </Th>
      </TableHead>
      <tbody>
        {listed(rounds, true).map((round) => {
          const entries = visionEntries(human.scores, human.statuses, evaluator ?? "", round.id)
          const { scored, total } = groupsScored(entries)
          const resume = resumeAt(entries)
          const label = resumeLabel(resume)
          return (
            <Tr key={round.id} interactive>
              <Td lead>
                <div className="flex flex-col items-start gap-1">
                  <OriginLink
                    to="/evaluate/$round"
                    params={{ round: round.id }}
                    search={{ vision: resume.vision }}
                    aria-label={`${round.id}, ${label}`}
                    data-stretch=""
                    className={cn("t-body font-semibold whitespace-nowrap", STRETCH)}>
                    {round.id}
                  </OriginLink>
                  <span className="t-label font-normal t-num">{formatWhen(round.startedAt)}</span>
                  <DeprecatedBadge className={cn("mt-1", !isDeprecated(round.id) && "hidden")} />
                </div>
              </Td>
              <Td className={cn(evaluator === undefined && "hidden")}>
                <span className="flex items-center gap-2 t-num text-[0.875rem] whitespace-nowrap">
                  <ProgressRing share={scored / total} />
                  {scored === 0 ? "Not started" : `${scored} of ${total} groups`}
                </span>
              </Td>
              <Td className="max-sm:ml-auto">
                <span
                  aria-hidden
                  className="flex items-center justify-end gap-1 text-[0.875rem] font-semibold whitespace-nowrap">
                  {label}
                  <IconChevronRight size={16} className="text-ink-3" />
                </span>
              </Td>
            </Tr>
          )
        })}
      </tbody>
    </Table>
  )
}
