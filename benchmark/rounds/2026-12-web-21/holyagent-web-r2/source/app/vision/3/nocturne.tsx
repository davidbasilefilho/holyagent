"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { IconCalendarPlus, IconCheck, IconPlus } from "@tabler/icons-react"
import { type CSSProperties, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { FocusButtons, useTaskActions } from "../../planner/actions"
import { type Category, categoryLabel, type Task } from "../../planner/data"
import { useTaskDrag } from "../../planner/drag"
import { CATEGORY_ICONS } from "../../planner/icons"
import { isMotionReduced } from "../../planner/motion"
import {
  IconButton,
  Notices,
  PlacingBar,
  PlacingSlot,
  TaskEditor,
  useView,
} from "../../planner/parts"
import { PlannerProvider, TaskState, usePlanner, useWeek } from "../../planner/planner"
import { secondsLeft } from "../../planner/state"
import {
  formatClock,
  formatDuration,
  formatHours,
  formatSpan,
  formatTime,
  month,
  shortWeekday,
  weekday,
} from "../../planner/time"
import { Dial, minuteOnDial, useTurn } from "./dial"

import styles from "./nocturne.module.css"

const mark = (category: Category) => {
  const Icon = CATEGORY_ICONS[category]
  return (
    <span className={styles["mark"]} data-kind={category} aria-hidden="true">
      <Icon size={16} stroke={2} />
    </span>
  )
}

type TaskDrag = ReturnType<typeof useTaskDrag>

/** A number whose digits keep their places as it counts. */
function Digits({ text }: { readonly text: string }) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.split("").map((digit, place) => (
          // The place of a digit is what it is: the same place shows the next digit.
          // oxlint-disable-next-line react/no-array-index-key
          <span key={place} className={styles[digit === ":" ? "colon" : "digit"]}>
            {digit}
          </span>
        ))}
      </span>
    </>
  )
}

function Unscheduled({ taskDrag }: { readonly taskDrag: TaskDrag }) {
  const { waiting, select, selectedId, place } = usePlanner()
  if (waiting.length === 0)
    return <p className={styles["empty"]}>Every task has its hour. Drag an arc here to free it.</p>
  return (
    <ul className={styles["list"]}>
      {waiting.map((task) => (
        <li
          key={task.id}
          className={styles["row"]}
          data-task={task.id}
          data-done={task.done || undefined}
          data-chosen={selectedId === task.id || undefined}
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
            <span className={styles["rowText"]}>
              <span className={styles["title"]}>{task.title}</span>
              <span className={styles["quiet"]}>
                {task.done ? "Done" : formatDuration(task.duration)}
                <span className="sr-only">, {categoryLabel(task.category)}</span>
              </span>
            </span>
          </button>
          {!task.done && (
            <IconButton
              type="button"
              label={`Schedule ${task.title}`}
              tip={styles["tip"]}
              className={styles["icon"]}
              onClick={() => place(task.id)}
            >
              <IconCalendarPlus size={18} stroke={1.75} aria-hidden="true" />
            </IconButton>
          )}
        </li>
      ))}
    </ul>
  )
}

function Agenda() {
  const { scheduled, select, selectedId, toggleDone } = usePlanner()
  if (scheduled.length === 0)
    return <p className={styles["empty"]}>The ring is dark. Drag a task onto an hour.</p>
  return (
    <ol className={styles["list"]}>
      {scheduled.map((task: Task) => (
        <li
          key={task.id}
          className={styles["row"]}
          data-task={task.id}
          data-done={task.done || undefined}
          data-chosen={selectedId === task.id || undefined}
        >
          <button
            type="button"
            className={styles["rowMain"]}
            aria-pressed={selectedId === task.id}
            onClick={() => select(task.id)}
          >
            {mark(task.category)}
            <span className={styles["rowText"]}>
              <span className={styles["title"]}>{task.title}</span>
              <span className={styles["quiet"]}>
                {formatSpan(task.start ?? 0, task.duration)}
                <span className="sr-only">, {categoryLabel(task.category)}</span>
                <TaskState task={task} />
              </span>
            </span>
          </button>
          <Checkbox.Root
            checked={task.done}
            aria-label={`${task.title} is done`}
            className={styles["check"]}
            onCheckedChange={() => toggleDone(task.id)}
          >
            <span>
              <Checkbox.Indicator render={<IconCheck size={14} stroke={3} aria-hidden="true" />} />
            </span>
          </Checkbox.Root>
        </li>
      ))}
    </ol>
  )
}

