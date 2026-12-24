"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconCalendarPlus,
  IconCalendarTime,
  IconCheck,
  IconCurrentLocation,
  IconDots,
  IconInbox,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconStopwatch,
  IconTable,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useEffect, useRef } from "react"

import { BEST_DAY, share, WEEK, WEEK_CATEGORIES, WEEK_TOTAL } from "../../tide/example"
import {
  byStart,
  type Category,
  CATEGORY_NAMES,
  clock,
  DAY_START,
  duration,
  HOURS,
  type Scheduled,
  span,
  spokenSpan,
  STEP,
  stopwatch,
  type Task,
  totalsOf,
  waitingOf,
} from "../../tide/model"
import {
  dayNumber,
  isoDate,
  lastWeekOf,
  lastWeekRange,
  monthName,
  shortMonth,
  useMinute,
  useNow,
  useReady,
  useToday,
  useView,
  weekday,
  yearNumber,
} from "../../tide/time"
import {
  cx,
  IconButton,
  MenuButton,
  Notice,
  placerProps,
  PlacingBar,
  placingOf,
  type Tools,
  ToolsLayer,
  useTimer,
  useTools,
} from "../../tide/ui"
import { type Dragging, useDrag } from "../../tide/use-drag"
import { type Planner, readingOf, usePlanner } from "../../tide/use-planner"

import styles from "./grid.module.css"

const WORDS = { schedule: "Schedule", move: "Move", back: "To the inbox" }

const VIEWS = ["day", "inbox", "focus", "week"] as const
type View = (typeof VIEWS)[number]

const TABS = [
  { view: "inbox", name: "Inbox", Icon: IconInbox },
  { view: "day", name: "Day", Icon: IconCalendarTime },
  { view: "focus", name: "Focus", Icon: IconStopwatch },
  { view: "week", name: "Week", Icon: IconTable },
] as const

