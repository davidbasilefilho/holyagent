/** @jsxImportSource react */
import { Checkbox } from "@base-ui/react/checkbox"
import { IconCheck, IconSortAscending, IconSortDescending } from "@tabler/icons-react"
import { useState } from "react"

import { cn } from "../lib/cn.ts"
import { formatWhen } from "../lib/format.ts"
import { listed } from "../lib/rounds.ts"
import { CONDITION_LABELS } from "../shared/benchmark.ts"
import type { RoundRow } from "../shared/data.ts"
import { isDeprecated } from "../shared/deprecated.ts"
import { EvaluateLink } from "./evaluate/start.tsx"
import { OriginLink } from "./origin-link.tsx"
import {
  DeprecatedBadge,
  DuelCell,
  GateMark,
  gatesStatus,
  SHOWN_CONDITIONS,
  VerdictBadge,
  verdictReason,
} from "./outcome.tsx"
import { Provenance } from "./provenance.tsx"
import { STRETCH, Table, TableHead, Td, Th, Tr } from "./ui/table.tsx"

/**
 * The box that picks a round for a comparison. Its target is the whole row, so a click on the row
 * ticks it wherever it lands, except on the round's name and its evaluation, which are links above
 * it.
 */
export function RoundBox({
  round,
  picked,
  onChange,
}: {
  readonly round: string
  readonly picked: boolean
  readonly onChange: (picked: boolean) => void
}) {
  return (
    <Checkbox.Root
      checked={picked}
      onCheckedChange={onChange}
      aria-label={`Pick ${round} to compare`}
      data-stretch=""
      className={cn("group flex cursor-pointer items-center justify-center", STRETCH)}>
      <span className="press flex size-5 max-sm:absolute max-sm:top-4 max-sm:right-4 items-center justify-center rounded-[5px] border border-line-strong bg-surface group-hover:border-ink-3 group-data-[checked]:border-accent group-data-[checked]:bg-accent">
        <Checkbox.Indicator
          keepMounted
          className="text-accent-ink transition-[opacity,transform] duration-[var(--dur-1)] data-[unchecked]:scale-50 data-[unchecked]:opacity-0">
          <IconCheck aria-hidden size={14} stroke={3} />
        </Checkbox.Indicator>
      </span>
    </Checkbox.Root>
  )
}

/**
 * The round's name where the row picks it: a link of its own above the row's target, underlined so
 * it reads as the way in, with room around the words for a pointer and more for a finger.
 */
const NAME_LINK =
  "relative z-[1] -mx-1.5 -my-1 self-start rounded-md px-1.5 py-1 underline decoration-line-strong underline-offset-4 hover:decoration-accent active:bg-ink/10 max-sm:-my-2.5 max-sm:py-2.5"

/**
 * The rounds as one table: each round's both conditions side by side, its verdict with the reason,
 * and its gates. A row opens the round, and its own control opens the round's evaluation. With
 * `selectable`, a click on the row picks the round for a comparison and the round's name opens it.
 * Deprecated rounds are labelled and listed after the current ones.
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
  const ordered = listed(rounds, newestFirst)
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
        <Th align="end">
          <span className="sr-only">Evaluate</span>
        </Th>
      </TableHead>
      <tbody>
        {ordered.map((round) => {
          const picked = selected.includes(round.id)
          return (
            <Tr key={round.id} interactive selected={picked}>
              <Td className={cn("w-12 max-sm:contents", !selectable && "hidden")}>
                <RoundBox
                  round={round.id}
                  picked={picked}
                  onChange={(on) => onToggle?.(round.id, on)}
                />
              </Td>
              <Td lead={!selectable} className={cn(selectable && "max-sm:basis-full max-sm:pr-10")}>
                <div className="flex flex-col gap-1">
                  <OriginLink
                    to="/rounds/$round"
                    params={{ round: round.id }}
                    data-stretch={selectable ? undefined : ""}
                    className={cn(
                      "t-body font-semibold whitespace-nowrap",
                      selectable ? NAME_LINK : STRETCH,
                    )}>
                    {round.id}
                  </OriginLink>
                  <span className="t-label font-normal t-num">{formatWhen(round.startedAt)}</span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    <DeprecatedBadge className={cn("mt-1", !isDeprecated(round.id) && "hidden")} />
                    <VerdictBadge verdict={round.verdict} className="mt-1 md:hidden" />
                  </span>
                </div>
              </Td>
              <Td className="w-[34%] max-sm:basis-full">
                <DuelCell round={round} />
              </Td>
              <Td className="max-md:hidden">
                <div className="flex flex-col items-start gap-1.5">
                  <VerdictBadge verdict={round.verdict} />
                  <span className="max-w-[30ch] t-label font-normal">{verdictReason(round)}</span>
                  <Provenance round={round} className="max-w-[30ch]" />
                </div>
              </Td>
              <Td className="max-lg:hidden">
                <dl className="grid grid-cols-[auto_auto] items-center justify-start gap-x-3 gap-y-1 t-num text-[0.875rem]">
                  {SHOWN_CONDITIONS.map((condition) => (
                    <div key={condition} className="contents">
                      <dt className="text-ink-2">{CONDITION_LABELS[condition]}</dt>
                      <dd className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <GateMark compact status={gatesStatus(round.gates[condition])} />
                        {round.gates[condition]?.passed ?? 0} of{" "}
                        {round.gates[condition]?.total ?? 6}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Td>
              <Td align="end" className="relative z-[1] max-sm:basis-full">
                <EvaluateLink round={round.id} size="sm" />
              </Td>
            </Tr>
          )
        })}
      </tbody>
    </Table>
  )
}
