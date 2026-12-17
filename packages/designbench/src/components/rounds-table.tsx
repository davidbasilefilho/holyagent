/** @jsxImportSource react */
import { Checkbox } from "@base-ui/react/checkbox"
import { IconCheck, IconSortAscending, IconSortDescending } from "@tabler/icons-react"
import { useState } from "react"

import { cn } from "../lib/cn.ts"
import { formatWhen } from "../lib/format.ts"
import { chronological } from "../lib/rounds.ts"
import type { RoundRow } from "../shared/data.ts"
import { OriginLink } from "./origin-link.tsx"
import { DuelCell, GateMark, VerdictBadge, verdictReason } from "./outcome.tsx"
import { STRETCH, Table, TableHead, Td, Th, Tr } from "./ui/table.tsx"

/**
 * The rounds as one table: each round's both conditions side by side, its verdict with the reason,
 * and its gates. A row opens the round. With `selectable`, each row also has a box to pick it for a
 * comparison.
 */
export function RoundsTable({
  rounds,
  selectable,
  selected = [],
  onToggle,
}: {
  readonly rounds: ReadonlyArray<RoundRow>
  readonly selectable: boolean
  readonly selected?: ReadonlyArray<string>
  readonly onToggle?: (id: string, on: boolean) => void
}) {
  const [newestFirst, setNewestFirst] = useState(true)
  const ordered = newestFirst ? chronological(rounds).toReversed() : chronological(rounds)
  const SortIcon = newestFirst ? IconSortDescending : IconSortAscending
  return (
    <Table label="Rounds">
      <TableHead>
        <Th className={cn("w-12", !selectable && "hidden")}>
          <span className="sr-only">Pick to compare</span>
        </Th>
        <Th sort={newestFirst ? "descending" : "ascending"}>
          <button
            type="button"
            onClick={() => setNewestFirst((current) => !current)}
            className="press -mx-1.5 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-1.5 hover:bg-ink/6 hover:text-ink active:bg-ink/10">
            Round
            <SortIcon aria-hidden size={16} />
            <span className="sr-only">{newestFirst ? ", newest first" : ", oldest first"}</span>
          </button>
        </Th>
        <Th>HolyAgent and baseline</Th>
        <Th className="max-md:hidden">Verdict</Th>
        <Th className="max-lg:hidden">Gates passed</Th>
      </TableHead>
      <tbody>
        {ordered.map((round) => {
          const picked = selected.includes(round.id)
          return (
            <Tr key={round.id} interactive selected={picked}>
              <Td className={cn("relative z-[1] w-12", !selectable && "hidden")}>
                <Checkbox.Root
                  checked={picked}
                  onCheckedChange={(on) => onToggle?.(round.id, on)}
                  aria-label={`Pick ${round.id} to compare`}
                  className="press flex size-5 cursor-pointer items-center justify-center rounded-[5px] border border-line-strong bg-surface hover:border-ink-3 data-[checked]:border-accent data-[checked]:bg-accent">
                  <Checkbox.Indicator
                    keepMounted
                    className="text-accent-ink transition-[opacity,transform] duration-[var(--dur-1)] data-[unchecked]:scale-50 data-[unchecked]:opacity-0">
                    <IconCheck aria-hidden size={14} stroke={3} />
                  </Checkbox.Indicator>
                </Checkbox.Root>
              </Td>
              <Td>
                <div className="flex flex-col gap-1">
                  <OriginLink
                    to="/rounds/$round"
                    params={{ round: round.id }}
                    data-stretch=""
                    className={cn("t-body font-semibold whitespace-nowrap", STRETCH)}>
                    {round.id}
                  </OriginLink>
                  <span className="t-label font-normal t-num">{formatWhen(round.startedAt)}</span>
                  <span className="md:hidden">
                    <VerdictBadge verdict={round.verdict} className="mt-1" />
                  </span>
                </div>
              </Td>
              <Td className="w-[34%]">
                <DuelCell round={round} />
              </Td>
              <Td className="max-md:hidden">
                <div className="flex flex-col items-start gap-1.5">
                  <VerdictBadge verdict={round.verdict} />
                  <span className="max-w-[30ch] t-label font-normal">{verdictReason(round)}</span>
                </div>
              </Td>
              <Td className="max-lg:hidden">
                <dl className="grid grid-cols-[auto_auto] items-center justify-start gap-x-3 gap-y-1 t-num text-[0.875rem]">
                  <dt className="text-ink-2">HolyAgent</dt>
                  <dd className="inline-flex items-center gap-1.5">
                    <GateMark
                      compact
                      status={
                        round.gates.holyagent?.passed === 6
                          ? "pass"
                          : round.gates.holyagent === null
                            ? "skipped"
                            : "fail"
                      }
                    />
                    {round.gates.holyagent?.passed ?? 0} of 6
                  </dd>
                  <dt className="text-ink-2">Baseline</dt>
                  <dd className="inline-flex items-center gap-1.5">
                    <GateMark
                      compact
                      status={
                        round.gates.baseline?.passed === 6
                          ? "pass"
                          : round.gates.baseline === null
                            ? "skipped"
                            : "fail"
                      }
                    />
                    {round.gates.baseline?.passed ?? 0} of 6
                  </dd>
                </dl>
              </Td>
            </Tr>
          )
        })}
      </tbody>
    </Table>
  )
}
