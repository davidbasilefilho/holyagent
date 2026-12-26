"use client"

import { Button } from "@base-ui/react/button"
import {
  IconBottle,
  IconCalendarWeek,
  IconCheck,
  IconPlus,
  IconRipple,
  IconStack2,
  type TablerIcon,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { type CSSProperties, type RefObject, useLayoutEffect, useRef, useState } from "react"

import {
  CATEGORY_ICON,
  FocusControls,
  focusTaskOf,
  type TaskAction,
  taskActions,
} from "../../tide/actions"
import { type Clock, useClock } from "../../tide/clock"
import {
  CATEGORY_IDS,
  CATEGORY_LABEL,
  type CategoryId,
  DAY_END,
  DAY_START,
  HOURS,
  pastWeek,
  STEP,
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
import { pebbleShape, pebbleSize, type Stream, STREAM_HEIGHT, streamOf } from "./stream"

import styles from "./pebbles.module.css"

const font = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-pebbles",
})

const looks = withBones(styles)
const theme = `${looks["theme"]} ${font.variable}`
const shared = { theme, looks, waiting: "On the pile" }

/** The spring of a pebble that drops into place: a small overshoot, then still. */
const SPRING =
  "linear(0, 0.035 2.1%, 0.141 4.4%, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.077 20.8%, 1.13 24.3%, 1.139 27%, 1.115 31%, 1.04 39.6%, 1.01 43%, 0.985 51%, 0.98 57%, 0.997 69.8%, 1.003 80%, 1)"

const VIEWS = [
  { id: "pile", label: "Pile", Icon: IconStack2 },
  { id: "stream", label: "Stream", Icon: IconRipple },
  { id: "jar", label: "Jar", Icon: IconBottle },
  { id: "week", label: "Week", Icon: IconCalendarWeek },
] as const satisfies ReadonlyArray<{ id: string; label: string; Icon: TablerIcon }>

type View = (typeof VIEWS)[number]["id"]

/** A pebble: its size is its length, its colour and its icon are its category. */
function Pebble({
  title,
  category,
  size,
  done = false,
  hollow = false,
}: {
  readonly title: string
  readonly category: CategoryId
  readonly size: number
  readonly done?: boolean
  readonly hollow?: boolean
}) {
  const Icon = done ? IconCheck : CATEGORY_ICON[category]
  return (
    <span
      className={styles["pebble"]}
      data-category={category}
      data-hollow={hollow ? "" : undefined}
      style={{ width: size, height: size, borderRadius: pebbleShape(title) }}
      aria-hidden="true"
    >
      <Icon size={Math.max(12, Math.min(24, size * 0.46))} />
    </span>
  )
}

const mark = (category: CategoryId) => (
  <Pebble title={CATEGORY_LABEL[category]} category={category} size={28} />
)

export function Pebbles() {
  return (
    <Stage theme={theme} looks={looks}>
      {() => <Shore />}
    </Stage>
  )
}

