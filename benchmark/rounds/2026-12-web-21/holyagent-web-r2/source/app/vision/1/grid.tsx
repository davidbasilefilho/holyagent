"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import {
  IconCalendarPlus,
  IconCheck,
  IconFocus2,
  IconInbox,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconTable,
  IconTimeline,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef } from "react"

import { FocusButtons, useTaskActions } from "../../planner/actions"
import { CATEGORIES, type Category, categoryLabel, type Task } from "../../planner/data"
import { useTaskDrag } from "../../planner/drag"
import { isMotionReduced, useSettle } from "../../planner/motion"
import {
  IconButton,
  Notices,
  PlacingBar,
  PlacingSlot,
  TaskEditor,
  useView,
} from "../../planner/parts"
import { PlannerProvider, TaskState, usePlanner, useWeek } from "../../planner/planner"
import { canStart, secondsLeft } from "../../planner/state"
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

import styles from "./grid.module.css"

const GLIDE = { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }

const VIEWS = ["inbox", "day", "focus", "week"] as const
type View = (typeof VIEWS)[number]

const TABS = [
  { view: "inbox", label: "Inbox", icon: IconInbox },
  { view: "day", label: "Day", icon: IconTimeline },
  { view: "focus", label: "Focus", icon: IconFocus2 },
  { view: "week", label: "Week", icon: IconTable },
] as const

const mark = (category: Category) => (
  <span className={styles["square"]} data-category={category} aria-hidden="true" />
)

type TaskDrag = ReturnType<typeof useTaskDrag>

function Row({ task, taskDrag }: { readonly task: Task; readonly taskDrag: TaskDrag }) {
  const { select, selectedId, start, place } = usePlanner()
  const ref = useRef<HTMLLIElement>(null)
  useSettle(ref, task.id, task.start, GLIDE)
  return (
    <li
      ref={ref}
      className={styles["row"]}
      data-task={task.id}
      data-done={task.done || undefined}
      data-lifted={taskDrag.drag?.task.id === task.id || undefined}
      onPointerDown={taskDrag.onPointerDown(task)}
    >
      <button
        type="button"
        className={styles["rowMain"]}
        aria-pressed={selectedId === task.id}
        onClick={() => select(task.id)}
      >
        {mark(task.category)}
        <span className={styles["name"]}>{task.title}</span>
        <span className={styles["meta"]}>
          {categoryLabel(task.category)}, {task.done ? "done" : formatDuration(task.duration)}
        </span>
      </button>
      <span className={styles["rowActions"]}>
        {canStart(task) && (
          <IconButton
            type="button"
            label={`Start focus on ${task.title}`}
            tip={styles["tip"]}
            className={styles["icon"]}
            onClick={() => start(task.id)}
          >
            <IconPlayerPlayFilled size={16} aria-hidden="true" />
          </IconButton>
        )}
        {!task.done && (
          <IconButton
            type="button"
            label={`Schedule ${task.title}`}
            tip={styles["tip"]}
            className={styles["icon"]}
            onClick={() => place(task.id)}
          >
            <IconCalendarPlus size={18} aria-hidden="true" />
          </IconButton>
        )}
      </span>
    </li>
  )
}

function Block({ task, taskDrag }: { readonly task: Task; readonly taskDrag: TaskDrag }) {
  const { select, selectedId, toggleDone, timer, running } = usePlanner()
  const ref = useRef<HTMLLIElement>(null)
  useSettle(ref, task.id, task.start, GLIDE)
  const live = running && timer?.taskId === task.id
  return (
    <li
      ref={ref}
      className={styles["block"]}
      style={{ "--start": task.start, "--length": task.duration } as CSSProperties}
      data-task={task.id}
      data-done={task.done || undefined}
      data-live={live || undefined}
      data-selected={selectedId === task.id || undefined}
      data-short={task.duration < 45 || undefined}
      data-quarter={task.duration < 30 || undefined}
      data-lifted={taskDrag.drag?.task.id === task.id || undefined}
      onPointerDown={taskDrag.onPointerDown(task)}
    >
      <span
        className={styles["progress"]}
        style={{ scale: `1 ${Math.min(1, task.focused / 60 / task.duration)}` }}
      />
      <button
        type="button"
        className={styles["blockMain"]}
        aria-pressed={selectedId === task.id}
        onClick={() => select(task.id)}
      >
        {mark(task.category)}
        <span className={styles["name"]}>{task.title}</span>
        <span className={styles["kindName"]}>{categoryLabel(task.category)}</span>
        <span className={styles["span"]}>{formatSpan(task.start ?? 0, task.duration)}</span>
        <TaskState task={task} />
      </button>
      <Checkbox.Root
        checked={task.done}
        aria-label={`${task.title} is done`}
        className={styles["check"]}
        data-no-drag=""
        onCheckedChange={() => toggleDone(task.id)}
      >
        <span>
          <Checkbox.Indicator render={<IconCheck size={12} stroke={3} aria-hidden="true" />} />
        </span>
      </Checkbox.Root>
    </li>
  )
}

