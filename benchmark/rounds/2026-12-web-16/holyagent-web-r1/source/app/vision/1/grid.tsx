"use client"

import { Button } from "@base-ui/react/button"
import {
  IconArrowBarToRight,
  IconCalendarWeek,
  IconCheck,
  IconClockPlay,
  IconInbox,
  IconListDetails,
  IconPlus,
  type TablerIcon,
} from "@tabler/icons-react"
import { type ComponentProps, type CSSProperties, useEffect, useRef, useState } from "react"

import { FocusControls, focusTaskOf, type TaskAction, taskActions } from "../../tide/actions"
import { type Clock, useClock } from "../../tide/clock"
import {
  CATEGORY_LABEL,
  type CategoryId,
  DAY_END,
  DAY_START,
  HOURS,
  pastWeek,
  type PlacedTask,
  type Task,
  weekTotals,
} from "../../tide/data"
import {
  type Drag,
  motionIsReduced,
  type Placement,
  useDrag,
  usePlacement,
} from "../../tide/placement"
import { type Planner, usePlanner } from "../../tide/planner"
import { TaskButton } from "../../tide/task-button"
import {
  agenda,
  clockSpan,
  clockTime,
  dayTotals,
  isPlaced,
  length,
  progress,
  timeLeft,
} from "../../tide/time"
import { PlaceBar, Spoken, Stage, TaskDialog, useEditor, withBones } from "../../tide/ui"

import styles from "./grid.module.css"

const looks = withBones(styles)
/** What each task's button shares: the vision's looks and its word for a task without a time. */
const shared = { theme: looks["theme"] ?? "", looks, waiting: "In the inbox" }

/** A height on the timeline: `--hour` is how tall an hour is, and it is taller on a phone. */
const tall = (minutes: number) => `calc(var(--hour) * ${minutes / 60})`
const y = (minutes: number) => tall(minutes - DAY_START)
/** Leaves a hairline of ground between two tasks that touch. */
const blockHeight = (minutes: number) => `calc(var(--hour) * ${minutes / 60} - 1px)`
const LAST_LINE = DAY_END / 60

const mark = (category: CategoryId) => (
  <span className={styles["square"]} data-category={category} aria-hidden="true" />
)

const PANES = [
  { id: "inbox", label: "Inbox", Icon: IconInbox },
  { id: "day", label: "Day", Icon: IconListDetails },
  { id: "focus", label: "Focus", Icon: IconClockPlay },
  { id: "week", label: "Week", Icon: IconCalendarWeek },
] as const satisfies ReadonlyArray<{ id: string; label: string; Icon: TablerIcon }>

type Pane = (typeof PANES)[number]["id"]

export function Grid() {
  return (
    <Stage theme={looks["theme"] ?? ""} looks={looks}>
      {() => <Day />}
    </Stage>
  )
}

