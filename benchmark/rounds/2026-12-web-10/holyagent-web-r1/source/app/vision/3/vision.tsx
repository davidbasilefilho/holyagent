"use client"

import { Button } from "@base-ui/react/button"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconCalendarPlus,
  IconCheck,
  IconCircleDashed,
  IconGripVertical,
  IconMoonStars,
  IconPlus,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type RefObject, useRef, useState } from "react"

import {
  BEST_DAY,
  categoryName,
  clock,
  DAY_END,
  DAY_MINUTES,
  DAY_START,
  endOf,
  HARDEST_DAY,
  HOURS,
  isScheduled,
  leftOf,
  length,
  type PastDay,
  percent,
  type ScheduledTask,
  shareOf,
  span,
  timer,
  TODAY,
  WEEK,
  WEEK_NAME,
  WEEK_TOTALS,
} from "../../../lib/tide/model"
import {
  CategoryIcon,
  Digits,
  FastClock,
  FocusControls,
  Hidden,
  IconButton,
  RunningElsewhere,
  type Styles,
  TextButton,
  Tide,
  useFocusTask,
  useTaskActions,
  useTide,
} from "../../../lib/tide/ui"
import { clashText, usePlanner } from "../../../lib/tide/use-planner"
import { useView } from "../../../lib/tide/use-view"

import sheet from "./vision.module.css"

const face = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  variable: "--face",
  weight: "100 900",
})

const styles: Styles = { ...sheet, theme: `${sheet["theme"]} ${face.variable}` }

/* The ring, in the units of its drawing. The night, midnight to six, is a short gap in it. */

const SIZE = 640
const CENTRE = SIZE / 2
/** How much of the drawing shows: the ring and its hours, without the empty rim. */
const VIEW = 606
const RING = 232
const TURN = 340

const angleOf = (minutes: number) => ((minutes - DAY_START) / DAY_MINUTES) * TURN

const polar = (radius: number, angle: number) => {
  const turn = ((angle - 90) * Math.PI) / 180
  const round = (value: number) => Math.round(value * 100) / 100
  return {
    x: round(CENTRE + radius * Math.cos(turn)),
    y: round(CENTRE + radius * Math.sin(turn)),
  }
}

const arc = (radius: number, from: number, to: number, sweep: 0 | 1 = 1) => {
  const a = polar(radius, sweep === 1 ? from : to)
  const b = polar(radius, sweep === 1 ? to : from)
  return `M${a.x} ${a.y} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} ${sweep} ${b.x} ${b.y}`
}

/** The outline of a stretch of the ring. */
const stretch = (from: number, to: number, half: number) =>
  `${arc(RING + half, from, to)} L${arc(RING - half, from, to, 0).slice(1)} Z`

const middleOf = (item: { readonly start: number; readonly minutes: number }) =>
  angleOf(item.start + item.minutes / 2)

const FULL_RING = arc(RING, 0, TURN)

function Arc({ task, number }: { readonly task: ScheduledTask; readonly number: number }) {
  const { planner } = useTide()
  const from = angleOf(task.start) + 0.4
  const to = angleOf(endOf(task)) - 0.4
  const at = polar(RING, (from + to) / 2)
  const path = arc(RING, from, to)
  const hand = {
    ...planner.dragProps(task),
    onClick: () => planner.select(task.id),
  }
  return (
    <g
      className={styles.arc}
      data-category={task.category}
      data-selected={planner.selectedId === task.id}
      data-done={task.done}
      {...hand}
    >
      <path className={styles.reach} d={path} />
      <path className={styles.arcPlan} d={path} pathLength={1} />
      <path
        className={styles.arcFocused}
        d={path}
        pathLength={1}
        style={{ strokeDashoffset: 1 - shareOf(task) }}
      />
      <g transform={`translate(${at.x} ${at.y})`}>
        <circle r={12} />
        <text className={styles.upright}>{number}</text>
      </g>
    </g>
  )
}

