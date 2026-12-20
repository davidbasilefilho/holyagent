"use client"

/**
 * Today's departures: the boarding band, the board beneath it and the awaiting platform at the
 * side, plus moving services between them with a pointer or the keyboard.
 */

import { IconGripVertical } from "@tabler/icons-react"
import { useRef, useState, type KeyboardEvent } from "react"

import { announce } from "../../../lib/tide/announce"
import { QUARTER, type Task } from "../../../lib/tide/data"
import { usePointerDrag } from "../../../lib/tide/drag"
import { clock24 } from "../../../lib/tide/format"
import { unscheduledTasks, type TideState } from "../../../lib/tide/store"
import { scheduleAt, toPlatform } from "./actions"
import { Board } from "./Board"
import { Boarding } from "./Boarding"
import styles from "./departures.module.css"
import { FlapText } from "./Flap"
import { edgeFree, firstSlot, nearestFrom, readBoard, stepFree, upper, type Scheduled } from "./model"
import { Platform } from "./Platform"

interface Moving {
  readonly id: string
  readonly start: number
}

type Target =
  | { readonly kind: "board"; readonly start: number; readonly lineY: number }
  | { readonly kind: "platform" }
  | { readonly kind: "none" }

/** Pixels of pointer travel per quarter-hour below the last row. */
const PX_PER_QUARTER = 10

interface TodayProps {
  readonly state: TideState | null
  readonly nowMin: number | null
  readonly onEdit: (id: string) => void
  readonly onAdd: () => void
}

