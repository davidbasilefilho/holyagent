"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import { Tooltip } from "@base-ui/react/tooltip"
import { IconCurrentLocation, IconPlayerPause, IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react"
import { createRef, type CSSProperties, type ReactElement, useEffect, useId, useState } from "react"

import {
  DAY_START,
  findTask,
  formatClock,
  minuteOfDay,
  nextFreeSlot,
  nowMinute,
  remainingMs,
  speakTimer,
  type Task,
  type TaskDraft,
  type TideState,
  unscheduledTasks,
  useAnnouncer,
  useNow,
  usePlacement,
  usePrefersReducedMotion,
  useTide,
  visuallyHidden,
} from "../../../lib/tide"
import { Board } from "./board"
import { Diagram, type DiagramRefs, scrollDiagramTo } from "./diagram"
import { FlapCountdown } from "./flap"
import { FocusPanel } from "./focus-panel"
import { Review } from "./review"
import styles from "./signal.module.css"
import { StationClock } from "./station-clock"
import { type DialogTarget, TaskDialog } from "./task-dialog"
import type { TaskMenuHandlers } from "./task-menu"
import { TRACK_BY_ID, trackPhrase } from "./tracks"

/** Vision 5 of Tide: the day as a signal box. */
export function SignalBox() {
  return (
    <Toast.Provider limit={3}>
      <Tooltip.Provider delay={350}>
        <SignalBoxApp />
      </Tooltip.Provider>
      <Toast.Portal>
        <Toast.Viewport className={styles.toastViewport}>
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

function ToastList() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root key={toast.id} toast={toast} className={styles.toast}>
      <Toast.Content className={styles.toastContent}>
        <Toast.Title className={styles.toastTitle} />
        <Toast.Action className={styles.toastAction} />
        <Toast.Close className={styles.toastClose} aria-label="Dismiss">
          ×
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

type View = "today" | "week"

function SignalBoxApp() {
  const [state, actions] = useTide()
  const [message, announce] = useAnnouncer()
  const toasts = Toast.useToastManager()
  const now = useNow("second")
  const today = useNow("minute")
  const reduced = usePrefersReducedMotion()
  const [view, setView] = useState<View>("today")
  const [dialog, setDialog] = useState<DialogTarget | null>(null)
  const [focusRequest, setFocusRequest] = useState<{ key: string; serial: number } | null>(null)
  const [refs] = useState<DiagramRefs>(() => ({
    scroller: createRef<HTMLDivElement>(),
    bed: createRef<HTMLDivElement>(),
    label: createRef<HTMLDivElement>(),
    tracks: createRef<HTMLDivElement>(),
  }))
  const instructionsId = useId()

  const requestFocus = (key: string) => setFocusRequest((previous) => ({ key, serial: (previous?.serial ?? 0) + 1 }))

  // Move focus to an element that replaces the one that had it (a row that became a train, and so on).
  useEffect(() => {
    if (!focusRequest) return
    const timeout = setTimeout(() => {
      const target = document.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(focusRequest.key)}"]`)
      target?.focus()
    }, 80)
    return () => clearTimeout(timeout)
  }, [focusRequest])

  /** The minute under a point, or `null` when the point is not over the tracks. */
  const pointToMinute = (clientX: number, clientY: number): number | null => {
    const scroller = refs.scroller.current
    const bed = refs.bed.current
    const label = refs.label.current
    const tracks = refs.tracks.current
    if (!scroller || !bed || !label || !tracks) return null
    const area = tracks.getBoundingClientRect()
    const view = scroller.getBoundingClientRect()
    if (clientY < area.top || clientY > area.bottom) return null
    if (clientX < view.left || clientX > view.right) return null
    // Over the sticky track names counts as the left edge of the visible tracks.
    const x = Math.max(clientX, view.left + label.offsetWidth)
    const bedRect = bed.getBoundingClientRect()
    return ((x - bedRect.left) / bedRect.width) * 1440
  }

  const placementApi = usePlacement({
    tasks: state.tasks,
    pointToMinute,
    onPlace: (taskId, minute) => {
      const task = findTask(state, taskId)
      actions.schedule(taskId, minute)
      if (task && task.start === null) requestFocus(`train-${taskId}`)
    },
    announce,
    suggestStart: (task) => nextFreeSlot(state.tasks, task.duration, Math.max(DAY_START, nowMinute())),
    scrollContainer: refs.scroller,
  })

  const startFocus = (task: Task) => {
    actions.startTimer(task.id)
    const left = remainingMs(task, { ...state.timer, taskId: null }, null)
    announce(
      `Timing ${task.title}. ${left >= 0 ? `Arrives in ${speakTimer(left)}.` : `Already over its plan by ${speakTimer(left)}.`}`,
    )
    if (task.start === null) requestFocus(`train-${task.id}`)
  }

  const timedTask = findTask(state, state.timer.taskId)

  const pause = () => {
    actions.pauseTimer()
    if (timedTask) announce(`Paused ${timedTask.title}.`)
  }
  const resume = () => {
    actions.resumeTimer()
    if (timedTask) announce(`Resumed ${timedTask.title}.`)
  }
  const stop = () => {
    actions.stopTimer()
    if (timedTask) announce(`Stopped ${timedTask.title}. The session is drawn under its track.`)
  }

  const toggleDone = (task: Task) => {
    actions.toggleDone(task.id)
    announce(task.done ? `${task.title} is not done.` : `${task.title} marked done.`)
  }

  const remove = (task: Task) => {
    const removed = actions.remove(task.id)
    if (!removed) return
    announce(`Removed ${task.title}.`)
    requestFocus("add-task")
    const toastId = toasts.add({
      title: `Removed “${task.title}”.`,
      timeout: 8000,
      actionProps: {
        children: "Undo",
        onClick: () => {
          actions.restore(removed)
          toasts.close(toastId)
          announce(`Restored ${task.title}.`)
        },
      },
    })
  }

  const menu: TaskMenuHandlers = {
    onEdit: (task) => setDialog({ mode: "edit", task }),
    onStartFocus: startFocus,
    onStopFocus: stop,
    onToggleDone: toggleDone,
    onBackToBoard: (task) => {
      actions.schedule(task.id, null)
      announce(`${task.title} is back on the departures board.`)
      requestFocus(`board-${task.id}`)
    },
    onScheduleNext: (task) => {
      const start = nextFreeSlot(state.tasks, task.duration, Math.max(DAY_START, nowMinute()))
      actions.schedule(task.id, start)
      announce(`${task.title} scheduled at ${formatClock(start)} on ${trackPhrase(task.tag)}.`)
      requestFocus(`train-${task.id}`)
    },
    onRemove: remove,
  }

  const submit = (target: DialogTarget, draft: TaskDraft) => {
    if (target.mode === "add") {
      const id = actions.add(draft)
      announce(
        draft.start == null
          ? `Added ${draft.title} to the departures board.`
          : `Added ${draft.title} at ${formatClock(draft.start)} on ${trackPhrase(draft.tag)}.`,
      )
      if (draft.start != null) requestFocus(`train-${id}`)
    } else {
      actions.update(target.task.id, draft)
      announce(`Saved ${draft.title}.`)
    }
    setDialog(null)
  }

  const dateText =
    today === null
      ? null
      : new Date(today).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })

  const ghostTask = placementApi.pointer ? findTask(state, placementApi.placement?.taskId ?? null) : undefined

  return (
    <Tabs.Root className={styles.root} value={view} onValueChange={(value: View) => setView(value)}>
      <header className={styles.band}>
        <div className={styles.bandInner}>
          <StationClock className={styles.bandClock} />
          <div className={styles.brand}>
            <h1 className={styles.wordmark}>Tide</h1>
            <p className={styles.date}>{dateText ?? <span className={styles.datePlaceholder}>Today</span>}</p>
          </div>
          <Tabs.List className={styles.tabs} aria-label="View">
            <Tabs.Indicator className={styles.tabIndicator} />
            <Tabs.Tab value="today" className={styles.tab}>
              Today
            </Tabs.Tab>
            <Tabs.Tab value="week" className={styles.tab}>
              Week
            </Tabs.Tab>
          </Tabs.List>
          <BandTimer state={state} now={now} onPause={pause} onResume={resume} onStop={stop} />
        </div>
      </header>

      <main className={styles.main}>
        <Tabs.Panel value="today" keepMounted className={styles.panel}>
          <section className={styles.diagramSection} aria-labelledby="v5-diagram-title">
            <div className={styles.sectionHead}>
              <div>
                <h2 id="v5-diagram-title" className={styles.sectionTitle}>
                  Track occupation
                </h2>
                <p className={styles.sectionNote}>
                  Every kind of task has its own track. Drag a train to move it, or tap it for its actions.
                </p>
              </div>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => scrollDiagramTo(refs, minuteOfDay(Date.now()), !reduced)}
              >
                <IconCurrentLocation aria-hidden="true" size={18} stroke={2.25} />
                Jump to now
              </button>
            </div>
            <Diagram
              state={state}
              now={now}
              placement={placementApi.placement}
              handleProps={placementApi.handleProps}
              instructionsId={instructionsId}
              refs={refs}
              menu={menu}
              reduced={reduced}
            />
          </section>

          <div className={styles.lower}>
            <Board
              tasks={unscheduledTasks(state)}
              timer={state.timer}
              placement={placementApi.placement}
              handleProps={placementApi.handleProps}
              instructionsId={instructionsId}
              menu={menu}
              onAdd={() => setDialog({ mode: "add" })}
            />
            <FocusPanel
              state={state}
              now={now}
              onStart={startFocus}
              onPause={pause}
              onResume={resume}
              onStop={stop}
              onDone={toggleDone}
            />
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="week" keepMounted className={styles.panel}>
          <Review />
        </Tabs.Panel>
      </main>

      {ghostTask && placementApi.pointer ? (
        <div
          className={styles.ghost}
          data-kind={ghostTask.tag}
          data-off={placementApi.placement?.overTimeline ? undefined : ""}
          style={
            {
              "--x": `${placementApi.pointer.x}px`,
              "--y": `${placementApi.pointer.y}px`,
            } as CSSProperties
          }
          aria-hidden="true"
        >
          <span className={styles.ghostTitle}>{ghostTask.title}</span>
          <span className={styles.ghostMeta}>
            {placementApi.placement?.overTimeline
              ? `${formatClock(placementApi.placement.minute)} on track ${TRACK_BY_ID[ghostTask.tag].number}`
              : "Drop on the tracks"}
          </span>
        </div>
      ) : null}

      <TaskDialog target={dialog} onClose={() => setDialog(null)} onSubmit={submit} announce={announce} />

      <p id={instructionsId} style={visuallyHidden}>
        {placementApi.instructions}
      </p>
      <output style={visuallyHidden}>{message}</output>
    </Tabs.Root>
  )
}

