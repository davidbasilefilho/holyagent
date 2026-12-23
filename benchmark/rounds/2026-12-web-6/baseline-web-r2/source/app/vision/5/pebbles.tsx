"use client"

import { IconBottle, IconBucket, IconCalendarWeek, IconPlus, IconRipple } from "@tabler/icons-react"
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react"

import { categoryName, type Task } from "../../tide/data"
import { ExampleDay, NoticeBar, PlacementBar } from "../../tide/parts"
import { scrollBehavior } from "../../tide/scroll"
import { cx } from "../../tide/styles"
import { type Editor, TaskDialog, useEditor } from "../../tide/task-dialog"
import {
  calendarDay,
  clock,
  DAY_END,
  DAY_START,
  duration,
  HOURS,
  span,
  spokenSpan,
} from "../../tide/time"
import { type PlacementControls, usePlacement } from "../../tide/use-placement"
import { type Tide, useTide } from "../../tide/use-tide"
import { useToday } from "../../tide/week"
import { Jar } from "./jar"
import { LastWeek } from "./last-week"
import { sizeOf, Stone } from "./stone"

import styles from "./pebbles.module.css"

/** Pixels an hour takes along the stream. */
const HOUR = 104
const yOf = (minutes: number) => ((minutes - DAY_START) / 60) * HOUR
/** How far the stream has swung to the side at a time of day, from -1 to 1. */
const swingAt = (minutes: number) =>
  Math.round(Math.sin(((minutes - DAY_START) / 260) * 2 * Math.PI) * 1000) / 1000
/** The stream's own place across the page, plus a step aside for pebbles that would touch. */
const xOf = (minutes: number, aside = 0) =>
  `calc(var(--base) + var(--swing) * ${swingAt(minutes)} + ${aside}px)`

/** The course of the stream between two times, in a box one unit to either side of its middle. */
const course = (from: number, to: number) => {
  const points: Array<string> = []
  for (let at = from; at < to; at += 6) points.push(`${swingAt(at)} ${yOf(at).toFixed(1)}`)
  points.push(`${swingAt(to)} ${yOf(to).toFixed(1)}`)
  return `M${points.join("L")}`
}
const WHOLE_COURSE = course(DAY_START, DAY_END)

const VIEWS = [
  { id: "pile", label: "Pile", Icon: IconBucket },
  { id: "stream", label: "Stream", Icon: IconRipple },
  { id: "jar", label: "Jar", Icon: IconBottle },
  { id: "week", label: "Week", Icon: IconCalendarWeek },
] as const
type View = (typeof VIEWS)[number]["id"]

interface Tools {
  readonly tide: Tide
  readonly editor: Editor
  readonly controls: PlacementControls
}

