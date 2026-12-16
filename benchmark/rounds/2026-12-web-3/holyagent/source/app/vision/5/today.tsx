"use client"

import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconPlus,
  IconX,
} from "@tabler/icons-react"
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react"

import {
  DAY_END,
  DAY_START,
  SLOT_MINUTES,
  clampStart,
  firstFreeStart,
  formatDuration,
  overlapping,
  scheduledTasks,
  todaySummary,
  unscheduledTasks,
  formatClock,
  type Task,
} from "../../tide/data"
import { useNowMinutes } from "../../tide/use-tide"
import { usePebble } from "./context"
import {
  CATEGORY_TONE,
  PEBBLE_GAP,
  PX_PER_MIN,
  STREAM_HEIGHT,
  formatRange,
  hourLabel,
  joinNames,
  spokenRange,
  streamTop,
} from "./meta"
import { Pebble, PebbleClone, type PebbleDrag } from "./pebble"
import { Tip } from "./tip"

import styles from "./today.module.css"
import tones from "./tones.module.css"
import ui from "./ui.module.css"

type Source = "stream" | "pile"

interface Target {
  readonly over: Source | null
  readonly start: number | null
  readonly blockedBy: readonly string[]
}

const NO_TARGET: Target = { over: null, start: null, blockedBy: [] }

interface DragState extends Target {
  readonly id: string
  readonly source: Source
  readonly x: number
  readonly y: number
  readonly offX: number
  readonly offY: number
  readonly width: number
  readonly height: number
}

interface CarryState {
  readonly id: string
  readonly source: Source
  readonly start: number
}

/** The pointer gesture in progress. Mutable on purpose: it changes faster than a render. */
interface Gesture {
  readonly id: string
  readonly source: Source
  readonly pointerId: number
  readonly pointerType: string
  readonly element: HTMLElement
  readonly startX: number
  readonly startY: number
  readonly offX: number
  readonly offY: number
  readonly width: number
  readonly height: number
  x: number
  y: number
  active: boolean
  timer: number | null
}

const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)

