"use client"

import {
  IconArrowBack,
  IconCheck,
  IconCircleDashed,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRotate,
  IconTrash,
} from "@tabler/icons-react"
import { type PointerEvent, useRef, useState } from "react"

import { CategoryIcon } from "@/lib/tide/category-icon"
import { CATEGORY_NAMES, TODAY } from "@/lib/tide/example"
import {
  cx,
  Digits,
  FastSwitch,
  Hidden,
  MiniTimer,
  NoticeBar,
  PlaceBar,
  TipProvider,
} from "@/lib/tide/parts"
import {
  type CategoryId,
  clock,
  countdown,
  DAY_END,
  DAY_START,
  dayTotals,
  isScheduled,
  length,
  progress,
  remaining,
  scheduled,
  type ScheduledTask,
  span,
  type Task,
  waiting,
} from "@/lib/tide/plan"
import { focusSubject, type PlannerState } from "@/lib/tide/planner"
import { TaskDialog, useEditor } from "@/lib/tide/task-dialog"
import {
  focusSoon,
  placeSliderProps,
  type Placing,
  type Planner,
  removeTask,
  unscheduleTask,
  usePlacement,
  usePlanner,
} from "@/lib/tide/use-planner"
import { type DragPoint, useTaskDrag } from "@/lib/tide/use-task-drag"

import { fonts } from "./fonts"
import { angleOf, arcPath, BAND, minutesOf, RADIUS, shortest } from "./ring"
import { WeekRings } from "./week-rings"

import styles from "./nocturne.module.css"

const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, i) => DAY_START + i * 60)
const theme = cx(fonts, styles.theme)

export function Tone({ category }: { readonly category: CategoryId }) {
  return (
    <span aria-hidden="true" className={styles.tone} data-category={category}>
      <CategoryIcon category={category} />
    </span>
  )
}

/** The angle the ring is turned by, so that the chosen task, or the one being placed, is on top. */
const useTurn = (state: PlannerState, placing: Placing) => {
  const { placement } = placing
  const kept = placement?.mode === "keys" ? placement : undefined
  const task = state.tasks.find(({ id }) => id === (kept?.id ?? state.selected))
  const start = kept?.start ?? task?.start ?? null
  const [turn, setTurn] = useState(0)
  if (task === undefined || start === null) return turn
  const change = shortest(-angleOf(start + task.duration / 2) - turn)
  if (Math.abs(change) < 0.01) return turn
  setTurn(turn + change)
  return turn + change
}

