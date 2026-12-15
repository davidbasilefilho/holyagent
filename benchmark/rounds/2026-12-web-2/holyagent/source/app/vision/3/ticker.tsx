"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Tooltip } from "@base-ui/react/tooltip"
import { useEffect, useRef, useState, type KeyboardEvent } from "react"

import { DAY_END_MIN, DAY_START_MIN, SNAP_MIN, type Task } from "../../_tide/data"
import {
  useAnnouncer,
  useKeyboardPlacement,
  usePointerDrag,
  type PointerDrag,
} from "../../_tide/drag"
import { timerRunSec, useTide, type Timer } from "../../_tide/store"
import { clamp, formatClock, minuteOfDay, placeStart, speakDuration } from "../../_tide/time"
import { Actions } from "./actions"
import { CommandBar, StatusBar, type FocusAction } from "./chrome"
import { HelpDialog, TaskDialog, type TaskValues } from "./dialogs"
import { GHOST_GRAB_X, PX_PER_MIN, TRACK_PAD_PX, minuteToPx, nextUp } from "./lib"
import { Queue } from "./queue"
import { Review } from "./review"
import { DragGhost, Timeline, type Preview, type Stamp } from "./timeline"
import { PortalRootProvider, cx } from "./ui"

import styles from "./ticker.module.css"

type View = "today" | "week"

type EditorTarget = { readonly mode: "new" } | { readonly mode: "edit"; readonly taskId: string }

/** What the last removal took away, so Undo can bring it back. */
interface Removed {
  readonly title: string
  readonly notes: string
  readonly tag: Task["tag"]
  readonly durationMin: number
  readonly start: number | null
}

/** Asks the page to move focus to a task's block or row once it has rendered. */
interface FocusRequest {
  readonly id: string
  readonly n: number
}

/** Pixels from an edge where a drag starts to scroll, and the fastest scroll per frame. */
const EDGE_PX = 72
const MAX_SCROLL_PX = 14

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      "input, textarea, select, [contenteditable], [role='combobox'], [role='spinbutton'], [role='textbox']",
    ) !== null
  )
}

/** The block or queue row of a task, or null when it is not on the page. */
function findItem(root: HTMLElement | null, id: string): HTMLElement | null {
  return (
    root?.querySelector<HTMLElement>(`[data-task-item][data-task-id="${CSS.escape(id)}"]`) ?? null
  )
}

/**
 * Scrolls the track so the current time sits a third of the way in. Returns the minute of the day
 * and whether it is on the track; outside the day the track stays where it is.
 */
function scrollTrackToNow(scroller: HTMLElement | null): { nowMin: number; inside: boolean } {
  const nowMin = minuteOfDay(Date.now())
  const inside = nowMin >= DAY_START_MIN && nowMin <= DAY_END_MIN
  if (scroller !== null && inside) {
    scroller.scrollLeft = Math.max(
      0,
      TRACK_PAD_PX + minuteToPx(nowMin) - scroller.clientWidth * 0.3,
    )
  }
  return { nowMin, inside }
}

/** What the Focus command does right now, given the selected task. */
function focusActionFor(timer: Timer, selected: Task | null): FocusAction {
  const selectedHasTimer =
    selected !== null && timer.status !== "idle" && timer.taskId === selected.id
  if (selected !== null && !selectedHasTimer) return "start"
  if (timer.status === "running") return "pause"
  if (timer.status === "paused") return "resume"
  return "start"
}

/**
 * Ticker: Tide as a departure board. One client component owns the state and the keyboard,
 * and hands each part of the page what it draws.
 */
