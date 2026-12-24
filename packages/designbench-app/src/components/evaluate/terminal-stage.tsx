/** @jsxImportSource react */
import { useState } from "react"
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react"

import { dotsOf, DRAG_PX, pinName, SECONDARY } from "../../frame/protocol.ts"
import { cn } from "../../lib/cn.ts"
import { CELL_PX, regionOfCells } from "../../lib/terminal-region.ts"
import type { Cell } from "../../lib/terminal-region.ts"
import type { Region } from "../../shared/evaluation.ts"
import { TerminalFrame, TerminalViewport } from "../terminal.tsx"
import { boxAnchor } from "../ui/popover.tsx"
import type { Anchor } from "../ui/popover.tsx"
import type { Insets } from "./stage.tsx"

/**
 * A saved note's pin on the frame, on its area or, for a note on the whole frame, in the frame's
 * corner.
 */
export interface AreaMark {
  readonly id: string
  readonly label: string
  /** How many notes the pin stands for, drawn as dots from two on. */
  readonly count?: number
  readonly region?: Region
}

/** What the evaluator picked, ready for a note: the cells dragged over, or the whole frame. */
export interface FramePick {
  /** The cells dragged over; absent for the whole frame. */
  readonly region?: Region
  readonly element: string
}

/** A press on the frame that has not been let go: where it began, and the cell a drag is over. */
interface Press {
  readonly from: Cell
  readonly to?: Cell
  readonly x: number
  readonly y: number
}

/** The pin of a note or of the notes on one thing; while it `opens`, a press shows them. */
function Pin({
  mark,
  opens,
  onPin,
  className,
}: {
  readonly mark: AreaMark
  readonly opens: boolean
  readonly onPin: (id: string, at: Anchor) => void
  readonly className?: string
}) {
  const dots = dotsOf(mark.count)
  return (
    <button
      type="button"
      aria-label={pinName(mark)}
      disabled={!opens}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        onPin(mark.id, boxAnchor(rect.left, rect.top, rect.width))
      }}
      className={cn(
        "flex size-6 items-center justify-center rounded-full bg-accent text-[0.75rem] font-semibold text-accent-ink t-num enabled:pointer-events-auto enabled:cursor-pointer enabled:hover:brightness-110 enabled:active:brightness-90",
        className,
      )}>
      <span className={cn(dots > 0 && "hidden")}>{mark.label}</span>
      <span
        className={cn(
          "grid",
          dots > 4 ? "grid-cols-3 gap-0.5" : "grid-cols-2 gap-[2.5px]",
          dots === 0 && "hidden",
        )}>
        {Array.from({ length: dots }, (_, dot) => (
          <span
            key={dot}
            className={cn("rounded-full bg-current", dots > 4 ? "size-[3.5px]" : "size-[4.5px]")}
          />
        ))}
      </span>
    </button>
  )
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
 * While `annotating`, a drag over the frame notes the cells between its corners and a click notes
 * the whole frame, with either button, as on a web design; otherwise the text is left to be
 * selected. The saved areas of the notes at this size, and the area of the note being written, are
 * drawn over the frame.
 */
