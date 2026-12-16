"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toast } from "@base-ui/react/toast"
import { IconPlayerPause, IconPlayerPlay, IconPlayerStop, IconPlus, IconX } from "@tabler/icons-react"
import { type PointerEvent, type RefObject, useEffect, useId, useRef, useState } from "react"

import {
  type Task,
  type TaskDraft,
  findTask,
  focusedMs,
  formatClock,
  formatDuration,
  formatDurationShort,
  formatTimer,
  layoutLanes,
  minuteOfDay,
  nextFreeSlot,
  nowMinute,
  remainingMs,
  scheduledTasks,
  sessionMs,
  speakTimer,
  todaySummary,
  unscheduledTasks,
  useAnnouncer,
  useNow,
  usePlacement,
  usePrefersReducedMotion,
  useTide,
  visuallyHidden,
} from "../../../lib/tide"
import { Dial, type MoonText } from "./Dial"
import { C, R, moonPath } from "./geometry"
import { TaskDialog, type TaskDialogState } from "./TaskDialog"
import { type RowActions, TaskRow, rowId } from "./TaskRow"
import { Week } from "./Week"
import styles from "./vision.module.css"

/**
 * The page scrolls, not an inner box, so drags near the top or bottom of the window scroll the
 * page. `usePlacement` takes an element; this stands in for the window with the parts it uses.
 */
const windowScroller: RefObject<HTMLElement | null> = {
  current: {
    getBoundingClientRect: () => new DOMRect(0, 0, window.innerWidth, window.innerHeight),
    scrollBy: (options: ScrollToOptions) => window.scrollBy(options),
    get scrollLeft() {
      return window.scrollX
    },
    get scrollTop() {
      return window.scrollY
    },
  } as unknown as HTMLElement,
}

