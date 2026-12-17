/** @jsxImportSource react */
import { IconDeviceDesktop, IconDeviceMobile, IconDeviceTablet } from "@tabler/icons-react"

import { cn } from "../../lib/cn.ts"
import { WIDTHS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { RunRow } from "../../shared/data.ts"
import { ConditionName, SHOWN_CONDITIONS } from "../outcome.tsx"
import { SplitView } from "../split-view.tsx"
import { Segmented } from "../ui/segmented.tsx"

/** The device icon of a capture width. */
export const WIDTH_ICONS = {
  375: <IconDeviceMobile aria-hidden size={18} />,
  768: <IconDeviceTablet aria-hidden size={18} />,
  1280: <IconDeviceDesktop aria-hidden size={18} />,
} as const

/** The width choices, as icons named by their width. */
export const WIDTH_CHOICES = WIDTHS.map((width) => ({
  value: String(width),
  label: `${width} px`,
  icon: WIDTH_ICONS[width],
}))

/**
 * One vision of both builds in one frame, split by a line to drag, at the chosen width; then the
 * recording of each run's interaction.
 */
export function RoundCaptures({
  runs,
  vision,
  width,
  onWidth,
}: {
  readonly runs: Readonly<Record<Condition, RunRow | undefined>>
  readonly vision: number
  readonly width: number
  readonly onWidth: (width: number) => void
}) {
  const file = (condition: Condition) =>
    runs[condition]?.captures.find(
      (capture) => capture.vision === vision && capture.width === width,
    )
  const both = file("holyagent") !== undefined && file("baseline") !== undefined
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <p className="t-label">Drag the line to move between the builds</p>
          <Segmented
            label="Capture width"
            iconOnly
            value={String(width)}
            onValueChange={(value) => onWidth(Number(value))}
            choices={WIDTH_CHOICES}
          />
        </div>
        <p className={cn("t-body text-ink-2", both && "hidden")}>
          One build has no capture of this vision at {width} px.
        </p>
        <div className="mx-auto w-full" style={{ maxWidth: `${width}px` }}>
          <SplitView
            label={`Vision ${vision} at ${width} px, HolyAgent against the baseline`}
            before={{
              src: file("holyagent")?.url,
              alt: `Vision ${vision} built with HolyAgent, at ${width} px`,
              label: <ConditionName condition="holyagent" />,
            }}
            after={{
              src: file("baseline")?.url,
              alt: `Vision ${vision} built by the baseline, at ${width} px`,
              label: <ConditionName condition="baseline" />,
            }}
            className="shadow-quiet ring-1 ring-line"
          />
        </div>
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