/** The day as a ring. It repeats the agenda for the eye and the pointer, so it is not read out. */
function Ring({
  face: dial,
  turn,
}: {
  readonly face: RefObject<SVGSVGElement | null>
  readonly turn: number
}) {
  const { planner } = useTide()
  const { minute, preview, sessions, focus, paused, fast } = planner
  const running = focus !== null && !paused
  const slot =
    preview === null
      ? null
      : { from: angleOf(preview.start), to: angleOf(preview.start + preview.minutes) }
  return (
    <svg
      ref={dial}
      className={styles.dial}
      viewBox={`${CENTRE - VIEW / 2} ${CENTRE - VIEW / 2} ${VIEW} ${VIEW}`}
      aria-hidden="true"
      style={{ "--turn": `${turn}deg` } as Record<string, string>}
    >
      <g className={styles.wheel}>
        <path className={styles.rim} d={FULL_RING} />
        {[...HOURS, DAY_END / 60].map((hour) => {
          const angle = angleOf(hour * 60)
          const from = polar(RING - 38, angle)
          const to = polar(RING - 31, angle)
          const label = polar(RING + 56, angle)
          return (
            <g key={hour}>
              <line className={styles.tick} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
              {hour % 2 === 0 ? (
                <g transform={`translate(${label.x} ${label.y})`}>
                  <text className={`${styles.hour} ${styles.upright}`}>{hour % 24}</text>
                </g>
              ) : null}
            </g>
          )
        })}
        {sessions.map(({ from, to }, index) => (
          <path
            key={from}
            className={styles.trace}
            data-running={running && index === sessions.length - 1}
            d={arc(
              RING - 44,
              angleOf(from / 60),
              Math.max(angleOf(to / 60), angleOf(from / 60) + 0.1),
            )}
          />
        ))}
        {planner.scheduled.map((task, index) => (
          <Arc key={task.id} task={task} number={index + 1} />
        ))}
        {slot === null ? null : (
          <path
            className={styles.slot}
            data-clash={preview?.clash !== undefined}
            d={stretch(slot.from, slot.to, 27)}
          />
        )}
        <g
          className={styles.hand}
          data-running={running}
          data-fast={fast}
          style={{ transform: `rotate(${angleOf(minute)}deg)` }}
        >
          <line
            className={styles.sweep}
            x1={CENTRE}
            x2={CENTRE}
            y1={CENTRE - 172}
            y2={CENTRE - 268}
          />
          <line
            className={styles.now}
            x1={CENTRE}
            x2={CENTRE}
            y1={CENTRE - 196}
            y2={CENTRE - 268}
          />
        </g>
      </g>
    </svg>
  )
}

/** The middle of the ring: what is happening, in one large numeral and a line on each side. */
function Readout() {
  const { planner } = useTide()
  const { preview, next, minute } = planner
  const { task, state } = useFocusTask()
  if (preview !== null)
    return (
      <div className={styles.readout} data-clash={preview.clash !== undefined}>
        <p className={styles.about}>{preview.task.title}</p>
        <p className={styles.numeral}>
          <Digits text={clock(preview.start)} />
        </p>
        <p className={styles.under}>
          {preview.clash === undefined
            ? `to ${clock(preview.start + preview.minutes)}`
            : clashText(preview.clash)}
        </p>
      </div>
    )
  if (task === undefined)
    return (
      <div className={styles.readout}>
        <p className={styles.about}>Now</p>
        <p className={styles.numeral}>
          <Digits text={clock(minute)} />
        </p>
        <p className={styles.under}>
          {next === undefined ? "Nothing more today" : `${next.title} at ${clock(next.start)}`}
        </p>
      </div>
    )
  const left = timer(leftOf(task))
  return (
    <div className={styles.readout}>
      <p className={styles.about}>{task.title}</p>
      <p className={styles.numeral} role="timer" data-long={left.length > 5}>
        <Digits text={left} />
      </p>
      <p className={styles.under}>
        {state === "over" ? "Planned time used" : `left of ${length(task.minutes)}`}
        {state === "paused" ? ", paused" : ""}
      </p>
      <FocusControls className={styles.controls} />
      <RunningElsewhere />
    </div>
  )
}