export function Ticker() {
  const tide = useTide()
  const { message, announce } = useAnnouncer()
  const [root, setRoot] = useState<HTMLDivElement | null>(null)
  const [view, setView] = useState<View>("today")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorTarget, setEditorTarget] = useState<EditorTarget>({ mode: "new" })
  const [helpOpen, setHelpOpen] = useState(false)
  const [removed, setRemoved] = useState<Removed | null>(null)
  const [stamp, setStamp] = useState<Stamp | null>(null)
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)

  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const planeRef = useRef<HTMLDivElement | null>(null)
  const queueRef = useRef<HTMLElement | null>(null)
  /** The last pointer position of a drag, for telling where a block was released. */
  const pointerRef = useRef({ x: 0, y: 0 })
  /** The task that should get focus when the task dialog closes. */
  const returnFocusRef = useRef<string | null>(null)

  const byId = (id: string): Task | null => tide.tasks.find((task) => task.id === id) ?? null
  const selectedTask = selectedId === null ? null : byId(selectedId)
  const focusAction = focusActionFor(tide.timer, selectedTask)
  const editorTask = editorTarget.mode === "edit" ? byId(editorTarget.taskId) : null

  const itemElement = (id: string): HTMLElement | null => findItem(root, id)

  const requestFocus = (id: string) =>
    setFocusRequest((previous) => ({ id, n: (previous?.n ?? 0) + 1 }))

  useEffect(() => {
    if (focusRequest !== null) findItem(root, focusRequest.id)?.focus()
  }, [focusRequest, root])

  // --- the timeline's scroll position -----------------------------------------------------

  /** The Jump to now command: scrolls the track and says where it went. */
  const jumpToNow = () => {
    const scroller = scrollerRef.current
    if (scroller === null) return
    const { nowMin, inside } = scrollTrackToNow(scroller)
    if (!inside) scroller.scrollLeft = nowMin < DAY_START_MIN ? 0 : scroller.scrollWidth
    announce(
      inside
        ? `Jumped to now, ${formatClock(nowMin)}.`
        : `It is ${formatClock(nowMin)}, outside the timeline from ${formatClock(DAY_START_MIN)} to ${formatClock(DAY_END_MIN)}. Showing the nearest end.`,
    )
  }

  useEffect(() => {
    // Once the page is hydrated, start the track at the current time.
    scrollTrackToNow(scrollerRef.current)
  }, [])

  // --- placing tasks: pointer drag and keyboard --------------------------------------------

  const describeTask = (id: string, minute: number): string => {
    const task = byId(id)
    if (task === null) return "Task"
    return `${task.title}, ${formatClock(minute)} to ${formatClock(minute + task.durationMin)}`
  }

  const placeTask = (id: string, minute: number) => {
    tide.schedule(id, minute)
    setSelectedId(id)
    setStamp((previous) => ({ id, n: (previous?.n ?? 0) + 1 }))
  }

  const resolveMinute = (drag: Omit<PointerDrag, "minute">): number | null => {
    pointerRef.current = { x: drag.x, y: drag.y }
    const scroller = scrollerRef.current
    const plane = planeRef.current
    const task = byId(drag.taskId)
    if (scroller === null || plane === null || task === null) return null
    const box = scroller.getBoundingClientRect()
    if (
      drag.x < box.left ||
      drag.x > box.right ||
      drag.y < box.top - 16 ||
      drag.y > box.bottom + 16
    ) {
      return null
    }
    const left = task.start === null ? drag.x - GHOST_GRAB_X : drag.x - drag.grabX
    const minute = DAY_START_MIN + (left - plane.getBoundingClientRect().left) / PX_PER_MIN
    return placeStart(minute, task.durationMin)
  }

  const { drag, dragHandleProps } = usePointerDrag({
    resolve: resolveMinute,
    onDrop: (taskId, minute) => {
      const task = byId(taskId)
      if (task === null) return
      if (minute !== null) {
        placeTask(taskId, minute)
        announce(`Placed ${describeTask(taskId, minute)}.`)
        return
      }
      const queue = queueRef.current?.getBoundingClientRect()
      const { x, y } = pointerRef.current
      const overQueue =
        queue !== undefined &&
        x >= queue.left &&
        x <= queue.right &&
        y >= queue.top &&
        y <= queue.bottom
      if (task.start !== null && overQueue) {
        tide.unschedule(taskId)
        setSelectedId(taskId)
        announce(`${task.title} is back in the queue.`)
      } else {
        announce(`Dropped outside the timeline. ${task.title} stays where it was.`)
      }
    },
  })

  const placement = useKeyboardPlacement({
    durationOf: (id) => byId(id)?.durationMin ?? 30,
    describe: describeTask,
    announce,
    onCommit: (id, minute) => {
      placeTask(id, minute)
      requestFocus(id)
    },
  })

  const beginMove = (task: Task) => {
    const nowMin = minuteOfDay(Date.now())
    const fallback = nowMin >= DAY_START_MIN && nowMin <= DAY_END_MIN ? nowMin : DAY_START_MIN + 120
    placement.begin(task.id, task.start ?? fallback)
    itemElement(task.id)?.focus()
  }

  const placing = placement.placement

  /** Selecting another task ends a move that is in progress. */
  const selectTask = (id: string) => {
    if (placing !== null && placing.taskId !== id) placement.cancel()
    setSelectedId(id)
  }

  const placingMinute = placing?.minute
  const placingLength = placing === null ? undefined : byId(placing.taskId)?.durationMin
  useEffect(() => {
    // Keep the preview of a keyboard move on screen: scroll the track when it leaves the view.
    const scroller = scrollerRef.current
    if (scroller === null || placingMinute === undefined || placingLength === undefined) return
    const start = TRACK_PAD_PX + minuteToPx(placingMinute) - 24
    const end = TRACK_PAD_PX + minuteToPx(placingMinute + placingLength) + 24
    if (start < scroller.scrollLeft) scroller.scrollLeft = start
    else if (end > scroller.scrollLeft + scroller.clientWidth) {
      scroller.scrollLeft = Math.min(start, end - scroller.clientWidth)
    }
  }, [placingMinute, placingLength])

  // Scroll the track, and the page, while a drag is held near an edge.
  const dragging = drag !== null
  const dragRef = useRef<PointerDrag | null>(null)
  useEffect(() => {
    dragRef.current = drag
  })
  useEffect(() => {
    if (!dragging) return
    let frame = 0
    let pointerId = 1
    const remember = (event: PointerEvent) => {
      pointerId = event.pointerId
    }
    const speed = (depth: number) => Math.ceil(clamp(depth / EDGE_PX, 0, 1) * MAX_SCROLL_PX)
    const tick = () => {
      const current = dragRef.current
      const scroller = scrollerRef.current
      if (current !== null && scroller !== null) {
        let moved = false
        const box = scroller.getBoundingClientRect()
        if (current.y >= box.top - 24 && current.y <= box.bottom + 24) {
          const before = scroller.scrollLeft
          if (current.x < box.left + EDGE_PX)
            scroller.scrollLeft -= speed(box.left + EDGE_PX - current.x)
          else if (current.x > box.right - EDGE_PX)
            scroller.scrollLeft += speed(current.x - (box.right - EDGE_PX))
          moved = scroller.scrollLeft !== before
        }
        const pageBefore = window.scrollY
        if (current.y < EDGE_PX) window.scrollBy(0, -speed(EDGE_PX - current.y))
        else if (current.y > window.innerHeight - EDGE_PX) {
          window.scrollBy(0, speed(current.y - (window.innerHeight - EDGE_PX)))
        }
        if (window.scrollY !== pageBefore) moved = true
        // The pointer has not moved, but what is under it has: ask the drag to resolve again.
        if (moved) {
          window.dispatchEvent(
            new PointerEvent("pointermove", {
              pointerId,
              clientX: current.x,
              clientY: current.y,
              isPrimary: true,
              bubbles: true,
              cancelable: true,
            }),
          )
        }
      }
      frame = requestAnimationFrame(tick)
    }
    window.addEventListener("pointermove", remember, true)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", remember, true)
    }
  }, [dragging])

  // --- actions on tasks ----------------------------------------------------------------------

  const neighborOf = (task: Task): Task | null => {
    const list = task.start === null ? tide.unscheduled : tide.scheduled
    const index = list.findIndex((candidate) => candidate.id === task.id)
    return list[index + 1] ?? list[index - 1] ?? null
  }

  const startOn = (task: Task) => {
    const onTrack = task.start !== null
    tide.startFocus(task.id)
    setSelectedId(task.id)
    const at = formatClock(
      placeStart(Math.floor(minuteOfDay(Date.now()) / SNAP_MIN) * SNAP_MIN, task.durationMin),
    )
    announce(
      `Started focus on ${task.title}, ${speakDuration(task.durationMin)} planned.${onTrack ? "" : ` It moved onto the timeline at ${at}.`}${task.done ? " It is open again." : ""}`,
    )
  }

  const pauseTimer = () => {
    if (tide.activeTask === null) return
    tide.pauseFocus()
    announce(`Paused focus on ${tide.activeTask.title}.`)
  }

  const resumeTimer = () => {
    if (tide.activeTask === null) return
    tide.resumeFocus()
    announce(`Resumed focus on ${tide.activeTask.title}.`)
  }

  const stopTimer = () => {
    const { activeTask, timer } = tide
    if (activeTask === null) return
    const minutes = Math.round(timerRunSec(timer, Date.now()) / 60)
    tide.stopFocus()
    announce(`Stopped focus on ${activeTask.title} after ${speakDuration(minutes)}.`)
  }

  /** Starts on the selected task, or else the one that is up next. */
  const startOnTarget = () => {
    const task = selectedTask ?? nextUp(tide.scheduled, tide.unscheduled, Date.now())
    if (task === null) announce("There is no task to focus on. Press N to add one.")
    else startOn(task)
  }

  /** The Focus command: start on the selected task, or pause or resume the run. */
  const toggleFocus = () => {
    if (focusAction === "start") startOnTarget()
    else if (focusAction === "pause") pauseTimer()
    else resumeTimer()
  }

  /** The status bar's button always acts on the run that is on. */
  const toggleTimer = () => {
    if (tide.timer.status === "running") pauseTimer()
    else if (tide.timer.status === "paused") resumeTimer()
    else startOnTarget()
  }

  const toggleDone = (task: Task) => {
    const stopsTimer = !task.done && tide.activeTask?.id === task.id
    tide.toggleDone(task.id)
    announce(
      task.done
        ? `${task.title} is open again.`
        : `${task.title} is done${stopsTimer ? ", and the timer stopped" : ""}.`,
    )
  }

  const unscheduleTask = (task: Task) => {
    if (task.start === null) return
    tide.unschedule(task.id)
    announce(`${task.title} is back in the queue.`)
    requestFocus(task.id)
  }

  const removeTask = (task: Task) => {
    const neighbor = neighborOf(task)
    setRemoved({
      title: task.title,
      notes: task.notes,
      tag: task.tag,
      durationMin: task.durationMin,
      start: task.start,
    })
    tide.removeTask(task.id)
    setSelectedId(neighbor?.id ?? null)
    returnFocusRef.current = neighbor?.id ?? null
    if (neighbor !== null) requestFocus(neighbor.id)
    announce(`Removed ${task.title}. Press Z to undo.`)
  }

  const undoRemove = () => {
    if (removed === null) return
    const id = tide.addTask(removed)
    setSelectedId(id)
    requestFocus(id)
    setRemoved(null)
    announce(`Restored ${removed.title}.`)
  }

  useEffect(() => {
    if (removed === null) return
    const timeout = setTimeout(() => setRemoved(null), 15000)
    return () => clearTimeout(timeout)
  }, [removed])

  const openNew = () => {
    returnFocusRef.current = null
    setEditorTarget({ mode: "new" })
    setEditorOpen(true)
  }

  const openEdit = (id: string) => {
    returnFocusRef.current = id
    setSelectedId(id)
    setEditorTarget({ mode: "edit", taskId: id })
    setEditorOpen(true)
  }

  const saveTask = (values: TaskValues) => {
    if (editorTarget.mode === "new") {
      const id = tide.addTask(values)
      setSelectedId(id)
      returnFocusRef.current = id
      if (values.start === null) {
        announce(`Added ${values.title} to the queue.`)
      } else {
        const start = placeStart(values.start, values.durationMin)
        setStamp((previous) => ({ id, n: (previous?.n ?? 0) + 1 }))
        announce(
          `Added ${values.title} to the timeline, ${formatClock(start)} to ${formatClock(start + values.durationMin)}.`,
        )
      }
    } else {
      tide.updateTask(editorTarget.taskId, values)
      returnFocusRef.current = editorTarget.taskId
      announce(`Saved ${values.title}.`)
    }
    setEditorOpen(false)
  }

  const removeFromDialog = () => {
    if (editorTask !== null) removeTask(editorTask)
    setEditorOpen(false)
  }

  // --- keyboard ------------------------------------------------------------------------------

  const onItemKeyDown = (event: KeyboardEvent<HTMLElement>, task: Task) => {
    if (placing?.taskId === task.id) {
      placement.onKeyDown(event)
      return
    }
    switch (event.key) {
      case "Enter":
        event.preventDefault()
        openEdit(task.id)
        break
      case "ArrowDown":
      case "ArrowUp":
      case "Home":
      case "End": {
        event.preventDefault()
        const items = Array.from(root?.querySelectorAll<HTMLElement>("[data-task-item]") ?? [])
        const index = items.indexOf(event.currentTarget)
        const next =
          event.key === "ArrowDown"
            ? items[index + 1]
            : event.key === "ArrowUp"
              ? items[index - 1]
              : event.key === "Home"
                ? items[0]
                : items[items.length - 1]
        next?.focus()
        break
      }
      default:
    }
  }

  /** The on-screen buttons of a move send the keys the keyboard would: arrows, Enter, Escape. */
  const pressPlacementKey = (key: string) => {
    placement.onKeyDown({ key, preventDefault: () => undefined } as KeyboardEvent<HTMLElement>)
  }

  const shortcutRef = useRef<(event: globalThis.KeyboardEvent) => void>(() => undefined)
  useEffect(() => {
    shortcutRef.current = (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      if (editorOpen || helpOpen || placing !== null || isTypingTarget(event.target)) return
      const onTask =
        event.target instanceof Element &&
        event.target.closest("[data-task-item], [role='toolbar']") !== null
      const key = event.key
      const task = view === "today" ? selectedTask : null
      switch (key) {
        case "n":
        case "N":
          openNew()
          break
        case "f":
        case "F":
          if (!event.repeat) toggleFocus()
          break
        case "s":
        case "S":
          if (!event.repeat) stopTimer()
          break
        case "j":
        case "J":
          if (view === "today") jumpToNow()
          break
        case "1":
          setView("today")
          announce("Today.")
          break
        case "2":
          setView("week")
          announce("Week.")
          break
        case "?":
          setHelpOpen(true)
          break
        case "e":
        case "E":
          if (task !== null) openEdit(task.id)
          break
        case "d":
        case "D":
          if (task !== null && !event.repeat) toggleDone(task)
          break
        case "m":
        case "M":
          if (task !== null && !event.repeat) beginMove(task)
          break
        case "u":
        case "U":
          if (task !== null) unscheduleTask(task)
          break
        case "z":
        case "Z":
          undoRemove()
          break
        case "Delete":
        case "Backspace":
          if (task !== null && onTask && !event.repeat) removeTask(task)
          break
        default:
          return
      }
      event.preventDefault()
    }
  })
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => shortcutRef.current(event)
    window.addEventListener("keydown", listener)
    return () => window.removeEventListener("keydown", listener)
  }, [])

  // --- what the parts draw ---------------------------------------------------------------------

  const dragTask = drag === null ? null : byId(drag.taskId)
  const previewTask = placing !== null ? byId(placing.taskId) : dragTask
  const previewMinute = placing !== null ? placing.minute : (drag?.minute ?? null)
  const preview: Preview | null =
    previewTask !== null && previewMinute !== null
      ? { task: previewTask, minute: previewMinute }
      : null

  const returnFocus = (): HTMLElement | null =>
    returnFocusRef.current === null ? null : itemElement(returnFocusRef.current)

  return (
    <PortalRootProvider value={root}>
      <Tooltip.Provider delay={300}>
        <div ref={setRoot} className={cx(styles.root, drag !== null && styles.dragging)}>
          <a className={styles.skip} href="#main">
            Skip to the tasks
          </a>
          <Tabs.Root
            value={view}
            onValueChange={(next) => {
              if (next === "today" || next === "week") setView(next)
            }}
          >
            <CommandBar
              focusAction={focusAction}
              onNew={openNew}
              onFocus={toggleFocus}
              onHelp={() => setHelpOpen(true)}
            />
            <StatusBar
              timer={tide.timer}
              activeTask={tide.activeTask}
              selected={selectedTask}
              scheduled={tide.scheduled}
              unscheduled={tide.unscheduled}
              onToggle={toggleTimer}
              onStop={stopTimer}
            />
            <main id="main" className={styles.main} tabIndex={-1}>
              <Tabs.Panel value="today" keepMounted className={styles.panelBody} tabIndex={-1}>
                <Timeline
                  tasks={tide.scheduled}
                  sessions={tide.sessions}
                  timer={tide.timer}
                  selectedId={selectedId}
                  draggingId={drag?.taskId ?? null}
                  preview={preview}
                  stamp={stamp}
                  scrollerRef={scrollerRef}
                  planeRef={planeRef}
                  dragHandleProps={dragHandleProps}
                  onSelect={selectTask}
                  onEdit={openEdit}
                  onItemKeyDown={onItemKeyDown}
                  onJump={jumpToNow}
                />
                <Actions
                  task={selectedTask}
                  focusAction={focusAction}
                  movingTo={placing === null ? null : placing.minute}
                  onMoveKey={pressPlacementKey}
                  message={message}
                  undoTitle={removed?.title ?? null}
                  onFocusTask={toggleFocus}
                  onToggleDone={() => selectedTask !== null && toggleDone(selectedTask)}
                  onEdit={() => selectedTask !== null && openEdit(selectedTask.id)}
                  onMove={() => selectedTask !== null && beginMove(selectedTask)}
                  onUnschedule={() => selectedTask !== null && unscheduleTask(selectedTask)}
                  onRemove={() => selectedTask !== null && removeTask(selectedTask)}
                  onUndo={undoRemove}
                />
                <Queue
                  tasks={tide.unscheduled}
                  selectedId={selectedId}
                  draggingId={drag?.taskId ?? null}
                  panelRef={queueRef}
                  dragHandleProps={dragHandleProps}
                  onSelect={selectTask}
                  onEdit={openEdit}
                  onToggleDone={(id) => {
                    const task = byId(id)
                    if (task !== null) toggleDone(task)
                  }}
                  onStartFocus={(id) => {
                    const task = byId(id)
                    if (task !== null) startOn(task)
                  }}
                  onAdd={openNew}
                  onItemKeyDown={onItemKeyDown}
                />
              </Tabs.Panel>
              <Tabs.Panel value="week" className={styles.panelBody} tabIndex={-1}>
                <Review />
              </Tabs.Panel>
            </main>
          </Tabs.Root>

          {drag !== null && dragTask !== null ? <DragGhost drag={drag} task={dragTask} /> : null}

          <TaskDialog
            open={editorOpen}
            mode={editorTarget.mode}
            task={editorTask}
            onClose={() => setEditorOpen(false)}
            onSave={saveTask}
            onRemove={removeFromDialog}
            returnFocus={returnFocus}
          />
          <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
        </div>
      </Tooltip.Provider>
    </PortalRootProvider>
  )
}