const SETTLING = { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" }

/** Where a time sits in the day: the height of a quarter of an hour is set in the stylesheet. */
const place = (start: number, minutes = 0) =>
  ({ "--from": (start - DAY_START) / STEP, "--length": minutes / STEP }) as CSSProperties

function Mark({ category }: { readonly category: Category }) {
  return <span className={styles.mark} data-category={category} aria-hidden="true" />
}

/** The day as a page set in the Swiss manner. */
export function Grid() {
  return useReady() ? <Planned /> : <main className={cx(styles.theme, styles.page)} />
}

function Planned() {
  const planner = usePlanner()
  const tools = useTools()
  const [view, setView] = useView<View>(VIEWS)
  const day = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)
  const minute = useMinute()
  const today = useToday()

  const quarter = () => (day.current?.scrollHeight ?? 0) / (HOURS.length * 4)
  const dragging = useDrag({
    planner,
    scroller: day,
    settling: SETTLING,
    onStart: () => {
      if (view === "inbox") setView("day")
    },
    locate: ({ x, y, grabY }, task) => {
      const box = day.current?.getBoundingClientRect()
      const shelf = inbox.current?.getBoundingClientRect()
      const inside = (area: DOMRect | undefined) =>
        area !== undefined && x > area.left && x < area.right && y > area.top && y < area.bottom
      if (box !== undefined && inside(box)) {
        const top = y - (task.start === null ? 10 : grabY) - box.top + (day.current?.scrollTop ?? 0)
        return DAY_START + (top / quarter()) * STEP
      }
      return inside(shelf) ? "shelf" : null
    },
  })

  const toNow = (behavior: ScrollBehavior) => {
    const element = day.current
    if (element === null) return
    const top = ((minute - DAY_START) / STEP) * quarter() - element.clientHeight * 0.3
    element.scrollTo({ top, behavior })
  }
  const openAt = useRef(toNow)
  useEffect(() => {
    openAt.current = toNow
  })
  useEffect(() => {
    openAt.current("instant")
  }, [view])

  const week = view === "week"

  return (
    <Tooltip.Provider>
      <main
        className={cx(styles.theme, styles.page)}
        data-view={view}
        data-session={planner.session === null ? undefined : ""}
      >
        <header className={styles.top}>
          <h1>
            {week ? (
              <>
                Last week <span>{lastWeekRange(today)}</span>
              </>
            ) : (
              <>
                <time dateTime={isoDate(today)}>
                  {weekday(today)} {dayNumber(today)}
                </time>{" "}
                <span>
                  {monthName(today)} {yearNumber(today)}
                </span>
              </>
            )}
          </h1>
          <div className={styles.controls}>
            <nav aria-label="Day or week" className={styles.switch}>
              <button
                type="button"
                aria-current={week ? undefined : "page"}
                onClick={() => setView("day")}
              >
                Day
              </button>
              <button
                type="button"
                aria-current={week ? "page" : undefined}
                onClick={() => setView("week")}
              >
                Week
              </button>
            </nav>
            <button
              type="button"
              data-add=""
              className={styles.primary}
              onClick={() => tools.openForm(null)}
            >
              <IconPlus aria-hidden="true" size={18} />
              Add task
            </button>
          </div>
          {!week && <Totals planner={planner} />}
        </header>

        {week ? (
          <Week />
        ) : (
          <div className={styles.columns}>
            <Inbox
              planner={planner}
              tools={tools}
              dragging={dragging}
              area={inbox}
              onPlace={() => setView("day")}
            />
            <Day
              planner={planner}
              tools={tools}
              dragging={dragging}
              scroller={day}
              onNow={() => toNow("smooth")}
              minute={minute}
            />
            <Focus planner={planner} tools={tools} />
          </div>
        )}

        <Notice planner={planner} className={styles.notice} />
        {!week && <Strip planner={planner} />}
        <nav aria-label="Parts of Tide" className={styles.tabs}>
          {TABS.map(({ view: name, name: label, Icon }) => (
            <button
              key={name}
              type="button"
              aria-current={view === name ? "page" : undefined}
              onClick={() => setView(name)}
            >
              <Icon aria-hidden="true" size={22} stroke={1.75} />
              {label}
            </button>
          ))}
        </nav>
        <ToolsLayer
          planner={planner}
          tools={tools}
          theme={styles.theme}
          words={WORDS}
          mark={(category) => <Mark category={category} />}
          onPlace={() => setView("day")}
        />
        {dragging.drag !== null && (
          <div
            ref={dragging.ghost}
            className={styles.ghost}
            data-returning={dragging.drag.returning || undefined}
          >
            <Mark category={dragging.drag.task.category} />
            <span>{dragging.drag.task.title}</span>
            <small>{duration(dragging.drag.task.minutes)}</small>
          </div>
        )}
      </main>
    </Tooltip.Provider>
  )
}

