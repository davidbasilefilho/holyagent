"use client"

import "@fontsource-variable/space-grotesk"
import { Tabs } from "@base-ui/react/tabs"
import { IconCalendarEvent, IconCalendarWeek, IconMoonStars } from "@tabler/icons-react"
import { useRef, useState } from "react"
import type { MouseEvent, PointerEvent } from "react"

import {
  categoryLabel,
  firstFreeStart,
  formatDuration,
  formatTimer,
  scheduledTasks,
  unscheduledTasks,
  type Task,
  type TaskInput,
} from "../../tide/data"
import {
  useAnnouncer,
  useFocusProgress,
  usePrefersReducedMotion,
  useTide,
  type TimerState,
} from "../../tide/use-tide"
import { Dial } from "./dial"
import { describeSlot, minutesToAngle, shortestTurn } from "./geometry"
import { Agenda, UnscheduledList } from "./lists"
import { Panel } from "./panel"
import { RemoveDialog, TaskDialog, type Origin } from "./task-dialog"
import { useDialDrag } from "./use-dial-drag"
import { Week } from "./week"

import styles from "./nocturne.module.css"
import theme from "./theme.module.css"

const PICKUP_HINT = "nocturne-pickup"

/** Where a button sits relative to the middle of the viewport, so a dialog can grow out of it. */
function originOf(event: MouseEvent<HTMLElement>): Origin {
  const box = event.currentTarget.getBoundingClientRect()
  return {
    x: box.left + box.width / 2 - window.innerWidth / 2,
    y: box.top + box.height / 2 - window.innerHeight / 2,
  }
}

interface DialogState {
  readonly open: boolean
  readonly task: Task | null
}

