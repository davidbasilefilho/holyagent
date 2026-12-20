"use client"

import { ScrollArea } from "@base-ui/react/scroll-area"
import { IconCheck, IconPlus } from "@tabler/icons-react"
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react"

import { minutesOfDay } from "../../tide/clock"
import { DAY_END, DAY_START, type Task } from "../../tide/data"
import { type Focus, spentMs } from "../../tide/store"
import { findFreeSlot, formatClock, formatDuration } from "../../tide/time"
import { SPAN, clampStart, clashes, placeStones, previewLane, spanText } from "./coastline"
import { type TaskActions, TaskMenu } from "./TaskMenu"

import css from "./coast.module.css"

type Target = { readonly kind: "band"; readonly start: number } | { readonly kind: "row" } | null

/** A pointer press on a stone; it becomes a drag once the pointer travels a few pixels. */
interface Press {
  readonly id: string
  readonly pointerId: number
  readonly x0: number
  readonly y0: number
  readonly grabX: number
  readonly grabY: number
  readonly width: number
  readonly height: number
  dragging: boolean
}

/** The stone following the pointer, and where it would land. */
interface Drag {
  readonly id: string
  readonly title: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly target: Target
}

/** A stone picked up with the keyboard; `start` null means above the waterline. */
interface KeyMove {
  readonly id: string
  readonly origin: number | null
  readonly start: number | null
}

export type CoastActions = Omit<TaskActions, "move" | "placeNext" | "lift">

/** Where the pointer last was during a drag, kept so the auto-scroll can go on while it is held. */
interface Pointer {
  readonly x: number
  readonly y: number
  readonly task: Task
}

/** How near an edge (px) the pointer must be to start scrolling, and the fastest scroll (px per frame). */
const EDGE_X = 48
const EDGE_Y = 72
const SPEED_X = 14
const SPEED_Y = 20

/** Pixels to scroll per frame: zero away from the edges, faster the closer to (or past) one. */
function edgeSpeed(at: number, low: number, high: number, edge: number, fastest: number): number {
  if (at < low + edge) return -Math.min(1, (low + edge - at) / edge) * fastest
  if (at > high - edge) return Math.min(1, (at - (high - edge)) / edge) * fastest
  return 0
}

/** Where a stone grabbed at `grabX` and dropped with the pointer at (`x`, `y`) would land. */
function targetAt(
  scroller: HTMLElement | null,
  track: HTMLElement | null,
  row: HTMLElement | null,
  x: number,
  y: number,
  grabX: number,
  minutes: number,
): Target {
  if (scroller === null || track === null) return null
  const band = scroller.getBoundingClientRect()
  if (y >= band.top - 24 && y <= band.bottom + 24) {
    const rect = track.getBoundingClientRect()
    const ppm = rect.width / SPAN
    return { kind: "band", start: clampStart(DAY_START + (x - grabX - rect.left) / ppm, minutes) }
  }
  if (row !== null && y <= row.getBoundingClientRect().bottom + 12) return { kind: "row" }
  return null
}

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START / 60 + i)
const HINT_ID = "shoreline-move-hint"
const vars = (values: Record<string, number>) => values as CSSProperties

