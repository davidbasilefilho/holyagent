/** @jsxImportSource react */
import { IconArrowRight, IconDownload } from "@tabler/icons-react"

import { cn } from "../../lib/cn.ts"
import { CONDITION_LABELS, VISION_COUNT } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import { HUMAN_GROUP_IDS } from "../../shared/groups.ts"
import { ConditionMark } from "../outcome.tsx"
import { buttonClass } from "../ui/button.tsx"
import { LayerClose, Sheet } from "../ui/modal.tsx"
import { EVALUATE_ORDER } from "./model.ts"
import type { VisionEntry } from "./model.ts"

const PER_CONDITION = VISION_COUNT * HUMAN_GROUP_IDS.length

/** A ring that fills with the share of groups scored, for the toolbar's progress button. */
export function ProgressRing({ share }: { readonly share: number }) {
  const length = 2 * Math.PI * 7
  return (
    <svg aria-hidden viewBox="0 0 18 18" className="size-[18px] -rotate-90">
      <circle cx="9" cy="9" r="7" fill="none" strokeWidth="2.5" className="stroke-ink/12" />
      <circle
        cx="9"
        cy="9"
        r="7"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - share)}
        className="stroke-accent transition-[stroke-dashoffset] duration-[var(--dur-4)] ease-[var(--ease-out)]"
      />
    </svg>
  )
}

/**
 * How far the evaluation of the round is: the groups scored per condition, the next vision to
 * evaluate, and the evaluation as the benchmark's file once there is one. The toolbar shows only a
 * ring and a fixed label, so the counts live in one place, the sheet, and the toolbar never
 * shifts.
 */
export function ProgressSheet({
  round,
  entries,
  next,
  onGo,
  className,
}: {
  readonly round: string
  readonly entries: ReadonlyArray<VisionEntry>
  readonly next: VisionEntry | undefined
  readonly onGo: (condition: Condition, vision: number) => void
  /** Classes of the button that opens the sheet. */
  readonly className?: string
}) {
  const scored = (condition: Condition) =>
    entries
      .filter((entry) => entry.condition === condition)
      .reduce((sum, entry) => sum + entry.progress.scored.size, 0)
  const total = EVALUATE_ORDER.reduce((sum, condition) => sum + scored(condition), 0)
  const all = PER_CONDITION * EVALUATE_ORDER.length

  return (
    <Sheet
      title="Progress"
      trigger={
        <button
          type="button"
          aria-label={`Progress, ${total} of ${all} groups scored`}
          className={cn(
            "press inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 max-sm:px-2 text-[0.875rem] font-semibold text-ink hover:bg-ink/6 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:bg-ink/10",
            className,
          )}>
          <ProgressRing share={total / all} />
          <span className="max-lg:sr-only">Progress</span>
        </button>
      }>
      <div className="flex flex-col gap-8 p-5">
        <ul className="flex flex-col gap-5">
          {EVALUATE_ORDER.map((condition) => {
            const count = scored(condition)
            return (
              <li key={condition} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="inline-flex items-center gap-2 t-body font-semibold">
                    <ConditionMark condition={condition} />
                    {CONDITION_LABELS[condition]}
                  </span>
                  <span className="t-num t-body">
                    <span className="font-semibold">{count}</span>
                    <span className="text-ink-3"> of {PER_CONDITION}</span>
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-ink/8">
                  <div
                    className="h-full origin-left rounded-full bg-accent transition-transform duration-[var(--dur-4)] ease-[var(--ease-out)]"
                    style={{ transform: `scaleX(${count / PER_CONDITION})` }}
                  />
                </div>
              </li>
            )
          })}
        </ul>

        <div className="flex flex-col gap-2">
          <h3 className="t-label">Next</h3>
          <NextVision next={next} onGo={onGo} />
        </div>

        <a
          href={`/api/export/${round}`}
          download={`${round}-human-scores.json`}
          aria-disabled={total === 0}
          className={cn(
            buttonClass("quiet", "md"),
            "self-start",
            total === 0 && "pointer-events-none opacity-50",
          )}>
          <IconDownload aria-hidden size={18} />
          Download the evaluation
        </a>
      </div>
    </Sheet>
  )
}

/** The next vision to evaluate as one row to press, or a line saying every vision is done. */
function NextVision({
  next,
  onGo,
}: {
  readonly next: VisionEntry | undefined
  readonly onGo: (condition: Condition, vision: number) => void
}) {
  return (
    <>
      <p className={cn("t-body text-ink-2", next !== undefined && "hidden")}>
        Every vision of both builds is evaluated.
      </p>
      <LayerClose
        render={
          <button
            type="button"
            onClick={() => {
              if (next !== undefined) onGo(next.condition, next.vision)
            }}
            className={cn(
              "press flex w-full cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left shadow-quiet hover:border-line-strong hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none active:bg-surface-3",
              next === undefined && "hidden",
            )}
          />
        }>
        <ConditionMark condition={next?.condition ?? "holyagent"} />
        <span className="min-w-0 flex-1 t-body font-semibold">
          {CONDITION_LABELS[next?.condition ?? "holyagent"]}, vision {next?.vision}
        </span>
        <IconArrowRight aria-hidden size={18} className="text-ink-2" />
      </LayerClose>
    </>
  )
}
