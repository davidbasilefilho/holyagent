"use client"

import { Button } from "@base-ui/react/button"
import {
  IconCalendarPlus,
  IconCheck,
  IconClockHour4,
  IconDots,
  IconGripVertical,
  IconPlus,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useEffect, useRef } from "react"

import {
  BEST_DAY,
  type CategoryId,
  categoryName,
  clock,
  DAY_MINUTES,
  DAY_START,
  endOf,
  HARDEST_DAY,
  HOURS,
  leftOf,
  length,
  type PastDay,
  percent,
  type ScheduledTask,
  shareOf,
  span,
  type Task,
  timer,
  TODAY,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_NAME,
  WEEK_TOTALS,
} from "../../../lib/tide/model"
import {
  Digits,
  FastClock,
  FocusControls,
  Hidden,
  IconButton,
  RunningElsewhere,
  TaskMenu,
  Tide,
  useFocusTask,
  useTaskActions,
  useTide,
} from "../../../lib/tide/ui"
import { prefersCalm } from "../../../lib/tide/use-drag"
import { clashText, usePlanner } from "../../../lib/tide/use-planner"
import { useScrollStop } from "../../../lib/tide/use-scroll-stop"
import { useView } from "../../../lib/tide/use-view"

import styles from "./vision.module.css"

const VIEWS = ["day", "inbox", "focus", "week"] as const

/** Below this width the page is one column with tabs. */
const NARROW = "(max-width: 759px)"

const place = (start: number, minutes: number): CSSProperties => ({
  top: `${((start - DAY_START) / DAY_MINUTES) * 100}%`,
  height: `${(minutes / DAY_MINUTES) * 100}%`,
})

function Mark({ id }: { readonly id: CategoryId }) {
  return <span className={styles.mark} data-category={id} aria-hidden="true" />
}

interface Pick {
  /** Selects a task, and shows its details where the layout has them apart. */
  readonly onPick: (task: Task) => void
}

function Inbox({ onPick }: Pick) {
  const { planner } = useTide()
  const { waiting } = planner
  const total = waiting.reduce((sum, task) => sum + task.minutes, 0)
  return (
    <section className={styles.inbox} aria-labelledby="inbox-title" data-shelf="">
      <header className={styles.head}>
        <h2 id="inbox-title">Inbox</h2>
        <p>
          {waiting.length} {waiting.length === 1 ? "task" : "tasks"}, {length(total)}
        </p>
        <Button className={styles.text} onClick={planner.openAdd} data-new-task="">
          <IconPlus aria-hidden="true" size={18} stroke={1.75} />
          New task
        </Button>
      </header>
      <ul className={styles.rows}>
        {waiting.map((task) => (
          <li
            key={task.id}
            className={styles.row}
            data-selected={planner.selectedId === task.id}
            {...planner.dragProps(task)}
          >
            <span className={styles.grip} data-grip="" aria-hidden="true">
              <IconGripVertical size={18} stroke={1.75} />
            </span>
            <button
              type="button"
              className={styles.rowMain}
              data-focus={task.id}
              data-done={task.done}
              aria-pressed={planner.selectedId === task.id}
              onClick={() => onPick(task)}
            >
              <span className={styles.name}>{task.title}</span>
              <span className={styles.meta}>
                <Mark id={task.category} />
                {categoryName(task.category)}, {length(task.minutes)}
                {task.done ? ", done" : ""}
              </span>
            </button>
            <IconButton
              label={`Schedule ${task.title}`}
              icon={IconCalendarPlus}
              onClick={() => planner.beginPlacing(task)}
            />
            <TaskMenu task={task} icon={IconDots} />
          </li>
        ))}
      </ul>
      {waiting.length === 0 ? (
        <p className={styles.empty}>
          Nothing is waiting. Add a task, or drag one here to take it off the day.
        </p>
      ) : null}
    </section>
  )
}

function Block({ task, onPick }: Pick & { readonly task: ScheduledTask }) {
  const { planner } = useTide()
  const running = planner.running?.id === task.id && !planner.paused
  return (
    <li
      className={styles.block}
      style={place(task.start, task.minutes)}
      data-short={task.minutes <= 30}
      data-done={task.done}
      data-running={running}
      data-selected={planner.selectedId === task.id}
      {...planner.dragProps(task)}
    >
      <button
        type="button"
        className={styles.blockMain}
        data-focus={task.id}
        aria-pressed={planner.selectedId === task.id}
        onClick={() => onPick(task)}
      >
        <span className={styles.blockName}>
          <Mark id={task.category} />
          {task.done ? <IconCheck aria-hidden="true" size={14} stroke={2.5} /> : null}
          <span>{task.title}</span>
        </span>
        <span className={styles.blockTime}>
          {clock(task.start)}
          <span className={styles.blockEnd}> to {clock(endOf(task))}</span>
        </span>
        <Hidden>
          {categoryName(task.category)}, {percent(shareOf(task))} focused
          {task.done ? ", done" : ""}
          {running ? ", timer running" : ""}
        </Hidden>
      </button>
      <span className={styles.band} aria-hidden="true">
        <span style={{ transform: `scaleY(${shareOf(task)})` }} />
      </span>
    </li>
  )
}

