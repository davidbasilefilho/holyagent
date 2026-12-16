"use client"

import { IconCheck, IconX } from "@tabler/icons-react"
import type { CSSProperties, KeyboardEvent, PointerEvent, RefObject } from "react"

import {
  DAY_START,
  SLOT_MINUTES,
  formatClock,
  formatDuration,
  formatTimer,
  type Task,
} from "../../tide/data"
import type { FocusProgress, TimerStatus } from "../../tide/use-tide"
import {
  PER_ROW,
  ROWS,
  cellFill,
  compactRange,
  hourLabel,
  segmentsFor,
  taskAt,
  titleSegment,
  type Segment,
} from "./model"
import { Glyph, cx } from "./ui"

import styles from "./matrix.module.css"
import ui from "./ui.module.css"

/** A slot preview on the card: a drag in progress or a task held with the keyboard. */
export interface Preview {
  readonly task: Task
  readonly start: number
  readonly clash: readonly Task[]
}

interface MatrixProps {
  readonly tasks: readonly Task[]
  readonly activeId: string | null
  readonly timerStatus: TimerStatus
  readonly progress: FocusProgress
  readonly selectedId: string | null
  /** Start of the cell the keyboard cursor is on. */
  readonly cursor: number
  readonly gridFocused: boolean
  readonly held: Task | null
  readonly preview: Preview | null
  /** Task being dragged off the card, shown faded in its old place. */
  readonly ghostId: string | null
  /** Minutes after midnight now, or `null` on the server and outside the day. */
  readonly now: number | null
  readonly gridRef: RefObject<HTMLTableElement | null>
  readonly cellsRef: RefObject<HTMLDivElement | null>
  readonly onGridKeyDown: (event: KeyboardEvent<HTMLTableElement>) => void
  readonly onGridFocusChange: (focused: boolean) => void
  readonly onCellClick: (minutes: number) => void
  readonly onTaskPointerDown: (event: PointerEvent, task: Task) => void
  readonly onPlaceHeld: () => void
  readonly onCancelHold: () => void
}

function cellLabel(tasks: readonly Task[], minute: number): string {
  const time = formatClock(minute)
  const task = taskAt(tasks, minute)
  if (!task) return `${time}, free`
  const state = task.done ? ", done" : ""
  return task.start === minute
    ? `${time}, ${task.title}, starts here, ${formatDuration(task.minutes)}${state}`
    : `${time}, ${task.title}, continues${state}`
}

function place(segment: Segment): CSSProperties {
  return {
    gridRow: `${segment.row + 1}`,
    gridColumn: `${segment.col + 2} / span ${segment.cells}`,
    ["--n" as string]: segment.cells,
  }
}

