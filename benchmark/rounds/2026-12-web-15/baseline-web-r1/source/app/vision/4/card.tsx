import { IconCheck } from "@tabler/icons-react"
import type { RefObject } from "react"

import { categoryName, DAY_START, STEP } from "../../tide/data"
import { LandingHandle } from "../../tide/parts"
import type { Placement } from "../../tide/placement"
import type { Tide } from "../../tide/store"
import { clock, spokenSpan } from "../../tide/time"
import { c, mark, punchedOf, type Segment, segments } from "./look"

const ROWS = Array.from({ length: 18 }, (_, row) => row)
const QUARTERS = [0, 15, 30, 45] as const

/** The place of a piece on the card's grid, whose first column holds the hours. */
const area = ({ row, column, count }: Segment) => ({
  gridRow: row + 1,
  gridColumn: `${column + 2} / span ${count}`,
})

const widest = (pieces: ReadonlyArray<Segment>) =>
  pieces.reduce(
    (best, piece, index) => (piece.count > (pieces[best]?.count ?? 0) ? index : best),
    0,
  )

/** The day as a punch card: a row for each hour, a column for each quarter of it. */
export function Card({
  tide,
  placement,
  bodyRef,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly bodyRef: RefObject<HTMLDivElement | null>
}) {
  const { placing, task: held, blocker } = placement
  const hour = Math.floor(tide.minute / 60)
  const chosen = tide.selected ?? tide.focus

  const taskUnder = (x: number, y: number) => {
    const box = bodyRef.current?.getBoundingClientRect()
    if (box === undefined) return undefined
    const gutter = Number.parseFloat(
      getComputedStyle(bodyRef.current ?? document.body).getPropertyValue("--gutter"),
    )
    const across = (x - box.left - gutter) / (box.width - gutter)
    if (across < 0) return undefined
    const row = Math.floor(((y - box.top) / box.height) * ROWS.length)
    const minute = DAY_START + row * 60 + Math.floor(across * 4) * STEP
    return tide.scheduled.find((task) => minute >= task.start && minute < task.start + task.minutes)
  }

  return (
    <div className={c["card"]}>
      <div className={c["cardHead"]} aria-hidden="true">
        <span />
        {QUARTERS.map((quarter) => (
          <span key={quarter}>:{String(quarter).padStart(2, "0")}</span>
        ))}
      </div>
      <div
        ref={bodyRef}
        className={c["matrix"]}
        role="presentation"
        data-timeline=""
        onPointerDown={(event) => {
          const task = taskUnder(event.clientX, event.clientY)
          if (task !== undefined) placement.lift(task.id)(event)
        }}
        onClick={(event) => {
          const task = taskUnder(event.clientX, event.clientY)
          if (task !== undefined) tide.select(task.id)
        }}
      >
        {ROWS.map((row) => (
          <div key={row} className={c["hourRow"]} aria-hidden="true" style={{ gridRow: row + 1 }}>
            <span data-now={row + 6 === hour ? "" : undefined}>
              {String(row + 6).padStart(2, "0")}
            </span>
            {QUARTERS.map((quarter) => (
              <i key={quarter} />
            ))}
          </div>
        ))}
        <ol className={c["runs"]}>
          {tide.scheduled.map((task) => {
            const pieces = segments(task.start, task.minutes)
            const labelled = widest(pieces)
            const punched = punchedOf(tide.focusedOf(task) / 60)
            const live = tide.running && tide.timed?.id === task.id
            return (
              <li key={`${task.id}-${task.start}`} className={c["run"]}>
                {pieces.map((piece, index) => (
                  <div
                    key={piece.before}
                    className={c["piece"]}
                    style={area(piece)}
                    data-first={piece.before === 0 ? "" : undefined}
                    data-selected={chosen?.id === task.id ? "" : undefined}
                    data-held={placing?.id === task.id ? "" : undefined}
                    data-done={task.done ? "" : undefined}
                  >
                    {index === labelled ? (
                      <button
                        type="button"
                        className={c["pieceName"]}
                        data-focus={task.id}
                        aria-pressed={chosen?.id === task.id}
                        onClick={(event) => {
                          event.stopPropagation()
                          tide.select(task.id)
                        }}
                      >
                        {task.done ? (
                          <IconCheck aria-hidden="true" size={14} stroke={4} />
                        ) : (
                          mark(task.category)
                        )}
                        <span>{task.title}</span>
                        <span className={c["hidden"]}>
                          , {categoryName(task.category)}, {spokenSpan(task.start, task.minutes)}
                          {task.done ? ", done" : ""}, {punched} of {task.minutes / STEP} slots
                          punched
                        </span>
                      </button>
                    ) : null}
                    <span className={c["slots"]} aria-hidden="true">
                      {Array.from({ length: piece.count }, (_, offset) => {
                        const slot = piece.before + offset
                        return (
                          <b
                            key={slot}
                            data-punched={slot < punched ? "" : undefined}
                            data-next={live && slot === punched ? "" : undefined}
                          />
                        )
                      })}
                    </span>
                  </div>
                ))}
              </li>
            )
          })}
        </ol>
        <div
          className={c["now"]}
          aria-hidden="true"
          style={{ gridRow: hour - 5 }}
          hidden={hour >= 24}
        >
          <span style={{ left: `${((tide.minute % 60) / 60) * 100}%` }} />
        </div>
        {held !== undefined && placing !== null && placing.start !== null
          ? segments(placing.start, held.minutes).map((piece, index) => {
              const label =
                index === 0 ? (blocker === undefined ? clock(placing.start ?? 0) : "Taken") : null
              return index === 0 && placing.via === "keys" ? (
                <LandingHandle
                  key={index}
                  placement={placement}
                  vertical={60}
                  instant
                  className={blocker === undefined ? c["preview"] : c["previewTaken"]}
                  style={area(piece)}
                >
                  {label}
                </LandingHandle>
              ) : (
                <div
                  key={index}
                  className={blocker === undefined ? c["preview"] : c["previewTaken"]}
                  style={area(piece)}
                >
                  {label}
                </div>
              )
            })
          : null}
      </div>
    </div>
  )
}
