"use client"

import { Button } from "@base-ui/react/button"
import { Checkbox } from "@base-ui/react/checkbox"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconCalendarWeek,
  IconCheck,
  IconClock,
  IconClockPlay,
  IconInbox,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTarget,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useLayoutEffect, useRef, useState } from "react"

import type { CategoryId, Task } from "../../tide/data"
import { type Landing, useLanding, useMedia } from "../../tide/motion"
import { Notices } from "../../tide/notices"
import { PlacingBar, PlacingHandle, useTaskDrag } from "../../tide/placing"
import { Stage, Tip } from "../../tide/stage"
import { TaskDialog } from "../../tide/task-dialog"
import { TaskMenu } from "../../tide/task-menu"
import {
  categoryName,
  clock,
  hoursMinutes,
  length,
  month,
  remainingReading,
  reading,
  shortDate,
  span,
  weekday,
} from "../../tide/time"
import type { useDrag } from "../../tide/use-drag"
import { type Tide, useTide } from "../../tide/use-tide"
import { reviewOf } from "../../tide/week"

import overlay from "../../tide/overlay.module.css"
import styles from "./grid.module.css"

type Drag = ReturnType<typeof useDrag>
type View = "inbox" | "day" | "focus" | "week"

const PLACES = { schedule: "Schedule", waiting: "Back to inbox" }
const LANDING: Landing = { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" }

const Square = ({ category }: { readonly category: CategoryId }) => (
  <span className={styles["square"]} data-category={category} aria-hidden="true" />
)

const Done = ({ task, tide }: { readonly task: Task; readonly tide: Tide }) => (
  <Checkbox.Root
    className={styles["check"]}
    checked={task.done}
    onCheckedChange={() => tide.toggleDone(task.id)}
    aria-label={`${task.title} is done`}
    data-no-drag=""
  >
    <span className={styles["box"]}>
      <Checkbox.Indicator className={styles["tick"]}>
        <IconCheck size={12} stroke={3} aria-hidden="true" />
      </Checkbox.Indicator>
    </span>
  </Checkbox.Root>
)

const InboxRow = ({
  task,
  tide,
  drag,
  onPlace,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly drag: Drag
  readonly onPlace: (id: string) => void
}) => {
  const row = useRef<HTMLLIElement>(null)
  useLanding(task.id, task.start, row, LANDING)
  return (
    <li
      ref={row}
      className={styles["row"]}
      data-task={task.id}
      data-lifted={drag.draggedId === task.id || undefined}
      data-selected={tide.selected?.id === task.id || undefined}
      data-done={task.done || undefined}
      onPointerDown={drag.press(task.id, false)}
    >
      <Done task={task} tide={tide} />
      <button
        type="button"
        className={styles["rowMain"]}
        data-focus=""
        aria-pressed={tide.selected?.id === task.id}
        onClick={() => tide.select(task.id)}
      >
        <span className={styles["name"]}>{task.title}</span>
        <span className={styles["meta"]}>
          <Square category={task.category} />
          {categoryName(task.category)}, {length(task.minutes)}
        </span>
      </button>
      <span className={styles["rowActions"]}>
        <Tip label="Schedule" className={overlay["tip"]}>
          <Button
            className={styles["icon"]}
            aria-label={`Schedule ${task.title}`}
            data-no-drag=""
            onClick={() => onPlace(task.id)}
          >
            <IconClockPlay size={18} aria-hidden="true" />
          </Button>
        </Tip>
        <TaskMenu task={task} tide={tide} places={PLACES} className={styles["icon"]} />
      </span>
    </li>
  )
}

interface ColumnProps {
  readonly tide: Tide
  readonly drag: Drag
}

const Inbox = ({
  tide,
  drag,
  zone,
  onPlace,
}: ColumnProps & {
  readonly zone: RefObject<HTMLElement | null>
  readonly onPlace: (id: string) => void
}) => (
  <section
    ref={zone}
    className={styles["column"]}
    aria-labelledby="inbox-title"
    data-target={drag.zone === "waiting" || undefined}
  >
    <header className={styles["head"]}>
      <h2 id="inbox-title" tabIndex={-1} data-rescue="">
        Inbox <span className={styles["count"]}>{tide.waiting.length}</span>
      </h2>
      <Button className={styles["text"]} onClick={tide.openNew}>
        <IconPlus size={16} aria-hidden="true" />
        Add task
      </Button>
    </header>
    <div className={styles["scroll"]}>
      {tide.waiting.length === 0 ? (
        <p className={styles["empty"]}>Every task has its hour. Add one, or drag one back here.</p>
      ) : (
        <ul className={styles["list"]}>
          {tide.waiting.map((task) => (
            <InboxRow key={task.id} task={task} tide={tide} drag={drag} onPlace={onPlace} />
          ))}
        </ul>
      )}
    </div>
  </section>
)

const Slot = ({
  task,
  tide,
  drag,
}: ColumnProps & { readonly task: Task & { readonly start: number } }) => {
  const item = useRef<HTMLLIElement>(null)
  useLanding(task.id, task.start, item, LANDING)
  const running = tide.running && tide.timer?.taskId === task.id
  const moving = drag.draggedId === task.id || tide.placement?.id === task.id
  return (
    <li
      ref={item}
      className={styles["slot"]}
      style={
        {
          "--from": task.start - tide.dayStart,
          "--long": task.minutes,
          "--share": tide.shareOf(task),
        } as CSSProperties
      }
      data-task={task.id}
      data-short={task.minutes < 30 || undefined}
      data-lifted={moving || undefined}
      data-running={running || undefined}
      data-selected={tide.selected?.id === task.id || undefined}
      data-done={task.done || undefined}
      onPointerDown={drag.press(task.id, true)}
    >
      <Done task={task} tide={tide} />
      <button
        type="button"
        className={styles["slotMain"]}
        data-focus=""
        aria-pressed={tide.selected?.id === task.id}
        onClick={() => tide.select(task.id)}
      >
        <span className={styles["slotTitle"]}>
          <Square category={task.category} />
          <span className={styles["name"]}>{task.title}</span>
          <span className={styles["time"]}>{span(task.start, task.minutes)}</span>
        </span>
        <span className={styles["slotMeta"]}>
          <span className={styles["time"]}>{span(task.start, task.minutes)}</span>
          {categoryName(task.category)}
          {running || (tide.focusedOf(task) > 0 && !task.done)
            ? `, ${length(Math.max(0, Math.ceil(tide.remainingOf(task) / 60)))} left`
            : null}
        </span>
      </button>
      <TaskMenu task={task} tide={tide} places={PLACES} className={styles["icon"]} />
      <span className={styles["band"]} aria-hidden="true" />
    </li>
  )
}

const Preview = ({ tide }: { readonly tide: Tide }) => {
  const { placement, placing, blocker } = tide
  if (placement === null || placing === null) return null
  const style = {
    "--from": placement.start - tide.dayStart,
    "--long": placing.minutes,
  } as CSSProperties
  const words = (
    <>
      <span className={styles["time"]}>{span(placement.start, placing.minutes)}</span>
      <span className={styles["name"]}>
        {blocker === null ? placing.title : `Taken by ${blocker.title}`}
      </span>
    </>
  )
  return placement.via === "keys" ? (
    <PlacingHandle tide={tide} orientation="vertical" className={styles["preview"]} style={style}>
      {words}
    </PlacingHandle>
  ) : (
    <div className={styles["preview"]} style={style} aria-hidden="true">
      {words}
    </div>
  )
}

const Day = ({
  tide,
  drag,
  zone,
  lane,
}: ColumnProps & {
  readonly zone: RefObject<HTMLDivElement | null>
  readonly lane: RefObject<HTMLDivElement | null>
}) => {
  const { dayStart, dayEnd, minute } = tide
  const hours = Array.from(
    { length: (dayEnd - dayStart) / 60 + 1 },
    (_, hour) => dayStart / 60 + hour,
  )

  const showNow = (behavior: ScrollBehavior) => {
    const scroller = zone.current
    const track = lane.current
    if (!scroller || !track) return
    const at = ((minute - dayStart) / (dayEnd - dayStart)) * track.offsetHeight
    scroller.scrollTo({ top: at - scroller.clientHeight * 0.36, behavior })
  }
  const open = useRef(showNow)
  useLayoutEffect(() => open.current("instant"), [])

  return (
    <section className={styles["column"]} aria-labelledby="day-title">
      <header className={styles["head"]}>
        <h2 id="day-title">Day</h2>
        <Button className={styles["text"]} onClick={() => showNow("smooth")}>
          <IconClock size={16} aria-hidden="true" />
          Now <span className={styles["mono"]}>{clock(minute)}</span>
        </Button>
      </header>
      <div
        ref={zone}
        className={styles["scroll"]}
        data-timeline=""
        data-target={drag.zone === "day" || undefined}
      >
        <div
          ref={lane}
          className={styles["lane"]}
          style={{ "--day": dayEnd - dayStart, "--now": minute - dayStart } as CSSProperties}
        >
          <ol className={styles["hours"]} aria-hidden="true">
            {hours.map((hour) => (
              <li
                key={hour}
                style={{ "--from": hour * 60 - dayStart } as CSSProperties}
                data-near={Math.abs(hour * 60 - minute) < 12 || undefined}
              >
                <span>{clock(hour * 60)}</span>
              </li>
            ))}
          </ol>
          <div className={styles["sessions"]} aria-hidden="true">
            {tide.sessions.map((session, index) => (
              <span
                key={`${session.taskId}-${session.from}`}
                data-live={(tide.running && index === tide.sessions.length - 1) || undefined}
                style={
                  {
                    "--from": session.from - dayStart,
                    "--long": session.to - session.from,
                  } as CSSProperties
                }
              />
            ))}
          </div>
          <div
            className={styles["now"]}
            data-running={tide.running || undefined}
            aria-hidden="true"
          >
            <span>{clock(minute)}</span>
          </div>
          <ol className={styles["slots"]} aria-label="Scheduled today">
            {tide.scheduled.map((task) => (
              <Slot key={task.id} task={task} tide={tide} drag={drag} />
            ))}
          </ol>
          {tide.placement?.via === "keys" ? (
            <button
              type="button"
              tabIndex={-1}
              className={styles["catch"]}
              aria-label="Move the task to where you press"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect()
                const share = (event.clientY - box.top) / box.height
                tide.movePlacement(dayStart + share * (dayEnd - dayStart))
              }}
            />
          ) : null}
          <Preview tide={tide} />
        </div>
      </div>
      {tide.placement?.via === "keys" ? (
        <PlacingBar
          tide={tide}
          place="Place"
          className={styles["placing"]}
          step={styles["icon"]}
          plain={styles["plain"]}
          primary={styles["primary"]}
        />
      ) : null}
    </section>
  )
}

