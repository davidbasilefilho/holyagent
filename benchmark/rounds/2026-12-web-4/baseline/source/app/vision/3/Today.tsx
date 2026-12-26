"use client"

import { Button } from "@base-ui/react/button"
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react"

import { announce } from "../../../lib/tide/announce"
import { DAY_MINUTES, QUARTER, type Task } from "../../../lib/tide/data"
import { clock24, durationLong, durationShort } from "../../../lib/tide/format"
import {
  focusedMs,
  minuteOfDay,
  nearestFreeStart,
  overlaps,
  scheduledTasks,
  tide,
  unscheduledTasks,
  useNow,
  useReducedMotion,
  type TideState,
  type Timer,
} from "../../../lib/tide/store"
import { Centre, type Placing } from "./Centre"
import { Face } from "./Face"
import { Figure } from "./Figure"
import { Hand, type Sweep } from "./Hand"
import {
  DAY_BAND,
  MID_RADIUS,
  NIGHT_BAND,
  angleOf,
  bandAt,
  circleArc,
  minuteAt,
  pointerOnDial,
  polar,
  spanPath,
} from "./geometry"
import { useDrag, type Drag } from "./useDrag"
import styles from "./dial.module.css"

interface Payload {
  readonly id: string
  readonly from: "arc" | "list"
}

interface Move {
  readonly id: string
  readonly start: number
  readonly via: "key" | "pointer"
}

const NO_TASKS: readonly Task[] = []
const KEYS_ID = "dial3-keys"
/** A fine line just inside the ring marks the task shown in the centre. */
const SELECT_DAY = { outer: DAY_BAND.inner - 9, inner: DAY_BAND.inner - 12 }
const SELECT_NIGHT = { outer: NIGHT_BAND.inner - 9, inner: NIGHT_BAND.inner - 12 }
const LIST_KEYS_ID = "dial3-list-keys"

function span(task: Task, start: number): string {
  return `${task.title}, ${clock24(start)} to ${clock24(start + task.duration)}`
}

