"use client"

import { Button } from "@base-ui/react/button"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowBackUp,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconMoon,
  IconPlus,
  IconTarget,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type CSSProperties, type RefObject, useRef, useState } from "react"

import {
  CATEGORY_ICON,
  FocusControls,
  focusTaskOf,
  type TaskAction,
  taskActions,
} from "../../tide/actions"
import { type Clock, useClock } from "../../tide/clock"
import {
  CATEGORY_LABEL,
  type CategoryId,
  DAY_END,
  DAY_START,
  HOURS,
  pastWeek,
  type PastDay,
  type PlacedTask,
  STEP,
  type Task,
  weekTotals,
} from "../../tide/data"
import { clashText, type Drag, type Placement, useDrag, usePlacement } from "../../tide/placement"
import { type Planner, usePlanner } from "../../tide/planner"
import {
  agenda,
  clamp,
  clockSpan,
  clockTime,
  dayTotals,
  isPlaced,
  length,
  progress,
  timeLeft,
} from "../../tide/time"
import { Spoken, Stage, TaskDialog, useEditor, withBones } from "../../tide/ui"

import styles from "./nocturne.module.css"

const font = localFont({
  src: "../../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-nocturne",
})

const looks = withBones(styles)
const theme = `${looks["theme"]} ${font.variable}`

/** The waking hours fill the ring but for a gap, the night, which starts and ends it. */
const GAP = 20
const SPAN = 360 - GAP
const RADIUS = 398

/** Degrees clockwise from the top of the ring, before it turns. */
const angleOf = (minutes: number) =>
  GAP / 2 + ((minutes - DAY_START) / (DAY_END - DAY_START)) * SPAN

const round = (value: number) => Math.round(value * 100) / 100

const pointAt = (radius: number, degrees: number) => {
  const radians = ((degrees - 90) * Math.PI) / 180
  return { x: round(radius * Math.cos(radians)), y: round(radius * Math.sin(radians)) }
}

const arcPath = (radius: number, from: number, to: number) => {
  const start = pointAt(radius, from)
  const end = pointAt(radius, to)
  return `M${start.x},${start.y} A${radius},${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${end.x},${end.y}`
}

const taskArc = (radius: number, start: number, minutes: number) =>
  arcPath(radius, angleOf(start) + 0.5, angleOf(start + minutes) - 0.5)

const mark = (category: CategoryId) => {
  const Icon = CATEGORY_ICON[category]
  return (
    <span className={styles["mark"]} data-category={category} aria-hidden="true">
      <Icon size={16} />
    </span>
  )
}

export function Nocturne() {
  return (
    <Stage theme={theme} looks={looks}>
      {() => <Night />}
    </Stage>
  )
}

