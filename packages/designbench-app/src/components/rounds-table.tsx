/** @jsxImportSource react */
import { Checkbox } from "@base-ui/react/checkbox"
import { IconCheck, IconEye, IconSortAscending, IconSortDescending } from "@tabler/icons-react"
import { useState } from "react"
import type { MouseEvent } from "react"

import { cn } from "../lib/cn.ts"
import { formatWhen } from "../lib/format.ts"
import { listed, pickRound } from "../lib/rounds.ts"
import type { Picks } from "../lib/rounds.ts"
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
import { buttonClass } from "./ui/button.tsx"
import { STRETCH, Table, TableHead, Td, Th, Tr } from "./ui/table.tsx"

/** How a press on a row picks its round: alone, added to the others, or as the end of a range. */
interface Press {
  readonly add: boolean
  readonly range: boolean
}

/**
 * What a press means. Ctrl (Command on a Mac) and Shift pick as in a file manager. A finger and the
 * keyboard have no such key at hand, and a press on the box itself is on a box, so those three add
 * or drop the round and keep the others.
 */
const pressOf = (event: MouseEvent<HTMLElement>): Press => ({
  range: event.shiftKey,
  add:
    event.ctrlKey ||
    event.metaKey ||
    (!event.shiftKey &&
      (event.detail === 0 ||
        ("pointerType" in event.nativeEvent && event.nativeEvent.pointerType === "touch") ||
        (event.target instanceof Element && event.target.closest("[data-box]") !== null))),
})

/**
 * The box that shows whether a round is picked. The whole row is its target, so a press on the row
 * picks the round wherever it lands, except on the row's own links, which sit above it.
 */
export function RoundBox({
  round,
  picked,
  onPress,
}: {
  readonly round: string
  readonly picked: boolean
  readonly onPress: (press: Press) => void
}) {
  return (
    <Checkbox.Root
      checked={picked}
      onClick={(event) => onPress(pressOf(event))}
      aria-label={`Pick ${round} to compare`}
      data-stretch=""
      className={cn("group flex cursor-pointer items-center justify-center", STRETCH)}>
      <span
        data-box=""
        className="press relative z-[2] flex size-5 items-center justify-center rounded-[5px] border border-line-strong bg-surface group-hover:border-ink-3 group-data-[checked]:border-accent group-data-[checked]:bg-accent before:absolute before:-inset-3 before:content-['']">
        <Checkbox.Indicator
          keepMounted
          className="text-accent-ink transition-[opacity,transform] duration-[var(--dur-1)] data-[unchecked]:scale-50 data-[unchecked]:opacity-0">
          <IconCheck aria-hidden size={14} stroke={3} />
        </Checkbox.Indicator>
      </span>
    </Checkbox.Root>
  )
}

/** One round of the {@link RoundsTable}. */
function RoundLine({
  round,
  selectable,
  picked,
  onPress,
}: {
  readonly round: RoundRow
  readonly selectable: boolean
  readonly picked: boolean
  readonly onPress: (press: Press) => void
}) {
  return (
    <Tr interactive selected={picked} className={cn(selectable && "select-none")}>
      <Td className={cn("w-12 max-sm:w-auto", !selectable && "hidden")}>
        <RoundBox round={round.id} picked={picked} onPress={onPress} />
      </Td>
      <Td lead={!selectable} className={cn(selectable && "max-sm:flex-1")}>
        <div className="flex flex-col gap-1">
          <span className={cn("t-body font-semibold whitespace-nowrap", !selectable && "hidden")}>
            {round.id}
          </span>
          <OriginLink
            to="/rounds/$round"
            params={{ round: round.id }}
            data-stretch=""
            className={cn(
              "t-body font-semibold whitespace-nowrap",
              STRETCH,
              selectable && "hidden",
            )}>
            {round.id}
          </OriginLink>
          <span className="t-label font-normal whitespace-nowrap t-num">
            {formatWhen(round.startedAt)}
          </span>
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
        </div>
      </Td>
      <Td className="max-lg:hidden">
        <dl className="grid grid-cols-[auto_auto] items-center justify-start gap-x-3 gap-y-1 t-num text-[0.875rem]">
          {SHOWN_CONDITIONS.map((condition) => (
            <div key={condition} className="contents">
              <dt className="text-ink-2">{CONDITION_LABELS[condition]}</dt>
              <dd className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <GateMark compact status={gatesStatus(round.gates[condition])} />
                {round.gates[condition]?.passed ?? 0} of {round.gates[condition]?.total ?? 6}
              </dd>
            </div>
          ))}
        </dl>
      </Td>
      <Td align="end" className="relative z-[1] max-sm:basis-full">
        <span className="inline-flex items-center gap-2 max-sm:flex">
          <OriginLink
            to="/rounds/$round"
            params={{ round: round.id }}
            aria-label={`View round, ${round.id}`}
            className={cn(
              buttonClass("ghost", "sm"),
              "max-sm:h-11 max-sm:flex-1 max-sm:justify-center max-sm:border-line",
              !selectable && "hidden",
            )}>
            <IconEye aria-hidden size={16} />
            View round
          </OriginLink>
          <EvaluateLink
            round={round.id}
            size="sm"
            className="max-sm:h-11 max-sm:flex-1 max-sm:justify-center"
          />
        </span>
      </Td>
    </Tr>
  )
}

/**
 * The rounds as one table: each round's both conditions side by side, its verdict with the reason,
 * and its gates. A press on a row opens the round or, with `onPick`, picks it as a file manager
 * does, and then a link on the row opens it. Each row's button opens the evaluation where the
 * evaluator left off. Deprecated rounds are labelled and listed after the current ones.
 */
export function RoundsTable({
  rounds,
  picks,
  onPick,
}: {
  readonly rounds: ReadonlyArray<RoundRow>
  readonly picks?: Picks
  readonly onPick?: (picks: Picks) => void
}) {
  const selectable = onPick !== undefined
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
          <span className="sr-only">Actions</span>
        </Th>
      </TableHead>
      <tbody>
        {ordered.map((round) => (
          <RoundLine
            key={round.id}
            round={round}
            selectable={selectable}
            picked={picks?.picked.includes(round.id) ?? false}
            onPress={(press) =>
              onPick?.(
                pickRound(
                  picks ?? { picked: [] },
                  round.id,
                  ordered.map(({ id }) => id),
                  press,
                ),
              )
            }
          />
        ))}
      </tbody>
    </Table>
  )
}