function Day() {
  const clock = useClock()
  const planner = usePlanner(clock)
  const placement = usePlacement(planner, clock.now)
  const editor = useEditor()
  const [pane, setPane] = useState<Pane>("day")
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const inbox = useRef<HTMLElement>(null)

  const drag = useDrag(planner, placement, {
    anchor: "start",
    reach: 30,
    scroller,
    list: inbox,
    settle: { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    minuteAt: (point) => {
      const view = scroller.current?.getBoundingClientRect()
      const day = canvas.current?.getBoundingClientRect()
      if (view === undefined || day === undefined) return null
      if (point.x < view.left || point.x > view.right) return null
      if (point.y < view.top || point.y > view.bottom) return null
      return DAY_START + ((point.y - day.top) / day.height) * (DAY_END - DAY_START)
    },
  })

  const toNow = (behavior: ScrollBehavior) => {
    const share = (clock.now - DAY_START) / (DAY_END - DAY_START)
    scroller.current?.scrollTo({
      top: (canvas.current?.clientHeight ?? 0) * share - scroller.current.clientHeight * 0.4,
      behavior: motionIsReduced() ? "auto" : behavior,
    })
  }
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    toNow("instant")
  })

  const begin = (id: string) => {
    setPane("day")
    placement.begin(id)
  }
  const actionsOf = (task: Task) =>
    taskActions(task, planner, { begin }, editor, {
      place: "Place on the day",
      wait: "Back to the inbox",
    })
  const view = pane === "week" ? "week" : "day"
  const totals = dayTotals(planner.tasks)

  return (
    <div className={`${looks["theme"]} ${styles["page"]}`} data-pane={pane}>
      <header className={styles["header"]}>
        <h1 className={styles["date"]}>
          {clock.today.toLocaleDateString("en-GB", { weekday: "long" })} {clock.today.getDate()}
          <span>{clock.today.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span>
        </h1>
        <dl className={styles["totals"]}>
          <div>
            <dt>Planned</dt>
            <dd>{length(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{length(totals.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done} of {totals.tasks}
            </dd>
          </div>
        </dl>
        <div className={styles["tools"]}>
          <div className={styles["switch"]}>
            <Button aria-pressed={view === "day"} onClick={() => setPane("day")}>
              Day
            </Button>
            <Button aria-pressed={view === "week"} onClick={() => setPane("week")}>
              Week
            </Button>
          </div>
          <Button className={looks["button"]} onClick={editor.add}>
            <IconPlus size={16} aria-hidden="true" />
            Add task
          </Button>
        </div>
      </header>

      <main
        className={styles["main"]}
        data-view={view}
        key={view}
        // The week scrolls as a whole on a narrow screen, so the keyboard needs a way into it.
        {...(view === "week" ? { tabIndex: 0, "aria-label": "The past week" } : {})}
      >
        {view === "week" ? (
          <Week today={clock.today} />
        ) : (
          <>
            <Inbox planner={planner} drag={drag} actionsOf={actionsOf} begin={begin} list={inbox} />
            <section className={styles["day"]} aria-labelledby="day-title">
              <div className={styles["columnHead"]}>
                <h2 id="day-title">Today</h2>
                {clock.example ? (
                  <p>It is night, so this day shows {clockTime(clock.now)}</p>
                ) : null}
                <Button className={styles["textButton"]} onClick={() => toNow("smooth")}>
                  Now, <span className={styles["mono"]}>{clockTime(clock.now)}</span>
                </Button>
              </div>
              <div className={styles["scroller"]} ref={scroller}>
                <Timeline
                  canvas={canvas}
                  clock={clock}
                  planner={planner}
                  placement={placement}
                  drag={drag}
                  actionsOf={actionsOf}
                />
              </div>
              <PlaceBar placement={placement} looks={looks} />
            </section>
            <Focus planner={planner} actionsOf={actionsOf} now={clock.now} />
          </>
        )}
      </main>

      <RunningLine planner={planner} onOpen={() => setPane("focus")} />
      <nav className={styles["tabs"]} aria-label="Parts of the planner">
        {PANES.map(({ id, label, Icon }) => (
          <Button
            key={id}
            aria-current={pane === id ? "page" : undefined}
            onClick={() => setPane(id)}
          >
            <Icon size={20} aria-hidden="true" />
            {label}
          </Button>
        ))}
      </nav>

      {drag.dragged === undefined ? null : (
        <div className={styles["ghost"]} ref={drag.ghostRef} aria-hidden="true">
          {mark(drag.dragged.task.category)}
          {drag.dragged.task.title}
        </div>
      )}
      <Spoken>{planner.spoken}</Spoken>
      <TaskDialog
        editor={editor}
        planner={planner}
        theme={looks["theme"] ?? ""}
        looks={looks}
        mark={mark}
        waiting="In the inbox"
      />
    </div>
  )
}

interface PartProps {
  readonly planner: Planner
  readonly drag: Drag
  readonly actionsOf: (task: Task) => ReadonlyArray<TaskAction>
}

function Inbox({
  planner,
  drag,
  actionsOf,
  begin,
  list,
}: PartProps & {
  readonly begin: (id: string) => void
  readonly list: React.RefObject<HTMLElement | null>
}) {
  const waiting = planner.tasks.filter((task) => !isPlaced(task))
  return (
    <section
      className={styles["inbox"]}
      ref={list}
      aria-labelledby="inbox-title"
      data-over={drag.dragged !== undefined && drag.dragged.task.start !== null ? "" : undefined}
    >
      <div className={styles["columnHead"]}>
        <h2 id="inbox-title" tabIndex={-1} data-list="">
          Inbox
        </h2>
        <p>{length(waiting.reduce((total, task) => total + task.minutes, 0))} waiting</p>
      </div>
      {waiting.length === 0 ? (
        <p className={styles["empty"]}>
          Everything has a place on the day. Add a task, or drag one back here.
        </p>
      ) : (
        <ul className={styles["rows"]} data-list="">
          {waiting.map((task) => (
            <li
              key={task.id}
              data-slot-of={task.id}
              data-lifted={drag.dragged?.task.id === task.id ? "" : undefined}
            >
              <TaskButton
                {...shared}
                task={task}
                actions={actionsOf(task)}
                onChoose={() => planner.select(task.id)}
                className={styles["row"]}
                data-done={task.done ? "" : undefined}
                onPointerDown={(event) => drag.begin(event, task)}
              >
                {mark(task.category)}
                <span className={styles["rowTitle"]}>{task.title}</span>
                <span className={styles["rowText"]}>
                  {CATEGORY_LABEL[task.category]}, {length(task.minutes)}
                  {task.done ? ", done" : ""}
                </span>
              </TaskButton>
              <Button
                className={looks["iconButton"]}
                aria-label={`Place ${task.title} on the day`}
                title="Place on the day"
                onClick={() => begin(task.id)}
              >
                <IconArrowBarToRight size={18} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Timeline({
  canvas,
  clock,
  planner,
  placement,
  drag,
  actionsOf,
}: PartProps & {
  readonly canvas: React.RefObject<HTMLDivElement | null>
  readonly clock: Clock
  readonly placement: Placement
}) {
  const { placing } = placement
  return (
    <div className={styles["canvas"]} ref={canvas} style={{ height: y(DAY_END) }}>
      <div aria-hidden="true">
        {[...HOURS, LAST_LINE].map((hour) => (
          <div key={hour} className={styles["hour"]} style={{ top: y(hour * 60) }}>
            <span data-hidden={Math.abs(hour * 60 - clock.now) < 12 ? "" : undefined}>
              {hour}:00
            </span>
          </div>
        ))}
      </div>
      <ol className={styles["blocks"]} aria-label="Scheduled tasks">
        {agenda(planner.tasks).map((task) => (
          <Block
            key={task.id}
            task={task}
            running={planner.running && planner.timed?.id === task.id}
            lifted={drag.dragged?.task.id === task.id || placing?.task.id === task.id}
            actions={actionsOf(task)}
            onChoose={() => planner.select(task.id)}
            onPointerDown={(event) => drag.begin(event, task)}
          />
        ))}
      </ol>
      <div className={styles["now"]} style={{ top: y(clock.now) }} aria-hidden="true">
        <span>{clockTime(clock.now)}</span>
      </div>
      {placing === undefined ? null : (
        <div
          className={styles["slot"]}
          data-clash={placing.clash === undefined ? undefined : ""}
          style={{
            height: blockHeight(placing.task.minutes),
            transform: `translateY(${y(placing.start)})`,
          }}
          {...placement.sliderProps}
        >
          <span className={styles["mono"]}>{clockSpan(placing.start, placing.task.minutes)}</span>
          <span>{placing.clash === undefined ? placing.task.title : "Taken"}</span>
        </div>
      )}
    </div>
  )
}

function Block({
  task,
  running,
  lifted,
  actions,
  onChoose,
  onPointerDown,
}: {
  readonly task: PlacedTask
  readonly running: boolean
  readonly lifted: boolean
  readonly actions: ReadonlyArray<TaskAction>
  readonly onChoose: () => void
  readonly onPointerDown: ComponentProps<"button">["onPointerDown"]
}) {
  const share = progress(task)
  return (
    <li
      className={styles["place"]}
      data-slot-of={task.id}
      style={{ top: y(task.start), height: blockHeight(task.minutes) }}
    >
      <TaskButton
        {...shared}
        task={task}
        actions={actions}
        onChoose={onChoose}
        className={styles["block"]}
        data-size={task.minutes <= 15 ? "s" : task.minutes <= 30 ? "m" : "l"}
        data-done={task.done ? "" : undefined}
        data-running={running ? "" : undefined}
        data-lifted={lifted ? "" : undefined}
        onPointerDown={onPointerDown}
      >
        <span className={styles["band"]} aria-hidden="true">
          <span style={{ transform: `scaleY(${share})` }} />
        </span>
        {mark(task.category)}
        <span className={styles["blockTitle"]}>{task.title}</span>
        <span className={styles["blockText"]}>{CATEGORY_LABEL[task.category]}</span>
        <span className={styles["blockTime"]}>
          {task.done ? <IconCheck size={13} aria-label="Done, " /> : null}
          {clockTime(task.start)}
          <span>–{clockTime(task.start + task.minutes)}</span>
        </span>
      </TaskButton>
    </li>
  )
}

function Focus({
  planner,
  actionsOf,
  now,
}: {
  readonly planner: Planner
  readonly actionsOf: PartProps["actionsOf"]
  readonly now: number
}) {
  const task = focusTaskOf(planner)
  const next = agenda(planner.tasks)
    .filter((other) => !other.done && other.id !== task?.id && other.start + other.minutes > now)
    .slice(0, 4)
  const running = planner.running && planner.timed?.id === task?.id
  const done = task === undefined ? undefined : actionsOf(task).find(({ key }) => key === "done")
  return (
    <section className={styles["focus"]} aria-labelledby="focus-title">
      <div className={styles["columnHead"]}>
        <h2 id="focus-title">Focus</h2>
        <p>{running ? "Running" : planner.timed === undefined ? "Ready" : "Paused"}</p>
      </div>
      {task === undefined ? (
        <p className={styles["empty"]}>Choose a task on the day or in the inbox to focus on it.</p>
      ) : (
        <div className={styles["focusBody"]} data-running={running ? "" : undefined}>
          <p className={styles["focusTask"]}>
            {task.title}
            <span>
              {task.start === null ? (
                "In the inbox"
              ) : (
                <span className={styles["mono"]}>{clockSpan(task.start, task.minutes)}</span>
              )}
            </span>
          </p>
          <p
            className={styles["numerals"]}
            data-long={timeLeft(task).text.length > 5 ? "" : undefined}
          >
            {timeLeft(task).text}
          </p>
          <p className={styles["numeralsText"]}>
            {timeLeft(task).over ? "over the plan of" : "left of"} {length(task.minutes)}
          </p>
          <div className={styles["bar"]} aria-hidden="true">
            <span style={{ transform: `scaleX(${progress(task)})` }} />
          </div>
          <FocusControls planner={planner} task={task} looks={looks} />
          {done === undefined ? null : (
            <Button className={styles["textButton"]} onClick={done.run}>
              <done.Icon size={16} aria-hidden="true" />
              {task.done ? "Mark as not done" : "Mark as done"}
            </Button>
          )}
        </div>
      )}
      {next.length === 0 ? null : (
        <div className={styles["next"]}>
          <h3>Later today</h3>
          <ol>
            {next.map((other) => (
              <li key={other.id}>
                <span className={styles["mono"]}>{clockTime(other.start)}</span>
                {other.title}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  )
}

/** Keeps the running timer in view where the focus panel is not. */
function RunningLine({
  planner,
  onOpen,
}: {
  readonly planner: Planner
  readonly onOpen: () => void
}) {
  const task = planner.timed
  if (task === undefined) return null
  return (
    <Button className={styles["running"]} onClick={onOpen}>
      <span>{task.title}</span>
      <span className={styles["mono"]}>{timeLeft(task).text}</span>
      <span>{planner.running ? "running" : "paused"}</span>
    </Button>
  )
}

function Week({ today }: { readonly today: Date }) {
  const week = pastWeek(today)
  const totals = weekTotals(week)
  const most = Math.max(...week.map((day) => day.planned))
  const best = totals.byCategory[0]?.focused ?? 1
  return (
    <>
      <section className={styles["week"]} aria-labelledby="week-title">
        <div className={styles["columnHead"]}>
          <h2 id="week-title">The past week</h2>
          <p>
            {length(totals.focused)} focused, {Math.round((totals.focused / totals.planned) * 100)}%
            of the plan
          </p>
        </div>
        <table className={styles["table"]}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col" className={styles["barCell"]}>
                <span className={styles["key"]}>
                  <i data-kind="focused" aria-hidden="true" />
                  Focused
                </span>
                <span className={styles["key"]}>
                  <i aria-hidden="true" />
                  Planned
                </span>
              </th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.map((day, index) => (
              <tr key={day.key} style={{ "--row": index } as CSSProperties}>
                <th scope="row">
                  {day.weekday}
                  <span>{day.date}</span>
                </th>
                <td>{length(day.planned)}</td>
                <td>{length(day.focused)}</td>
                <td className={styles["barCell"]}>
                  <span className="spoken">
                    {Math.round((day.focused / day.planned) * 100)}% of the plan
                  </span>
                  <div className={styles["weekBar"]} aria-hidden="true">
                    <span style={{ width: `${(day.planned / most) * 100}%` }} />
                    <span data-kind="focused" style={{ width: `${(day.focused / most) * 100}%` }} />
                  </div>
                </td>
                <td>
                  {day.done} of {day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{length(totals.planned)}</td>
              <td>{length(totals.focused)}</td>
              <td className={styles["barCell"]}>
                {Math.round((totals.focused / totals.planned) * 100)}% of the plan
              </td>
              <td>
                {totals.done} of {totals.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
      <section className={styles["where"]} aria-labelledby="where-title">
        <div className={styles["columnHead"]}>
          <h2 id="where-title">Where the focus went</h2>
        </div>
        <ul>
          {totals.byCategory.map(({ category, focused }, index) => (
            <li key={category} style={{ "--row": index } as CSSProperties}>
              {mark(category)}
              <span>{CATEGORY_LABEL[category]}</span>
              <span>{length(focused)}</span>
              <span className={styles["whereBar"]} aria-hidden="true">
                <span data-category={category} style={{ width: `${(focused / best) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