function Shore() {
  const clock = useClock()
  const planner = usePlanner(clock)
  const placement = usePlacement(planner, clock.now)
  const editor = useEditor()
  const [view, setView] = useState<{ readonly id: View; readonly from: 1 | -1 }>({
    id: "stream",
    from: 1,
  })
  const bed = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const element = bed.current
    if (element === null) return undefined
    const observer = new ResizeObserver(() => {
      // A hidden view has no width; it keeps the course it had.
      if (element.clientWidth > 0) setWidth(element.clientWidth)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const stream = streamOf(width === 0 ? 460 : width)

  const drag = useDrag(planner, placement, {
    anchor: "middle",
    reach: 45,
    grip: { x: 0, y: 0 },
    list: tray,
    settle: { duration: 800, easing: SPRING },
    minuteAt: (point) => {
      const box = bed.current?.getBoundingClientRect()
      if (box === undefined || box.width === 0) return null
      return stream.nearest(point.x - box.x, point.y - box.y)
    },
  })

  const show = (id: View) =>
    setView((last) => {
      const place = (view: View) => VIEWS.findIndex((other) => other.id === view)
      return { id, from: place(id) >= place(last.id) ? 1 : -1 }
    })
  const begin = (id: string) => {
    show("stream")
    placement.begin(id)
  }
  const actionsOf = (task: Task) =>
    taskActions(task, planner, { begin }, editor, {
      place: "Put in the stream",
      wait: "Back to the pile",
    })
  const totals = dayTotals(planner.tasks)
  const timed = planner.timed

  return (
    <div className={`${theme} ${styles["page"]}`} data-view={view.id}>
      <header className={styles["header"]}>
        <h1>
          {clock.today.toLocaleDateString("en-GB", { weekday: "long" })}
          <span>{clock.today.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</span>
        </h1>
        <p>
          {length(totals.focused)} of {length(totals.planned)} focused, {totals.done} of{" "}
          {totals.tasks} tasks done
          {clock.example ? `. It is night, so this day shows ${clockTime(clock.now)}` : ""}
        </p>
        <Button className={looks["button"]} onClick={editor.add}>
          <IconPlus size={18} stroke={2.6} aria-hidden="true" />
          Add task
        </Button>
      </header>

      <main className={styles["main"]} style={{ "--from": view.from } as CSSProperties}>
        <Pile planner={planner} drag={drag} actionsOf={actionsOf} tray={tray} />
        <section className={styles["stream"]} aria-labelledby="stream-title">
          <h2 id="stream-title">Today’s stream</h2>
          <div className={styles["bed"]} ref={bed} style={{ height: STREAM_HEIGHT }}>
            {width === 0 ? null : (
              <Water
                stream={stream}
                width={width}
                clock={clock}
                planner={planner}
                placement={placement}
                drag={drag}
                actionsOf={actionsOf}
              />
            )}
          </div>
          <div
            className={styles["bar"]}
            // The bar lies over the end of the stream, and moves to its start for an evening task.
            data-high={(placement.placing?.start ?? 0) >= 20 * 60 ? "" : undefined}
          >
            <PlaceBar placement={placement} looks={looks} />
          </div>
        </section>
        <Jar planner={planner} />
        <Week today={clock.today} />
      </main>

      <nav className={styles["views"]} aria-label="Views">
        {VIEWS.map(({ id, label, Icon }) => (
          <Button
            key={id}
            aria-current={view.id === id ? "page" : undefined}
            onClick={() => show(id)}
          >
            <Icon size={22} aria-hidden="true" />
            {id === "jar" && timed !== undefined ? `${label} ${timeLeft(timed).text}` : label}
          </Button>
        ))}
      </nav>

      {drag.dragged === undefined ? null : (
        <div className={styles["ghost"]} ref={drag.ghostRef} aria-hidden="true">
          <Pebble {...drag.dragged.task} size={pebbleSize(drag.dragged.task.minutes)} />
        </div>
      )}
      <Spoken>{planner.spoken}</Spoken>
      <TaskDialog
        editor={editor}
        planner={planner}
        theme={theme}
        looks={looks}
        mark={mark}
        waiting="On the pile"
        preview={(draft) => (
          <div className={styles["preview"]} aria-hidden="true">
            <Pebble
              title={draft.title}
              category={draft.category}
              size={pebbleSize(draft.minutes)}
            />
          </div>
        )}
      />
    </div>
  )
}

/** Lets the children of a list roll to their new places when one leaves or joins. */
const useRolling = (list: RefObject<HTMLElement | null>, order: string) => {
  const places = useRef(new Map<string, { readonly x: number; readonly y: number }>())
  useLayoutEffect(() => {
    const before = places.current
    const after = new Map<string, { readonly x: number; readonly y: number }>()
    for (const child of list.current?.querySelectorAll<HTMLElement>("[data-roll]") ?? []) {
      const key = child.dataset["roll"] ?? ""
      const now = { x: child.offsetLeft, y: child.offsetTop }
      after.set(key, now)
      const last = before.get(key)
      if (last === undefined || (last.x === now.x && last.y === now.y)) continue
      if (motionIsReduced()) continue
      child.animate(
        [
          { transform: `translate(${last.x - now.x}px, ${last.y - now.y}px)` },
          { transform: "none" },
        ],
        { duration: 700, easing: SPRING },
      )
    }
    places.current = after
  }, [list, order])
}

function Pile({
  planner,
  drag,
  actionsOf,
  tray,
}: {
  readonly planner: Planner
  readonly drag: Drag
  readonly actionsOf: (task: Task) => ReadonlyArray<TaskAction>
  readonly tray: RefObject<HTMLElement | null>
}) {
  const waiting = planner.tasks.filter((task) => !isPlaced(task))
  useRolling(tray, waiting.map((task) => task.id).join())
  return (
    <section
      className={styles["pile"]}
      ref={tray}
      aria-labelledby="pile-title"
      data-over={drag.dragged !== undefined && drag.dragged.task.start !== null ? "" : undefined}
    >
      <h2 id="pile-title" tabIndex={-1} data-list="">
        The pile
      </h2>
      {waiting.length === 0 ? (
        <p>Every pebble is in the stream. Add a task, or carry one back here.</p>
      ) : (
        <ul data-list="">
          {waiting.map((task) => (
            <li key={task.id} data-roll={task.id}>
              <TaskButton
                {...shared}
                task={task}
                actions={actionsOf(task)}
                onChoose={() => planner.select(task.id)}
                className={styles["waiting"]}
                data-lifted={drag.dragged?.task.id === task.id ? "" : undefined}
                onPointerDown={(event) => drag.begin(event, task)}
              >
                <span className={styles["seat"]}>
                  <Pebble {...task} size={pebbleSize(task.minutes)} />
                </span>
                <span className={styles["card"]}>
                  {task.title}
                  <small>{task.done ? "done" : length(task.minutes)}</small>
                </span>
              </TaskButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Where each name lies: under its pebble, or over it when the one before is too near. */
const cardsOf = (tasks: ReadonlyArray<Task & { readonly start: number }>, stream: Stream) => {
  const cards: Array<{ readonly x: number; readonly y: number; readonly over: boolean }> = []
  for (const task of tasks) {
    const { x, y } = stream.at(task.start + task.minutes / 2)
    const last = cards.at(-1)
    const near =
      last !== undefined && !last.over && Math.abs(last.x - x) < 108 && Math.abs(last.y - y) < 40
    cards.push({ x, y, over: near })
  }
  return cards
}

function Water({
  stream,
  width,
  clock,
  planner,
  placement,
  drag,
  actionsOf,
}: {
  readonly stream: Stream
  readonly width: number
  readonly clock: Clock
  readonly planner: Planner
  readonly placement: Placement
  readonly drag: Drag
  readonly actionsOf: (task: Task) => ReadonlyArray<TaskAction>
}) {
  const { placing } = placement
  const placed = agenda(planner.tasks)
  const cards = cardsOf(placed, stream)
  const whole = stream.path(DAY_START, DAY_END)
  const now = stream.at(clock.now)
  const landing =
    placing === undefined ? undefined : stream.at(placing.start + placing.task.minutes / 2)
  return (
    <>
      <svg
        className={styles["water"]}
        width={width}
        height={STREAM_HEIGHT}
        viewBox={`0 0 ${width} ${STREAM_HEIGHT}`}
        aria-hidden="true"
      >
        <path className={styles["bank"]} d={whole} />
        <path className={styles["flow"]} d={whole} />
        <path className={styles["ripple"]} d={whole} />
        {placed.map((task) => (
          <g key={task.id}>
            <path
              className={styles["span"]}
              d={stream.path(task.start, task.start + task.minutes)}
            />
            <path
              className={styles["spent"]}
              pathLength={1}
              strokeDasharray={`${progress(task)} 2`}
              d={stream.path(task.start, task.start + task.minutes)}
            />
          </g>
        ))}
        {placing === undefined ? null : (
          <path
            className={styles["landing"]}
            data-clash={placing.clash === undefined ? undefined : ""}
            d={stream.path(placing.start, placing.start + placing.task.minutes)}
          />
        )}
        {[...HOURS, DAY_END / 60].map((hour) => {
          const { x, y, out } = stream.at(hour * 60)
          return (
            <text key={hour} x={x + out.x * 40} y={y + out.y * 38 + 4}>
              {hour}
            </text>
          )
        })}
      </svg>
      <ol aria-label="Tasks in the stream">
        {placed.map((task, index) => {
          const { x, y } = stream.at(task.start + task.minutes / 2)
          const size = pebbleSize(task.minutes)
          const over = cards[index]?.over === true
          return (
            <li
              key={task.id}
              className={styles["resting"]}
              data-slot-of={task.id}
              style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }}
            >
              <TaskButton
                {...shared}
                task={task}
                actions={actionsOf(task)}
                onChoose={() => planner.select(task.id)}
                className={styles["rock"]}
                data-running={planner.running && planner.timed?.id === task.id ? "" : undefined}
                data-lifted={
                  drag.dragged?.task.id === task.id || placing?.task.id === task.id ? "" : undefined
                }
                onPointerDown={(event) => drag.begin(event, task)}
              >
                <Pebble {...task} size={size} />
                <span
                  className={styles["name"]}
                  data-over={over ? "" : undefined}
                  data-done={task.done ? "" : undefined}
                  style={
                    {
                      "--gap": `${Math.max(0, 31 - size / 2)}px`,
                      "--shift": `${Math.max(0, 60 - x) - Math.max(0, x + 60 - width)}px`,
                    } as CSSProperties
                  }
                >
                  {task.title}
                  <span className="spoken">
                    , {clockSpan(task.start, task.minutes)}
                    {task.done ? ", done" : ""}
                  </span>
                </span>
              </TaskButton>
            </li>
          )
        })}
      </ol>
      <div
        className={styles["now"]}
        style={{ transform: `translate(${now.x}px, ${now.y}px)` }}
        aria-hidden="true"
      >
        <span style={{ translate: `calc(-50% + ${now.out.x * 34}px) ${now.out.y * 36 - 11}px` }}>
          {clockTime(clock.now)}
        </span>
      </div>
      {placing === undefined || landing === undefined ? null : (
        <div
          className={styles["drop"]}
          data-clash={placing.clash === undefined ? undefined : ""}
          style={{ transform: `translate(${landing.x}px, ${landing.y}px)` }}
          {...placement.sliderProps}
        >
          <span
            style={{
              width: pebbleSize(placing.task.minutes),
              height: pebbleSize(placing.task.minutes),
              borderRadius: pebbleShape(placing.task.title),
            }}
          />
          <strong>{placing.clash === undefined ? clockTime(placing.start) : "Taken"}</strong>
        </div>
      )}
    </>
  )
}

/** The places the pebbles of a task settle in, row by row from the bottom of the jar. */
const HEAP = Array.from({ length: 16 }, (_, index) => {
  const row = Math.floor(index / 4)
  return {
    x: 45 + (index % 4) * 36 + (row % 2 === 0 ? 0 : 9) - (index % 3) * 2,
    y: 207 - row * 31 + (index % 2) * 3,
    size: 31 + (index % 3) * 2,
  }
})
const WATER_TOP = 66
const WATER_FLOOR = 228

function Jar({ planner }: { readonly planner: Planner }) {
  const task = focusTaskOf(planner)
  if (task === undefined)
    return (
      <section className={styles["jar"]} aria-labelledby="jar-title">
        <h2 id="jar-title">The jar</h2>
        <p>Pick a pebble and start its focus: it settles in here, and the water rises.</p>
      </section>
    )
  const running = planner.running && planner.timed?.id === task.id
  const pieces = task.minutes / STEP
  const share = progress(task)
  const left = timeLeft(task)
  const level = WATER_FLOOR - (WATER_FLOOR - WATER_TOP) * share
  return (
    <section
      className={styles["jar"]}
      aria-labelledby="jar-title"
      data-running={running ? "" : undefined}
    >
      <h2 id="jar-title">The jar</h2>
      <p className={styles["jarTask"]}>{task.title}</p>
      <svg viewBox="0 0 200 244" aria-hidden="true">
        <defs>
          <clipPath id="jar-inside">
            <path d="M28 54C28 42 40 42 44 34H156C160 42 172 42 172 54V206C172 222 164 230 148 230H52C36 230 28 222 28 206Z" />
          </clipPath>
        </defs>
        <path
          className={styles["glass"]}
          d="M28 54C28 42 40 42 44 34H156C160 42 172 42 172 54V206C172 222 164 230 148 230H52C36 230 28 222 28 206Z"
        />
        <g clipPath="url(#jar-inside)">
          <g className={styles["level"]} style={{ transform: `translateY(${level}px)` }}>
            <path
              className={styles["backWave"]}
              d="M-100 -4C-75 -4 -75 4 -50 4S-25 -4 0 -4 25 4 50 4 75 -4 100 -4 125 4 150 4 175 -4 200 -4 225 4 250 4 275 -4 300 -4V240H-100Z"
            />
          </g>
          <g key={task.id}>
            {HEAP.slice(0, pieces).map((spot, index) => (
              <g key={index} transform={`translate(${spot.x} ${spot.y})`}>
                <rect
                  className={styles["piece"]}
                  data-category={task.category}
                  style={{ "--turn": index } as CSSProperties}
                  x={-spot.size / 2}
                  y={-spot.size / 2 + 2}
                  width={spot.size}
                  height={spot.size - 5}
                  rx={spot.size / 2.3}
                />
              </g>
            ))}
          </g>
          <g className={styles["level"]} style={{ transform: `translateY(${level}px)` }}>
            <path
              className={styles["frontWave"]}
              d="M-100 4C-75 4 -75 -4 -50 -4S-25 4 0 4 25 -4 50 -4 75 4 100 4 125 -4 150 -4 175 4 200 4 225 -4 250 -4 275 4 300 4V240H-100Z"
            />
          </g>
        </g>
        <path className={styles["fullLine"]} d={`M36 ${WATER_TOP}H60`} />
        <path className={styles["shine"]} d="M42 74V170" />
        <rect className={styles["lid"]} x={38} y={14} width={124} height={20} rx={8} />
      </svg>
      <p className={styles["numerals"]} data-long={left.text.length > 5 ? "" : undefined}>
        {left.text}
      </p>
      <p className={styles["jarText"]}>
        {left.over ? "over the plan of" : "left of"} {length(task.minutes)}
      </p>
      <FocusControls planner={planner} task={task} looks={looks} />
    </section>
  )
}

function Week({ today }: { readonly today: Date }) {
  const week = pastWeek(today)
  const totals = weekTotals(week)
  const [chosen, setChosen] = useState(week.at(-1)?.key)
  const day = week.find(({ key }) => key === chosen)
  return (
    <section className={styles["week"]} aria-labelledby="week-title">
      <h2 id="week-title">The past week</h2>
      <p>
        {length(totals.focused)} focused of {length(totals.planned)} planned, {totals.done} of{" "}
        {totals.tasks} tasks done
      </p>
      <ol className={styles["stacks"]}>
        {week.map((past, column) => (
          <li key={past.key}>
            <Button aria-pressed={past.key === chosen} onClick={() => setChosen(past.key)}>
              <span className={styles["stack"]}>
                {past.tasks
                  .toSorted((a, b) => Number(a.done) - Number(b.done) || a.planned - b.planned)
                  .map((task, index, all) => (
                    <span
                      key={task.start}
                      style={{ "--turn": column + all.length - index } as CSSProperties}
                    >
                      <Pebble
                        title={task.title}
                        category={task.category}
                        size={Math.round(pebbleSize(task.planned) * 0.34 + 8)}
                        hollow={!task.done}
                      />
                    </span>
                  ))}
              </span>
              <strong>{past.short}</strong>
              <small>{clockTime(past.focused)}</small>
            </Button>
          </li>
        ))}
      </ol>
      {day === undefined ? null : (
        <div className={styles["dayCard"]} aria-live="polite">
          <h3>
            {day.weekday} {day.date}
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
      )}
      <ul className={styles["kinds"]} aria-label="Kinds of task">
        {CATEGORY_IDS.map((category) => (
          <li key={category}>
            <Pebble title={CATEGORY_LABEL[category]} category={category} size={24} />
            {CATEGORY_LABEL[category]}
          </li>
        ))}
        <li>
          <Pebble title="Not done" category="admin" size={24} hollow />
          Planned, not done
        </li>
      </ul>
    </section>
  )
}
