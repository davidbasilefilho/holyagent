"use client"

import "@fontsource-variable/archivo/wdth.css"
import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
} from "@tabler/icons-react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import type { KeyboardEvent, PointerEvent } from "react"
import { createPortal } from "react-dom"

import {
  DAY_END,
  DAY_START,
  PAST_WEEK,
  SLOT_MINUTES,
  categoryLabel,
  clampStart,
  firstFreeStart,
  formatClock,
  formatDuration,
  formatTimer,
  overlapping,
  todaySummary,
  unscheduledTasks,
  type Task,
  type TaskInput,
} from "../../tide/data"
import { useAnnouncer, useFocusProgress, useNowMinutes, useTide } from "../../tide/use-tide"
import { CommandBar, type Status } from "./command-bar"
import { Matrix, type Preview } from "./matrix"
import { findTask, parseCommand, shortDuration, taskAt, type View } from "./model"
import { CommandList, Queue, type QueueAction } from "./queue"
import { Readout, timerFace } from "./readout"
import { RemoveDialog, TaskDialog } from "./task-dialog"
import { Glyph, IconButton, THEME, cx } from "./ui"
import { useDrag, type DropResult } from "./use-drag"
import { Week } from "./week"

import styles from "./punch.module.css"
import ui from "./ui.module.css"

/* The view lives in the address, so a reload or a copied link opens the same screen. */
const viewListeners = new Set<() => void>()

function subscribeView(onChange: () => void): () => void {
  viewListeners.add(onChange)
  window.addEventListener("hashchange", onChange)
  return () => {
    viewListeners.delete(onChange)
    window.removeEventListener("hashchange", onChange)
  }
}

function readView(): View {
  return window.location.hash === "#week" ? "week" : "today"
}

function writeView(view: View) {
  const { pathname, search } = window.location
  window.history.replaceState(
    null,
    "",
    view === "week" ? `${pathname}${search}#week` : `${pathname}${search}`,
  )
  for (const listener of viewListeners) listener()
}

/** The day after the last day of the review. */
const TODAY_DATE = (PAST_WEEK.at(-1)?.date ?? 13) + 1

interface DialogState {
  readonly open: boolean
  readonly mode: "add" | "edit"
  readonly id: string | null
  readonly start: number | null
}

interface HeldState {
  readonly taskId: string
  /** The control to give focus back to when the pick-up is cancelled. */
  readonly returnTo: HTMLElement | null
}

interface RemoveState {
  readonly open: boolean
  readonly id: string
  readonly title: string
  readonly scheduled: boolean
}

function nowSnapped(): number {
  const date = new Date()
  return Math.ceil((date.getHours() * 60 + date.getMinutes()) / SLOT_MINUTES) * SLOT_MINUTES
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high)
}

