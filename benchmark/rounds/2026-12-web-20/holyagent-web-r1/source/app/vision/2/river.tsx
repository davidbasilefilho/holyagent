"use client"

import { Dialog } from "@base-ui/react/dialog"
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconPlus,
  IconRipple,
  IconX,
} from "@tabler/icons-react"
import { useLayoutEffect, useRef, useState } from "react"

import { CATEGORY_ICONS, FocusControls, PlacingBar } from "../../tide/controls"
import { type CategoryId, categoryLabel, type Task } from "../../tide/data"
import { boxAt, reducedMotion, type TaskDrag, useTaskDrag } from "../../tide/drag"
import { type Placing, usePlacing } from "../../tide/placing"
import { cx, Hidden, Shell, Spoken } from "../../tide/shell"
import { progressOf, remainingOf, type Tide, useTide } from "../../tide/store"
import { TaskDialog, useTaskDialog } from "../../tide/task-dialog"
import { TaskPopover } from "../../tide/task-popover"
import {
  clock,
  countdown,
  dateParts,
  DAY_LENGTH,
  DAY_START,
  dayShare,
  HOURS,
  hoursOf,
  length,
  percent,
  span,
  weekOf,
} from "../../tide/time"
import { useView } from "../../tide/view"

import styles from "./river.module.css"

const Kind = ({ of, size = 18 }: { readonly of: CategoryId; readonly size?: number }) => {
  const Icon = CATEGORY_ICONS[of]
  return <Icon size={size} aria-hidden="true" className={styles["kind"]} />
}

/** Where a stretch of time lies on the river. */
const reach = (start: number, minutes: number) => ({
  left: `${dayShare(start) * 100}%`,
  width: `${(minutes / DAY_LENGTH) * 100}%`,
})

export function River() {
  return (
    <Shell skin={styles}>
      <Planner />
    </Shell>
  )
}