function Day({ lane, onPick }: Pick & { readonly lane: RefObject<HTMLDivElement | null> }) {
  const { planner } = useTide()
  const scroller = useRef<HTMLDivElement>(null)
  const { preview, minute } = planner

  const toNow = (behavior: ScrollBehavior) => {
    const area = scroller.current
    const day = lane.current
    if (area === null || day === null) return
    const at = ((minute - DAY_START) / DAY_MINUTES) * day.offsetHeight
    area.scrollTo({ top: at - area.clientHeight * 0.25, behavior })
  }
  const opened = useRef(false)
  useEffect(() => {
    // A day behind another tab has no height to scroll in, so it opens when it is shown.
    if (opened.current || (scroller.current?.clientHeight ?? 0) === 0) return
    opened.current = true
    toNow("auto")
  })

  return (
    <section className={styles.day} aria-labelledby="day-title">
      <header className={styles.head}>
        <h2 id="day-title">Day</h2>
        <p>
          {planner.scheduled.length} tasks, {length(planner.totals.planned)}
        </p>
        <Button className={styles.text} onClick={() => toNow(prefersCalm() ? "auto" : "smooth")}>
          <IconClockHour4 aria-hidden="true" size={18} stroke={1.75} />
          Jump to now
        </Button>
      </header>
      <div className={styles.scroller} ref={scroller} data-scroller="">
        <div className={styles.hours} ref={lane}>
          {HOURS.map((hour) => (
            <div key={hour} className={styles.hour} style={place(hour * 60, 60)} aria-hidden="true">
              <span>{clock(hour * 60)}</span>
            </div>
          ))}
          <ol className={styles.lane} aria-label="Scheduled tasks">
            {planner.scheduled.map((task) => (
              <Block key={task.id} task={task} onPick={onPick} />
            ))}
          </ol>
          {preview === null ? null : (
            <div
              className={styles.preview}
              style={place(preview.start, preview.minutes)}
              data-preview=""
              data-clash={preview.clash !== undefined}
              aria-hidden="true"
            >
              <span>{preview.clash === undefined ? span(preview) : clashText(preview.clash)}</span>
            </div>
          )}
          <div
            className={styles.now}
            style={{ top: `${((minute - DAY_START) / DAY_MINUTES) * 100}%` }}
          >
            <Hidden>It is </Hidden>
            <span>{clock(minute)}</span>
          </div>
        </div>
      </div>
    </section>
  )
}

const ACTIONS = ["done", "place", "back", "edit", "remove"] as const

