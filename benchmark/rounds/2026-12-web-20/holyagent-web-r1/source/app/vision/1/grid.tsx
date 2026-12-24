"use client"

import {
  IconCalendarPlus,
  IconCheck,
  IconClock,
  IconInbox,
  IconPlus,
  IconStopwatch,
  IconTable,
  IconTimeline,
} from "@tabler/icons-react"
import { useLayoutEffect, useRef } from "react"

import { actionsOf, FocusControls, PlacingBar } from "../../tide/controls"
import { type CategoryId, categoryLabel, type Task } from "../../tide/data"
import { boxAt, reducedMotion, type TaskDrag, useTaskDrag } from "../../tide/drag"
import { type Placing, usePlacing } from "../../tide/placing"
import { cx, Hidden, Shell, Spoken, Tip } from "../../tide/shell"
import { progressOf, remainingOf, type Tide, useTide } from "../../tide/store"
import { TaskDialog, useTaskDialog } from "../../tide/task-dialog"
import {
  clock,
  countdown,
  dateParts,
  DAY_END,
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

import styles from "./grid.module.css"

const VIEWS = ["day", "inbox", "focus", "week"] as const

const Mark = ({ of }: { readonly of: CategoryId }) => (
  <i className={styles["mark"]} data-category={of} aria-hidden="true" />
)

/** Where a stretch of time lies on the timeline. */
const slot = (start: number, minutes: number) => ({
  top: `${dayShare(start) * 100}%`,
  height: `${(minutes / DAY_LENGTH) * 100}%`,
})

export function Grid() {
  return (
    <Shell skin={styles}>
      <Planner />
    </Shell>
  )
}

function Planner() {
  const tide = useTide()
  const dialog = useTaskDialog()
  const [view, show] = useView(VIEWS, "day")
  const placing = usePlacing(tide, { onBegin: () => show("day") })
  const inboxRef = useRef<HTMLElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const dayRef = useRef<HTMLDivElement>(null)
  const drag = useTaskDrag({
    tide,
    onLift: () => show("day"),
    reach: 45,
    settle: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    scroller: () => scrollRef.current,
    locate: (x, y) => {
      if (boxAt(inboxRef.current, x, y)) return { zone: "list" }
      const day = dayRef.current?.getBoundingClientRect()
      if (!boxAt(scrollRef.current, x, y) || day === undefined) return undefined
      return { zone: "day", minute: DAY_START + ((y - day.top) / day.height) * DAY_LENGTH }
    },
  })
  const date = dateParts(tide.now)
  const inWeek = view === "week"
  const running = tide.phase === "running" ? tide.focusTask : undefined
  const tabs = [
    { id: "inbox", label: "Inbox", Icon: IconInbox },
    { id: "day", label: "Day", Icon: IconTimeline },
    {
      id: "focus",
      label: running ? countdown(remainingOf(running)) : "Focus",
      Icon: IconStopwatch,
    },
    { id: "week", label: "Week", Icon: IconTable },
  ] as const

  return (
    <div className={cx(styles["theme"], styles["root"])}>
      <header className={styles["header"]}>
        <h1>
          {date.weekday} {date.day}
          <span>
            {date.month} {date.year}
          </span>
        </h1>
        <nav className={styles["nav"]} aria-label="Views">
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              data-view={id}
              aria-current={id === view || (id === "day" && !inWeek) ? "page" : undefined}
              data-on={id === view}
              onClick={() => show(id)}
            >
              <Icon size={20} aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>
        <button id="add-task" type="button" className={styles["add"]} onClick={dialog.add}>
          <IconPlus size={20} aria-hidden="true" />
          Add task
        </button>
      </header>
      <main className={styles["main"]} data-view={view} key={inWeek ? "week" : "day"}>
        {inWeek ? (
          <Week tide={tide} />
        ) : (
          <>
            <section className={styles["inbox"]} aria-labelledby="inbox-title" ref={inboxRef}>
              <Inbox tide={tide} drag={drag} placing={placing} />
            </section>
            <section className={styles["day"]} aria-labelledby="day-title">
              <Day
                tide={tide}
                drag={drag}
                placing={placing}
                scrollRef={scrollRef}
                dayRef={dayRef}
              />
            </section>
            <section className={styles["focus"]} aria-labelledby="focus-title">
              <Focus tide={tide} placing={placing} edit={dialog.edit} />
            </section>
          </>
        )}
      </main>
      <PlacingBar placing={placing} skin={styles} />
      {drag.held && (
        <div
          ref={drag.ghostRef}
          className={styles["ghost"]}
          style={{ width: Math.min(drag.held.width, 320) }}
        >
          <Mark of={drag.held.task.category} />
          <span>{drag.held.task.title}</span>
          <span className={styles["mono"]}>{length(drag.held.task.minutes)}</span>
        </div>
      )}
      <TaskDialog
        tide={tide}
        dialog={dialog}
        skin={styles}
        mark={(category) => <Mark of={category} />}
      />
      <Spoken>{tide.spoken}</Spoken>
    </div>
  )
}

interface PartProps {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly placing: Placing
}

function Inbox({ tide, drag, placing }: PartProps) {
  const open = tide.waiting.filter((task) => !task.done).length
  return (
    <>
      <div className={styles["heading"]}>
        <h2 id="inbox-title">Inbox</h2>
        <span>{open} waiting</span>
      </div>
      <ul className={styles["list"]} data-over={drag.target?.zone === "list" || undefined}>
        {tide.waiting.map((task) => (
          <li
            key={task.id}
            data-held={drag.isHeld(task.id) || undefined}
            data-selected={tide.selected?.id === task.id || undefined}
            data-done={task.done || undefined}
          >
            <button
              id={`task-${task.id}`}
              type="button"
              className={styles["item"]}
              aria-pressed={tide.selected?.id === task.id}
              onPointerDown={drag.pick(task)}
              onClick={() => tide.select(task.id)}
            >
              <span className={styles["title"]}>
                {task.title}
                {task.done && <Hidden>, done</Hidden>}
              </span>
              <span className={styles["meta"]}>
                <Mark of={task.category} />
                {categoryLabel(task.category)}, {length(task.minutes)}
              </span>
            </button>
            <Tip label={task.done ? "Not done" : "Done"} skin={styles}>
              <button
                type="button"
                className={styles["icon"]}
                aria-label={`${task.title} is done`}
                aria-pressed={task.done}
                onClick={() => tide.toggleDone(task)}
              >
                <IconCheck size={20} aria-hidden="true" />
              </button>
            </Tip>
            <Tip label="Schedule" skin={styles}>
              <button
                type="button"
                className={styles["icon"]}
                aria-label={`Schedule ${task.title}`}
                onClick={() => placing.begin(task)}
              >
                <IconCalendarPlus size={20} aria-hidden="true" />
              </button>
            </Tip>
          </li>
        ))}
      </ul>
      {tide.waiting.length === 0 && (
        <p className={styles["empty"]}>Nothing waits. Add a task, or drag one back here.</p>
      )}
    </>
  )
}

function Day({
  tide,
  drag,
  placing,
  scrollRef,
  dayRef,
}: PartProps & {
  readonly scrollRef: React.RefObject<HTMLDivElement | null>
  readonly dayRef: React.RefObject<HTMLDivElement | null>
}) {
  const inDay = tide.minute >= DAY_START
  const toNow = (behavior: ScrollBehavior) => {
    const scroller = scrollRef.current
    if (scroller === null) return
    const top = dayShare(tide.minute) * scroller.scrollHeight - scroller.clientHeight / 3
    scroller.scrollTo({ top, behavior })
  }
  // The timeline opens at the present moment.
  const opened = useRef(false)
  useLayoutEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })
  const target = drag.target?.zone === "day" ? drag.target : null
  const { active } = placing

  return (
    <>
      <div className={styles["heading"]}>
        <h2 id="day-title">Day</h2>
        <button
          type="button"
          className={styles["now"]}
          onClick={() => toNow(reducedMotion() ? "instant" : "smooth")}
        >
          <IconClock size={18} aria-hidden="true" />
          Now
        </button>
      </div>
      <div className={styles["scroll"]} ref={scrollRef}>
        <div className={styles["timeline"]} ref={dayRef}>
          {HOURS.map((hour) => (
            <div key={hour} className={styles["hour"]} style={{ top: `${dayShare(hour) * 100}%` }}>
              <span aria-hidden="true">{clock(hour)}</span>
            </div>
          ))}
          <ol className={styles["blocks"]}>
            {tide.scheduled.map((task) => {
              const start = task.start ?? 0
              const running = tide.isTimed(task.id)
              return (
                <li key={task.id} style={slot(start, task.minutes)}>
                  <i
                    className={styles["band"]}
                    data-running={running || undefined}
                    style={{ transform: `scaleY(${progressOf(task)})` }}
                  />
                  <button
                    id={`task-${task.id}`}
                    type="button"
                    className={styles["block"]}
                    data-size={task.minutes}
                    data-done={task.done || undefined}
                    data-running={running || undefined}
                    data-held={drag.isHeld(task.id) || undefined}
                    aria-pressed={tide.selected?.id === task.id}
                    onPointerDown={drag.pick(task)}
                    onClick={() => tide.select(task.id)}
                  >
                    <span className={styles["title"]}>
                      {task.done ? (
                        <IconCheck size={16} aria-hidden="true" />
                      ) : (
                        <Mark of={task.category} />
                      )}
                      <span>{task.title}</span>
                      {task.done && <Hidden>, done</Hidden>}
                    </span>
                    <span className={styles["meta"]}>
                      <span>{categoryLabel(task.category)}</span>
                      <span className={styles["mono"]}>{span(start, task.minutes)}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          {inDay && (
            <div className={styles["nowLine"]} style={{ top: `${dayShare(tide.minute) * 100}%` }}>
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
              style={slot(target.start, drag.held.task.minutes)}
            >
              {target.clash === undefined
                ? span(target.start, drag.held.task.minutes)
                : `Overlaps ${target.clash.title}`}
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
                    DAY_START + ((event.clientY - box.top) / box.height) * (DAY_END - DAY_START),
                  )
                }}
              />
              <div
                {...placing.sliderProps}
                ref={placing.sliderRef}
                className={styles["outline"]}
                style={slot(active.start, active.task.minutes)}
              >
                {span(active.start, active.task.minutes)}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}

const STATUS = {
  idle: "Up next",
  running: "Running",
  paused: "Paused",
  finished: "Time is up",
} as const

function Focus({
  tide,
  placing,
  edit,
}: {
  readonly tide: Tide
  readonly placing: Placing
  readonly edit: (task: Task) => void
}) {
  const { focusTask, selected, phase, totals } = tide
  const apart = selected !== undefined && selected.id !== focusTask?.id
  const subject = selected ?? focusTask
  return (
    <>
      <div className={styles["heading"]}>
        <h2 id="focus-title">Focus</h2>
        <span>{STATUS[phase]}</span>
      </div>
      {focusTask === undefined ? (
        <p className={styles["empty"]}>Every task is done. Add one to focus on it.</p>
      ) : (
        <div className={styles["timer"]} data-phase={phase}>
          <p className={styles["subject"]}>{focusTask.title}</p>
          <p className={styles["meta"]}>
            <Mark of={focusTask.category} />
            {categoryLabel(focusTask.category)}
            <span className={styles["mono"]}>
              {focusTask.start === null
                ? length(focusTask.minutes)
                : span(focusTask.start, focusTask.minutes)}
            </span>
          </p>
          <p className={styles["numerals"]} role="timer" aria-label="Time left">
            {countdown(remainingOf(focusTask))}
          </p>
          <div className={styles["progress"]}>
            <i style={{ transform: `scaleX(${progressOf(focusTask)})` }} />
          </div>
          <p className={styles["meta"]}>
            {length(focusTask.focused / 60)} of {length(focusTask.minutes)} focused
          </p>
          <FocusControls tide={tide} skin={styles} />
        </div>
      )}
      {subject && (
        <div className={styles["actions"]}>
          {apart && <h3>{subject.title}</h3>}
          <ul>
            {actionsOf(tide, subject, { placing, edit, list: "inbox" })
              .filter(({ key }) => key !== "focus" || apart)
              .map(({ key, label, Icon, run }) => (
                <li key={key}>
                  <button type="button" onClick={run}>
                    <Icon size={18} aria-hidden="true" />
                    {label}
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
      <dl className={styles["totals"]}>
        <div>
          <dt>Planned today</dt>
          <dd>{hoursOf(totals.planned)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{hoursOf(totals.focused)}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {totals.done} of {totals.count}
          </dd>
        </div>
      </dl>
    </>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const week = weekOf(tide.now, tide.tasks)
  const most = Math.max(...week.days.map((day) => day.planned))
  return (
    <>
      <section className={styles["week"]} aria-labelledby="week-title">
        <div className={styles["heading"]}>
          <h2 id="week-title">Week</h2>
          <span>{week.range}</span>
        </div>
        <table className={styles["table"]}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
              <th scope="col">
                Share <span className={styles["wide"]}>focused</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {week.days.map((day, index) => (
              <tr key={day.key} data-today={day.today || undefined}>
                <th scope="row">
                  {day.weekday}
                  <span>{day.today ? "Today so far" : day.date}</span>
                </th>
                <td>{hoursOf(day.planned)}</td>
                <td>{hoursOf(day.focused)}</td>
                <td>
                  {day.done}/{day.count}
                </td>
                <td aria-label={percent(day.share)}>
                  <div className={styles["bar"]} style={{ animationDelay: `${index * 30}ms` }}>
                    <i style={{ width: `${(day.planned / most) * 100}%` }} />
                    <b style={{ width: `${(day.focused / most) * 100}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{hoursOf(week.planned)}</td>
              <td>{hoursOf(week.focused)}</td>
              <td>
                {week.done}/{week.count}
              </td>
              <td>{percent(week.share)}</td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section className={styles["categories"]} aria-labelledby="categories-title">
        <div className={styles["heading"]}>
          <h2 id="categories-title">Where the focus went</h2>
        </div>
        <ul>
          {week.categories.map(({ id, label, focused, share }) => (
            <li key={id}>
              <Mark of={id} />
              <span>{label}</span>
              <span className={styles["mono"]}>{hoursOf(focused)}</span>
              <span className={styles["mono"]}>{percent(share)}</span>
            </li>
          ))}
        </ul>
        <p className={styles["best"]}>
          {week.best.weekday} kept closest to its plan: {length(week.best.focused)} of{" "}
          {length(week.best.planned)}.
        </p>
      </section>
    </>
  )
}