/** Today: the dial with its arcs and hand, the waiting list and the day's sums. */
export function Today({
  state,
  onEdit,
}: {
  readonly state: TideState | null
  readonly onEdit: (id: string) => void
}) {
  const reduced = useReducedMotion()
  const minuteClock = useNow(60_000)
  const tasks = state?.tasks ?? NO_TASKS
  const timer = state?.timer ?? null
  const dayStart = state?.dayStart ?? 0
  const scheduled = scheduledTasks(tasks)
  const waiting = unscheduledTasks(tasks)
  const nowMinute = state && minuteClock !== null ? minuteOfDay(minuteClock, dayStart) : null

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [move, setMove] = useState<Move | null>(null)
  const [overList, setOverList] = useState(false)
  const [focusRequest, setFocusRequest] = useState<{ id: string; n: number } | null>(null)

  const dialRef = useRef<SVGSVGElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const grab = useRef(0)
  const arcRefs = useRef(new Map<string, SVGGElement>())
  const rowRefs = useRef(new Map<string, HTMLButtonElement>())

  useEffect(() => {
    if (!focusRequest) return
    const target = arcRefs.current.get(focusRequest.id) ?? rowRefs.current.get(focusRequest.id)
    target?.focus()
  }, [focusRequest])

  const byId = (id: string) => tasks.find((task) => task.id === id)

  // The store stops the timer by itself when a task's time runs out; say so.
  const lastTimer = useRef<Timer | null>(null)
  useEffect(() => {
    const previous = lastTimer.current
    lastTimer.current = timer
    if (!previous || timer) return
    const task = tasks.find((candidate) => candidate.id === previous.taskId)
    if (task && task.focusedMs >= task.duration * 60_000) announce(`Time is up on ${task.title}.`)
  }, [timer, tasks])

  // ---------------------------------------------------------------- placing on the rim

  function commit(id: string, start: number) {
    const task = byId(id)
    if (!task) return
    const fresh = task.start === null
    if (task.start !== start) tide.schedule(id, start)
    setMove(null)
    setSelectedId(id)
    setOpenId(null)
    announce(`${fresh ? "Scheduled" : "Moved"} ${span(task, start)}.`)
    setFocusRequest({ id, n: Date.now() })
  }

  function pointerStart(drag: Drag<Payload>): number | null {
    const task = byId(drag.payload.id)
    const svg = dialRef.current
    if (!task || !svg) return null
    const { radius, angle } = pointerOnDial(svg, drag.x, drag.y)
    if (radius < 250 || radius > 560) return null
    const desired = minuteAt(angle) - grab.current
    return nearestFreeStart(tasks, task.duration, desired, task.id)
  }

  function overWaiting(x: number, y: number): boolean {
    const rect = listRef.current?.getBoundingClientRect()
    return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
  }

  const { drag, bind } = useDrag<Payload>({
    onStart(next) {
      const task = byId(next.payload.id)
      const svg = dialRef.current
      if (!task || !svg) return
      if (next.payload.from === "arc" && task.start !== null) {
        const { angle } = pointerOnDial(svg, next.x, next.y)
        grab.current = Math.min(task.duration, Math.max(0, minuteAt(angle) - task.start))
      } else {
        grab.current = Math.floor(task.duration / 2 / QUARTER) * QUARTER
      }
      setHoverId(null)
    },
    onMove(next) {
      const start = pointerStart(next)
      setOverList(start === null && next.payload.from === "arc" && overWaiting(next.x, next.y))
      setMove(start === null ? null : { id: next.payload.id, start, via: "pointer" })
    },
    onDrop(next) {
      const start = pointerStart(next)
      setOverList(false)
      const task = byId(next.payload.id)
      if (start !== null) {
        commit(next.payload.id, start)
      } else if (task && task.start !== null && overWaiting(next.x, next.y)) {
        tide.unschedule(task.id)
        setMove(null)
        announce(`${task.title} moved back to waiting.`)
      } else {
        setMove(null)
      }
    },
    onCancel() {
      setMove(null)
      setOverList(false)
      announce("Move cancelled.")
    },
  })

  function pickUp(task: Task) {
    const present = nowMinute === null ? 9 * 60 : Math.ceil(nowMinute / QUARTER) * QUARTER
    const start =
      task.start ?? nearestFreeStart(tasks, task.duration, Math.min(present, DAY_MINUTES - task.duration), task.id)
    if (start === null) {
      announce(`There is no free time left today for ${task.title}.`)
      return
    }
    setMove({ id: task.id, start, via: "key" })
    announce(
      `${task.start === null ? "Placing" : "Moving"} ${span(task, start)}. Arrow keys move it, Enter places it, Escape cancels.`,
    )
  }

  const keyMoving = move?.via === "key" ? move : null
  useEffect(() => {
    if (!keyMoving) return
    const onKey = (event: KeyboardEvent) => {
      const task = tasks.find((candidate) => candidate.id === keyMoving.id)
      if (!task) return
      const step = (direction: 1 | -1, size: number) => {
        let candidate = keyMoving.start + direction * size
        while (
          candidate >= 0 &&
          candidate + task.duration <= DAY_MINUTES &&
          overlaps(tasks, candidate, task.duration, task.id)
        ) {
          candidate += direction * QUARTER
        }
        if (candidate < 0 || candidate + task.duration > DAY_MINUTES) {
          announce(direction > 0 ? "No free time later today." : "No free time earlier today.")
          return
        }
        setMove({ ...keyMoving, start: candidate })
        announce(span(task, candidate))
      }
      const jump = (to: number) => {
        const start = nearestFreeStart(tasks, task.duration, to, task.id)
        if (start === null) return
        setMove({ ...keyMoving, start })
        announce(span(task, start))
      }
      switch (event.key) {
        case "ArrowRight":
        case "ArrowUp":
          step(1, event.shiftKey ? 60 : QUARTER)
          break
        case "ArrowLeft":
        case "ArrowDown":
          step(-1, event.shiftKey ? 60 : QUARTER)
          break
        case "Home":
          jump(0)
          break
        case "End":
          jump(DAY_MINUTES - task.duration)
          break
        case "Enter":
        case " ":
          commit(task.id, keyMoving.start)
          break
        case "Escape":
          setMove(null)
          announce("Move cancelled.")
          break
        case "Tab":
          setMove(null)
          announce("Move cancelled.")
          return
        default:
          return
      }
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  })

  function onItemKey(event: ReactKeyboardEvent, task: Task) {
    if (move) return
    if (event.key.startsWith("Arrow") || event.key === "m" || event.key === "M") {
      event.preventDefault()
      pickUp(task)
    }
  }

  // ---------------------------------------------------------------- focus and the rest

  function startFocus(task: Task) {
    if (task.start === null && nowMinute !== null) {
      const present = Math.floor(nowMinute / QUARTER) * QUARTER
      const start = nearestFreeStart(tasks, task.duration, present, task.id)
      if (start !== null) tide.schedule(task.id, start)
    }
    tide.startFocus(task.id)
    setSelectedId(task.id)
    setOpenId(null)
    announce(`Focus started on ${task.title}.`)
  }

  function setDone(task: Task, done: boolean) {
    tide.setDone(task.id, done)
    announce(done ? `${task.title} done.` : `${task.title} reopened.`)
  }

  // ---------------------------------------------------------------- what the centre shows

  const focusTask = timer ? byId(timer.taskId) : undefined
  const chosen = selectedId ? scheduled.find((task) => task.id === selectedId) : undefined
  const current =
    nowMinute === null
      ? undefined
      : (scheduled.find(
          (task) =>
            !task.done &&
            task.start !== null &&
            task.start <= nowMinute &&
            nowMinute < task.start + task.duration,
        ) ??
        scheduled.find((task) => !task.done && task.start !== null && task.start >= nowMinute))
  const centreTask = chosen ?? focusTask ?? current ?? null

  const moving = move ? byId(move.id) : undefined
  const placing: Placing | null =
    move && moving
      ? {
          id: move.id,
          title: moving.title,
          start: move.start,
          duration: moving.duration,
          via: move.via,
          fresh: moving.start === null,
        }
      : null

  const sweep: Sweep | null =
    focusTask && focusTask.start !== null && timer
      ? {
          start: focusTask.start,
          duration: focusTask.duration,
          bankedMs: focusTask.focusedMs,
          startedAt: timer.startedAt,
        }
      : null

  const hovered = hoverId ? byId(hoverId) : undefined
  const caption = placing
    ? null
    : hovered && hovered.start !== null
      ? `${hovered.title}, ${clock24(hovered.start)}–${clock24(hovered.start + hovered.duration)}`
      : null

  const presentHour = nowMinute === null ? null : Math.floor(nowMinute / 60)
  const presentAngle = nowMinute === null ? null : angleOf(nowMinute)
  const ghost = drag && !move ? byId(drag.payload.id) : undefined

  return (
    <div className={styles.today} data-dragging={drag ? "" : undefined}>
      <p id={KEYS_ID} className="sr-only">
        Enter opens the task in the centre of the dial. Arrow keys or M pick it up and move it
        around the dial a quarter-hour at a time, an hour with Shift; Home and End jump to the
        first and last free time. Enter places it, Escape cancels.
      </p>
      <p id={LIST_KEYS_ID} className="sr-only">
        Enter shows the task&apos;s actions. Arrow keys or M pick it up and put it on the dial at
        the next free time; move it with the arrow keys, place it with Enter, cancel with Escape.
      </p>

      <section className={styles.waiting} aria-labelledby="dial3-waiting">
        <div
          ref={listRef}
          className={styles.waitingInner}
          data-over={overList ? "" : undefined}
        >
          <h2 id="dial3-waiting" className={styles.sideHeading}>
            waiting <span className={styles.count}>{state ? waiting.length : ""}</span>
          </h2>
          {state && waiting.length === 0 ? (
            <p className={styles.empty}>Nothing waiting. New tasks without a time land here.</p>
          ) : null}
          <ul className={styles.waitingList}>
            {waiting.map((task) => {
              const open = openId === task.id
              const lifted = move?.id === task.id || drag?.payload.id === task.id
              return (
                <li key={task.id} className={styles.waitingItem} data-lifted={lifted ? "" : undefined}>
                  <button
                    type="button"
                    ref={(element) => {
                      if (element) rowRefs.current.set(task.id, element)
                      else rowRefs.current.delete(task.id)
                    }}
                    className={styles.waitingRow}
                    aria-expanded={open}
                    aria-controls={`dial3-actions-${task.id}`}
                    aria-describedby={LIST_KEYS_ID}
                    onClick={() => setOpenId(open ? null : task.id)}
                    onKeyDown={(event) => onItemKey(event, task)}
                    {...bind({ id: task.id, from: "list" })}
                  >
                    <span className={styles.waitingTitle}>{task.title}</span>
                    <span className={styles.waitingDuration}>{durationShort(task.duration)}</span>
                  </button>
                  <div
                    id={`dial3-actions-${task.id}`}
                    className={styles.rowActions}
                    hidden={!open}
                  >
                    <Button className={styles.action} onClick={() => pickUp(task)}>
                      place
                    </Button>
                    <Button className={styles.action} onClick={() => startFocus(task)}>
                      focus now
                    </Button>
                    <Button className={styles.action} onClick={() => onEdit(task.id)}>
                      edit
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
          <p className={styles.sideHint}>
            {overList ? "release to take it off the dial" : "drag onto the rim to place"}
          </p>
        </div>
      </section>

      <section className={styles.dialWrap} aria-label="Today's dial, all twenty-four hours">
        <div className={styles.dialBox}>
          <svg ref={dialRef} className={styles.dial} viewBox="-500 -500 1000 1000">
            <Face presentHour={presentHour} />
            <g>
              {scheduled.map((task, index) => (
                <Arc
                  key={task.id}
                  task={task}
                  index={index}
                  selected={centreTask?.id === task.id}
                  inFocus={timer?.taskId === task.id}
                  lifted={move?.id === task.id}
                  bind={bind}
                  register={(element) => {
                    if (element) arcRefs.current.set(task.id, element)
                    else arcRefs.current.delete(task.id)
                  }}
                  onSelect={() => setSelectedId(task.id)}
                  onKey={(event) => onItemKey(event, task)}
                  onHover={(on) => setHoverId(on ? task.id : null)}
                  focusedMinutes={timer?.taskId === task.id ? 0 : task.focusedMs / 60_000}
                />
              ))}
            </g>
            {placing ? (
              <path
                className={styles.preview}
                d={spanPath(placing.start, placing.start + placing.duration, { inset: 3 })}
              />
            ) : null}
            {state ? <Hand sweep={sweep} dayStart={dayStart} reduced={reduced} /> : null}
            {presentAngle !== null && sweep ? (
              <PresentMark angle={presentAngle} />
            ) : null}
          </svg>
          <section className={styles.centre} aria-label="Task in the centre of the dial">
            <Centre
              ready={state !== null}
              task={centreTask}
              timer={timer}
              placing={placing}
              dayStart={dayStart}
              onFocus={startFocus}
              onPause={() => {
                tide.pauseFocus()
                if (focusTask) announce(`Focus paused on ${focusTask.title}.`)
              }}
              onResume={() => {
                tide.resumeFocus()
                if (focusTask) announce(`Focus resumed on ${focusTask.title}.`)
              }}
              onStop={() => {
                tide.stopFocus()
                if (focusTask) announce(`Focus stopped on ${focusTask.title}.`)
              }}
              onDone={setDone}
              onEdit={(task) => onEdit(task.id)}
            />
          </section>
        </div>
        <p className={styles.caption} aria-hidden="true">
          {caption ?? "\u00a0"}
        </p>
      </section>

      <DaySums state={state} />

      {ghost ? (
        <div
          className={styles.ghost}
          aria-hidden="true"
          style={{
            transform:
              drag?.payload.from === "list"
                ? `translate3d(${drag.x - drag.offsetX}px, ${drag.y - drag.offsetY}px, 0)`
                : `translate3d(${(drag?.x ?? 0) + 14}px, ${(drag?.y ?? 0) + 12}px, 0)`,
            width: drag?.payload.from === "list" ? drag.width : undefined,
          }}
        >
          <span className={styles.waitingTitle}>{ghost.title}</span>
          <span className={styles.waitingDuration}>{durationShort(ghost.duration)}</span>
        </div>
      ) : null}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------

interface ArcProps {
  readonly task: Task
  readonly index: number
  readonly selected: boolean
  readonly inFocus: boolean
  readonly lifted: boolean
  readonly focusedMinutes: number
  readonly bind: ReturnType<typeof useDrag<Payload>>["bind"]
  readonly register: (element: SVGGElement | null) => void
  readonly onSelect: () => void
  readonly onKey: (event: ReactKeyboardEvent) => void
  readonly onHover: (on: boolean) => void
}

/** One task on the rim: an annular sector that grows out from its start when placed. */
function Arc(props: ArcProps) {
  const { task, index, selected, inFocus, lifted, focusedMinutes } = props
  const start = task.start ?? 0
  const end = start + task.duration
  const [firstStart] = useState(start)
  const maskId = `dial3-grow-${task.id}`
  const focusedLabel =
    focusedMinutes >= 1 ? `, ${durationLong(Math.floor(focusedMinutes))} focused` : ""
  const label = `${span(task, start)}${task.done ? ", done" : ""}${inFocus ? ", in focus" : focusedLabel}`
  const classes = [styles.arc]
  if (task.done) classes.push(styles.arcDone)
  if (selected) classes.push(styles.arcSelected)
  if (lifted) classes.push(styles.arcLifted)

  return (
    <g
      ref={props.register}
      // SVG has no <button>: the arc is a focusable sector with button semantics and keys.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={selected}
      aria-describedby={KEYS_ID}
      className={classes.join(" ")}
      onClick={props.onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          props.onSelect()
          return
        }
        props.onKey(event)
      }}
      onPointerEnter={() => props.onHover(true)}
      onPointerLeave={() => props.onHover(false)}
      onFocus={() => props.onHover(true)}
      onBlur={() => props.onHover(false)}
      {...props.bind({ id: task.id, from: "arc" })}
    >
      <path className={styles.arcHit} d={spanPath(start, end, { outset: 16, seam: 0 })} />
      <mask id={maskId} maskUnits="userSpaceOnUse" x={-500} y={-500} width={1000} height={1000}>
        <path
          key={start}
          className={styles.grow}
          d={circleArc(MID_RADIUS, angleOf(start) - 1, angleOf(end) + 1)}
          pathLength={1}
          style={{ animationDelay: start === firstStart ? `${180 + index * 90}ms` : "0ms" }}
        />
      </mask>
      <g mask={`url(#${maskId})`}>
        <path className={styles.arcFill} d={spanPath(start, end, { inset: 3 })} />
        {!task.done && focusedMinutes > 0 ? (
          <path
            className={styles.shadow}
            d={spanPath(start, start + Math.min(task.duration, focusedMinutes), {
              inset: 3,
            })}
          />
        ) : null}
      </g>
      {selected ? (
        <path
          className={styles.arcMark}
          d={spanPath(start, end, { day: SELECT_DAY, night: SELECT_NIGHT, seam: 0.35 })}
        />
      ) : null}
      <path className={styles.arcRing} d={spanPath(start, end, { outset: 4, seam: 0 })} />
    </g>
  )
}

/** The present minute, a small vermilion mark outside the rim while the hand is busy. */
function PresentMark({ angle }: { readonly angle: number }) {
  const band = bandAt(angle)
  const [x, y] = polar(band.outer + 11, angle)
  return <circle className={styles.present} cx={x} cy={y} r={5} aria-hidden="true" />
}

// ---------------------------------------------------------------------------------------------

/** The day in three sums, beside the dial. */
function DaySums({ state }: { readonly state: TideState | null }) {
  const now = useNow(1000)
  const tasks = state?.tasks ?? NO_TASKS
  const scheduled = scheduledTasks(tasks)
  const planned = scheduled.reduce((sum, task) => sum + task.duration, 0)
  const focused =
    state && now !== null
      ? tasks.reduce((sum, task) => sum + focusedMs(task, state.timer, now), 0) / 60_000
      : 0
  const done = tasks.filter((task) => task.done).length
  return (
    <section className={styles.sums} aria-labelledby="dial3-sums">
      <h2 id="dial3-sums" className={styles.sideHeading}>
        today
      </h2>
      <dl className={styles.sumList}>
        <div className={styles.sum}>
          <dt>planned</dt>
          <dd>{state ? <Figure minutes={planned} /> : "\u00a0"}</dd>
        </div>
        <div className={styles.sum}>
          <dt>focused</dt>
          <dd>{state ? <Figure minutes={Math.floor(focused)} /> : "\u00a0"}</dd>
        </div>
        <div className={styles.sum}>
          <dt>done</dt>
          <dd>
            {state ? (
              <span className={styles.figure}>
                {done}
                <span className={styles.unit}> of </span>
                {tasks.length}
              </span>
            ) : (
              "\u00a0"
            )}
          </dd>
        </div>
      </dl>
      <p className={styles.sideHint}>the narrow, darker part of the ring is the night, 23 to 6</p>
    </section>
  )
}