function FocusPanel() {
  const { planner } = useTide()
  const { task, state } = useFocusTask()
  const actionsOf = useTaskActions()
  const { totals, next } = planner
  const actions = task === undefined ? {} : actionsOf(task)
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <header className={styles.head}>
        <h2 id="focus-title">Focus</h2>
        <RunningElsewhere />
      </header>
      {task === undefined ? (
        <p className={styles.empty}>Select a task in the inbox or on the day to focus on it.</p>
      ) : (
        <>
          <h3 className={styles.focusName}>{task.title}</h3>
          <p className={styles.meta}>
            <Mark id={task.category} />
            {categoryName(task.category)},{" "}
            {task.start === null
              ? "in the inbox"
              : span({ start: task.start, minutes: task.minutes })}
          </p>
          <p
            className={styles.timer}
            role="timer"
            data-state={state}
            data-long={timer(leftOf(task)).length > 5}
          >
            <Digits text={timer(leftOf(task))} />
          </p>
          <div className={styles.progress} data-state={state} aria-hidden="true">
            <span style={{ transform: `scaleX(${shareOf(task)})` }} />
          </div>
          <p className={styles.left}>
            {state === "over"
              ? "Planned time used"
              : `left of ${length(task.minutes)}, ${length(Math.floor(task.focused / 60))} focused`}
          </p>
          <FocusControls className={styles.controls} />
          <ul className={styles.actions}>
            {ACTIONS.map((key) => {
              const action = actions[key]
              if (action === undefined || (key === "done" && (state === "over" || task.done)))
                return null
              return (
                <li key={key}>
                  <Button onClick={action.run}>
                    <action.icon aria-hidden="true" size={18} stroke={1.75} />
                    {action.name}
                  </Button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <dl className={styles.totals}>
        <div>
          <dt>Next</dt>
          <dd>{next === undefined ? "Nothing more" : `${clock(next.start)} ${next.title}`}</dd>
        </div>
        <div>
          <dt>Focused today</dt>
          <dd>
            {length(Math.floor(totals.focused))} of {length(totals.planned)}
          </dd>
        </div>
        <div>
          <dt>Tasks done</dt>
          <dd>
            {totals.done} of {totals.count}
          </dd>
        </div>
      </dl>
      <FastClock />
    </section>
  )
}

const LONGEST = Math.max(...WEEK.map((day) => day.planned))

/** A day's bar, focused time over planned time, with the share of the plan in figures. */
function Share({ day, index }: { readonly day: PastDay; readonly index: number }) {
  const sizes: Record<string, string | number> = {
    "--planned": day.planned / LONGEST,
    "--focused": day.focused / LONGEST,
    "--delay": `${index * 30}ms`,
  }
  return (
    <>
      <span className={styles.bar} style={sizes} />
      <span className={styles.share}>{percent(day.share)}</span>
    </>
  )
}

function Week() {
  const view = useScrollStop<HTMLDivElement>()
  return (
    <div className={styles.week} ref={view}>
      <section aria-labelledby="week-title">
        <header className={styles.head}>
          <h2 id="week-title">Last week</h2>
          <p>{WEEK_NAME}</p>
        </header>
        <p className={styles.lead}>
          {length(WEEK_TOTALS.focused)} focused of {length(WEEK_TOTALS.planned)} planned.{" "}
          {BEST_DAY.weekday} held the most focus, {HARDEST_DAY.weekday} kept the least of its plan.
        </p>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">
                <Hidden>Bars: </Hidden>
                <span className={styles.key} />
                <span>Focused</span>
                <span className={styles.keyPlan} />
                <span>Planned</span>
                <span>Share</span>
              </th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((day, index) => (
              <tr key={day.weekday}>
                <th scope="row">
                  <span className={styles.dayLong}>{day.weekday}</span>
                  <span className={styles.dayShort} aria-hidden="true">
                    {day.short}
                  </span>
                </th>
                <td>
                  <Share day={day} index={index} />
                </td>
                <td>{length(day.planned)}</td>
                <td>{length(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>
                <span className={styles.share}>
                  {percent(WEEK_TOTALS.focused / WEEK_TOTALS.planned)}
                </span>
              </td>
              <td>{length(WEEK_TOTALS.planned)}</td>
              <td>{length(WEEK_TOTALS.focused)}</td>
              <td>
                {WEEK_TOTALS.done}/{WEEK_TOTALS.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <header className={styles.head}>
          <h2 id="where-title">Where the focus went</h2>
        </header>
        <ul className={styles.where}>
          {WEEK_CATEGORIES.map(({ id, name, focused }) => (
            <li key={id}>
              <Mark id={id} />
              <span>{name}</span>
              <span>{length(focused)}</span>
              <span>{percent(focused / WEEK_TOTALS.focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function Ghost({ task }: { readonly task: Task }) {
  return (
    <div className={styles.ghost}>
      <Mark id={task.category} />
      {task.title}
      <span>{length(task.minutes)}</span>
    </div>
  )
}

/** Vision 1, Grid: the day as a page set in the Swiss manner. */
export function Vision() {
  const [view, show] = useView(VIEWS)
  const lane = useRef<HTMLDivElement>(null)
  const planner = usePlanner({
    locate: (x, y) => {
      const box = lane.current?.getBoundingClientRect()
      if (box === undefined || box.width === 0 || x < box.left || x > box.right) return null
      if (y < box.top || y > box.bottom) return null
      return DAY_START + ((y - box.top) / box.height) * DAY_MINUTES
    },
    settle: { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    onReach: () => {
      if (window.matchMedia(NARROW).matches || view === "week") show("day", false)
    },
  })
  const { running } = planner
  const pick = (task: Task) => {
    planner.select(task.id)
    if (window.matchMedia(NARROW).matches) show("focus")
  }
  const left = running === undefined ? null : timer(leftOf(running))
  return (
    <Tide
      planner={planner}
      styles={styles}
      className={styles.page ?? ""}
      mark={(id) => <Mark id={id} />}
      ghost={(task) => <Ghost task={task} />}
    >
      <header className={styles.top}>
        <h1>
          <time dateTime={TODAY.iso}>
            {TODAY.weekday} {TODAY.day}
            <span>
              {TODAY.month} {TODAY.year}
            </span>
          </time>
        </h1>
        <nav className={styles.views} aria-label="Day or week">
          <button
            type="button"
            aria-current={view === "week" ? undefined : "true"}
            onClick={() => show("day")}
          >
            Day
          </button>
          <button
            type="button"
            aria-current={view === "week" ? "true" : undefined}
            onClick={() => show("week")}
          >
            Week
          </button>
        </nav>
      </header>
      <main className={styles.main} data-view={view}>
        {view === "week" ? (
          <Week />
        ) : (
          <>
            <Inbox onPick={pick} />
            <Day lane={lane} onPick={pick} />
            <FocusPanel />
          </>
        )}
      </main>
      <nav className={styles.tabs} aria-label="Views">
        {(
          [
            ["inbox", "Inbox"],
            ["day", "Day"],
            ["focus", left ?? "Focus"],
            ["week", "Week"],
          ] as const
        ).map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "true" : undefined}
            aria-label={id === "focus" && left !== null ? `Focus, ${left} left` : undefined}
            data-live={id === "focus" && left !== null}
            onClick={() => show(id)}
          >
            {name}
          </button>
        ))}
      </nav>
    </Tide>
  )
}
