"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import { useEffect, useId, useRef, useState } from "react"
import { createPortal } from "react-dom"

import {
  formatDuration,
  todaySummary,
  unscheduledTasks,
  type Task,
  type TaskInput,
} from "../../tide/data"
import {
  useAnnouncer,
  useFocusProgress,
  useNowMinutes,
  useTide,
  type TimerState,
} from "../../tide/use-tide"
import { Mark } from "./controls"
import {
  TaskDialog,
  RemoveDialog,
  type Anchor,
  type EditorState,
  type RemovalState,
} from "./dialogs"
import { FocusPanel } from "./focus"
import { useToday, useWide } from "./hooks"
import { Inbox } from "./inbox"
import {
  clockRange,
  conflictTitles,
  countdown,
  defaultTarget,
  liveFocusedMs,
  type Origin,
  type Preview,
  type TaskActions,
  type View,
} from "./model"
import { Timeline } from "./timeline"
import { useBoardDrag, type DragLive, type DragSession } from "./use-board-drag"
import { Week } from "./week"

import styles from "./planner.module.css"
import shared from "./shared.module.css"

function toAnchor(origin: Origin): Anchor {
  return { x: origin.x - window.innerWidth / 2, y: origin.y - window.innerHeight / 2 }
}

/** Vision 1, Grid: a Swiss-style planner on a strict 12-column grid. */
export function Planner() {
  const tide = useTide()
  const { tasks, timer, activeTask } = tide
  const { message, announce } = useAnnouncer()
  const now = useNowMinutes()
  const today = useToday()
  const hintId = useId()

  const rootRef = useRef<HTMLDivElement>(null)
  const columnRef = useRef<HTMLElement>(null)
  const planeRef = useRef<HTMLDivElement>(null)
  const inboxRef = useRef<HTMLElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)

  const wide = useWide(rootRef)
  const [tab, setTab] = useState<View>("plan")
  // The focus panel sits beside the timeline in wide layouts, so its tab is not offered there.
  const view: View = wide && tab === "focus" ? "plan" : tab
  const [inboxOpen, setInboxOpen] = useState(true)
  const [picked, setPicked] = useState<string | null>(null)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [removal, setRemoval] = useState<RemovalState | null>(null)

  const drag = useBoardDrag({
    tasks,
    columnRef,
    planeRef,
    inboxRef,
    schedule: tide.schedule,
    unschedule: tide.unschedule,
    announce,
  })

  // Keep the keyboard preview in view as it moves.
  const keyboardStart = drag.kbd?.start
  useEffect(() => {
    if (keyboardStart === undefined) return
    previewRef.current?.scrollIntoView({ block: "nearest" })
  }, [keyboardStart])

  // Say when the planned time runs out, once, at the moment it happens.
  const runningSince = timer.status === "running" ? timer.runningSince : null
  const runningTitle = activeTask?.title
  const runningLeftMs = activeTask ? activeTask.minutes * 60_000 - activeTask.focusedMs : 0
  useEffect(() => {
    if (runningSince === null || runningTitle === undefined) return
    const left = runningLeftMs - (Date.now() - runningSince)
    if (left <= 0) return
    const id = window.setTimeout(
      () =>
        announce(`Planned time is up for ${runningTitle}. The timer keeps counting as overtime.`),
      left,
    )
    return () => window.clearTimeout(id)
  }, [runningSince, runningTitle, runningLeftMs, announce])

  const progress = useFocusProgress(activeTask, timer)
  const base = todaySummary(tasks)
  const summary = {
    plannedMinutes: base.plannedMinutes,
    focusedMinutes:
      base.focusedMinutes +
      Math.floor((progress.focusedMs - (activeTask?.focusedMs ?? 0)) / 60_000),
    tasksDone: base.tasksDone,
    tasksTotal: tasks.length,
  }

  const open = tasks.filter((task) => !task.done)
  const target = activeTask ?? open.find((task) => task.id === picked) ?? defaultTarget(tasks)

  const startFocus = (task: Task) => {
    const left = Math.max(0, Math.ceil((task.minutes * 60_000 - task.focusedMs) / 60_000))
    const switching = timer.status !== "idle" && timer.taskId !== task.id
    tide.startTimer(task.id)
    setPicked(task.id)
    announce(
      `${switching ? "Focus switched to" : "Focus started on"} ${task.title}. ${formatDuration(left)} left of ${formatDuration(task.minutes)}.`,
    )
  }
  const pauseFocus = () => {
    tide.pauseTimer()
    if (activeTask) announce(`Focus paused on ${activeTask.title}.`)
  }
  const resumeFocus = () => {
    tide.resumeTimer()
    if (activeTask) announce(`Focus resumed on ${activeTask.title}.`)
  }
  const stopFocus = () => {
    if (activeTask) {
      const spent = Math.floor(liveFocusedMs(activeTask, timer, Date.now()) / 60_000)
      announce(`Focus stopped. ${formatDuration(spent)} focused on ${activeTask.title}.`)
    }
    tide.stopTimer()
  }

  const openEditor = (task: Task | null, origin: Origin) => {
    setEditor({ open: true, seq: (editor?.seq ?? 0) + 1, task, anchor: toAnchor(origin) })
  }
  const closeEditor = () => setEditor((current) => (current ? { ...current, open: false } : null))
  const submitEditor = (input: TaskInput, task: Task | null) => {
    if (task) {
      tide.update(task.id, input)
      announce(`Saved changes to ${input.title}.`)
    } else {
      drag.markRecent(tide.add(input))
      setInboxOpen(true)
      announce(`Added ${input.title} to the inbox.`)
    }
    closeEditor()
  }
  const confirmRemoval = (task: Task) => {
    tide.remove(task.id)
    announce(`Removed ${task.title}.`)
    setRemoval((current) => (current ? { ...current, open: false } : null))
  }
  const restoreFocus = () => {
    const task = editor?.task
    const trigger = task
      ? document.querySelector<HTMLElement>(`[data-task-menu="${task.id}"]`)
      : null
    return trigger ?? addRef.current
  }
  const restoreAfterRemoval = () => addRef.current

  const actions: TaskActions = {
    toggleDone: (task) => {
      if (!task.done && timer.taskId === task.id) tide.stopTimer()
      tide.toggleDone(task.id)
      announce(task.done ? `${task.title} marked as not done.` : `${task.title} marked as done.`)
    },
    toggleFocus: (task) => {
      if (timer.taskId === task.id && timer.status === "running") pauseFocus()
      else if (timer.taskId === task.id && timer.status === "paused") resumeFocus()
      else startFocus(task)
    },
    edit: (task, origin) => openEditor(task, origin),
    remove: (task, origin) => {
      setRemoval({ open: true, task, anchor: toAnchor(origin) })
    },
    unschedule: (task) => {
      tide.unschedule(task.id)
      drag.markRecent(task.id)
      announce(`${task.title} returned to the inbox.`)
    },
    pointerDown: drag.onPointerDown,
    gripKeyDown: drag.onGripKeyDown,
    gripBlur: drag.onGripBlur,
  }

  const dragId = drag.session?.taskId ?? drag.kbd?.taskId ?? null
  const dragTask = dragId === null ? null : tasks.find((task) => task.id === dragId)
  // Only a pointer drag dims the task it lifts; a keyboard move keeps its focus ring readable.
  const dimmedId = drag.session && drag.live ? drag.session.taskId : null
  const previewStart = drag.kbd?.start ?? (drag.live?.over === "timeline" ? drag.live.start : null)
  const preview: Preview | null =
    dragTask && previewStart !== null
      ? {
          start: previewStart,
          minutes: dragTask.minutes,
          title: dragTask.title,
          conflicts: conflictTitles(tasks, previewStart, dragTask.minutes, dragTask.id),
          keyboard: drag.kbd !== null,
        }
      : null

  const focusPanelProps = wide
    ? {
        hidden: view === "week",
        inert: view === "week",
        role: "region",
        "aria-label": "Focus timer",
        "aria-labelledby": undefined,
        "data-away": view === "week" ? "" : undefined,
      }
    : {}

  return (
    <Tooltip.Provider delay={400} closeDelay={0}>
      <div
        ref={rootRef}
        className={`${shared.tokens} ${styles.root}`}
        data-dragging={drag.session && drag.live ? "" : undefined}
      >
        <Tabs.Root
          render={<main />}
          className={styles.page}
          value={view}
          onValueChange={(value) => setTab(value as View)}
        >
          <p className={styles.brand}>Tide</p>
          <div className={styles.headline}>
            <h1 className={styles.date}>{today ? `${today.weekday} ${today.day}` : "Today"}</h1>
            <p className={styles.month}>{today ? `${today.month} ${today.year}` : " "}</p>
            {wide && view === "week" && timer.status !== "idle" && activeTask ? (
              <RunningNote task={activeTask} timer={timer} />
            ) : null}
          </div>
          <Tabs.List className={styles.tabList} aria-label="Views" activateOnFocus>
            <Tabs.Tab value="plan" className={styles.tab}>
              Plan
            </Tabs.Tab>
            <Tabs.Tab value="focus" className={`${styles.tab} ${styles.focusTab}`}>
              Focus
              <TabClock task={activeTask} timer={timer} />
            </Tabs.Tab>
            <Tabs.Tab value="week" className={styles.tab}>
              Week
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="plan" keepMounted className={styles.planPanel}>
            <div className={styles.inboxSlot}>
              <Inbox
                tasks={unscheduledTasks(tasks)}
                timer={timer}
                wide={wide}
                open={inboxOpen}
                onOpenChange={setInboxOpen}
                onAdd={(origin) => openEditor(null, origin)}
                dropping={drag.live?.over === "inbox" && drag.session?.source === "timeline"}
                dragId={dimmedId}
                recentId={drag.recentId}
                actions={actions}
                hintId={hintId}
                inboxRef={inboxRef}
                addRef={addRef}
              />
            </div>
            <div className={styles.timelineSlot}>
              <Timeline
                tasks={tasks}
                timer={timer}
                now={now}
                preview={preview}
                dragId={dimmedId}
                recentId={drag.recentId}
                summary={summary}
                actions={actions}
                hintId={hintId}
                columnRef={columnRef}
                planeRef={planeRef}
                previewRef={previewRef}
              />
            </div>
          </Tabs.Panel>

          <Tabs.Panel value="focus" keepMounted className={styles.focusPanel} {...focusPanelProps}>
            <FocusPanel
              timer={timer}
              target={target}
              options={open}
              onPick={setPicked}
              onStart={startFocus}
              onPause={pauseFocus}
              onResume={resumeFocus}
              onStop={stopFocus}
            />
          </Tabs.Panel>

          <Tabs.Panel value="week" className={styles.weekPanel}>
            <Week today={summary} />
          </Tabs.Panel>
        </Tabs.Root>

        <p id={hintId} className={shared.srOnly}>
          Press Space or Enter to pick up. Arrow keys move the task by 15 minutes, Page Up and Page
          Down by an hour. Enter places it and Escape cancels.
        </p>
        <output className={shared.srOnly} aria-live="polite" aria-atomic="true">
          {message}
        </output>

        <TaskDialog
          state={editor}
          onClose={closeEditor}
          onSubmit={submitEditor}
          finalFocus={restoreFocus}
        />
        <RemoveDialog
          state={removal}
          onClose={() => setRemoval((current) => (current ? { ...current, open: false } : null))}
          onConfirm={confirmRemoval}
          finalFocus={restoreAfterRemoval}
        />
        {drag.session && drag.live && dragTask ? (
          <DragGhost task={dragTask} session={drag.session} live={drag.live} />
        ) : null}
        {drag.kbd && dragTask ? <KeyboardBar task={dragTask} /> : null}
      </div>
    </Tooltip.Provider>
  )
}

