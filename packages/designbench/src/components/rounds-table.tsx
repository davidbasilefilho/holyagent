/** @jsxImportSource react */
import { IconSortAscending, IconSortDescending } from "@tabler/icons-react"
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

/** One round of the {@link RoundsTable}. */
function RoundLine({ round }: { readonly round: RoundRow }) {
  return (
    <Tr interactive>
      <Td lead>
        <div className="flex flex-col gap-1">
          <OriginLink
            to="/rounds/$round"
            params={{ round: round.id }}
            data-stretch=""
            className={cn("t-body font-semibold whitespace-nowrap", STRETCH)}>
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
                {round.gates[condition]?.passed ?? 0} of {round.gates[condition]?.total ?? 6}
              </dd>
            </div>
          ))}
        </dl>
      </Td>
      <Td align="end" className="relative z-[1] max-sm:basis-full">
        <EvaluateLink
          round={round.id}
          size="sm"
          className="max-sm:h-11 max-sm:w-full max-sm:justify-center"
        />
      </Td>
    </Tr>
  )
}

/**
 * The rounds as one table: each round's both conditions side by side, its verdict with the reason,
 * and its gates. A click on a row opens the round, and its button opens the evaluation where the
 * evaluator left off. Deprecated rounds are labelled and listed after the current ones.
 */
export function RoundsTable({ rounds }: { readonly rounds: ReadonlyArray<RoundRow> }) {
  const [newestFirst, setNewestFirst] = useState(true)
  const ordered = listed(rounds, newestFirst)
  const SortIcon = newestFirst ? IconSortDescending : IconSortAscending
  return (
    <Table label="Rounds">
      <TableHead>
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
        {ordered.map((round) => (
          <RoundLine key={round.id} round={round} />
        ))}
      </tbody>
    </Table>
  )
}
