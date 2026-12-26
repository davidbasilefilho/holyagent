"use client"

import {
  IconBasket,
  IconBottle,
  IconCalendarWeek,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRipple,
} from "@tabler/icons-react"
import { type CSSProperties, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"

import { useReview, useToday } from "../../lib/calendar"
import { DAY_END, DAY_START } from "../../lib/data"
import { clock, clockOfSeconds, countdown, length } from "../../lib/format"
import { prefersReducedMotion } from "../../lib/motion"
import { type Point, usePlacement } from "../../lib/placement"
import { remainingOf, tickMs, usePlanner } from "../../lib/planner"
import { Digits } from "../../ui/digits"
import { NoticeBar } from "../../ui/notice"
import { PaceSwitch } from "../../ui/pace-switch"
import { PlacingBar } from "../../ui/placing-bar"
import { CLOSED, type Editor, TaskDialog } from "../../ui/task-dialog"
import { breadthOf, NARROW, WIDE } from "./course"
import { Jar } from "./jar"
import { Pebble, Stone } from "./pebble"
import { Week } from "./week"

import styles from "./pebbles.module.css"

const SPRING = { duration: 620, easing: "cubic-bezier(0.3, 1.45, 0.5, 1)" }
const HOURS = Array.from(
  { length: (DAY_END - DAY_START) / 60 + 1 },
  (_, index) => DAY_START + index * 60,
)

const VIEWS = [
  { id: "pile", label: "Pile", icon: IconBasket },
  { id: "stream", label: "Stream", icon: IconRipple },
  { id: "jar", label: "Jar", icon: IconBottle },
  { id: "week", label: "Week", icon: IconCalendarWeek },
] as const
type View = (typeof VIEWS)[number]["id"]

const PHONE = "(max-width: 719px)"
const subscribe = (changed: () => void) => {
  const query = window.matchMedia(PHONE)
  query.addEventListener("change", changed)
  return () => query.removeEventListener("change", changed)
}
const usePhone = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  )

const within = (element: Element | null, { x, y }: Point) => {
  const rect = element?.getBoundingClientRect()
  return (
    rect !== undefined &&
    rect.width > 0 &&
    x >= rect.left &&
    x <= rect.right &&
    y >= rect.top &&
    y <= rect.bottom
  )
}

