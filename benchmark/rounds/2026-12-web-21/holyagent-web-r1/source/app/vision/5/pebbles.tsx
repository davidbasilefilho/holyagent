"use client"

import { IconBottle, IconCalendarWeek, IconPlus, IconRipple, IconStack2 } from "@tabler/icons-react"
import Link from "next/link"
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

import { categoryName, type Task } from "../../tide/content"
import { cx } from "../../tide/cx"
import { useMidnight, useReading } from "../../tide/focus"
import { hidden, IconButton, Kit } from "../../tide/kit"
import { reducedMotion } from "../../tide/motion"
import { type Scheduled, trailOf } from "../../tide/plan"
import {
  clock,
  countdown,
  dayMonth,
  duration,
  minuteOfDay,
  span,
  useSecond,
  weekday,
} from "../../tide/time"
import { type Tide, useTide } from "../../tide/use-tide"
import { useMedia, useView } from "../../tide/view"
import { Jar } from "./jar"
import { LOOK, SPRING, Stone } from "./stone"
import { BANK, type Box, type Course, courseOf, placeCards, restOf, sizeOf, WATER } from "./stream"
import { Week } from "./week"

import styles from "./pebbles.module.css"

const VIEWS = ["pile", "stream", "jar", "week"] as const
type View = (typeof VIEWS)[number]

const TABS = {
  pile: { name: "Pile", Icon: IconStack2 },
  stream: { name: "Stream", Icon: IconRipple },
  jar: { name: "Jar", Icon: IconBottle },
  week: { name: "Week", Icon: IconCalendarWeek },
} as const

const ignore = () => undefined

/** Changes the part a small screen shows, sliding the old one out and the new one in beside it. */
const slide = (update: () => void, forward: boolean) => {
  if (reducedMotion() || document.startViewTransition === undefined) {
    update()
    return
  }
  const transition = document.startViewTransition(() => flushSync(update))
  const timing = { duration: 460, easing: "cubic-bezier(0.3, 1.18, 0.5, 1)", fill: "both" } as const
  const away = forward ? -100 : 100
  transition.ready
    .then(() => {
      const page = document.documentElement
      page.animate(
        { transform: ["translateX(0)", `translateX(${away}%)`], opacity: [1, 0] },
        { ...timing, pseudoElement: "::view-transition-old(pebbles-part)" },
      )
      page.animate(
        { transform: [`translateX(${-away}%)`, "translateX(0)"], opacity: [1, 1] },
        { ...timing, pseudoElement: "::view-transition-new(pebbles-part)" },
      )
    })
    .catch(ignore)
  transition.finished.catch(ignore)
  transition.updateCallbackDone.catch(ignore)
}

/** The words a screen reader hears after a task's title. */
const spoken = (task: Task, focused: boolean) =>
  `, ${categoryName(task.category)}, ${
    task.start === null ? duration(task.minutes) : span(task.start, task.minutes)
  }${task.done ? ", done" : ""}${focused ? ", in the jar" : ""}`

function Pebble({
  task,
  tide,
  course,
  card,
  order,
}: {
  readonly task: Scheduled
  readonly tide: Tide
  readonly course: Course
  readonly card: Box | undefined
  readonly order: number
}) {
  const size = sizeOf(task.minutes)
  const { x, y } = restOf(course, task.start, task.minutes)
  const left = x - size / 2
  const top = y - size / 2
  return (
    <li
      className={styles.pebble}
      style={{ left, top, width: size, height: size, "--order": order }}
      data-item={task.id}
      data-category={task.category}
      data-done={task.done || undefined}
      data-selected={tide.selectedId === task.id || undefined}
      data-carried={tide.drag?.id === task.id || tide.placing?.id === task.id || undefined}
      onPointerDown={(event) => tide.grab(task.id, event)}
    >
      <button
        type="button"
        className={styles.grip}
        data-task={task.id}
        aria-haspopup="menu"
        title={span(task.start, task.minutes)}
        onClick={(event) => tide.openMenu(task.id, event.currentTarget)}
        onContextMenu={(event) => tide.openMenu(task.id, event.currentTarget, event)}
      >
        <Stone task={task} />
        <span
          className={styles.card}
          style={
            card === undefined ? {} : { left: card.x - left, top: card.y - top, width: card.w }
          }
        >
          <span>{task.title}</span>
        </span>
        <span className={hidden}>{spoken(task, tide.focus?.taskId === task.id)}</span>
      </button>
    </li>
  )
}