function Planner() {
  const tide = useTide()
  const dialog = useTaskDialog()
  const [view, show] = useView(["day", "week"] as const, "day")
  const [openId, setOpenId] = useState<string | null>(null)
  const placing = usePlacing(tide, { onBegin: () => setOpenId(null) })
  const shelfRef = useRef<HTMLElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const streamRef = useRef<HTMLDivElement>(null)
  const drag = useTaskDrag({
    tide,
    reach: 45,
    settle: { duration: 600, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    scroller: () => scrollRef.current,
    locate: (x, y) => {
      if (boxAt(shelfRef.current, x, y)) return { zone: "list" }
      const stream = streamRef.current?.getBoundingClientRect()
      if (!boxAt(scrollRef.current, x, y) || stream === undefined) return undefined
      return { zone: "day", minute: DAY_START + ((x - stream.left) / stream.width) * DAY_LENGTH }
    },
  })
  const date = dateParts(tide.now)
  const { totals } = tide
  const share = totals.planned === 0 ? 0 : totals.focused / totals.planned
  const open = (task: Task) => {
    tide.select(task.id)
    setOpenId((current) => (current === task.id ? null : task.id))
  }

  return (
    <div className={cx(styles["theme"], styles["root"])}>
      <header className={styles["header"]}>
        <h1>
          <span>{date.weekday}</span> {date.day} {date.month}
        </h1>
        <p>
          {length(totals.focused)} of {length(totals.planned)} focused
        </p>
        <div className={styles["tools"]}>
          <button type="button" className={styles["tool"]} onClick={() => show("week")}>
            <IconRipple size={20} aria-hidden="true" />
            Week
          </button>
          <button
            id="add-task"
            type="button"
            className={cx(styles["tool"], styles["add"])}
            onClick={dialog.add}
          >
            <IconPlus size={20} aria-hidden="true" />
            Add task
          </button>
        </div>
        <div className={styles["dayLine"]} aria-hidden="true">
          <i style={{ transform: `scaleX(${share})` }} />
        </div>
      </header>
      <main className={styles["main"]}>
        <Water
          tide={tide}
          drag={drag}
          placing={placing}
          open={open}
          scrollRef={scrollRef}
          streamRef={streamRef}
        />
        <FocusBand tide={tide} />
        <section
          className={styles["shelf"]}
          aria-labelledby="shelf-title"
          ref={shelfRef}
          data-over={drag.target?.zone === "list" || undefined}
        >
          <h2 id="shelf-title">On the shelf</h2>
          <ul>
            {tide.waiting.map((task) => (
              <li key={task.id}>
                <button
                  id={`task-${task.id}`}
                  type="button"
                  className={styles["chip"]}
                  data-category={task.category}
                  data-done={task.done || undefined}
                  data-held={drag.isHeld(task.id) || undefined}
                  aria-haspopup="dialog"
                  aria-expanded={openId === task.id}
                  onPointerDown={drag.pick(task)}
                  onClick={() => open(task)}
                >
                  {task.done ? (
                    <IconCheck size={18} aria-hidden="true" />
                  ) : (
                    <Kind of={task.category} />
                  )}
                  <Hidden>{categoryLabel(task.category)}: </Hidden>
                  <span>{task.title}</span>
                  <small>{length(task.minutes)}</small>
                  {task.done && <Hidden>, done</Hidden>}
                </button>
              </li>
            ))}
          </ul>
          {tide.waiting.length === 0 && (
            <p>The shelf is empty. Add a task, or bring one back here.</p>
          )}
        </section>
      </main>
      <TaskPopover
        tide={tide}
        placing={placing}
        edit={dialog.edit}
        id={drag.held === null ? openId : null}
        close={() => setOpenId(null)}
        list="shelf"
        skin={styles}
      />
      <PlacingBar placing={placing} skin={styles} />
      {drag.held && (
        <div
          ref={drag.ghostRef}
          className={cx(styles["chip"], styles["ghost"])}
          data-category={drag.held.task.category}
        >
          <Kind of={drag.held.task.category} />
          <span>{drag.held.task.title}</span>
          <small>{length(drag.held.task.minutes)}</small>
        </div>
      )}
      <TaskDialog
        tide={tide}
        dialog={dialog}
        skin={styles}
        mark={(category) => <Kind of={category} />}
      />
      <WeekSheet tide={tide} open={view === "week"} close={() => show("day")} />
      <Spoken>{tide.spoken}</Spoken>
    </div>
  )
}

function Water({
  tide,
  drag,
  placing,
  open,
  scrollRef,
  streamRef,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly placing: Placing
  readonly open: (task: Task) => void
  readonly scrollRef: React.RefObject<HTMLDivElement | null>
  readonly streamRef: React.RefObject<HTMLDivElement | null>
}) {
  const glide = (): ScrollBehavior => (reducedMotion() ? "instant" : "smooth")
  const toNow = (behavior: ScrollBehavior) => {
    const river = scrollRef.current
    const stream = streamRef.current
    if (river === null || stream === null) return
    const left = dayShare(tide.minute) * stream.offsetWidth - river.clientWidth / 4
    river.scrollTo({ left, behavior })
  }
  const move = (direction: number) => {
    const river = scrollRef.current
    river?.scrollBy({ left: direction * river.clientWidth * 0.6, behavior: glide() })
  }
  // The river opens at the present moment.
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })
  const target = drag.target?.zone === "day" ? drag.target : null
  const { active } = placing

  return (
    <section className={styles["river"]} aria-labelledby="river-title">
      <div className={styles["riverHead"]}>
        <h2 id="river-title">Today</h2>
        <button type="button" onClick={() => move(-1)}>
          <IconChevronLeft size={18} aria-hidden="true" />
          Earlier
        </button>
        <button type="button" onClick={() => toNow(glide())}>
          <IconClock size={18} aria-hidden="true" />
          Now
        </button>
        <button type="button" onClick={() => move(1)}>
          Later
          <IconChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <div className={styles["bed"]}>
        <div className={styles["scroll"]} ref={scrollRef}>
          <div className={styles["stream"]} ref={streamRef}>
            <div className={styles["deepWater"]} aria-hidden="true">
              <div className={cx(styles["wave"], styles["back"])} />
              {tide.scheduled.map((task) => (
                <i
                  key={task.id}
                  className={styles["deep"]}
                  style={{
                    ...reach(task.start ?? 0, task.minutes),
                    transform: `scaleX(${progressOf(task)})`,
                  }}
                />
              ))}
            </div>
            {HOURS.map((hour) => (
              <div
                key={hour}
                className={styles["hour"]}
                style={{ left: `${dayShare(hour) * 100}%` }}
                aria-hidden="true"
              >
                <span>{clock(hour)}</span>
              </div>
            ))}
            <ol>
              {tide.scheduled.map((task, index) => {
                const start = task.start ?? 0
                return (
                  <li key={task.id} style={reach(start, task.minutes)}>
                    <button
                      id={`task-${task.id}`}
                      type="button"
                      className={styles["block"]}
                      style={{ animationDelay: `${index * 50}ms` }}
                      data-size={task.minutes}
                      data-lane={index % 2}
                      data-category={task.category}
                      data-done={task.done || undefined}
                      data-running={tide.isTimed(task.id) || undefined}
                      data-held={drag.isHeld(task.id) || undefined}
                      aria-haspopup="dialog"
                      aria-pressed={tide.selected?.id === task.id}
                      onPointerDown={drag.pick(task)}
                      onClick={() => open(task)}
                    >
                      <span className={styles["blockTitle"]}>{task.title}</span>
                      <span className={styles["blockTime"]}>
                        {task.done ? (
                          <IconCheck size={18} aria-hidden="true" />
                        ) : (
                          <Kind of={task.category} />
                        )}
                        <Hidden>
                          , {categoryLabel(task.category)}, {task.done ? "done, " : ""}
                          {span(start, task.minutes)}
                        </Hidden>
                        <span aria-hidden="true">
                          {clock(start)}
                          <span> to {clock(start + task.minutes)}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
            <div className={styles["surface"]} aria-hidden="true">
              <div className={cx(styles["wave"], styles["front"])} />
            </div>
            {tide.minute >= DAY_START && (
              <div className={styles["now"]} style={{ left: `${dayShare(tide.minute) * 100}%` }}>
                <span>
                  <Hidden>Now </Hidden>
                  {clock(tide.minute)}
                </span>
              </div>
            )}
            {target && drag.held && (
              <div
                className={styles["outline"]}
                data-clash={target.clash !== undefined || undefined}
                style={reach(target.start, drag.held.task.minutes)}
              >
                <span>{target.clash === undefined ? clock(target.start) : "Taken"}</span>
              </div>
            )}
            {active && (
              <>
                <div
                  className={styles["catcher"]}
                  aria-hidden="true"
                  onClick={(event) => {
                    const box = event.currentTarget.getBoundingClientRect()
                    placing.moveTo(
                      DAY_START + ((event.clientX - box.left) / box.width) * DAY_LENGTH,
                    )
                  }}
                />
                <div
                  {...placing.sliderProps}
                  ref={placing.sliderRef}
                  className={styles["outline"]}
                  style={reach(active.start, active.task.minutes)}
                >
                  <span>{clock(active.start)}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

const STATUS = {
  idle: "Next to focus on",
  running: "The tide is coming in",
  paused: "Paused",
  finished: "Time is up",
} as const

function FocusBand({ tide }: { readonly tide: Tide }) {
  const { focusTask: task, phase } = tide
  const progress = task === undefined ? 0 : progressOf(task)
  return (
    <section className={styles["focus"]} aria-labelledby="focus-title" data-phase={phase}>
      <div
        className={styles["fill"]}
        style={{ transform: `translateX(${(progress - 1) * 100}%)` }}
        data-empty={progress === 0 || undefined}
        aria-hidden="true"
      >
        <i />
      </div>
      {task === undefined ? (
        <div className={styles["focusText"]}>
          <h2 id="focus-title">All done for today</h2>
          <p>Add a task when you want to focus again.</p>
        </div>
      ) : (
        <>
          <div className={styles["focusText"]}>
            <p>{STATUS[phase]}</p>
            <h2 id="focus-title">{task.title}</h2>
            <p>
              {task.start === null
                ? `${length(task.minutes)} planned, not scheduled yet`
                : `${span(task.start, task.minutes)}, ${length(task.focused / 60)} focused`}
            </p>
          </div>
          <p className={styles["numerals"]} role="timer" aria-label="Time left">
            {countdown(remainingOf(task))}
          </p>
          <FocusControls tide={tide} skin={styles} />
        </>
      )}
    </section>
  )
}

const CHART = { width: 700, height: 220, top: 20 }

/** A smooth line through one value a day, flat at both shores. */
const swell = (values: ReadonlyArray<number>, most: number) => {
  const step = CHART.width / values.length
  const points = values.map((value, index) => ({
    x: (index + 0.5) * step,
    y: CHART.height - (value / most) * (CHART.height - CHART.top),
  }))
  const first = points[0]
  const last = points.at(-1)
  if (first === undefined || last === undefined) return ""
  const curves = points.slice(1).map((point, index) => {
    const before = points[index] ?? point
    const middle = (before.x + point.x) / 2
    return `C${middle},${before.y} ${middle},${point.y} ${point.x},${point.y}`
  })
  return `M0,${first.y} L${first.x},${first.y} ${curves.join(" ")} L${CHART.width},${last.y}`
}

function WeekSheet({
  tide,
  open,
  close,
}: {
  readonly tide: Tide
  readonly open: boolean
  readonly close: () => void
}) {
  const week = weekOf(tide.now, tide.tasks)
  const most = Math.max(...week.days.map((day) => day.planned))
  const focused = swell(
    week.days.map((day) => day.focused),
    most,
  )
  const planned = swell(
    week.days.map((day) => day.planned),
    most,
  )
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className={cx(styles["theme"], styles["sheetVeil"])} />
        <Dialog.Popup className={cx(styles["theme"], styles["sheet"])}>
          <div className={styles["sheetHead"]}>
            <Dialog.Title>The past week</Dialog.Title>
            <p>{week.range}</p>
            <Dialog.Close className={styles["tool"]}>
              <IconX size={20} aria-hidden="true" />
              Close
            </Dialog.Close>
          </div>
          <dl className={styles["sums"]}>
            <div>
              <dt>Focused</dt>
              <dd>{length(week.focused)}</dd>
            </div>
            <div>
              <dt>Planned</dt>
              <dd>{length(week.planned)}</dd>
            </div>
            <div>
              <dt>Tasks done</dt>
              <dd>
                {week.done} of {week.count}
              </dd>
            </div>
          </dl>
          <div className={styles["chart"]}>
            <svg
              viewBox={`0 0 ${CHART.width} ${CHART.height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <g className={styles["swell"]}>
                <path className={styles["swellWater"]} d={`${focused} V${CHART.height} H0 Z`} />
                <path className={styles["swellEdge"]} d={focused} />
              </g>
              <path className={styles["swellPlan"]} d={planned} />
            </svg>
            <p className={styles["legend"]}>
              <span>
                <i data-kind="focused" />
                Focused
              </span>
              <span>
                <i data-kind="planned" />
                Planned
              </span>
            </p>
          </div>
          <ol className={styles["days"]}>
            {week.days.map((day) => (
              <li key={day.key} data-today={day.today || undefined}>
                <h3>
                  {day.weekday.slice(0, 3)}
                  <Hidden>{day.weekday.slice(3)}</Hidden>
                </h3>
                <strong>
                  {hoursOf(day.focused)}
                  <Hidden> hours focused</Hidden>
                </strong>
                <span>of {hoursOf(day.planned)}</span>
                <span className={styles["daysDone"]}>
                  <IconCheck size={14} aria-hidden="true" />
                  {day.done}/{day.count}
                  <Hidden> tasks done</Hidden>
                </span>
              </li>
            ))}
          </ol>
          <p className={styles["note"]}>
            {week.best.weekday} ran closest to its plan, with {percent(week.best.share)} of it
            focused.
          </p>
          <h3 className={styles["sheetSub"]}>Where the focus went</h3>
          <ul className={styles["kinds"]}>
            {week.categories.map(({ id, label, focused: minutes }) => (
              <li key={id} className={styles["chip"]} data-category={id}>
                <Kind of={id} />
                <span>{label}</span>
                <small>{length(minutes)}</small>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