/** Vision 3. The day as a clock face at night, with the timer as a hand that sweeps the ring. */
export function Nocturne() {
  const planner = usePlanner()
  const { state, dispatch } = planner
  const placing = usePlacement(planner, true)
  const editor = useEditor()
  const [week, setWeek] = useState(false)
  const [returning, setReturning] = useState(false)
  const ring = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const turn = useTurn(state, placing)

  /** The start of a task whose middle is under the pointer, while the pointer is on the ring. */
  const minutesAt = (id: string, { x, y }: DragPoint) => {
    const box = ring.current?.getBoundingClientRect()
    const task = state.tasks.find((candidate) => candidate.id === id)
    if (box === undefined || task === undefined) return null
    const dx = x - (box.left + box.width / 2)
    const dy = y - (box.top + box.height / 2)
    const distance = Math.hypot(dx, dy) / (box.width / 2)
    if (distance > 1.02 || distance < 0.3) return null
    const angle = (Math.atan2(dx, -dy) * 180) / Math.PI
    return minutesOf(angle - turn) - task.duration / 2
  }
  const returns = (id: string, { x, y }: DragPoint) => {
    const box = list.current?.getBoundingClientRect()
    return (
      box !== undefined &&
      x > box.left &&
      x < box.right &&
      y > box.top &&
      y < box.bottom &&
      state.tasks.some((task) => task.id === id && isScheduled(task))
    )
  }

  const { drag, ghostRef, grab } = useTaskDrag({
    onOver: (id, point) => {
      placing.point(id, minutesAt(id, point))
      setReturning(returns(id, point))
    },
    onDrop: (id, point) => {
      setReturning(false)
      if (returns(id, point)) {
        placing.cancel()
        dispatch({ type: "unschedule", id })
        return true
      }
      return placing.drop(id, minutesAt(id, point))
    },
    onCancel: () => {
      setReturning(false)
      placing.cancel()
    },
    target: ring,
    settle: { duration: 420, easing: "cubic-bezier(0.45, 0, 0.2, 1)" },
    ghost: { width: 232, height: 48 },
  })
  const dragged = state.tasks.find(({ id }) => id === drag?.id)
  const selected = state.tasks.find(({ id }) => id === state.selected)
  const sum = dayTotals(state.tasks)

  return (
    <TipProvider>
      <div className={cx(theme, styles.root)} data-dragging={drag === null ? undefined : ""}>
        <header className={styles.header}>
          <h1>
            <time dateTime={TODAY.iso}>
              {TODAY.weekday} {TODAY.day} {TODAY.month}
            </time>
          </h1>
          <nav aria-label="View" className={styles.views}>
            <button
              type="button"
              aria-current={week ? undefined : "page"}
              onClick={() => setWeek(false)}
            >
              Day
            </button>
            <button
              type="button"
              aria-current={week ? "page" : undefined}
              onClick={() => {
                placing.cancel()
                setWeek(true)
              }}
            >
              Week
            </button>
          </nav>
          <button type="button" className={styles.add} onClick={() => editor.add()}>
            <IconPlus aria-hidden="true" size={18} />
            Add task
          </button>
        </header>

        {week ? (
          <main className={styles.week} key="week">
            <WeekRings />
          </main>
        ) : (
          <main className={styles.day} key="day">
            <section
              ref={list}
              className={styles.waiting}
              aria-labelledby="waiting-title"
              data-returning={returning ? "" : undefined}
            >
              <h2 id="waiting-title">
                Waiting <span>{waiting(state.tasks).length}</span>
              </h2>
              <Waiting planner={planner} grab={grab} held={drag?.id} />
            </section>

            <section className={styles.dial} aria-label="The day as a ring">
              <div ref={ring} className={styles.ring}>
                <Ring planner={planner} placing={placing} turn={turn} grab={grab} held={drag?.id} />
                <Readout planner={planner} placing={placing} />
              </div>
            </section>

            <div className={styles.side}>
              <section aria-labelledby="agenda-title" className={styles.agenda}>
                <h2 id="agenda-title">
                  Agenda{" "}
                  <span>
                    {length(Math.floor(sum.focused))} of {length(sum.planned)}
                  </span>
                </h2>
                <Agenda planner={planner} />
              </section>
              {selected === undefined ? undefined : (
                <Details
                  key={selected.id}
                  planner={planner}
                  task={selected}
                  place={placing.begin}
                  edit={editor.edit}
                />
              )}
              <FastSwitch planner={planner} className={styles.fast ?? ""} />
            </div>
          </main>
        )}

        {dragged === undefined || drag === null ? undefined : (
          <div ref={ghostRef} className={styles.ghost} style={{ width: drag.width }}>
            <Tone category={dragged.category} />
            <span>{dragged.title}</span>
          </div>
        )}
        <MiniTimer planner={planner} watch={ring} className={styles.mini ?? ""} />
        <NoticeBar planner={planner} className={styles.notice ?? ""} />
        <TaskDialog
          planner={planner}
          editor={editor}
          mark={Tone}
          styles={{
            backdrop: cx(theme, styles.backdrop),
            popup: cx(theme, styles.dialog),
            menu: cx(theme, styles.menu),
          }}
        />
      </div>
    </TipProvider>
  )
}

interface GrabProps {
  readonly planner: Planner
  readonly grab: (event: PointerEvent<HTMLElement | SVGElement>, id: string) => void
  /** The task that is being dragged. */
  readonly held: string | undefined
}