/** Vision 4: a keyboard-first punch-card planner. */
export function Punch() {
  const tide = useTide()
  const { tasks, timer, activeTask } = tide
  const progress = useFocusProgress(activeTask, timer)
  const now = useNowMinutes()
  const { message, announce } = useAnnouncer()
  const view = useSyncExternalStore(subscribeView, readView, (): View => "today")

  const [selectedId, setSelectedId] = useState<string | null>("t-onboarding")
  const [cursor, setCursor] = useState(9 * 60)
  const [gridFocused, setGridFocused] = useState(false)
  const [held, setHeld] = useState<HeldState | null>(null)
  const [dialog, setDialog] = useState<DialogState>({
    open: false,
    mode: "add",
    id: null,
    start: null,
  })
  const [removing, setRemoving] = useState<RemoveState | null>(null)
  const [command, setCommand] = useState("")
  const [status, setStatus] = useState<Status | null>(null)

  const inputRef = useRef<HTMLInputElement>(null)
  const gridRef = useRef<HTMLTableElement>(null)
  const cellsRef = useRef<HTMLDivElement>(null)
  const queueRef = useRef<HTMLElement>(null)
  const statusTimer = useRef(0)

  const selected = tasks.find((task) => task.id === selectedId) ?? null
  const heldTask = held ? (tasks.find((task) => task.id === held.taskId) ?? null) : null
  const queue = unscheduledTasks(tasks)

  /* ------------------------------------------------------------- messages */

  function say(text: string, error = false) {
    announce(text)
    setStatus({ text, error })
    window.clearTimeout(statusTimer.current)
    statusTimer.current = window.setTimeout(() => setStatus(null), error ? 14_000 : 8_000)
  }

  function focusCell(minutes: number) {
    gridRef.current?.querySelector<HTMLElement>(`[data-slot="${minutes}"]`)?.focus()
  }

  function describeSlot(task: Task, start: number): string {
    const clash = overlapping(tasks, start, task.minutes, task.id)
    const range = `${formatClock(start)} to ${formatClock(start + task.minutes)}`
    return clash.length > 0
      ? `${range}. Overlaps ${clash.map((item) => item.title).join(" and ")}.`
      : `${range}. Free.`
  }

  /* ------------------------------------------------------------ task work */

  function nextFree(task: Task): number | null {
    const from = clamp(nowSnapped(), DAY_START, DAY_END - SLOT_MINUTES)
    return (
      firstFreeStart(tasks, task.minutes, from, task.id) ??
      firstFreeStart(tasks, task.minutes, DAY_START, task.id)
    )
  }

  function placeInNextFree(task: Task): boolean {
    const start = nextFree(task)
    if (start === null) {
      say(`No free ${formatDuration(task.minutes)} slot is left on the card today.`, true)
      return false
    }
    tide.schedule(task.id, start)
    setSelectedId(task.id)
    setCursor(start)
    say(`${task.title} placed at ${formatClock(start)}.`)
    return true
  }

  function startTask(task: Task) {
    let placed = ""
    if (task.start === null) {
      const start = nextFree(task)
      if (start !== null) {
        tide.schedule(task.id, start)
        setCursor(start)
        placed = ` Placed on the card at ${formatClock(start)}.`
      }
    }
    tide.startTimer(task.id)
    setSelectedId(task.id)
    const left = Math.max(0, task.minutes * 60_000 - task.focusedMs)
    say(`Focus started on ${task.title}, ${formatTimer(left)} left.${placed}`)
  }

  function pauseTimer() {
    if (timer.status !== "running" || !activeTask) return say("Nothing is running to pause.", true)
    tide.pauseTimer()
    say(`Paused ${activeTask.title}.`)
  }

  function resumeTimer() {
    if (timer.status !== "paused" || !activeTask) return say("Nothing is paused to resume.", true)
    tide.resumeTimer()
    say(`Resumed ${activeTask.title}.`)
  }

  function stopTimer() {
    if (timer.status === "idle" || !activeTask) return say("The timer is not running.", true)
    const focused = formatDuration(Math.round(progress.focusedMs / 60_000))
    tide.stopTimer()
    say(`Stopped. ${activeTask.title} has ${focused} of focus today.`)
  }

  function toggleDone(task: Task) {
    tide.toggleDone(task.id)
    say(task.done ? `${task.title} marked not done.` : `${task.title} marked done.`)
  }

  function unschedule(task: Task) {
    tide.unschedule(task.id)
    say(`${task.title} is back in the queue.`)
  }

  function openAdd(start: number | null) {
    setDialog({ open: true, mode: "add", id: null, start })
  }

  function openEdit(task: Task) {
    setDialog({ open: true, mode: "edit", id: task.id, start: task.start })
  }

  function askRemove(task: Task) {
    setRemoving({ open: true, id: task.id, title: task.title, scheduled: task.start !== null })
  }

  function submitDialog(input: TaskInput) {
    if (dialog.mode === "add") {
      const id = tide.add(input, dialog.start)
      setSelectedId(id)
      say(
        dialog.start === null
          ? `Added ${input.title} to the queue, ${formatDuration(input.minutes)}.`
          : `Added ${input.title} at ${formatClock(dialog.start)}, ${formatDuration(input.minutes)}.`,
      )
    } else if (dialog.id !== null) {
      tide.update(dialog.id, input)
      say(`Saved ${input.title.trim()}.`)
    }
    setDialog({ ...dialog, open: false })
  }

  function confirmRemove() {
    if (!removing) return
    tide.remove(removing.id)
    if (selectedId === removing.id) setSelectedId(null)
    if (held?.taskId === removing.id) setHeld(null)
    say(`Removed ${removing.title}.`)
    setRemoving({ ...removing, open: false })
  }

  /* -------------------------------------------------------------- commands */

  /** Runs one typed command; returns whether it worked, so the field clears only then. */
  function runCommand(text: string): boolean {
    const parsed = parseCommand(text)
    if (!parsed) return false
    if (parsed.kind === "error") {
      say(parsed.message, true)
      return false
    }
    const target = (query: string): Task | null => {
      const task = query ? findTask(tasks, query) : selected
      if (!task) {
        say(
          query
            ? `No task matches "${query}". Use a word from its title.`
            : "Select a task first, or name one, such as: start invoices",
          true,
        )
      }
      return task
    }
    switch (parsed.kind) {
      case "add": {
        const start = parsed.at === null ? null : clampStart(parsed.at, parsed.minutes)
        if (start !== null) {
          const clash = overlapping(tasks, start, parsed.minutes)
          if (clash.length > 0) {
            say(
              `${formatClock(start)} is taken by ${clash.map((item) => item.title).join(" and ")}. Add it without a time, or pick another.`,
              true,
            )
            return false
          }
        }
        const id = tide.add(
          { title: parsed.title, minutes: parsed.minutes, category: parsed.category },
          start,
        )
        setSelectedId(id)
        say(
          `Added ${parsed.title}, ${formatDuration(parsed.minutes)}, ${categoryLabel(parsed.category)}, ${
            start === null ? "in the queue" : `at ${formatClock(start)}`
          }.`,
        )
        return true
      }
      case "start": {
        const task = target(parsed.query)
        if (!task) return false
        startTask(task)
        return true
      }
      case "pause":
        pauseTimer()
        return timer.status === "running"
      case "resume":
        resumeTimer()
        return timer.status === "paused"
      case "stop":
        stopTimer()
        return timer.status !== "idle"
      case "done": {
        const task = target(parsed.query)
        if (!task) return false
        if (task.done) {
          say(`${task.title} is already done.`)
          return true
        }
        toggleDone(task)
        return true
      }
      case "edit": {
        const task = target(parsed.query)
        if (!task) return false
        openEdit(task)
        return true
      }
      case "remove": {
        const task = target(parsed.query)
        if (!task) return false
        askRemove(task)
        return true
      }
      case "schedule": {
        const task = target(parsed.query)
        if (!task) return false
        if (parsed.at === null) return placeInNextFree(task)
        const start = clampStart(parsed.at, task.minutes)
        const clash = overlapping(tasks, start, task.minutes, task.id)
        if (clash.length > 0) {
          say(
            `${formatClock(start)} is taken by ${clash.map((item) => item.title).join(" and ")}.`,
            true,
          )
          return false
        }
        tide.schedule(task.id, start)
        setCursor(start)
        setSelectedId(task.id)
        say(`${task.title} placed at ${formatClock(start)}.`)
        return true
      }
      case "unschedule": {
        const task = target(parsed.query)
        if (!task) return false
        if (task.start === null) {
          say(`${task.title} is already in the queue.`)
          return true
        }
        unschedule(task)
        return true
      }
      case "view":
        writeView(parsed.view)
        say(parsed.view === "week" ? "Weekly review." : "Today.")
        return true
    }
  }

  function submitCommand(text: string) {
    if (runCommand(text)) setCommand("")
  }

  function pickCommand(verb: string) {
    if (["pause", "resume", "stop", "week", "today"].includes(verb)) {
      runCommand(verb)
      return
    }
    setCommand(`${verb} `)
    inputRef.current?.focus()
  }

  /* ----------------------------------------------------- keyboard on the card */

  function moveCursor(next: number) {
    const size = heldTask ? heldTask.minutes : SLOT_MINUTES
    const target = clamp(Math.round(next / SLOT_MINUTES) * SLOT_MINUTES, DAY_START, DAY_END - size)
    setCursor(target)
    focusCell(target)
    if (heldTask) {
      announce(describeSlot(heldTask, target))
      // A refusal belongs to the slot it came from; the preview and the live region speak for the new one.
      window.clearTimeout(statusTimer.current)
      setStatus(null)
    } else {
      const task = taskAt(tasks, target)
      if (task) setSelectedId(task.id)
    }
  }

  function pickUp(task: Task, returnTo: HTMLElement | null) {
    const from =
      task.start ??
      firstFreeStart(tasks, task.minutes, cursor, task.id) ??
      clampStart(cursor, task.minutes)
    setHeld({ taskId: task.id, returnTo })
    setSelectedId(task.id)
    setCursor(from)
    focusCell(from)
    announce(
      `Picked up ${task.title}, ${formatDuration(task.minutes)}. ${describeSlot(task, from)} Arrow keys move it by 15 minutes, up and down by an hour. Enter places it. Escape cancels.`,
    )
  }

  function dropHeld() {
    if (!heldTask) return
    const clash = overlapping(tasks, cursor, heldTask.minutes, heldTask.id)
    if (clash.length > 0) {
      say(
        `Cannot place ${heldTask.title} at ${formatClock(cursor)}: it overlaps ${clash.map((item) => item.title).join(" and ")}. Move it and try again.`,
        true,
      )
      return
    }
    tide.schedule(heldTask.id, cursor)
    setHeld(null)
    say(
      `Placed ${heldTask.title} from ${formatClock(cursor)} to ${formatClock(cursor + heldTask.minutes)}.`,
    )
  }

  function cancelHold() {
    if (!heldTask || !held) return
    setHeld(null)
    const was = heldTask.start === null ? "stays in the queue" : "stays where it was"
    announce(`Cancelled. ${heldTask.title} ${was}.`)
    if (held.returnTo) held.returnTo.focus()
    else focusCell(cursor)
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLTableElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const row = Math.floor((cursor - DAY_START) / 60) * 60 + DAY_START
    const moves: Record<string, number> = {
      ArrowLeft: cursor - SLOT_MINUTES,
      ArrowRight: cursor + SLOT_MINUTES,
      ArrowUp: cursor - 60,
      ArrowDown: cursor + 60,
      Home: row,
      End: row + 60 - SLOT_MINUTES,
      PageUp: cursor - 240,
      PageDown: cursor + 240,
    }
    const move = moves[event.key]
    if (move !== undefined) {
      event.preventDefault()
      moveCursor(move)
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      if (heldTask) dropHeld()
      else {
        const task = taskAt(tasks, cursor)
        if (task) pickUp(task, null)
        else openAdd(cursor)
      }
    } else if (event.key === "Escape" && heldTask) {
      event.preventDefault()
      cancelHold()
    } else if ((event.key === "Delete" || event.key === "Backspace") && !heldTask) {
      const task = taskAt(tasks, cursor)
      if (task) {
        event.preventDefault()
        askRemove(task)
      }
    }
  }

  /* ----------------------------------------------------------- pointer drag */

  const { drag, begin } = useDrag({
    cellsRef,
    queueRef,
    onTap: (task, source) => {
      setSelectedId(task.id)
      if (source === "matrix" && task.start !== null) {
        setCursor(task.start)
        focusCell(task.start)
      }
    },
    onDrop: (result: DropResult) => {
      const { task, source, start, clash, overQueue } = result
      if (overQueue) {
        if (source === "matrix") unschedule(task)
        return
      }
      if (start === null) {
        announce(`${task.title} was dropped outside the card and stays where it was.`)
        return
      }
      if (clash.length > 0) {
        say(
          `${task.title} was not placed: ${formatClock(start)} overlaps ${clash.map((item) => item.title).join(" and ")}.`,
          true,
        )
        return
      }
      if (task.start === start) return
      tide.schedule(task.id, start)
      setSelectedId(task.id)
      setCursor(start)
      say(`${task.title} ${source === "queue" ? "placed" : "moved"} to ${formatClock(start)}.`)
    },
  })

  const dragTask = drag ? (tasks.find((task) => task.id === drag.taskId) ?? null) : null
  const preview: Preview | null =
    drag && dragTask && drag.start !== null
      ? { task: dragTask, start: drag.start, clash: drag.clash }
      : heldTask
        ? {
            task: heldTask,
            start: cursor,
            clash: overlapping(tasks, cursor, heldTask.minutes, heldTask.id),
          }
        : null

  function queueAction(action: QueueAction, task: Task) {
    if (action === "place") placeInNextFree(task)
    else if (action === "start") startTask(task)
    else if (action === "edit") openEdit(task)
    else if (action === "done") toggleDone(task)
    else askRemove(task)
  }

  /* ------------------------------------------------------- global shortcuts */

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (
        target instanceof Element &&
        target.closest(
          "input, textarea, select, [contenteditable='true'], [role='dialog'], [role='alertdialog'], [role='menu']",
        )
      ) {
        return
      }
      if (event.key === "/") {
        event.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      } else if (event.key === "n") {
        event.preventDefault()
        setDialog({ open: true, mode: "add", id: null, start: null })
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  /* Announce the moment the planned time runs out, without polling. */
  const activeTitle = activeTask?.title ?? ""
  const activeBase = activeTask?.focusedMs ?? 0
  const activePlanned = (activeTask?.minutes ?? 0) * 60_000
  useEffect(() => {
    if (timer.status !== "running" || timer.runningSince === null) return
    const left = activePlanned - activeBase - (Date.now() - timer.runningSince)
    if (left <= 0) return
    const id = window.setTimeout(
      () => announce(`${activeTitle} has used its planned time. Overtime starts now.`),
      left,
    )
    return () => window.clearTimeout(id)
  }, [timer.status, timer.runningSince, activeTitle, activeBase, activePlanned, announce])

  /* ----------------------------------------------------------------- render */

  const summary = todaySummary(tasks)
  const liveExtraMs =
    activeTask && timer.status === "running" ? progress.focusedMs - activeTask.focusedMs : 0
  const focusedToday = summary.focusedMinutes + Math.round(liveExtraMs / 60_000)
  const shown = activeTask ?? selected
  const face = timerFace(shown, activeTask, progress)

  const readout = (
    <div className={styles.readoutSlot}>
      <Readout
        selected={selected}
        active={activeTask}
        timer={timer}
        progress={progress}
        onStart={(id) => {
          const task = tasks.find((item) => item.id === id)
          if (task) startTask(task)
        }}
        onPause={pauseTimer}
        onResume={resumeTimer}
        onStop={stopTimer}
        onToggleDone={(id) => {
          const task = tasks.find((item) => item.id === id)
          if (task) toggleDone(task)
        }}
        onEdit={(id) => {
          const task = tasks.find((item) => item.id === id)
          if (task) openEdit(task)
        }}
        onRemove={(id) => {
          const task = tasks.find((item) => item.id === id)
          if (task) askRemove(task)
        }}
        onUnschedule={(id) => {
          const task = tasks.find((item) => item.id === id)
          if (task) unschedule(task)
        }}
        onPlace={(id) => {
          const task = tasks.find((item) => item.id === id)
          if (task) placeInNextFree(task)
        }}
      />
    </div>
  )

  return (
    <Tooltip.Provider delay={400}>
      <div className={cx(THEME, styles.root)} data-dragging={drag ? "" : undefined}>
        <CommandBar
          value={command}
          onChange={setCommand}
          onRun={submitCommand}
          onLeave={() => {
            inputRef.current?.blur()
            focusCell(cursor)
          }}
          inputRef={inputRef}
          status={status}
          onDismissStatus={() => setStatus(null)}
          view={view}
          timerStatus={timer.status}
          hasSelection={selected !== null}
          onAdd={() => openAdd(null)}
        />

        <Tabs.Root value={view} onValueChange={(next) => writeView(next as View)}>
          <div className={styles.dateRow}>
            <h1 className={styles.date}>
              {view === "week" ? (
                "Last week"
              ) : (
                <>
                  <span className={ui.sr}>Today, </span>Mon {TODAY_DATE}
                </>
              )}
            </h1>
            {view === "today" && (
              <dl className={styles.summary}>
                <div>
                  <dt>Planned</dt>
                  <dd>{shortDuration(summary.plannedMinutes)}</dd>
                </div>
                <div>
                  <dt>Focused</dt>
                  <dd>{shortDuration(focusedToday)}</dd>
                </div>
                <div>
                  <dt>Done</dt>
                  <dd>
                    {summary.tasksDone} of {tasks.length}
                  </dd>
                </div>
              </dl>
            )}
            <Tabs.List className={styles.tabs} aria-label="View">
              <Tabs.Tab value="today" className={styles.tab}>
                Today
              </Tabs.Tab>
              <Tabs.Tab value="week" className={styles.tab}>
                Week review
              </Tabs.Tab>
            </Tabs.List>
          </div>

          <Tabs.Panel value="today" className={styles.today} tabIndex={-1}>
            <div className={styles.left}>
              <div className={styles.queueSlot}>
                <Queue
                  tasks={queue}
                  selectedId={selectedId}
                  draggingId={drag && drag.source === "queue" ? drag.taskId : null}
                  accepting={drag?.source === "matrix"}
                  overQueue={drag?.overQueue ?? false}
                  panelRef={queueRef}
                  onSelect={setSelectedId}
                  onToggleDone={(id) => {
                    const task = tasks.find((item) => item.id === id)
                    if (task) toggleDone(task)
                  }}
                  onPickUp={pickUp}
                  onPointerDown={(event: PointerEvent, task: Task) =>
                    begin(event, task, tasks, "queue")
                  }
                  onAction={queueAction}
                />
              </div>
              <div className={styles.commandSlot}>
                <CommandList command={command} onPick={pickCommand} />
              </div>
            </div>

            <div className={styles.matrixSlot}>
              <Matrix
                tasks={tasks}
                activeId={activeTask?.id ?? null}
                timerStatus={timer.status}
                progress={progress}
                selectedId={selectedId}
                cursor={cursor}
                gridFocused={gridFocused}
                held={heldTask}
                preview={preview}
                ghostId={drag?.source === "matrix" ? drag.taskId : null}
                now={now}
                gridRef={gridRef}
                cellsRef={cellsRef}
                onGridKeyDown={onGridKeyDown}
                onGridFocusChange={setGridFocused}
                onCellClick={(minutes) => {
                  const next = heldTask
                    ? clamp(minutes, DAY_START, DAY_END - heldTask.minutes)
                    : minutes
                  setCursor(next)
                  focusCell(next)
                  if (heldTask) announce(describeSlot(heldTask, next))
                }}
                onTaskPointerDown={(event, task) => begin(event, task, tasks, "matrix")}
                onPlaceHeld={dropHeld}
                onCancelHold={cancelHold}
              />
            </div>

            {readout}
          </Tabs.Panel>

          <Tabs.Panel value="week" className={styles.weekPanel} tabIndex={-1}>
            <div className={styles.weekSlot}>
              <Week tasks={tasks} />
            </div>
            {readout}
          </Tabs.Panel>
        </Tabs.Root>

        <section className={styles.bottom} aria-label="Focus timer controls">
          {timer.status === "running" ? (
            <IconButton
              label="Pause focus"
              bordered
              className={styles.bottomButton}
              onClick={pauseTimer}
            >
              <IconPlayerPauseFilled size={22} aria-hidden="true" />
            </IconButton>
          ) : timer.status === "paused" ? (
            <IconButton
              label="Resume focus"
              bordered
              className={styles.bottomButton}
              onClick={resumeTimer}
            >
              <IconPlayerPlayFilled size={22} aria-hidden="true" />
            </IconButton>
          ) : (
            <IconButton
              label="Start focus"
              bordered
              className={styles.bottomButton}
              disabled={!shown}
              onClick={() => shown && startTask(shown)}
            >
              <IconPlayerPlayFilled size={22} aria-hidden="true" />
            </IconButton>
          )}
          <IconButton
            label="Stop focus"
            bordered
            className={styles.bottomButton}
            disabled={timer.status === "idle"}
            onClick={stopTimer}
          >
            <IconPlayerStopFilled size={22} aria-hidden="true" />
          </IconButton>
          <p className={styles.mini}>
            <span className={styles.miniTitle}>{shown ? shown.title : "No task selected"}</span>
            <span className={styles.miniState}>
              {timer.status === "running"
                ? "Running"
                : timer.status === "paused"
                  ? "Paused"
                  : shown
                    ? "Ready"
                    : ""}
            </span>
          </p>
          <p
            className={styles.miniDigits}
            data-over={face.overMs > 0 || undefined}
            aria-hidden="true"
          >
            {face.digits}
          </p>
        </section>

        <output aria-live="polite" className={ui.sr}>
          {message}
        </output>

        <TaskDialog
          open={dialog.open}
          mode={dialog.mode}
          task={dialog.id === null ? null : (tasks.find((task) => task.id === dialog.id) ?? null)}
          start={dialog.start}
          tasks={tasks}
          onClose={() => setDialog({ ...dialog, open: false })}
          onSubmit={submitDialog}
        />
        <RemoveDialog
          open={removing?.open ?? false}
          title={removing?.title ?? ""}
          scheduled={removing?.scheduled ?? false}
          onClose={() => removing && setRemoving({ ...removing, open: false })}
          onConfirm={confirmRemove}
        />

        {drag &&
          dragTask &&
          createPortal(
            <div
              className={cx(THEME, styles.ghost)}
              style={{
                // Past the middle of the screen the ghost trails to the left of the pointer. The clamp keeps
                // it inside the viewport either way; 100% is the ghost's own width.
                transform: `translate3d(clamp(8px, ${
                  drag.x > window.innerWidth * 0.5
                    ? `calc(${drag.x - 14}px - 100%)`
                    : `${drag.x + 14}px`
                }, calc(100vw - 100% - 8px)), ${drag.y + 14}px, 0)`,
              }}
            >
              <Glyph category={dragTask.category} size={12} />
              <span className={styles.ghostTitle}>{dragTask.title}</span>
              <span className={styles.ghostLength}>{formatDuration(dragTask.minutes)}</span>
            </div>,
            document.body,
          )}
      </div>
    </Tooltip.Provider>
  )
}