function Totals({ planner }: { readonly planner: Planner }) {
  const now = useNow()
  const totals = totalsOf(planner.tasks, (task) => planner.focusedAt(task, now))
  return (
    <dl className={styles.totals}>
      <div>
        <dt>Planned</dt>
        <dd>{duration(totals.planned)}</dd>
      </div>
      <div>
        <dt>Focused</dt>
        <dd>{duration(totals.focused)}</dd>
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

function Inbox({
  planner,
  tools,
  dragging,
  area,
  onPlace,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly area: RefObject<HTMLElement | null>
  readonly onPlace: () => void
}) {
  const waiting = waitingOf(planner.tasks)
  const { drag } = dragging
  return (
    <section
      ref={area}
      className={styles.inbox}
      aria-labelledby="inbox-title"
      data-over={(drag?.overShelf === true && drag.task.start !== null) || undefined}
    >
      <header className={styles.head}>
        <h2 id="inbox-title">Inbox</h2>
        <p>
          {waiting.length} waiting,{" "}
          {duration(waiting.reduce((total, task) => total + task.minutes, 0))}
        </p>
      </header>
      {waiting.length === 0 ? (
        <p className={styles.empty}>
          Nothing is waiting. Add a task, or drag one here from the day to plan it later.
        </p>
      ) : (
        <ul className={styles.rows}>
          {waiting.map((task) => (
            <li
              key={task.id}
              {...dragging.bind(task)}
              className={styles.row}
              data-selected={planner.selectedId === task.id || undefined}
              data-lifted={drag?.task.id === task.id || undefined}
              data-done={task.done || undefined}
            >
              <button
                type="button"
                className={styles.name}
                data-waiting={task.id}
                aria-pressed={planner.selectedId === task.id}
                onContextMenu={tools.menuAt(task.id)}
                onClick={() => planner.select(task.id)}
              >
                <Mark category={task.category} />
                <span>{task.title}</span>
                <small>
                  {CATEGORY_NAMES[task.category]}, {duration(task.minutes)}
                  {task.done && ", done"}
                </small>
              </button>
              <span className={styles.tools} data-no-drag="">
                <IconButton
                  label={`Schedule ${task.title}`}
                  theme={styles.theme}
                  className={styles.icon}
                  onClick={() => {
                    onPlace()
                    planner.beginPlacing(task.id)
                  }}
                >
                  <IconCalendarPlus aria-hidden="true" size={18} stroke={1.75} />
                </IconButton>
                <MenuButton tools={tools} task={task} className={styles.icon}>
                  <IconDots aria-hidden="true" size={18} />
                </MenuButton>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Day({
  planner,
  tools,
  dragging,
  scroller,
  onNow,
  minute,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly onNow: () => void
  readonly minute: number
}) {
  const tasks = byStart(planner.tasks)
  const { drag } = dragging
  const placing = placingOf(planner)
  const outline =
    drag?.place === undefined || drag.place === null
      ? placing
      : { task: drag.task, start: drag.place.start, clash: drag.place.clash }
  const preview = useRef<HTMLDivElement>(null)
  const placingStart = planner.placing?.start
  useEffect(() => {
    if (placingStart !== undefined) preview.current?.scrollIntoView({ block: "center" })
  }, [placingStart])
  const inDay = minute >= DAY_START

  return (
    <section className={styles.day} aria-labelledby="day-title">
      <header className={styles.head}>
        <h2 id="day-title">Day</h2>
        <button type="button" className={styles.quiet} onClick={onNow}>
          <IconCurrentLocation aria-hidden="true" size={16} stroke={1.75} />
          Now
        </button>
      </header>
      <div className={styles.scroller} ref={scroller}>
        <div className={styles.sheet}>
          <div aria-hidden="true">
            {HOURS.map((hour) => (
              <div key={hour} className={styles.hour} style={place(hour * 60)}>
                <span data-near={Math.abs(hour * 60 - minute) < 14 || undefined}>
                  {clock(hour * 60)}
                </span>
              </div>
            ))}
          </div>
          <ol aria-label="Scheduled tasks">
            {tasks.map((task) => (
              <Block
                key={task.id}
                task={task}
                planner={planner}
                tools={tools}
                dragging={dragging}
              />
            ))}
          </ol>
          {inDay && (
            <div
              className={styles.now}
              style={place(minute)}
              data-running={planner.running || undefined}
            >
              <span>
                <span className={styles.hidden}>Now </span>
                {clock(minute)}
              </span>
            </div>
          )}
          {placing !== undefined && (
            <button
              type="button"
              tabIndex={-1}
              className={styles.aim}
              aria-label="Move the outline here"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect()
                const quarters = ((event.clientY - box.top) / box.height) * HOURS.length * 4
                planner.movePlacing(DAY_START + Math.floor(quarters) * STEP)
              }}
            />
          )}
          {outline !== undefined && (
            <div
              ref={preview}
              className={styles.outline}
              style={place(outline.start, outline.task.minutes)}
              data-clash={outline.clash !== undefined || undefined}
              {...(drag === null ? placerProps(planner) : {})}
            >
              <span>
                {outline.clash === undefined
                  ? span(outline.start, outline.task.minutes)
                  : `Taken by ${outline.clash.title}`}
              </span>
            </div>
          )}
        </div>
      </div>
      <PlacingBar planner={planner} className={styles.placing} />
    </section>
  )
}

function Block({
  task,
  planner,
  tools,
  dragging,
}: {
  readonly task: Scheduled
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
}) {
  const selected = planner.selectedId === task.id
  return (
    <li
      {...dragging.bind(task)}
      className={styles.block}
      style={place(task.start, task.minutes)}
      data-block={task.id}
      data-selected={selected || undefined}
      data-done={task.done || undefined}
      data-lifted={dragging.drag?.task.id === task.id || undefined}
    >
      <button
        type="button"
        className={styles.cover}
        onContextMenu={tools.menuAt(task.id)}
        data-task={task.id}
        aria-pressed={selected}
        onClick={() => planner.select(task.id)}
      >
        <Mark category={task.category} />
        <strong>{task.title}</strong>
        <small>{CATEGORY_NAMES[task.category]}</small>
        <time>{span(task.start, task.minutes)}</time>
      </button>
      <Checkbox.Root
        className={styles.check}
        data-no-drag=""
        checked={task.done}
        onCheckedChange={() => planner.toggleDone(task.id)}
        aria-label={`${task.title} is done`}
      >
        <span>
          <Checkbox.Indicator>
            <IconCheck aria-hidden="true" size={12} stroke={3} />
          </Checkbox.Indicator>
        </span>
      </Checkbox.Root>
      <MenuButton tools={tools} task={task} className={styles.more}>
        <IconDots aria-hidden="true" size={18} />
      </MenuButton>
      <Band planner={planner} task={task} />
    </li>
  )
}

/** The band that lengthens as focus time passes. */
function Band({ planner, task }: { readonly planner: Planner; readonly task: Task }) {
  const reading = readingOf(planner, task, useNow())
  return (
    <span className={styles.band} data-state={reading.state} aria-hidden="true">
      <span style={{ scale: `${reading.share} 1` }} />
    </span>
  )
}

function Focus({ planner, tools }: { readonly planner: Planner; readonly tools: Tools }) {
  const timer = useTimer(planner)
  const selected = planner.selected ?? timer?.task
  return (
    <section className={styles.focus} aria-labelledby="focus-title">
      <header className={styles.head}>
        <h2 id="focus-title">Focus</h2>
        {timer !== undefined && (
          <p>
            {timer.state === "running"
              ? "In progress"
              : timer.state === "paused"
                ? "Paused"
                : "Ready"}
          </p>
        )}
      </header>
      {timer === undefined ? (
        <p className={styles.empty}>Every task is done. Add one to start the timer again.</p>
      ) : (
        <>
          <div className={styles.clock}>
            <h3>{timer.task.title}</h3>
            <p className={styles.meta}>
              <Mark category={timer.task.category} />
              {CATEGORY_NAMES[timer.task.category]},{" "}
              {timer.task.start === null ? (
                "in the inbox"
              ) : (
                <time aria-label={spokenSpan(timer.task.start, timer.task.minutes)}>
                  {span(timer.task.start, timer.task.minutes)}
                </time>
              )}
            </p>
            <p
              className={styles.numerals}
              role="timer"
              data-state={timer.state}
              style={
                {
                  "--chars": stopwatch(timer.over > 0 ? timer.over : timer.left).length,
                } as CSSProperties
              }
            >
              {stopwatch(timer.over > 0 ? timer.over : timer.left)}
              <span className={styles.hidden}>{timer.over > 0 ? " over" : " left"}</span>
            </p>
            <Band planner={planner} task={timer.task} />
            <p className={styles.under}>
              <span>
                {Math.floor(timer.focused / 60)} of {timer.task.minutes} min focused
              </span>
              <span aria-hidden="true">{timer.over > 0 ? "over" : "left"}</span>
            </p>
          </div>
          <div className={styles.buttons}>
            <button
              type="button"
              data-timer=""
              className={styles.primary}
              data-large=""
              onClick={timer.press}
            >
              {timer.state === "running" ? (
                <IconPlayerPause aria-hidden="true" size={20} />
              ) : (
                <IconPlayerPlay aria-hidden="true" size={20} />
              )}
              {timer.label}
            </button>
            {timer.state !== "idle" && (
              <button type="button" className={styles.plain} data-large="" onClick={planner.stop}>
                <IconPlayerStop aria-hidden="true" size={20} />
                Stop
              </button>
            )}
          </div>
        </>
      )}
      {selected !== undefined && (
        <section className={styles.selected} aria-label={`Selected: ${selected.title}`}>
          {selected.id !== timer?.task.id && (
            <p className={styles.other}>
              <strong>{selected.title}</strong>
              <button
                type="button"
                className={styles.plain}
                onClick={() => planner.start(selected.id)}
              >
                <IconPlayerPlay aria-hidden="true" size={18} stroke={1.75} />
                Focus on this
              </button>
            </p>
          )}
          <div>
            <button
              type="button"
              className={styles.plain}
              onClick={() => planner.toggleDone(selected.id)}
            >
              <IconCheck aria-hidden="true" size={18} stroke={1.75} />
              {selected.done ? "Not done" : "Done"}
            </button>
            <button
              type="button"
              className={styles.plain}
              onClick={() => tools.openForm(selected.id)}
            >
              <IconPencil aria-hidden="true" size={18} stroke={1.75} />
              Edit
            </button>
            {selected.start !== null && (
              <button
                type="button"
                className={styles.plain}
                onClick={() => {
                  planner.unschedule(selected.id)
                  planner.focusOn(selected.id)
                }}
              >
                <IconInbox aria-hidden="true" size={18} stroke={1.75} />
                To the inbox
              </button>
            )}
            <button
              type="button"
              className={styles.plain}
              onClick={() => planner.remove(selected.id)}
            >
              <IconTrash aria-hidden="true" size={18} stroke={1.75} />
              Remove
            </button>
          </div>
        </section>
      )}
    </section>
  )
}

/** On a narrow screen the running timer stays in view above the tabs. */
function Strip({ planner }: { readonly planner: Planner }) {
  const timer = useTimer(planner)
  if (timer === undefined || timer.state === "idle") return null
  return (
    <section className={styles.strip} aria-label="Focus timer">
      <span>{timer.task.title}</span>
      <b>{stopwatch(timer.over > 0 ? timer.over : timer.left)}</b>
      <button type="button" className={styles.primary} onClick={timer.press}>
        {timer.label}
      </button>
    </section>
  )
}

function Week() {
  const dates = lastWeekOf(useToday())
  const longest = Math.max(...WEEK.map((day) => day.planned))
  return (
    // The week scrolls on a small screen, so the keyboard needs to reach it.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className={styles.week} aria-label="Last week" tabIndex={0}>
      <section aria-labelledby="days-title">
        <header className={styles.head}>
          <h2 id="days-title">Days</h2>
          <p className={styles.legend}>
            <span data-kind="focused">Focused</span>
            <span data-kind="planned">Planned</span>
          </p>
        </header>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles.barCell}>
                <span className={styles.hidden}>Focused compared with planned</span>
              </th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Share</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((day, index) => {
              const date = dates[index] ?? 0
              return (
                <tr key={day.name} style={{ "--row": index } as CSSProperties}>
                  <th scope="row">
                    {day.name}
                    <small>
                      {dayNumber(date)} {shortMonth(date)}
                    </small>
                  </th>
                  <td className={styles.barCell}>
                    <span
                      className={styles.bar}
                      style={{ width: `${(day.planned / longest) * 100}%` }}
                    >
                      <span style={{ width: `${share(day.focused, day.planned)}%` }} />
                    </span>
                    <span className={styles.hidden}>
                      {duration(day.focused)} of {duration(day.planned)}
                    </span>
                  </td>
                  <td>{duration(day.planned)}</td>
                  <td>{duration(day.focused)}</td>
                  <td>{share(day.focused, day.planned)}%</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>
                Week
              </th>
              <td>{duration(WEEK_TOTAL.planned)}</td>
              <td>{duration(WEEK_TOTAL.focused)}</td>
              <td>{share(WEEK_TOTAL.focused, WEEK_TOTAL.planned)}%</td>
              <td>
                {WEEK_TOTAL.done} of {WEEK_TOTAL.count}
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
          {WEEK_CATEGORIES.map(({ category, focused }) => (
            <li key={category}>
              <Mark category={category} />
              <span>{CATEGORY_NAMES[category]}</span>
              <b>{duration(focused)}</b>
            </li>
          ))}
        </ul>
        <p className={styles.best}>
          {BEST_DAY.name} had the most focus: {duration(BEST_DAY.focused)}.
        </p>
      </section>
    </section>
  )
}
