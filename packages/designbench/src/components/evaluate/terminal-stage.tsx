/** @jsxImportSource react */
import { useState } from "react"
import type { PointerEvent as ReactPointerEvent } from "react"

import { CELL_PX, regionOfCells } from "../../lib/terminal-region.ts"
import type { Cell } from "../../lib/terminal-region.ts"
import type { Region } from "../../shared/evaluation.ts"
import { TerminalFrame, TerminalViewport } from "../terminal.tsx"
import type { Insets } from "./stage.tsx"

/** A saved note's area drawn on the frame, with the number its note carries in the list. */
export interface AreaMark {
  readonly id: string
  readonly label: string
  readonly region: Region
}

/** An area of cells the evaluator dragged over, ready for a note. */
export interface Area {
  readonly region: Region
  readonly element: string
}

/** The box of a region over a frame of `cols` by `rows` cells, as percentages of the frame. */
const boxOf = (region: Region, cols: number, rows: number) => ({
  left: `${(region.x / (cols * CELL_PX.width)) * 100}%`,
  top: `${(region.y / (rows * CELL_PX.height)) * 100}%`,
  width: `${(region.width / (cols * CELL_PX.width)) * 100}%`,
  height: `${(region.height / (rows * CELL_PX.height)) * 100}%`,
})

/**
 * A terminal vision on the evaluation stage: its frame replayed cell for cell, as large as the room
 * the floating tools leave allows (the full-size cell when there is room, scrolling sideways when
 * there is not) and scrolling up and down when the room is shorter than the terminal. The panel
 * floats over the stage, so the room it covers is left out of the frame's width.
 *
 * Dragging over the frame with Alt held marks the cells between the corners as an area for a note,
 * and a plain press leaves the text to be selected. The saved areas of the notes at this size, and
 * the area of the note being written, are drawn over the frame.
 */
export function TerminalStage({
  url,
  cols,
  rows,
  title,
  insets,
  marks,
  draft,
  onArea,
}: {
  readonly url: string | undefined
  readonly cols: number
  readonly rows: number
  readonly title: string
  readonly insets: Insets
  readonly marks: ReadonlyArray<AreaMark>
  /** The area of the note being written, drawn until the note is saved or dismissed. */
  readonly draft: Region | undefined
  /** Called with the area dragged over and where the pointer was let go. */
  readonly onArea: (area: Area, at: { readonly x: number; readonly y: number }) => void
}) {
  const [drag, setDrag] = useState<{ readonly from: Cell; readonly to: Cell } | undefined>(
    undefined,
  )

  /** The cell under the pointer, held to the frame. */
  const cellAt = (event: ReactPointerEvent<HTMLElement>): Cell => {
    const rect = event.currentTarget.getBoundingClientRect()
    const col = Math.floor(((event.clientX - rect.left) / rect.width) * cols)
    const row = Math.floor(((event.clientY - rect.top) / rect.height) * rows)
    return {
      col: Math.max(0, Math.min(cols - 1, col)),
      row: Math.max(0, Math.min(rows - 1, row)),
    }
  }

  const dragged = drag === undefined ? undefined : regionOfCells(drag.from, drag.to).region
  const shown = dragged ?? draft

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
        <div
          className="relative overflow-hidden rounded-[10px] bg-black shadow-panel ring-1 ring-line"
          onPointerDown={(event) => {
            if (!event.altKey || event.button !== 0) return
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            const cell = cellAt(event)
            setDrag({ from: cell, to: cell })
          }}
          onPointerMove={(event) => {
            if (drag !== undefined) setDrag({ from: drag.from, to: cellAt(event) })
          }}
          onPointerUp={(event) => {
            if (drag === undefined) return
            const area = regionOfCells(drag.from, cellAt(event))
            setDrag(undefined)
            onArea(area, { x: event.clientX, y: event.clientY })
          }}
          onPointerCancel={() => setDrag(undefined)}>
          <TerminalFrame
            url={url}
            cols={cols}
            rows={rows}
            missing="This run has no frame at this size, so its captures are all there is."
          />
          <div aria-hidden className="pointer-events-none absolute inset-0">
            {marks.map((mark) => (
              <span
                key={mark.id}
                className="absolute rounded-[3px] border-2 border-accent bg-accent/15"
                style={boxOf(mark.region, cols, rows)}>
                <span className="absolute -top-2.5 -left-2.5 flex size-5 items-center justify-center rounded-full bg-accent text-[0.6875rem] font-semibold text-accent-ink t-num">
                  {mark.label}
                </span>
              </span>
            ))}
            <span
              className={
                shown === undefined
                  ? "hidden"
                  : "absolute rounded-[3px] border-2 border-dashed border-accent bg-accent/20"
              }
              style={shown === undefined ? undefined : boxOf(shown, cols, rows)}
            />
          </div>
        </div>
      </TerminalViewport>
    </div>
  )
}
