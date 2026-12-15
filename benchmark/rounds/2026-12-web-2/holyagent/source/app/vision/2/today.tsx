"use client"

/** The Today view: the dial with its timer, the Shore of unscheduled tasks and the Agenda. */

import { useEffect, useRef, useState } from "react"
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react"

import { DAY_START_MIN, type Task } from "../../_tide/data"
import { usePointerDrag, useKeyboardPlacement } from "../../_tide/drag"
import { taskRemainingSec, timerRunSec, type Tide } from "../../_tide/store"
import {
  formatClock,
  formatDuration,
  minuteOfDay,
  placeStart,
} from "../../_tide/time"
import { PlacementCenter, TimerCenter } from "./center"
import { Dial, type DialPreview } from "./dial"
import { firstFreeSlot, minuteAtPoint } from "./geometry"
import styles from "./moonpool.module.css"
import { Agenda, Shore, type TaskActions } from "./task-lists"

interface TodayProps {
  readonly tide: Tide
  readonly now: number | null
  readonly announce: (message: string) => void
  readonly selectedId: string | null
  readonly onSelect: (id: string | null) => void
  readonly onEdit: (id: string) => void
  readonly onRemove: (id: string) => void
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
})

export function Today({ tide, now, announce, selectedId, onSelect, onEdit, onRemove }: TodayProps) {
  const { tasks, scheduled, unscheduled, sessions, timer, activeTask } = tide
  const nowMin = now === null ? null : minuteOfDay(now)
  const byId = (id: string): Task | undefined => tasks.find((task) => task.id === id)

  // The dial points at the chosen task, else the running one, else what comes next.
  const upNext =
    scheduled.find(
      (task) => !task.done && (nowMin === null || (task.start ?? 0) + task.durationMin > nowMin),
    ) ?? scheduled.find((task) => !task.done)
  const selected =
    (selectedId === null ? undefined : byId(selectedId)) ??
    activeTask ??
    upNext ??
    scheduled[0] ??
    unscheduled[0] ??
    null

  const describe = (taskId: string, minute: number): string => {
    const task = byId(taskId)
    if (task === undefined) return formatClock(minute)
    return `${task.title}, ${formatClock(minute)} to ${formatClock(minute + task.durationMin)}`
  }

  // Focus moves back to a task's arc or row once it has been placed or the move is cancelled.
  const [focusRequest, setFocusRequest] = useState<{ readonly id: string } | null>(null)
  const setPendingFocus = (id: string) => setFocusRequest({ id })
  useEffect(() => {
    if (focusRequest === null) return
    const target =
      document.querySelector<HTMLElement>(`[data-arc="${focusRequest.id}"]`) ??
      document.querySelector<HTMLElement>(`[data-row="${focusRequest.id}"]`)
    target?.focus()
  }, [focusRequest])

  const placement = useKeyboardPlacement({
    durationOf: (taskId) => byId(taskId)?.durationMin ?? 30,
    onCommit: (taskId, minute) => {
      tide.schedule(taskId, minute)
      onSelect(taskId)
      setPendingFocus(taskId)
    },
    announce,
    describe,
  })
  const placingId = placement.placement?.taskId ?? null
  useEffect(() => {
    if (placingId !== null) document.querySelector<SVGGElement>("[data-ghost]")?.focus()
  }, [placingId])

  // Pointer drag: the grab offset keeps a dragged arc under the part of it that was held.
  const svgRef = useRef<SVGSVGElement | null>(null)
  const shoreRef = useRef<HTMLElement | null>(null)
  const grabOffset = useRef(0)
  const overShore = useRef(false)
  const [receiving, setReceiving] = useState(false)
  const { drag, dragHandleProps } = usePointerDrag({
    resolve: ({ taskId, x, y }) => {
      const box = shoreRef.current?.getBoundingClientRect()
      const inShore =
        box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
      overShore.current = inShore
      setReceiving(inShore)
      const svg = svgRef.current
      const task = byId(taskId)
      if (svg === null || task === undefined) return null
      const minute = minuteAtPoint(svg, x, y)
      if (minute === null) return null
      return placeStart(minute + grabOffset.current - task.durationMin / 2, task.durationMin)
    },
    onDrop: (taskId, minute) => {
      const task = byId(taskId)
      if (task === undefined) return
      if (minute !== null) {
        tide.schedule(taskId, minute)
        onSelect(taskId)
        announce(`Placed ${describe(taskId, minute)}.`)
      } else if (overShore.current && task.start !== null) {
        tide.unschedule(taskId)
        announce(`${task.title} returned to the shore.`)
      }
      overShore.current = false
      setReceiving(false)
    },
  })
  const grab = (taskId: string, event: ReactPointerEvent<Element>, fromDial: boolean) => {
    const task = byId(taskId)
    const svg = svgRef.current
    const pointer = fromDial && svg !== null ? minuteAtPoint(svg, event.clientX, event.clientY) : null
    grabOffset.current =
      task === undefined || task.start === null || pointer === null
        ? 0
        : task.start + task.durationMin / 2 - pointer
    dragHandleProps(taskId).onPointerDown(event as unknown as ReactPointerEvent<HTMLElement>)
  }

  const actions: TaskActions = {
    select: (id) => onSelect(id),
    toggleDone: (id) => {
      const task = byId(id)
      tide.toggleDone(id)
      if (task !== undefined) announce(task.done ? `${task.title} reopened.` : `${task.title} done.`)
    },
    edit: onEdit,
    remove: onRemove,
    startFocus: (id) => {
      const task = byId(id)
      tide.startFocus(id)
      onSelect(id)
      if (task !== undefined) announce(`Focus started on ${task.title}.`)
    },
    beginMove: (id) => {
      const task = byId(id)
      if (task === undefined) return
      const busy = scheduled
        .filter((other) => other.id !== id)
        .map((other) => ({
          start: other.start ?? 0,
          end: (other.start ?? 0) + other.durationMin,
        }))
      onSelect(id)
      placement.begin(
        id,
        task.start ?? firstFreeSlot(busy, task.durationMin, nowMin ?? DAY_START_MIN),
      )
    },
    unschedule: (id) => {
      const task = byId(id)
      tide.unschedule(id)
      if (task !== undefined) announce(`${task.title} returned to the shore.`)
    },
  }

  const asKeyEvent = (event: ReactKeyboardEvent<Element>) =>
    event as unknown as ReactKeyboardEvent<HTMLElement>
  const onArcKeyDown = (id: string, event: ReactKeyboardEvent<SVGGElement>) => {
    if (event.target !== event.currentTarget) return
    if (event.key === "Enter" || event.key === " " || event.key === "m" || event.key === "M") {
      event.preventDefault()
      actions.beginMove(id)
    }
  }
  const onGhostKeyDown = (event: ReactKeyboardEvent<SVGGElement>) => {
    const id = placement.placement?.taskId ?? null
    const used = placement.onKeyDown(asKeyEvent(event))
    if (used && id !== null && event.key === "Escape") setPendingFocus(id)
  }
  // The buttons in the middle of the dial press the same keys the arrow keys do.
  const pressKey = (key: string) => {
    const id = placement.placement?.taskId ?? null
    placement.onKeyDown({ key, preventDefault: () => {} } as unknown as ReactKeyboardEvent<HTMLElement>)
    if (id !== null && key === "Escape") setPendingFocus(id)
  }

  // Say when the planned time of the running task has passed, once.
  const announcedOver = useRef<string | null>(null)
  const runningId = timer.status === "running" ? timer.taskId : null
  const runningTask = runningId === null ? undefined : byId(runningId)
  const remainingSec = runningTask === undefined ? null : taskRemainingSec(runningTask, timer, now)
  useEffect(() => {
    if (remainingSec === null || remainingSec > 0) {
      announcedOver.current = null
    } else if (runningTask !== undefined && announcedOver.current !== runningTask.id) {
      announcedOver.current = runningTask.id
      announce(`The planned time for ${runningTask.title} is up. The timer keeps counting.`)
    }
  })

  const placingTask = placingId === null ? undefined : byId(placingId)
  const otherTask =
    activeTask !== null && selected !== null && activeTask.id !== selected.id ? activeTask : null
  const dragTask = drag === null ? undefined : byId(drag.taskId)
  let preview: DialPreview | null = null
  if (placement.placement !== null && placingTask !== undefined) {
    preview = { task: placingTask, start: placement.placement.minute, keyboard: true }
  } else if (drag !== null && drag.minute !== null && dragTask !== undefined) {
    preview = { task: dragTask, start: drag.minute, keyboard: false }
  }
  const plannedMin = scheduled.reduce((sum, task) => sum + task.durationMin, 0)

  return (
    <div className={styles.today}>
      <div className={styles.todayHead}>
        <h2 className={styles.viewTitle}>Today&rsquo;s tide</h2>
        <p className={styles.viewMeta}>
          <span className={styles.date}>{now === null ? " " : DATE_FORMAT.format(now)}</span>
          <span>
            {scheduled.length} on the dial, {formatDuration(plannedMin)} planned
          </span>
        </p>
      </div>
      <div className={styles.dialCell}>
        <Dial
          tasks={scheduled}
          sessions={sessions}
          timer={timer}
          now={now}
          selectedId={selected?.id ?? null}
          draggingId={drag?.taskId ?? null}
          preview={preview}
          svgRef={svgRef}
          onSelect={(id) => onSelect(id)}
          onArcPointerDown={(id, event) => grab(id, event, true)}
          onArcKeyDown={onArcKeyDown}
          onGhostKeyDown={onGhostKeyDown}
          center={
            placement.placement !== null && placingTask !== undefined ? (
              <PlacementCenter
                task={placingTask}
                start={placement.placement.minute}
                onEarlier={() => pressKey("ArrowLeft")}
                onLater={() => pressKey("ArrowRight")}
                onPlace={() => pressKey("Enter")}
                onCancel={() => pressKey("Escape")}
              />
            ) : (
              <TimerCenter
                task={selected}
                timer={timer}
                now={now}
                otherTask={otherTask}
                onStart={() => {
                  if (selected !== null) actions.startFocus(selected.id)
                }}
                onPause={() => {
                  tide.pauseFocus()
                  announce("Focus paused.")
                }}
                onResume={() => {
                  tide.resumeFocus()
                  announce("Focus resumed.")
                }}
                onStop={() => {
                  const logged = Math.round(timerRunSec(timer, Date.now()) / 60)
                  tide.stopFocus()
                  announce(
                    logged > 0
                      ? `Focus stopped. ${formatDuration(logged)} logged.`
                      : "Focus stopped.",
                  )
                }}
                onShowRunning={() => {
                  if (otherTask !== null) onSelect(otherTask.id)
                }}
              />
            )
          }
        />
      </div>
      <div className={styles.side}>
        <Shore
          tasks={unscheduled}
          selectedId={selected?.id ?? null}
          draggingId={drag?.taskId ?? null}
          receiving={receiving && dragTask !== undefined && dragTask.start !== null}
          shoreRef={shoreRef}
          actions={actions}
          onGrab={(id, event) => grab(id, event, false)}
        />
        <Agenda
          tasks={scheduled}
          selectedId={selected?.id ?? null}
          timer={timer}
          now={now}
          actions={actions}
        />
      </div>
      {drag === null || dragTask === undefined ? null : (
        <div
          className={styles.dragChip}
          style={{ transform: `translate3d(${drag.x + 16}px, ${drag.y + 14}px, 0)` }}
          aria-hidden="true"
        >
          <span className={styles.dragTitle}>{dragTask.title}</span>
          <span className={styles.dragTime}>
            {drag.minute === null
              ? "Over the dial to place"
              : `${formatClock(drag.minute)} to ${formatClock(drag.minute + dragTask.durationMin)}`}
          </span>
        </div>
      )}
    </div>
  )
}
