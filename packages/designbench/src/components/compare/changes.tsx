/** @jsxImportSource react */
import { IconArrowDownRight, IconArrowUpRight, IconMinus } from "@tabler/icons-react"
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"
import { formatDelta, formatScore, shortCommit } from "../../lib/format.ts"
import { criterionLabel } from "../../lib/rubric.ts"
import { GATE_LABELS, GATES } from "../../shared/benchmark.ts"
import type { RunRow } from "../../shared/data.ts"
import { CRITERION_IDS, MAX_SCORE } from "../../shared/rubric.ts"
import { GateMark } from "../status.tsx"

/** How a number moved, as an arrow, a sign and a word, so color is never the only sign. */
export function Change({
  delta,
  unit = "",
}: {
  readonly delta: number | null
  readonly unit?: string
}) {
  if (delta === null) return <span className="text-sm text-ink-2">not comparable</span>
  const [Icon, tone, word] =
    delta > 0
      ? ([IconArrowUpRight, "text-pass", "up"] as const)
      : delta < 0
        ? ([IconArrowDownRight, "text-fail", "down"] as const)
        : ([IconMinus, "text-skip", "unchanged"] as const)
  return (
    <span className={cn("inline-flex items-center gap-1 text-sm font-semibold tabular-nums", tone)}>
      <Icon aria-hidden size={16} />
      <span className="sr-only">{word} </span>
      {formatDelta(delta)}
      {unit}
    </span>
  )
}

const difference = (
  before: number | null | undefined,
  after: number | null | undefined,
): number | null =>
  before === null || before === undefined || after === null || after === undefined
    ? null
    : after - before

/** One figure of the summary: what it measures, the two values and how it moved. */
function Figure({
  label,
  before,
  after,
  delta,
}: {
  readonly label: string
  readonly before: ReactNode
  readonly after: ReactNode
  readonly delta: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-lg font-semibold tabular-nums">
          {before} <span className="font-normal text-ink-2">to</span> {after}
        </span>
        {delta}
      </dd>
    </div>
  )
}

/** The run mean, the gates passed and the HolyAgent version, before and after. */
export function ChangeSummary({
  before,
  after,
}: {
  readonly before: RunRow | undefined
  readonly after: RunRow | undefined
}) {
  const version = (run: RunRow | undefined): string =>
    run === undefined
      ? "none"
      : run.holyagent === "none"
        ? "not installed"
        : `${run.holyagent.version} (${shortCommit(run.holyagent.commit)})`
  return (
    <dl className="grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-3">
      <Figure
        label="Judge run mean"
        before={formatScore(before?.judgeMean)}
        after={formatScore(after?.judgeMean)}
        delta={<Change delta={difference(before?.judgeMean, after?.judgeMean)} />}
      />
      <Figure
        label="Gates passed of 6"
        before={before?.gatesPassed ?? "none"}
        after={after?.gatesPassed ?? "none"}
        delta={<Change delta={difference(before?.gatesPassed, after?.gatesPassed)} />}
      />
      <Figure label="HolyAgent" before={version(before)} after={version(after)} delta={null} />
    </dl>
  )
}

/** The 15 criterion means of two runs with the change of each, as numbers and a bar from the middle. */
export function CriterionChanges({
  before,
  after,
}: {
  readonly before: RunRow | undefined
  readonly after: RunRow | undefined
}) {
  return (
    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
      {CRITERION_IDS.map((id) => {
        const was = before?.criterionMeans?.[id] ?? null
        const now = after?.criterionMeans?.[id] ?? null
        const delta = difference(was, now)
        const share = delta === null ? 0 : Math.min(1, Math.abs(delta) / MAX_SCORE) * 50
        return (
          <li
            key={id}
            className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[12rem_8rem_1fr_6rem]">
            <span className="text-sm font-medium">{criterionLabel(id)}</span>
            <span className="text-right text-sm tabular-nums text-ink-2 md:text-left">
              {formatScore(was)} to {formatScore(now)}
            </span>
            <div
              aria-hidden
              className="relative col-span-2 h-2 rounded-full bg-surface-2 md:col-span-1">
              <div className="absolute inset-y-0 left-1/2 w-px bg-line" />
              <div
                className={cn(
                  "absolute inset-y-0 rounded-full",
                  delta !== null && delta < 0 ? "bg-fail" : "bg-pass",
                )}
                style={
                  delta === null
                    ? undefined
                    : delta >= 0
                      ? { left: "50%", width: `${share}%` }
                      : { right: "50%", width: `${share}%` }
                }
              />
            </div>
            <span className="hidden justify-self-end md:block">
              <Change delta={delta} />
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** Each gate before and after, with the word that says whether it was fixed, broke or stayed. */
export function GateChanges({
  before,
  after,
}: {
  readonly before: RunRow | undefined
  readonly after: RunRow | undefined
}) {
  return (
    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface">
      {GATES.map((gate) => {
        const was = before?.gates[gate].status
        const now = after?.gates[gate].status
        const word =
          was === undefined || now === undefined
            ? "not comparable"
            : was === now
              ? "same"
              : now === "pass"
                ? "fixed"
                : was === "pass"
                  ? "broke"
                  : "changed"
        return (
          <li
            key={gate}
            className="grid grid-cols-1 items-center gap-2 px-4 py-3 sm:grid-cols-[1fr_8rem_8rem_6rem] sm:gap-4">
            <span className="text-sm font-medium">{GATE_LABELS[gate]}</span>
            <GateMark status={was ?? "skipped"} />
            <GateMark status={now ?? "skipped"} />
            <span
              className={cn(
                "text-sm font-semibold",
                word === "broke" && "text-fail",
                word === "fixed" && "text-pass",
              )}>
              {word}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
