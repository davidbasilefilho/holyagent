/** @jsxImportSource react */
import { IconArrowsSort, IconSortAscending, IconSortDescending } from "@tabler/icons-react"
import { createFileRoute } from "@tanstack/react-router"
import {
  createSortedRowModel,
  FlexRender,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
import type { ColumnDef } from "@tanstack/react-table"
import { Activity } from "react"

import { OriginLink } from "../components/origin-link.tsx"
import { Block } from "../components/skeleton.tsx"
import { ScoreMeter, VerdictBadge } from "../components/status.tsx"
import { useBenchmark } from "../db/hooks.ts"
import { formatWhen } from "../lib/format.ts"
import { CONDITIONS } from "../shared/benchmark.ts"
import type { Condition } from "../shared/benchmark.ts"
import type { RoundRow } from "../shared/data.ts"

/** The rounds list: every recorded round with its verdict, judge scores and gate summary. */
export const Route = createFileRoute("/")({ component: RoundsPage })

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic },
})

/** A condition's score and gate count in one cell, so a phone keeps both without a column per fact. */
function ConditionCell({
  round,
  condition,
}: {
  readonly round: RoundRow
  readonly condition: Condition
}) {
  const gates = round.gates[condition]
  return (
    <div className="flex flex-col gap-2">
      <ScoreMeter
        score={round.scores[condition]}
        condition={condition}
        label={`${condition} score of ${round.id}`}
      />
      <span className="text-xs text-ink-2">
        {gates === null ? "no gate record" : `${gates.passed} of ${gates.total} gates passed`}
      </span>
    </div>
  )
}

const columns: Array<ColumnDef<typeof features, RoundRow>> = [
  {
    id: "round",
    header: "Round",
    accessorFn: (round) => round.id,
    sortFn: "alphanumeric",
    cell: ({ row }) => (
      <div className="flex flex-col gap-1.5">
        <OriginLink
          to="/rounds/$round"
          params={{ round: row.original.id }}
          className="text-base font-semibold underline-offset-4 hover:underline">
          {row.original.id}
        </OriginLink>
        <span className="md:hidden">
          <VerdictBadge verdict={row.original.verdict} />
        </span>
      </div>
    ),
  },
  {
    id: "verdict",
    header: "Verdict",
    accessorFn: (round) => round.verdict,
    sortFn: "alphanumeric",
    cell: ({ row }) => (
      <div className="flex flex-col gap-1">
        <VerdictBadge verdict={row.original.verdict} />
        <span className="text-xs text-ink-2">
          {row.original.judge === null
            ? "no judge"
            : `${row.original.judge.kind}: ${row.original.judge.id}`}
        </span>
      </div>
    ),
  },
  ...CONDITIONS.map((condition): ColumnDef<typeof features, RoundRow> => ({
    id: condition,
    header: condition === "baseline" ? "Baseline" : "HolyAgent",
    accessorFn: (round) => round.scores[condition] ?? -1,
    sortFn: "basic",
    cell: ({ row }) => <ConditionCell round={row.original} condition={condition} />,
  })),
  {
    id: "started",
    header: "Started",
    accessorFn: (round) => round.startedAt,
    sortFn: "alphanumeric",
    cell: ({ row }) => (
      <span className="text-sm text-ink-2">{formatWhen(row.original.startedAt)}</span>
    ),
  },
]

/** Columns a phone drops: its verdict sits under the round name and the start is on the round page. */
const HIDDEN_BELOW_MD = new Set(["verdict", "started"])

const SORT_WORDS = { asc: "ascending", desc: "descending", none: "none" } as const

const cellClass = (id: string, base: string): string =>
  HIDDEN_BELOW_MD.has(id) ? `hidden md:table-cell ${base}` : base

function SortIcon({ sorted }: { readonly sorted: false | "asc" | "desc" }) {
  const Icon = { asc: IconSortAscending, desc: IconSortDescending }[sorted || "asc"]
  return sorted === false ? (
    <IconArrowsSort aria-hidden size={16} />
  ) : (
    <Icon aria-hidden size={16} />
  )
}

function RoundsTable({ rounds }: { readonly rounds: ReadonlyArray<RoundRow> }) {
  const table = useTable({
    features,
    columns,
    data: rounds as Array<RoundRow>,
    initialState: { sorting: [{ id: "started", desc: true }] },
  })
  return (
    <div
      role="region"
      aria-label="Rounds"
      tabIndex={0}
      className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full border-collapse text-left">
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id} className="border-b border-line">
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted()
                return (
                  <th
                    key={header.id}
                    scope="col"
                    aria-sort={SORT_WORDS[sorted === false ? "none" : sorted]}
                    className={cellClass(header.column.id, "px-4 py-1")}>
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
                      <FlexRender header={header} />
                      <SortIcon sorted={sorted} />
                    </button>
                  </th>
                )
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id} className="border-b border-line last:border-b-0 hover:bg-surface-2">
              {row.getAllCells().map((cell) => (
                <td key={cell.id} className={cellClass(cell.column.id, "px-4 py-4 align-top")}>
                  <FlexRender cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function RoundsPage() {
  const { rounds, ready } = useBenchmark()
  const valid = rounds.filter((round) => round.invalid === null).length
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Rounds</h1>
        <p className="max-w-prose text-ink-2">
          Each round builds the same five visions with and without HolyAgent. A judge scores every
          vision on 15 criteria from 0 to 1000, and the gates check what a build can prove.
        </p>
        <p role="status" className="min-h-6 text-sm text-ink-2">
          {ready ? `${rounds.length} recorded, ${valid} valid.` : ""}
        </p>
      </div>
      <Activity mode={ready && rounds.length > 0 ? "visible" : "hidden"}>
        <RoundsTable rounds={rounds} />
      </Activity>
      <Activity mode={ready && rounds.length === 0 ? "visible" : "hidden"}>
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-ink-2">
          No round is recorded yet. A round appears here once its folder is committed under
          benchmark/rounds.
        </p>
      </Activity>
      <Activity mode={ready ? "hidden" : "visible"}>
        <div className="flex flex-col gap-3">
          <Block className="h-24" />
          <Block className="h-24" />
        </div>
      </Activity>
    </div>
  )
}
