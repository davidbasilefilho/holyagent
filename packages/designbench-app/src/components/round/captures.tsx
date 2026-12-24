/** @jsxImportSource react */
import { IconDeviceDesktop, IconDeviceMobile, IconDeviceTablet } from "@tabler/icons-react"

import { frameOf, pictureOf } from "../../lib/captures.ts"
import { cn } from "../../lib/cn.ts"
import { WIDTHS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { RunRow } from "../../shared/data.ts"
import { isTerminal, sizeOf, typeInfo } from "../../shared/types.ts"
import type { TypeId } from "../../shared/types.ts"
import { ConditionName, SHOWN_CONDITIONS } from "../outcome.tsx"
import { SplitView } from "../split-view.tsx"
import { TerminalFrame, TerminalViewport } from "../terminal.tsx"
import { Segmented } from "../ui/segmented.tsx"

/** The device icon of a capture width. */
export const WIDTH_ICONS = {
  375: <IconDeviceMobile aria-hidden size={18} />,
  768: <IconDeviceTablet aria-hidden size={18} />,
  1280: <IconDeviceDesktop aria-hidden size={18} />,
} as const

/** The width choices of a web run, as icons named by their width. */
const WIDTH_CHOICES = WIDTHS.map((width) => ({
  value: String(width),
  label: `${width} px`,
  icon: WIDTH_ICONS[width],
}))

/**
 * The choice of a capture size for a type: a web run's widths as icons, a terminal run's sizes in
 * cells (`80x24`) as words, since three terminals have no device to draw.
 */
export function SizePicker({
  type,
  label,
  width,
  onWidth,
  className,
}: {
  readonly type: TypeId
  readonly label: string
  /** The width asked for; a width the type does not capture is shown as its default size. */
  readonly width: number | undefined
  readonly onWidth: (width: number) => void
  readonly className?: string
}) {
  return (
    <Segmented
      label={label}
      iconOnly={!isTerminal(type)}
      value={String(sizeOf(type, width).width)}
      onValueChange={(value) => onWidth(Number(value))}
      choices={
        isTerminal(type)
          ? typeInfo(type).sizes.map((size) => ({ value: String(size.width), label: size.label }))
          : WIDTH_CHOICES
      }
      className={className ?? ""}
    />
  )
}

/**
 * One vision of both builds in one frame, split by a line to drag, at the chosen size; then the
 * recording of each run's interaction. A web run's captures are pictures at a width; a terminal
 * run's are its frames, replayed cell for cell.
 */
export function RoundCaptures({
  type,
  runs,
  vision,
  width,
  onWidth,
}: {
  readonly type: TypeId
  readonly runs: Readonly<Record<Condition, RunRow | undefined>>
  readonly vision: number
  readonly width: number
  readonly onWidth: (width: number) => void
}) {
  const size = sizeOf(type, width)
  const terminal = isTerminal(type)
  const file = (condition: Condition) =>
    terminal
      ? frameOf(runs[condition], vision, size.width)
      : pictureOf(runs[condition], vision, size.width)
  const both = file("holyagent") !== undefined && file("baseline") !== undefined
  const pictureSide = (condition: Condition, built: string) => ({
    src: pictureOf(runs[condition], vision, size.width)?.url,
    alt: `Vision ${vision} ${built}, at ${size.label}`,
    label: <ConditionName condition={condition} />,
  })
  const frameSide = (condition: Condition, built: string) => ({
    ...pictureSide(condition, built),
    node: (
      <TerminalFrame
        url={frameOf(runs[condition], vision, size.width)?.url}
        cols={size.width}
        rows={size.height ?? 0}
        missing={`This run has no frame of vision ${vision} at ${size.label}.`}
      />
    ),
  })
  const side = terminal ? frameSide : pictureSide
  const split = (
    <SplitView
      scrolls={terminal}
      label={`Vision ${vision} at ${size.label}, HolyAgent against the baseline`}
      before={side("holyagent", "built with HolyAgent")}
      after={side("baseline", "built by the baseline")}
      className={cn("shadow-quiet ring-1 ring-line", terminal && "bg-black")}
    />
  )
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <p className="t-label">Drag the line to move between the builds</p>
          <SizePicker type={type} label="Capture size" width={width} onWidth={onWidth} />
        </div>
        <p className={cn("t-body text-ink-2", both && "hidden")}>
          One build has no capture of this vision at {size.label}.
        </p>
        {terminal ? (
          <TerminalViewport
            cols={size.width}
            label={`Vision ${vision} at ${size.label}: HolyAgent and the baseline, replayed`}>
            {split}
          </TerminalViewport>
        ) : (
          <div className="mx-auto w-full" style={{ maxWidth: `${size.width}px` }}>
            {split}
          </div>
        )}
      </div>
      <section aria-labelledby="recordings" className="flex flex-col gap-4">
        <h2 id="recordings" className="t-section">
          Recordings of the interaction
        </h2>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {SHOWN_CONDITIONS.map((condition) => {
            const video = runs[condition]?.video ?? null
            return (
              <figure key={condition} className="flex flex-col gap-2">
                <figcaption>
                  <ConditionName condition={condition} />
                </figcaption>
                <p className={cn("t-body text-ink-2", video !== null && "hidden")}>
                  This run has no recording.
                </p>
                <video
                  controls
                  preload="metadata"
                  src={video ?? undefined}
                  aria-label={`Recording of the ${condition} run`}
                  className={cn(
                    "w-full rounded-xl bg-black ring-1 ring-line",
                    video === null && "hidden",
                  )}
                />
              </figure>
            )
          })}
        </div>
      </section>
    </div>
  )
}
