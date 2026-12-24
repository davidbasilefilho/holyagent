"use client"

import {
  IconCalendarPlus,
  IconChevronLeft,
  IconChevronRight,
  IconPlus,
  IconRipple,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef } from "react"

import { FocusButtons, useTaskActions } from "../../planner/actions"
import { type Category, categoryLabel, type Task } from "../../planner/data"
import { useTaskDrag } from "../../planner/drag"
import { CATEGORY_ICONS } from "../../planner/icons"
import { isMotionReduced, useSettle } from "../../planner/motion"
import {
  IconButton,
  Notices,
  PlacingBar,
  PlacingSlot,
  TaskEditor,
  useView,
} from "../../planner/parts"
import { PlannerProvider, TaskState, usePlanner } from "../../planner/planner"
import { secondsLeft } from "../../planner/state"
import {
  DAY_END,
  formatClock,
  formatDuration,
  formatHours,
  formatSpan,
  formatTime,
  month,
  weekday,
} from "../../planner/time"
import { WeekSheet } from "./week-sheet"

import styles from "./river.module.css"

const FLOAT = { duration: 700, easing: "cubic-bezier(0.25, 0.8, 0.3, 1)" }

type TaskDrag = ReturnType<typeof useTaskDrag>

const mark = (category: Category) => {
  const Icon = CATEGORY_ICONS[category]
  return <Icon className={styles["mark"]} size={18} stroke={1.75} aria-hidden="true" />
}

function Chip({ task, taskDrag }: { readonly task: Task; readonly taskDrag: TaskDrag }) {
  const { select, selectedId, place } = usePlanner()
  const ref = useRef<HTMLLIElement>(null)
  useSettle(ref, task.id, task.start, FLOAT)
  return (
    <li
      ref={ref}
      className={styles["chip"]}
      data-kind={task.category}
      data-task={task.id}
      data-done={task.done || undefined}
      data-selected={selectedId === task.id || undefined}
      data-lifted={taskDrag.drag?.task.id === task.id || undefined}
      onPointerDown={taskDrag.onPointerDown(task)}
    >
      <button
        type="button"
        className={styles["chipMain"]}
        aria-pressed={selectedId === task.id}
        onClick={() => select(task.id)}
      >
        {mark(task.category)}
        <span className="sr-only">{categoryLabel(task.category)}: </span>
        <span className={styles["chipTitle"]}>{task.title}</span>
        <span className={styles["chipLength"]}>
          {task.done ? "Done" : formatDuration(task.duration)}
        </span>
      </button>
      {!task.done && (
        <IconButton
          type="button"
          label={`Schedule ${task.title}`}
          tip={styles["tip"]}
          className={styles["chipPlace"]}
          onClick={() => place(task.id)}
        >
          <IconCalendarPlus size={18} stroke={1.75} aria-hidden="true" />
        </IconButton>
      )}
    </li>
  )
}

function Block({ task, taskDrag }: { readonly task: Task; readonly taskDrag: TaskDrag }) {
  const { select, selectedId, timer, running } = usePlanner()
  const ref = useRef<HTMLLIElement>(null)
  useSettle(ref, task.id, task.start, FLOAT)
  const share = Math.min(1, task.focused / 60 / task.duration)
  return (
    <li
      ref={ref}
      className={styles["block"]}
      style={{ "--start": task.start, "--length": task.duration } as CSSProperties}
      data-kind={task.category}
      data-task={task.id}
      data-done={task.done || undefined}
      data-live={(running && timer?.taskId === task.id) || undefined}
      data-selected={selectedId === task.id || undefined}
      data-narrow={task.duration < 30 || undefined}
      data-lifted={taskDrag.drag?.task.id === task.id || undefined}
      onPointerDown={taskDrag.onPointerDown(task)}
    >
      <span className={styles["blockWater"]} style={{ translate: `${(share - 1) * 100}% 0` }} />
      <button type="button" aria-pressed={selectedId === task.id} onClick={() => select(task.id)}>
        {mark(task.category)}
        <span className="sr-only">{categoryLabel(task.category)}: </span>
        <span className={styles["blockTitle"]}>{task.title}</span>
        <span className={styles["blockTime"]}>
          {formatTime(task.start ?? 0)}
          <span className="sr-only">, {formatDuration(task.duration)}</span>
        </span>
        <TaskState task={task} />
      </button>
    </li>
  )
}

