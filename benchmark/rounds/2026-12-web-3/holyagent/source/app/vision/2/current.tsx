"use client"

import "@fontsource-variable/fraunces/full.css"
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"

import {
  DAY_START,
  EXAMPLE_TASKS,
  formatDuration,
  scheduledTasks,
  todaySummary,
  unscheduledTasks,
  type Task,
  type TaskInput,
} from "../../tide/data"
import { useAnnouncer, useNowMinutes, usePrefersReducedMotion, useTide } from "../../tide/use-tide"
import { Band } from "./band"
import { CategoryIcon } from "./category-icon"
import { DaySummary } from "./day-summary"
import { Focus } from "./focus"
import { formatRange, xOf } from "./geometry"
import { RemoveDialog } from "./remove-dialog"
import { Review } from "./review"
import { revealSlot } from "./scroll"
import { Shelf } from "./shelf"
import { TaskBar } from "./task-bar"
import { TaskDialog } from "./task-dialog"
import { usePlacement } from "./use-placement"
import { useToday } from "./use-today"

import controls from "./controls.module.css"
import styles from "./current.module.css"

const FIRST_START = scheduledTasks(EXAMPLE_TASKS)[0]?.start ?? DAY_START
/** Where the band opens: at the hour of the first example task, with a little room before it. */
const OPENING_SCROLL = Math.max(0, xOf(Math.floor(FIRST_START / 60) * 60) - 24)

/** The task the focus band offers when the timer is idle and nothing is selected. */
function nextUp(tasks: readonly Task[], now: number | null): Task | null {
  const open = scheduledTasks(tasks).filter((task) => !task.done)
  return (
    open.find((task) => now === null || (task.start ?? 0) + task.minutes > now) ??
    open[0] ??
    unscheduledTasks(tasks).find((task) => !task.done) ??
    null
  )
}