export function TerminalStage({
  url,
  cols,
  rows,
  title,
  insets,
  marks,
  draft,
  annotating,
  reading = false,
  onPick,
  onPin,
  heading,
}: {
  readonly url: string | undefined
  readonly cols: number
  readonly rows: number
  readonly title: string
  readonly insets: Insets
  readonly marks: ReadonlyArray<AreaMark>
  /** The area of the note being written, drawn until the note is saved or dismissed. */
  readonly draft: Region | undefined
  /** Whether annotating is on; off, nothing is picked. */
  readonly annotating: boolean
  /** Whether the person only reads the notes: their pins open and nothing is picked. */
  readonly reading?: boolean
  /** Called with what was picked and where the pointer was let go. */
  readonly onPick: (pick: FramePick, at: { readonly x: number; readonly y: number }) => void
  /** Called with the saved note whose pin was pressed and the pin itself, while annotating. */
  readonly onPin: (id: string, at: Anchor) => void
  /** A line above the frame, for a frame shown beside another. */
  readonly heading?: ReactNode
}) {
  const [press, setPress] = useState<Press | undefined>(undefined)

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

  const dragged = press?.to === undefined ? undefined : regionOfCells(press.from, press.to).region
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
      <div className={heading === undefined ? "hidden" : "mb-2 flex h-8 items-center gap-2"}>
        {heading}
      </div>
      <TerminalViewport cols={cols} label={title}>
        <div
          className="relative overflow-hidden rounded-[10px] bg-black shadow-panel ring-1 ring-line"
          onPointerDown={(event) => {
            if (!annotating || (event.button !== 0 && event.button !== SECONDARY)) return
            if (event.target instanceof Element && event.target.closest("button") !== null) return
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            setPress({ from: cellAt(event), x: event.clientX, y: event.clientY })
          }}
          onPointerMove={(event) => {
            if (press === undefined) return
            const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_PX
            if (moved || press.to !== undefined) setPress({ ...press, to: cellAt(event) })
          }}
          onPointerUp={(event) => {
            if (press === undefined) return
            setPress(undefined)
            if (!annotating) return
            onPick(
              press.to === undefined
                ? { element: "Whole page" }
                : regionOfCells(press.from, cellAt(event)),
              { x: event.clientX, y: event.clientY },
            )
          }}
          onPointerCancel={() => setPress(undefined)}
          onContextMenu={(event) => {
            if (annotating) event.preventDefault()
          }}>
          <TerminalFrame
            url={url}
            cols={cols}
            rows={rows}
            missing="This run has no frame at this size, so its captures are all there is."
          />
          <div className="pointer-events-none absolute inset-0">
            {marks.flatMap((mark) => {
              if (mark.region === undefined) return []
              return [
                <span
                  key={mark.id}
                  className="absolute rounded-[3px] border-2 border-accent bg-accent/15"
                  style={boxOf(mark.region, cols, rows)}>
                  <Pin
                    mark={mark}
                    opens={annotating || reading}
                    onPin={onPin}
                    className="absolute -top-3 -left-3"
                  />
                </span>,
              ]
            })}
            <span className="absolute bottom-2 left-2 flex flex-wrap gap-1.5">
              {marks
                .filter((mark) => mark.region === undefined)
                .map((mark) => (
                  <Pin key={mark.id} mark={mark} opens={annotating || reading} onPin={onPin} />
                ))}
            </span>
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

/** Which terminals the stage shows: the one being evaluated, the baseline, or both in halves. */
export type TerminalView = "evaluated" | "baseline" | "both"

/**
 * The terminal vision being evaluated and, on demand, the baseline's beside it or in its place: two
 * share the room the panel leaves in halves, each at the same size. Only the first takes notes; the
 * baseline is looked at.
 */
export function TerminalStages({
  view,
  insets,
  baselineUrl,
  baselineTitle,
  baselineHeading,
  heading,
  ...first
}: {
  readonly view: TerminalView
  readonly insets: Insets
  readonly baselineUrl: string | undefined
  readonly baselineTitle: string
  readonly baselineHeading: ReactNode
  readonly heading: ReactNode
  readonly url: string | undefined
  readonly cols: number
  readonly rows: number
  readonly title: string
  readonly marks: ReadonlyArray<AreaMark>
  readonly draft: Region | undefined
  readonly annotating: boolean
  /** Whether the person only reads the notes: their pins open and nothing is picked. */
  readonly reading?: boolean
  readonly onPick: (pick: FramePick, at: { readonly x: number; readonly y: number }) => void
  /** Called with the saved note whose pin was pressed and the pin itself, while annotating. */
  readonly onPin: (id: string, at: Anchor) => void
}) {
  // The room beside the panel, shared in halves while the baseline is open.
  const comparing = view === "both"
  const half = `calc((100% - ${insets.right}px) / 2)`
  return (
    <>
      <div
        className={cn("absolute inset-y-0 left-0", view === "baseline" && "invisible")}
        style={{ width: comparing ? half : "100%" }}>
        <TerminalStage
          {...first}
          insets={comparing ? { ...insets, right: BETWEEN_TERMINALS } : insets}
          heading={comparing ? heading : undefined}
        />
      </div>
      <div
        className={cn("absolute inset-y-0 right-0", view === "evaluated" && "invisible")}
        style={{ left: view === "baseline" ? 0 : half }}>
        <TerminalStage
          url={view === "evaluated" ? undefined : baselineUrl}
          cols={first.cols}
          rows={first.rows}
          title={baselineTitle}
          insets={comparing ? { ...insets, left: BETWEEN_TERMINALS } : insets}
          marks={[]}
          draft={undefined}
          annotating={false}
          onPick={() => undefined}
          onPin={() => undefined}
          heading={comparing ? baselineHeading : undefined}
        />
      </div>
    </>
  )
}

/** The gap between two terminals shown together, on the sides that face each other. */
const BETWEEN_TERMINALS = 6
