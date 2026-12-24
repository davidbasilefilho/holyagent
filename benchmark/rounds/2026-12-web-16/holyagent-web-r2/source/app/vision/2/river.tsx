"use client"

import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClockHour4,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
  IconRipple,
} from "@tabler/icons-react"
import localFont from "next/font/local"
import { useEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../../components/category-icon"
import {
  Announcer,
  FocusControls,
  Grip,
  InBrowser,
  NoticeStrip,
  PlacingBar,
  TaskActions,
  TaskFacts,
} from "../../../components/parts"
import { TaskDialog, useEditing } from "../../../components/task-dialog"
import { useDrag } from "../../../lib/drag"
import type { Category, Task } from "../../../lib/example-data"
import { calm, useFlip } from "../../../lib/motion"
import {
  agendaOf,
  focusedSeconds,
  type PlannerState,
  secondsLeft,
  todayAsPast,
  totalsOf,
  useNow,
  usePlanner,
  waitingOf,
} from "../../../lib/planner"
import {
  clamp,
  clock,
  countdown,
  dateParts,
  DAY_END,
  DAY_LENGTH,
  DAY_START,
  duration,
  minuteOf,
  span,
} from "../../../lib/time"
import { WeekSheet } from "./swell"

import styles from "./river.module.css"

const serif = localFont({
  src: "../../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2",
  weight: "100 900",
  variable: "--font-serif",
})
const humanist = localFont({
  src: "../../../node_modules/@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-humanist",
})

const theme = `${styles["theme"] ?? ""} ${serif.variable} ${humanist.variable}`
const HOURS = Array.from({ length: DAY_LENGTH / 60 + 1 }, (_, index) => DAY_START + index * 60)
const share = (minutes: number) => `${(minutes / DAY_LENGTH) * 100}%`

/** Blocks narrower than this carry their name on a float above them. */
const ROOMY = 45

/** The thin line under the date: how much of the plan has been focused. */
function PlanLine({ state }: { readonly state: PlannerState }) {
  const now = useNow(state.timer.since === null ? 60_000 : 1000)
  const { planned, focused } = totalsOf(todayAsPast(state, now))
  const part = planned === 0 ? 0 : Math.min(1, focused / planned)
  return (
    <div className={styles.plan24}>
      <div className={styles.thread}>
        <span style={{ scale: `${part} 1` }} />
      </div>
      <p>
        {duration(Math.floor(focused))} of {duration(planned)} focused
      </p>
    </div>
  )
}

/** The water under a block, deeper for the part of it that has been focused. */
function Depth({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const running = state.timer.id === task.id && state.timer.since !== null
  const now = useNow(running ? 250 : 60_000)
  const part = Math.min(1, focusedSeconds(task, state.timer, now) / (task.minutes * 60))
  if (task.start === null) return null
  return (
    <span
      className={styles.depth}
      style={{ left: share(task.start - DAY_START), width: share(task.minutes) }}
    >
      <span style={{ scale: `${part} 1` }} />
    </span>
  )
}

function NowMark() {
  const now = minuteOf(useNow(1000))
  if (now < DAY_START) return null
  return (
    <div className={styles.now} style={{ left: share(now - DAY_START) }} aria-hidden="true">
      <span>{clock(Math.floor(now))}</span>
    </div>
  )
}

/** The hour labels; the one the present hides behind gives way to it. */
function Hours() {
  const now = minuteOf(useNow(60_000))
  return HOURS.map((minute) =>
    now >= DAY_START && Math.abs(now - minute) <= 15 ? null : (
      <span key={minute} className={styles.hour} style={{ left: share(minute - DAY_START) }}>
        {clock(minute)}
      </span>
    ),
  )
}

function TimeLeft({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  return <>{countdown(secondsLeft(task, state.timer, useNow(250)))}</>
}

/** The timer: large numerals over a band that fills with water from left to right. */
function FocusBand({ state, task }: { readonly state: PlannerState; readonly task: Task }) {
  const now = useNow(250)
  const seconds = focusedSeconds(task, state.timer, now)
  const part = Math.min(1, seconds / (task.minutes * 60))
  const running = state.timer.id === task.id && state.timer.since !== null
  return (
    <div className={styles.filling}>
      <div className={styles.vessel} data-running={running || undefined}>
        <span style={{ translate: `${(part - 1) * 100}% 0` }} />
      </div>
      <p>
        <span>{duration(Math.floor(seconds / 60))} focused</span>
        <span>{duration(task.minutes)} planned</span>
      </p>
    </div>
  )
}

/** Which height each narrow block's float gets, so two that stand close do not cover each other. */
const floatHeights = (tasks: ReadonlyArray<Task & { readonly start: number }>) => {
  const heights = new Map<string, number>()
  const ends = [-Infinity, -Infinity]
  for (const task of tasks) {
    if (task.minutes >= ROOMY) continue
    const level = task.start >= (ends[0] ?? 0) ? 0 : task.start >= (ends[1] ?? 0) ? 1 : 0
    heights.set(task.id, level)
    // About three pixels to the minute, and seven to a letter.
    ends[level] = task.start + (task.title.length * 7 + 32) / 3
  }
  return heights
}

function Page() {
  const { planner, state } = usePlanner()
  const editing = useEditing()
  const [weekOpen, setWeekOpen] = useState(false)
  const [cardSeen, setCardSeen] = useState(true)
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLElement>(null)

  useFlip(root, planner, {
    duration: 620,
    easing: "cubic-bezier(0.22, 0.8, 0.24, 1)",
    enter: { opacity: 0, translate: "0px 14px" },
  })

  const minuteAtX = (x: number) => {
    const box = track.current?.getBoundingClientRect()
    return box === undefined ? 0 : DAY_START + ((x - box.left) / box.width) * DAY_LENGTH
  }
  const { lift, grab, ghost } = useDrag({
    planner,
    scroller,
    axis: "x",
    minuteAt: ({ pointer, edge }) => {
      const box = scroller.current?.getBoundingClientRect()
      if (box === undefined || pointer.y < box.top - 16 || pointer.y > box.bottom + 8) return null
      return minuteAtX(edge.x)
    },
  })

  const reveal = (minute: number, behavior: ScrollBehavior) => {
    const area = scroller.current
    const line = track.current
    if (area === null || line === null) return
    const x = ((clamp(minute, DAY_START, DAY_END) - DAY_START) / DAY_LENGTH) * line.offsetWidth
    area.scrollTo({ left: x - area.clientWidth * 0.3, behavior: calm() ? "instant" : behavior })
  }
  const drift = (direction: number) =>
    scroller.current?.scrollBy({
      left: direction * scroller.current.clientWidth * 0.6,
      behavior: calm() ? "instant" : "smooth",
    })
  useEffect(() => reveal(minuteOf(Date.now()), "instant"), [])
  const placed = state.placing?.start
  useEffect(() => {
    if (placed !== undefined) reveal(placed, "smooth")
  }, [placed])
  // On a narrow screen a small bar stands in for the focus card while the card is out of view.
  useEffect(() => {
    if (card.current === null) return undefined
    const watch = new IntersectionObserver(
      ([entry]) => setCardSeen(entry?.isIntersecting ?? true),
      { threshold: 0.4 },
    )
    watch.observe(card.current)
    return () => watch.disconnect()
  }, [])

  const agenda = agendaOf(state.tasks)
  const waiting = waitingOf(state.tasks)
  const selected = state.tasks.find(({ id }) => id === state.selected)
  const running = state.tasks.find(({ id }) => id === state.timer.id)
  const focus = running ?? selected
  const heights = floatHeights(agenda)
  const date = dateParts(planner.today)
  const placing = state.tasks.find(({ id }) => id === state.placing?.id)
  const landing =
    lift?.start != null
      ? { start: lift.start, minutes: lift.task.minutes, blocked: lift.blocked }
      : state.placing !== null && placing !== undefined
        ? { start: state.placing.start, minutes: placing.minutes, blocked: null }
        : null
  const icon = (category: Category) => (
    <span className={styles.token} data-category={category}>
      <CategoryIcon category={category} size={16} />
    </span>
  )

  return (
    <div ref={root} className={`${styles.page} ${theme}`}>
      <header className={styles.top}>
        <div>
          <h1>
            {date.weekday}, {date.day} {date.month}
          </h1>
          <PlanLine state={state} />
        </div>
        <button type="button" className={styles.pill} onClick={() => setWeekOpen(true)}>
          <IconRipple aria-hidden="true" size={20} />
          Past week
        </button>
      </header>

      <main className={styles.main}>
        <section className={styles.river} aria-labelledby="river-title">
          <header>
            <h2 id="river-title">Today</h2>
            <div className={styles.steer}>
              <button type="button" className={styles.pill} onClick={() => drift(-1)}>
                <IconChevronLeft aria-hidden="true" size={20} />
                Earlier
              </button>
              <button
                type="button"
                className={styles.pill}
                onClick={() => reveal(minuteOf(Date.now()), "smooth")}
              >
                <IconClockHour4 aria-hidden="true" size={20} />
                Now
              </button>
              <button type="button" className={styles.pill} onClick={() => drift(1)}>
                Later
                <IconChevronRight aria-hidden="true" size={20} />
              </button>
            </div>
          </header>

          <div className={styles.band}>
            <div className={styles.farWave} aria-hidden="true" />
            <div className={styles.water} aria-hidden="true" />
            <div ref={scroller} className={styles.scroller}>
              <div
                className={styles.canvas}
                data-placing={state.placing !== null || undefined}
                onPointerUp={(event) => {
                  const at = state.placing
                  if (at === null || (event.target as Element).closest("button") !== null) return
                  planner.schedule(at.id, Math.floor(minuteAtX(event.clientX) / 15) * 15)
                }}
              >
                <div ref={track} className={styles.track}>
                  <div aria-hidden="true">
                    {agenda.map((task) => (
                      <Depth key={task.id} state={state} task={task} />
                    ))}
                    <Hours />
                  </div>
                  <NowMark />
                  <ol aria-label="Scheduled tasks">
                    {agenda.map((task) => (
                      <li
                        key={task.id}
                        className={styles.block}
                        data-flip={task.id}
                        data-scope="river"
                        data-category={task.category}
                        data-slim={task.minutes < ROOMY || undefined}
                        data-level={heights.get(task.id)}
                        data-selected={task.id === state.selected || undefined}
                        data-lifted={task.id === lift?.task.id || undefined}
                        data-done={task.done || undefined}
                        style={{ left: share(task.start - DAY_START), width: share(task.minutes) }}
                        onPointerDown={grab(task)}
                      >
                        <button
                          type="button"
                          data-task={task.id}
                          data-grip={task.id === state.selected ? "" : undefined}
                          aria-pressed={task.id === state.selected}
                          onClick={() => planner.select(task.id)}
                        >
                          <span className={styles.badge}>
                            {task.done ? (
                              <IconCheck aria-hidden="true" size={18} stroke={2.5} />
                            ) : (
                              <CategoryIcon category={task.category} />
                            )}
                            {task.minutes >= ROOMY && (
                              <span aria-hidden="true">{clock(task.start)}</span>
                            )}
                          </span>
                          <span className={styles.name}>{task.title}</span>
                          <TaskFacts task={task} />
                        </button>
                      </li>
                    ))}
                  </ol>
                  {landing !== null && (
                    <div
                      className={styles.landing}
                      data-blocked={landing.blocked !== null || undefined}
                      style={{
                        left: share(landing.start - DAY_START),
                        width: share(landing.minutes),
                      }}
                      aria-hidden="true"
                    >
                      <span>
                        {landing.blocked === null
                          ? span(landing.start, landing.minutes)
                          : `Overlaps ${landing.blocked.title}`}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className={styles.nearWave} aria-hidden="true" />
          </div>

          <div className={styles.deck}>
            {state.placing !== null ? (
              <PlacingBar planner={planner} state={state} axis="x" />
            ) : selected === undefined ? (
              <p className={styles.hint}>Pick a block or a chip to see what you can do with it.</p>
            ) : (
              <div key={selected.id} className={styles.picked}>
                <p>
                  <strong>{selected.title}</strong>
                  <span>
                    {selected.start === null
                      ? `${duration(selected.minutes)}, on the shelf`
                      : span(selected.start, selected.minutes)}
                  </span>
                </p>
                <TaskActions
                  planner={planner}
                  state={state}
                  task={selected}
                  onEdit={editing.edit}
                  back="Shelf"
                />
              </div>
            )}
          </div>
        </section>

        <div className={styles.shore}>
          <section
            className={styles.shelf}
            aria-labelledby="shelf-title"
            data-home=""
            data-over={lift?.home || undefined}
          >
            <header>
              <h2 id="shelf-title">Shelf</h2>
              <button type="button" data-add="" className={styles.pill} onClick={editing.add}>
                <IconPlus aria-hidden="true" size={20} />
                Add task
              </button>
            </header>
            {waiting.length === 0 && (
              <p className={styles.hint}>The shelf is empty. Everything is on the water.</p>
            )}
            <ul>
              {waiting.map((task) => (
                <li
                  key={task.id}
                  className={styles.chip}
                  data-flip={task.id}
                  data-scope="shelf"
                  data-selected={task.id === state.selected || undefined}
                  data-lifted={task.id === lift?.task.id || undefined}
                  data-done={task.done || undefined}
                  onPointerDown={grab(task)}
                >
                  <button
                    type="button"
                    data-task={task.id}
                    aria-pressed={task.id === state.selected}
                    onClick={() => planner.select(task.id)}
                  >
                    {icon(task.category)}
                    <span className={styles.name}>{task.title}</span>
                    <span className={styles.length}>{duration(task.minutes)}</span>
                  </button>
                  <Grip planner={planner} task={task} />
                </li>
              ))}
            </ul>
          </section>

          <section ref={card} className={styles.card} aria-labelledby="focus-title">
            <h2 id="focus-title" className={focus === undefined ? undefined : styles.subject}>
              {focus === undefined ? "Focus" : focus.title}
            </h2>
            {focus === undefined ? (
              <p className={styles.hint}>Pick a task and the water starts to rise.</p>
            ) : (
              <>
                <p className={styles.planned}>
                  {icon(focus.category)}
                  {focus.start === null ? "On the shelf" : span(focus.start, focus.minutes)}
                </p>
                <p className={styles.numerals} role="timer">
                  <TimeLeft state={state} task={focus} />
                </p>
                <FocusBand state={state} task={focus} />
                <FocusControls planner={planner} state={state} task={focus} />
              </>
            )}
          </section>
        </div>
      </main>

      {running !== undefined && !cardSeen && (
        <aside className={styles.raft} aria-label="Running focus">
          <p>
            <span>{running.title}</span>
            <strong>
              <TimeLeft state={state} task={running} />
            </strong>
          </p>
          <button
            type="button"
            className={styles.round}
            aria-label={state.timer.since === null ? "Resume focus" : "Pause focus"}
            onClick={() =>
              state.timer.since === null ? planner.startFocus(running.id) : planner.pauseFocus()
            }
          >
            {state.timer.since === null ? (
              <IconPlayerPlayFilled aria-hidden="true" size={20} />
            ) : (
              <IconPlayerPauseFilled aria-hidden="true" size={20} />
            )}
          </button>
        </aside>
      )}

      <div className={styles.floats}>
        <NoticeStrip planner={planner} state={state} />
      </div>
      {lift !== null && (
        <div
          ref={ghost}
          className={styles.ghost}
          data-category={lift.task.category}
          style={{ width: `calc(${lift.task.minutes} * var(--px))` }}
        >
          <CategoryIcon category={lift.task.category} />
          <span>{lift.task.title}</span>
        </div>
      )}
      <WeekSheet
        planner={planner}
        state={state}
        open={weekOpen}
        onOpenChange={setWeekOpen}
        theme={theme}
      />
      <TaskDialog
        planner={planner}
        state={state}
        editing={editing.editing}
        open={editing.open}
        onClose={editing.close}
        theme={theme}
        mark={icon}
        waiting="On the shelf"
      />
      <Announcer state={state} />
    </div>
  )
}

/** Vision 2, Tide Coming In: the day as a river with tasks afloat on it. */
export function River() {
  return (
    <InBrowser
      fallback={
        <main className={`${styles.wait} ${theme}`}>
          <h1>Tide</h1>
          <p>Opening today</p>
        </main>
      }
    >
      <Page />
    </InBrowser>
  )
}