export function Today({ state, nowMin, onEdit, onAdd }: TodayProps) {
  const tasks = state?.tasks ?? []
  const ready = state !== null && nowMin !== null
  const board = ready ? readBoard(tasks, state.timer, nowMin) : null
  const floor = nowMin === null ? 0 : firstSlot(nowMin)
  const waiting = ready ? unscheduledTasks(tasks) : []

  const [moving, setMoving] = useState<Moving | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const bandRef = useRef<HTMLElement>(null)
  const boardRef = useRef<HTMLElement>(null)
  const platformRef = useRef<HTMLElement>(null)

  const find = (id: string) => tasks.find((task) => task.id === id)

  /** Where a pointer at (x, y) would put a service: a time on the board, or the platform. */
  function targetAt(x: number, y: number, id: string): Target {
    const task = find(id)
    const panel = platformRef.current?.getBoundingClientRect()
    if (panel && x >= panel.left && x <= panel.right && y >= panel.top && y <= panel.bottom) {
      return { kind: "platform" }
    }
    const band = bandRef.current?.getBoundingClientRect()
    const area = boardRef.current?.getBoundingClientRect()
    const list = listRef.current
    if (!task || !band || !area || !list) return { kind: "none" }
    const top = Math.min(band.top, area.top)
    if (x < area.left || x > area.right || y < top || y > area.bottom + 40) return { kind: "none" }
    const box = list.getBoundingClientRect()
    const rows = [...list.querySelectorAll<HTMLElement>("li[data-id]")]
      .filter((row) => row.dataset.id !== id)
      .map((row) => {
        const rect = row.getBoundingClientRect()
        return {
          top: rect.top - box.top,
          bottom: rect.bottom - box.top,
          start: Number(row.dataset.start),
          end: Number(row.dataset.end),
        }
      })
    // Anchor times to rows: the top of the list is the present, each row's middle is its time,
    // and below the last row time runs on a quarter-hour every few pixels.
    const points: { y: number; t: number }[] = [{ y: 0, t: floor }]
    for (const row of rows) points.push({ y: (row.top + row.bottom) / 2, t: row.start })
    const lastBottom = rows.at(-1)?.bottom ?? 0
    const lastEnd = rows.reduce((latest, row) => Math.max(latest, row.end), floor)
    points.push({ y: Math.max(lastBottom, (points.at(-1)?.y ?? 0) + 1), t: lastEnd })
    for (let index = 1; index < points.length; index++) {
      const point = points[index]!
      const before = points[index - 1]!
      point.t = Math.max(point.t, before.t)
      point.y = Math.max(point.y, before.y + 1)
    }
    const at = y - box.top
    let desired = floor
    const last = points.at(-1)!
    if (at >= last.y) {
      desired = last.t + ((at - last.y) / PX_PER_QUARTER) * QUARTER
    } else {
      for (let index = 0; index < points.length - 1; index++) {
        const a = points[index]!
        const b = points[index + 1]!
        if (at >= a.y && at < b.y) {
          desired = a.t + ((at - a.y) / (b.y - a.y)) * (b.t - a.t)
          break
        }
      }
    }
    const start = nearestFrom(tasks, id, task.duration, desired, floor)
    if (start === null) return { kind: "none" }
    const next = rows.find((row) => row.start >= start)
    const lineY = (next ? next.top : lastBottom) + list.offsetTop
    return { kind: "board", start, lineY }
  }

  // When the last pointer drag ended: the click that follows a drag must not pick the service up.
  const dragEnded = useRef(0)

  const { drag, bind } = usePointerDrag<{ id: string }>({
    onMove: (state) => setTarget(targetAt(state.x, state.y, state.payload.id)),
    onDrop: (state) => {
      dragEnded.current = performance.now()
      const task = find(state.payload.id)
      const drop = targetAt(state.x, state.y, state.payload.id)
      setTarget(null)
      if (!task) return
      if (drop.kind === "board") {
        if (task.start !== drop.start) scheduleAt(task, drop.start)
      } else if (drop.kind === "platform") {
        if (task.start !== null) toPlatform(task)
      } else {
        announce(`${task.title} not moved.`)
      }
    },
    onCancel: () => {
      dragEnded.current = performance.now()
      setTarget(null)
      announce("Move cancelled.")
    },
  })

  // Keyboard moves -------------------------------------------------------------------------

  function say(task: Task, start: number) {
    announce(`${task.title}, ${clock24(start)} to ${clock24(start + task.duration)}`)
  }

  function pickUp(task: Task) {
    const start = nearestFrom(tasks, task.id, task.duration, task.start ?? floor, floor)
    if (start === null) {
      announce("There is no free slot left on today’s board.")
      return
    }
    setMoving({ id: task.id, start })
    announce(
      `Picked up ${task.title}, ${clock24(start)} to ${clock24(start + task.duration)}. ` +
        "Arrow keys move it, Enter drops, Escape cancels.",
    )
  }

  function dropMoving(task: Task) {
    if (!moving) return
    setMoving(null)
    scheduleAt(task, moving.start)
    // A service dropped from the platform now lives on the board: keep the focus with it.
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(`[data-flip="${task.id}"] [data-grip]`)
      if (target && document.activeElement !== target) target.focus()
    })
  }

  function cancelMoving(task: Task, quiet = false) {
    setMoving(null)
    if (!quiet) announce(`${task.title} not moved.`)
  }

  function onGripKey(event: KeyboardEvent<HTMLButtonElement>, task: Task) {
    if (!moving || moving.id !== task.id) return
    let next: number | null | undefined
    switch (event.key) {
      case "ArrowDown":
      case "ArrowRight":
        next = stepFree(tasks, task.id, task.duration, moving.start, 1, event.shiftKey ? 60 : QUARTER, floor)
        break
      case "ArrowUp":
      case "ArrowLeft":
        next = stepFree(tasks, task.id, task.duration, moving.start, -1, event.shiftKey ? 60 : QUARTER, floor)
        break
      case "Home":
        next = edgeFree(tasks, task.id, task.duration, "first", floor)
        break
      case "End":
        next = edgeFree(tasks, task.id, task.duration, "last", floor)
        break
      case "Escape":
        event.preventDefault()
        event.stopPropagation()
        cancelMoving(task)
        return
      default:
        return
    }
    event.preventDefault()
    if (next === null || next === undefined) {
      announce(`${task.title} stays at ${clock24(moving.start)}: no free slot further.`)
      return
    }
    setMoving({ id: task.id, start: next })
    say(task, next)
  }

  function grip(task: Task) {
    const held = moving?.id === task.id
    // The shared helper's click guard is replaced by the timestamp check below: its flag can
    // outlive a drag whose pointer was released elsewhere and swallow the next keyboard press.
    return (
      <button
        type="button"
        className={styles.grip}
        aria-label={held ? `Drop ${task.title}` : `Move ${task.title}`}
        aria-describedby="v2-move-hint"
        data-grip=""
        data-held={held ? "" : undefined}
        disabled={!ready}
        {...bind({ id: task.id })}
        onClickCapture={undefined}
        onClick={() => {
          if (performance.now() - dragEnded.current < 300) return
          if (held) dropMoving(task)
          else pickUp(task)
        }}
        onKeyDown={(event) => onGripKey(event, task)}
        onBlur={() => {
          if (held) cancelMoving(task)
        }}
      >
        <IconGripVertical aria-hidden="true" size="1.1em" stroke={2.25} />
      </button>
    )
  }

  const movingTask = moving ? find(moving.id) : undefined
  const preview: Scheduled | null =
    moving && movingTask ? { ...movingTask, start: moving.start } : null
  const draggingId = drag?.payload.id ?? null
  const dragTask = draggingId ? find(draggingId) : undefined

  return (
    <div className={styles.today}>
      <Boarding
          sectionRef={bandRef}
          state={state}
          task={board?.band ?? null}
          status={board?.bandStatus ?? null}
          grip={board?.band ? grip(board.band) : null}
          onEdit={onEdit}
          onAdd={onAdd}
        />
        <Board
          sectionRef={boardRef}
          ready={ready}
          due={board?.due ?? []}
          departed={board?.departed ?? []}
          preview={preview}
          movingId={moving?.id ?? draggingId}
          dropLine={target?.kind === "board" ? { y: target.lineY, start: target.start } : null}
          listRef={listRef}
          grip={grip}
          onEdit={onEdit}
        />
      <Platform
        ready={ready}
        tasks={waiting}
        panelRef={platformRef}
        dropping={target?.kind === "platform" && dragTask?.start !== null}
        movingId={moving?.id ?? draggingId}
        nextFree={(task) => nearestFrom(tasks, task.id, task.duration, floor, floor)}
        grip={grip}
        onEdit={onEdit}
      />
      {drag && dragTask ? (
        <div
          className={styles.ghost}
          style={{
            width: `${Math.max(240, Math.min(420, drag.width * 8))}px`,
            transform: `translate3d(${drag.x - 18}px, ${drag.y - 22}px, 0)`,
          }}
          aria-hidden="true"
        >
          <IconGripVertical size="1.1em" stroke={2.25} />
          <span className={styles.ghostName}>{upper(dragTask.title)}</span>
          <span className={styles.ghostTo}>
            {target?.kind === "board" ? (
              <FlapText text={clock24(target.start)} cells={5} enter={false} label={null} />
            ) : target?.kind === "platform" ? (
              "Platform"
            ) : (
              "—"
            )}
          </span>
        </div>
      ) : null}
    </div>
  )
}