function FocusPanel() {
  const { focusTask, selected, timerTask, running, today } = usePlanner()
  const actions = useTaskActions(selected, {
    shelf: "To inbox",
    without: timerTask !== undefined && timerTask.id !== selected?.id ? [] : ["start"],
  })
  const share = focusTask === undefined ? 0 : focusTask.focused / 60 / focusTask.duration
  return (
    <section className={styles["focus"]} aria-labelledby="grid-focus">
      <header className={styles["columnHead"]}>
        <h2 id="grid-focus">Focus</h2>
        <span className={styles["state"]}>
          {running ? "Running" : timerTask === undefined ? "Ready" : "Paused"}
        </span>
      </header>
      <div className={styles["focusBody"]}>
        <div
          className={styles["clock"]}
          role="timer"
          aria-label="Time left"
          data-live={running || undefined}
        >
          {focusTask === undefined ? "00:00" : formatClock(secondsLeft(focusTask))}
        </div>
        <div className={styles["band"]} data-live={running || undefined}>
          <span style={{ scale: `${Math.min(1, share)} 1` }} />
        </div>
        {focusTask === undefined ? (
          <p className={styles["meta"]}>Choose a task in the inbox or on the day.</p>
        ) : (
          <>
            <p className={styles["focusTitle"]}>{focusTask.title}</p>
            <p className={styles["meta"]}>
              {formatDuration(focusTask.focused / 60)} of {formatDuration(focusTask.duration)}{" "}
              focused
            </p>
          </>
        )}
        <FocusButtons styles={styles} />

        {selected !== undefined && (
          <div className={styles["selected"]}>
            <h3>{selected.id === focusTask?.id ? "This task" : selected.title}</h3>
            <p className={styles["meta"]}>
              {mark(selected.category)} {categoryLabel(selected.category)},{" "}
              {selected.start === null
                ? `${formatDuration(selected.duration)}, waiting`
                : formatSpan(selected.start, selected.duration)}
            </p>
            <ul className={styles["actions"]}>
              {actions.map(({ key, label, icon: Icon, run, disabled }) => (
                <li key={key}>
                  <button type="button" onClick={run} disabled={disabled}>
                    <Icon size={16} aria-hidden="true" />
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
            <dd>{formatHours(today.planned)}</dd>
          </div>
          <div>
            <dt>Focused today</dt>
            <dd>{formatHours(today.focused)}</dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>
              {today.done} of {today.tasks.length}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  )
}

function Week() {
  const week = useWeek()
  const longest = Math.max(...week.map(({ planned }) => planned), 60)
  const total = {
    planned: week.reduce((sum, day) => sum + day.planned, 0),
    focused: week.reduce((sum, day) => sum + day.focused, 0),
    done: week.reduce((sum, day) => sum + day.done, 0),
    tasks: week.reduce((sum, day) => sum + day.tasks.length, 0),
  }
  const kinds = CATEGORIES.map(({ id, label }) => ({
    id,
    label,
    focused: week
      .flatMap(({ tasks }) => tasks)
      .filter(({ category }) => category === id)
      .reduce((sum, task) => sum + task.focused, 0),
  })).toSorted((a, b) => b.focused - a.focused)
  const most = Math.max(...kinds.map(({ focused }) => focused), 1)
  return (
    // The week has nothing to press, so on a phone the keyboard scrolls it from here.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={styles["week"]} aria-label="Weekly review" tabIndex={0}>
      <section aria-labelledby="grid-week">
        <header className={styles["columnHead"]}>
          <h2 id="grid-week">Past seven days</h2>
          <p className={styles["key"]}>
            <span data-key="focused" /> Focused <span data-key="planned" /> Planned
          </p>
        </header>
        <table className={styles["table"]}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles["barCell"]}>
                <span className="sr-only">Focused against planned</span>
              </th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map((day, index) => (
              <tr key={day.date.getTime()} data-today={day.today || undefined}>
                <th scope="row">
                  <span>{day.today ? "Today" : weekday(day.date)}</span>{" "}
                  <span className={styles["dayNumber"]}>{day.date.getDate()}</span>
                </th>
                <td className={styles["barCell"]}>
                  <span className="sr-only">
                    {Math.round((day.focused / Math.max(1, day.planned)) * 100)}% of the plan
                  </span>
                  <span
                    className={styles["bar"]}
                    style={
                      {
                        "--planned": day.planned / longest,
                        "--focused": day.focused / longest,
                        "--row": index,
                      } as CSSProperties
                    }
                  />
                </td>
                <td>{formatHours(day.focused)}</td>
                <td>{formatHours(day.planned)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className={styles["barCell"]}>
                {Math.round((total.focused / Math.max(1, total.planned)) * 100)}% of the plan
                focused
              </td>
              <td>{formatHours(total.focused)}</td>
              <td>{formatHours(total.planned)}</td>
              <td>
                {total.done}/{total.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="grid-kinds">
        <header className={styles["columnHead"]}>
          <h2 id="grid-kinds">Where the focus went</h2>
        </header>
        <ul className={styles["kindList"]}>
          {kinds.map(({ id, label, focused }, index) => (
            <li key={id}>
              {mark(id)}
              <span>{label}</span>
              <span className={styles["number"]}>{formatHours(focused)}</span>
              <span
                className={styles["bar"]}
                style={
                  { "--planned": 0, "--focused": focused / most, "--row": index } as CSSProperties
                }
              />
            </li>
          ))}
        </ul>
      </section>
    </section>
  )
}

function App() {
  const planner = usePlanner()
  const { dayStart, date, minute, scheduled, waiting, sessions, placing, running, focusTask } =
    planner
  const [chosen, show] = useView(VIEWS, "day")
  const isPlacing = placing !== null
  // Placing a task needs the day in view, whatever was open before.
  const view = isPlacing ? "day" : chosen
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const taskDrag = useTaskDrag({
    minuteAt: (x, y) => {
      const frame = scroller.current?.getBoundingClientRect()
      const box = canvas.current?.getBoundingClientRect()
      if (frame === undefined || box === undefined || box.height === 0) return null
      if (x < frame.left || x > frame.right || y < frame.top || y > frame.bottom) return null
      return dayStart + ((y - box.top) / box.height) * (DAY_END - dayStart)
    },
    shelf: inbox,
    scroller,
    reach: 30,
    // On a phone the inbox and the day share one column, so the day comes up under the finger.
    onLift: () => view === "inbox" && show("day"),
    back: GLIDE,
  })
  const { drag } = taskDrag

  const showNow = (behavior: ScrollBehavior) => {
    const frame = scroller.current
    const box = canvas.current
    if (frame === null || box === null) return
    const at = ((minute - dayStart) / (DAY_END - dayStart)) * box.offsetHeight
    frame.scrollTo({ top: at - frame.clientHeight * 0.35, behavior })
  }
  useEffect(() => {
    if (scroller.current?.scrollTop === 0 && !isPlacing) showNow("instant")
    // The day opens on the present once, and then stays where the person left it.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [view])

  useEffect(() => {
    if (isPlacing) show("day")
    // Only the start of placing brings the day up.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [isPlacing])

  const hours = Array.from(
    { length: (DAY_END - dayStart) / 60 },
    (_, index) => dayStart / 60 + index,
  )
  const open = waiting.filter(({ done }) => !done).length
  const landing = drag?.start == null ? null : drag
  const first = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 6)
  const go = (next: View) => () => {
    planner.leavePlacing()
    show(next)
  }

  return (
    <>
      <div className={styles["app"]} data-view={view}>
        <header className={styles["top"]}>
          {view === "week" ? (
            <h1>
              {first.getDate()}–{date.getDate()}
              <span>
                {month(first) === month(date) ? "" : `${month(first)} to `}
                {month(date)} {date.getFullYear()}
              </span>
            </h1>
          ) : (
            <h1>
              {weekday(date)} {date.getDate()}
              <span>
                {month(date)} {date.getFullYear()}
              </span>
            </h1>
          )}
          <div className={styles["topActions"]}>
            <nav className={styles["switch"]} aria-label="Day or week">
              <button type="button" aria-current={view !== "week" || undefined} onClick={go("day")}>
                Day
              </button>
              <button
                type="button"
                aria-current={view === "week" || undefined}
                onClick={go("week")}
              >
                Week
              </button>
            </nav>
            <button type="button" className={styles["add"]} onClick={() => planner.edit(null)}>
              <IconPlus size={18} aria-hidden="true" />
              Add task
            </button>
          </div>
        </header>

        <main className={styles["main"]}>
          {view === "week" ? (
            <Week />
          ) : (
            <div className={styles["columns"]}>
              <section ref={inbox} className={styles["inbox"]} aria-labelledby="grid-inbox">
                <header className={styles["columnHead"]}>
                  <h2 id="grid-inbox" tabIndex={-1} data-after-remove="">
                    Inbox
                  </h2>
                  <span className={styles["state"]}>{open} waiting</span>
                </header>
                {waiting.length === 0 ? (
                  <p className={styles["empty"]}>
                    Nothing is waiting. Add a task, or drag one back here from the day.
                  </p>
                ) : (
                  <ul className={styles["rows"]}>
                    {waiting.map((task) => (
                      <Row key={task.id} task={task} taskDrag={taskDrag} />
                    ))}
                  </ul>
                )}
              </section>

              <section className={styles["day"]} aria-labelledby="grid-day">
                <header className={styles["columnHead"]}>
                  <h2 id="grid-day">Day</h2>
                  <button
                    type="button"
                    className={styles["now"]}
                    onClick={() => showNow(isMotionReduced() ? "instant" : "smooth")}
                  >
                    Now <span>{formatTime(minute)}</span>
                  </button>
                </header>
                <div className={styles["scroller"]} ref={scroller}>
                  <div
                    className={styles["canvas"]}
                    ref={canvas}
                    style={
                      {
                        "--from": dayStart,
                        "--hours": hours.length,
                        "--minute": minute,
                      } as CSSProperties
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
                      {sessions.map((session, index) => (
                        <span
                          key={`${session.taskId}-${session.from}`}
                          className={styles["session"]}
                          data-live={(running && index === sessions.length - 1) || undefined}
                          style={
                            {
                              "--start": session.from,
                              "--length": session.to - session.from,
                            } as CSSProperties
                          }
                        />
                      ))}
                      <span className={styles["nowLine"]} data-live={running || undefined}>
                        {formatTime(minute)}
                      </span>
                    </div>
                    <ol className={styles["blocks"]}>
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
                        {landing.blocker === undefined
                          ? formatSpan(landing.start, landing.task.duration)
                          : `Overlaps ${landing.blocker.title}`}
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
                        {placing.blocker === undefined
                          ? formatSpan(placing.start, placing.task.duration)
                          : `Overlaps ${placing.blocker.title}`}
                      </PlacingSlot>
                    )}
                  </div>
                </div>
                <PlacingBar styles={styles} />
              </section>

              <FocusPanel />
            </div>
          )}
        </main>

        {focusTask !== undefined && canStart(focusTask) && (
          <div className={styles["strip"]}>
            <span className={styles["stripClock"]} data-live={running || undefined}>
              {formatClock(secondsLeft(focusTask))}
            </span>
            <button type="button" className={styles["stripTitle"]} onClick={go("focus")}>
              {focusTask.title}
            </button>
            <button
              type="button"
              className={styles["icon"]}
              aria-label={running ? "Pause focus" : "Start focus"}
              onClick={() => (running ? planner.pause() : planner.start(focusTask.id))}
            >
              {running ? (
                <IconPlayerPauseFilled size={20} aria-hidden="true" />
              ) : (
                <IconPlayerPlayFilled size={20} aria-hidden="true" />
              )}
            </button>
          </div>
        )}
        <nav className={styles["tabs"]} aria-label="Views">
          {TABS.map(({ view: name, label, icon: Icon }) => (
            <button
              key={name}
              type="button"
              aria-current={view === name || undefined}
              onClick={go(name)}
            >
              <Icon size={20} aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>
      </div>

      {drag !== null && (
        <div ref={taskDrag.layerRef} className={styles["layer"]} aria-hidden="true">
          {mark(drag.task.category)}
          <span className={styles["name"]}>{drag.task.title}</span>
          <span className={styles["span"]}>{formatDuration(drag.task.duration)}</span>
        </div>
      )}
      <TaskEditor styles={styles} mark={mark} />
      <Notices styles={styles} />
    </>
  )
}

/** Vision 1: the day set as a page in the Swiss manner. */
export function Grid() {
  return (
    <PlannerProvider className={styles["theme"]}>
      <App />
    </PlannerProvider>
  )
}