/** A number that glides towards its target, for the moon's phase. Instant with reduced motion. */
function useEased(target: number, reduced: boolean): number {
  const [shown, setShown] = useState(target)
  const shownRef = useRef(target)
  useEffect(() => {
    const from = shownRef.current
    if (reduced || Math.abs(target - from) < 0.003) {
      shownRef.current = target
      setShown(target)
      return
    }
    const begin = performance.now()
    let frame = requestAnimationFrame(function step(time) {
      const progress = Math.min(1, (time - begin) / 900)
      const eased = 1 - (1 - progress) ** 3
      const value = from + (target - from) * eased
      shownRef.current = value
      setShown(value)
      if (progress < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [target, reduced])
  return reduced ? target : shown
}

const clip = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text)

function formatDate(now: number, length: "long" | "short"): string {
  return new Date(now).toLocaleDateString("en-GB", { weekday: length, day: "numeric", month: length })
}

/** Vision 2 of Tide: the moon dial. */
export function MoonDial() {
  return (
    <Toast.Provider>
      <Planner />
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
          <IconX size={16} aria-hidden />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ))
}

function Planner() {
  const [state, actions] = useTide()
  const now = useNow("second")
  const reduced = usePrefersReducedMotion()
  const [message, announce] = useAnnouncer()
  const toasts = Toast.useToastManager()
  const [tab, setTab] = useState<"today" | "week">("today")
  const [returned, setReturned] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<TaskDialogState>({ open: false, task: null, session: 0 })
  const svgRef = useRef<SVGSVGElement>(null)
  const instructionsId = useId()

  const scheduled = scheduledTasks(state) as (Task & { start: number })[]
  const unscheduled = unscheduledTasks(state)
  const lanes = layoutLanes(scheduled.map((task) => ({ id: task.id, start: task.start, duration: task.duration })))
  const { timer } = state
  const timedTask = findTask(state, timer.taskId)
  const summary = todaySummary(state, now)

  const pointToMinute = (clientX: number, clientY: number): number | null => {
    const svg = svgRef.current
    if (!svg) return null
    const rect = svg.getBoundingClientRect()
    if (rect.width === 0) return null
    const scale = rect.width / 1000
    const dx = (clientX - (rect.left + rect.width / 2)) / scale
    const dy = (clientY - (rect.top + rect.height / 2)) / scale
    const reach = Math.hypot(dx, dy) / R.bandOuter
    if (reach < 0.45 || reach > 1.15) return null
    const angle = Math.atan2(dx, -dy)
    return (((angle + Math.PI) / (Math.PI * 2)) * 1440 + 1440) % 1440
  }

  const placementApi = usePlacement({
    tasks: state.tasks,
    pointToMinute,
    onPlace: (taskId, minute) => {
      actions.schedule(taskId, minute)
      setSelectedId(taskId)
    },
    announce,
    suggestStart: (task) => nextFreeSlot(state.tasks, task.duration, Math.max(nowMinute(), 7 * 60)),
    scrollContainer: windowScroller,
  })
  const { placement, pointer } = placementApi
  const placingTask = placement ? findTask(state, placement.taskId) : undefined

  /* The moon --------------------------------------------------------------------------------- */

  const timedFocused = timedTask ? focusedMs(timedTask, timer, now) : 0
  const timedPlanned = timedTask ? timedTask.duration * 60_000 : 1
  const moonTarget = timedTask
    ? Math.min(1, timedFocused / timedPlanned)
    : Math.min(1, summary.focusedMin / Math.max(1, summary.plannedMin))
  const moonFraction = useEased(moonTarget, reduced)
  const moonOver = timedTask ? timedFocused > timedPlanned : summary.focusedMin > summary.plannedMin
  const remaining = timedTask ? remainingMs(timedTask, timer, now) : 0

  let moonText: MoonText
  if (placement && placingTask) {
    moonText = {
      top: clip(placingTask.title, 22),
      digits: formatClock(placement.minute),
      sub: placement.overTimeline ? `until ${formatClock(placement.minute + placement.duration)}` : "Drop it on the ring",
    }
  } else if (timedTask) {
    moonText = {
      top: clip(timedTask.title, 22),
      digits: formatTimer(remaining),
      sub: timer.status === "paused" ? "paused" : remaining < 0 ? "over plan" : "left",
      digitsHidden: now === null,
    }
  } else {
    moonText = {
      top: "Today",
      digits: now === null ? "00:00" : formatClock(Math.floor(minuteOfDay(now))),
      sub: `${formatDurationShort(summary.focusedMin)} of ${formatDurationShort(summary.plannedMin)} focused`,
      digitsHidden: now === null,
    }
  }
  const pulseKey = timer.status !== "idle" && timer.taskId ? `${timer.taskId}-${timer.sessionStartMin}` : null

  const first = scheduled[0]
  const last = scheduled.reduce<number | null>((end, task) => Math.max(end ?? 0, task.start + task.duration), null)
  const dialLabel = [
    `Day dial with ${scheduled.length} task${scheduled.length === 1 ? "" : "s"}`,
    first && last !== null ? `from ${formatClock(first.start)} to ${formatClock(last)}` : "and nothing planned yet",
    now === null ? "" : `. Now ${formatClock(Math.floor(minuteOfDay(now)))}`,
    timedTask
      ? `. Focusing on ${timedTask.title}, ${timer.status === "paused" ? "paused, " : ""}${remaining < 0 ? "over plan" : `${Math.ceil(remaining / 60_000)} minutes left`}`
      : `. ${summary.focusedMin} of ${summary.plannedMin} planned minutes focused today`,
    ". The agenda next to it lists every task.",
  ].join(" ").replace(/ \./g, ".")

  /* Actions ---------------------------------------------------------------------------------- */

  const select = (taskId: string) => setSelectedId(taskId)

  const rowActions: RowActions = {
    select,
    toggleDone: (task) => {
      actions.toggleDone(task.id)
      announce(task.done ? `${task.title} is open again.` : `${task.title} done.`)
    },
    start: (task) => {
      actions.startTimer(task.id)
      setSelectedId(task.id)
      const left = task.duration * 60_000 - task.focusedSec * 1000
      announce(
        `Focus started on ${task.title}${task.start === null ? `, placed on the dial at ${formatClock(Math.floor(nowMinute() / 5) * 5)}` : ""}. ${left > 0 ? `${speakTimer(left)} left.` : "It is already over its plan."}`,
      )
    },
    pause: () => {
      actions.pauseTimer()
      announce(timedTask ? `Paused. ${speakTimer(Math.abs(remaining))} ${remaining < 0 ? "over" : "left"}.` : "Paused.")
    },
    resume: () => {
      actions.resumeTimer()
      announce("Focus resumed.")
    },
    stop: () => {
      const minutes = Math.round(sessionMs(timer, Date.now()) / 60_000)
      actions.stopTimer()
      announce(`Focus stopped. ${formatDuration(minutes)} logged${timedTask ? ` on ${timedTask.title}` : ""}.`)
    },
    edit: (task) => setDialog((previous) => ({ open: true, task, session: previous.session + 1 })),
    unschedule: (task) => {
      actions.schedule(task.id, null)
      announce(`${task.title} moved off the dial.`)
    },
    remove: (task) => {
      const removed = actions.remove(task.id)
      if (!removed) return
      if (selectedId === task.id) setSelectedId(null)
      const id = toasts.add({
        title: `Removed “${task.title}”.`,
        timeout: 8000,
        actionProps: {
          children: "Undo",
          onClick: () => {
            actions.restore(removed)
            toasts.close(id)
            announce(`Restored “${task.title}”.`)
          },
        },
      })
    },
  }

  const onArcPointerDown = (taskId: string, event: PointerEvent<HTMLElement>) => {
    placementApi.handleProps(taskId).onPointerDown(event)
  }
  const onArcSelect = (taskId: string) => {
    setSelectedId(taskId)
    document.getElementById(rowId(taskId))?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" })
  }

  const submitDraft = (draft: TaskDraft) => {
    const editing = dialog.task
    if (editing) {
      actions.update(editing.id, draft)
      announce(`Saved ${draft.title.trim()}.`)
      setSelectedId(editing.id)
    } else {
      const id = actions.add(draft)
      setSelectedId(id)
      announce(
        `Added ${draft.title.trim()}${draft.start == null ? " to the tasks not on the dial yet" : ` at ${formatClock(draft.start)}`}.`,
      )
    }
    setDialog((previous) => ({ ...previous, open: false }))
  }

  /* Render ----------------------------------------------------------------------------------- */

  const plannedMin = scheduled.reduce((total, task) => total + task.duration, 0)

  const renderRow = (task: Task) => (
    <TaskRow
      key={task.id}
      task={task}
      timer={timer}
      now={now}
      selected={selectedId === task.id}
      placing={placement?.taskId === task.id}
      handleProps={placementApi.handleProps(task.id)}
      instructionsId={instructionsId}
      actions={rowActions}
    />
  )

  return (
    <div className={styles.root} data-focus-bar={timer.status === "idle" ? undefined : ""}>
      <Tabs.Root
        value={tab}
        onValueChange={(value) => {
          if (value !== "today" && value !== "week") return
          setTab(value)
          if (value === "today") setReturned(true)
        }}
      >
        <header className={styles.topBar}>
          <div className={styles.brand}>
            <svg viewBox="0 0 20 20" className={styles.brandMark} aria-hidden="true">
              <circle cx="10" cy="10" r="8.5" className={styles.brandDark} />
              <path d="M10 1.5 A8.5 8.5 0 0 1 10 18.5 A4 8.5 0 0 0 10 1.5 Z" className={styles.brandLit} />
            </svg>
            <span className={styles.brandName}>Tide</span>
          </div>
          <p className={styles.date}>
            {now === null ? (
              <span className={styles.datePlaceholder}>Today</span>
            ) : (
              <>
                <span className={styles.dateLong}>{formatDate(now, "long")}</span>
                <span className={styles.dateShort}>{formatDate(now, "short")}</span>
              </>
            )}
          </p>
          <Tabs.List className={styles.tabs} aria-label="View">
            <Tabs.Tab value="today" className={styles.tab}>
              Today
            </Tabs.Tab>
            <Tabs.Tab value="week" className={styles.tab}>
              Week
            </Tabs.Tab>
          </Tabs.List>
        </header>

        <Tabs.Panel value="today" className={styles.todayPanel}>
          <div className={styles.today}>
            <h1 style={visuallyHidden}>Today</h1>
            <section className={`${styles.dialColumn} ${returned ? styles.dialReturn : ""}`} aria-label="Day dial">
              <div className={styles.dialFrame}>
                <Dial
                  tasks={scheduled}
                  lanes={lanes}
                  sessions={state.sessions}
                  timer={timer}
                  now={now}
                  placement={placement}
                  selectedId={selectedId}
                  svgRef={svgRef}
                  label={dialLabel}
                  moonFraction={moonFraction}
                  moonOver={moonOver}
                  moonText={moonText}
                  pulseKey={reduced ? null : pulseKey}
                  onArcPointerDown={onArcPointerDown}
                  onArcSelect={onArcSelect}
                />
                {timedTask && !placement ? (
                  <div className={styles.moonControls}>
                    {timer.status === "running" ? (
                      <button type="button" className={styles.moonButton} aria-label={`Pause focus on ${timedTask.title}`} onClick={rowActions.pause}>
                        <IconPlayerPause size={18} aria-hidden />
                      </button>
                    ) : (
                      <button type="button" className={styles.moonButton} aria-label={`Resume focus on ${timedTask.title}`} onClick={rowActions.resume}>
                        <IconPlayerPlay size={18} aria-hidden />
                      </button>
                    )}
                    <button type="button" className={styles.moonButton} aria-label={`Stop focus on ${timedTask.title}`} onClick={rowActions.stop}>
                      <IconPlayerStop size={18} aria-hidden />
                    </button>
                  </div>
                ) : null}
              </div>
              <p className={styles.dialKey} aria-hidden="true">
                <span>
                  <i className={styles.keyTrace} /> Focus sessions
                </span>
                <span>
                  <i className={styles.keyHand} /> Now
                </span>
                <span>Drag arcs to move them</span>
              </p>
            </section>

            <div className={styles.lists}>
              <section className={styles.listSection} aria-labelledby="v2-agenda">
                <div className={styles.listHead}>
                  <div>
                    <h2 id="v2-agenda" className={styles.listTitle}>
                      On the dial
                    </h2>
                    <p className={styles.listNote}>
                      {scheduled.length === 0
                        ? "Nothing planned yet"
                        : `${scheduled.length} task${scheduled.length === 1 ? "" : "s"}, ${formatDuration(plannedMin)} planned`}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={styles.buttonPrimary}
                    onClick={() => setDialog((previous) => ({ open: true, task: null, session: previous.session + 1 }))}
                  >
                    <IconPlus size={18} aria-hidden /> Add task
                  </button>
                </div>
                {scheduled.length === 0 ? (
                  <p className={styles.empty}>The dial is clear. Drag a task onto the ring, or add one with a start time.</p>
                ) : (
                  <ul className={styles.rows}>{scheduled.map(renderRow)}</ul>
                )}
              </section>

              <section className={styles.listSection} aria-labelledby="v2-later">
                <div className={styles.listHead}>
                  <div>
                    <h2 id="v2-later" className={styles.listTitle}>
                      Not on the dial yet
                    </h2>
                    <p className={styles.listNote}>Drag one by its handle onto the ring.</p>
                  </div>
                </div>
                {unscheduled.length === 0 ? (
                  <p className={styles.empty}>Everything is on the dial. Add a task to plan more.</p>
                ) : (
                  <ul className={styles.rows}>{unscheduled.map(renderRow)}</ul>
                )}
              </section>
              <p id={instructionsId} style={visuallyHidden}>
                {placementApi.instructions}
              </p>
            </div>
          </div>
        </Tabs.Panel>

        <Tabs.Panel value="week" className={styles.weekPanel}>
          <Week />
        </Tabs.Panel>
      </Tabs.Root>

      {timedTask ? (
        <section className={styles.focusBar} aria-label="Focus timer">
          <svg viewBox="0 0 1000 1000" className={styles.focusBarMoon} aria-hidden="true">
            <circle cx={C} cy={C} r={460} className={styles.moonDark} />
            {moonPath(C, C, 460, moonFraction) ? <path d={moonPath(C, C, 460, moonFraction) ?? ""} className={styles.moonLit} /> : null}
          </svg>
          <span className={styles.focusBarText}>
            <span className={styles.focusBarTitle}>{timedTask.title}</span>
            <span className={styles.focusBarTime}>
              {now === null ? "" : formatTimer(remaining)} {timer.status === "paused" ? "paused" : remaining < 0 ? "over" : "left"}
            </span>
          </span>
          {timer.status === "running" ? (
            <button type="button" className={styles.moonButton} aria-label={`Pause focus on ${timedTask.title}`} onClick={rowActions.pause}>
              <IconPlayerPause size={18} aria-hidden />
            </button>
          ) : (
            <button type="button" className={styles.moonButton} aria-label={`Resume focus on ${timedTask.title}`} onClick={rowActions.resume}>
              <IconPlayerPlay size={18} aria-hidden />
            </button>
          )}
          <button type="button" className={styles.moonButton} aria-label={`Stop focus on ${timedTask.title}`} onClick={rowActions.stop}>
            <IconPlayerStop size={18} aria-hidden />
          </button>
        </section>
      ) : null}

      {placement && pointer && placingTask ? (
        <div className={styles.ghost} style={{ transform: `translate3d(${pointer.x + 14}px, ${pointer.y + 14}px, 0)` }} aria-hidden="true">
          <span className={styles.ghostTitle}>{placingTask.title}</span>
          <span className={styles.ghostTime}>
            {placement.overTimeline
              ? `${formatClock(placement.minute)} to ${formatClock(placement.minute + placement.duration)}`
              : "Drop it on the ring"}
          </span>
        </div>
      ) : null}

      <TaskDialog
        state={dialog}
        onOpenChange={(open) => setDialog((previous) => ({ ...previous, open }))}
        onSubmit={submitDraft}
        announce={announce}
      />

      <output aria-live="polite" style={visuallyHidden}>
        {message}
      </output>
    </div>
  )
}