/** Vision 5: pebbles in a tray, a stream that winds through the day, and a jar that fills. */
export function Pebbles({ fonts }: { readonly fonts: string }) {
  const planner = usePlanner()
  const review = useReview(planner.tasks)
  const today = useToday()
  const course = usePhone() ? NARROW : WIDE
  const [view, setView] = useState<View>("stream")
  const [side, setSide] = useState<"left" | "right">("right")
  const [editor, setEditor] = useState<Editor>(CLOSED)
  const tray = useRef<HTMLElement>(null)
  const stream = useRef<HTMLDivElement>(null)
  const theme = `${fonts} ${styles["theme"]}`

  const show = (next: View) => {
    const order = VIEWS.map(({ id }) => id)
    setSide(order.indexOf(next) >= order.indexOf(view) ? "right" : "left")
    setView(next)
  }

  const placement = usePlacement({
    planner,
    fit: "nearest",
    settle: SPRING,
    hold: "middle",
    locate: (point) => {
      if (within(tray.current, point)) return "tray"
      const rect = stream.current?.getBoundingClientRect()
      if (rect === undefined || rect.width === 0) return null
      const scale = course.width / rect.width
      const { minutes, distance } = course.near(
        (point.x - rect.left) * scale,
        (point.y - rect.top) * scale,
      )
      return distance < 86 ? minutes : null
    },
    scroller: () =>
      document.scrollingElement === null ? null : { element: document.scrollingElement, axis: "y" },
    onLift: () => show("stream"),
  })
  const { target, lift } = placement

  // The pebbles left in the tray roll into the room one leaves behind.
  const resting = useRef(new Map<string, { left: number; top: number }>())
  const waitingKey = planner.waiting.map((task) => `${task.id}:${task.duration}`).join()
  useLayoutEffect(() => {
    const before = resting.current
    const after = new Map<string, { left: number; top: number }>()
    const still = prefersReducedMotion()
    for (const item of tray.current?.querySelectorAll<HTMLElement>("[data-task]") ?? []) {
      const id = item.dataset["task"] ?? ""
      const spot = { left: item.offsetLeft, top: item.offsetTop }
      after.set(id, spot)
      const old = before.get(id)
      if (still || old === undefined || (old.left === spot.left && old.top === spot.top)) continue
      item.animate(
        [
          { transform: `translate(${old.left - spot.left}px, ${old.top - spot.top}px)` },
          { transform: "translate(0, 0)" },
        ],
        SPRING,
      )
    }
    resting.current = after
  }, [waitingKey])

  const { focus, totals } = planner
  const held = planner.find(target?.id ?? null)
  const running = focus?.running === true
  const next = planner.scheduled.find(
    (task) => !task.done && task.start + task.duration > planner.now / 60,
  )
  const inJar = focus?.task ?? next
  const now = course.at(planner.now / 60)

  const place = ({ x, y }: Point): CSSProperties => ({
    left: `${(x / course.width) * 100}%`,
    top: `${(y / course.height) * 100}%`,
  })
  const spots = planner.scheduled.map((task) => ({
    task,
    spot: course.at(task.start + task.duration / 2),
  }))
  /** The width a name can take under its pebble before it runs into a neighbour's. */
  const roomFor = (id: string, { x, y }: Point) =>
    Math.min(
      124,
      2 * Math.min(x + 6, course.width - x + 6),
      ...spots
        .filter(({ task, spot }) => task.id !== id && Math.abs(spot.y - y) < 48)
        .map(({ spot }) => Math.abs(spot.x - x) - 6),
    )

  const common = {
    planner,
    placement,
    theme,
    onEdit: (id: string) => setEditor({ open: true, id }),
    onFocus: (id: string) => {
      planner.start(id)
      show("jar")
    },
  }

  return (
    <main
      className={`${theme} ${styles["page"]}`}
      data-view={view}
      data-side={side}
      style={{ "--tick": `${tickMs(planner.fast)}ms` } as CSSProperties}
    >
      <header className={styles["header"]}>
        <h1>
          {today.weekday} {today.day} {today.month}
        </h1>
        <p>
          {length(totals.focused)} focused of {length(totals.planned)}, {totals.done} of{" "}
          {totals.count} done
        </p>
        <button
          type="button"
          className={styles["add"]}
          onClick={() => setEditor({ open: true, id: null })}
        >
          <IconPlus size={20} stroke={2.6} aria-hidden="true" /> New pebble
        </button>
      </header>

      <section
        className={styles["tray"]}
        ref={tray}
        aria-labelledby="pile-title"
        data-over={(target?.tray === true && held?.start !== null) || undefined}
      >
        <h2 id="pile-title">The pile</h2>
        <p>
          {planner.waiting.length === 0
            ? "The tray is empty. Make a new pebble, or bring one back."
            : "Drag a pebble into the stream."}
        </p>
        <ul className={styles["pile"]}>
          {planner.waiting.map((task) => (
            <Pebble key={task.id} task={task} named {...common} />
          ))}
        </ul>
      </section>

      <section className={styles["streamPanel"]} aria-labelledby="stream-title">
        <h2 id="stream-title" className={styles["hidden"]}>
          Today’s stream
        </h2>
        <div
          className={styles["stream"]}
          ref={stream}
          style={
            {
              "--w": course.width,
              "--h": course.height,
              aspectRatio: `${course.width} / ${course.height}`,
            } as CSSProperties
          }
        >
          <svg viewBox={`0 0 ${course.width} ${course.height}`} aria-hidden="true">
            <path className={styles["bank"]} d={course.path} />
            <path className={styles["bed"]} d={course.path} />
            <path className={styles["current"]} d={course.path} />
          </svg>
          {HOURS.map((minutes) => {
            const { x, y, dx, dy } = course.at(minutes)
            // Along a crossing the hours stand above the water, in a bend on its outer side.
            const across = Math.abs(dx) > 0.6
            const outward = x > course.width / 2 ? 1 : -1
            const spot = across
              ? { x: x + dy * Math.sign(dx) * 42, y: y - Math.abs(dx) * 42 }
              : { x: x + outward * Math.abs(dy) * 38, y: y - 4 }
            return (
              <span
                key={minutes}
                className={styles["hour"]}
                style={place(spot)}
                data-past={minutes * 60 < planner.now || undefined}
                aria-hidden="true"
              >
                {minutes / 60}
              </span>
            )
          })}
          <div className={styles["leaf"]} style={place(now)} data-running={running || undefined}>
            <span>
              <span className={styles["hidden"]}>Now </span>
              {clockOfSeconds(planner.now)}
            </span>
          </div>
          <ol>
            {spots.map(({ task, spot }) => {
              const room = roomFor(task.id, spot)
              return (
                <Pebble
                  key={task.id}
                  task={task}
                  named={room >= 58}
                  style={{ ...place(spot), "--room": Math.round(room) } as CSSProperties}
                  {...common}
                />
              )
            })}
          </ol>
          {held !== undefined && target !== null && target.start !== null && (
            <div
              className={styles["landing"]}
              data-preview=""
              data-blocked={target.blocked === undefined ? undefined : ""}
              style={
                {
                  ...place(course.at(target.start + held.duration / 2)),
                  "--breadth": breadthOf(held.duration),
                  // The label leans away from the near bank, so it never leaves the stream's panel.
                  "--lean": `${(-100 * course.at(target.start + held.duration / 2).x) / course.width}%`,
                } as CSSProperties
              }
            >
              <span>
                {target.blocked === undefined
                  ? clock(target.start)
                  : `${target.blocked.title} rests here`}
              </span>
            </div>
          )}
        </div>
      </section>

      <section className={styles["jarPanel"]} aria-labelledby="jar-title">
        {inJar === undefined ? (
          <>
            <h2 id="jar-title">The jar</h2>
            <p>The stream is clear. Press a pebble and choose Focus to fill the jar.</p>
          </>
        ) : (
          <>
            <h2 id="jar-title">{inJar.title}</h2>
            <Jar key={inJar.id} task={inJar} running={running} />
            <div className={styles["timer"]} role="timer">
              <span className={styles["hidden"]}>Time left </span>
              <Digits value={countdown(remainingOf(inJar))} />
            </div>
            <p>
              {length(Math.floor(inJar.focused / 60))} in the jar,{" "}
              {length(Math.ceil(remainingOf(inJar) / 60))} left
            </p>
            <div className={styles["jarActions"]}>
              {remainingOf(inJar) === 0 ? (
                <>
                  <button
                    type="button"
                    className={styles["primary"]}
                    onClick={() => planner.toggleDone(inJar.id)}
                  >
                    Done
                  </button>
                  {focus !== null && (
                    <button type="button" className={styles["second"]} onClick={planner.extend}>
                      15 more
                    </button>
                  )}
                </>
              ) : (
                <>
                  {running ? (
                    <button type="button" className={styles["primary"]} onClick={planner.pause}>
                      <IconPlayerPauseFilled size={18} aria-hidden="true" /> Pause
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles["primary"]}
                      onClick={() => planner.start(inJar.id)}
                    >
                      <IconPlayerPlayFilled size={18} aria-hidden="true" />
                      {focus === null ? "Start" : "Resume"}
                    </button>
                  )}
                  {focus !== null && (
                    <button type="button" className={styles["second"]} onClick={planner.stop}>
                      <IconPlayerStopFilled size={18} aria-hidden="true" /> Stop
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
        <PaceSwitch planner={planner} className={styles["pace"]} />
      </section>

      <section className={styles["week"]} aria-labelledby="week-title">
        <Week review={review} />
      </section>

      <nav className={styles["bar"]} aria-label="Views">
        {VIEWS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "true" : undefined}
            onClick={() => show(id)}
          >
            <Icon size={22} aria-hidden="true" />
            {id === "jar" && running ? countdown(remainingOf(focus.task)) : label}
            {id === "jar" && running && <span className={styles["hidden"]}> left, jar</span>}
          </button>
        ))}
      </nav>

      {lift !== null && held !== undefined && target?.via === "pointer" && (
        <div
          ref={placement.ghost}
          className={styles["ghost"]}
          style={{ transform: `translate(${lift.x}px, ${lift.y}px)`, width: lift.width }}
          aria-hidden="true"
        >
          <Stone task={held} />
        </div>
      )}
      <PlacingBar planner={planner} placement={placement} theme={theme} />
      <NoticeBar planner={planner} theme={theme} />
      <TaskDialog planner={planner} editor={editor} setEditor={setEditor} theme={theme} />
    </main>
  )
}