function Waiting({ planner, grab, held }: GrabProps) {
  const { state, dispatch } = planner
  const tasks = waiting(state.tasks)
  if (tasks.length === 0)
    return <p className={styles.empty}>Every task has its hour. Add one to plan more.</p>
  return (
    <ul>
      {tasks.map((task) => (
        <li key={task.id}>
          <button
            type="button"
            className={styles.item}
            data-rest={task.id}
            data-focus-task={task.id}
            data-held={held === task.id ? "" : undefined}
            data-done={task.done ? "" : undefined}
            aria-pressed={state.selected === task.id}
            onPointerDown={(event) => grab(event, task.id)}
            onClick={() => dispatch({ type: "select", id: task.id })}
          >
            <Tone category={task.category} />
            <span className={styles.title}>{task.title}</span>
            {task.done ? <Hidden>, done</Hidden> : undefined}
            <span className={styles.figure}>{length(task.duration)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function Agenda({ planner }: { readonly planner: Planner }) {
  const { state, dispatch } = planner
  const tasks = scheduled(state.tasks)
  if (tasks.length === 0)
    return <p className={styles.empty}>The ring is empty. Drag a task onto its hour.</p>
  return (
    <ol>
      {tasks.map((task) => (
        <li key={task.id}>
          <button
            type="button"
            className={styles.item}
            data-focus-task={task.id}
            data-done={task.done ? "" : undefined}
            aria-pressed={state.selected === task.id}
            onClick={() => dispatch({ type: "select", id: task.id })}
          >
            <span className={styles.figure}>{clock(task.start)}</span>
            <span className={styles.title}>{task.title}</span>
            {task.done ? (
              <>
                <Hidden>, done</Hidden>
                <IconCheck aria-hidden="true" size={18} />
              </>
            ) : undefined}
          </button>
        </li>
      ))}
    </ol>
  )
}

interface RingProps extends GrabProps {
  readonly placing: Placing
  readonly turn: number
}

/** Puts something upright on the ring at an angle, whatever way the ring is turned. */
const upright = (angle: number, radius: number, turn: number) =>
  `rotate(${angle}deg) translateY(${-radius}px) rotate(${-angle - turn}deg)`

/**
 * The ring itself. It is a picture for the pointer: the agenda beside it lists the same tasks as
 * buttons, and the readout in the middle places them from the keyboard.
 */
function Ring({ planner, placing, turn, grab, held }: RingProps) {
  const { state, dispatch } = planner
  const { placement } = placing
  const timed = state.tasks.find(({ id }) => id === state.timer?.id)
  const target = state.tasks.find(({ id }) => id === placement?.id)
  const now = state.now / 60
  return (
    <svg viewBox="-320 -320 640 640" aria-hidden="true" className={styles.face}>
      <g className={styles.wheel} style={{ transform: `rotate(${turn}deg)` }}>
        <circle r={RADIUS} strokeWidth={BAND} className={styles.track} />
        <path
          d={arcPath(DAY_START, now - DAY_START, RADIUS, 0)}
          strokeWidth={BAND}
          className={styles.passed}
        />
        {HOURS.map((hour) => (
          <g key={hour}>
            <line
              y1={-(RADIUS + BAND / 2)}
              y2={-(RADIUS + BAND / 2 + 7)}
              className={styles.stroke}
              style={{ transform: `rotate(${angleOf(hour)}deg)` }}
            />
            <text
              className={styles.hour}
              data-odd={(hour / 60) % 2 === 1 ? "" : undefined}
              style={{ transform: upright(angleOf(hour), RADIUS + BAND / 2 + 21, turn) }}
            >
              {hour / 60}
            </text>
          </g>
        ))}
        {scheduled(state.tasks).map((task, index) => (
          <Arc
            key={`${task.id}-${task.start}-${task.duration}`}
            task={task}
            turn={turn}
            delay={index * 70}
            selected={state.selected === task.id}
            held={held === task.id}
            grab={grab}
            select={() => dispatch({ type: "select", id: task.id })}
          />
        ))}
        {placement === null || target === undefined ? undefined : (
          <path
            d={arcPath(placement.start, target.duration, RADIUS, 0.7)}
            strokeWidth={BAND}
            data-category={target.category}
            data-blocked={placement.blocker === null ? undefined : ""}
            className={styles.preview}
          />
        )}
        <line
          y1={-(RADIUS - BAND / 2 - 8)}
          y2={-(RADIUS + BAND / 2 + 8)}
          className={styles.now}
          style={{ transform: `rotate(${angleOf(now)}deg)` }}
        />
        {timed === undefined || !isScheduled(timed) ? undefined : (
          <g
            className={styles.hand}
            data-category={timed.category}
            data-running={state.timer?.running ? "" : undefined}
            style={{ transform: `rotate(${angleOf(timed.start + timed.focused / 60)}deg)` }}
          >
            <line y1={-(RADIUS - BAND / 2)} y2={-(RADIUS + BAND / 2)} className={styles.edge} />
            <line y1={-(RADIUS - BAND / 2)} y2={-(RADIUS - BAND / 2 - 34)} />
            <circle cy={-(RADIUS - BAND / 2 - 34)} r={8} />
          </g>
        )}
      </g>
    </svg>
  )
}

interface ArcProps {
  readonly task: ScheduledTask
  readonly turn: number
  readonly delay: number
  readonly selected: boolean
  readonly held: boolean
  readonly grab: GrabProps["grab"]
  readonly select: () => void
}

function Arc({ task, turn, delay, selected, held, grab, select }: ArcProps) {
  const done = task.done ? 1 : progress(task)
  const small = task.duration === 15
  return (
    <g
      className={styles.arc}
      data-category={task.category}
      data-held={held ? "" : undefined}
      data-selected={selected ? "" : undefined}
      onPointerDown={(event) => grab(event, task.id)}
      onClick={select}
      style={{ animationDelay: `${delay}ms` }}
    >
      <path
        d={arcPath(task.start, task.duration)}
        strokeWidth={BAND}
        pathLength={1}
        className={styles.planned}
        style={{ animationDelay: `${delay}ms` }}
      />
      {done === 0 ? undefined : (
        <path
          d={arcPath(task.start, task.duration)}
          strokeWidth={BAND}
          pathLength={1}
          className={styles.focused}
          style={{ strokeDasharray: `${done} 2`, animationDelay: `${delay}ms` }}
        />
      )}
      {selected ? (
        <path
          d={arcPath(task.start, task.duration, RADIUS - BAND / 2 - 5)}
          strokeWidth={3}
          className={styles.chosen}
        />
      ) : undefined}
      <g
        className={styles.badge}
        style={{ transform: upright(angleOf(task.start + task.duration / 2), RADIUS, turn) }}
      >
        <circle r={small ? 11 : 16} />
        <g transform={small ? "translate(-7 -7)" : "translate(-10 -10)"}>
          {task.done ? (
            <IconCheck size={small ? 14 : 20} stroke={2.4} />
          ) : (
            <CategoryIcon category={task.category} size={small ? 14 : 20} />
          )}
        </g>
      </g>
    </g>
  )
}

/** The middle of the ring: one large readout that says what is happening, and its controls. */
function Readout({ planner, placing }: { readonly planner: Planner; readonly placing: Placing }) {
  const { state, dispatch } = planner
  const { placement } = placing
  const { timer } = state
  const target = state.tasks.find(({ id }) => id === placement?.id)

  if (placement !== null && target !== undefined) {
    const slider =
      placement.mode === "keys" ? placeSliderProps(placing, target.title, target.duration) : {}
    return (
      <div className={styles.readout}>
        <div {...slider} className={styles.landing}>
          <p className={styles.state}>
            {placement.blocker === null ? "Would land at" : "Cannot land at"}
          </p>
          <p className={styles.numeral}>{clock(placement.start)}</p>
          <p className={styles.about} data-blocked={placement.blocker === null ? undefined : ""}>
            {placement.blocker ?? target.title}
          </p>
        </div>
        <PlaceBar planner={planner} placing={placing} className={styles.placebar ?? ""} />
      </div>
    )
  }

  const task = focusSubject(state)
  if (task === undefined) {
    const now = Math.floor(state.now / 60)
    return (
      <div className={styles.readout}>
        <p className={styles.state}>Now</p>
        <p className={styles.numeral}>{clock(now)}</p>
        <p className={styles.about}>Nothing is left today</p>
      </div>
    )
  }

  const spent = remaining(task) === 0
  return (
    <div className={styles.readout}>
      <p className={styles.state}>
        {task.done
          ? "Done"
          : timer === null
            ? "Time left"
            : timer.running
              ? "Focusing, time left"
              : "Paused, time left"}
      </p>
      <p className={styles.numeral} role="timer" aria-label="Time left">
        <Digits value={countdown(remaining(task))} />
      </p>
      <h2 className={styles.about}>{task.title}</h2>
      <div className={styles.controls}>
        {timer === null ? (
          task.done ? undefined : (
            <button
              type="button"
              data-start-focus=""
              className={styles.primary}
              onClick={() => dispatch({ type: spent ? "extend" : "start", id: task.id })}
            >
              {spent ? (
                <IconPlus aria-hidden="true" size={18} />
              ) : (
                <IconPlayerPlayFilled aria-hidden="true" size={18} />
              )}
              {spent ? "Add 15 min" : "Start focus"}
            </button>
          )
        ) : (
          <>
            <button
              type="button"
              className={styles.primary}
              onClick={() => dispatch({ type: timer.running ? "pause" : "resume" })}
            >
              {timer.running ? (
                <IconPlayerPauseFilled aria-hidden="true" size={18} />
              ) : (
                <IconPlayerPlayFilled aria-hidden="true" size={18} />
              )}
              {timer.running ? "Pause" : "Resume"}
            </button>
            <button
              type="button"
              className={styles.second}
              onClick={() => {
                dispatch({ type: "stop" })
                focusSoon("[data-start-focus]")
              }}
            >
              <IconPlayerStopFilled aria-hidden="true" size={18} />
              Stop
            </button>
          </>
        )}
      </div>
    </div>
  )
}

interface DetailsProps {
  readonly planner: Planner
  readonly task: Task
  readonly place: (id: string) => void
  readonly edit: (task: Task) => void
}

function Details({ planner, task, place, edit }: DetailsProps) {
  const { state, dispatch } = planner
  const timing = state.timer !== null
  return (
    <section className={styles.details} aria-labelledby="details-title">
      <h2 id="details-title">
        <Tone category={task.category} />
        <span>{task.title}</span>
      </h2>
      <p>
        {CATEGORY_NAMES[task.category]},{" "}
        {isScheduled(task) ? span(task.start, task.duration) : "not on the ring"}.{" "}
        {Math.floor(task.focused / 60)} of {task.duration} min focused.
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          onClick={() => dispatch({ type: "complete", id: task.id, done: !task.done })}
        >
          {task.done ? (
            <IconRotate aria-hidden="true" size={18} />
          ) : (
            <IconCheck aria-hidden="true" size={18} />
          )}
          {task.done ? "Reopen" : "Done"}
        </button>
        {timing && state.timer?.id !== task.id && !task.done ? (
          <button type="button" onClick={() => dispatch({ type: "start", id: task.id })}>
            <IconPlayerPlayFilled aria-hidden="true" size={16} />
            Focus on this
          </button>
        ) : undefined}
        <button type="button" onClick={() => place(task.id)}>
          <IconCircleDashed aria-hidden="true" size={18} />
          {isScheduled(task) ? "Move" : "Set on ring"}
        </button>
        {isScheduled(task) ? (
          <button type="button" onClick={() => unscheduleTask(planner, task.id)}>
            <IconArrowBack aria-hidden="true" size={18} />
            Take off
          </button>
        ) : undefined}
        <button type="button" onClick={() => edit(task)}>
          <IconPencil aria-hidden="true" size={18} />
          Edit
        </button>
        <button type="button" onClick={() => removeTask(planner, task.id)}>
          <IconTrash aria-hidden="true" size={18} />
          Remove
        </button>
      </div>
    </section>
  )
}
