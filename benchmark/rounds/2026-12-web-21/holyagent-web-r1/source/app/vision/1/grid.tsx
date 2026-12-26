"use client"

import {
  IconCalendarDue,
  IconCalendarTime,
  IconCheck,
  IconClockHour4,
  IconDots,
  IconInbox,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTable,
} from "@tabler/icons-react"
import Link from "next/link"
import { type RefObject, useEffect, useRef } from "react"

import { type CategoryId, categoryName, pastWeek, type Task, weekTotals } from "../../tide/content"
import { cx } from "../../tide/cx"
import {
  focusLabel,
  useFocusedToday,
  useLiveTasks,
  useMidnight,
  useReading,
} from "../../tide/focus"
import { hidden, IconButton, Kit, type Look } from "../../tide/kit"
import { reducedMotion } from "../../tide/motion"
import { type Range, type Scheduled, trailOf } from "../../tide/plan"
import {
  clock,
  countdown,
  dayNumber,
  duration,
  hoursMinutes,
  minuteOfDay,
  monthShort,
  monthYear,
  span,
  useSecond,
  weekday,
  weekdayShort,
} from "../../tide/time"
import { type Tide, useTide } from "../../tide/use-tide"
import { useMedia, useView } from "../../tide/view"

import styles from "./grid.module.css"

const TOKENS = styles.tokens ?? ""

function Square({ category }: { readonly category: CategoryId }) {
  return <span aria-hidden="true" className={styles.square} data-category={category} />
}

const LOOK: Look = { tokens: TOKENS, mark: (category) => <Square category={category} /> }

const VIEWS = ["day", "inbox", "focus", "week"] as const

const TABS = [
  { id: "inbox", label: "Inbox", icon: IconInbox },
  { id: "day", label: "Day", icon: IconCalendarDue },
  { id: "focus", label: "Focus", icon: IconClockHour4 },
  { id: "week", label: "Week", icon: IconTable },
] as const

/** Where a minute lies on the timeline, from its top, as a share of the range. */
const at = (minute: number, { from, to }: Range) => `${((minute - from) / (to - from)) * 100}%`

