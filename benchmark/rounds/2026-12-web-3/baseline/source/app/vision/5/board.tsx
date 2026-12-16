"use client"

import { IconGripVertical, IconPlus } from "@tabler/icons-react"
import { type CSSProperties, useEffect, useState } from "react"

import { formatDuration, type Placement, type PlacementApi, type Task, type TimerState } from "../../../lib/tide"
import { FlapChars } from "./flap"
import styles from "./signal.module.css"
import { TaskMenu, type TaskMenuHandlers } from "./task-menu"
import { boardDuration, TRACK_BY_ID } from "./tracks"

interface BoardProps {
  readonly tasks: readonly Task[]
  readonly timer: TimerState
  readonly placement: Placement | null
  readonly handleProps: PlacementApi["handleProps"]
  readonly instructionsId: string
  readonly menu: TaskMenuHandlers
  readonly onAdd: () => void
}

interface Leaving {
  readonly task: Task
  readonly index: number
}

interface Snapshot {
  readonly key: string
  readonly tasks: readonly Task[]
  /** Rows that joined after the first render: they flip in when they mount. */
  readonly joined: ReadonlySet<string>
  /** Rows that just left: they flip out, then go. */
  readonly leaving: readonly Leaving[]
}

const LEAVE_MS = 360

/**
 * Keeps track of rows joining and leaving the board so they can flip in and out. Rows on the board
 * at first render do not flip.
 */
function useBoardRows(tasks: readonly Task[]) {
  const key = tasks.map((task) => task.id).join("|")
  const [snapshot, setSnapshot] = useState<Snapshot>(() => ({ key, tasks, joined: new Set(), leaving: [] }))

  if (snapshot.key !== key) {
    const next = new Set(tasks.map((task) => task.id))
    const previous = new Set(snapshot.tasks.map((task) => task.id))
    const leaving = [
      ...snapshot.leaving.filter((row) => !next.has(row.task.id)),
      ...snapshot.tasks.flatMap((task, index) => (next.has(task.id) ? [] : [{ task, index }])),
    ]
    const joined = new Set(snapshot.joined)
    for (const task of tasks) if (!previous.has(task.id)) joined.add(task.id)
    setSnapshot({ key, tasks, joined, leaving })
  }

  useEffect(() => {
    if (snapshot.leaving.length === 0) return
    const timeout = setTimeout(() => setSnapshot((current) => ({ ...current, leaving: [] })), LEAVE_MS)
    return () => clearTimeout(timeout)
  }, [snapshot.leaving])

  const rows: { task: Task; leaving: boolean }[] = tasks.map((task) => ({ task, leaving: false }))
  for (const row of snapshot.leaving.toSorted((a, b) => a.index - b.index)) {
    rows.splice(Math.min(row.index, rows.length), 0, { task: row.task, leaving: true })
  }
  return { rows, joined: snapshot.joined }
}

/** The departures board: tasks waiting for a slot on the diagram. */
export function Board({ tasks, timer, placement, handleProps, instructionsId, menu, onAdd }: BoardProps) {
  const { rows, joined } = useBoardRows(tasks)
  const waiting = tasks.filter((task) => !task.done).length

  return (
    <section className={styles.boardSection} aria-labelledby="v5-board-title">
      <div className={styles.sectionHead}>
        <div>
          <h2 id="v5-board-title" className={styles.sectionTitle}>
            Departures
          </h2>
          <p className={styles.sectionNote}>
            {tasks.length === 0
              ? "Nothing waiting."
              : `${waiting} waiting for a slot. Drag one onto the diagram and it takes its own track.`}
          </p>
        </div>
        <button type="button" className={styles.primaryButton} onClick={onAdd} data-focus-key="add-task">
          <IconPlus aria-hidden="true" size={18} stroke={2.5} />
          Add task
        </button>
      </div>

      <div className={styles.board}>
        <div className={styles.boardHead} aria-hidden="true">
          <span>Length</span>
          <span>Departure</span>
          <span className={styles.boardHeadTrack}>Track</span>
          <span />
        </div>
        {rows.length === 0 ? (
          <p className={styles.boardEmpty}>
            Board clear. Every task has a slot on the diagram. Add a task to plan more, or send a train back here
            from its menu.
          </p>
        ) : (
          <ul className={styles.boardList}>
            {rows.map(({ task, leaving }) =>
              leaving ? (
                <li key={`leaving-${task.id}`} className={styles.boardRow} data-leaving="" aria-hidden="true" inert>
                  <BoardCells task={task} timer={timer} />
                </li>
              ) : (
                <li
                  key={task.id}
                  className={styles.boardRow}
                  data-joined={joined.has(task.id) ? "" : undefined}
                  data-picked={placement?.taskId === task.id ? "" : undefined}
                  data-done={task.done ? "" : undefined}
                >
                  <BoardCells task={task} timer={timer} />
                  <div className={styles.boardActions}>
                    <button
                      type="button"
                      className={styles.boardHandle}
                      aria-label={`Move ${task.title}, ${formatDuration(task.duration)}`}
                      aria-describedby={instructionsId}
                      data-focus-key={`board-${task.id}`}
                      {...handleProps(task.id)}
                    >
                      <IconGripVertical aria-hidden="true" size={20} stroke={2.25} />
                    </button>
                    <TaskMenu
                      task={task}
                      timed={timer.taskId === task.id}
                      triggerClassName={styles.boardMenu}
                      {...menu}
                    />
                  </div>
                </li>
              ),
            )}
          </ul>
        )}
      </div>
    </section>
  )
}

function BoardCells({ task, timer }: { readonly task: Task; readonly timer: TimerState }) {
  const track = TRACK_BY_ID[task.tag]
  const status = task.done ? "Done" : timer.taskId === task.id ? "Timing" : null
  return (
    <>
      <span className={styles.boardLength} style={{ "--i": 0 } as CSSProperties}>
        <span className={styles.flapGroup} aria-hidden="true">
          <FlapChars text={boardDuration(task.duration).padStart(4, " ")} flip={false} />
        </span>
        <span className={styles.srOnly}>{formatDuration(task.duration)}</span>
      </span>
      <span className={styles.boardTitle} style={{ "--i": 1 } as CSSProperties}>
        <span className={styles.boardTitleText}>{task.title}</span>
        {status ? <span className={styles.boardStatus}>{status}</span> : null}
      </span>
      <span className={styles.boardTrack} style={{ "--i": 2 } as CSSProperties}>
        <span className={styles.boardTrackNo} aria-hidden="true">
          {track.number}
        </span>
        <span className={styles.boardTrackName}>
          <span className={styles.srOnly}>Track {track.number}, </span>
          {track.name}
        </span>
      </span>
    </>
  )
}