/** Vision 3, Nocturne: the day as a clock face at night. */
export function Nocturne() {
  const tide = useTide()
  const { tasks, timer, activeTask } = tide
  const { message, announce } = useAnnouncer()
  const reducedMotion = usePrefersReducedMotion()

  const [view, setView] = useState("today")
  const [selectedId, setSelectedId] = useState<string | null>("t-onboarding")
  const [rotation, setRotation] = useState(0)
  const [origin, setOrigin] = useState<Origin>({ x: 0, y: 0 })
  const [taskDialog, setTaskDialog] = useState<DialogState>({ open: false, task: null })
  const [removeDialog, setRemoveDialog] = useState<DialogState>({ open: false, task: null })

  const dialRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLElement>(null)

  const scheduled = scheduledTasks(tasks)
  const unscheduled = unscheduledTasks(tasks)
  const selected = tasks.find((task) => task.id === selectedId) ?? null

  /** Selects a task and, when motion is welcome, turns the dial to bring its arc to the top. */
  function select(id: string, turn = true) {
    setSelectedId(id)
    if (!turn) return
    const task = tasks.find((item) => item.id === id)
    if (reducedMotion) {
      setRotation(0)
    } else if (task && task.start !== null) {
      const mid = minutesToAngle(task.start + task.minutes / 2)
      setRotation((current) => current + shortestTurn(current, -mid))
    }
  }

  const drag = useDialDrag({
    tasks,
    dialRef,
    listRef,
    rotation,
    reducedMotion,
    schedule: tide.schedule,
    unschedule: tide.unschedule,
    select,
    announce,
  })

  function place(id: string) {
    const task = tasks.find((item) => item.id === id)
    if (!task) return
    const start = firstFreeStart(tasks, task.minutes)
    if (start === null) {
      announce(`There is no free slot left on the dial for ${task.title}.`)
      return
    }
    tide.schedule(id, start)
    announce(`Placed ${task.title}, ${describeSlot(start, task.minutes)}.`)
  }

  function unschedule(id: string) {
    const task = tasks.find((item) => item.id === id)
    tide.unschedule(id)
    if (task) announce(`${task.title} is back in the unscheduled list.`)
  }

  function toggle(id: string) {
    const task = tasks.find((item) => item.id === id)
    tide.toggleDone(id)
    if (task) announce(`${task.title} marked ${task.done ? "not done" : "done"}.`)
  }

  function start(id: string) {
    const task = tasks.find((item) => item.id === id)
    tide.startTimer(id)
    if (task) {
      announce(`Focus started on ${task.title}. ${formatDuration(task.minutes)} planned.`)
    }
  }

  function pause() {
    tide.pauseTimer()
    if (activeTask) announce(`Focus paused on ${activeTask.title}.`)
  }

  function resume() {
    tide.resumeTimer()
    if (activeTask) announce(`Focus resumed on ${activeTask.title}.`)
  }

  function stop() {
    tide.stopTimer()
    if (activeTask) announce(`Focus stopped on ${activeTask.title}. The time is banked.`)
  }

  function save(input: TaskInput) {
    const editing = taskDialog.task
    if (editing) {
      tide.update(editing.id, input)
      announce(`Saved ${input.title.trim()}.`)
    } else {
      const id = tide.add(input)
      select(id, false)
      announce(
        `Added ${input.title.trim()}, ${formatDuration(input.minutes)}, ${categoryLabel(input.category)}. It is in the unscheduled list.`,
      )
    }
    setTaskDialog((current) => ({ ...current, open: false }))
  }

  function confirmRemove(id: string) {
    const task = tasks.find((item) => item.id === id)
    tide.remove(id)
    if (selectedId === id) setSelectedId(null)
    setRemoveDialog((current) => ({ ...current, open: false }))
    if (task) announce(`Removed ${task.title}.`)
  }

  function openAdd(event: MouseEvent<HTMLElement>) {
    setOrigin(originOf(event))
    setTaskDialog({ open: true, task: null })
  }

  function openEdit(event: MouseEvent<HTMLElement>) {
    if (!selected) return
    setOrigin(originOf(event))
    setTaskDialog({ open: true, task: selected })
  }

  function openRemove(event: MouseEvent<HTMLElement>) {
    if (!selected) return
    setOrigin(originOf(event))
    setRemoveDialog({ open: true, task: selected })
  }

  const rowHandlers = {
    describedBy: PICKUP_HINT,
    onSelect: select,
    onToggle: toggle,
    onPointerDown: (event: PointerEvent, id: string) => {
      const source = scheduled.some((task) => task.id === id) ? "ring" : "list"
      drag.beginPointer(event, id, source)
    },
    onKeyDown: drag.keyDown,
    onKeyUp: drag.keyUp,
    onBlur: drag.blur,
  }

  const removedTask = removeDialog.task
  const removedGone = removedTask !== null && !tasks.some((task) => task.id === removedTask.id)
  const floatingTask = drag.floating
    ? tasks.find((task) => task.id === drag.floating?.id)
    : undefined

  return (
    <Tabs.Root
      value={view}
      onValueChange={(next) => setView(String(next))}
      className={`${theme.theme} ${styles.root}`}
      data-dragging={drag.floating ? "" : undefined}
    >
      <header className={styles.header}>
        <p className={styles.brand}>
          <IconMoonStars size={26} aria-hidden="true" />
          Tide
        </p>
        <FocusChip activeTask={activeTask} timer={timer} />
        <Tabs.List className={styles.tabs} aria-label="Views">
          <Tabs.Tab value="today" className={styles.tab}>
            <IconCalendarEvent size={20} aria-hidden="true" />
            Today
          </Tabs.Tab>
          <Tabs.Tab value="week" className={styles.tab}>
            <IconCalendarWeek size={20} aria-hidden="true" />
            Week
          </Tabs.Tab>
          <Tabs.Indicator className={styles.indicator} />
        </Tabs.List>
      </header>

      <h1 className={theme.hidden}>{view === "today" ? "Today" : "The past week"}</h1>

      <Tabs.Panel value="today" className={styles.today} tabIndex={-1}>
        <div className={styles.todayGrid}>
          <div className={styles.dialArea}>
            <Dial
              dialRef={dialRef}
              tasks={tasks}
              scheduled={scheduled}
              timer={timer}
              activeTask={activeTask}
              selected={selected}
              rotation={rotation}
              preview={drag.preview}
              movingId={drag.movingId}
              dragging={drag.floating !== null}
              describedBy={PICKUP_HINT}
              onSelect={select}
              onPointerDown={(event, id) => drag.beginPointer(event, id, "ring")}
              onKeyDown={drag.keyDown}
              onKeyUp={drag.keyUp}
              onBlur={drag.blur}
            />
          </div>
          <div className={styles.panelArea}>
            <Panel
              task={selected}
              activeTask={activeTask}
              timer={timer}
              canPlace={selected ? firstFreeStart(tasks, selected.minutes) !== null : false}
              onToggle={toggle}
              onEdit={openEdit}
              onRemove={openRemove}
              onPlace={place}
              onUnschedule={unschedule}
              onStart={start}
              onPause={pause}
              onResume={resume}
              onStop={stop}
            />
          </div>
          <div className={styles.unscheduledArea}>
            <UnscheduledList
              listRef={listRef}
              tasks={unscheduled}
              selectedId={selectedId}
              movingId={drag.movingId}
              dropTarget={drag.unscheduleTarget}
              onAdd={openAdd}
              {...rowHandlers}
            />
          </div>
          <div className={styles.agendaArea}>
            <Agenda
              tasks={scheduled}
              selectedId={selectedId}
              movingId={drag.movingId}
              {...rowHandlers}
            />
          </div>
        </div>
      </Tabs.Panel>

      <Tabs.Panel value="week" className={styles.weekPanel} tabIndex={-1}>
        <div className={styles.weekStage}>
          <Week tasks={tasks} announce={announce} />
        </div>
      </Tabs.Panel>

      <p id={PICKUP_HINT} className={theme.hidden}>
        Press Space to pick this task up. Arrow keys then move it by 15 minutes, or by an hour with
        Shift. Enter or Space places it and Escape cancels.
      </p>
      <output className={theme.hidden} aria-live="polite" aria-atomic="true">
        {message}
      </output>

      {drag.floating && floatingTask && (
        <div
          className={`${styles.pill} ${theme.cat}`}
          data-category={floatingTask.category}
          data-side={drag.floating.side}
          style={{ transform: `translate(${drag.floating.x}px, ${drag.floating.y}px)` }}
          aria-hidden="true"
        >
          <span className={styles.pillText}>
            {floatingTask.title}
            <span className={styles.pillMeta}>{formatDuration(floatingTask.minutes)}</span>
          </span>
        </div>
      )}

      <TaskDialog
        open={taskDialog.open}
        task={taskDialog.task}
        tasks={tasks}
        origin={origin}
        onClose={() => setTaskDialog((current) => ({ ...current, open: false }))}
        onSave={save}
      />
      <RemoveDialog
        open={removeDialog.open}
        task={removeDialog.task}
        taskGone={removedGone}
        origin={origin}
        onClose={() => setRemoveDialog((current) => ({ ...current, open: false }))}
        onConfirm={confirmRemove}
      />
    </Tabs.Root>
  )
}

/** A running session stays visible in the header on every view. */
function FocusChip({
  activeTask,
  timer,
}: {
  readonly activeTask: Task | null
  readonly timer: TimerState
}) {
  const progress = useFocusProgress(activeTask, timer)
  if (!activeTask) return null
  const paused = timer.status === "paused"
  return (
    <p className={styles.chip} data-paused={paused || undefined}>
      <span className={styles.chipLabel}>{paused ? "Paused" : "Focusing"}</span>
      <span className={styles.chipTime}>
        {progress.overMs > 0
          ? `+${formatTimer(progress.overMs)}`
          : formatTimer(progress.remainingMs)}
      </span>
    </p>
  )
}