/** The countdown on the Focus tab while a timer is running or paused. */
function TabClock({ task, timer }: { readonly task: Task | null; readonly timer: TimerState }) {
  const progress = useFocusProgress(task, timer)
  if (task === null || timer.status === "idle") return null
  const text =
    progress.overMs > 0 ? `+${countdown(progress.overMs, "down")}` : countdown(progress.remainingMs)
  return (
    <span className={styles.tabClock} aria-hidden="true">
      {text}
    </span>
  )
}

/** A reminder under the headline that a timer runs, shown where the focus panel is hidden. */
function RunningNote({ task, timer }: { readonly task: Task; readonly timer: TimerState }) {
  const progress = useFocusProgress(task, timer)
  const over = progress.overMs > 0
  return (
    <p className={styles.running} data-over={over ? "" : undefined}>
      {timer.status === "paused" ? "Paused on" : "Focusing on"} {task.title}
      <span className={styles.runningClock}>
        {over ? `+${countdown(progress.overMs, "down")}` : countdown(progress.remainingMs)}
      </span>
    </p>
  )
}

/** The task following the pointer while it is dragged, with the time it would land on. */
function DragGhost({
  task,
  session,
  live,
}: {
  readonly task: Task
  readonly session: DragSession
  readonly live: DragLive
}) {
  const note =
    live.over === "timeline" && live.start !== null
      ? clockRange(live.start, task.minutes)
      : live.over === "inbox"
        ? "Inbox"
        : "Not over the timeline"
  // The ghost rides beside the pointer, not under it, so the slot preview stays readable.
  return createPortal(
    <div
      className={`${shared.tokens} ${styles.ghost}`}
      style={{
        width: Math.min(Math.max(session.width, 168), 224),
        translate: `${live.x + 16}px ${live.y - session.grabY}px`,
      }}
      aria-hidden="true"
    >
      <span className={styles.ghostTitle}>
        <Mark category={task.category} />
        <span>{task.title}</span>
      </span>
      <span className={styles.ghostNote}>{note}</span>
    </div>,
    document.body,
  )
}

/** The keys that move a task picked up with the keyboard, shown while it is held. */
function KeyboardBar({ task }: { readonly task: Task }) {
  return createPortal(
    <p className={`${shared.tokens} ${styles.keys}`} aria-hidden="true">
      <strong className={styles.keysTitle}>Moving {task.title}</strong>
      <span>
        <kbd>↑</kbd>
        <kbd>↓</kbd> 15 min
      </span>
      <span>
        <kbd>PgUp</kbd>
        <kbd>PgDn</kbd> 1 h
      </span>
      <span>
        <kbd>Enter</kbd> place
      </span>
      <span>
        <kbd>Esc</kbd> cancel
      </span>
    </p>,
    document.body,
  )
}
