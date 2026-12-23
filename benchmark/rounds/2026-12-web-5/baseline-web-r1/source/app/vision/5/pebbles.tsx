"use client"

import { Button } from "@base-ui/react/button"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconBottle,
  IconCalendarWeek,
  IconCheck,
  IconPlus,
  IconRipple,
  IconStack2,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { actionsFor, CATEGORY_ICON } from "../../tide/actions"
import { type Carrying, useCarry } from "../../tide/carry"
import { type Category, type Task, TODAY } from "../../tide/data"
import { type Editing, FastClock, NoticeLine, PlacementBar, TaskDialog } from "../../tide/parts"
import {
  blankDraft,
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
import { Jar } from "./jar"

import styles from "./pebbles.module.css"

const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-fredoka",
  fallback: ["Arial Rounded MT Bold", "Nunito", "sans-serif"],
})

const theme = `${fredoka.variable} ${styles["theme"]}`

/** The length of an hour of the stream in pixels. */
const HOUR = 120

/** How far the stream swings to either side of its middle, and half its width. */
const SWING = 28
const HALF = 54

/** The room above the first hour. */
const SPRING = 24

const SPRINGY =
  "linear(0, 0.035 2%, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.077 20%, 1.149 24.3%, 1.163 27%, 1.129 32.8%, 1.051 39.6%, 0.991 46%, 0.974 53.8%, 0.997 69.8%, 1.004 83.8%, 1)"

const topOf = (minutes: number) => SPRING + ((minutes - DAY_START) / 60) * HOUR

/** How far the middle of the stream lies from the middle of its bed at a time of day. */
const bendAt = (minutes: number) => Math.sin(((minutes - DAY_START) / 60) * 1.9) * SWING

const STREAM_HEIGHT = topOf(DAY_END) + SPRING

/** The water of the stream: down along one bank and back up along the other. */
const streamPath = (half: number) => {
  const steps = Array.from({ length: Math.ceil(STREAM_HEIGHT / 12) + 1 }, (_, index) => index * 12)
  const at = (y: number) => 128 + bendAt(DAY_START + ((y - SPRING) / HOUR) * 60)
  const right = steps.map((y) => `${(at(y) + half).toFixed(1)} ${y}`)
  const left = steps.toReversed().map((y) => `${(at(y) - half).toFixed(1)} ${y}`)
  return `M${[...right, ...left].join(" L")} Z`
}

const WATER = streamPath(HALF)
const DEEP = streamPath(HALF - 16)

const VIEWS = [
  { id: "pile", name: "Pile", icon: <IconStack2 size={24} aria-hidden="true" /> },
  { id: "stream", name: "Stream", icon: <IconRipple size={24} aria-hidden="true" /> },
  { id: "jar", name: "Jar", icon: <IconBottle size={24} aria-hidden="true" /> },
  { id: "week", name: "Week", icon: <IconCalendarWeek size={24} aria-hidden="true" /> },
] as const

type View = (typeof VIEWS)[number]["id"]

function Mark({ category, size = 20 }: { readonly category: Category; readonly size?: number }) {
  const Icon = CATEGORY_ICON[category]
  return <Icon size={size} stroke={2} aria-hidden="true" />
}

/** One of four stone shapes, always the same one for a task. */
const shapeOf = (id: string) =>
  [...id.matchAll(/./g)].reduce((sum, [character]) => sum + character.charCodeAt(0), 0) % 4

function Pebble({
  task,
  width,
  height,
}: {
  readonly task: Task
  readonly width: number
  readonly height: number
}) {
  return (
    <span
      className={styles["pebble"]}
      data-category={task.category}
      data-shape={shapeOf(task.id)}
      style={{ width, height }}
    >
      <span className={styles["worn"]} style={{ height: `${progressOf(task) * 100}%` }} />
      <span className={styles["pebbleIcon"]}>
        {task.done ? (
          <IconCheck size={Math.min(26, height * 0.6)} stroke={3} aria-hidden="true" />
        ) : (
          <Mark category={task.category} size={Math.min(26, height * 0.6)} />
        )}
      </span>
    </span>
  )
}

