"use client"

import { Button } from "@base-ui/react/button"
import {
  type Icon,
  IconBottle,
  IconCheck,
  IconClockHour4,
  IconDropletDown,
  IconPlus,
  IconRipple,
  IconStack2,
  IconStackPush,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import {
  type AnimationEvent,
  type CSSProperties,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react"

import {
  BEST_DAY,
  type CategoryId,
  categoryName,
  clock,
  DAY_MINUTES,
  DAY_START,
  endOf,
  HARDEST_DAY,
  HOURS,
  isScheduled,
  leftOf,
  length,
  percent,
  type ScheduledTask,
  shareOf,
  span,
  type Task,
  timer,
  TODAY,
  WEEK,
  WEEK_CATEGORIES,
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
import { prefersCalm } from "../../../lib/tide/use-drag"
import { clashText, usePlanner } from "../../../lib/tide/use-planner"
import { useScrollStop } from "../../../lib/tide/use-scroll-stop"
import { useView } from "../../../lib/tide/use-view"

import sheet from "./vision.module.css"

/** A pebble falls when it lands, not each time the panel that holds it is shown again. */
const fallOnce = (event: AnimationEvent<HTMLElement | SVGElement>) => {
  event.currentTarget.style.animation = "none"
}

const rounded = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wdth-normal.woff2",
  variable: "--rounded",
  weight: "300 700",
  declarations: [{ prop: "font-stretch", value: "75% 125%" }],
})

const styles: Styles = { ...sheet, theme: `${sheet["theme"]} ${rounded.variable}` }

const VIEWS = ["stream", "pile", "jar", "week"] as const
type View = (typeof VIEWS)[number]

/** Below this width the pile, the stream, the jar and the week are separate views. */
const NARROW = "(max-width: 759px)"

const SPRING = "linear(0, 0.42 14%, 0.86 26%, 1.09 40%, 1.05 52%, 0.98 68%, 1.005 84%, 1)"

/** How wide a pebble is, in pixels: its area grows with its task's length. */
const sizeOf = (minutes: number) => Math.round(18 + 7.4 * Math.sqrt(minutes))

const SHAPES = [
  "54% 46% 52% 48% / 56% 50% 50% 44%",
  "46% 54% 44% 56% / 50% 58% 42% 50%",
  "58% 42% 48% 52% / 48% 46% 54% 52%",
  "50% 50% 58% 42% / 58% 44% 56% 42%",
  "44% 56% 54% 46% / 46% 54% 46% 54%",
] as const

const shapeOf = (id: string) =>
  SHAPES[
    Array.from(id, (letter) => letter.charCodeAt(0)).reduce((a, b) => a + b, 0) % SHAPES.length
  ]

const pebbleStyle = (id: string, minutes: number): CSSProperties => ({
  width: sizeOf(minutes),
  height: Math.round(sizeOf(minutes) * 0.84),
  borderRadius: shapeOf(id),
})

function Pebble({ task }: { readonly task: Task }) {
  return (
    <span
      className={styles.pebble}
      data-category={task.category}
      data-done={task.done}
      style={pebbleStyle(task.id, task.minutes)}
    >
      <CategoryIcon id={task.category} size={task.minutes < 30 ? 20 : 26} />
      {task.done ? (
        <span className={styles.tick}>
          <IconCheck aria-hidden="true" size={14} stroke={3.5} />
        </span>
      ) : null}
    </span>
  )
}

/** Lets what is left in a list spring into its new place when an item comes or goes. */
const useShift = (list: RefObject<HTMLUListElement | null>, order: string) => {
  const places = useRef(new Map<Element, number>())
  useLayoutEffect(() => {
    const items = [...(list.current?.children ?? [])]
    const before = places.current
    places.current = new Map(
      items.map((item) => [item, item instanceof HTMLElement ? item.offsetTop : 0]),
    )
    if (prefersCalm()) return
    for (const item of items) {
      const from = before.get(item)
      const to = places.current.get(item)
      if (from === undefined || to === undefined || from === to) continue
      item.animate(
        { transform: [`translateY(${from - to}px)`, "none"] },
        { duration: 620, easing: SPRING },
      )
    }
  }, [list, order])
}

function Pile() {
  const { planner } = useTide()
  const { waiting } = planner
  const list = useRef<HTMLUListElement>(null)
  useShift(list, waiting.map((task) => task.id).join())
  return (
    <section className={styles.pile} aria-labelledby="pile-title" data-shelf="">
      <header className={styles.head}>
        <h2 id="pile-title">Pile</h2>
        <TextButton onClick={planner.openAdd} data-new-task="">
          <IconPlus aria-hidden="true" size={18} stroke={2.5} />
          New task
        </TextButton>
      </header>
      {waiting.length === 0 ? (
        <p className={styles.empty}>
          The tray is empty. Add a task, or lift a pebble out of the stream.
        </p>
      ) : (
        <ul className={styles.tray} ref={list} data-scroller="">
          {waiting.map((task) => (
            <li
              key={task.id}
              data-selected={planner.selectedId === task.id}
              {...planner.dragProps(task)}
            >
              <button
                type="button"
                data-focus={task.id}
                aria-pressed={planner.selectedId === task.id}
                onClick={() => planner.select(task.id)}
              >
                <span className={styles.seat} data-grip="">
                  <Pebble task={task} />
                </span>
                <span className={styles.label}>
                  <span>{task.title}</span>
                  <span>
                    {length(task.minutes)}
                    <Hidden>
                      , {categoryName(task.category)}
                      {task.done ? ", done" : ""}
                    </Hidden>
                  </span>
                </span>
              </button>
              <IconButton
                label={`Schedule ${task.title}`}
                icon={IconDropletDown}
                onClick={() => planner.beginPlacing(task)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* The stream: its middle winds from side to side, and everything on it follows that line. */

const HOUR = 76
const LENGTH = HOURS.length * HOUR
const HALF = 66

const topOf = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR
/** The middle of the stream at a height, as a percentage of the panel's width. */
const middleAt = (y: number) => 38 + 6 * Math.sin((y / HOUR) * 1.1)

const COURSE = Array.from({ length: LENGTH / 19 + 1 }, (_, index) => {
  const y = index * 19
  return `${index === 0 ? "M" : "L"}${middleAt(y).toFixed(2)} ${y}`
}).join(" ")

/** The height of a label card, enough for two lines of name and one of time. */
const LABEL = 64

/** Where each scheduled pebble rests: beside its neighbours, with labels that never overlap. */
const restingPlaces = (tasks: ReadonlyArray<ScheduledTask>) => {
  let below = 0
  return tasks.map((task, index) => {
    const y = topOf(task.start + task.minutes / 2)
    const size = sizeOf(task.minutes)
    const aside = (index % 2 === 0 ? -1 : 1) * Math.min(26, HALF - size / 2 - 4)
    const label = Math.max(y - LABEL / 2, below)
    below = label + LABEL + 3
    return { task, y, size, aside, label: label - y }
  })
}

function Resting({
  task,
  y,
  size,
  aside,
  label,
  onPick,
}: ReturnType<typeof restingPlaces>[number] & { readonly onPick: (task: Task) => void }) {
  const { planner } = useTide()
  const running = planner.running?.id === task.id && !planner.paused
  const middle = middleAt(y)
  const height = Math.round(size * 0.84)
  return (
    <li
      className={styles.resting}
      style={{
        top: y - height / 2,
        left: `calc(${middle}% + ${aside - size / 2}px)`,
        width: size,
        height,
      }}
      data-selected={planner.selectedId === task.id}
      data-done={task.done}
      data-running={running}
      {...planner.dragProps(task)}
    >
      <button
        type="button"
        data-focus={task.id}
        aria-pressed={planner.selectedId === task.id}
        onClick={() => onPick(task)}
      >
        <Pebble task={task} />
        <span
          className={styles.label}
          style={{
            top: height / 2 + label,
            left: size / 2 - aside + HALF + 10,
            width: `calc(${100 - middle}cqi - ${HALF + 14}px)`,
          }}
        >
          <span>{task.title}</span>
          <span>
            {clock(task.start)}
            <Hidden> to {clock(endOf(task))}</Hidden>, {length(task.minutes)}
            <Hidden>
              , {categoryName(task.category)}, {percent(shareOf(task))} focused
              {task.done ? ", done" : ""}
              {running ? ", timer running" : ""}
            </Hidden>
          </span>
        </span>
      </button>
    </li>
  )
}

function Stream({
  water,
  onPick,
}: {
  readonly water: RefObject<HTMLDivElement | null>
  readonly onPick: (task: Task) => void
}) {
  const { planner } = useTide()
  const { minute, preview } = planner
  const scroller = useRef<HTMLDivElement>(null)
  const toNow = (behavior: ScrollBehavior) => {
    const area = scroller.current
    area?.scrollTo({ top: topOf(minute) - area.clientHeight * 0.38, behavior })
  }
  const opened = useRef(false)
  useEffect(() => {
    // A stream that is not on screen has no height to scroll in, so it opens when it is shown.
    if (opened.current || (scroller.current?.clientHeight ?? 0) === 0) return
    opened.current = true
    toNow("auto")
  })

  const now = topOf(minute)
  const slot = preview === null ? null : topOf(preview.start + preview.minutes / 2)
  return (
    <section className={styles.stream} aria-labelledby="stream-title">
      <header className={styles.head}>
        <h2 id="stream-title">Stream</h2>
        <TextButton onClick={() => toNow(prefersCalm() ? "auto" : "smooth")}>
          <IconClockHour4 aria-hidden="true" size={18} stroke={2.5} />
          Now
        </TextButton>
      </header>
      <div className={styles.scroller} ref={scroller} data-scroller="">
        <div className={styles.course} ref={water} style={{ height: LENGTH }}>
          <svg viewBox={`0 0 100 ${LENGTH}`} preserveAspectRatio="none" aria-hidden="true">
            <path className={styles.shore} d={COURSE} />
            <path className={styles.flow} d={COURSE} />
            <path className={styles.glint} d={COURSE} />
          </svg>
          {HOURS.map((hour) => {
            const y = topOf(hour * 60)
            return Math.abs(hour * 60 - minute) < 14 || hour * 60 === DAY_START ? null : (
              <span
                key={hour}
                className={styles.hour}
                style={{ top: y, right: `calc(${100 - middleAt(y)}% + ${HALF + 8}px)` }}
                aria-hidden="true"
              >
                {clock(hour * 60)}
              </span>
            )
          })}
          <div
            className={styles.now}
            style={{ top: now, right: `calc(${100 - middleAt(now)}% - ${HALF}px)` }}
          >
            <span>
              <Hidden>It is </Hidden>
              {clock(minute)}
            </span>
          </div>
          <ol aria-label="Scheduled tasks">
            {restingPlaces(planner.scheduled).map((place) => (
              <Resting key={place.task.id} {...place} onPick={onPick} />
            ))}
          </ol>
          {preview === null || slot === null ? null : (
            <div
              className={styles.preview}
              data-preview=""
              data-clash={preview.clash !== undefined}
              style={{ top: slot, left: `${middleAt(slot)}%` }}
              aria-hidden="true"
            >
              <span style={pebbleStyle(preview.task.id, preview.minutes)} />
              <span
                className={styles.label}
                style={{
                  left: HALF + 10,
                  width: `calc(${100 - middleAt(slot)}cqi - ${HALF + 14}px)`,
                }}
              >
                {preview.clash === undefined ? span(preview) : clashText(preview.clash)}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

/* The jar holds one small pebble for every few minutes of the task, in rows that nest. */

const JAR = { left: 26, right: 194, floor: 236, top: 62 } as const

const jarPebbles = (minutes: number) => {
  const each = minutes <= 60 ? 5 : minutes <= 120 ? 10 : 15
  const count = Math.ceil(minutes / each)
  const width = JAR.right - JAR.left
  const size = Math.min(50, Math.sqrt((width * (JAR.floor - JAR.top) * 0.8) / count))
  const across = Math.floor(width / size)
  const pebbles = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / across)
    const inRow = Math.min(across, count - row * across)
    const lean = row % 2 === 0 ? -1 : 1
    const spare = (width - inRow * size) / 2
    return {
      x: JAR.left + spare + ((index % across) + 0.5) * size + lean * Math.min(spare, 5),
      y: JAR.floor - (row + 0.5) * size * 0.84,
      turn: ((index * 47) % 50) - 25,
    }
  })
  const height = Math.ceil(count / across) * size * 0.84
  return { each, size, pebbles, height }
}

const GLASS =
  "M62 26V40C62 48 18 54 18 78V218C18 234 28 244 44 244H176C192 244 202 234 202 218V78C202 54 158 48 158 40V26"

function Jar({ task, running }: { readonly task: Task | undefined; readonly running: boolean }) {
  const { each, size, pebbles, height } = jarPebbles(task?.minutes ?? 60)
  const settled = task === undefined ? 0 : Math.floor(task.focused / 60 / each)
  const level = task === undefined ? 0 : shareOf(task) * (height + 8)
  return (
    <svg
      className={styles.jar}
      viewBox="0 0 220 256"
      data-running={running}
      data-category={task?.category}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="glass">
          <path d={`${GLASS}Z`} />
        </clipPath>
      </defs>
      <path className={styles.glassBack} d={`${GLASS}Z`} />
      <g clipPath="url(#glass)">
        <g
          className={styles.fill}
          style={{ transform: `translateY(${level === 0 ? 256 : 246 - level}px)` }}
        >
          <path
            className={styles.wave}
            d="M-110 0C-82 -7 -83 -7 -55 0S-28 7 0 0 27 -7 55 0 82 7 110 0 137 -7 165 0 192 7 220 0 247 -7 275 0 302 7 330 0V260H-110Z"
          />
        </g>
        {task === undefined
          ? null
          : pebbles.map(({ x, y, turn }, index) => (
              <g key={`${task.id}-${index}`} transform={`translate(${x} ${y}) rotate(${turn})`}>
                <ellipse
                  key={index < settled ? "settled" : "waiting"}
                  className={index < settled ? styles.settled : styles.missing}
                  onAnimationEnd={fallOnce}
                  rx={size / 2 - 2}
                  ry={size * 0.42 - 2}
                />
              </g>
            ))}
      </g>
      <path className={styles.glass} d={GLASS} />
      <rect className={styles.lip} x={54} y={12} width={112} height={16} rx={8} />
      <path className={styles.shine} d="M34 92V190" />
    </svg>
  )
}

const ACTIONS = ["done", "place", "back", "edit", "remove"] as const

function FocusJar() {
  const { task, state } = useFocusTask()
  const actionsOf = useTaskActions()
  const actions = task === undefined ? {} : actionsOf(task)
  const left = task === undefined ? "00:00" : timer(leftOf(task))
  return (
    <section className={styles.focus} aria-labelledby="jar-title">
      <header className={styles.head}>
        <h2 id="jar-title">Jar</h2>
        <RunningElsewhere />
      </header>
      <div className={styles.jarRow}>
        <Jar task={task} running={state === "running"} />
        <div>
          <p className={styles.timer} role="timer" data-long={left.length > 5}>
            <Digits text={left} />
          </p>
          {task === undefined ? (
            <p className={styles.empty}>Pick a pebble to put its task in the jar.</p>
          ) : (
            <div className={styles.chosen}>
              <h3>{task.title}</h3>
              <p>
                {state === "over"
                  ? "All of its time is in the jar"
                  : `${length(Math.floor(task.focused / 60))} of ${length(task.minutes)} in the jar`}
              </p>
              <p>{isScheduled(task) ? span(task) : "On the pile"}</p>
            </div>
          )}
        </div>
      </div>
      <FocusControls className={styles.controls} />
      {task === undefined ? null : (
        <ul className={styles.actions}>
          {ACTIONS.map((key) => {
            const action = actions[key]
            if (action === undefined) return null
            return (
              <li key={key}>
                <Button onClick={action.run}>
                  <action.icon aria-hidden="true" size={18} stroke={2.25} />
                  {action.name}
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      <FastClock />
    </section>
  )
}

function SmallPebble({ id, done = true }: { readonly id: CategoryId; readonly done?: boolean }) {
  return (
    <span className={styles.small} data-category={id} data-done={done}>
      {done ? <CategoryIcon id={id} size={14} /> : null}
    </span>
  )
}

/** Hours and minutes for a narrow column, such as 5 h 15. */
const brief = (minutes: number) => length(minutes).replace(" min", "")

function Week() {
  const view = useScrollStop<HTMLElement>()
  return (
    <section className={styles.week} aria-labelledby="week-title" ref={view}>
      <header className={styles.head}>
        <h2 id="week-title">Last week</h2>
        <p>{WEEK_NAME}</p>
      </header>
      <div className={styles.stacks} aria-hidden="true">
        {WEEK.map((day, column) => (
          <div key={day.weekday}>
            {day.tasks.map((task, index) => (
              <span
                key={task.title}
                className={styles.stacked}
                data-category={task.category}
                data-done={task.done}
                onAnimationEnd={fallOnce}
                style={{
                  width: `${Math.min(100, 54 + Math.sqrt(task.minutes) * 3.9)}%`,
                  height: 13 + Math.sqrt(task.minutes) * 1.25,
                  borderRadius: shapeOf(task.title),
                  animationDelay: `${column * 50 + index * 40}ms`,
                }}
              />
            ))}
            <span>{day.short}</span>
          </div>
        ))}
      </div>
      <p className={styles.note}>
        {WEEK_TOTALS.done} of {WEEK_TOTALS.tasks} finished, the dashed ones stayed open.{" "}
        {BEST_DAY.weekday} held most focus, {HARDEST_DAY.weekday} kept least of its plan.
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Planned</th>
            <th scope="col">Focused</th>
            <th scope="col">Done</th>
          </tr>
        </thead>
        <tbody>
          {WEEK.map((day) => (
            <tr key={day.weekday}>
              <th scope="row">{day.short}</th>
              <td>{brief(day.planned)}</td>
              <td>{brief(day.focused)}</td>
              <td>
                {day.done}/{day.tasks.length}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">All</th>
            <td>{brief(WEEK_TOTALS.planned)}</td>
            <td>{brief(WEEK_TOTALS.focused)}</td>
            <td>
              {WEEK_TOTALS.done}/{WEEK_TOTALS.tasks}
            </td>
          </tr>
        </tfoot>
      </table>
      <ul className={styles.kinds}>
        {WEEK_CATEGORIES.map(({ id, name, focused }) => (
          <li key={id}>
            <SmallPebble id={id} />
            <span>{name}</span>
            <span>{length(focused)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const TABS: ReadonlyArray<{ readonly id: View; readonly name: string; readonly icon: Icon }> = [
  { id: "pile", name: "Pile", icon: IconStackPush },
  { id: "stream", name: "Stream", icon: IconRipple },
  { id: "jar", name: "Jar", icon: IconBottle },
  { id: "week", name: "Week", icon: IconStack2 },
]

/** Vision 5, Pebbles and Jar: every task a pebble, the day a stream and the timer a jar. */
export function Vision() {
  const [view, show] = useView(VIEWS)
  const water = useRef<HTMLDivElement>(null)
  const planner = usePlanner({
    locate: (x, y) => {
      const box = water.current?.getBoundingClientRect()
      const panel = water.current?.parentElement?.getBoundingClientRect()
      if (box === undefined || panel === undefined || box.height === 0) return null
      if (x < panel.left || x > panel.right || y < panel.top - 8 || y > panel.bottom + 8)
        return null
      return DAY_START + ((y - box.top) / box.height) * DAY_MINUTES
    },
    settle: { duration: 640, easing: SPRING },
    onReach: () => {
      if (window.matchMedia(NARROW).matches) show("stream", false)
    },
  })
  const { totals, running } = planner
  const left = running === undefined ? null : timer(leftOf(running))
  const order = (id: View) => TABS.findIndex((tab) => tab.id === id)
  const slide = (id: View) => {
    document.documentElement.dataset["slide"] = order(id) > order(view) ? "next" : "back"
    show(id)
  }
  return (
    <Tide
      planner={planner}
      styles={styles}
      className={styles.page ?? ""}
      mark={(id) => <SmallPebble id={id} />}
      ghost={(task) => (
        <div className={styles.ghost}>
          <Pebble task={task} />
        </div>
      )}
    >
      <header className={styles.top}>
        <h1>
          <time dateTime={TODAY.iso}>
            {TODAY.weekday} {TODAY.day} {TODAY.month}
          </time>
        </h1>
        <p>
          {length(Math.floor(totals.focused))} of {length(totals.planned)} focused, {totals.done} of{" "}
          {totals.count} tasks done
        </p>
      </header>
      <main className={styles.main} data-view={view}>
        <Pile />
        <Stream
          water={water}
          onPick={(task) => {
            planner.select(task.id)
            if (window.matchMedia(NARROW).matches) slide("jar")
          }}
        />
        <FocusJar />
        <Week />
      </main>
      <nav className={styles.tabs} aria-label="Views">
        {TABS.map(({ id, name, icon: Mark }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "true" : undefined}
            onClick={() => slide(id)}
          >
            <Mark aria-hidden="true" size={24} stroke={2} />
            {id === "jar" && left !== null ? (
              <span>
                <Hidden>Jar, </Hidden>
                {left}
              </span>
            ) : (
              name
            )}
          </button>
        ))}
      </nav>
    </Tide>
  )
}
