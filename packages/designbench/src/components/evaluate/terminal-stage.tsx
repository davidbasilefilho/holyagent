/** @jsxImportSource react */
import { TerminalFrame, TerminalViewport } from "../terminal.tsx"
import type { Insets } from "./stage.tsx"

/**
 * A terminal vision on the evaluation stage: its frame replayed cell for cell, as large as the room
 * the floating tools leave allows (the full-size cell when there is room, scrolling sideways when
 * there is not) and scrolling up and down when the room is shorter than the terminal. The panel
 * floats over the stage, so the room it covers is left out of the frame's width.
 */
export function TerminalStage({
  url,
  cols,
  rows,
  title,
  insets,
}: {
  readonly url: string | undefined
  readonly cols: number
  readonly rows: number
  readonly title: string
  readonly insets: Insets
}) {
  return (
    <div
      className="absolute inset-0 overflow-y-auto transition-[padding] duration-[var(--dur-3)] ease-[var(--ease-out)]"
      style={{
        paddingTop: `${insets.top + 4}px`,
        paddingRight: `${insets.right}px`,
        paddingBottom: `${insets.bottom + 12}px`,
        paddingLeft: `${insets.left}px`,
      }}>
      <TerminalViewport cols={cols} label={title}>
        <div className="overflow-hidden rounded-[10px] bg-black shadow-panel ring-1 ring-line">
          <TerminalFrame
            url={url}
            cols={cols}
            rows={rows}
            missing="This run has no frame at this size, so its captures are all there is."
          />
        </div>
      </TerminalViewport>
    </div>
  )
}