function Night() {
  const clock = useClock()
  const planner = usePlanner(clock)
  const placement = usePlacement(planner, clock.now)
  const editor = useEditor()
  const ring = useRef<SVGSVGElement>(null)
  const list = useRef<HTMLElement>(null)
  const [side, setSide] = useState<"waiting" | "agenda">("waiting")
  const { selected } = planner

  // The ring turns the short way round, and holds still while a task is on its way to a place.
  const [turn, setTurn] = useState(() =>
    selected !== undefined && isPlaced(selected)
      ? -angleOf(selected.start + selected.minutes / 2)
      : 0,
  )
  const drag = useDrag(planner, placement, {
    anchor: "middle",
    reach: 0,
    grip: { x: -14, y: -14 },
    list,
    minuteAt: (point) => {
      const box = ring.current?.getBoundingClientRect()
      if (box === undefined) return null
      const x = (point.x - box.x) / box.width - 0.5
      const y = (point.y - box.y) / box.height - 0.5
      const far = Math.hypot(x, y)
      if (far < 0.16 || far > 0.56) return null
      const degrees = (Math.atan2(y, x) * 180) / Math.PI + 90 - turn
      const around = ((degrees % 360) + 360) % 360
      const share = clamp((around - GAP / 2) / SPAN, 0, 1)
      return DAY_START + share * (DAY_END - DAY_START)
    },
  })
  const still = drag.dragged !== undefined || placement.placing !== undefined
  if (!still && selected !== undefined && isPlaced(selected)) {
    const target = -angleOf(selected.start + selected.minutes / 2)
    const way = ((((target - turn + 180) % 360) + 360) % 360) - 180
    if (Math.abs(way) > 0.01) setTurn(turn + way)
  }

  const totals = dayTotals(planner.tasks)
  const placed = agenda(planner.tasks)
  const waiting = planner.tasks.filter((task) => !isPlaced(task))
  const actions =
    selected === undefined
      ? []
      : taskActions(selected, planner, placement, editor, {
          place: "Set",
          wait: "Take off",
        }).filter(
          ({ key }) =>
            key !== "focus" || (planner.timed !== undefined && planner.timed.id !== selected.id),
        )

  return (
    <div className={`${theme} ${styles["page"]}`}>
      <Tabs.Root defaultValue="day" className={styles["frame"]}>
        <header className={styles["header"]}>
          <h1>
            {clock.today.toLocaleDateString("en-GB", { weekday: "long" })}
            <span>
              {clock.today.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}
            </span>
          </h1>
          <Tabs.List className={styles["tabs"]} aria-label="View">
            <Tabs.Tab value="day">Day</Tabs.Tab>
            <Tabs.Tab value="week">Week</Tabs.Tab>
            <Tabs.Indicator className={styles["indicator"]} />
          </Tabs.List>
          <Button className={looks["button"]} onClick={editor.add}>
            <IconPlus size={18} aria-hidden="true" />
            Add task
          </Button>
        </header>

        <main className={styles["main"]}>
          <Tabs.Panel value="day" className={styles["day"]} data-side={side} tabIndex={-1}>
            <section
              className={styles["waiting"]}
              ref={list}
              aria-labelledby="waiting-title"
              data-over={
                drag.dragged !== undefined && drag.dragged.task.start !== null ? "" : undefined
              }
            >
              <h2 id="waiting-title" tabIndex={-1} data-list="">
                Unscheduled
              </h2>
              {waiting.length === 0 ? (
                <p className={styles["quiet"]}>Every task has its hour on the ring.</p>
              ) : (
                <ul data-list="">
                  {waiting.map((task) => (
                    <li
                      key={task.id}
                      data-lifted={drag.dragged?.task.id === task.id ? "" : undefined}
                    >
                      <Button
                        className={styles["item"]}
                        data-task={task.id}
                        data-done={task.done ? "" : undefined}
                        aria-pressed={selected?.id === task.id}
                        onClick={() => planner.select(task.id)}
                        onPointerDown={(event) => drag.begin(event, task)}
                      >
                        {mark(task.category)}
                        <span>{task.title}</span>
                        <small>{task.done ? "done" : length(task.minutes)}</small>
                      </Button>
                      <Button
                        className={looks["iconButton"]}
                        aria-label={`Set ${task.title} on the ring`}
                        title="Set on the ring"
                        onClick={() => placement.begin(task.id)}
                      >
                        <IconTarget size={18} aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className={styles["dial"]}>
              <Ring
                ring={ring}
                turn={turn}
                tasks={placed}
                clock={clock}
                planner={planner}
                placement={placement}
                drag={drag}
              />
              <Readout planner={planner} placement={placement} />
            </div>

            <Details
              task={selected}
              number={
                selected === undefined ? 0 : placed.findIndex(({ id }) => id === selected.id) + 1
              }
              actions={actions}
            />
            <div className={styles["sides"]}>
              <Button aria-pressed={side === "waiting"} onClick={() => setSide("waiting")}>
                Unscheduled
              </Button>
              <Button aria-pressed={side === "agenda"} onClick={() => setSide("agenda")}>
                Agenda
              </Button>
            </div>
            <section className={styles["agenda"]} aria-labelledby="agenda-title">
              <h2 id="agenda-title">Agenda</h2>
              <p className={styles["quiet"]}>
                {length(totals.focused)} of {length(totals.planned)} focused, {totals.done} of{" "}
                {totals.tasks} done
                {clock.example ? `. It is night, so this day shows ${clockTime(clock.now)}.` : ""}
              </p>
              <ol>
                {placed.map((task, index) => (
                  <li key={task.id}>
                    <Button
                      className={styles["item"]}
                      data-task={task.id}
                      data-done={task.done ? "" : undefined}
                      aria-pressed={selected?.id === task.id}
                      onClick={() => planner.select(task.id)}
                    >
                      <span className={styles["order"]} data-category={task.category}>
                        {index + 1}
                      </span>
                      <span>{task.title}</span>
                      <small>{task.done ? "done" : clockTime(task.start)}</small>
                    </Button>
                  </li>
                ))}
              </ol>
            </section>
          </Tabs.Panel>

          <Tabs.Panel value="week" className={styles["week"]} tabIndex={-1}>
            <Week today={clock.today} />
          </Tabs.Panel>
        </main>
      </Tabs.Root>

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
        theme={theme}
        looks={looks}
        mark={mark}
        waiting="Unscheduled"
      />
    </div>
  )
}

function Ring({
  ring,
  turn,
  tasks,
  clock,
  planner,
  placement,
  drag,
}: {
  readonly ring: RefObject<SVGSVGElement | null>
  readonly turn: number
  readonly tasks: ReadonlyArray<PlacedTask>
  readonly clock: Clock
  readonly planner: Planner
  readonly placement: Placement
  readonly drag: Drag
}) {
  const { placing } = placement
  const { timed, running } = planner
  const handAt =
    timed === undefined
      ? undefined
      : timed.start === null
        ? clock.now
        : timed.start + progress(timed) * timed.minutes
  const spin = (degrees: number) => ({ transform: `rotate(${degrees}deg)` })
  return (
    <svg
      className={styles["ring"]}
      ref={ring}
      viewBox="-500 -500 1000 1000"
      {...{ role: "group", "aria-label": "The day as a ring, from 6:00 to midnight" }}
    >
      <g className={styles["turning"]} style={spin(turn)}>
        <path
          className={styles["track"]}
          d={arcPath(RADIUS, angleOf(DAY_START), angleOf(DAY_END))}
        />
        {[...HOURS, DAY_END / 60].map((hour) => {
          const at = pointAt(464, angleOf(hour * 60))
          const from = pointAt(438, angleOf(hour * 60))
          const to = pointAt(hour % 3 === 0 ? 430 : 434, angleOf(hour * 60))
          return (
            <g key={hour} aria-hidden="true">
              <line className={styles["tick"]} x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
              <g
                className={styles["upright"]}
                data-minor={hour % 3 === 0 ? undefined : ""}
                style={{ translate: `${at.x}px ${at.y}px`, ...spin(-turn) }}
              >
                <text className={styles["hour"]}>{hour}</text>
              </g>
            </g>
          )
        })}
        {tasks.map((task, index) => {
          const middle = pointAt(RADIUS, angleOf(task.start + task.minutes / 2))
          const lifted = drag.dragged?.task.id === task.id || placing?.task.id === task.id
          return (
            <g
              key={`${task.id}-${task.start}`}
              className={styles["arc"]}
              data-category={task.category}
              data-task={task.id}
              data-lifted={lifted ? "" : undefined}
              data-selected={planner.selected?.id === task.id ? "" : undefined}
              data-running={running && timed?.id === task.id ? "" : undefined}
              style={{ "--turn": index } as CSSProperties}
              {...{
                role: "button",
                tabIndex: 0,
                "aria-pressed": planner.selected?.id === task.id,
                "aria-label": `${index + 1}, ${task.title}, ${clockSpan(task.start, task.minutes)}${
                  task.done ? ", done" : ""
                }`,
              }}
              onClick={() => planner.select(task.id)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return
                event.preventDefault()
                planner.select(task.id)
              }}
              onPointerDown={(event) => drag.begin(event, task)}
            >
              <path className={styles["halo"]} d={taskArc(RADIUS, task.start, task.minutes)} />
              <path
                className={styles["planned"]}
                pathLength={1}
                d={taskArc(RADIUS, task.start, task.minutes)}
              />
              <path
                className={styles["focused"]}
                pathLength={1}
                strokeDasharray={`${round(progress(task))} 1`}
                d={taskArc(RADIUS, task.start, task.minutes)}
              />
              <g
                className={styles["upright"]}
                style={{ translate: `${middle.x}px ${middle.y}px`, ...spin(-turn) }}
              >
                <circle className={styles["badge"]} />
                <text className={styles["badgeText"]}>{index + 1}</text>
              </g>
            </g>
          )
        })}
        <g style={spin(angleOf(clock.now))} aria-hidden="true">
          <line className={styles["now"]} y1={-450} y2={-352} />
        </g>
        {placing === undefined ? null : (
          <g
            className={styles["landing"]}
            data-clash={placing.clash === undefined ? undefined : ""}
            {...placement.sliderProps}
          >
            <path d={taskArc(RADIUS, placing.start, placing.task.minutes)} />
          </g>
        )}
        {handAt === undefined ? null : (
          <g
            className={styles["hand"]}
            data-running={running ? "" : undefined}
            style={spin(angleOf(handAt))}
            aria-hidden="true"
          >
            <line y1={-276} y2={-440} />
            <circle cy={-276} r={9} />
          </g>
        )}
      </g>
      <g aria-hidden="true">
        <circle className={styles["inner"]} r={300} />
        {timed === undefined ? null : (
          <g className={styles["second"]} style={spin(timed.focused * 6)}>
            <circle cy={-300} r={7} />
          </g>
        )}
      </g>
    </svg>
  )
}

/** The middle of the ring: one large number that says what is happening. */
function Readout({
  planner,
  placement,
}: {
  readonly planner: Planner
  readonly placement: Placement
}) {
  const { placing } = placement
  const task = focusTaskOf(planner)
  if (placing !== undefined)
    return (
      <div className={styles["readout"]} data-clash={placing.clash === undefined ? undefined : ""}>
        <p>{placing.clash === undefined ? "Lands at" : "Taken"}</p>
        <p className={styles["big"]}>{clockTime(placing.start)}</p>
        <p className={styles["what"]}>
          {placing.clash === undefined
            ? `${placing.task.title}, until ${clockTime(placing.start + placing.task.minutes)}`
            : clashText(placing.clash)}
        </p>
        {placing.via === "pointer" ? null : (
          <fieldset
            className={styles["landingControls"]}
            aria-label={`Place ${placing.task.title}`}
          >
            <Button
              className={looks["iconButton"]}
              aria-label="Earlier"
              onClick={() => placement.moveTo(placing.start - STEP)}
            >
              <IconChevronLeft size={20} aria-hidden="true" />
            </Button>
            <Button
              className={looks["primary"]}
              disabled={placing.clash !== undefined}
              focusableWhenDisabled
              onClick={placement.commit}
            >
              <IconCheck size={18} aria-hidden="true" />
              Put here
            </Button>
            <Button
              className={looks["iconButton"]}
              aria-label="Later"
              onClick={() => placement.moveTo(placing.start + STEP)}
            >
              <IconChevronRight size={20} aria-hidden="true" />
            </Button>
            <Button className={looks["button"]} onClick={placement.cancel}>
              <IconArrowBackUp size={18} aria-hidden="true" />
              Cancel
            </Button>
          </fieldset>
        )}
      </div>
    )
  if (task === undefined)
    return (
      <div className={styles["readout"]}>
        <IconMoon size={32} aria-hidden="true" />
        <p className={styles["what"]}>Choose a task on the ring or in a list to focus on it.</p>
      </div>
    )
  const left = timeLeft(task)
  const isTimed = planner.timed?.id === task.id
  return (
    <div className={styles["readout"]}>
      <p>
        {left.over
          ? "Over the plan"
          : planner.running && isTimed
            ? "Time left"
            : isTimed
              ? "Paused at"
              : "Ready to focus"}
      </p>
      <p className={styles["big"]}>{left.text}</p>
      <p className={styles["what"]}>{task.title}</p>
      <FocusControls planner={planner} task={task} looks={looks} />
    </div>
  )
}

function Details({
  task,
  number,
  actions,
}: {
  readonly task: Task | undefined
  readonly number: number
  readonly actions: ReadonlyArray<TaskAction>
}) {
  if (task === undefined) return null
  return (
    <section className={styles["details"]} aria-labelledby="details-title">
      <div>
        {mark(task.category)}
        <h2 id="details-title">{task.title}</h2>
        <p>
          {CATEGORY_LABEL[task.category]},{" "}
          {task.start === null
            ? length(task.minutes)
            : `number ${number}, ${clockSpan(task.start, task.minutes)}`}
        </p>
        <p>
          {length(task.focused / 60)} of {length(task.minutes)} focused
        </p>
      </div>
      <div className={styles["actions"]} data-many={actions.length > 5 ? "" : undefined}>
        {actions.map(({ key, label, Icon, run }) => (
          <Button key={key} onClick={run}>
            <Icon size={20} aria-hidden="true" />
            {label}
          </Button>
        ))}
      </div>
    </section>
  )
}

const percent = (day: PastDay) => Math.round((day.focused / day.planned) * 100)

function Week({ today }: { readonly today: Date }) {
  const week = pastWeek(today)
  const totals = weekTotals(week)
  return (
    <>
      <div className={styles["weekHead"]}>
        <h2>The past week</h2>
        <p>
          {length(totals.focused)} focused of {length(totals.planned)} planned, {totals.done} of{" "}
          {totals.tasks} tasks done
        </p>
      </div>
      <Tabs.Root defaultValue={week.at(-1)?.key ?? ""} className={styles["weekBody"]}>
        <Tabs.List className={styles["days"]} aria-label="Days of the past week">
          {week.map((day, index) => (
            <Tabs.Tab key={day.key} value={day.key} className={styles["dayRing"]}>
              <svg viewBox="-50 -50 100 100" aria-hidden="true">
                <circle className={styles["dayTrack"]} r={42} />
                <circle
                  className={styles["dayArc"]}
                  r={42}
                  pathLength={100}
                  strokeDasharray={`${percent(day)} 100`}
                  style={{ "--turn": index } as CSSProperties}
                />
              </svg>
              <strong>{percent(day)}%</strong>
              <span>{day.short}</span>
              <small>{length(day.focused)}</small>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {week.map((day) => (
          <Tabs.Panel key={day.key} value={day.key} className={styles["dayDetail"]} tabIndex={-1}>
            <div>
              <h3>
                {day.weekday}
                <span>{day.date}</span>
              </h3>
              <dl>
                <div>
                  <dt>Focused</dt>
                  <dd>{length(day.focused)}</dd>
                </div>
                <div>
                  <dt>Planned</dt>
                  <dd>{length(day.planned)}</dd>
                </div>
                <div>
                  <dt>Done</dt>
                  <dd>
                    {day.done} of {day.tasks.length}
                  </dd>
                </div>
              </dl>
            </div>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.start}>
                  {mark(task.category)}
                  <span>{task.title}</span>
                  <small>
                    {length(task.focused)} of {length(task.planned)}
                    {task.done ? "" : ", not done"}
                  </small>
                  <span className={styles["meter"]} aria-hidden="true">
                    <span
                      data-category={task.category}
                      style={{ transform: `scaleX(${task.focused / task.planned})` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </>
  )
}
