"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { IconCheck, IconGripVertical } from "@tabler/icons-react"
import { type KeyboardEvent, type PointerEvent, type RefObject, useId, useRef } from "react"

import type { Task } from "../../tide/data"
import type { Focus } from "../../tide/store"
import { formatDuration } from "../../tide/time"
import { formatRange } from "./format"
import { clampStart, minutesAtPoint } from "./geometry"
import { TaskMenu, Tip } from "./task-menu"
import type { DialActions, Lift, Preview } from "./types"

import styles from "./dial.module.css"

interface GrabHandleProps {
  readonly task: Task
  readonly carrying: boolean
  readonly hintId: string
  readonly dialRef: RefObject<SVGSVGElement | null>
  readonly actions: DialActions
}

interface PointerDrag {
  readonly x0: number
  readonly y0: number
  moved: boolean
}

const KEY_STEPS: Record<string, number> = {
  ArrowUp: 15,
  ArrowRight: 15,
  ArrowDown: -15,
  ArrowLeft: -15,
  PageUp: 60,
  PageDown: -60,
}

/**
 * The handle that moves a task onto or round the rim: dragged by pointer (mouse, touch or pen
 * through one path), or picked up with Space or Enter and moved with the arrow keys.
 */
function GrabHandle({ task, carrying, hintId, dialRef, actions }: GrabHandleProps) {
  const drag = useRef<PointerDrag | null>(null)
  const held = useRef(false)

  const startAt = (event: PointerEvent<HTMLButtonElement>) => {
    const svg = dialRef.current
    const minutes = svg === null ? null : minutesAtPoint(svg, event.clientX, event.clientY)
    return minutes === null ? null : clampStart(minutes, task.minutes)
  }

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { x0: event.clientX, y0: event.clientY, moved: false }
  }
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (current === null) return
    const dx = event.clientX - current.x0
    const dy = event.clientY - current.y0
    if (!current.moved && Math.hypot(dx, dy) < 4) return
    current.moved = true
    actions.lift({ id: task.id, dx, dy })
    actions.previewPointer(task.id, startAt(event))
  }
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    drag.current = null
    if (current === null || !current.moved) return
    const start = startAt(event)
    actions.lift(null)
    if (start === null) actions.cancelPointer()
    else actions.place(task.id, start)
  }
  const onPointerCancel = () => {
    drag.current = null
    actions.lift(null)
    actions.cancelPointer()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!carrying) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault()
        held.current = true
        actions.pickUp(task.id)
      }
      return
    }
    const step = KEY_STEPS[event.key]
    if (step !== undefined) {
      event.preventDefault()
      actions.moveCarry(step)
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      held.current = false
      actions.dropCarry()
    } else if (event.key === "Escape") {
      event.preventDefault()
      held.current = false
      actions.cancelCarry()
    }
  }

  // Leaving the handle while carrying cancels the move; a drop or cancel already ended it.
  const onBlur = () => {
    if (!held.current) return
    held.current = false
    actions.cancelCarry()
  }

  return (
    <Tip label={task.start === null ? "drag onto the rim" : "drag round the rim"}>
      <button
        type="button"
        className={styles.grab}
        data-grab={task.id}
        data-carrying={carrying ? "" : undefined}
        aria-label={`move ${task.title}`}
        aria-describedby={hintId}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      >
        <IconGripVertical aria-hidden="true" size={18} stroke={1.5} />
      </button>
    </Tip>
  )
}

function liftStyle(lifted: Lift | null, id: string) {
  return lifted?.id === id
    ? { transform: `translate3d(${lifted.dx}px, ${lifted.dy}px, 0) scale(0.94)` }
    : undefined
}

interface ListProps {
  readonly tasks: readonly Task[]
  readonly focus: Focus | null
  readonly preview: Preview | null
  readonly lifted: Lift | null
  readonly dialRef: RefObject<SVGSVGElement | null>
  readonly actions: DialActions
}