/** The card: one row per hour, four 15-minute cells per row, tasks punched across their cells. */
export function Matrix(props: MatrixProps) {
  const { tasks, activeId, timerStatus, progress, selectedId, cursor, preview, held, now } = props
  const scheduled = tasks.filter((task) => task.start !== null)
  const cursorSegment = segmentsFor(Math.max(cursor, DAY_START), SLOT_MINUTES)[0]
  const nowInDay = now !== null && now >= DAY_START && now < DAY_START + ROWS * 60

  return (
    <section className={styles.card} aria-labelledby="punch-card-title">
      <div className={styles.band}>
        <h2 id="punch-card-title" className={styles.bandTitle}>
          Today&rsquo;s card
        </h2>
        {now !== null && (
          <p className={styles.clock}>
            <span className={styles.clockLabel}>Now</span> {formatClock(now)}
          </p>
        )}
      </div>

      {held ? (
        <section className={styles.hold} aria-label="Placing a task">
          <p className={styles.holdText}>
            <strong>{held.title}</strong> is picked up.{" "}
            <span className={styles.holdKeys}>Arrows move it, Enter places it, Esc cancels.</span>
          </p>
          <div className={styles.holdActions}>
            <button
              type="button"
              className={cx(ui.button, ui.primary, styles.holdButton)}
              onClick={props.onPlaceHeld}
            >
              Place at {formatClock(cursor)}
            </button>
            <button
              type="button"
              className={cx(ui.button, styles.holdButton)}
              onClick={props.onCancelHold}
            >
              <IconX size={16} stroke={2.5} aria-hidden="true" />
              Cancel
            </button>
          </div>
        </section>
      ) : (
        <p className={styles.hint} aria-hidden="true">
          Arrows move the cursor. Enter picks up a task, or adds one in a free slot. Esc cancels.
        </p>
      )}

      <p id="punch-grid-help" className={ui.sr}>
        Arrow keys move the cursor by 15 minutes, up and down by an hour. Enter picks up the task
        under the cursor, places a held task, or adds a task in a free slot. Escape cancels. Delete
        removes the task under the cursor.
      </p>

      <div className={styles.body}>
        <table
          ref={props.gridRef}
          // A table is the native base for the ARIA grid pattern; the linter's table rule is stricter than ARIA 1.2.
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
          role="grid"
          tabIndex={-1}
          aria-label="Today's timeline in 15-minute slots"
          aria-describedby="punch-grid-help"
          className={styles.grid}
          onKeyDown={props.onGridKeyDown}
          onClick={(event) => {
            const cell = (event.target as HTMLElement).closest<HTMLElement>("[data-slot]")
            if (cell) props.onCellClick(Number(cell.dataset.slot))
          }}
          onFocus={() => props.onGridFocusChange(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) props.onGridFocusChange(false)
          }}
        >
          <tbody>
            {Array.from({ length: ROWS }, (_, rowIndex) => {
              const hourStart = DAY_START + rowIndex * 60
              return (
                <tr className={styles.row} key={hourStart}>
                  <th scope="row" className={styles.hour}>
                    {hourLabel(hourStart)}
                  </th>
                  {Array.from({ length: PER_ROW }, (_, colIndex) => {
                    const minute = hourStart + colIndex * SLOT_MINUTES
                    return (
                      <td
                        key={minute}
                        data-slot={minute}
                        data-free={taskAt(tasks, minute) === null || undefined}
                        tabIndex={minute === cursor ? 0 : -1}
                        aria-label={cellLabel(tasks, minute)}
                        className={styles.cell}
                      />
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>

        <div className={styles.overlay} aria-hidden="true">
          <div ref={props.cellsRef} className={styles.cellsArea} />

          {scheduled.map((task) => {
            const start = task.start ?? DAY_START
            const segments = segmentsFor(start, task.minutes)
            const titleAt = titleSegment(segments)
            const running = task.id === activeId
            const focusedMinutes = (running ? progress.focusedMs : task.focusedMs) / 60_000
            const over = running ? progress.overMs > 0 : task.focusedMs > task.minutes * 60_000
            return segments.map((segment, index) => (
              <div
                key={`${task.id}-${start}-${index}`}
                className={styles.segment}
                data-selected={task.id === selectedId || undefined}
                data-cells={segment.cells}
                data-done={task.done || undefined}
                data-over={over || undefined}
                data-ghost={task.id === props.ghostId || undefined}
                data-running={(running && timerStatus === "running") || undefined}
                style={{ ...place(segment), marginTop: index > 0 ? -2 : undefined }}
                onPointerDown={(event) => props.onTaskPointerDown(event, task)}
              >
                <div className={styles.slots}>
                  {Array.from({ length: segment.cells }, (_, cellIndex) => {
                    const fill = cellFill(focusedMinutes, segment.first + cellIndex)
                    return (
                      <span className={styles.slot} key={cellIndex}>
                        {fill > 0 && (
                          <span className={styles.fill}>
                            <span className={styles.fillBar} style={{ ["--f" as string]: fill }} />
                          </span>
                        )}
                      </span>
                    )
                  })}
                </div>
                {index === titleAt && (
                  <span className={styles.label}>
                    <span className={styles.title}>
                      {task.done && segment.cells >= 2 && (
                        <IconCheck
                          size={15}
                          stroke={3.5}
                          aria-hidden="true"
                          className={styles.tick}
                        />
                      )}
                      <span className={styles.titleText}>{task.title}</span>
                    </span>
                    {segment.cells >= 2 && (
                      <span className={styles.meta}>
                        {running
                          ? progress.overMs > 0
                            ? `+${formatTimer(progress.overMs)} over`
                            : `${formatTimer(progress.remainingMs)} left`
                          : compactRange(start, task.minutes)}
                      </span>
                    )}
                  </span>
                )}
                {index === 0 && (
                  <span className={styles.glyph}>
                    <Glyph category={task.category} size={10} />
                  </span>
                )}
              </div>
            ))
          })}

          {preview &&
            segmentsFor(preview.start, preview.task.minutes).map((segment, index, all) => (
              <div
                key={`preview-${index}`}
                className={styles.preview}
                data-clash={preview.clash.length > 0 || undefined}
                data-flip={segment.col >= 2 || undefined}
                style={{ ...place(segment), marginTop: index > 0 ? -3 : undefined }}
              >
                {index === titleSegment(all) && (
                  <>
                    <span className={styles.previewTitle}>{preview.task.title}</span>
                    <span className={styles.tag}>
                      {preview.clash.length > 0
                        ? `Overlaps ${preview.clash.map((task) => task.title).join(" and ")}`
                        : compactRange(preview.start, preview.task.minutes)}
                    </span>
                  </>
                )}
              </div>
            ))}

          {cursorSegment && (
            <div
              className={styles.cursor}
              data-visible={props.gridFocused || held !== null || undefined}
              style={{ gridRow: cursorSegment.row + 1, gridColumn: `${cursorSegment.col + 2}` }}
            />
          )}

          {nowInDay && (
            <div className={styles.now} style={{ ["--hours" as string]: (now - DAY_START) / 60 }} />
          )}
        </div>
      </div>
    </section>
  )
}
