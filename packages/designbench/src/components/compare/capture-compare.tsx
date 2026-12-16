/** @jsxImportSource react */
import { useId, useState } from "react"
import { Activity } from "react"

import type { RunRow } from "../../shared/data.ts"

/**
 * One vision at one width, before and after, in the same frame. The range input moves the divider:
 * what is left of it is the earlier round, what is right of it the later one. It is a native
 * slider, so arrow keys, Home and End move it and a screen reader announces it.
 */
export function CaptureCompare({
  before,
  after,
  vision,
  width,
}: {
  readonly before: RunRow | undefined
  readonly after: RunRow | undefined
  readonly vision: number
  readonly width: number
}) {
  const id = useId()
  const [position, setPosition] = useState(50)
  const find = (run: RunRow | undefined) =>
    run?.captures.find((file) => file.vision === vision && file.width === width)
  const was = find(before)
  const now = find(after)
  const both = was !== undefined && now !== undefined
  return (
    <div className="flex flex-col gap-3">
      <Activity mode={both ? "hidden" : "visible"}>
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-ink-2">
          {was === undefined && now === undefined
            ? "Neither round has a capture of this vision at this width."
            : was === undefined
              ? "The earlier round has no capture of this vision at this width, so there is nothing to compare."
              : "The later round has no capture of this vision at this width, so there is nothing to compare."}
        </p>
      </Activity>
      <Activity mode={both ? "visible" : "hidden"}>
        <div className="flex items-center gap-4">
          <label htmlFor={id} className="shrink-0 text-sm font-medium">
            Divider
          </label>
          <input
            id={id}
            type="range"
            min={0}
            max={100}
            step={1}
            value={position}
            onChange={(event) => setPosition(Number(event.currentTarget.value))}
            aria-valuetext={`${position} percent of the width shows the earlier round`}
            className="h-11 w-full max-w-md cursor-ew-resize accent-[var(--accent)]"
          />
        </div>
        <div className="flex justify-between text-sm font-medium">
          <span>Earlier round</span>
          <span>Later round</span>
        </div>
        <div
          role="region"
          aria-label="Capture comparison"
          tabIndex={0}
          className="max-h-[75dvh] overflow-auto rounded-xl border border-line bg-surface-2">
          <div className="relative mx-auto grid" style={{ maxWidth: `${width}px` }}>
            <img
              src={was?.url}
              alt={`The earlier round, vision ${vision} at ${width} px`}
              className="col-start-1 row-start-1 block w-full"
            />
            <img
              src={now?.url}
              alt={`The later round, vision ${vision} at ${width} px`}
              className="col-start-1 row-start-1 block w-full"
              style={{ clipPath: `inset(0 0 0 ${position}%)` }}
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent"
              style={{ left: `${position}%` }}
            />
          </div>
        </div>
      </Activity>
    </div>
  )
}
