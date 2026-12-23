"use client"

import { Button } from "@base-ui/react/button"
import { Menu } from "@base-ui/react/menu"
import { IconCheck, IconDots, IconPlus } from "@tabler/icons-react"
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react"

import { actionsFor } from "../../tide/actions"
import { type Carrying, useCarry } from "../../tide/carry"
import { type Category, CATEGORY_NAME, type Task, TODAY } from "../../tide/data"
import { type Editing, FastClock, NoticeLine, PlacementBar, TaskDialog } from "../../tide/parts"
import {
  blankDraft,
  focusByCategory,
  progressOf,
  secondsLeft,
  type Tide,
  totalsOf,
  useTide,
} from "../../tide/planner"
import {
  clockText,
  DAY_END,
  DAY_START,
  figureText,
  HOURS,
  lengthText,
  spanText,
  timerText,
} from "../../tide/time"

import styles from "./grid.module.css"

const theme = styles["theme"] ?? ""

/** The height of an hour of the timeline in pixels; a quarter is one line of the baseline grid. */
const HOUR = 80

const topOf = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR

const VIEWS = [
  { id: "inbox", name: "Inbox" },
  { id: "day", name: "Day" },
  { id: "focus", name: "Focus" },
  { id: "week", name: "Week" },
] as const

type View = (typeof VIEWS)[number]["id"]

function Square({ category }: { readonly category: Category }) {
  return <span className={styles["square"]} data-category={category} aria-hidden="true" />
}

interface TaskProps {
  readonly task: Task
  readonly tide: Tide
  readonly carrying: Carrying
  readonly edit: (editing: Editing) => void
}