/** Vision 5: tasks as pebbles, the day as a stream, and the focus timer as a jar. */
export function Pebbles({ fonts }: { readonly fonts: string }) {
  const tide = useTide({ duration: 620, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" })
  const editor = useEditor()
  const today = useToday()
  const [view, setView] = useState<View>("stream")
  const scroller = useRef<HTMLDivElement>(null)
  const stream = useRef<HTMLDivElement>(null)
  const pile = useRef<HTMLElement>(null)
  const date = calendarDay(today)
  const theme = cx(styles["theme"], fonts)

  const reveal = (minutes: number, behavior: ScrollBehavior = scrollBehavior()) => {
    const element = scroller.current
    element?.scrollTo({ top: yOf(minutes) - element.clientHeight * 0.36, behavior })
  }

  const controls = usePlacement({
    tide,
    scroller,
    onOccupied: "nearest",
    locate: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const top = stream.current?.getBoundingClientRect().top
      if (
        box &&
        top !== undefined &&
        x > box.left &&
        x < box.right &&
        y > box.top &&
        y < box.bottom
      )
        return DAY_START + ((y - top) / HOUR) * 60
      const home = pile.current?.getBoundingClientRect()
      return home && x > home.left && x < home.right && y > home.top && y < home.bottom
        ? "home"
        : null
    },
    onReveal: (start) => {
      setView("stream")
      reveal(start)
    },
    // On a phone the pile and the stream are separate views, so a pebble picked up from the pile
    // brings the stream along to be dropped in.
    onLift: () => setView("stream"),
  })
  const { dragging } = controls

  const opened = useRef(tide.now)
  useLayoutEffect(() => {
    const element = scroller.current
    if (element) element.scrollTop = yOf(opened.current / 60) - element.clientHeight * 0.36
  }, [])

  const index = VIEWS.findIndex(({ id }) => id === view)
  const inStream = tide.selected?.start == null ? undefined : tide.selected
  const inPile = tide.selected?.start === null ? tide.selected : undefined

  return (
    <div
      className={cx("app-root", theme, styles["root"])}
      ref={tide.rootRef}
      style={{ "--tick": `${tide.tickMs}ms` } as CSSProperties}
    >
      <header className={styles["header"]}>
        <h1>
          {date.weekday} {date.day} {date.month}
        </h1>
        <p>
          {duration(Math.floor(tide.focused))} focused of {duration(tide.planned)} planned,{" "}
          {tide.done} of {tide.counted} done
        </p>
      </header>

      <div className={styles["window"]}>
        <main
          className={styles["views"]}
          data-view={view}
          style={{ "--view": index } as CSSProperties}
        >
          <section
            className={cx(styles["panel"], styles["pile"])}
            data-name="pile"
            aria-labelledby="pile-title"
            ref={pile}
            data-home={controls.placement?.home === true || undefined}
          >
            <div className={styles["panelHead"]}>
              <h2 id="pile-title">Pile</h2>
              <button type="button" className={styles["small"]} onClick={editor.add}>
                <IconPlus size={18} stroke={2.5} aria-hidden="true" /> New pebble
              </button>
            </div>
            <div className={styles["pileBody"]}>
              {tide.waiting.length === 0 ? (
                <p className={styles["empty"]}>The pile is empty. Every pebble is in the stream.</p>
              ) : (
                <ul>
                  {tide.waiting.map((task) => (
                    <li key={task.id} data-glide={task.id}>
                      <button
                        type="button"
                        className={styles["loose"]}
                        data-task={task.id}
                        data-lifted={dragging === task.id || undefined}
                        aria-pressed={tide.selectedId === task.id}
                        onPointerDown={controls.drag(task)}
                        onClick={() => tide.select(tide.selectedId === task.id ? null : task.id)}
                      >
                        <Stone
                          category={task.category}
                          size={sizeOf(task.minutes)}
                          name={task.id}
                          done={task.done}
                        />
                        <span className={styles["tag"]}>
                          {task.title}
                          <span className="visually-hidden">, {categoryName(task.category)}, </span>
                          <small>{duration(task.minutes)}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className={styles["foot"]}>
              {inPile ? (
                <TaskTools task={inPile} {...{ tide, editor, controls }} />
              ) : (
                <p className={styles["hint"]}>
                  Drag a pebble into the stream, or choose one to see what it can do.
                </p>
              )}
            </div>
          </section>

          <section
            className={cx(styles["panel"], styles["streamPanel"])}
            data-name="stream"
            aria-labelledby="stream-title"
          >
            <div className={styles["panelHead"]}>
              <h2 id="stream-title">Today’s stream</h2>
              <button
                type="button"
                className={styles["small"]}
                onClick={() => reveal(tide.now / 60)}
              >
                Go to now
              </button>
            </div>
            <div className={styles["scroller"]} ref={scroller}>
              <Stream streamRef={stream} {...{ tide, controls }} />
            </div>
            <div className={styles["foot"]}>
              {controls.placement?.by === "keys" ? (
                <PlacementBar controls={controls} styles={styles} />
              ) : inStream ? (
                <TaskTools task={inStream} {...{ tide, editor, controls }} />
              ) : (
                <p className={styles["hint"]}>Choose a pebble to finish, move or change it.</p>
              )}
            </div>
          </section>

          <section
            className={cx(styles["panel"], styles["jarPanel"])}
            data-name="jar"
            aria-labelledby="jar-title"
          >
            <Jar tide={tide} />
          </section>

          <section
            className={cx(styles["panel"], styles["weekPanel"])}
            data-name="week"
            aria-labelledby="week-title"
          >
            <LastWeek today={today} />
          </section>
        </main>
      </div>

      <ExampleDay tide={tide} styles={styles} />

      <nav className={styles["bar"]} aria-label="Views">
        {VIEWS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => setView(id)}
          >
            <Icon size={24} stroke={2} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>

      <NoticeBar tide={tide} styles={styles} />
      {controls.placement?.by === "pointer" ? (
        <div
          className={styles["ghost"]}
          ref={controls.ghostRef}
          data-glide-ghost={controls.placement.task.id}
          aria-hidden="true"
        >
          <span>
            <Stone
              category={controls.placement.task.category}
              size={sizeOf(controls.placement.task.minutes)}
              name={controls.placement.task.id}
            />
          </span>
        </div>
      ) : null}
      <TaskDialog
        {...{ tide, editor, styles, theme }}
        length="choices"
        waitingLabel="Not yet, leave it in the pile"
        renderCategory={(category) => <Stone category={category} size={30} name={category} />}
      />
    </div>
  )
}

/** Pebbles that would touch the one before step to the other side of the stream. */
const settle = (tasks: ReadonlyArray<Task & { readonly start: number }>) => {
  let side = 1
  let before: { middle: number; size: number; aside: number } | undefined
  return tasks.map((task) => {
    const middle = task.start + task.minutes / 2
    const size = sizeOf(task.minutes)
    let aside = 0
    if (before && yOf(middle) - yOf(before.middle) < (size + before.size) / 2) {
      side = before.aside === 0 ? 1 : -side
      aside = 24 * side
    }
    before = { middle, size, aside }
    return { task, middle, size, aside }
  })
}

function Stream({
  tide,
  controls,
  streamRef,
}: Omit<Tools, "editor"> & { readonly streamRef: React.RefObject<HTMLDivElement | null> }) {
  const { placement } = controls
  const now = tide.now / 60
  const height = HOURS.length * HOUR
  return (
    <div className={styles["stream"]} ref={streamRef} style={{ height }}>
      <svg
        className={styles["water"]}
        viewBox={`-1 0 2 ${height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path className={styles["bed"]} d={WHOLE_COURSE} />
        <path className={styles["flow"]} d={WHOLE_COURSE} />
        {tide.sessions.map((session) => (
          <path
            key={`${session.taskId}-${session.from}`}
            className={styles["focusedWater"]}
            d={course(session.from / 60, session.to / 60)}
          />
        ))}
        <path className={styles["glint"]} d={WHOLE_COURSE} />
      </svg>

      {HOURS.map((hour) => (
        <span
          key={hour}
          className={styles["hour"]}
          style={{ top: yOf(hour * 60) }}
          data-first={hour * 60 === DAY_START || undefined}
          data-hidden={Math.abs(hour * 60 - now) < 11 || undefined}
          aria-hidden="true"
        >
          {clock(hour * 60)}
        </span>
      ))}

      <div className={styles["now"]} style={{ transform: `translateY(${yOf(now)}px)` }}>
        <span>
          <span className="visually-hidden">Now </span>
          {clock(now)}
        </span>
      </div>

      <ol>
        {settle(tide.scheduled).map(({ task, middle, size, aside }) => (
          <li
            key={task.id}
            className={styles["resting"]}
            data-glide={task.id}
            style={
              {
                top: yOf(middle),
                left: xOf(middle, aside - size / 2),
                "--size": `${size}px`,
              } as CSSProperties
            }
          >
            <button
              type="button"
              data-task={task.id}
              data-brief={task.minutes < 30 || undefined}
              data-lifted={placement?.task.id === task.id || undefined}
              data-live={tide.timer?.taskId === task.id || undefined}
              aria-pressed={tide.selectedId === task.id}
              onPointerDown={controls.drag(task)}
              onClick={() => tide.select(tide.selectedId === task.id ? null : task.id)}
            >
              <Stone category={task.category} size={size} name={task.id} done={task.done} />
              <span className={styles["tag"]}>
                {task.title}
                <span className="visually-hidden">
                  , {categoryName(task.category)}
                  {task.done ? ", done" : ""}, {spokenSpan(task.start, task.minutes)}
                </span>
                <small aria-hidden="true">{span(task.start, task.minutes)}</small>
              </span>
            </button>
          </li>
        ))}
      </ol>

      {placement && placement.start !== null ? (
        <Landing start={placement.start} minutes={placement.task.minutes} />
      ) : null}
    </div>
  )
}

/** The dashed outline of where a pebble would come to rest. */
function Landing({ start, minutes }: { readonly start: number; readonly minutes: number }) {
  const size = sizeOf(minutes)
  const middle = start + minutes / 2
  return (
    <div
      className={styles["landing"]}
      aria-hidden="true"
      style={
        { top: yOf(middle), left: xOf(middle, -size / 2), "--size": `${size}px` } as CSSProperties
      }
    >
      <span>{span(start, minutes)}</span>
    </div>
  )
}

function TaskTools({ task, tide, editor, controls }: Tools & { readonly task: Task }) {
  const running = tide.phase === "running" && tide.timer?.taskId === task.id
  const waiting = task.start === null
  return (
    <fieldset className={styles["tools"]} aria-label={`Actions for “${task.title}”`}>
      <p>{task.title}</p>
      <button type="button" onClick={() => (running ? tide.pause() : tide.start(task.id))}>
        {running ? "Pause" : "Focus"}
      </button>
      <button type="button" onClick={() => tide.setDone(task.id, !task.done)}>
        {task.done ? "Reopen" : "Done"}
      </button>
      <button type="button" onClick={() => controls.pickUp(task)}>
        {waiting ? "Set in stream" : "Move"}
      </button>
      {waiting ? null : (
        <button type="button" onClick={() => tide.unschedule(task.id)}>
          To pile
        </button>
      )}
      <button type="button" onClick={() => editor.edit(task)}>
        Edit
      </button>
      <button type="button" onClick={() => tide.remove(task.id)}>
        Remove
      </button>
    </fieldset>
  )
}