function Inbox({ tide }: { readonly tide: Tide }) {
  return (
    <section className={cx(styles.column, styles.inbox)} aria-labelledby="inbox" data-drop="shelf">
      <header className={styles.head}>
        <h2 id="inbox">Inbox</h2>
        <span className={styles.count}>{tide.waiting.length} waiting</span>
      </header>
      {tide.waiting.length === 0 ? (
        <p className={styles.empty}>
          Nothing is waiting. Drag a task here to take it off the day, or add a new one.
        </p>
      ) : (
        <ul className={styles.rows}>
          {tide.waiting.map((task) => (
            <li
              key={task.id}
              className={styles.row}
              data-item={task.id}
              data-carried={tide.drag?.id === task.id || undefined}
              data-done={task.done || undefined}
              onPointerDown={(event) => tide.grab(task.id, event)}
            >
              <Square category={task.category} />
              <button
                type="button"
                className={styles.rowMain}
                data-task={task.id}
                aria-pressed={tide.current?.id === task.id}
                onClick={() => tide.select(task.id)}
                onContextMenu={(event) => tide.openMenu(task.id, event.currentTarget, event)}
              >
                <span className={styles.name}>{task.title}</span>{" "}
                <span className={styles.meta}>
                  {categoryName(task.category)}, {duration(task.minutes)}
                  {task.done ? ", done" : ""}
                </span>
              </button>
              <IconButton
                tokens={TOKENS}
                className={styles.icon}
                label={`Schedule ${task.title}`}
                hint="Schedule"
                data-no-drag=""
                onClick={() => tide.beginPlacing(task.id)}
              >
                <IconCalendarTime aria-hidden="true" size={18} />
              </IconButton>
              <IconButton
                tokens={TOKENS}
                className={styles.icon}
                label={`More actions for ${task.title}`}
                hint="More actions"
                aria-haspopup="menu"
                data-no-drag=""
                onClick={(event) => tide.openMenu(task.id, event.currentTarget)}
              >
                <IconDots aria-hidden="true" size={18} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Remaining({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  return <>{countdown(useReading(task, tide.focus).remaining)}</>
}

/** The focused share of a block, as a band that lengthens along its top rule. */
function Band({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  const { share } = useReading(task, tide.focus)
  return (
    <span
      aria-hidden="true"
      className={styles.band}
      style={{ transform: `scaleX(${share})` }}
      data-running={(tide.focus?.taskId === task.id && tide.running) || undefined}
    />
  )
}

function Block({ task, tide }: { readonly task: Scheduled; readonly tide: Tide }) {
  const focused = tide.focus?.taskId === task.id
  const { range } = tide
  return (
    <li
      className={styles.block}
      style={{
        top: at(task.start, range),
        height: `${(task.minutes / (range.to - range.from)) * 100}%`,
      }}
      data-item={task.id}
      data-size={task.minutes <= 15 ? "s" : task.minutes <= 30 ? "m" : "l"}
      data-done={task.done || undefined}
      data-selected={tide.current?.id === task.id || undefined}
      data-carried={tide.drag?.id === task.id || tide.placing?.id === task.id ? "" : undefined}
      onPointerDown={(event) => tide.grab(task.id, event)}
    >
      <Band task={task} tide={tide} />
      <button
        type="button"
        className={styles.blockMain}
        data-task={task.id}
        aria-haspopup="menu"
        title={task.title}
        onClick={(event) => tide.openMenu(task.id, event.currentTarget)}
        onContextMenu={(event) => tide.openMenu(task.id, event.currentTarget, event)}
      >
        {task.done ? (
          <IconCheck aria-hidden="true" size={14} className={styles.check} />
        ) : (
          <Square category={task.category} />
        )}
        <span className={styles.name}>{task.title}</span>{" "}
        <span className={styles.meta}>
          <span className={task.minutes <= 30 ? hidden : undefined}>
            {categoryName(task.category)},{" "}
          </span>
          {span(task.start, task.minutes)}
          {task.done ? <span className={hidden}>, done</span> : null}
        </span>
        {focused ? (
          <span className={styles.left}>
            <Remaining task={task} tide={tide} /> {tide.running ? "left" : "paused"}
          </span>
        ) : null}
      </button>
    </li>
  )
}

/** The present moment as a rule across the day, with the time that was really focused beside it. */
function Present({ tide }: { readonly tide: Tide }) {
  const now = useSecond()
  const minute = minuteOfDay(now)
  return (
    <>
      {trailOf(tide.plan, now, useMidnight()).map(({ taskId, from, to }) => (
        <span
          key={`${taskId}-${from}`}
          aria-hidden="true"
          className={styles.trail}
          data-running={
            (tide.running && tide.focus?.taskId === taskId && to >= minute - 0.1) || undefined
          }
          style={{ top: at(from, tide.range), height: at(tide.range.from + to - from, tide.range) }}
        />
      ))}
      <div className={styles.now} data-now="" style={{ top: at(minute, tide.range) }}>
        <span className={styles.nowLabel}>
          <span className={hidden}>Now </span>
          {clock(minute)}
        </span>
      </div>
    </>
  )
}

const scrollToNow = (scroller: HTMLElement | null, smooth: boolean) => {
  const now = scroller?.querySelector<HTMLElement>("[data-now]")
  if (scroller === null || now === null || now === undefined) return
  scroller.scrollTo({
    top: now.offsetTop - scroller.clientHeight * 0.3,
    behavior: smooth && !reducedMotion() ? "smooth" : "instant",
  })
}

function Timeline({
  tide,
  scroller,
  surface,
  shown,
}: {
  readonly tide: Tide
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly surface: RefObject<HTMLDivElement | null>
  readonly shown: boolean
}) {
  const { range, drag, placing } = tide
  useEffect(() => {
    if (shown) scrollToNow(scroller.current, false)
  }, [shown, scroller])

  const target =
    drag?.zone === "day" && drag.start !== null
      ? { id: drag.id, start: drag.start }
      : (placing ?? null)
  const landing = tide.taskOf(target?.id)
  const hours = Array.from(
    { length: (range.to - range.from) / 60 + 1 },
    (_, index) => range.from + index * 60,
  )

  return (
    <section className={cx(styles.column, styles.day)} aria-labelledby="day">
      <header className={styles.head}>
        <h2 id="day">Day</h2>
        <button
          type="button"
          className={styles.textButton}
          onClick={() => scrollToNow(scroller.current, true)}
        >
          Jump to now
        </button>
      </header>
      {/* The hours scroll; the blocks in them take the keyboard, so the region needs no stop. */}
      <div ref={scroller} className={styles.scroller}>
        <div
          ref={surface}
          className={styles.surface}
          data-placing={placing === null ? undefined : ""}
          style={{ "--hours": (range.to - range.from) / 60 }}
          onPointerDown={(event) => {
            if (placing === null) return
            const box = event.currentTarget.getBoundingClientRect()
            tide.placeAt(
              range.from + ((event.clientY - box.top) / box.height) * (range.to - range.from),
            )
          }}
        >
          <div aria-hidden="true">
            {hours.map((hour) => (
              <div key={hour} className={styles.hour} style={{ top: at(hour, range) }}>
                <span>{clock(hour)}</span>
              </div>
            ))}
          </div>
          <ol className={styles.blocks} aria-label="Scheduled tasks">
            {tide.agenda.map((task) => (
              <Block key={task.id} task={task} tide={tide} />
            ))}
          </ol>
          {target === null || landing === null ? null : (
            <div
              aria-hidden="true"
              className={styles.slot}
              data-preview=""
              style={{
                top: at(target.start, range),
                height: `${(landing.minutes / (range.to - range.from)) * 100}%`,
              }}
            >
              <span>{span(target.start, landing.minutes)}</span>
            </div>
          )}
          <Present tide={tide} />
        </div>
      </div>
    </section>
  )
}

function Timer({ task, tide }: { readonly task: Task; readonly tide: Tide }) {
  const { remaining, elapsed, share } = useReading(task, tide.focus)
  return (
    <>
      <p className={styles.numerals} role="timer" aria-label="Time left">
        {countdown(remaining)}
      </p>
      <div className={styles.progress}>
        <span
          style={{ transform: `scaleX(${share})` }}
          data-running={(tide.focus?.taskId === task.id && tide.running) || undefined}
        />
      </div>
      <p className={styles.meta}>
        {duration(Math.floor(elapsed / 60_000))} of {duration(task.minutes)} focused
        {task.start === null ? "" : `, planned ${span(task.start, task.minutes)}`}
      </p>
    </>
  )
}

function Totals({ tide }: { readonly tide: Tide }) {
  const focused = useFocusedToday(tide.plan)
  return (
    <dl className={styles.totals}>
      <div>
        <dt>Planned</dt>
        <dd>{duration(tide.totals.planned)}</dd>
      </div>
      <div>
        <dt>Focused</dt>
        <dd>{duration(Math.floor(focused))}</dd>
      </div>
      <div>
        <dt>Tasks done</dt>
        <dd>
          {tide.totals.done} of {tide.totals.tasks}
        </dd>
      </div>
    </dl>
  )
}

function FocusPanel({ tide }: { readonly tide: Tide }) {
  const { current: task, focus, running } = tide
  return (
    <section className={cx(styles.column, styles.focus)} aria-labelledby="focus">
      <header className={styles.head}>
        <h2 id="focus">Focus</h2>
        <span className={styles.count}>
          {focus === null ? "Ready" : running ? "Running" : "Paused"}
        </span>
      </header>
      {task === null ? (
        <p className={styles.empty}>Every task is done. Add one to focus on it.</p>
      ) : (
        <div className={styles.focusBody}>
          <p className={styles.focusTask}>
            <Square category={task.category} />
            <span>
              <span className={styles.focusName}>{task.title}</span>
              <span className={styles.meta}>{categoryName(task.category)}</span>
            </span>
          </p>
          <Timer task={task} tide={tide} />
          <div className={styles.controls}>
            <button
              type="button"
              className={styles.primary}
              data-start=""
              onClick={() => tide.toggleFocus(task.id)}
            >
              {running ? (
                <IconPlayerPauseFilled aria-hidden="true" size={16} />
              ) : (
                <IconPlayerPlayFilled aria-hidden="true" size={16} />
              )}
              {focusLabel(tide, task)}
            </button>
            {focus === null ? null : (
              <button type="button" className={styles.secondary} onClick={tide.stopFocus}>
                <IconPlayerStopFilled aria-hidden="true" size={16} />
                Stop
              </button>
            )}
            <button
              type="button"
              className={styles.secondary}
              onClick={() => tide.setDone(task.id, true)}
            >
              <IconCheck aria-hidden="true" size={16} />
              Done
            </button>
          </div>
        </div>
      )}
      <h3 className={styles.subhead}>Today</h3>
      <Totals tide={tide} />
    </section>
  )
}

const shareOf = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100)

function Week({ tide }: { readonly tide: Tide }) {
  const days = pastWeek(tide.minute, useLiveTasks(tide.plan))
  const totals = weekTotals(days)
  const longest = Math.max(...days.map((day) => Math.max(day.planned, day.focused)), 1)
  const [first] = days
  return (
    // The week scrolls when the window is short, and nothing in it takes the keyboard otherwise.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={styles.week} aria-label="Weekly review" tabIndex={0}>
      <section aria-labelledby="week">
        <header className={styles.head}>
          <h2 id="week">Past seven days</h2>
          <span className={styles.count}>
            {first === undefined
              ? ""
              : `${dayNumber(first.date)} ${monthShort(first.date)} to today`}
          </span>
        </header>
        <table className={styles.table}>
          <caption className={hidden}>Time planned, time focused and tasks done, by day</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.barHead}>
                Focused of planned
              </th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day, index) => (
              <tr key={day.date.getTime()}>
                <th scope="row">
                  <span className={styles.dayName}>
                    {day.isToday ? "Today" : weekdayShort(day.date)}
                  </span>
                  <span className={styles.dayDate}>{dayNumber(day.date)}</span>
                </th>
                <td className={styles.barCell}>
                  <span className={hidden}>{shareOf(day.focused, day.planned)}%</span>
                  <span
                    aria-hidden="true"
                    className={styles.bar}
                    style={{ width: `${(day.planned / longest) * 100}%`, "--order": index }}
                  >
                    <span
                      data-running={(day.isToday && tide.running) || undefined}
                      style={{
                        width: `${Math.min(100, shareOf(day.focused, day.planned))}%`,
                      }}
                    />
                  </span>
                </td>
                <td>{hoursMinutes(day.planned)}</td>
                <td>{hoursMinutes(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className={styles.barTotal}>{shareOf(totals.focused, totals.planned)}%</td>
              <td>{hoursMinutes(totals.planned)}</td>
              <td>{hoursMinutes(totals.focused)}</td>
              <td>
                {totals.done}/{totals.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where">
        <header className={styles.head}>
          <h2 id="where">Where the focus went</h2>
        </header>
        <dl className={styles.where}>
          {totals.categories.map(({ id, name, focused }) => (
            <div key={id}>
              <dt>
                <Square category={id} />
                {name}
              </dt>
              <dd>
                {duration(focused)}
                <span className={styles.share}>{shareOf(focused, totals.focused)}%</span>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </section>
  )
}

function TabTime({ tide }: { readonly tide: Tide }) {
  return <>{countdown(useReading(tide.current, tide.focus).remaining)}</>
}

/** The whole vision: inbox, day and focus in three open columns, and the week as a table. */
export function Grid() {
  const [view, show] = useView(VIEWS, "day")
  const narrow = useMedia("(max-width: 719px)")
  const scroller = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const tide = useTide({
    shelf: "inbox",
    overlap: "aside",
    settle: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    scroller,
    minuteAt: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const day = surface.current?.getBoundingClientRect()
      if (box === undefined || day === undefined || day.height === 0) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return range.from + ((y - day.top) / day.height) * (range.to - range.from)
    },
    showDay: () => {
      if (narrow || view === "week") show("day", false)
    },
  })
  const { range, drag } = tide
  const carried = tide.taskOf(drag?.id)

  return (
    <Kit tide={tide} look={LOOK}>
      <div className={cx(styles.root, TOKENS)} data-view={view}>
        <header className={styles.top}>
          <div className={styles.date}>
            <h1>
              {weekday(tide.minute)} {dayNumber(tide.minute)}
            </h1>
            <p>{monthYear(tide.minute)}</p>
          </div>
          <div className={styles.tools}>
            <Link href="/" prefetch={false} className={styles.brand}>
              Tide
            </Link>
            <nav className={styles.switch} aria-label="View">
              <button type="button" aria-pressed={view !== "week"} onClick={() => show("day")}>
                Day
              </button>
              <button type="button" aria-pressed={view === "week"} onClick={() => show("week")}>
                Week
              </button>
            </nav>
            <button type="button" className={styles.primary} onClick={tide.openAdd}>
              <IconPlus aria-hidden="true" size={18} />
              New task
            </button>
          </div>
        </header>
        <main className={styles.main}>
          {view === "week" ? (
            <Week tide={tide} />
          ) : (
            <div className={styles.columns}>
              <Inbox tide={tide} />
              <Timeline
                tide={tide}
                scroller={scroller}
                surface={surface}
                shown={!narrow || view === "day"}
              />
              <FocusPanel tide={tide} />
            </div>
          )}
        </main>
        <nav className={styles.tabs} aria-label="Parts of the day">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => show(id)}>
              <Icon aria-hidden="true" size={20} />
              <span>
                {label}
                {id === "focus" && tide.focus !== null ? (
                  <>
                    {" "}
                    <TabTime tide={tide} />
                  </>
                ) : null}
              </span>
            </button>
          ))}
        </nav>
        {carried === null ? null : (
          <div ref={tide.ghostRef} aria-hidden="true" className={styles.ghost}>
            <Square category={carried.category} />
            <span className={styles.name}>{carried.title}</span>
          </div>
        )}
      </div>
    </Kit>
  )
}