function Waiting() {
  const { planner } = useTide()
  const { waiting } = planner
  return (
    <section className={styles.waiting} aria-labelledby="waiting-title" data-shelf="">
      <header className={styles.head}>
        <h2 id="waiting-title">Waiting</h2>
        <TextButton onClick={planner.openAdd} data-new-task="">
          <IconPlus aria-hidden="true" size={18} stroke={1.75} />
          New task
        </TextButton>
      </header>
      {waiting.length === 0 ? (
        <p className={styles.empty}>
          The list is clear. Add a task, or bring an arc back here to let it wait.
        </p>
      ) : (
        <ul className={styles.list}>
          {waiting.map((task) => (
            <li
              key={task.id}
              className={styles.row}
              data-category={task.category}
              data-done={task.done}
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
                aria-pressed={planner.selectedId === task.id}
                onClick={() => planner.select(task.id)}
              >
                <span className={styles.glyph}>
                  <CategoryIcon id={task.category} />
                </span>
                <span className={styles.rowText}>
                  <span>{task.title}</span>
                  <span>
                    {length(task.minutes)}, {categoryName(task.category).toLowerCase()}
                    {task.done ? ", done" : ""}
                  </span>
                </span>
              </button>
              <IconButton
                label={`Schedule ${task.title}`}
                icon={IconCalendarPlus}
                onClick={() => planner.beginPlacing(task)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Agenda() {
  const { planner } = useTide()
  const { scheduled, totals } = planner
  return (
    <section className={styles.agenda} aria-labelledby="agenda-title">
      <header className={styles.head}>
        <h2 id="agenda-title">Today</h2>
        <p>
          {length(Math.floor(totals.focused))} of {length(totals.planned)} focused
        </p>
      </header>
      <ol className={styles.list}>
        {scheduled.map((task, index) => (
          <li
            key={task.id}
            className={styles.entry}
            data-category={task.category}
            data-done={task.done}
            data-selected={planner.selectedId === task.id}
          >
            <button
              type="button"
              className={styles.rowMain}
              data-focus={task.id}
              aria-pressed={planner.selectedId === task.id}
              onClick={() => planner.select(task.id)}
            >
              <span className={styles.number}>{index + 1}</span>
              <span className={styles.entryTime}>{clock(task.start)}</span>
              <span className={styles.entryName}>{task.title}</span>
              {task.done ? <IconCheck aria-hidden="true" size={18} stroke={2} /> : null}
              <Hidden>
                {length(task.minutes)}, {categoryName(task.category)}, {percent(shareOf(task))}{" "}
                focused{task.done ? ", done" : ""}
              </Hidden>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

const ACTIONS = ["done", "place", "back", "edit", "remove"] as const

function Details() {
  const { planner } = useTide()
  const task = planner.selected
  const actionsOf = useTaskActions()
  if (task === undefined)
    return (
      <section className={styles.details} aria-label="Selected task">
        <p className={styles.empty}>Choose a task to turn the ring to it.</p>
      </section>
    )
  const actions = actionsOf(task)
  return (
    <section
      className={styles.details}
      aria-label="Selected task"
      data-category={task.category}
      key={task.id}
    >
      <h2>{task.title}</h2>
      <p>
        <CategoryIcon id={task.category} size={16} />
        {categoryName(task.category)}, {isScheduled(task) ? span(task) : length(task.minutes)}
      </p>
      <ul>
        {ACTIONS.map((key) => {
          const action = actions[key]
          if (action === undefined) return null
          return (
            <li key={key}>
              <Button onClick={action.run}>
                <action.icon aria-hidden="true" size={20} stroke={1.75} />
                {action.name}
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function DayRing({ day }: { readonly day: PastDay }) {
  return (
    <svg className={styles.small} viewBox="0 0 120 120" aria-hidden="true">
      <circle cx={60} cy={60} r={50} />
      <circle
        className={styles.fill}
        cx={60}
        cy={60}
        r={50}
        pathLength={1}
        style={{ strokeDashoffset: 1 - day.share }}
      />
    </svg>
  )
}

function Week() {
  return (
    <Tabs.Root className={styles.week} defaultValue={BEST_DAY.weekday}>
      <header className={styles.weekHead}>
        <h2>Last week</h2>
        <p>
          {WEEK_NAME}. {length(WEEK_TOTALS.focused)} focused of {length(WEEK_TOTALS.planned)}{" "}
          planned, {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks} tasks done. {BEST_DAY.weekday} held the
          most focus, {HARDEST_DAY.weekday} kept the least of its plan.
        </p>
      </header>
      <Tabs.List className={styles.rings} aria-label="Days of last week">
        {WEEK.map((day) => (
          <Tabs.Tab key={day.weekday} value={day.weekday} className={styles.ringTab}>
            <DayRing day={day} />
            <span className={styles.share}>
              {percent(day.share)}
              <Hidden> focused, </Hidden>
            </span>
            <span className={styles.ringName}>{day.weekday}</span>
            <span className={styles.ringTime}>{length(day.focused)}</span>
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {WEEK.map((day) => (
        <Tabs.Panel key={day.weekday} value={day.weekday} className={styles.dayDetail}>
          <div className={styles.dayFacts}>
            <h3>
              {day.weekday} {day.day} October
            </h3>
            <dl>
              <div>
                <dt>Planned</dt>
                <dd>{length(day.planned)}</dd>
              </div>
              <div>
                <dt>Focused</dt>
                <dd>{length(day.focused)}</dd>
              </div>
              <div>
                <dt>Tasks done</dt>
                <dd>
                  {day.done} of {day.tasks.length}
                </dd>
              </div>
            </dl>
          </div>
          <ul>
            {day.tasks.map((task) => (
              <li key={task.title} data-category={task.category}>
                <span className={styles.glyph}>
                  <CategoryIcon id={task.category} />
                </span>
                <span className={styles.rowText}>
                  <span>{task.title}</span>
                  <span>
                    {clock(task.start)}, {length(task.focused)} of {length(task.minutes)}
                  </span>
                </span>
                <span className={styles.outcome}>
                  {task.done ? (
                    <IconCheck aria-hidden="true" size={18} stroke={2} />
                  ) : (
                    <IconCircleDashed aria-hidden="true" size={18} stroke={1.75} />
                  )}
                  {task.done ? "Done" : "Open"}
                </span>
              </li>
            ))}
          </ul>
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  )
}

/** The way from one angle to another that turns the ring least. */
const shortest = (by: number) => ((((by + 180) % 360) + 360) % 360) - 180

/** Vision 3, Nocturne: the day as a ring at night. */
export function Vision() {
  const [view, show] = useView(["day", "week"])
  const dial = useRef<SVGSVGElement>(null)
  const [turn, setTurn] = useState(-angleOf(10 * 60))
  const planner = usePlanner({
    locate: (x, y) => {
      const box = dial.current?.getBoundingClientRect()
      if (box === undefined || box.width === 0) return null
      const across = x - box.left - box.width / 2
      const down = y - box.top - box.height / 2
      const reach = Math.hypot(across, down) / (box.width / VIEW)
      if (reach < 110 || reach > 330) return null
      const angle = (Math.atan2(across, -down) * 180) / Math.PI - turn
      const along = ((angle % 360) + 360) % 360
      if (along > (TURN + 360) / 2) return DAY_START
      return Math.min(DAY_END, DAY_START + (along / TURN) * DAY_MINUTES)
    },
    settle: null,
    onReach: () => {
      if (view === "week") show("day", false)
    },
  })
  const { selected, placing, running } = planner

  // The ring turns to the task that is placed or selected, but holds still under a drag.
  const top =
    planner.drag !== null
      ? undefined
      : placing !== null
        ? { start: placing.start, minutes: placing.task.minutes }
        : selected !== undefined && isScheduled(selected)
          ? selected
          : undefined
  const by = top === undefined ? 0 : shortest(-middleOf(top) - turn)
  if (Math.abs(by) > 0.01) setTurn(turn + by)

  return (
    <Tide
      planner={planner}
      styles={styles}
      className={styles.page ?? ""}
      mark={(id) => (
        <span className={styles.glyph}>
          <CategoryIcon id={id} />
        </span>
      )}
      ghost={(task) => (
        <div className={styles.ghost} data-category={task.category}>
          <span className={styles.glyph}>
            <CategoryIcon id={task.category} />
          </span>
          {task.title}
        </div>
      )}
    >
      <header className={styles.top}>
        <IconMoonStars aria-hidden="true" size={24} stroke={1.5} />
        <h1>
          <time dateTime={TODAY.iso}>
            {TODAY.weekday} {TODAY.day} {TODAY.month}
          </time>
        </h1>
        {running === undefined ? null : (
          <p className={styles.live}>
            <span>{running.title}</span> <span>{timer(leftOf(running))}</span>
          </p>
        )}
        <nav aria-label="Day or week">
          <button
            type="button"
            aria-current={view === "day" ? "true" : undefined}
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
      <main className={styles.main}>
        {view === "week" ? (
          <Week />
        ) : (
          <div className={styles.day}>
            <div className={styles.clock} data-preview={placing === null ? undefined : ""}>
              <Ring face={dial} turn={turn} />
              <Readout />
            </div>
            <Details />
            <Waiting />
            <Agenda />
            <FastClock />
          </div>
        )}
      </main>
    </Tide>
  )
}