/** The water that has passed, the time really focused on it, and the present. */
function Present({ tide, course }: { readonly tide: Tide; readonly course: Course }) {
  const now = useSecond()
  const minute = minuteOfDay(now)
  const midnight = useMidnight()
  const here = course.pointAt(minute)
  const label = course.beside(minute, WATER + 14)
  return (
    <>
      <svg
        aria-hidden="true"
        className={styles.water}
        width={course.width}
        height={course.height}
        data-running={tide.running || undefined}
      >
        <path d={course.path} className={styles.bank} strokeWidth={BANK * 2} />
        <path d={course.path} className={styles.ahead} strokeWidth={WATER * 2} />
        <path
          d={course.stretch(tide.range.from, minute)}
          className={styles.past}
          strokeWidth={WATER * 2}
        />
        {tide.agenda.map((task) => (
          <path
            key={task.id}
            d={course.stretch(task.start, task.start + task.minutes)}
            className={styles.reach}
            data-category={task.category}
          />
        ))}
        {trailOf(tide.plan, now, midnight).map(({ taskId, from, to }) => (
          <path key={`${taskId}-${from}`} d={course.stretch(from, to)} className={styles.trail} />
        ))}
        <path d={course.path} className={styles.ripples} />
        <circle cx={here.x} cy={here.y} r="7" className={styles.here} />
      </svg>
      <span
        className={styles.now}
        data-now=""
        style={{ left: Math.max(30, Math.min(course.width - 30, label.x)), top: label.y }}
      >
        <span className={hidden}>Now </span>
        {clock(minute)}
      </span>
    </>
  )
}