/** Unscheduled tasks, waiting outside the ring to be moved onto the rim. */
export function WaitingList({ tasks, focus, preview, lifted, dialRef, actions }: ListProps) {
  const headingId = useId()
  const hintId = useId()
  return (
    <section className={styles.waiting} aria-labelledby={headingId}>
      <div className={styles.listHead}>
        <h2 id={headingId} className={styles.listTitle}>
          waiting
        </h2>
        <span className={styles.listCount}>{tasks.length}</span>
      </div>
      <p id={hintId} className={styles.hint}>
        drag a task onto the rim, or press space on its handle and use the arrow keys
      </p>
      {tasks.length === 0 ? (
        <p className={styles.empty}>nothing waiting. new tasks wait here until you place them.</p>
      ) : (
        <ul className={styles.list}>
          {tasks.map((task) => {
            const carrying = preview?.mode === "keys" && preview.id === task.id
            return (
              <li
                key={task.id}
                className={styles.row}
                data-lifted={lifted?.id === task.id ? "" : undefined}
                data-carrying={carrying ? "" : undefined}
                style={liftStyle(lifted, task.id)}
              >
                <GrabHandle
                  task={task}
                  carrying={carrying}
                  hintId={hintId}
                  dialRef={dialRef}
                  actions={actions}
                />
                <div className={styles.rowText}>
                  <span className={styles.rowTitle} data-done={task.done ? "" : undefined}>
                    {task.title}
                  </span>
                  <span className={styles.rowMeta}>
                    {formatDuration(task.minutes)}
                    {focus?.taskId === task.id ? ", in focus" : ""}
                    {task.done ? ", done" : ""}
                  </span>
                </div>
                <TaskMenu task={task} focus={focus} actions={actions} />
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

interface DayRowProps {
  readonly task: Task
  readonly focus: Focus | null
  readonly selected: boolean
  readonly carrying: boolean
  readonly lifted: Lift | null
  readonly hintId: string
  readonly dialRef: RefObject<SVGSVGElement | null>
  readonly actions: DialActions
}

function DayRow({
  task,
  focus,
  selected,
  carrying,
  lifted,
  hintId,
  dialRef,
  actions,
}: DayRowProps) {
  const titleId = useId()
  const start = task.start ?? 0
  const status =
    focus?.taskId === task.id
      ? focus.status === "running"
        ? ", in focus"
        : ", paused"
      : task.done
        ? ", done"
        : ""
  return (
    <li
      className={styles.row}
      data-lifted={lifted?.id === task.id ? "" : undefined}
      data-carrying={carrying ? "" : undefined}
      style={liftStyle(lifted, task.id)}
    >
      <Checkbox.Root
        className={styles.check}
        checked={task.done}
        onCheckedChange={() => actions.toggleDone(task.id)}
        aria-labelledby={titleId}
      >
        <Checkbox.Indicator className={styles.checkMark}>
          <IconCheck aria-hidden="true" size={14} stroke={2} />
        </Checkbox.Indicator>
      </Checkbox.Root>
      <button
        type="button"
        className={styles.rowSelect}
        aria-pressed={selected}
        onClick={() => actions.select(selected ? null : task.id)}
      >
        <span id={titleId} className={styles.rowTitle} data-done={task.done ? "" : undefined}>
          {task.title}
        </span>
        <span className={styles.rowMeta}>
          <span className={styles.rowTime}>{formatRange(start, task.minutes)}</span>
          {status}
        </span>
      </button>
      <GrabHandle
        task={task}
        carrying={carrying}
        hintId={hintId}
        dialRef={dialRef}
        actions={actions}
      />
      <TaskMenu task={task} focus={focus} actions={actions} />
    </li>
  )
}

/** Today's placed tasks in order: the dial read as words, with every action on each task. */
export function DayList({
  tasks,
  focus,
  preview,
  lifted,
  dialRef,
  actions,
  selectedId,
}: ListProps & { readonly selectedId: string | null }) {
  const headingId = useId()
  const hintId = useId()
  const done = tasks.filter((task) => task.done).length
  return (
    <section className={styles.day} aria-labelledby={headingId}>
      <div className={styles.listHead}>
        <h2 id={headingId} className={styles.listTitle}>
          the day
        </h2>
        <span className={styles.listCount}>
          {done} of {tasks.length} done
        </span>
      </div>
      <p id={hintId} className={styles.srOnly}>
        Press Space on a handle to pick the task up, arrow keys to move it by 15 minutes, Enter to
        place it, Escape to cancel. Choosing a title shows the task in the centre of the dial.
      </p>
      {tasks.length === 0 ? (
        <p className={styles.empty}>no tasks on the dial yet. place one from waiting.</p>
      ) : (
        <ol className={styles.list}>
          {tasks.map((task) => (
            <DayRow
              key={task.id}
              task={task}
              focus={focus}
              selected={task.id === selectedId}
              carrying={preview?.mode === "keys" && preview.id === task.id}
              lifted={lifted}
              hintId={hintId}
              dialRef={dialRef}
              actions={actions}
            />
          ))}
        </ol>
      )}
    </section>
  )
}