/** The actions of the selected task, in a strip that is always there, so nothing moves. */
function ActionStrip() {
  const { selected } = usePlanner()
  const actions = useTaskActions(selected, { shelf: "To shelf" })
  return (
    <section className={styles["strip"]} aria-label="Selected task">
      {selected === undefined ? (
        <p className={styles["hint"]}>Choose a block or a chip to start, move or change it.</p>
      ) : (
        <>
          <p className={styles["stripText"]}>
            <strong>{selected.title}</strong>
            <span>
              {selected.start === null
                ? `${formatDuration(selected.duration)}, on the shelf`
                : formatSpan(selected.start, selected.duration)}
            </span>
          </p>
          <ul>
            {actions.map(({ key, label, icon: Icon, run, disabled }) => (
              <li key={key}>
                <button type="button" onClick={run} disabled={disabled}>
                  <Icon size={18} stroke={1.75} aria-hidden="true" />
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function FocusCard() {
  const { focusTask, running } = usePlanner()
  const share =
    focusTask === undefined ? 0 : Math.min(1, focusTask.focused / 60 / focusTask.duration)
  return (
    <section className={styles["card"]} aria-labelledby="river-focus">
      <header className={styles["cardHead"]}>
        <h2 id="river-focus">{focusTask?.title ?? "Nothing in focus"}</h2>
        <p>
          {focusTask === undefined
            ? "Choose a task to focus on."
            : `${
                focusTask.start === null
                  ? "On the shelf"
                  : formatSpan(focusTask.start, focusTask.duration)
              }, ${formatDuration(focusTask.focused / 60)} of ${formatDuration(focusTask.duration)} focused`}
        </p>
      </header>
      <div className={styles["band"]} data-live={running || undefined}>
        <span className={styles["water"]} style={{ translate: `${(share - 1) * 100}% 0` }}>
          <span className={styles["surf"]} />
        </span>
        <div className={styles["clock"]} role="timer" aria-label="Time left">
          {focusTask === undefined ? "00:00" : formatClock(secondsLeft(focusTask))}
        </div>
      </div>
      <FocusButtons styles={styles} />
    </section>
  )
}

function App() {
  const planner = usePlanner()
  const { dayStart, date, minute, scheduled, waiting, sessions, placing, running, today } = planner
  const [view, show] = useView(["day", "week"], "day")
  const river = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const taskDrag = useTaskDrag({
    minuteAt: (x, y) => {
      const frame = river.current?.getBoundingClientRect()
      const box = canvas.current?.getBoundingClientRect()
      if (frame === undefined || box === undefined) return null
      if (y < frame.top - 16 || y > frame.bottom + 16 || x < frame.left || x > frame.right)
        return null
      return dayStart + ((x - box.left) / box.width) * (DAY_END - dayStart)
    },
    shelf,
    scroller: river,
    axis: "x",
    reach: 30,
    back: FLOAT,
  })
  const { drag } = taskDrag
  const landing = drag?.start == null ? null : drag

  const showNow = (behavior: ScrollBehavior) => {
    const frame = river.current
    const box = canvas.current
    if (frame === null || box === null) return
    const at = ((minute - dayStart) / (DAY_END - dayStart)) * box.offsetWidth
    frame.scrollTo({ left: at - frame.clientWidth * 0.36, behavior })
  }
  const smooth = () => (isMotionReduced() ? "instant" : "smooth")
  const drift = (way: 1 | -1) => () =>
    river.current?.scrollBy({ left: way * river.current.clientWidth * 0.5, behavior: smooth() })
  useEffect(() => {
    showNow("instant")
    // The river opens on the present once, and then stays where the person left it.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  const hours = Array.from(
    { length: (DAY_END - dayStart) / 60 },
    (_, index) => dayStart / 60 + index,
  )
  const dayShare = today.planned === 0 ? 0 : Math.min(1, today.focused / today.planned)
  const planText = `${formatHours(today.focused)} of ${formatHours(today.planned)} hours focused`

  return (
    <>
      <main className={styles["app"]}>
        <header className={styles["top"]}>
          <h1>
            {weekday(date)}, <span>{`${date.getDate()} ${month(date)}`}</span>
          </h1>
          <div className={styles["topActions"]}>
            <button type="button" className={styles["button"]} onClick={() => show("week")}>
              <IconRipple size={18} stroke={1.75} aria-hidden="true" />
              Week
            </button>
            <button type="button" className={styles["add"]} onClick={() => planner.edit(null)}>
              <IconPlus size={18} aria-hidden="true" />
              Add task
            </button>
          </div>
          <div className={styles["plan"]}>
            <span style={{ scale: `${dayShare} 1` }} />
          </div>
          <p className={styles["planText"]}>{planText}</p>
          <div className={styles["drift"]}>
            <button type="button" onClick={drift(-1)}>
              <IconChevronLeft size={18} aria-hidden="true" />
              Earlier
            </button>
            <button type="button" onClick={() => showNow(smooth())}>
              Now
            </button>
            <button type="button" onClick={drift(1)}>
              Later
              <IconChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <section className={styles["river"]} aria-labelledby="river-day">
          <h2 id="river-day" className="sr-only" tabIndex={-1} data-after-remove="">
            Today on the water
          </h2>
          <div className={styles["scroller"]} ref={river}>
            <div
              ref={canvas}
              className={styles["canvas"]}
              style={
                { "--from": dayStart, "--hours": hours.length, "--minute": minute } as CSSProperties
              }
            >
              <div aria-hidden="true">
                {hours.map((hour) => (
                  <span
                    key={hour}
                    className={styles["hour"]}
                    style={{ "--start": hour * 60 } as CSSProperties}
                  >
                    {formatTime(hour * 60)}
                  </span>
                ))}
                {sessions.map((session) => (
                  <span
                    key={`${session.taskId}-${session.from}`}
                    className={styles["depth"]}
                    style={
                      {
                        "--start": session.from,
                        "--length": session.to - session.from,
                      } as CSSProperties
                    }
                  />
                ))}
                <span className={styles["now"]} data-live={running || undefined}>
                  <span>{formatTime(minute)}</span>
                </span>
              </div>
              <ol>
                {scheduled.map((task) => (
                  <Block key={task.id} task={task} taskDrag={taskDrag} />
                ))}
              </ol>
              {landing !== null && landing.start !== null && (
                <div
                  className={styles["slot"]}
                  data-blocked={landing.blocker && ""}
                  style={
                    {
                      "--start": landing.start,
                      "--length": landing.task.duration,
                    } as CSSProperties
                  }
                >
                  {landing.blocker === undefined ? formatTime(landing.start) : "Taken"}
                </div>
              )}
              {placing !== null && (
                <PlacingSlot
                  className={styles["slot"]}
                  style={
                    {
                      "--start": placing.start,
                      "--length": placing.task.duration,
                    } as CSSProperties
                  }
                >
                  {placing.blocker === undefined ? formatTime(placing.start) : "Taken"}
                </PlacingSlot>
              )}
            </div>
          </div>
          <span className={styles["waveBack"]} aria-hidden="true" />
          <span className={styles["wave"]} aria-hidden="true" />
          <span className={styles["waveLow"]} aria-hidden="true" />
        </section>

        <div className={styles["stripBox"]}>
          {placing === null ? <ActionStrip /> : <PlacingBar styles={styles} />}
        </div>

        <div className={styles["lower"]}>
          <section ref={shelf} className={styles["shelf"]} aria-labelledby="river-shelf">
            <h2 id="river-shelf">On the shelf</h2>
            {waiting.length === 0 ? (
              <p className={styles["hint"]}>
                The shelf is clear. Drag a block here to keep it for later.
              </p>
            ) : (
              <ul>
                {waiting.map((task) => (
                  <Chip key={task.id} task={task} taskDrag={taskDrag} />
                ))}
              </ul>
            )}
          </section>
          <FocusCard />
        </div>
      </main>

      {drag !== null && (
        <div
          ref={taskDrag.layerRef}
          className={styles["layer"]}
          data-kind={drag.task.category}
          aria-hidden="true"
        >
          {mark(drag.task.category)}
          <span>{drag.task.title}</span>
        </div>
      )}
      <WeekSheet styles={styles} open={view === "week"} onClose={() => show("day")} />
      <TaskEditor styles={styles} mark={mark} />
      <Notices styles={styles} />
    </>
  )
}

/** Vision 2: the day as a river, with the tide coming in. */
export function River() {
  return (
    <PlannerProvider className={styles["theme"]}>
      <App />
    </PlannerProvider>
  )
}