function Stream({
  tide,
  course,
  scroller,
  surface,
}: {
  readonly tide: Tide
  readonly course: Course | null
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly surface: RefObject<HTMLDivElement | null>
}) {
  const { range, drag, placing, agenda } = tide
  const target =
    drag?.zone === "day" && drag.start !== null ? { id: drag.id, start: drag.start } : placing
  const landing = tide.taskOf(target?.id)
  const minute = minuteOfDay(tide.minute)

  const ready = course !== null
  useEffect(() => {
    // Opens at the present. A hidden stream keeps its place until it shows again.
    const now = surface.current?.querySelector<HTMLElement>("[data-now]")
    if (!ready || !now || scroller.current === null) return
    scroller.current.scrollTo({
      top: now.offsetTop - scroller.current.clientHeight * 0.4,
      behavior: "instant",
    })
  }, [ready, scroller, surface])

  const hours = Array.from(
    { length: (range.to - range.from) / 60 + 1 },
    (_, index) => range.from + index * 60,
  )
  const marks =
    course === null ? [] : hours.map((hour) => ({ hour, ...course.beside(hour, WATER + 11) }))
  const nowAt = course?.beside(minute, WATER + 14)
  const cards =
    course === null || nowAt === undefined
      ? []
      : placeCards(
          agenda.map(({ start, minutes, title }) => ({
            ...restOf(course, start, minutes),
            size: sizeOf(minutes),
            title,
          })),
          [
            ...marks.map(({ x, y }) => ({ x: x - 11, y: y - 10, w: 22, h: 20 })),
            { x: nowAt.x - 32, y: nowAt.y - 14, w: 64, h: 28 },
          ],
          course,
        )
  const spot =
    course === null || target === null || landing === null
      ? null
      : restOf(course, target.start, landing.minutes)

  return (
    <section className={styles.stream} data-part="stream" aria-label="Today in the stream">
      <div ref={scroller} className={styles.scroller} data-placing={placing ? "" : undefined}>
        <div
          ref={surface}
          className={styles.bed}
          data-surface=""
          style={{ height: course?.height }}
          onPointerDown={(event) => {
            if (placing === null || course === null) return
            const box = event.currentTarget.getBoundingClientRect()
            tide.placeAt(
              course.minuteNear({ x: event.clientX - box.left, y: event.clientY - box.top }),
            )
          }}
        >
          {course === null ? null : (
            <>
              <Present tide={tide} course={course} />
              <div aria-hidden="true">
                {marks
                  .filter(({ hour }) => Math.abs(hour - minute) > 18)
                  .map(({ hour, x, y }) => (
                    <span key={hour} className={styles.hour} style={{ left: x, top: y }}>
                      {hour / 60}
                    </span>
                  ))}
              </div>
              <ol className={styles.pebbles} aria-label="Scheduled tasks">
                {agenda.map((task, index) => (
                  <Pebble
                    key={task.id}
                    task={task}
                    tide={tide}
                    course={course}
                    card={cards[index]}
                    order={index}
                  />
                ))}
              </ol>
              {spot === null || target === null || landing === null ? null : (
                <div
                  aria-hidden="true"
                  className={styles.spot}
                  data-preview=""
                  style={{ left: spot.x, top: spot.y, "--size": `${sizeOf(landing.minutes)}px` }}
                >
                  <span>{clock(target.start)}</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  )
}

/** Lets the pebbles of the pile roll up into the room that one has left. */
const useShift = (list: RefObject<HTMLUListElement | null>, order: string) => {
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const next = new Map<string, number>()
    for (const item of list.current?.querySelectorAll<HTMLElement>("[data-item]") ?? []) {
      if (item.offsetParent === null) return
      const id = item.dataset["item"] ?? ""
      const before = tops.current.get(id)
      next.set(id, item.offsetTop)
      if (before === undefined || before === item.offsetTop || reducedMotion()) continue
      item.animate(
        { transform: [`translateY(${before - item.offsetTop}px)`, "none"] },
        { duration: 700, easing: SPRING },
      )
    }
    tops.current = next
  }, [list, order])
}

function Pile({ tide }: { readonly tide: Tide }) {
  const list = useRef<HTMLUListElement>(null)
  useShift(list, tide.waiting.map(({ id }) => id).join())
  return (
    <section
      className={styles.pile}
      data-part="pile"
      aria-labelledby="pile"
      data-drop="shelf"
      data-over={tide.drag?.zone === "shelf" || undefined}
    >
      <h2 id="pile">Waiting pebbles</h2>
      {tide.waiting.length === 0 ? (
        <p className={styles.quiet}>
          The pile is empty. Add a task, or drag a pebble here to take it out of the stream.
        </p>
      ) : (
        <ul ref={list} className={styles.heap}>
          {tide.waiting.map((task) => (
            <li
              key={task.id}
              className={styles.waiting}
              data-item={task.id}
              data-category={task.category}
              data-done={task.done || undefined}
              data-selected={tide.selectedId === task.id || undefined}
              data-carried={tide.drag?.id === task.id || undefined}
              onPointerDown={(event) => tide.grab(task.id, event)}
            >
              <button
                type="button"
                className={styles.waitingMain}
                data-task={task.id}
                aria-haspopup="menu"
                onClick={(event) => tide.openMenu(task.id, event.currentTarget)}
                onContextMenu={(event) => tide.openMenu(task.id, event.currentTarget, event)}
              >
                <span className={styles.nest}>
                  <Stone task={task} />
                </span>
                <span className={styles.words}>
                  <span className={styles.title}>{task.title}</span>{" "}
                  <span className={styles.length}>{duration(task.minutes)}</span>
                </span>
                <span className={hidden}>
                  , {categoryName(task.category)}
                  {task.done ? ", done" : ""}
                </span>
              </button>
              <IconButton
                tokens={LOOK.tokens}
                className={styles.toss}
                label={`Place ${task.title} in the stream`}
                hint="Place in the stream"
                data-no-drag=""
                onClick={() => tide.beginPlacing(task.id)}
              >
                <IconRipple aria-hidden="true" size={20} stroke={2} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The time left, small, on the way to the jar while another part is on screen. */
function TabTime({ tide }: { readonly tide: Tide }) {
  const { remaining } = useReading(tide.current, tide.focus)
  return <span className={styles.tabTime}>{countdown(remaining)}</span>
}

/** The whole vision: the pile, the stream, the jar and last week. */
export function Pebbles() {
  const [view, show] = useView(VIEWS, "stream")
  const narrow = useMedia("(max-width: 719px)")
  // Between a phone and a desktop the stream always shows, and the bar chooses what is beside it.
  const shown: View = !narrow && view === "stream" ? "pile" : view
  const scroller = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [fresh, setFresh] = useState(true)

  useLayoutEffect(() => {
    const element = scroller.current
    if (element === null) return
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element
      if (width > 0)
        setSize((last) =>
          last?.width === width && last.height === height ? last : { width, height },
        )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setFresh(false), 1600)
    return () => clearTimeout(timer)
  }, [])

  const tide = useTide({
    shelf: "pile",
    overlap: "aside",
    settle: { duration: 760, easing: SPRING },
    scroller,
    minuteAt: (x, y) => {
      const box = scroller.current?.getBoundingClientRect()
      const bed = surface.current?.getBoundingClientRect()
      if (box === undefined || bed === undefined || course === null) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      return course.minuteNear({ x: x - bed.left, y: y - bed.top })
    },
    showDay: () => {
      if (narrow) show("stream", false)
    },
  })
  const course = size === null ? null : courseOf(size, tide.range)
  const carried = tide.taskOf(tide.drag?.id)
  const { done, tasks, planned } = tide.totals

  return (
    <Kit tide={tide} look={LOOK}>
      <div
        className={cx(styles.root, LOOK.tokens)}
        data-view={shown}
        data-fresh={fresh || undefined}
      >
        <header className={styles.top}>
          <Link href="/" prefetch={false} className={styles.brand}>
            Tide
          </Link>
          <h1>
            {weekday(tide.minute)} <small>{dayMonth(tide.minute)}</small>
          </h1>
          <p className={styles.tally}>
            <strong>
              {done} of {tasks}
            </strong>{" "}
            done, {duration(planned)} planned
          </p>
          <button type="button" className={styles.primary} onClick={tide.openAdd}>
            <IconPlus aria-hidden="true" size={20} stroke={2.5} />
            <span>New task</span>
          </button>
        </header>
        <main className={styles.main}>
          <Pile tide={tide} />
          <Stream tide={tide} course={course} scroller={scroller} surface={surface} />
          <Jar tide={tide} />
          <Week tide={tide} />
        </main>
        <nav className={styles.tabs} aria-label="Parts of the day">
          {VIEWS.map((entry) => {
            const { name, Icon } = TABS[entry]
            return (
              <button
                key={entry}
                type="button"
                data-tab={entry}
                aria-current={shown === entry ? "page" : undefined}
                onClick={() =>
                  slide(() => show(entry, false), VIEWS.indexOf(entry) > VIEWS.indexOf(shown))
                }
              >
                <Icon aria-hidden="true" size={24} stroke={2} />
                <span>
                  {name}
                  {entry === "jar" && tide.focus !== null ? (
                    <>
                      {" "}
                      <TabTime tide={tide} />
                    </>
                  ) : null}
                </span>
              </button>
            )
          })}
        </nav>
        {carried === null ? null : (
          <div
            ref={tide.ghostRef}
            aria-hidden="true"
            className={styles.ghost}
            data-category={carried.category}
            style={{ "--size": `${sizeOf(carried.minutes)}px` }}
          >
            <Stone task={carried} />
          </div>
        )}
      </div>
    </Kit>
  )
}
