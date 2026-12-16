/** @jsxImportSource react */
import { IconArrowsMaximize } from "@tabler/icons-react"
import { Activity } from "react"

import { CONDITION_LABELS, CONDITIONS, VISIONS, WIDTHS } from "../../shared/benchmark.ts"
import type { Condition } from "../../shared/benchmark.ts"
import type { RunRow } from "../../shared/data.ts"
import { Modal } from "../ui/modal.tsx"
import { Select } from "../ui/select.tsx"
import type { ReportPick } from "./judge-report.tsx"

/**
 * The captures of one vision of one run at the three widths, each opening full size, and the
 * recording of the run.
 */
export function Captures({
  runs,
  pick,
  onPick,
}: {
  readonly runs: Readonly<Record<Condition, RunRow | undefined>>
  readonly pick: ReportPick
  readonly onPick: (next: ReportPick) => void
}) {
  const run = runs[pick.condition]
  const files = (run?.captures ?? []).filter((file) => file.vision === pick.vision)
  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:max-w-xl">
        <Select
          label="Condition"
          value={pick.condition}
          onValueChange={(value) => {
            const condition = CONDITIONS.find((candidate) => candidate === value)
            if (condition !== undefined) onPick({ ...pick, condition })
          }}
          choices={CONDITIONS.map((condition) => ({
            value: condition,
            label: CONDITION_LABELS[condition],
          }))}
        />
        <Select
          label="Vision"
          value={String(pick.vision)}
          onValueChange={(value) => onPick({ ...pick, vision: Number(value) })}
          choices={VISIONS.map((vision) => ({ value: String(vision), label: `Vision ${vision}` }))}
        />
      </div>

      <Activity mode={files.length === 0 ? "visible" : "hidden"}>
        <p className="rounded-xl border border-dashed border-line p-8 text-center text-ink-2">
          No capture was taken of this vision: the build did not render it.
        </p>
      </Activity>

      <ul className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {WIDTHS.map((width) => {
          const file = files.find((candidate) => candidate.width === width)
          return (
            <li key={width} className="flex min-w-0 flex-col gap-2">
              <Activity mode={file === undefined ? "hidden" : "visible"}>
                <Modal
                  title={`Vision ${pick.vision} at ${width} px`}
                  description={`${CONDITION_LABELS[pick.condition]}, as captured at ${width} px wide.`}
                  trigger={
                    <button
                      type="button"
                      aria-label={`Open vision ${pick.vision} captured at ${width} px, full size`}
                      className="block h-96 w-full cursor-zoom-in overflow-hidden rounded-xl border border-line bg-surface-2">
                      <img
                        src={file?.url}
                        alt=""
                        loading="lazy"
                        className="w-full object-cover object-top"
                      />
                    </button>
                  }>
                  <img
                    src={file?.url}
                    alt={`Vision ${pick.vision} of the ${pick.condition} run at ${width} px`}
                    className="mx-auto block max-w-full"
                  />
                </Modal>
              </Activity>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">{width} px</span>
                <span className="inline-flex items-center gap-1 text-ink-2">
                  <IconArrowsMaximize aria-hidden size={14} />
                  Full size
                </span>
              </div>
            </li>
          )
        })}
      </ul>

      <section aria-labelledby="recording" className="flex flex-col gap-3">
        <h2 id="recording" className="text-lg font-semibold">
          Recording of the interaction
        </h2>
        <Activity mode={run?.video === null || run === undefined ? "visible" : "hidden"}>
          <p className="text-sm text-ink-2">This run has no recording.</p>
        </Activity>
        <Activity mode={run?.video === null || run === undefined ? "hidden" : "visible"}>
          <video
            key={run?.video}
            controls
            preload="metadata"
            src={run?.video ?? undefined}
            aria-label={`Recording of the ${pick.condition} run`}
            className="w-full max-w-3xl rounded-xl border border-line bg-black"
          />
        </Activity>
      </section>
    </div>
  )
}