/** Vision 2, Current: the day as a horizontal tide. */
export function Current() {
  const tide = useTide()
  const { tasks, timer, activeTask } = tide
  const { message, announce } = useAnnouncer()
  const now = useNowMinutes()
  const today = useToday()
  const reduced = usePrefersReducedMotion()
  const hintId = useId()

  const rootRef = useRef<HTMLDivElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const shelfRef = useRef<HTMLElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<string | null>(null)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [arrivedId, setArrivedId] = useState<string | null>(null)
  // The dialogs keep the task they were opened for while they fade out.
  const [editor, setEditor] = useState<{ task: Task | null; open: boolean }>({
    task: null,
    open: false,
  })
  const [removal, setRemoval] = useState<{ task: Task | null; open: boolean }>({
    task: null,
    open: false,
  })

  const selected = tasks.find((task) => task.id === selectedId) ?? null

  // Open the day at the hour of its first task, so the timeline starts where the work is.
  useLayoutEffect(() => {
    if (scrollerRef.current) scrollerRef.current.scrollLeft = OPENING_SCROLL
  }, [])

  // After a drop or a cancel, focus goes back to the task that moved.
  useEffect(() => {
    const id = pendingFocus.current
    if (!id) return
    pendingFocus.current = null
    rootRef.current?.querySelector<HTMLElement>(`[data-task-id="${id}"]`)?.focus()
  })

  const placement = usePlacement({
    tasks,
    scrollerRef,
    bandRef: frameRef,
    shelfRef,
    ghostRef,
    smooth: !reduced,
    announce,
    onPlace(id, start, shifted) {
      const task = tasks.find((item) => item.id === id)
      if (!task) return
      const moved = task.start !== null
      tide.schedule(id, start)
      setSelectedId(id)
      setArrivedId(moved ? null : id)
      pendingFocus.current = id
      announce(
        `${task.title} ${moved ? "moved to" : "scheduled for"} ${formatRange(start, start + task.minutes)}` +
          (shifted ? ", moved clear of another task." : "."),
      )
    },
    onUnplace(id) {
      const task = tasks.find((item) => item.id === id)
      if (!task) return
      tide.unschedule(id)
      setSelectedId(id)
      pendingFocus.current = id
      announce(`${task.title} is back on the shelf.`)
    },
    onCancel(id) {
      pendingFocus.current = id
    },
  })
  const { session } = placement
  const carried = session ? tasks.find((task) => task.id === session.id) : undefined

  function startFocus(id: string) {
    const task = tasks.find((item) => item.id === id)
    if (!task) return
    tide.startTimer(id)
    if (task.start !== null) revealSlot(scrollerRef.current, task.start, task.minutes, !reduced)
    announce(`Focus started on ${task.title}. ${formatDuration(task.minutes)} planned.`)
  }

  function toggleDone(id: string) {
    const task = tasks.find((item) => item.id === id)
    if (!task) return
    tide.toggleDone(id)
    announce(task.done ? `${task.title} marked not done.` : `${task.title} marked done.`)
  }

  function unschedule(id: string) {
    const task = tasks.find((item) => item.id === id)
    if (!task) return
    tide.unschedule(id)
    pendingFocus.current = id
    announce(`${task.title} is back on the shelf.`)
  }

  function save(input: TaskInput) {
    const title = input.title.trim()
    if (editor.task) {
      tide.update(editor.task.id, input)
      announce(`Saved ${title}.`)
    } else {
      setSelectedId(tide.add(input))
      announce(`Added ${title} to the shelf.`)
    }
    setEditor((previous) => ({ ...previous, open: false }))
  }

  function confirmRemoval(id: string) {
    const task = tasks.find((item) => item.id === id)
    tide.remove(id)
    setSelectedId(null)
    setRemoval((previous) => ({ ...previous, open: false }))
    if (task) announce(`Removed ${task.title}.`)
  }

  const focusTask =
    activeTask ?? (selected && !selected.done ? selected : null) ?? nextUp(tasks, now)
  const reason = selected && focusTask?.id === selected.id ? "Selected" : "Next up"

  return (
    <div ref={rootRef} className={styles.root} data-dragging={session ? "" : undefined}>
      <main className={styles.page}>
        <header className={styles.header}>
          <h1 className={styles.date}>
            {today ? (
              <>
                {today.weekday} <span className={styles.day}>{today.day}</span>
              </>
            ) : (
              "Today"
            )}
          </h1>
          <div className={styles.headerActions}>
            <Review
              today={{ ...todaySummary(tasks), tasksTotal: tasks.length }}
              container={rootRef}
            />
          </div>
          <div className={styles.summary}>
            <DaySummary tasks={tasks} timer={timer} activeTask={activeTask} />
          </div>
        </header>

        <Band
          tasks={tasks}
          timer={timer}
          selectedId={selectedId}
          session={session}
          arrivedId={arrivedId}
          now={now}
          smooth={!reduced}
          scrollerRef={scrollerRef}
          frameRef={frameRef}
          hintId={hintId}
          onSelect={setSelectedId}
          onPointerDown={placement.startPointer}
          onPickUp={placement.pickUp}
        >
          <TaskBar
            task={selected}
            timer={timer}
            session={session}
            onToggleDone={toggleDone}
            onStartFocus={startFocus}
            onMove={(id) =>
              placement.pickUp(
                id,
                tasks.find((task) => task.id === id)?.start == null ? "shelf" : "band",
              )
            }
            onUnschedule={unschedule}
            onEdit={(id) =>
              setEditor({ task: tasks.find((task) => task.id === id) ?? null, open: true })
            }
            onRemove={(id) =>
              setRemoval({ task: tasks.find((task) => task.id === id) ?? null, open: true })
            }
            step={placement.step}
            shelf={placement.shelf}
            place={placement.place}
            cancel={placement.cancel}
          />
        </Band>

        <div className={styles.lower}>
          <Shelf
            tasks={unscheduledTasks(tasks)}
            selectedId={selectedId}
            session={session}
            shelfRef={shelfRef}
            hintId={hintId}
            onSelect={setSelectedId}
            onNew={() => setEditor({ task: null, open: true })}
            onPointerDown={placement.startPointer}
            onPickUp={placement.pickUp}
          />
          <Focus
            task={focusTask}
            reason={reason}
            timer={timer}
            onStart={startFocus}
            onPause={() => {
              tide.pauseTimer()
              announce(`Focus paused${activeTask ? ` on ${activeTask.title}` : ""}.`)
            }}
            onResume={() => {
              tide.resumeTimer()
              announce(`Focus resumed${activeTask ? ` on ${activeTask.title}` : ""}.`)
            }}
            onStop={() => {
              tide.stopTimer()
              announce(`Focus stopped${activeTask ? ` on ${activeTask.title}` : ""}.`)
            }}
          />
        </div>
      </main>

      <TaskDialog
        open={editor.open}
        task={editor.task}
        container={rootRef}
        onOpenChange={(open) => setEditor((previous) => ({ ...previous, open }))}
        onSave={save}
      />
      <RemoveDialog
        open={removal.open}
        task={removal.task}
        timerRuns={removal.task !== null && timer.taskId === removal.task.id}
        container={rootRef}
        finalFocus={scrollerRef}
        onOpenChange={(open) => setRemoval((previous) => ({ ...previous, open }))}
        onConfirm={confirmRemoval}
      />

      {session?.via === "pointer" && session.ghost ? (
        <div
          ref={ghostRef}
          className={styles.ghost}
          data-origin={session.origin}
          style={{
            width: session.ghost.width,
            height: session.ghost.height,
            transform: `translate3d(${session.ghost.x}px, ${session.ghost.y}px, 0)`,
          }}
          aria-hidden="true"
        >
          {carried ? <CategoryIcon category={carried.category} size={18} /> : null}
          <span className={styles.ghostTitle}>{session.title}</span>
        </div>
      ) : null}

      <p id={hintId} className={controls.srOnly}>
        Click to select it. Press Enter to pick it up, then use the arrow keys to move it. Dragging
        works too.
      </p>
      <output className={controls.srOnly} aria-live="polite" aria-atomic="true">
        {message}
      </output>
    </div>
  )
}
