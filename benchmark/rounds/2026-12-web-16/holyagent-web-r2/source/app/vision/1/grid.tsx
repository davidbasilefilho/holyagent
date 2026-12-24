"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarStats,
  IconClockHour4,
  IconInbox,
  IconPlayerPlay,
  IconPlus,
  IconTargetArrow,
} from "@tabler/icons-react"
import { type CSSProperties, useEffect, useRef, useState } from "react"

import {
  Announcer,
  DoneBox,
  FocusControls,
  Grip,
  InBrowser,
  NoticeStrip,
  PickedStrip,
  PlacingBar,
  TaskActions,
  TaskFacts,
  Unseen,
} from "../../../components/parts"
import { TaskDialog, useEditing } from "../../../components/task-dialog"
import { useDrag } from "../../../lib/drag"
import { type Category, CATEGORY_NAMES, type Task } from "../../../lib/example-data"
import { calm, useFlip } from "../../../lib/motion"
import {
  agendaOf,
  byCategory,
  focusedSeconds,
  type Planner,
  type PlannerState,
  secondsLeft,
  todayAsPast,
  totalsOf,
  useNow,
  usePlanner,
  useView,
  useWeek,
  waitingOf,
} from "../../../lib/planner"
import {
  clamp,
  clock,
  countdown,
  dateParts,
  DAY_END,
  DAY_LENGTH,
  DAY_START,
  duration,
  minuteOf,
  span,
} from "../../../lib/time"

import styles from "./grid.module.css"

const theme = styles["theme"] ?? ""
const HOURS = Array.from({ length: DAY_LENGTH / 60 + 1 }, (_, index) => DAY_START + index * 60)
const share = (minutes: number) => `${(minutes / DAY_LENGTH) * 100}%`

type View = "inbox" | "day" | "focus" | "week"

interface PlannerProps {
  readonly planner: Planner
  readonly state: PlannerState
}

function Mark({ category }: { readonly category: Category }) {
  return <span aria-hidden="true" className={styles.mark} data-category={category} />
}