/** The menu at the end of a task's line, with everything that can be done to it. */
function TaskMenu({ task, ...context }: TaskProps) {
  const actions = actionsFor(task, {
    ...context,
    placeName: "Place on the day",
    shelveName: "Back to inbox",
  })
  return (
    <Menu.Root>
      <Menu.Trigger className={styles["dots"]} aria-label={`Actions for ${task.title}`}>
        <IconDots size={18} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal className={theme}>
        <Menu.Positioner className={styles["menuPositioner"]} align="end" sideOffset={2}>
          <Menu.Popup className={styles["menu"]}>
            {actions
              .filter(({ disabled }) => !disabled)
              .map(({ key, label, run }) => (
                <Menu.Item key={key} className={styles["menuItem"]} onClick={run}>
                  {label}
                </Menu.Item>
              ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function InboxRow({ task, ...context }: TaskProps) {
  const { tide, carrying } = context
  return (
    <li
      className={styles["row"]}
      data-lands={task.id}
      data-held={carrying.carry?.task.id === task.id || undefined}
      data-selected={tide.selected === task.id || undefined}
    >
      <button
        type="button"
        data-task={task.id}
        className={styles["rowButton"]}
        aria-pressed={tide.selected === task.id}
        onPointerDown={(event) => carrying.press(event, task)}
        onClick={() => tide.select(task.id)}
      >
        <Square category={task.category} />
        <span className={styles["rowTitle"]} data-done={task.done || undefined}>
          {task.title}
        </span>
        <span className={styles["rowMeta"]}>
          {CATEGORY_NAME[task.category]}, {lengthText(task.duration)}
          {task.done ? ", done" : ""}
        </span>
      </button>
      <TaskMenu task={task} {...context} />
    </li>
  )
}

function Block({ task, ...context }: TaskProps) {
  const { tide, carrying } = context
  const start = task.start ?? 0
  const running = tide.running && tide.focus?.id === task.id
  return (
    <li
      className={styles["block"]}
      style={{ top: topOf(start), height: (task.duration / 60) * HOUR }}
      data-lands={task.id}
      data-short={task.duration < 45 || undefined}
      data-held={carrying.carry?.task.id === task.id || undefined}
      data-selected={tide.selected === task.id || undefined}
      data-running={running || undefined}
      data-done={task.done || undefined}
    >
      <span className={styles["band"]} aria-hidden="true">
        <span style={{ height: `${progressOf(task) * 100}%` }} />
      </span>
      <button
        type="button"
        data-task={task.id}
        className={styles["blockButton"]}
        aria-pressed={tide.selected === task.id}
        onPointerDown={(event) => carrying.press(event, task)}
        onClick={() => tide.select(task.id)}
      >
        <Square category={task.category} />
        <span className={styles["blockTitle"]}>{task.title}</span>
        {task.done ? <IconCheck size={16} aria-label="Done" /> : null}
        <span className={styles["blockTime"]}>{spanText(start, task.duration)}</span>
        <span className={styles["blockMeta"]}>{CATEGORY_NAME[task.category]}</span>
      </button>
      <TaskMenu task={task} {...context} />
    </li>
  )
}

/** The timer and its controls, for the running task or else the selected one. */
function FocusPanel({ tide, carrying, edit }: Omit<TaskProps, "task">) {
  const { subject, running, open } = tide
  const next = tide.scheduled.find(
    (task) => !task.done && task.id !== subject?.id && (task.start ?? 0) >= tide.now,
  )
  if (subject === null)
    return (
      <div className={styles["focusBody"]}>
        <p className={styles["timer"]} aria-hidden="true">
          00:00
        </p>
        <p className={styles["focusTitle"]}>No task selected</p>
        <p className={styles["quiet"]}>Select a task in the inbox or on the day to time it.</p>
      </div>
    )
  const left = secondsLeft(subject)
  return (
    <div className={styles["focusBody"]} data-running={running || undefined}>
      <p className={styles["timer"]} role="timer" aria-label={`Time left on ${subject.title}`}>
        {timerText(left)}
      </p>
      <div className={styles["bar"]} aria-hidden="true">
        <span style={{ width: `${progressOf(subject) * 100}%` }} />
      </div>
      <h3 className={styles["focusTitle"]}>{subject.title}</h3>
      <p className={styles["quiet"]}>
        {running ? "In focus" : open ? "Paused" : subject.done ? "Done" : "Not started"}
      </p>
      <div className={styles["focusButtons"]}>
        {left === 0 && !subject.done ? (
          <Button className={styles["primary"]} onClick={tide.extend}>
            Add 15 min
          </Button>
        ) : (
          <Button
            className={styles["primary"]}
            focusableWhenDisabled
            disabled={subject.done}
            onClick={() => (running ? tide.pause() : tide.start(subject.id))}
          >
            {running ? "Pause" : open ? "Resume" : "Start focus"}
          </Button>
        )}
        <Button
          className={styles["secondary"]}
          focusableWhenDisabled
          disabled={!open}
          onClick={tide.stop}
        >
          Stop
        </Button>
        <Button className={styles["secondary"]} onClick={() => tide.toggleDone(subject.id)}>
          {subject.done ? "Reopen" : "Done"}
        </Button>
      </div>
      <dl className={styles["facts"]}>
        <div>
          <dt>Planned</dt>
          <dd>
            {subject.start === null ? "In the inbox" : spanText(subject.start, subject.duration)}
          </dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>
            {Math.floor(subject.focused / 60)} of {subject.duration} min
          </dd>
        </div>
        <div>
          <dt>Next</dt>
          <dd>
            {next === undefined ? "Nothing more" : `${clockText(next.start ?? 0)} ${next.title}`}
          </dd>
        </div>
      </dl>
      <div className={styles["focusLinks"]}>
        <Button
          className={styles["textButton"]}
          onClick={() => {
            const action = actionsFor(subject, {
              tide,
              carrying,
              edit,
              placeName: "Place",
              shelveName: "",
            }).find(({ key }) => key === "place")
            action?.run()
          }}
        >
          {subject.start === null ? "Place on the day" : "Move"}
        </Button>
        <Button
          className={styles["textButton"]}
          onClick={() =>
            actionsFor(subject, { tide, carrying, edit, placeName: "", shelveName: "" })
              .find(({ key }) => key === "edit")
              ?.run()
          }
        >
          Edit
        </Button>
      </div>
    </div>
  )
}

/** The week as a table, a bar in each row, and where the focus went by category. */
function Week({ tide }: { readonly tide: Tide }) {
  const days = tide.week.map((day) => ({ ...day, totals: totalsOf(day.tasks) }))
  const all = totalsOf(tide.week.flatMap((day) => day.tasks))
  const longest = Math.max(...days.map((day) => day.totals.planned))
  const categories = focusByCategory(tide.week)
  return (
    <section
      aria-label="The week"
      className={styles["week"]}
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling region has to take focus to scroll by keys
      tabIndex={0}
    >
      <section aria-labelledby="week-title" className={styles["weekDays"]}>
        <h2 id="week-title" className={styles["columnTitle"]}>
          Last seven days
        </h2>
        <table className={styles["table"]}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={styles["wide"]}>
                Focused of planned
              </th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {days.map(({ id, name, short, date, totals }, index) => (
              <tr key={id} data-today={id === "today" || undefined}>
                <th scope="row">
                  <span className={styles["long"]}>{name}</span>
                  <span className={styles["short"]} aria-hidden="true">
                    {short}
                  </span>{" "}
                  <span className={styles["quiet"]}>{date}</span>
                </th>
                <td className={styles["wide"]}>
                  <span className="visually-hidden">
                    {Math.round((totals.focused / totals.planned) * 100)}%
                  </span>
                  <span
                    className={styles["weekBar"]}
                    style={
                      {
                        "--planned": totals.planned / longest,
                        "--focused": totals.focused / longest,
                        "--order": index,
                      } as CSSProperties
                    }
                  >
                    <span />
                    <span />
                  </span>
                </td>
                <td>{figureText(totals.planned)}</td>
                <td>{figureText(totals.focused)}</td>
                <td>
                  {totals.done} of {totals.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className={styles["wide"]}>
                {Math.round((all.focused / all.planned) * 100)}% of the plan focused
              </td>
              <td>{figureText(all.planned)}</td>
              <td>{figureText(all.focused)}</td>
              <td>
                {all.done} of {all.count}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section aria-labelledby="where-title">
        <h2 id="where-title" className={styles["columnTitle"]}>
          Where the focus went
        </h2>
        <ul className={styles["where"]}>
          {categories.map(({ category, minutes }) => (
            <li key={category}>
              <Square category={category} />
              <span>{CATEGORY_NAME[category]}</span>
              <span className={styles["quiet"]}>{Math.round((minutes / all.focused) * 100)}%</span>
              <span className={styles["figure"]}>{figureText(minutes)}</span>
            </li>
          ))}
        </ul>
      </section>
    </section>
  )
}

/** Vision 1, Grid: the day as a page set in the Swiss manner. */
export function Grid() {
  const tide = useTide()
  const [view, setView] = useState<View>("day")
  const [editing, setEditing] = useState<Editing | null>(null)
  const scroller = useRef<HTMLElement>(null)
  const lane = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const carrying = useCarry({
    tasks: tide.tasks,
    clock: tide.clock,
    match: "near",
    hold: "middle",
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const track = lane.current?.getBoundingClientRect()
      if (!box || !track || x < box.left || x > box.right || y < box.top || y > box.bottom)
        return null
      return DAY_START + ((y - track.top) / HOUR) * 60
    },
    waitingRef: inbox,
    scrollerRef: scroller,
    place: tide.place,
    shelve: tide.shelve,
    onLift: () => setView("day"),
    landing: { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" },
  })
  const { carry } = carrying

  const scrollTo = (minutes: number, behavior: ScrollBehavior) => {
    const element = scroller.current
    element?.scrollTo({ top: topOf(minutes) - element.clientHeight * 0.3, behavior })
  }

  useLayoutEffect(() => {
    const element = scroller.current
    element?.scrollTo({
      top: topOf(tide.now) - element.clientHeight * 0.3,
      behavior: "instant",
    })
    // Only on opening: afterwards the reader scrolls, or asks for the present with Now.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  // Keeps the slot of a task placed by keys in sight.
  const placed = carry?.by === "keys" ? carry.spot?.start : undefined
  useLayoutEffect(() => {
    const element = scroller.current
    if (placed === undefined || element === null) return
    const top = topOf(placed)
    if (top < element.scrollTop + 20 || top > element.scrollTop + element.clientHeight - 160)
      element.scrollTo({ top: top - element.clientHeight * 0.3, behavior: "instant" })
  }, [placed])

  const context = { tide, carrying, edit: setEditing }
  const inWeek = view === "week"

  return (
    <div className={`${theme} ${styles["page"]}`} data-view={view}>
      <header className={styles["header"]}>
        <h1 className={styles["date"]}>
          {inWeek ? "12 to 18" : `${TODAY.weekday} ${TODAY.date}`}
          <span>
            {TODAY.month} {TODAY.year}
          </span>
        </h1>
        <div className={styles["headerControls"]}>
          <nav aria-label="Day or week" className={styles["switch"]}>
            <button
              type="button"
              aria-current={inWeek ? undefined : "page"}
              onClick={() => setView("day")}
            >
              Day
            </button>
            <button
              type="button"
              aria-current={inWeek ? "page" : undefined}
              onClick={() => setView("week")}
            >
              Week
            </button>
          </nav>
          <Button
            className={styles["add"]}
            onClick={() => setEditing({ task: null, draft: blankDraft() })}
          >
            <IconPlus size={18} aria-hidden="true" />
            Add task
          </Button>
        </div>
      </header>

      <main className={styles["main"]}>
        <div className={styles["columns"]} hidden={inWeek}>
          <section
            ref={inbox}
            aria-labelledby="inbox-title"
            className={styles["inbox"]}
            data-over={carry?.overWaiting || undefined}
          >
            <div className={styles["columnHead"]}>
              <h2 id="inbox-title" className={styles["columnTitle"]}>
                Inbox
              </h2>
              <span className={styles["quiet"]}>
                {lengthText(tide.waiting.reduce((sum, task) => sum + task.duration, 0))}
              </span>
            </div>
            <ul className={styles["rows"]}>
              {tide.waiting.map((task) => (
                <InboxRow key={task.id} task={task} {...context} />
              ))}
            </ul>
            {tide.waiting.length === 0 ? (
              <p className={styles["quiet"]}>
                Everything has a time. Add a task, or drag one here to take it off the day.
              </p>
            ) : null}
          </section>

          <section aria-labelledby="day-title" className={styles["day"]}>
            <div className={styles["columnHead"]}>
              <h2 id="day-title" className={styles["columnTitle"]}>
                Day
              </h2>
              <span className={styles["quiet"]}>
                {lengthText(tide.totals.focused)} focused of {lengthText(tide.totals.planned)}
              </span>
              <Button className={styles["textButton"]} onClick={() => scrollTo(tide.now, "smooth")}>
                Now
              </Button>
            </div>
            <section
              ref={scroller}
              className={styles["scroller"]}
              aria-label="Timeline of the day"
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling region has to take focus to scroll by keys
              tabIndex={0}
            >
              <div ref={lane} className={styles["lane"]} style={{ height: topOf(DAY_END) + 1 }}>
                {[...HOURS, DAY_END / 60].map((hour) => (
                  <div
                    key={hour}
                    className={styles["hour"]}
                    style={{ top: topOf(hour * 60) }}
                    aria-hidden="true"
                  >
                    <span>{clockText(hour * 60)}</span>
                  </div>
                ))}
                <ol className={styles["blocks"]}>
                  {tide.scheduled.map((task) => (
                    <Block key={task.id} task={task} {...context} />
                  ))}
                </ol>
                {carry?.spot ? (
                  <div
                    className={styles["slot"]}
                    data-fits={carry.spot.fits || undefined}
                    style={{
                      top: topOf(carry.spot.start),
                      height: (carry.task.duration / 60) * HOUR,
                    }}
                    aria-hidden="true"
                  >
                    {carry.spot.clash === null
                      ? spanText(carry.spot.start, carry.task.duration)
                      : `No room here: ${carry.spot.clash.title}`}
                  </div>
                ) : null}
                <div
                  className={styles["now"]}
                  data-running={tide.running || undefined}
                  style={{ top: topOf(tide.now) }}
                  aria-hidden="true"
                >
                  <span>{clockText(tide.now)}</span>
                </div>
              </div>
            </section>
            <PlacementBar carrying={carrying} styles={styles} />
          </section>

          <section aria-labelledby="focus-title" className={styles["focus"]}>
            <div className={styles["columnHead"]}>
              <h2 id="focus-title" className={styles["columnTitle"]}>
                Focus
              </h2>
              <span className={styles["quiet"]}>
                {tide.totals.done} of {tide.totals.count} done
              </span>
            </div>
            <FocusPanel {...context} />
          </section>
        </div>
        {inWeek ? <Week tide={tide} /> : null}
      </main>

      <footer className={styles["footer"]}>
        <NoticeLine
          tide={tide}
          className={styles["notice"]}
          buttonClassName={styles["textButton"]}
          idle={<span>Drag a task from the inbox to give it a time.</span>}
        />
        <FastClock tide={tide} styles={styles} />
      </footer>

      <nav aria-label="Views" className={styles["tabs"]}>
        {VIEWS.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            {name}
          </button>
        ))}
      </nav>

      {carry?.by === "pointer" ? (
        <div
          ref={carrying.ghostRef}
          className={styles["ghost"]}
          style={{ width: Math.min(carry.size.width, 320) }}
          aria-hidden="true"
        >
          <Square category={carry.task.category} />
          <span>{carry.task.title}</span>
        </div>
      ) : null}

      <TaskDialog
        editing={editing}
        tide={tide}
        mark={(category) => <Square category={category} />}
        styles={styles}
        theme={theme}
        waitingName="Not yet, keep in inbox"
        onClose={() => setEditing(null)}
      />
    </div>
  )
}