const TimerControls = ({ task, tide }: { readonly task: Task; readonly tide: Tide }) => (
  <div className={styles["controls"]}>
    {tide.running ? (
      <Button className={styles["primary"]} onClick={tide.pause}>
        <IconPlayerPauseFilled size={16} aria-hidden="true" />
        Pause
      </Button>
    ) : (
      <Button
        className={styles["primary"]}
        disabled={task.done}
        focusableWhenDisabled
        onClick={() => tide.start(task.id)}
      >
        <IconPlayerPlayFilled size={16} aria-hidden="true" />
        {tide.paused ? "Resume" : "Start focus"}
      </Button>
    )}
    <Button
      className={styles["plain"]}
      disabled={tide.timer === null}
      focusableWhenDisabled
      onClick={tide.stop}
    >
      <IconPlayerStopFilled size={16} aria-hidden="true" />
      Stop
    </Button>
  </div>
)

const Focus = ({
  tide,
  drag,
  zone,
}: ColumnProps & { readonly zone: RefObject<HTMLElement | null> }) => {
  const task = tide.focusTarget
  const next = tide.scheduled.filter(
    (candidate) => !candidate.done && candidate.id !== task?.id && candidate.start > tide.minute,
  )
  return (
    <section
      ref={zone}
      className={styles["column"]}
      aria-labelledby="focus-title"
      data-target={drag.zone === "focus" || undefined}
    >
      <header className={styles["head"]}>
        <h2 id="focus-title">Focus</h2>
        <span className={styles["state"]} data-running={tide.running || undefined}>
          {tide.running ? "Running" : tide.paused ? "Paused" : "Not running"}
        </span>
      </header>
      {task === null ? (
        <p className={styles["empty"]}>Choose a task in the inbox or on the day to focus on it.</p>
      ) : (
        <div className={styles["panel"]}>
          <p className={styles["target"]}>{task.title}</p>
          <p className={styles["meta"]}>
            <Square category={task.category} />
            {categoryName(task.category)},{" "}
            {task.start === null ? "not scheduled" : span(task.start, task.minutes)}
          </p>
          <p
            className={styles["digits"]}
            role="timer"
            data-running={tide.running || undefined}
            data-long={remainingReading(tide.remainingOf(task)).length > 5 || undefined}
          >
            {remainingReading(tide.remainingOf(task))}
          </p>
          <p className={styles["caption"]}>
            {tide.remainingOf(task) >= 0 ? "left of" : "over the plan of"} {length(task.minutes)}
          </p>
          <div
            className={styles["progress"]}
            data-running={tide.running || undefined}
            style={{ "--share": tide.shareOf(task) } as CSSProperties}
            aria-hidden="true"
          >
            <span />
          </div>
          <TimerControls task={task} tide={tide} />
          <dl className={styles["facts"]}>
            <div>
              <dt>Focused so far</dt>
              <dd>{reading(tide.focusedOf(task))}</dd>
            </div>
            <div>
              <dt>This session</dt>
              <dd>{reading(tide.sessionSeconds)}</dd>
            </div>
          </dl>
          <h3 className={styles["sub"]}>Next</h3>
          {next.length === 0 ? (
            <p className={styles["empty"]}>Nothing more is scheduled today.</p>
          ) : (
            <ul className={styles["next"]}>
              {next.slice(0, 3).map((candidate) => (
                <li key={candidate.id}>
                  <button type="button" onClick={() => tide.select(candidate.id)}>
                    <span className={styles["mono"]}>{clock(candidate.start)}</span>
                    <span className={styles["name"]}>{candidate.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

const Week = ({ tide }: { readonly tide: Tide }) => {
  const review = reviewOf(tide)
  const longest = Math.max(...review.days.map((day) => Math.max(day.planned, day.focused)))
  const top = Math.max(...review.categories.map((category) => category.focused), 1)
  return (
    <div className={styles["week"]}>
      <section aria-labelledby="week-title">
        <header className={styles["head"]}>
          <h2 id="week-title">Week</h2>
          <span className={styles["state"]}>
            {shortDate(review.days[0]?.date ?? tide.today)} to {shortDate(tide.today)}, most focus
            on {weekday(review.best.date)}
          </span>
        </header>
        <table className={styles["table"]}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
              <th scope="col" className={styles["barHead"]}>
                Share of plan
              </th>
            </tr>
          </thead>
          <tbody>
            {review.days.map((day, index) => (
              <tr key={day.key} data-today={day.isToday || undefined}>
                <th scope="row">
                  {weekday(day.date)}
                  <span>{day.isToday ? "Today, so far" : shortDate(day.date)}</span>
                </th>
                <td>{hoursMinutes(day.planned)}</td>
                <td>{hoursMinutes(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
                <td className={styles["barCell"]}>
                  <span className={styles["percent"]}>{Math.round(day.share * 100)}%</span>
                  <span
                    className={styles["bar"]}
                    data-running={(day.isToday && tide.running) || undefined}
                    style={
                      {
                        "--planned": day.planned / longest,
                        "--focused": day.focused / longest,
                        "--row": index,
                      } as CSSProperties
                    }
                  >
                    <span aria-hidden="true" />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{hoursMinutes(review.planned)}</td>
              <td>{hoursMinutes(review.focused)}</td>
              <td>
                {review.done}/{review.total}
              </td>
              <td className={styles["barCell"]}>
                {Math.round((review.focused / Math.max(1, review.planned)) * 100)}%
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <header className={styles["head"]}>
          <h2 id="where-title">Where the focus went</h2>
        </header>
        <ul className={styles["where"]}>
          {review.categories.map(({ id, name, focused }) => (
            <li key={id} style={{ "--part": focused / top } as CSSProperties} data-category={id}>
              <Square category={id} />
              <span>{name}</span>
              <span className={styles["mono"]}>{hoursMinutes(focused)}</span>
              <span className={styles["part"]} aria-hidden="true" />
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

const Today = ({ tide }: { readonly tide: Tide }) => (
  <dl className={styles["totals"]}>
    <div>
      <dt>Planned</dt>
      <dd>{hoursMinutes(tide.plannedToday)}</dd>
    </div>
    <div>
      <dt>Focused</dt>
      <dd>{hoursMinutes(tide.focusedToday)}</dd>
    </div>
    <div>
      <dt>Done</dt>
      <dd>
        {tide.tasks.filter((task) => task.done).length}/{tide.tasks.length}
      </dd>
    </div>
  </dl>
)

const NARROW_TABS = [
  { value: "inbox", label: "Inbox", icon: IconInbox },
  { value: "day", label: "Day", icon: IconClock },
  { value: "focus", label: "Focus", icon: IconTarget },
  { value: "week", label: "Week", icon: IconCalendarWeek },
] as const

const Page = () => {
  const tide = useTide()
  const narrow = useMedia("(max-width: 56.1875em)")
  const [view, setView] = useState<View>("day")
  const inbox = useRef<HTMLElement>(null)
  const day = useRef<HTMLDivElement>(null)
  const lane = useRef<HTMLDivElement>(null)
  const focus = useRef<HTMLElement>(null)

  const drag = useTaskDrag(
    tide,
    { day, waiting: inbox, focus },
    {
      startAt: ({ y, offsetY, fromDay }) => {
        const box = lane.current?.getBoundingClientRect()
        if (!box) return tide.dayStart
        const top = y - (fromDay ? offsetY : 10) - box.top
        return tide.dayStart + (top / box.height) * (tide.dayEnd - tide.dayStart)
      },
      onStart: () => setView("day"),
    },
  )
  const place = (id: string) => {
    setView("day")
    tide.beginPlacement(id)
  }
  // Placing from a menu needs the day in view as well.
  if (tide.placement !== null && view !== "day" && narrow) setView("day")

  const dragged = tide.byId(drag.draggedId)
  const inboxColumn = <Inbox tide={tide} drag={drag} zone={inbox} onPlace={place} />
  const dayColumn = <Day tide={tide} drag={drag} zone={day} lane={lane} />
  const focusColumn = <Focus tide={tide} drag={drag} zone={focus} />
  const date = (
    <h1 className={styles["date"]}>
      {weekday(tide.today)} {tide.today.getDate()} <span>{month(tide.today)}</span>
    </h1>
  )

  return (
    <>
      {narrow ? (
        <Tabs.Root
          className={styles["page"]}
          value={view}
          onValueChange={(value: View) => setView(value)}
        >
          <header className={styles["top"]}>
            {date}
            <Today tide={tide} />
          </header>
          <main className={styles["single"]}>
            <Tabs.Panel value="inbox" keepMounted className={styles["pane"]}>
              {inboxColumn}
            </Tabs.Panel>
            <Tabs.Panel value="day" keepMounted className={styles["pane"]}>
              {dayColumn}
            </Tabs.Panel>
            <Tabs.Panel value="focus" keepMounted className={styles["pane"]}>
              {focusColumn}
            </Tabs.Panel>
            <Tabs.Panel value="week" className={styles["pane"]}>
              <Week tide={tide} />
            </Tabs.Panel>
            {tide.timed !== null && view !== "focus" ? (
              <div className={styles["strip"]}>
                <span className={styles["name"]}>{tide.timed.title}</span>
                <span className={styles["mono"]}>
                  {remainingReading(tide.remainingOf(tide.timed))}
                </span>
                <Button
                  className={styles["primary"]}
                  onClick={() => (tide.running ? tide.pause() : tide.start(tide.timed?.id ?? ""))}
                >
                  {tide.running ? "Pause" : "Resume"}
                </Button>
              </div>
            ) : null}
            <Tabs.List className={styles["tabs"]} aria-label="Parts of the day">
              {NARROW_TABS.map(({ value, label, icon: Icon }) => (
                <Tabs.Tab key={value} value={value} className={styles["tab"]}>
                  <Icon size={20} aria-hidden="true" />
                  {label}
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </main>
        </Tabs.Root>
      ) : (
        <Tabs.Root
          className={styles["page"]}
          value={view === "week" ? "week" : "day"}
          onValueChange={(value: View) => setView(value)}
        >
          <header className={styles["top"]}>
            {date}
            <Today tide={tide} />
            <div className={styles["switch"]}>
              <span className={styles["brand"]}>Tide</span>
              <Tabs.List className={styles["views"]} aria-label="View">
                <Tabs.Tab value="day" className={styles["view"]}>
                  Day
                </Tabs.Tab>
                <Tabs.Tab value="week" className={styles["view"]}>
                  Week
                </Tabs.Tab>
              </Tabs.List>
            </div>
          </header>
          <main className={styles["single"]}>
            <Tabs.Panel value="day" keepMounted className={styles["columns"]}>
              {inboxColumn}
              {dayColumn}
              {focusColumn}
            </Tabs.Panel>
            <Tabs.Panel value="week" className={styles["pane"]}>
              <Week tide={tide} />
            </Tabs.Panel>
          </main>
        </Tabs.Root>
      )}
      {dragged === null ? null : (
        <div ref={drag.attachGhost} className={styles["ghost"]} aria-hidden="true">
          <Square category={dragged.category} />
          <span className={styles["name"]}>{dragged.title}</span>
          <span className={styles["time"]}>{length(dragged.minutes)}</span>
        </div>
      )}
      <TaskDialog tide={tide} mark={(category) => <Square category={category} />} />
      <Notices tide={tide} />
    </>
  )
}

/** Vision 1, Grid: the day as a page set in the Swiss manner. */
export const Grid = () => (
  <Stage className={styles["root"] ?? ""} name="Tide, Grid">
    <Page />
  </Stage>
)