/** Today: the stones waiting above the waterline and the coast that holds the day. */
export function Coast({
  tasks,
  scheduled,
  unscheduled,
  focus,
  now,
  reduced,
  actions,
  onSchedule,
  onOpen,
  onAdd,
  announce,
}: {
  readonly tasks: readonly Task[]
  readonly scheduled: readonly Task[]
  readonly unscheduled: readonly Task[]
  readonly focus: Focus | null
  readonly now: number | null
  readonly reduced: boolean
  readonly actions: CoastActions
  readonly onSchedule: (task: Task, start: number | null) => void
  readonly onOpen: (task: Task) => void
  readonly onAdd: () => void
  readonly announce: (text: string) => void
}) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const press = useRef<Press | null>(null)
  const pointer = useRef<Pointer | null>(null)
  const suppressClick = useRef(false)
  const moving = useRef<KeyMove | null>(null)
  const pendingFocus = useRef<string | null>(null)
  const scrolledToNow = useRef(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [keyMove, setKeyMoveState] = useState<KeyMove | null>(null)
  const [settled, setSettled] = useState<string | null>(null)

  const { placed, lanes } = placeStones(scheduled)
  const nowMinute = now === null ? null : minutesOfDay(now)
  const awake = now !== null
  const ghostKeyStart = keyMove?.start ?? null

  // Open the coast at the present moment, a little left of centre, once the clock is known.
  useEffect(() => {
    const scroller = scrollerRef.current
    const track = trackRef.current
    if (!awake || scrolledToNow.current || scroller === null || track === null) return
    scrolledToNow.current = true
    const minute = Math.min(DAY_END, Math.max(DAY_START, minutesOfDay(Date.now())))
    const x = ((minute - DAY_START) * track.offsetWidth) / SPAN
    scroller.scrollLeft = Math.max(0, x - scroller.clientWidth * 0.4)
  }, [awake])

  // A stone set down by keyboard may move to another list; keep focus on it.
  useEffect(() => {
    const id = pendingFocus.current
    if (id === null) return
    pendingFocus.current = null
    document.querySelector<HTMLElement>(`[data-stone-id="${id}"]`)?.focus()
  })

  // Keep the keyboard preview in view as it moves along the coast.
  useEffect(() => {
    if (ghostKeyStart === null) return
    ghostRef.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: reduced ? "auto" : "smooth",
    })
  }, [ghostKeyStart, reduced])

  // While a stone is held near the edge of the coast or of the window, keep scrolling the way it
  // points, frame by frame, even when the pointer is still. Pointer events alone would stop the
  // moment the hand does, and on a phone nothing else scrolls the page during a drag.
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const at = pointer.current
      const p = press.current
      const scroller = scrollerRef.current
      if (at === null || p === null || scroller === null) return
      const band = scroller.getBoundingClientRect()
      const left = scroller.scrollLeft
      const top = window.scrollY
      if (at.y >= band.top - 24 && at.y <= band.bottom + 24) {
        scroller.scrollLeft += edgeSpeed(at.x, band.left, band.right, EDGE_X, SPEED_X)
      }
      const down = edgeSpeed(at.y, 0, window.innerHeight, EDGE_Y, SPEED_Y)
      if (down !== 0) window.scrollBy(0, down)
      if (scroller.scrollLeft === left && window.scrollY === top) return
      // The coast moved under the pointer, so the landing place has moved too.
      const target = targetAt(
        scroller,
        trackRef.current,
        rowRef.current,
        at.x,
        at.y,
        p.grabX,
        at.task.minutes,
      )
      setDrag((previous) => (previous === null ? previous : { ...previous, target }))
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [dragging])

  const setKeyMove = (next: KeyMove | null) => {
    moving.current = next
    setKeyMoveState(next)
  }

  const fill = (task: Task) => {
    if (task.done) return 1
    const spent = spentMs(task, focus, now ?? 0)
    const shown = reduced && focus?.taskId === task.id ? Math.floor(spent / 60_000) * 60_000 : spent
    return Math.min(1, shown / (task.minutes * 60_000))
  }

  const describe = (task: Task, start: number | null) => {
    if (start === null) return "above the waterline"
    const hits = clashes(scheduled, task.id, start, task.minutes)
    const span = spanText(start, task.minutes)
    return hits.length === 0 ? span : `${span}, over ${hits.map((hit) => hit.title).join(" and ")}`
  }

  /** The first free stretch from now (or from waking) for a stone coming onto the sand. */
  const entrySlot = (task: Task) => {
    const from =
      nowMinute !== null && nowMinute >= DAY_START && nowMinute < DAY_END - task.minutes
        ? nowMinute
        : DAY_START
    return clampStart(findFreeSlot(tasks, task.minutes, from, DAY_END, task.id), task.minutes)
  }

  const settle = (task: Task, start: number | null) => {
    if (!reduced) setSettled(task.id)
    onSchedule(task, start)
  }

  const pickUp = (task: Task) => {
    setKeyMove({ id: task.id, origin: task.start, start: task.start })
    announce(
      `Picked up ${task.title}, ${describe(task, task.start)}. Arrow keys move it, Enter sets it down, Escape puts it back.`,
    )
  }

  const stepTo = (task: Task, start: number | null) => {
    const current = moving.current
    if (current === null) return
    setKeyMove({ ...current, start })
    announce(describe(task, start))
  }

  const putBack = (task: Task) => {
    const current = moving.current
    if (current === null || current.id !== task.id) return
    setKeyMove(null)
    announce(`Put back, ${describe(task, current.origin)}.`)
  }

  const drop = (task: Task) => {
    const current = moving.current
    if (current === null) return
    setKeyMove(null)
    pendingFocus.current = task.id
    if (current.start === current.origin) {
      announce(`Set down where it was, ${describe(task, current.start)}.`)
      return
    }
    settle(task, current.start)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, task: Task) => {
    const current = moving.current
    if (current === null || current.id !== task.id) return
    const step = event.shiftKey ? 60 : 15
    const along = (delta: number) =>
      current.start === null ? entrySlot(task) : clampStart(current.start + delta, task.minutes)
    const keys: Record<string, () => void> = {
      ArrowRight: () => stepTo(task, along(step)),
      ArrowLeft: () => stepTo(task, along(-step)),
      ArrowDown: () => stepTo(task, current.start ?? entrySlot(task)),
      ArrowUp: () => stepTo(task, null),
      Home: () => stepTo(task, DAY_START),
      End: () => stepTo(task, clampStart(DAY_END, task.minutes)),
      Escape: () => putBack(task),
    }
    const run = keys[event.key]
    if (run === undefined) return
    event.preventDefault()
    run()
  }

  const onClick = (event: MouseEvent<HTMLButtonElement>, task: Task) => {
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    // Enter, Space and assistive technology send clicks without a pointer: pick up or set down.
    if (event.detail === 0) {
      if (moving.current?.id === task.id) drop(task)
      else pickUp(task)
      return
    }
    if (moving.current === null) onOpen(task)
  }

  const dropTarget = (x: number, y: number, p: Press, task: Task) =>
    targetAt(scrollerRef.current, trackRef.current, rowRef.current, x, y, p.grabX, task.minutes)

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>, task: Task) => {
    if (event.button !== 0 || moving.current !== null) return
    suppressClick.current = false
    const rect = event.currentTarget.getBoundingClientRect()
    press.current = {
      id: task.id,
      pointerId: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      grabX: event.clientX - rect.left,
      grabY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      dragging: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>, task: Task) => {
    const p = press.current
    if (p === null || p.pointerId !== event.pointerId) return
    if (!p.dragging) {
      if (Math.hypot(event.clientX - p.x0, event.clientY - p.y0) < 6) return
      p.dragging = true
    }
    pointer.current = { x: event.clientX, y: event.clientY, task }
    const target = dropTarget(event.clientX, event.clientY, p, task)
    setDrag({
      id: task.id,
      title: task.title,
      x: event.clientX - p.grabX,
      y: event.clientY - p.grabY,
      width: p.width,
      height: p.height,
      target,
    })
  }

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>, task: Task) => {
    const p = press.current
    if (p === null || p.pointerId !== event.pointerId) return
    press.current = null
    if (!p.dragging) return
    suppressClick.current = true
    const target = dropTarget(event.clientX, event.clientY, p, task)
    pointer.current = null
    setDrag(null)
    if (target === null) return
    if (target.kind === "row") {
      if (task.start !== null) settle(task, null)
      return
    }
    if (target.start !== task.start) settle(task, target.start)
  }

  const onPointerCancel = () => {
    if (press.current === null) return
    press.current = null
    pointer.current = null
    setDrag(null)
  }

  const stoneActions: TaskActions = {
    ...actions,
    move: pickUp,
    placeNext: (task) => {
      pendingFocus.current = task.id
      settle(task, entrySlot(task))
    },
    lift: (task) => {
      pendingFocus.current = task.id
      settle(task, null)
    },
  }

  const handlers = (task: Task) => ({
    "data-stone-id": task.id,
    "aria-describedby": HINT_ID,
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => onPointerDown(event, task),
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => onPointerMove(event, task),
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => onPointerUp(event, task),
    onPointerCancel,
    onLostPointerCapture: onPointerCancel,
    onClick: (event: MouseEvent<HTMLButtonElement>) => onClick(event, task),
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => onKeyDown(event, task),
    onBlur: () => putBack(task),
  })

  const movingId = drag?.id ?? keyMove?.id ?? null
  const movingTask = movingId === null ? undefined : tasks.find((task) => task.id === movingId)
  const ghostStart =
    drag !== null ? (drag.target?.kind === "band" ? drag.target.start : null) : ghostKeyStart
  const ghostLane =
    movingTask !== undefined && ghostStart !== null
      ? previewLane(placed, lanes, movingTask.id, ghostStart, movingTask.minutes)
      : 0
  const rowTargeted =
    drag?.target?.kind === "row" ||
    (keyMove !== null && keyMove.start === null && keyMove.origin !== null)

  let hint = ""
  if (keyMove !== null)
    hint = "Arrow keys move it along the sand, Enter sets it down, Escape puts it back."
  else if (drag !== null && movingTask !== undefined) {
    if (drag.target?.kind === "band") {
      hint = `${movingTask.title} lands ${describe(movingTask, drag.target.start)}`
    } else if (drag.target?.kind === "row") {
      hint = `Let go to leave ${movingTask.title} above the waterline.`
    } else hint = "Let go to put it back."
  }

  const nowOnCoast = nowMinute !== null && nowMinute >= DAY_START && nowMinute <= DAY_END

  return (
    <div
      className={css.coast}
      onAnimationEnd={(event) => {
        if (event.target instanceof HTMLElement && event.target.hasAttribute("data-settle")) {
          setSettled(null)
        }
      }}
    >
      <p id={HINT_ID} className={css.srOnly}>
        Press Enter to pick the stone up, then use the arrow keys to move it by 15 minutes, Shift
        with an arrow for an hour, and Up to lift it above the waterline. Enter sets it down and
        Escape puts it back.
      </p>

      <section className={css.waterline} aria-labelledby="shoreline-waterline">
        <h2 id="shoreline-waterline" className={css.caption}>
          Above the waterline
        </h2>
        <div ref={rowRef} className={css.row} data-target={rowTargeted ? "" : undefined}>
          {unscheduled.length > 0 ? (
            <ul className={css.pebbles} aria-label="Stones waiting for an hour">
              {unscheduled.map((task) => (
                <li
                  key={task.id}
                  className={css.pebble}
                  data-kind={task.kind}
                  data-done={task.done ? "" : undefined}
                  data-focus={focus?.taskId === task.id ? focus.status : undefined}
                  data-moving={movingId === task.id ? "" : undefined}
                  data-settle={settled === task.id ? "" : undefined}
                >
                  <span
                    className={css.pebbleWater}
                    style={vars({ "--fill": fill(task) })}
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    className={css.pebbleStone}
                    aria-label={`${task.title}, ${formatDuration(task.minutes)}${task.done ? ", done" : ""}, above the waterline`}
                    {...handlers(task)}
                  >
                    {task.done ? (
                      <IconCheck className={css.pebbleCheck} aria-hidden="true" size={16} />
                    ) : null}
                    <span className={css.pebbleTitle}>{task.title}</span>
                    <span className={css.pebbleTime}>{formatDuration(task.minutes)}</span>
                  </button>
                  <TaskMenu
                    task={task}
                    focus={focus}
                    actions={stoneActions}
                    className={css.pebbleMenu}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className={css.empty}>Nothing waiting. Every stone has its hour.</p>
          )}
          <button type="button" className={css.add} onClick={onAdd} data-add-stone="">
            <IconPlus aria-hidden="true" size={18} stroke={1.75} />
            Add a stone
          </button>
        </div>
      </section>

      <div className={css.shore}>
        <h2 className={css.srOnly}>Today&rsquo;s coast</h2>
        <ScrollArea.Root className={css.scrollArea}>
          <ScrollArea.Viewport
            ref={scrollerRef}
            render={<section />}
            className={css.scroller}
            aria-label="Today from 7:00 to 23:00, scrolls sideways"
            data-coast=""
          >
            <div ref={trackRef} className={css.track} style={vars({ "--lanes": lanes })}>
              <div className={css.sand} aria-hidden="true" />
              {nowOnCoast ? (
                <div
                  className={css.wet}
                  style={vars({ "--now": nowMinute - DAY_START })}
                  aria-hidden="true"
                />
              ) : null}
              <div className={css.hours} aria-hidden="true">
                {HOURS.map((hour) => (
                  <span
                    key={hour}
                    className={css.hour}
                    style={vars({ "--at": hour * 60 - DAY_START })}
                    data-major={hour % 2 === 0 && hour > 7 && hour < 23 ? "" : undefined}
                  >
                    {hour % 2 === 0 && hour > 7 && hour < 23 ? hour : null}
                  </span>
                ))}
              </div>

              <ol className={css.stones} aria-label="Stones on the sand, earliest first">
                {placed.map(({ task, lane, reach }) => {
                  const start = task.start ?? DAY_START
                  const focused = Math.round(spentMs(task, focus, now ?? 0) / 60_000)
                  return (
                    <li
                      key={task.id}
                      className={css.slot}
                      style={vars({
                        "--at": start - DAY_START,
                        "--len": task.minutes,
                        "--reach": reach,
                        "--lane": lane,
                      })}
                    >
                      <button
                        type="button"
                        className={css.stone}
                        data-kind={task.kind}
                        data-done={task.done ? "" : undefined}
                        data-focus={focus?.taskId === task.id ? focus.status : undefined}
                        data-moving={movingId === task.id ? "" : undefined}
                        data-settle={settled === task.id ? "" : undefined}
                        aria-labelledby={`shoreline-${task.id}-title shoreline-${task.id}-time`}
                        {...handlers(task)}
                      >
                        <span
                          className={css.water}
                          style={vars({ "--fill": fill(task) })}
                          aria-hidden="true"
                        />
                        {task.done ? (
                          <IconCheck className={css.check} aria-hidden="true" size={16} />
                        ) : null}
                      </button>
                      <div className={css.label}>
                        <span id={`shoreline-${task.id}-title`} className={css.title}>
                          {task.title}
                        </span>
                        <span className={css.meta}>
                          <span id={`shoreline-${task.id}-time`} className={css.time}>
                            {spanText(start, task.minutes)}
                            <span className={css.srOnly}>
                              {task.done
                                ? ", done"
                                : focused > 0
                                  ? `, ${focused} of ${task.minutes} minutes focused`
                                  : ""}
                            </span>
                          </span>
                          <TaskMenu task={task} focus={focus} actions={stoneActions} />
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ol>

              {movingTask !== undefined && ghostStart !== null ? (
                <div
                  ref={ghostRef}
                  className={css.ghost}
                  style={vars({
                    "--at": ghostStart - DAY_START,
                    "--len": movingTask.minutes,
                    "--lane": ghostLane,
                  })}
                  aria-hidden="true"
                >
                  <span className={css.ghostTime}>{formatClock(ghostStart)}</span>
                </div>
              ) : null}

              {nowOnCoast ? (
                <div
                  className={css.now}
                  style={vars({ "--now": nowMinute - DAY_START })}
                  aria-hidden="true"
                >
                  <span className={css.nowTime}>{formatClock(Math.floor(nowMinute))}</span>
                </div>
              ) : null}
              <div className={css.sea} aria-hidden="true" />
            </div>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar className={css.scrollbar} orientation="horizontal">
            <ScrollArea.Thumb className={css.thumb} />
          </ScrollArea.Scrollbar>
        </ScrollArea.Root>
        {scheduled.length === 0 ? (
          <p className={css.bare}>The sand is bare. Drag a stone down to give it an hour.</p>
        ) : null}
        <p className={css.hint} aria-hidden="true">
          {hint}
        </p>
      </div>

      {drag !== null ? (
        <div
          className={css.avatar}
          data-over={drag.target === null ? undefined : drag.target.kind}
          style={{
            width: drag.width,
            height: drag.height,
            transform: `translate3d(${drag.x}px, ${drag.y}px, 0)`,
          }}
          aria-hidden="true"
        >
          <span className={css.avatarTitle}>{drag.title}</span>
        </div>
      ) : null}
    </div>
  )
}