function BandTimer({
  state,
  now,
  onPause,
  onResume,
  onStop,
}: {
  readonly state: TideState
  readonly now: number | null
  readonly onPause: () => void
  readonly onResume: () => void
  readonly onStop: () => void
}) {
  const task = findTask(state, state.timer.taskId)
  if (!task) {
    return (
      <div className={styles.bandTimer} data-idle="">
        <span className={styles.bandTimerIdle}>No train timed</span>
      </div>
    )
  }
  const remaining = remainingMs(task, state.timer, now)
  const paused = state.timer.status === "paused"
  return (
    <section className={styles.bandTimer} aria-label="Focus timer">
      <div className={styles.bandTimerText}>
        <span className={styles.bandTimerLabel}>
          {paused ? "Paused" : remaining < 0 ? "Running late" : "Arrives in"}
        </span>
        <span className={styles.bandTimerTask}>{task.title}</span>
      </div>
      <FlapCountdown ms={remaining} size="small" />
      <span className={styles.srOnly}>
        {remaining < 0 ? "Running late by" : "Arrives in"} {speakTimer(remaining)}
      </span>
      <div className={styles.bandTimerButtons}>
        {paused ? (
          <IconTip label="Resume focus">
            <button type="button" className={styles.bandIconButton} onClick={onResume} aria-label="Resume focus">
              <IconPlayerPlay aria-hidden="true" size={20} stroke={2.5} />
            </button>
          </IconTip>
        ) : (
          <IconTip label="Pause focus">
            <button type="button" className={styles.bandIconButton} onClick={onPause} aria-label="Pause focus">
              <IconPlayerPause aria-hidden="true" size={20} stroke={2.5} />
            </button>
          </IconTip>
        )}
        <IconTip label="Stop focus">
          <button type="button" className={styles.bandIconButton} onClick={onStop} aria-label="Stop focus">
            <IconPlayerStop aria-hidden="true" size={20} stroke={2.5} />
          </button>
        </IconTip>
      </div>
    </section>
  )
}

function IconTip({ label, children }: { readonly label: string; readonly children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} className={styles.tooltipPositioner}>
          <Tooltip.Popup className={styles.tooltip}>{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