/** The chosen task and all that can be done with it. */
function Details() {
  const { selected } = usePlanner()
  const actions = useTaskActions(selected, { shelf: "Unschedule" })
  return (
    <section className={styles["details"]} aria-label="Selected task">
      {selected === undefined ? (
        <p className={styles["empty"]}>Choose a task to turn the ring to it.</p>
      ) : (
        <>
          <div className={styles["detailsHead"]}>
            <h2>{selected.title}</h2>
            <p className={styles["quiet"]}>
              {categoryLabel(selected.category)},{" "}
              {formatDuration(Math.floor(selected.focused / 60))} of{" "}
              {formatDuration(selected.duration)} focused
            </p>
          </div>
          <ul className={styles["actions"]}>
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

const RING = 42

function Week() {
  const week = useWeek()
  const [chosen, choose] = useState(week.length - 1)
  const day = week[chosen]
  return (
    <div className={styles["week"]}>
      <fieldset className={styles["rings"]}>
        <legend className="sr-only">Past seven days</legend>
        {week.map((each, index) => {
          const share = Math.min(1, each.focused / Math.max(1, each.planned))
          return (
            <button
              key={each.date.getTime()}
              type="button"
              aria-pressed={index === chosen}
              onClick={() => choose(index)}
            >
              <span className={styles["ringPicture"]} aria-hidden="true">
                <svg viewBox="0 0 100 100">
                  <circle className={styles["ringTrack"]} cx={50} cy={50} r={RING} />
                  <circle
                    className={styles["ringFill"]}
                    cx={50}
                    cy={50}
                    r={RING}
                    pathLength={1}
                    style={{ "--share": share, "--index": index } as CSSProperties}
                  />
                </svg>
              </span>
              <span className={styles["ringShare"]}>{Math.round(share * 100)}%</span>
              <span className={styles["ringDay"]}>
                {each.today ? "Today" : shortWeekday(each.date)}
              </span>
              <span className={styles["ringHours"]}>{formatHours(each.focused)}</span>
              <span className="sr-only">hours focused of {formatHours(each.planned)} planned</span>
            </button>
          )
        })}
      </fieldset>
      {day !== undefined && (
        <section className={styles["dayDetail"]} aria-labelledby="night-day" key={chosen}>
          <header>
            <h2 id="night-day">
              {day.today ? "Today" : `${weekday(day.date)} ${day.date.getDate()}`}
            </h2>
            <p className={styles["quiet"]}>
              {formatDuration(day.focused)} focused of {formatDuration(day.planned)} planned,{" "}
              {day.done} of {day.tasks.length} tasks done
            </p>
          </header>
          <ul>
            {day.tasks.map((task) => (
              <li key={task.title} data-kind={task.category}>
                {mark(task.category)}
                <span className={styles["rowText"]}>
                  <span className={styles["title"]}>{task.title}</span>
                  <span className={styles["quiet"]}>
                    {formatTime(task.start)}, {formatDuration(task.focused)} of{" "}
                    {formatDuration(task.planned)}
                    {task.done ? ", done" : ""}
                  </span>
                </span>
                <span className={styles["taskBar"]} aria-hidden="true">
                  <span style={{ scale: `${Math.min(1, task.focused / task.planned)} 1` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className={styles["weekTotal"]}>
        In seven days:{" "}
        <strong>{formatDuration(week.reduce((sum, d) => sum + d.focused, 0))}</strong> focused of{" "}
        {formatDuration(week.reduce((sum, d) => sum + d.planned, 0))} planned,{" "}
        {week.reduce((sum, d) => sum + d.done, 0)} of{" "}
        {week.reduce((sum, d) => sum + d.tasks.length, 0)} tasks done
      </p>
    </div>
  )
}

function Today() {
  const planner = usePlanner()
  const { dayStart, minute, scheduled, waiting, placing, focusTask, timerTask, running } = planner
  const [panel, setPanel] = useState<"waiting" | "agenda">("waiting")
  const dial = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const top =
    placing !== null
      ? placing.start + placing.task.duration / 2
      : planner.selected?.start == null
        ? null
        : planner.selected.start + planner.selected.duration / 2
  const turn = useTurn(top, dayStart)

  const taskDrag = useTaskDrag({
    minuteAt: (x, y) =>
      minuteOnDial(dial.current?.querySelector("svg") ?? null, turn, dayStart, x, y),
    shelf,
    copy: () => ({ width: 200, height: 44 }),
    back: { duration: 420, easing: "ease-in-out" },
  })
  const { drag } = taskDrag
  const landing =
    drag?.start != null
      ? { start: drag.start, duration: drag.task.duration, blocker: drag.blocker }
      : placing !== null
        ? { start: placing.start, duration: placing.task.duration, blocker: placing.blocker }
        : null
  const next = scheduled.find((task) => !task.done && task.start > minute)

  const readout =
    landing !== null
      ? {
          label: landing.blocker === undefined ? "Would start at" : "Taken",
          numeral: formatTime(landing.start),
          text:
            landing.blocker === undefined
              ? `until ${formatTime(landing.start + landing.duration)}`
              : `Overlaps ${landing.blocker.title}`,
        }
      : drag !== null
        ? {
            label: "Carrying",
            numeral: formatDuration(drag.task.duration),
            text: "Bring it to an hour",
          }
        : focusTask !== undefined
          ? {
              label: running ? "Time left" : timerTask === undefined ? "Ready" : "Paused",
              numeral: formatClock(secondsLeft(focusTask)),
              text: focusTask.title,
            }
          : {
              label: "Now",
              numeral: formatTime(minute),
              text:
                next === undefined
                  ? "Nothing more today"
                  : `${next.title} at ${formatTime(next.start)}`,
            }

  return (
    <div className={styles["today"]} data-panel={panel}>
      <div className={styles["stage"]} ref={dial}>
        <Dial
          turn={turn}
          landing={landing === null ? null : { ...landing, blocked: landing.blocker !== undefined }}
          onLift={taskDrag.onPointerDown}
        >
          <p className={styles["readoutLabel"]}>{readout.label}</p>
          <div
            className={styles["numeral"]}
            role={focusTask === undefined ? undefined : "timer"}
            data-words={readout.numeral.includes(" ") || undefined}
          >
            <Digits text={readout.numeral} />
          </div>
          <p className={styles["readoutText"]}>{readout.text}</p>
          {placing === null && <FocusButtons styles={styles} />}
        </Dial>
        <PlacingSlot className={styles["placer"]} />
        <PlacingBar styles={styles} />
      </div>

      <Details />

      <fieldset className={styles["panelTabs"]}>
        <legend className="sr-only">List to show</legend>
        <button
          type="button"
          aria-pressed={panel === "waiting"}
          onClick={() => setPanel("waiting")}
        >
          Unscheduled <span>{waiting.filter(({ done }) => !done).length}</span>
        </button>
        <button type="button" aria-pressed={panel === "agenda"} onClick={() => setPanel("agenda")}>
          Agenda <span>{scheduled.length}</span>
        </button>
      </fieldset>

      <section ref={shelf} className={styles["waiting"]} aria-labelledby="night-waiting">
        <h2 id="night-waiting" tabIndex={-1} data-after-remove="">
          Unscheduled
        </h2>
        <Unscheduled taskDrag={taskDrag} />
      </section>

      <section className={styles["agenda"]} aria-labelledby="night-agenda">
        <h2 id="night-agenda">Agenda</h2>
        <Agenda />
      </section>

      {drag !== null && (
        <div ref={taskDrag.layerRef} className={styles["layer"]} aria-hidden="true">
          {mark(drag.task.category)}
          <span className={styles["title"]}>{drag.task.title}</span>
        </div>
      )}
    </div>
  )
}

function App() {
  const { date, edit, leavePlacing } = usePlanner()
  const [view, show] = useView(["today", "week"], "today")
  /** Fades one view into the other where the browser can. */
  const go = (next: "today" | "week") => () => {
    if (next === view) return
    leavePlacing()
    if (!("startViewTransition" in document) || isMotionReduced()) return show(next)
    document.startViewTransition(() => flushSync(() => show(next)))
  }
  return (
    <>
      <div className={styles["app"]}>
        <header className={styles["top"]}>
          <h1>
            {weekday(date)}
            <span>
              {date.getDate()} {month(date)}
            </span>
          </h1>
          <nav className={styles["switch"]} aria-label="Views">
            <button
              type="button"
              aria-current={view === "today" || undefined}
              onClick={go("today")}
            >
              Today
            </button>
            <button type="button" aria-current={view === "week" || undefined} onClick={go("week")}>
              Week
            </button>
          </nav>
          <button type="button" className={styles["add"]} onClick={() => edit(null)}>
            <IconPlus size={18} aria-hidden="true" />
            Add task
          </button>
        </header>
        <main className={styles["main"]}>{view === "week" ? <Week /> : <Today />}</main>
      </div>
      <TaskEditor styles={styles} mark={mark} />
      <Notices styles={styles} />
    </>
  )
}

/** Vision 3: the day as a clock face seen at night. */
export function Nocturne() {
  return (
    <PlannerProvider className={styles["theme"]}>
      <App />
    </PlannerProvider>
  )
}
