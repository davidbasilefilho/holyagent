"use client"

import { useEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from "react"

import { announce } from "../../../lib/tide/announce"
import { QUARTER, type Task } from "../../../lib/tide/data"
import { usePointerDrag } from "../../../lib/tide/drag"
import {
  minuteOfDay,
  nearestFreeStart,
  overlaps,
  scheduledTasks,
  tide,
  unscheduledTasks,
  useNow,
  type TideState,
} from "../../../lib/tide/store"
import { DayGrid, type Anim } from "./DayGrid"
import { capital, gridRange, hueIndex, ofWords, span, taskTiles } from "./model"
import s from "./mosaic.module.css"
import { Card, Legend, Tally, type CardActions } from "./Side"
import { Strip } from "./Strip"
import { TaskDialog, type TaskValues } from "./TaskDialog"
import { Tiles } from "./Tiles"
import { Tray } from "./Tray"

interface Moving {
  readonly id: string
  readonly start: number
}

interface Target {
  readonly start: number | null
  readonly tray: boolean
}

const KEYS_ID = "mosaic-keys"
const NO_TASKS: readonly Task[] = []

/** Today: the tray, the grid of quarter-hour tiles, the selected block and the focus strip. */
export function Today({ state }: { readonly state: TideState | null }) {
  const now = useNow(1000)
  const ready = state !== null
  const tasks = state?.tasks ?? NO_TASKS
  const timer = state?.timer ?? null
  const nowMinute = state && now !== null ? minuteOfDay(now, state.dayStart) : null
  const nowQuarter = nowMinute === null ? 9 * 60 : Math.floor(nowMinute / QUARTER) * QUARTER

  const [wholeDay, setWholeDay] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [moving, setMoving] = useState<Moving | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const [anims, setAnims] = useState<Record<string, Anim>>({})
  const [entered, setEntered] = useState(false)
  const [dialog, setDialog] = useState<{ open: boolean; id: string | null }>({
    open: false,
    id: null,
  })

  const gridRef = useRef<HTMLFieldSetElement>(null)
  const trayRef = useRef<HTMLElement>(null)
  const pendingFocus = useRef<string | null>(null)
  const expectStop = useRef(false)
  const lastTimer = useRef(timer)
  const pointer = useRef<{ id: string; x: number; y: number } | null>(null)
  const retarget = useRef<(id: string, x: number, y: number) => void>(() => {})

  const range = gridRange(tasks, nowMinute, wholeDay)
  const lo = range.from * 60
  const hi = range.to * 60
  const scheduled = scheduledTasks(tasks)
  const waiting = unscheduledTasks(tasks)
  const find = (id: string | null | undefined) => tasks.find((task) => task.id === id) ?? null
  const selected = find(selectedId)
  const focusTask = find(timer?.taskId)
  const next =
    scheduled.find((task) => !task.done && task.start + task.duration > nowQuarter) ??
    waiting.find((task) => !task.done) ??
    null

  // The first lay-in has a gentle per-block cascade; after it settles, blocks pop on their own.
  useEffect(() => {
    if (!ready) return
    const timeout = setTimeout(() => setEntered(true), 1400)
    return () => clearTimeout(timeout)
  }, [ready])

  // On a phone the present may sit below the fold: bring it into view once, without animation.
  useEffect(() => {
    if (!ready) return
    const frame = document.querySelector<HTMLElement>("[data-now-frame]")
    if (!frame) return
    const rect = frame.getBoundingClientRect()
    if (rect.bottom > window.innerHeight - 140) frame.scrollIntoView({ block: "center" })
  }, [ready])

  // Focus that has to land on an element which only exists after the next render.
  useEffect(() => {
    const key = pendingFocus.current
    if (!key) return
    pendingFocus.current = null
    document.querySelector<HTMLElement>(`[data-focus-key="${key}"]`)?.focus()
  })

  // The store stops the timer by itself when a block's tiles are all focused.
  useEffect(() => {
    const previous = lastTimer.current
    lastTimer.current = timer
    if (previous && !timer && !expectStop.current) {
      const task = tasks.find((candidate) => candidate.id === previous.taskId)
      if (task) announce(`Time is up on ${task.title}. Every tile is focused.`)
    }
    expectStop.current = false
  }, [timer, tasks])

  function bump(id: string, kind: Anim["kind"]) {
    setAnims((current) => ({ ...current, [id]: { n: (current[id]?.n ?? 0) + 1, kind } }))
  }

  /** The nearest free start for a block inside the visible hours, or null. */
  function freeStart(task: Task, desired: number): number | null {
    const clamped = Math.max(lo, Math.min(desired, hi - task.duration))
    const free = nearestFreeStart(tasks, task.duration, clamped, task.id)
    if (free === null || free < lo || free + task.duration > hi) return null
    return free
  }

  function lay(task: Task, start: number) {
    if (task.start !== start) {
      tide.schedule(task.id, start)
      bump(task.id, "pop")
    }
    setSelectedId(task.id)
    announce(`${task.title} laid at ${span(start, task.duration)}.`)
  }

  function toTray(task: Task) {
    if (timer?.taskId === task.id) expectStop.current = true
    tide.unschedule(task.id)
    announce(
      `${task.title} is back in the tray.${timer?.taskId === task.id ? " Focus stopped." : ""}`,
    )
  }

  // ------------------------------------------------------------------------------------------
  // Pointer dragging

  function locate(id: string, x: number, y: number): Target | null {
    const task = find(id)
    const grid = gridRef.current
    if (!task || !grid) return null
    const tray = trayRef.current?.getBoundingClientRect()
    if (
      tray &&
      task.start !== null &&
      x >= tray.left &&
      x <= tray.right &&
      y >= tray.top &&
      y <= tray.bottom
    ) {
      return { start: null, tray: true }
    }
    const rect = grid.getBoundingClientRect()
    const rows = range.to - range.from
    const gap = Number.parseFloat(getComputedStyle(grid).columnGap) || 0
    const pitchX = (rect.width + gap) / 4
    const pitchY = (rect.height + gap) / rows
    if (
      x < rect.left - pitchX * 0.75 ||
      x > rect.right + pitchX * 0.75 ||
      y < rect.top - pitchY * 0.5 ||
      y > rect.bottom + pitchY * 0.5
    ) {
      return { start: null, tray: false }
    }
    const col = Math.max(0, Math.min(3, Math.floor((x - rect.left) / pitchX)))
    const row = Math.max(0, Math.min(rows - 1, Math.floor((y - rect.top) / pitchY)))
    return { start: freeStart(task, lo + row * 60 + col * QUARTER), tray: false }
  }

  const { drag, bind } = usePointerDrag<{ id: string }>({
    onMove(state) {
      pointer.current = { id: state.payload.id, x: state.x, y: state.y }
      retarget.current(state.payload.id, state.x, state.y)
    },
    onDrop(state) {
      pointer.current = null
      const task = find(state.payload.id)
      const found = locate(state.payload.id, state.x, state.y)
      setTarget(null)
      if (!task || !found) return
      if (found.tray) toTray(task)
      else if (found.start !== null) lay(task, found.start)
      else announce(`${task.title} was not moved.`)
    },
    onCancel() {
      pointer.current = null
      setTarget(null)
    },
  })

  useEffect(() => {
    retarget.current = (id, x, y) => {
      const found = locate(id, x, y)
      setTarget((current) =>
        current?.start === found?.start && current?.tray === found?.tray ? current : found,
      )
    }
  })

  // While a block is held near the top or bottom edge, the page scrolls to reach more of the day.
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    let frame = 0
    const tick = () => {
      const held = pointer.current
      if (held) {
        const edge = 72
        const height = window.innerHeight
        const step =
          held.y < edge
            ? -Math.ceil((edge - held.y) / 4)
            : held.y > height - edge
              ? Math.ceil((held.y - (height - edge)) / 4)
              : 0
        const before = window.scrollY
        if (step !== 0) window.scrollBy(0, step)
        if (window.scrollY !== before) retarget.current(held.id, held.x, held.y)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [dragging])

  // ------------------------------------------------------------------------------------------
  // Keyboard moving

  function pickUp(task: Task) {
    const start = task.start ?? freeStart(task, Math.max(lo, nowQuarter))
    if (start === null) {
      announce(`There is no free gap for ${task.title} in the grid.`)
      return
    }
    setMoving({ id: task.id, start })
    setSelectedId(task.id)
    announce(
      `Picked up ${task.title}, ${span(start, task.duration)}. Arrows move it, Enter lays it, Escape puts it back.`,
    )
  }

  function stepFrom(task: Task, from: number, delta: number): number | null {
    let candidate = from + delta
    const unit = delta > 0 ? QUARTER : -QUARTER
    while (candidate >= lo && candidate + task.duration <= hi) {
      if (!overlaps(tasks, candidate, task.duration, task.id)) return candidate
      candidate += unit
    }
    return null
  }

  function onKey(event: KeyboardEvent<HTMLElement>, task: Task) {
    if (moving?.id !== task.id) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault()
        pickUp(task)
      }
      return
    }
    let nextStart: number | null | undefined
    switch (event.key) {
      case "ArrowLeft":
        nextStart = stepFrom(task, moving.start, -QUARTER)
        break
      case "ArrowRight":
        nextStart = stepFrom(task, moving.start, QUARTER)
        break
      case "ArrowUp":
        nextStart = stepFrom(task, moving.start, -60)
        break
      case "ArrowDown":
        nextStart = stepFrom(task, moving.start, 60)
        break
      case "Home":
        nextStart = stepFrom(task, lo - QUARTER, QUARTER)
        break
      case "End":
        nextStart = stepFrom(task, hi - task.duration + QUARTER, -QUARTER)
        break
      case "Enter":
      case " ":
        event.preventDefault()
        setMoving(null)
        if (task.start === null) pendingFocus.current = `grid-${task.id}`
        lay(task, moving.start)
        return
      case "Escape":
        event.preventDefault()
        cancelMove(task)
        return
      default:
        return
    }
    event.preventDefault()
    if (nextStart === null) {
      announce(`No free time further that way. Still ${span(moving.start, task.duration)}.`)
      return
    }
    setMoving({ id: task.id, start: nextStart })
    announce(`${task.title}, ${span(nextStart, task.duration)}`)
  }

  function cancelMove(task: Task) {
    setMoving(null)
    announce(
      task.start === null
        ? `${task.title} stays in the tray.`
        : `Move cancelled. ${task.title} stays at ${span(task.start, task.duration)}.`,
    )
  }

  function onBlur(_event: FocusEvent<HTMLElement>, task: Task) {
    if (moving?.id === task.id) cancelMove(task)
  }

  // ------------------------------------------------------------------------------------------
  // Actions

  function select(task: Task) {
    setSelectedId(task.id)
  }

  function selectByPointer(task: Task) {
    setSelectedId(task.id)
    setSheetOpen(true)
  }

  const actions: CardActions = {
    start(task) {
      if (task.start === null) {
        const start = freeStart(task, nowQuarter) ?? nowQuarter
        tide.schedule(task.id, start)
        bump(task.id, "pop")
      }
      tide.startFocus(task.id)
      const run = taskTiles({ ...task, done: false }, null, now)
      announce(
        `Focus started on ${task.title}. ${capital(ofWords(task.done ? run.total : run.left, run.total))} tiles left.`,
      )
    },
    pause() {
      if (!focusTask) return
      tide.pauseFocus()
      const run = taskTiles(focusTask, timer, now)
      announce(`Focus paused. ${focusTask.title} has ${ofWords(run.left, run.total)} tiles left.`)
    },
    resume() {
      if (!focusTask) return
      tide.resumeFocus()
      announce(`Focus resumed on ${focusTask.title}.`)
    },
    move(task) {
      pendingFocus.current = task.start === null ? `tray-${task.id}` : `grid-${task.id}`
      setSheetOpen(false)
      pickUp(task)
    },
    edit(task) {
      setDialog({ open: true, id: task.id })
    },
    done(task, done) {
      if (done && timer?.taskId === task.id) expectStop.current = true
      tide.setDone(task.id, done)
      if (done) bump(task.id, "ripple")
      announce(done ? `${task.title} done. Nicely laid.` : `${task.title} reopened.`)
    },
    toTray,
    lay(task) {
      const start = freeStart(task, nowQuarter)
      if (start === null) {
        announce(`There is no free gap for ${task.title} in the grid.`)
        return
      }
      lay(task, start)
    },
    remove(task) {
      if (timer?.taskId === task.id) expectStop.current = true
      const order = [...scheduled, ...waiting]
      const index = order.findIndex((candidate) => candidate.id === task.id)
      const neighbour = order[index + 1] ?? order[index - 1]
      tide.removeTask(task.id)
      setSelectedId(null)
      setSheetOpen(false)
      pendingFocus.current = neighbour
        ? `${neighbour.start === null ? "tray" : "grid"}-${neighbour.id}`
        : "new"
      announce(`${task.title} removed.`)
    },
  }

  function stop() {
    if (!focusTask) return
    expectStop.current = true
    tide.stopFocus()
    const run = taskTiles(focusTask, timer, now)
    announce(`Focus stopped. ${focusTask.title} has ${ofWords(run.left, run.total)} tiles left.`)
  }

  function submit(values: TaskValues) {
    const editing = find(dialog.id)
    let start = values.start
    let note = ""
    if (start !== null) {
      const free = nearestFreeStart(tasks, values.duration, start, editing?.id)
      if (free === null) {
        start = null
        note = " The day has no gap that size, so it waits in the tray."
      } else {
        if (free !== start) note = ` That time was taken, so it went to ${span(free, values.duration)}.`
        start = free
      }
    }
    if (editing) {
      tide.editTask(editing.id, { ...values, start })
      if (start !== null && start !== editing.start) bump(editing.id, "pop")
      announce(`Saved ${values.title}.${note}`)
    } else {
      const id = tide.addTask({ ...values, start })
      setSelectedId(id)
      announce(
        `${values.title} added ${start === null ? "to the tray" : `at ${span(start, values.duration)}`}.${note}`,
      )
    }
    setDialog({ open: false, id: editing?.id ?? null })
  }

  const movingTask = find(moving?.id)
  const draggingTask = find(drag?.payload.id)
  const preview =
    movingTask && moving
      ? { task: movingTask, start: moving.start }
      : draggingTask && target?.start != null
        ? { task: draggingTask, start: target.start }
        : null
  const ghostRun = draggingTask ? taskTiles(draggingTask, timer, now) : null

  return (
    <div
      className={s.today}
      data-dragging={drag ? "" : undefined}
      style={{ "--rows": range.to - range.from } as CSSProperties}
    >
      <p id={KEYS_ID} className="sr-only">
        Enter or Space picks a block up. Then the left and right arrows move it by a quarter-hour,
        up and down by an hour, Home and End to the first or last free time. Enter lays it, Escape
        puts it back. The selected block&apos;s actions follow the grid.
      </p>

      <div className={s.board}>
        <div className={s.trayArea}>
          <Tray
            ready={ready}
            tasks={waiting}
            timer={timer}
            now={now}
            selectedId={selectedId}
            movingId={moving?.id ?? null}
            draggingId={drag?.payload.id ?? null}
            dropping={target?.tray === true}
            keysId={KEYS_ID}
            trayRef={trayRef}
            bind={bind}
            onAdd={() => setDialog({ open: true, id: null })}
            onSelect={selectByPointer}
            onFocusSelect={select}
            onKey={onKey}
            onBlur={onBlur}
          />
          <Legend />
        </div>

        <div className={s.gridColumn}>
          <DayGrid
            ready={ready}
            range={range}
            tasks={tasks}
            timer={timer}
            now={now}
            nowMinute={nowMinute}
            selectedId={selectedId}
            movingId={moving?.id ?? drag?.payload.id ?? null}
            preview={preview}
            anims={anims}
            entered={entered}
            wholeDay={wholeDay}
            keysId={KEYS_ID}
            gridRef={gridRef}
            bind={bind}
            onWholeDay={setWholeDay}
            onSelect={selectByPointer}
            onFocusSelect={select}
            onKey={onKey}
            onBlur={onBlur}
          />
        </div>

        <div className={s.sideArea}>
          <Card
            task={selected}
            timer={timer}
            now={now}
            open={sheetOpen && selected !== null}
            actions={actions}
            onClose={() => setSheetOpen(false)}
          />
          <div className={s.sideNotes}>
            <Tally tasks={state ? tasks : null} timer={timer} now={now} />
          </div>
        </div>
      </div>

      <Strip
        ready={ready}
        task={focusTask}
        next={next}
        timer={timer}
        now={now}
        onStart={actions.start}
        onPause={actions.pause}
        onResume={actions.resume}
        onStop={stop}
        onDone={(task) => actions.done(task, true)}
      />

      {drag && draggingTask && ghostRun ? (
        <div
          className={s.ghost}
          data-over={target?.start != null || target?.tray ? "" : undefined}
          style={
            {
              transform: `translate3d(${drag.x}px, ${drag.y}px, 0)`,
            } as CSSProperties
          }
          aria-hidden="true"
        >
          <div className={s.ghostInner}>
            <Tiles run={ghostRun} hue={hueIndex(draggingTask.id)} />
          </div>
        </div>
      ) : null}

      <TaskDialog
        open={dialog.open}
        task={find(dialog.id)}
        suggestedStart={nearestFreeStart(tasks, 2 * QUARTER, Math.max(lo, nowQuarter)) ?? nowQuarter}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        onSubmit={submit}
      />
    </div>
  )
}
