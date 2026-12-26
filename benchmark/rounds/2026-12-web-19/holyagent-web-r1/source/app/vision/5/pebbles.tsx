"use client"

import { Checkbox } from "@base-ui/react/checkbox"
import { Tooltip } from "@base-ui/react/tooltip"
import {
  IconBottle,
  IconChartDots3,
  IconCheck,
  IconCurrentLocation,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
  IconStack2,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import {
  type CSSProperties,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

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
  STEP,
  stopwatch,
  type Task,
  totalsOf,
  waitingOf,
} from "../../tide/model"
import {
  dayNumber,
  isoDate,
  monthName,
  useMinute,
  useNow,
  useReady,
  useToday,
  useView,
  weekday,
} from "../../tide/time"
import {
  CATEGORY_ICONS,
  cx,
  Notice,
  placerProps,
  PlacingBar,
  placingOf,
  type Tools,
  ToolsLayer,
  useTimer,
  useTools,
} from "../../tide/ui"
import { type Dragging, prefersStill, useDrag } from "../../tide/use-drag"
import { type Planner, readingOf, usePlanner } from "../../tide/use-planner"
import { Jar } from "./jar"
import { COURSE, downAt, LENGTH, middleAt, outlineOf, pebbleSize, QUARTER } from "./shapes"
import { Week } from "./week"

import styles from "./pebbles.module.css"

const fredoka = localFont({
  src: "../../../node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  variable: "--font-bouncy",
})

const theme = cx(styles.theme, fredoka.variable)

const WORDS = {
  schedule: "Put in the stream",
  move: "Move in the stream",
  back: "Back to the pile",
}

/** A spring that goes a little past its end and settles back. */
const SETTLING = {
  duration: 620,
  easing: "linear(0, 0.42 12%, 0.88 26%, 1.07 38%, 1.05 48%, 0.985 64%, 1.004 82%, 1)",
}

const VIEWS = ["stream", "pile", "jar", "week"] as const
type View = (typeof VIEWS)[number]

const CHOICES = [
  { view: "pile", name: "Pile", Icon: IconStack2 },
  { view: "stream", name: "Stream", Icon: IconRipple },
  { view: "jar", name: "Jar", Icon: IconBottle },
  { view: "week", name: "Week", Icon: IconChartDots3 },
] as const

const placeOf = (view: View) => CHOICES.findIndex((choice) => choice.view === view)

/** A pebble in the candy colour of its category, with the icon of the category on it. */
function Pebble({
  category,
  minutes,
  name,
  className,
}: {
  readonly category: Category
  readonly minutes: number
  readonly name: string
  readonly className?: string | undefined
}) {
  const Icon = CATEGORY_ICONS[category]
  const { width, height } = pebbleSize(minutes)
  return (
    <span
      className={cx(styles.pebble, className)}
      data-category={category}
      style={{ width, height, borderRadius: outlineOf(name) }}
      aria-hidden="true"
    >
      <Icon size={Math.min(30, Math.round(height * 0.5))} stroke={2} />
    </span>
  )
}

/** The middle of a pebble: the pointer holds it there while it is dragged. */
const heldAt = (task: Task) => {
  const { width, height } = pebbleSize(task.minutes)
  return { x: width / 2, y: height / 2 }
}

/** Tasks as pebbles, the day as a stream and the timer as a jar. */
export function Pebbles() {
  return useReady() ? <Shore /> : <main className={cx(theme, styles.page)} />
}

function Shore() {
  const planner = usePlanner()
  const tools = useTools()
  const [view, setView] = useView<View>(VIEWS)
  const [from, setFrom] = useState<View>(view)
  const stream = useRef<HTMLDivElement>(null)
  const pile = useRef<HTMLElement>(null)

  const go = (next: View) => {
    setFrom(view)
    setView(next)
  }

  const dragging = useDrag({
    planner,
    scroller: stream,
    settling: SETTLING,
    onStart: () => {
      if (view === "pile") go("stream")
    },
    locate: ({ x, y, grabY }) => {
      const inside = (box: DOMRect | undefined) =>
        box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
      const box = stream.current?.getBoundingClientRect()
      if (box !== undefined && inside(box))
        return (
          DAY_START + ((y - grabY - box.top + (stream.current?.scrollTop ?? 0)) / QUARTER) * STEP
        )
      return inside(pile.current?.getBoundingClientRect()) ? "shelf" : null
    },
  })
  const { drag } = dragging

  return (
    <Tooltip.Provider>
      <main
        className={cx(theme, styles.page)}
        data-view={view}
        style={{ "--side": Math.sign(placeOf(view) - placeOf(from)) } as CSSProperties}
      >
        <Heading planner={planner} onAdd={() => tools.openForm(null)} />
        <Pile planner={planner} tools={tools} dragging={dragging} area={pile} />
        <Stream planner={planner} tools={tools} dragging={dragging} scroller={stream} view={view} />
        <JarPanel planner={planner} />
        <Week />
        <nav aria-label="Parts of Tide" className={styles.choices}>
          {CHOICES.map(({ view: name, name: label, Icon }) => (
            <button
              key={name}
              type="button"
              data-choice={name}
              aria-current={view === name ? "page" : undefined}
              onClick={() => go(name)}
            >
              <Icon aria-hidden="true" size={24} stroke={2} />
              {label}
            </button>
          ))}
        </nav>
        <Notice planner={planner} className={styles.notice} />
        <ToolsLayer
          planner={planner}
          tools={tools}
          theme={theme}
          words={WORDS}
          mark={(category) => (
            <span className={styles.dot} data-category={category} aria-hidden="true" />
          )}
          onPlace={() => {
            if (view !== "stream") go("stream")
          }}
        />
        {drag !== null && (
          <div ref={dragging.ghost} className={styles.ghost}>
            <Pebble
              category={drag.task.category}
              minutes={drag.task.minutes}
              name={drag.task.title}
            />
            <span className={styles.card}>
              <strong>{drag.task.title}</strong>
              <small>
                {drag.place === null
                  ? duration(drag.task.minutes)
                  : drag.place.clash === undefined
                    ? span(drag.place.start, drag.task.minutes)
                    : `No room beside ${drag.place.clash.title}`}
              </small>
            </span>
          </div>
        )}
      </main>
    </Tooltip.Provider>
  )
}

function Heading({ planner, onAdd }: { readonly planner: Planner; readonly onAdd: () => void }) {
  const now = useNow()
  const today = useToday()
  const totals = totalsOf(planner.tasks, (task) => planner.focusedAt(task, now))
  return (
    <header className={styles.top}>
      <h1>
        <time dateTime={isoDate(today)}>
          {weekday(today)} {dayNumber(today)} {monthName(today)}
        </time>
      </h1>
      <p>
        <b>{duration(totals.focused)}</b> focused of {duration(totals.planned)}, {totals.done} of{" "}
        {totals.count} done
      </p>
      <button type="button" data-add="" className={styles.main} onClick={onAdd}>
        <IconPlus aria-hidden="true" size={20} stroke={2.5} />
        Add a task
      </button>
    </header>
  )
}

/** Lets the pebbles that stay roll to their new places when one leaves the pile. */
const useShift = (list: RefObject<HTMLUListElement | null>, key: string) => {
  const places = useRef(new Map<Element, { x: number; y: number }>())
  useLayoutEffect(() => {
    const before = places.current
    const after = new Map<Element, { x: number; y: number }>()
    for (const child of list.current?.children ?? []) {
      if (!(child instanceof HTMLElement)) continue
      const here = { x: child.offsetLeft, y: child.offsetTop }
      after.set(child, here)
      const was = before.get(child)
      if (was === undefined || (was.x === here.x && was.y === here.y) || prefersStill()) continue
      child.animate(
        [{ translate: `${was.x - here.x}px ${was.y - here.y}px` }, { translate: "0 0" }],
        SETTLING,
      )
    }
    places.current = after
  }, [list, key])
}

function Pile({
  planner,
  tools,
  dragging,
  area,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly area: RefObject<HTMLElement | null>
}) {
  const waiting = waitingOf(planner.tasks)
  const list = useRef<HTMLUListElement>(null)
  useShift(list, waiting.map((task) => task.id).join(" "))
  const { drag } = dragging
  return (
    <section
      ref={area}
      className={styles.pile}
      aria-labelledby="pile-title"
      data-over={(drag?.overShelf === true && drag.task.start !== null) || undefined}
    >
      <h2 id="pile-title">The pile</h2>
      {waiting.length === 0 ? (
        <p className={styles.empty}>
          No pebbles here. Drag one back from the stream, or add a new task.
        </p>
      ) : (
        <ul ref={list}>
          {waiting.map((task) => (
            <li
              key={task.id}
              {...dragging.bind(task, heldAt(task))}
              data-lifted={drag?.task.id === task.id || undefined}
              data-done={task.done || undefined}
            >
              <button
                type="button"
                data-waiting={task.id}
                aria-haspopup="menu"
                aria-expanded={tools.menuOpen && tools.menu?.taskId === task.id}
                onClick={(event) => {
                  planner.select(task.id)
                  tools.openMenu(task.id, event.currentTarget)
                }}
                onContextMenu={tools.menuAt(task.id)}
              >
                <Pebble category={task.category} minutes={task.minutes} name={task.title} />
                <strong>{task.title}</strong>
                <small>
                  {duration(task.minutes)}
                  <span className={styles.hidden}>
                    , {CATEGORY_NAMES[task.category]}
                    {task.done && ", done"}
                  </span>
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const at = (start: number, minutes: number) => {
  const top = downAt(start)
  const { width, height } = pebbleSize(minutes)
  const left = middleAt(top + height / 2) - width / 2
  return { top, left, height: (minutes / STEP) * QUARTER }
}

function Stream({
  planner,
  tools,
  dragging,
  scroller,
  view,
}: {
  readonly planner: Planner
  readonly tools: Tools
  readonly dragging: Dragging
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly view: View
}) {
  const minute = useMinute()
  const { drag } = dragging
  const placing = placingOf(planner)
  const outline =
    drag?.place === undefined || drag.place === null
      ? placing
      : { task: drag.task, start: drag.place.start, clash: drag.place.clash }
  const preview = useRef<HTMLDivElement>(null)
  const placingStart = planner.placing?.start

  const toNow = (behavior: ScrollBehavior) => {
    const element = scroller.current
    element?.scrollTo({ top: downAt(minute) - element.clientHeight * 0.32, behavior })
  }
  const openAt = useRef(toNow)
  useEffect(() => {
    openAt.current = toNow
  })
  useEffect(() => {
    openAt.current("instant")
  }, [view])
  useEffect(() => {
    if (placingStart !== undefined) preview.current?.scrollIntoView({ block: "center" })
  }, [placingStart])

  return (
    <section className={styles.stream} aria-labelledby="stream-title">
      <header>
        <h2 id="stream-title">The stream</h2>
        <button type="button" className={styles.soft} onClick={() => toNow("smooth")}>
          <IconCurrentLocation aria-hidden="true" size={18} stroke={2} />
          Now
        </button>
      </header>
      <div className={styles.scroller} ref={scroller}>
        <div className={styles.day} style={{ height: LENGTH }}>
          <svg className={styles.water} width={240} height={LENGTH} aria-hidden="true">
            <path d={COURSE} data-part="bank" />
            <path d={COURSE} data-part="water" />
            {[-31, 33].map((beside, index) => (
              <path
                key={beside}
                d={COURSE}
                data-part="flow"
                transform={`translate(${beside} ${index * 118})`}
              />
            ))}
          </svg>
          <div aria-hidden="true">
            {HOURS.map((hour) => (
              <span
                key={hour}
                className={styles.hour}
                style={{ top: downAt(hour * 60) }}
                data-near={Math.abs(hour * 60 - minute) < 12 || undefined}
              >
                {hour}:00
              </span>
            ))}
          </div>
          {minute >= DAY_START && (
            <div className={styles.now} style={{ top: downAt(minute) }}>
              <span>
                <span className={styles.hidden}>Now </span>
                {clock(minute)}
              </span>
            </div>
          )}
          <ol aria-label="Scheduled tasks">
            {byStart(planner.tasks).map((task) => (
              <Resting
                key={task.id}
                task={task}
                planner={planner}
                tools={tools}
                dragging={dragging}
              />
            ))}
          </ol>
          {placing !== undefined && (
            <button
              type="button"
              tabIndex={-1}
              className={styles.aim}
              aria-label="Move the outline here"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect()
                planner.movePlacing(
                  DAY_START + Math.floor((event.clientY - box.top) / QUARTER) * STEP,
                )
              }}
            />
          )}
          {outline !== undefined && (
            <div
              ref={preview}
              className={styles.outline}
              style={at(outline.start, outline.task.minutes)}
              data-clash={outline.clash !== undefined || undefined}
              {...(drag === null ? placerProps(planner) : {})}
            >
              <span
                style={{
                  ...pebbleSize(outline.task.minutes),
                  borderRadius: outlineOf(outline.task.title),
                }}
              />
              {drag === null && (
                <b>{outline.clash === undefined ? clock(outline.start) : "Taken"}</b>
              )}
            </div>
          )}
        </div>
      </div>
      <PlacingBar planner={planner} className={styles.placing} />
    </section>
  )
}

/** A pebble at rest in the stream, with the stretch of water its task takes. */
function Resting({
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
  const reading = readingOf(planner, task, useNow())
  const place = at(task.start, task.minutes)
  return (
    <li
      className={styles.resting}
      style={{ top: place.top, height: place.height }}
      data-short={task.minutes <= 15 || undefined}
      data-done={task.done || undefined}
      data-selected={planner.selectedId === task.id || undefined}
      data-lifted={dragging.drag?.task.id === task.id || undefined}
    >
      <span
        className={styles.stretch}
        style={{ left: middleAt(place.top + place.height / 2) - 33 }}
        aria-hidden="true"
      >
        <span style={{ translate: `0 ${(reading.share - 1) * 100}%` }} />
      </span>
      <div
        {...dragging.bind(task, heldAt(task))}
        className={styles.held}
        data-block={task.id}
        style={{ left: place.left }}
      >
        <button
          type="button"
          data-task={task.id}
          aria-haspopup="menu"
          aria-expanded={tools.menuOpen && tools.menu?.taskId === task.id}
          onClick={(event) => {
            planner.select(task.id)
            tools.openMenu(task.id, event.currentTarget)
          }}
          onContextMenu={tools.menuAt(task.id)}
        >
          <Pebble category={task.category} minutes={task.minutes} name={task.title} />
          <span className={styles.card}>
            <strong>{task.title}</strong>
            <small>
              {span(task.start, task.minutes)}
              <span className={styles.hidden}>
                , {CATEGORY_NAMES[task.category]}
                {task.done && ", done"}
              </span>
            </small>
          </span>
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
              <IconCheck aria-hidden="true" size={14} stroke={3.5} />
            </Checkbox.Indicator>
          </span>
        </Checkbox.Root>
      </div>
    </li>
  )
}

function JarPanel({ planner }: { readonly planner: Planner }) {
  const timer = useTimer(planner)
  if (timer === undefined)
    return (
      <section className={styles.jar} aria-label="The jar">
        <h2>The jar</h2>
        <p className={styles.empty}>Every pebble is done. Add a task to fill the jar again.</p>
      </section>
    )
  const { task, state } = timer
  return (
    <section className={styles.jar} aria-labelledby="jar-title">
      <h2 id="jar-title">{task.title}</h2>
      <Jar key={task.id} task={task} focused={timer.focused} running={state === "running"} />
      <p className={styles.time} role="timer">
        {stopwatch(timer.over > 0 ? timer.over : timer.left)}
        <small>{timer.over > 0 ? "over" : "left"}</small>
      </p>
      <p className={styles.sum}>
        {Math.floor(timer.focused / 60)} of {task.minutes} min in the jar
      </p>
      <div className={styles.buttons}>
        <button type="button" data-timer="" className={styles.main} onClick={timer.press}>
          {state === "running" ? (
            <IconPlayerPauseFilled aria-hidden="true" size={20} />
          ) : (
            <IconPlayerPlayFilled aria-hidden="true" size={20} />
          )}
          {timer.label}
        </button>
        {state === "idle" ? (
          <button type="button" className={styles.soft} onClick={() => planner.toggleDone(task.id)}>
            <IconCheck aria-hidden="true" size={20} stroke={2.5} />
            {task.done ? "Not done" : "Done"}
          </button>
        ) : (
          <button type="button" className={styles.soft} onClick={planner.stop}>
            <IconPlayerStopFilled aria-hidden="true" size={20} />
            Stop
          </button>
        )}
      </div>
    </section>
  )
}