/** The width of a waiting pebble: its area grows with the time it takes. */
const sizeOf = (duration: number) => Math.round(Math.sqrt(duration) * 9.6)

interface PartProps {
  readonly tide: Tide
  readonly carrying: Carrying
}

/** The tray of waiting pebbles. When one leaves, the others roll into the room it left. */
function Tray({ tide, carrying }: PartProps) {
  const list = useRef<HTMLUListElement>(null)
  const places = useRef(new Map<string, { readonly x: number; readonly y: number }>())
  const { waiting } = tide

  useLayoutEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const before = places.current
    const after = new Map<string, { readonly x: number; readonly y: number }>()
    for (const element of list.current?.querySelectorAll<HTMLElement>("li") ?? []) {
      const id = element.dataset["id"] ?? ""
      const now = { x: element.offsetLeft, y: element.offsetTop }
      after.set(id, now)
      const was = before.get(id)
      if (still || was === undefined || (was.x === now.x && was.y === now.y)) continue
      element.animate(
        [{ transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)` }, { transform: "none" }],
        { duration: 700, easing: SPRINGY },
      )
    }
    places.current = after
  }, [waiting])

  return (
    <ul ref={list} className={styles["heap"]}>
      {waiting.map((task) => (
        <li key={task.id} data-id={task.id}>
          <button
            type="button"
            data-task={task.id}
            data-lands={task.id}
            data-held={carrying.carry?.task.id === task.id || undefined}
            className={styles["waiting"]}
            aria-pressed={tide.selected === task.id}
            onPointerDown={(event) => carrying.press(event, task)}
            onClick={() => tide.select(task.id)}
          >
            <Pebble
              task={task}
              width={sizeOf(task.duration) * 1.12}
              height={sizeOf(task.duration) * 0.88}
            />
            <span className={styles["label"]}>
              <span className={styles["labelTitle"]}>{task.title}</span>
              <span className={styles["labelTime"]}>
                {lengthText(task.duration)}
                {task.done ? ", done" : ""}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

const inStream = (minutes: number, away = 0) => `calc(var(--middle) + ${bendAt(minutes) + away}px)`

/** A pebble resting in the stream at its hour, with its name on the bank. */
function Resting({ task, tide, carrying }: PartProps & { readonly task: Task }) {
  const start = task.start ?? DAY_START
  const height = (task.duration / 60) * HOUR
  const middle = start + task.duration / 2
  return (
    <li
      style={{ top: topOf(start), height }}
      data-held={carrying.carry?.task.id === task.id || undefined}
    >
      <button
        type="button"
        data-task={task.id}
        data-lands={task.id}
        className={styles["resting"]}
        style={{ left: inStream(middle, -HALF) }}
        data-short={task.duration <= 15 || undefined}
        data-long={task.duration >= 60 || undefined}
        aria-pressed={tide.selected === task.id}
        onPointerDown={(event) => carrying.press(event, task)}
        onClick={() => tide.select(task.id)}
      >
        <span className={styles["bed"]}>
          <Pebble task={task} width={Math.min(94, 34 + task.duration * 0.9)} height={height - 5} />
        </span>
        <span className={styles["label"]}>
          <span className={styles["labelTitle"]}>{task.title}</span>
          <span className={styles["labelTime"]}>
            {spanText(start, task.duration)}
            {task.done ? ", done" : ""}
          </span>
        </span>
      </button>
    </li>
  )
}

function Stream({
  tide,
  carrying,
  bed,
}: PartProps & { readonly bed: RefObject<HTMLDivElement | null> }) {
  const { carry } = carrying
  return (
    <div ref={bed} className={styles["bedOfStream"]} style={{ height: STREAM_HEIGHT }}>
      <svg className={styles["water"]} width="256" height={STREAM_HEIGHT} aria-hidden="true">
        <path d={WATER} className={styles["shallow"]} />
        <path d={DEEP} className={styles["deep"]} />
      </svg>
      {[...HOURS, DAY_END / 60].map((hour) => (
        <span
          key={hour}
          className={styles["hour"]}
          style={{ top: topOf(hour * 60), left: inStream(hour * 60, -HALF) }}
          aria-hidden="true"
        >
          {clockText(hour * 60)}
        </span>
      ))}
      <span
        className={styles["now"]}
        data-running={tide.running || undefined}
        style={{ top: topOf(tide.now), left: inStream(tide.now, -HALF) }}
        aria-hidden="true"
      >
        <span>{clockText(tide.now)}</span>
      </span>
      <ol className={styles["inStream"]}>
        {tide.scheduled.map((task) => (
          <Resting key={task.id} task={task} tide={tide} carrying={carrying} />
        ))}
      </ol>
      {carry?.spot ? (
        <span
          className={styles["place"]}
          data-fits={carry.spot.fits || undefined}
          style={{
            top: topOf(carry.spot.start),
            height: (carry.task.duration / 60) * HOUR,
            left: inStream(carry.spot.start + carry.task.duration / 2, -HALF),
          }}
          aria-hidden="true"
        >
          <span
            style={{
              width: Math.min(94, 34 + carry.task.duration * 0.9),
              height: (carry.task.duration / 60) * HOUR - 5,
            }}
          />
          <strong>
            {carry.spot.clash === null
              ? clockText(carry.spot.start)
              : `No room by ${carry.spot.clash.title}`}
          </strong>
        </span>
      ) : null}
    </div>
  )
}

/** The jar with its timer and controls. */
function JarPart({ tide }: { readonly tide: Tide }) {
  const { subject, running, open } = tide
  const spent = subject !== null && !subject.done && secondsLeft(subject) === 0
  return (
    <>
      <h2 id="jar-title" className={styles["title"]}>
        {subject === null ? "An empty jar" : subject.title}
      </h2>
      <Jar task={subject} running={running} />
      <div className={styles["timerCard"]}>
        <p
          className={styles["timer"]}
          role="timer"
          aria-label={subject === null ? "Time left" : `Time left on ${subject.title}`}
        >
          {timerText(subject === null ? 0 : secondsLeft(subject))}
        </p>
        <p className={styles["quiet"]}>
          {subject === null
            ? "Select a pebble to start on it."
            : `${Math.floor(subject.focused / 60)} of ${subject.duration} min in the jar`}
        </p>
      </div>
      <div className={styles["jarButtons"]}>
        {spent ? (
          <Button className={styles["primary"]} onClick={tide.extend}>
            Add 15 min
          </Button>
        ) : (
          <Button
            className={styles["primary"]}
            focusableWhenDisabled
            disabled={subject === null || subject.done}
            onClick={() => {
              if (running) tide.pause()
              else if (subject !== null) tide.start(subject.id)
            }}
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
      </div>
    </>
  )
}

const stoneHeight = (duration: number) => 7 + duration * 0.25

/** The past week: a stack for each day, a pebble for each task done, an outline for the rest. */
function WeekPart({ tide }: { readonly tide: Tide }) {
  const all = totalsOf(tide.week.flatMap((day) => day.tasks))
  return (
    <>
      <h2 id="week-title" className={styles["title"]}>
        The past week
      </h2>
      <p className={styles["quiet"]}>
        {lengthText(all.focused)} focused of {lengthText(all.planned)}, {all.done} of {all.count}{" "}
        tasks done
      </p>
      <Tabs.Root defaultValue="tue">
        <Tabs.List className={styles["stacks"]} aria-label="Days of the past week">
          {tide.week.map((day, order) => (
            <Tabs.Tab key={day.id} value={day.id} className={styles["stack"]}>
              <span className={styles["stones"]} aria-hidden="true">
                {day.tasks
                  .toSorted((one, other) => Number(other.done) - Number(one.done))
                  .map((task, index) => {
                    const height = stoneHeight(task.duration)
                    return (
                      <span
                        key={task.id}
                        className={styles["stone"]}
                        data-category={task.category}
                        data-done={task.done || undefined}
                        style={{ height, "--drop": order * 2 + index } as CSSProperties}
                      >
                        {task.done && height >= 14 ? (
                          <Mark category={task.category} size={11} />
                        ) : null}
                      </span>
                    )
                  })}
              </span>
              <span className={styles["stackDay"]}>{day.short}</span>
              <span className={styles["stackTime"]}>{figureText(totalsOf(day.tasks).focused)}</span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {tide.week.map((day) => {
          const totals = totalsOf(day.tasks)
          return (
            <Tabs.Panel key={day.id} value={day.id} className={styles["dayCard"]}>
              <h3>
                {day.name} {day.date}
              </h3>
              <p>
                {lengthText(totals.focused)} focused of {lengthText(totals.planned)} planned,{" "}
                {totals.done} of {totals.count} done
              </p>
              <ul>
                {day.tasks.map((task) => (
                  <li key={task.id}>
                    <span
                      className={styles["dot"]}
                      data-category={task.category}
                      data-done={task.done || undefined}
                    >
                      <Mark category={task.category} size={14} />
                    </span>
                    {task.title}
                    {task.done ? null : <span className="visually-hidden">, not done</span>}
                  </li>
                ))}
              </ul>
            </Tabs.Panel>
          )
        })}
      </Tabs.Root>
    </>
  )
}

/** Vision 5, Pebbles and jar: tasks as pebbles, the day as a stream and the timer as a jar. */
export function Pebbles() {
  const tide = useTide()
  const [view, setView] = useState<View>("stream")
  const [editing, setEditing] = useState<Editing | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const bed = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)

  const carrying = useCarry({
    tasks: tide.tasks,
    clock: tide.clock,
    match: "near",
    hold: "middle",
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const stream = bed.current?.getBoundingClientRect()
      if (!box || !stream || x < box.left || x > box.right || y < box.top || y > box.bottom)
        return null
      return DAY_START + ((y - stream.top - SPRING) / HOUR) * 60
    },
    waitingRef: tray,
    scrollerRef: scroller,
    place: tide.place,
    shelve: tide.shelve,
    onLift: () => setView("stream"),
    landing: { duration: 800, easing: SPRINGY },
  })
  const { carry } = carrying

  const scrollTo = (minutes: number, behavior: ScrollBehavior) => {
    const element = scroller.current
    element?.scrollTo({ top: topOf(minutes) - element.clientHeight * 0.32, behavior })
  }

  useLayoutEffect(() => {
    scrollTo(tide.now, "instant")
    // Only on opening: afterwards the reader scrolls, or asks for the present with Now.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  const placed = carry?.by === "keys" ? carry.spot?.start : undefined
  useLayoutEffect(() => {
    const element = scroller.current
    if (placed === undefined || element === null) return
    const top = topOf(placed)
    if (top < element.scrollTop + 20 || top > element.scrollTop + element.clientHeight - 160)
      element.scrollTo({ top: top - element.clientHeight * 0.32, behavior: "instant" })
  }, [placed])

  const { selectedTask, totals } = tide
  const order = VIEWS.findIndex(({ id }) => id === view)

  const pane = (id: View, titleId: string, children: ReactNode) => (
    <section
      aria-labelledby={titleId}
      className={`${styles["pane"]} ${styles[id]}`}
      data-away={view !== id || undefined}
      ref={id === "pile" ? tray : undefined}
      data-over={(id === "pile" && carry?.overWaiting) || undefined}
    >
      {children}
    </section>
  )

  return (
    <div className={`${theme} ${styles["page"]}`}>
      <header className={styles["header"]}>
        <h1 className={styles["date"]}>
          {TODAY.weekday} {TODAY.date} {TODAY.month}
        </h1>
        <NoticeLine
          tide={tide}
          className={styles["notice"]}
          buttonClassName={styles["textButton"]}
          idle={
            <span>
              {totals.done} of {totals.count} done, {lengthText(totals.focused)} focused of{" "}
              {lengthText(totals.planned)}
            </span>
          }
        />
        <Button
          className={styles["add"]}
          onClick={() => setEditing({ task: null, draft: blankDraft() })}
        >
          <IconPlus size={20} stroke={3} aria-hidden="true" />
          Add task
        </Button>
      </header>

      <main className={styles["main"]}>
        <div className={styles["panes"]} style={{ "--view": order } as CSSProperties}>
          {pane(
            "pile",
            "pile-title",
            <>
              <h2 id="pile-title" className={styles["title"]}>
                Waiting pebbles
              </h2>
              <p className={styles["quiet"]}>
                {tide.waiting.length === 0
                  ? "The tray is empty. Drag a pebble here to take it out of the stream."
                  : "Bigger ones take longer. Drag one into the stream."}
              </p>
              <Tray tide={tide} carrying={carrying} />
              <FastClock tide={tide} styles={styles} />
            </>,
          )}
          {pane(
            "stream",
            "stream-title",
            <>
              <div className={styles["streamHead"]}>
                <h2 id="stream-title" className={styles["title"]}>
                  Today’s stream
                </h2>
                <Button
                  className={styles["small"]}
                  onClick={() => {
                    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
                    scrollTo(tide.now, still ? "instant" : "smooth")
                  }}
                >
                  Now
                </Button>
              </div>
              <div ref={scroller} className={styles["scroller"]}>
                <Stream tide={tide} carrying={carrying} bed={bed} />
              </div>
            </>,
          )}
          {pane("jar", "jar-title", <JarPart tide={tide} />)}
          {pane("week", "week-title", <WeekPart tide={tide} />)}
        </div>
      </main>

      <section aria-label="Selected pebble" className={styles["bar"]} data-view={view}>
        {carry?.by === "keys" ? (
          <PlacementBar carrying={carrying} styles={styles} />
        ) : selectedTask === null ? (
          <p className={styles["quiet"]}>Select a pebble to move, finish or change it.</p>
        ) : (
          <>
            <p className={styles["barTitle"]}>
              <strong>{selectedTask.title}</strong>
              <span>
                {selectedTask.start === null
                  ? `${lengthText(selectedTask.duration)}, waiting`
                  : spanText(selectedTask.start, selectedTask.duration)}
              </span>
            </p>
            <div className={styles["barButtons"]}>
              {actionsFor(selectedTask, {
                tide,
                carrying,
                edit: setEditing,
                placeName: "Drop in stream",
                shelveName: "To tray",
              })
                .filter(({ key, disabled }) => key !== "focus" && !disabled)
                .map(({ key, label, run }) => (
                  <Button key={key} className={styles["small"]} onClick={run}>
                    {label}
                  </Button>
                ))}
            </div>
          </>
        )}
      </section>

      <nav aria-label="Views" className={styles["tabs"]}>
        {VIEWS.map(({ id, name, icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            {icon}
            {name}
          </button>
        ))}
      </nav>

      {carry?.by === "pointer" ? (
        <div ref={carrying.ghostRef} className={styles["ghost"]} aria-hidden="true">
          <Pebble
            task={carry.task}
            width={sizeOf(carry.task.duration) * 1.12}
            height={sizeOf(carry.task.duration) * 0.88}
          />
        </div>
      ) : null}

      <TaskDialog
        editing={editing}
        tide={tide}
        mark={(category) => (
          <span className={styles["dot"]} data-category={category} data-done="">
            <Mark category={category} size={16} />
          </span>
        )}
        styles={styles}
        theme={theme}
        waitingName="Not yet, leave it in the tray"
        onClose={() => setEditing(null)}
      />
    </div>
  )
}