function inside(rect: DOMRect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

export interface TodayProps {
  readonly addButtonRef: RefObject<HTMLButtonElement | null>
}

/** Today: the stream of scheduled pebbles, the pile of unscheduled ones and the drag between them. */
export function Today({ addButtonRef }: TodayProps) {
  const api = usePebble()
  const { tide, announce } = api
  const { tasks } = tide
  const now = useNowMinutes()

  const scrollerRef = useRef<HTMLDivElement>(null)
  const grooveRef = useRef<HTMLDivElement>(null)
  const pileRef = useRef<HTMLElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const pendingFocus = useRef<string | null>(null)
  const suppressClick = useRef(false)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [carry, setCarry] = useState<CarryState | null>(null)

  const scheduled = scheduledTasks(tasks)
  const pile = unscheduledTasks(tasks)
  const summary = todaySummary(tasks)
  const carrying = carry !== null
  const dragging = drag !== null
  const dragTask = drag === null ? null : (tasks.find((task) => task.id === drag.id) ?? null)
  const carryTask = carry === null ? null : (tasks.find((task) => task.id === carry.id) ?? null)

  // Where the stream's first screen opens: just before the first pebbles of the morning.
  useEffect(() => {
    const scroller = scrollerRef.current
    if (scroller !== null) scroller.scrollTop = streamTop(8 * 60 + 30)
  }, [])

  // After a keyboard drop the pebble sits in a new list, so its button gets focus back.
  useEffect(() => {
    const id = pendingFocus.current
    if (id === null) return
    pendingFocus.current = null
    document.getElementById(`pebble-${id}`)?.focus({ preventScroll: true })
  })

  // Keep the keyboard preview on screen. The slot's own position is worked out from its start,
  // not read back, because the preview glides to each new step and would be measured mid-move.
  const carryStart = carry?.start
  const carryMinutes = carryTask?.minutes
  useEffect(() => {
    const scroller = scrollerRef.current
    const groove = grooveRef.current
    if (carryStart === undefined || carryMinutes === undefined) return
    if (scroller === null || groove === null) return
    const view = scroller.getBoundingClientRect()
    const top = groove.getBoundingClientRect().top + streamTop(carryStart)
    const bottom = top + carryMinutes * PX_PER_MIN
    const margin = 24
    if (top < view.top + margin) scroller.scrollTop -= view.top + margin - top
    else if (bottom > view.bottom - margin) scroller.scrollTop += bottom - (view.bottom - margin)
  }, [carryStart, carryMinutes])

  // Scroll the stream while a dragged pebble waits near its top or bottom edge.
  useEffect(() => {
    if (!dragging) return
    let frame = 0
    let edgeSince = 0
    const tick = (time: number) => {
      const g = gesture.current
      const scroller = scrollerRef.current
      let direction = 0
      let depth = 0
      if (g !== null && scroller !== null) {
        const rect = scroller.getBoundingClientRect()
        // Only while the pointer is over the stream, near its top or bottom edge.
        if (g.x >= rect.left && g.x <= rect.right && g.y >= rect.top && g.y <= rect.bottom) {
          const edge = 64
          if (g.y < rect.top + edge) {
            direction = -1
            depth = rect.top + edge - g.y
          } else if (g.y > rect.bottom - edge) {
            direction = 1
            depth = g.y - (rect.bottom - edge)
          }
        }
        if (direction === 0) edgeSince = 0
        else if (edgeSince === 0) edgeSince = time
        // A pointer crossing the edge on its way to a slot must not move the stream: wait a beat.
        else if (time - edgeSince > 350) scroller.scrollTop += direction * Math.min(12, depth / 4)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [dragging])

  // A finger that holds a pebble must move the pebble, not the page.
  useEffect(() => {
    if (!dragging) return
    const stop = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault()
    }
    document.addEventListener("touchmove", stop, { passive: false })
    return () => document.removeEventListener("touchmove", stop)
  }, [dragging])

  // Keyboard carry: the keys act on the preview wherever focus is.
  const onCarryKey = useEffectEvent((event: KeyboardEvent) => {
    if (carry === null || carryTask === null) return
    const inBar =
      event.target instanceof Element && event.target.closest("[data-carrybar]") !== null
    const stop = () => {
      event.preventDefault()
      event.stopPropagation()
    }
    switch (event.key) {
      case "ArrowUp":
      case "ArrowLeft":
        stop()
        moveCarry(-SLOT_MINUTES)
        break
      case "ArrowDown":
      case "ArrowRight":
        stop()
        moveCarry(SLOT_MINUTES)
        break
      case "PageUp":
        stop()
        moveCarry(-60)
        break
      case "PageDown":
        stop()
        moveCarry(60)
        break
      case "Home":
        stop()
        moveCarry(DAY_START - carry.start)
        break
      case "End":
        stop()
        moveCarry(DAY_END - carryTask.minutes - carry.start)
        break
      case "Enter":
      case " ":
        if (inBar) break
        stop()
        placeCarry()
        break
      case "Escape":
        stop()
        cancelCarry()
        break
      case "u":
      case "U":
        stop()
        returnCarry()
        break
      default:
        break
    }
  })

  useEffect(() => {
    if (!carrying) return
    const down = (event: KeyboardEvent) => onCarryKey(event)
    const up = (event: KeyboardEvent) => {
      if (event.key === " ") event.preventDefault()
    }
    document.addEventListener("keydown", down, true)
    document.addEventListener("keyup", up, true)
    return () => {
      document.removeEventListener("keydown", down, true)
      document.removeEventListener("keyup", up, true)
    }
  }, [carrying])

  function guardClick() {
    suppressClick.current = true
    window.setTimeout(() => {
      suppressClick.current = false
    }, 400)
  }

  function endCarry(id: string) {
    pendingFocus.current = id
    setCarry(null)
  }

  function beginCarry(task: Task) {
    if (carry !== null || drag !== null) return
    let start = task.start
    if (start === null) {
      const scroller = scrollerRef.current
      const top = DAY_START + (scroller === null ? 0 : scroller.scrollTop / PX_PER_MIN) + 30
      start =
        firstFreeStart(tasks, task.minutes, top, task.id) ??
        firstFreeStart(tasks, task.minutes, DAY_START, task.id)
    }
    if (start === null) {
      announce(
        `There is no free slot today for ${task.title}. Shorten or move another pebble first.`,
      )
      return
    }
    setCarry({ id: task.id, source: task.start === null ? "pile" : "stream", start })
    const blocked = overlapping(tasks, start, task.minutes, task.id)
    announce(
      `Picked up ${task.title}, ${formatDuration(task.minutes)}. Preview ${spokenRange(start, task.minutes)}${
        blocked.length > 0 ? `, overlaps ${joinNames(blocked.map((item) => item.title))}` : ""
      }. Up and down arrows move it by 15 minutes, Enter places it, U puts it in the pile, Escape cancels.`,
    )
  }

  function moveCarry(delta: number) {
    if (carry === null || carryTask === null) return
    const next = clampStart(carry.start + delta, carryTask.minutes)
    if (next === carry.start) {
      announce(delta < 0 ? "That is the earliest time today." : "That is the latest time today.")
      return
    }
    setCarry({ ...carry, start: next })
    const blocked = overlapping(tasks, next, carryTask.minutes, carryTask.id)
    announce(
      `${spokenRange(next, carryTask.minutes)}${
        blocked.length > 0 ? `. Overlaps ${joinNames(blocked.map((item) => item.title))}` : ""
      }`,
    )
  }

  function placeCarry() {
    if (carry === null || carryTask === null) return
    const blocked = overlapping(tasks, carry.start, carryTask.minutes, carryTask.id)
    if (blocked.length > 0) {
      announce(
        `Can't place ${carryTask.title} at ${spokenRange(carry.start, carryTask.minutes)}: it overlaps ${joinNames(
          blocked.map((item) => item.title),
        )}. Keep moving it.`,
      )
      api.setFlash({ id: carryTask.id, kind: "nudge" })
      return
    }
    tide.schedule(carryTask.id, carry.start)
    api.setFlash({ id: carryTask.id, kind: "settle" })
    announce(
      `${carry.source === "pile" ? "Scheduled" : "Moved"} ${carryTask.title}, ${spokenRange(carry.start, carryTask.minutes)}.`,
    )
    guardClick()
    endCarry(carryTask.id)
  }

  function cancelCarry() {
    if (carry === null || carryTask === null) return
    announce(
      `Cancelled. ${carryTask.title} stays ${carryTask.start === null ? "in the pile" : `at ${formatClock(carryTask.start)}`}.`,
    )
    guardClick()
    endCarry(carryTask.id)
  }

  function returnCarry() {
    if (carry === null || carryTask === null) return
    if (carry.source === "stream") {
      api.unschedule(carryTask)
      api.setFlash({ id: carryTask.id, kind: "settle" })
    } else {
      announce(`${carryTask.title} stays in the pile.`)
    }
    guardClick()
    endCarry(carryTask.id)
  }

  // Pointer drag.

  function targetAt(g: Pick<Gesture, "id" | "source" | "offY">, x: number, y: number): Target {
    const task = tasks.find((item) => item.id === g.id)
    const scroller = scrollerRef.current
    const groove = grooveRef.current
    if (task === undefined || scroller === null || groove === null) return NO_TARGET
    if (inside(scroller.getBoundingClientRect(), x, y)) {
      const top = g.source === "pile" ? y - (task.minutes * PX_PER_MIN) / 2 : y - g.offY
      const minutes = DAY_START + (top - groove.getBoundingClientRect().top) / PX_PER_MIN
      const start = clampStart(minutes, task.minutes)
      const blocked = overlapping(tasks, start, task.minutes, task.id).map((item) => item.title)
      return { over: "stream", start, blockedBy: blocked }
    }
    const pileEl = pileRef.current
    if (pileEl !== null && inside(pileEl.getBoundingClientRect(), x, y)) {
      return { over: "pile", start: null, blockedBy: [] }
    }
    return NO_TARGET
  }

  function beginDrag(g: Gesture) {
    g.active = true
    if (g.timer !== null) window.clearTimeout(g.timer)
    g.timer = null
    g.element.setPointerCapture(g.pointerId)
    setDrag({
      id: g.id,
      source: g.source,
      x: g.x,
      y: g.y,
      offX: g.offX,
      offY: g.offY,
      width: g.width,
      height: g.height,
      ...targetAt(g, g.x, g.y),
    })
  }

  function endGesture() {
    const g = gesture.current
    if (g === null) return
    if (g.timer !== null) window.clearTimeout(g.timer)
    if (g.element.hasPointerCapture(g.pointerId)) g.element.releasePointerCapture(g.pointerId)
    gesture.current = null
    setDrag(null)
  }

  function onPointerDown(event: ReactPointerEvent<HTMLElement>, task: Task) {
    if (event.pointerType === "mouse" && event.button !== 0) return
    if (carry !== null || gesture.current !== null) return
    if ((event.target as HTMLElement).closest("[data-nodrag]") !== null) return
    const rect = event.currentTarget.getBoundingClientRect()
    const g: Gesture = {
      id: task.id,
      source: task.start === null ? "pile" : "stream",
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      element: event.currentTarget,
      startX: event.clientX,
      startY: event.clientY,
      offX: event.clientX - rect.left,
      offY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      x: event.clientX,
      y: event.clientY,
      active: false,
      timer: null,
    }
    gesture.current = g
    // A finger scrolls first; holding still for a moment picks the pebble up.
    if (event.pointerType === "touch") g.timer = window.setTimeout(() => beginDrag(g), 260)
  }

  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    const g = gesture.current
    if (g === null || g.pointerId !== event.pointerId) return
    g.x = event.clientX
    g.y = event.clientY
    if (!g.active) {
      const moved = Math.hypot(g.x - g.startX, g.y - g.startY)
      if (g.pointerType === "touch") {
        if (moved > 10) endGesture()
      } else if (moved > 5) beginDrag(g)
      return
    }
    setDrag((current) =>
      current === null ? null : { ...current, x: g.x, y: g.y, ...targetAt(g, g.x, g.y) },
    )
  }

  function onPointerUp(event: ReactPointerEvent<HTMLElement>) {
    const g = gesture.current
    if (g === null || g.pointerId !== event.pointerId) return
    const wasActive = g.active
    const target = wasActive ? targetAt(g, event.clientX, event.clientY) : NO_TARGET
    const task = tasks.find((item) => item.id === g.id)
    endGesture()
    if (!wasActive || task === undefined) return
    if (target.over === "stream" && target.start !== null) {
      if (target.blockedBy.length > 0) {
        announce(
          `Can't place ${task.title} at ${spokenRange(target.start, task.minutes)}: it overlaps ${joinNames(target.blockedBy)}.`,
        )
        api.setFlash({ id: task.id, kind: "nudge" })
      } else if (g.source === "stream" && target.start === task.start) {
        announce(`${task.title} stays at ${formatClock(target.start)}.`)
      } else {
        tide.schedule(task.id, target.start)
        api.setFlash({ id: task.id, kind: "settle" })
        announce(
          `${g.source === "pile" ? "Scheduled" : "Moved"} ${task.title}, ${spokenRange(target.start, task.minutes)}.`,
        )
      }
    } else if (target.over === "pile" && g.source === "stream") {
      api.unschedule(task)
      api.setFlash({ id: task.id, kind: "settle" })
    }
  }

  function onScroll() {
    const g = gesture.current
    if (g === null || !g.active) return
    setDrag((current) => (current === null ? null : { ...current, ...targetAt(g, g.x, g.y) }))
  }

  const pebbleDrag: PebbleDrag = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: () => endGesture(),
    onPickUp: beginCarry,
    onOpen: (task, origin) => {
      if (!suppressClick.current) api.openEditor(task, origin)
    },
  }

  // What the preview slot shows: the drag's or the keyboard's candidate.
  let preview: { task: Task; start: number; blockedBy: readonly string[] } | null = null
  if (drag !== null && dragTask !== null && drag.over === "stream" && drag.start !== null) {
    preview = { task: dragTask, start: drag.start, blockedBy: drag.blockedBy }
  } else if (carry !== null && carryTask !== null) {
    preview = {
      task: carryTask,
      start: carry.start,
      blockedBy: overlapping(tasks, carry.start, carryTask.minutes, carryTask.id).map(
        (item) => item.title,
      ),
    }
  }

  const liftedId = drag?.id ?? carry?.id ?? null
  const overPile = drag?.over === "pile" && drag.source === "stream"
  const nowVisible = now !== null && now >= DAY_START && now <= DAY_END

  return (
    <section className={styles.today} aria-labelledby="today-title">
      <header className={styles.header}>
        <h1 className={styles.brand}>
          <svg className={styles.brandMark} viewBox="0 0 32 24" aria-hidden="true">
            <ellipse cx="11" cy="14" rx="9" ry="8" className={styles.brandA} />
            <ellipse cx="21" cy="10" rx="9.5" ry="7.5" className={styles.brandB} />
          </svg>
          Tide
        </h1>
        <div className={styles.titleRow}>
          <h2 id="today-title" className={styles.title}>
            Today
          </h2>
          <button
            ref={addButtonRef}
            type="button"
            className={`${ui.btn} ${ui.primary}`}
            onClick={(event) => api.openEditor(null, event.currentTarget)}
          >
            <IconPlus size={20} stroke={2.6} aria-hidden="true" />
            Add pebble
          </button>
        </div>
        {carry !== null && carryTask !== null ? (
          <fieldset className={styles.carryBar} data-carrybar="">
            <legend className={ui.sr}>Moving a pebble</legend>
            <p className={styles.carryText}>
              <strong>{carryTask.title}</strong>
              <span>{formatRange(carry.start, carryTask.minutes)}</span>
            </p>
            <div className={styles.carryButtons}>
              <Tip label="Earlier by 15 minutes">
                <button
                  type="button"
                  className={`${ui.btn} ${ui.quiet} ${ui.round}`}
                  aria-label="Earlier by 15 minutes"
                  onClick={() => moveCarry(-SLOT_MINUTES)}
                >
                  <IconArrowUp size={20} aria-hidden="true" />
                </button>
              </Tip>
              <Tip label="Later by 15 minutes">
                <button
                  type="button"
                  className={`${ui.btn} ${ui.quiet} ${ui.round}`}
                  aria-label="Later by 15 minutes"
                  onClick={() => moveCarry(SLOT_MINUTES)}
                >
                  <IconArrowDown size={20} aria-hidden="true" />
                </button>
              </Tip>
              <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={placeCarry}>
                <IconCheck size={20} stroke={2.6} aria-hidden="true" />
                Place
              </button>
              {carry.source === "stream" ? (
                <Tip label="Put back in the pile">
                  <button
                    type="button"
                    className={`${ui.btn} ${ui.quiet} ${ui.round}`}
                    aria-label="Put back in the pile"
                    onClick={returnCarry}
                  >
                    <IconArrowBackUp size={20} aria-hidden="true" />
                  </button>
                </Tip>
              ) : null}
              <button type="button" className={`${ui.btn} ${ui.quiet}`} onClick={cancelCarry}>
                <IconX size={20} aria-hidden="true" />
                Cancel
              </button>
            </div>
          </fieldset>
        ) : (
          <p className={styles.summary}>
            {summary.tasksDone} of {tasks.length} done. {formatDuration(summary.plannedMinutes)}{" "}
            planned, {pile.length} in the pile.
          </p>
        )}
      </header>

      <div className={styles.board}>
        <div ref={scrollerRef} className={styles.scroller} onScroll={onScroll}>
          <div className={styles.timeline}>
            <div className={styles.gutter} style={{ height: STREAM_HEIGHT }} aria-hidden="true">
              {HOURS.map((hour) =>
                nowVisible && Math.abs(hour - now) < 12 ? null : (
                  <span
                    key={hour}
                    className={styles.hour}
                    style={{ transform: `translateY(${streamTop(hour)}px)` }}
                  >
                    {hourLabel(hour)}
                  </span>
                ),
              )}
              {nowVisible ? (
                <span
                  className={styles.nowChip}
                  style={{ transform: `translateY(${streamTop(now)}px)` }}
                >
                  {formatClock(now).replace(" ", " ")}
                </span>
              ) : null}
            </div>
            <div ref={grooveRef} className={styles.groove} style={{ height: STREAM_HEIGHT }}>
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className={styles.hourLine}
                  style={{ transform: `translateY(${streamTop(hour)}px)` }}
                  aria-hidden="true"
                />
              ))}
              {scheduled.length === 0 ? (
                <p className={styles.streamEmpty}>
                  The stream is empty. Drag a pebble here from the pile.
                </p>
              ) : null}
              <ol className={styles.slots} aria-label="Today's timeline">
                {scheduled.map((task) => (
                  <li
                    key={task.id}
                    className={styles.slot}
                    style={{
                      transform: `translateY(${streamTop(task.start ?? DAY_START) + PEBBLE_GAP / 2}px)`,
                      height: task.minutes * PX_PER_MIN - PEBBLE_GAP,
                    }}
                  >
                    <Pebble
                      task={task}
                      layout="stream"
                      drag={pebbleDrag}
                      lifted={liftedId === task.id}
                    />
                  </li>
                ))}
              </ol>
              {nowVisible ? (
                <span
                  className={styles.nowLine}
                  style={{ transform: `translateY(${streamTop(now)}px)` }}
                  aria-hidden="true"
                />
              ) : null}
              {preview === null ? null : (
                <div
                  className={`${styles.preview} ${tones[CATEGORY_TONE[preview.task.category]]}`}
                  data-blocked={preview.blockedBy.length > 0 || undefined}
                  style={{
                    transform: `translateY(${streamTop(preview.start)}px)`,
                    height: preview.task.minutes * PX_PER_MIN,
                  }}
                  aria-hidden="true"
                >
                  <span className={styles.previewTime}>
                    {formatRange(preview.start, preview.task.minutes)}
                  </span>
                  {preview.blockedBy.length > 0 ? (
                    <span className={styles.previewWarn}>
                      <IconAlertTriangle size={16} aria-hidden="true" />
                      Overlaps {joinNames(preview.blockedBy)}
                    </span>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </div>

        <section
          ref={pileRef}
          className={styles.pile}
          data-over={overPile || undefined}
          data-empty={pile.length === 0 || undefined}
          aria-labelledby="pile-title"
        >
          <div className={styles.pileHead}>
            <h3 id="pile-title" className={styles.pileTitle}>
              The pile
            </h3>
            <p className={styles.pileHint}>
              {overPile
                ? "Let go to put it back in the pile"
                : pile.length === 0
                  ? "Every pebble has a place"
                  : "Drag one onto the stream, or press Space on it"}
            </p>
          </div>
          {pile.length === 0 ? null : (
            <ul className={styles.pileList} aria-label="Pebbles waiting for a place">
              {pile.map((task) => (
                <li key={task.id} className={styles.pileItem}>
                  <Pebble
                    task={task}
                    layout="pile"
                    drag={pebbleDrag}
                    lifted={liftedId === task.id}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {drag !== null && dragTask !== null ? (
        <PebbleClone
          task={dragTask}
          x={drag.x}
          y={drag.y}
          offX={drag.offX}
          offY={drag.offY}
          width={drag.width}
          height={drag.height}
        />
      ) : null}
    </section>
  )
}