/** The band beside a scheduled task: how much of it has been focused. */
function Band({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const running = state.timer.id === task.id && state.timer.since !== null
  const now = useNow(running ? 250 : 60_000)
  const part = focusedSeconds(task, state.timer, now) / (task.minutes * 60)
  return (
    <span className={styles.band} data-running={running || undefined} aria-hidden="true">
      <span style={{ scale: `1 ${Math.min(1, part)}` }} />
    </span>
  )
}

function NowLine() {
  const now = minuteOf(useNow(1000))
  if (now < DAY_START) return null
  return (
    <div className={styles.now} style={{ top: share(now - DAY_START) }} aria-hidden="true">
      <span>{clock(Math.floor(now))}</span>
    </div>
  )
}

/** The hour labels and their lines; the one the present hides behind gives way to it. */
function Hours() {
  const now = minuteOf(useNow(60_000))
  return (
    <div aria-hidden="true">
      {HOURS.map((minute) => (
        <div key={minute} className={styles.hour} style={{ top: share(minute - DAY_START) }}>
          {now >= DAY_START && Math.abs(now - minute) <= 13 ? "\u00a0" : clock(minute)}
        </div>
      ))}
    </div>
  )
}

function Clock() {
  return <>{clock(Math.floor(minuteOf(useNow(1000))))}</>
}

function Left({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const now = useNow(250)
  return <>{countdown(secondsLeft(task, state.timer, now))}</>
}

/** The large numerals, the band under them and when the task would end. */
function Timer({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const now = useNow(250)
  const running = state.timer.id === task.id && state.timer.since !== null
  const left = secondsLeft(task, state.timer, now)
  const part = focusedSeconds(task, state.timer, now) / (task.minutes * 60)
  const text = countdown(left)
  return (
    <>
      <p className={styles.numerals} data-long={text.length > 5 || undefined} role="timer">
        {text}
      </p>
      <div className={styles.progress} data-running={running || undefined}>
        <span style={{ scale: `${Math.min(1, part)} 1` }} />
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>Focused</dt>
          <dd>{duration(Math.floor((part * task.minutes * 60) / 60))}</dd>
        </div>
        <div>
          <dt>Planned</dt>
          <dd>{duration(task.minutes)}</dd>
        </div>
        <div>
          <dt>{running ? "Ends at" : "Would end at"}</dt>
          <dd>{clock(Math.floor(minuteOf(now + left * 1000)))}</dd>
        </div>
      </dl>
    </>
  )
}

function Figures({ state }: { readonly state: PlannerState }) {
  const now = useNow(state.timer.since === null ? 60_000 : 1000)
  const totals = totalsOf(todayAsPast(state, now))
  return (
    <dl className={styles.figures}>
      <div>
        <dt>Planned</dt>
        <dd>{duration(totals.planned)}</dd>
      </div>
      <div>
        <dt>Focused</dt>
        <dd>{duration(Math.floor(totals.focused))}</dd>
      </div>
      <div>
        <dt>Done</dt>
        <dd>
          {totals.done} of {totals.count}
        </dd>
      </div>
    </dl>
  )
}

function Week({ planner, state }: PlannerProps) {
  const week = useWeek(planner, state)
  const rows = week.map((day) => ({ ...day, ...totalsOf(day.tasks), name: dateParts(day.date) }))
  const longest = Math.max(...rows.map((row) => row.planned), 60)
  const sum = totalsOf(week.flatMap((day) => day.tasks))
  const kinds = byCategory(week)
  const running = state.timer.since !== null
  return (
    <section className={styles.week} aria-labelledby="week-title">
      <div className={styles.weekTable}>
        <header className={styles.head}>
          <h2 id="week-title">Past seven days</h2>
        </header>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
              <th scope="col" className={styles.barHead}>
                Focused of planned
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.date.getTime()} data-today={row.today || undefined}>
                <th scope="row">
                  <span className={styles.long}>{row.today ? "Today" : row.name.weekday}</span>
                  <span className={styles.short} aria-hidden="true">
                    {row.today ? "Today" : row.name.weekdayShort}
                  </span>{" "}
                  <span className={styles.quiet}>{row.name.day}</span>
                </th>
                <td>{duration(row.planned)}</td>
                <td>{duration(Math.floor(row.focused))}</td>
                <td>
                  {row.done} of {row.count}
                </td>
                <td className={styles.barCell}>
                  <Unseen>{Math.round((row.focused / Math.max(1, row.planned)) * 100)}%</Unseen>
                  <span
                    className={styles.bar}
                    style={
                      {
                        "--row": index,
                        width: `${(row.planned / longest) * 100}%`,
                      } as CSSProperties
                    }
                  >
                    <span
                      data-running={(row.today && running) || undefined}
                      style={{
                        scale: `${row.planned === 0 ? 0 : Math.min(1, row.focused / row.planned)} 1`,
                      }}
                    />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{duration(sum.planned)}</td>
              <td>{duration(Math.floor(sum.focused))}</td>
              <td>
                {sum.done} of {sum.count}
              </td>
              <td className={styles.barCell}>
                {Math.round((sum.focused / Math.max(1, sum.planned)) * 100)}% of the plan
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className={styles.kinds}>
        <header className={styles.head}>
          <h2>Where the focus went</h2>
        </header>
        <ol>
          {kinds.map(({ category, minutes }) => (
            <li key={category}>
              <Mark category={category} />
              <span>{CATEGORY_NAMES[category]}</span>
              <span className={styles.quiet}>{Math.round((minutes / sum.focused) * 100)}%</span>
              <span className={styles.number}>{duration(Math.floor(minutes))}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Page() {
  const { planner, state } = usePlanner()
  const editing = useEditing()
  const [view, setView] = useView<View>(state, { day: "day", waiting: "inbox" })
  const [picked, setPicked] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)

  useFlip(root, planner, {
    duration: 180,
    easing: "cubic-bezier(0.2, 0.8, 0.3, 1)",
    enter: { opacity: 0, translate: "0px 6px" },
  })

  const minuteAtY = (y: number) => {
    const box = canvas.current?.getBoundingClientRect()
    return box === undefined ? 0 : DAY_START + ((y - box.top) / box.height) * DAY_LENGTH
  }
  const { lift, grab, ghost } = useDrag({
    planner,
    scroller,
    onLift: () => setView((current) => (current === "inbox" ? "day" : current)),
    minuteAt: ({ pointer, edge }) => {
      const box = scroller.current?.getBoundingClientRect()
      if (box === undefined || pointer.x < box.left || pointer.x > box.right) return null
      if (pointer.y < box.top - 8 || pointer.y > box.bottom + 8) return null
      return minuteAtY(edge.y)
    },
  })

  /** Brings a minute of the day into the upper part of the timeline. */
  const reveal = (minute: number, behavior: ScrollBehavior) => {
    const area = scroller.current
    const page = canvas.current
    if (area === null || page === null) return
    const y = ((clamp(minute, DAY_START, DAY_END) - DAY_START) / DAY_LENGTH) * page.offsetHeight
    area.scrollTo({ top: y - area.clientHeight * 0.3, behavior: calm() ? "instant" : behavior })
  }
  // The day opens at the present moment, and again when a narrow screen comes back to it.
  useEffect(() => {
    if (view === "day") reveal(minuteOf(Date.now()), "instant")
  }, [view])
  const placed = state.placing?.start
  useEffect(() => {
    if (placed !== undefined) reveal(placed, "smooth")
  }, [placed])

  const agenda = agendaOf(state.tasks)
  const waiting = waitingOf(state.tasks)
  const selected = state.tasks.find(({ id }) => id === state.selected)
  const focus = state.tasks.find(({ id }) => id === state.timer.id) ?? selected
  const date = dateParts(planner.today)
  const pick = (id: string) => {
    planner.select(id)
    setPicked(true)
  }

  const placing = state.tasks.find(({ id }) => id === state.placing?.id)
  const landing =
    lift?.start != null
      ? { start: lift.start, minutes: lift.task.minutes, blocked: lift.blocked }
      : state.placing !== null && placing !== undefined
        ? { start: state.placing.start, minutes: placing.minutes, blocked: null }
        : null

  return (
    <div ref={root} className={`${styles.page} ${theme}`} data-view={view}>
      <header className={styles.top}>
        <h1>
          <span>
            {date.weekday} {date.day}
          </span>
          <span className={styles.month}>{date.month}</span>
        </h1>
        <Figures state={state} />
        <ToggleGroup
          aria-label="View"
          className={styles.switch}
          value={[view === "week" ? "week" : "day"]}
          onValueChange={([next]) => {
            if (next !== undefined) setView(next as View)
          }}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
      </header>

      <main className={styles.main}>
        {view === "week" ? (
          <Week planner={planner} state={state} />
        ) : (
          <div className={styles.columns}>
            <section className={styles.inbox} aria-labelledby="inbox-title" data-home="">
              <header className={styles.head}>
                <h2 id="inbox-title">
                  Inbox <span className={styles.quiet}>{waiting.length}</span>
                </h2>
                <button type="button" data-add="" className={styles.text} onClick={editing.add}>
                  <IconPlus aria-hidden="true" size={16} />
                  Add task
                </button>
              </header>
              {waiting.length === 0 && (
                <p className={styles.empty}>Everything has a time. Add a task to fill a gap.</p>
              )}
              <ul className={styles.rows} data-over={lift?.home || undefined}>
                {waiting.map((task) => (
                  <li
                    key={task.id}
                    data-flip={task.id}
                    data-scope="inbox"
                    data-selected={task.id === state.selected || undefined}
                    data-lifted={task.id === lift?.task.id || undefined}
                    onPointerDown={grab(task)}
                  >
                    <DoneBox planner={planner} task={task} />
                    <button
                      type="button"
                      data-task={task.id}
                      className={styles.pick}
                      aria-pressed={task.id === state.selected}
                      onClick={() => pick(task.id)}
                    >
                      <span className={styles.title} data-done={task.done || undefined}>
                        {task.title}
                      </span>
                      <span className={styles.meta}>
                        <Mark category={task.category} />
                        {CATEGORY_NAMES[task.category]}, {duration(task.minutes)}
                      </span>
                    </button>
                    <Grip planner={planner} task={task} />
                  </li>
                ))}
              </ul>
            </section>

            <section className={styles.day} aria-labelledby="day-title">
              <header className={styles.head}>
                <h2 id="day-title">Timeline</h2>
                <button
                  type="button"
                  className={styles.text}
                  onClick={() => reveal(minuteOf(Date.now()), "smooth")}
                >
                  <IconClockHour4 aria-hidden="true" size={16} />
                  Now{" "}
                  <span className={styles.mono}>
                    <Clock />
                  </span>
                </button>
              </header>
              <div ref={scroller} className={styles.scroller}>
                <div
                  ref={canvas}
                  className={styles.canvas}
                  data-placing={state.placing !== null || undefined}
                  onPointerUp={(event) => {
                    const at = state.placing
                    if (at === null || (event.target as Element).closest("button") !== null) return
                    planner.schedule(at.id, Math.floor(minuteAtY(event.clientY) / 15) * 15)
                  }}
                >
                  <Hours />
                  <ol className={styles.agenda} aria-label="Scheduled tasks">
                    {agenda.map((task) => (
                      <li
                        key={task.id}
                        data-flip={task.id}
                        data-scope="day"
                        data-size={task.minutes < 30 ? "slim" : task.minutes < 45 ? "low" : "tall"}
                        data-selected={task.id === state.selected || undefined}
                        data-lifted={task.id === lift?.task.id || undefined}
                        style={{ top: share(task.start - DAY_START), height: share(task.minutes) }}
                        onPointerDown={grab(task)}
                      >
                        <Band state={state} task={task} />
                        {task.minutes >= 30 && <DoneBox planner={planner} task={task} />}
                        <button
                          type="button"
                          data-task={task.id}
                          className={styles.pick}
                          aria-pressed={task.id === state.selected}
                          onClick={() => pick(task.id)}
                        >
                          <Mark category={task.category} />
                          <span className={styles.title} data-done={task.done || undefined}>
                            {task.title}
                          </span>
                          <TaskFacts task={task} />
                          <span className={styles.kind}>{CATEGORY_NAMES[task.category]}</span>
                          <span className={styles.time} aria-hidden="true">
                            {clock(task.start)}
                          </span>
                        </button>
                        {task.minutes >= 30 && <Grip planner={planner} task={task} />}
                      </li>
                    ))}
                  </ol>
                  <NowLine />
                  {landing !== null && (
                    <div
                      className={styles.landing}
                      data-blocked={landing.blocked !== null || undefined}
                      style={{
                        top: share(landing.start - DAY_START),
                        height: share(landing.minutes),
                      }}
                      aria-hidden="true"
                    >
                      <span>
                        {landing.blocked === null
                          ? span(landing.start, landing.minutes)
                          : `Overlaps ${landing.blocked.title}`}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className={styles.focus} aria-labelledby="focus-title">
              <header className={styles.head}>
                <h2 id="focus-title">Focus</h2>
                {state.timer.id !== null && (
                  <span className={styles.status}>
                    {state.timer.since === null ? "Paused" : "Running"}
                  </span>
                )}
              </header>
              {focus === undefined ? (
                <p className={styles.empty}>Pick a task to focus on.</p>
              ) : (
                <>
                  <div className={styles.subject}>
                    <h3>{focus.title}</h3>
                    <p className={styles.meta}>
                      <Mark category={focus.category} />
                      {CATEGORY_NAMES[focus.category]}
                      {focus.start === null
                        ? ", not scheduled"
                        : `, ${span(focus.start, focus.minutes)}`}
                    </p>
                  </div>
                  <Timer state={state} task={focus} />
                  <FocusControls planner={planner} state={state} task={focus} />
                  <TaskActions
                    planner={planner}
                    state={state}
                    task={focus}
                    onEdit={editing.edit}
                    back="Inbox"
                    withFocus={false}
                  />
                </>
              )}
              {selected !== undefined && selected.id !== focus?.id && (
                <div className={styles.other}>
                  <header className={styles.head}>
                    <h2>Selected</h2>
                  </header>
                  <div className={styles.subject}>
                    <h3>{selected.title}</h3>
                    <p className={styles.meta}>
                      <Mark category={selected.category} />
                      {CATEGORY_NAMES[selected.category]}, {duration(selected.minutes)}
                      {selected.start === null ? "" : `, ${clock(selected.start)}`}
                    </p>
                  </div>
                  <TaskActions
                    planner={planner}
                    state={state}
                    task={selected}
                    onEdit={editing.edit}
                    back="Inbox"
                  />
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <footer className={styles.foot}>
        <div className={styles.floats}>
          <NoticeStrip planner={planner} state={state} />
          <PlacingBar planner={planner} state={state} />
        </div>
        {picked && selected !== undefined && state.placing === null && lift === null && (
          <div className={styles.picked}>
            <PickedStrip
              planner={planner}
              state={state}
              task={selected}
              onEdit={editing.edit}
              back="Inbox"
              onClose={() => setPicked(false)}
            />
          </div>
        )}
        <ToggleGroup
          aria-label="Part of the planner"
          className={styles.tabs}
          value={[view]}
          onValueChange={([next]) => {
            if (next !== undefined) setView(next as View)
          }}
        >
          <Toggle value="inbox">
            <IconInbox aria-hidden="true" size={20} />
            Inbox
          </Toggle>
          <Toggle value="day">
            <IconTargetArrow aria-hidden="true" size={20} />
            Day
          </Toggle>
          <Toggle value="focus">
            <IconPlayerPlay aria-hidden="true" size={20} />
            <span>
              Focus
              {focus !== undefined && state.timer.id === focus.id && (
                <span className={styles.mono}>
                  {" "}
                  <Left state={state} task={focus} />
                </span>
              )}
            </span>
          </Toggle>
          <Toggle value="week">
            <IconCalendarStats aria-hidden="true" size={20} />
            Week
          </Toggle>
        </ToggleGroup>
      </footer>

      {lift !== null && (
        <div
          ref={ghost}
          className={styles.ghost}
          style={{ height: Math.max(20, lift.task.minutes * 1.2) }}
        >
          <Mark category={lift.task.category} />
          {lift.task.title}
        </div>
      )}
      <TaskDialog
        planner={planner}
        state={state}
        editing={editing.editing}
        open={editing.open}
        onClose={editing.close}
        theme={theme}
        mark={(category) => <Mark category={category} />}
        waiting="In the inbox"
      />
      <Announcer state={state} />
    </div>
  )
}

/** Vision 1, Grid: strict columns, hairlines and one signal blue. */
export function Grid() {
  return (
    <InBrowser
      fallback={
        <main className={`${styles.wait} ${theme}`}>
          <h1>Tide</h1>
          <p>Opening today</p>
        </main>
      }
    >
      <Page />
    </InBrowser>
  )
}
