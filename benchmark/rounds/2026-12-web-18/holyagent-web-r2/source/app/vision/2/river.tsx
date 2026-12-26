"use client"

import "../../tide/tide.css"
import { Button } from "@base-ui/react/button"
import { Dialog } from "@base-ui/react/dialog"
import { Toolbar } from "@base-ui/react/toolbar"
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRipple,
  IconX,
} from "@tabler/icons-react"
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import { type CategoryId, categoryName, DAY_END, DAY_START, type Task } from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { TaskEditor } from "../../tide/editor"
import {
  actionsFor,
  FocusMeter,
  Messages,
  Placer,
  TaskMenu,
  TimeLapse,
  useTaskMenu,
} from "../../tide/parts"
import { prefersStill, TideProvider, useHost, useTide } from "../../tide/store"
import { clock, clockNow, digits, HOURS, length, pastWeek, span, withinDay } from "../../tide/time"
import { cabin, literata } from "./fonts"

import styles from "./river.module.css"

const DAY = DAY_END - DAY_START
const WORDS = { back: "Back to the shelf", place: "Set afloat" }

/** Where a stretch of the day lies along the river, in shares of its length. */
const reach = (start: number, minutes: number): CSSProperties => ({
  left: `${((start - DAY_START) / DAY) * 100}%`,
  width: `${(minutes / DAY) * 100}%`,
})

const mark = (category: CategoryId) => <CategoryIcon category={category} />

type Grab = ReturnType<typeof useTaskDrag>["grab"]
type MenuControl = ReturnType<typeof useTaskMenu>

/**
 * The lane each short task hangs its name in: its block is narrower than the name, so the names
 * of neighbours take turns.
 */
const lanes = (tasks: ReadonlyArray<Task>) => {
  const map = new Map<string, number>()
  let lane = 0
  for (const task of tasks)
    if (task.minutes < 30) {
      map.set(task.id, lane)
      lane = lane === 0 ? 1 : 0
    }
  return map
}

function Band({
  grab,
  menu,
  lifted,
  scroller,
  river,
}: {
  readonly grab: Grab
  readonly menu: MenuControl
  readonly lifted: string | undefined
  readonly scroller: React.RefObject<HTMLDivElement | null>
  readonly river: React.RefObject<HTMLDivElement | null>
}) {
  const tide = useTide()
  const { preview } = tide
  const ghost = tide.taskOf(preview?.id)
  const lane = lanes(tide.scheduled)
  return (
    <section className={styles.band} aria-label="Today, hour by hour">
      <div className={styles.water} aria-hidden="true">
        <span className={styles.waveBack} />
        <span className={styles.waveFront} />
      </div>
      <div ref={scroller} className={styles.scroller}>
        <div ref={river} className={styles.river}>
          {HOURS.map((hour) => (
            <div key={hour} className={styles.hour} style={reach(hour * 60, 60)} aria-hidden="true">
              {clock(hour * 60)}
            </div>
          ))}
          {tide.sessions.map((session) => (
            <div
              key={`${session.taskId}-${session.start}`}
              className={styles.deep}
              style={reach(session.start, session.end - session.start)}
              aria-hidden="true"
            />
          ))}
          <ol>
            {tide.scheduled.map((task) => (
              <li key={task.id}>
                <button
                  type="button"
                  className={styles.block}
                  style={reach(task.start, task.minutes)}
                  data-block={task.id}
                  data-category={task.category}
                  data-done={task.done || undefined}
                  data-live={(tide.running && tide.timed?.id === task.id) || undefined}
                  data-lifted={lifted === task.id || undefined}
                  data-lane={lane.get(task.id)}
                  data-brief={task.minutes < 60 || undefined}
                  aria-pressed={tide.focus?.id === task.id}
                  onClick={() => tide.select(task.id)}
                  onContextMenu={menu.onContextMenu(task.id)}
                  {...grab(task)}
                >
                  <span className={styles.hull} aria-hidden="true">
                    <span
                      style={{
                        transform: `translateX(${(task.focused / 60 / task.minutes - 1) * 100}%)`,
                      }}
                    />
                  </span>
                  <span className={styles.badge}>
                    {task.done ? <IconCheck aria-hidden="true" size={18} /> : mark(task.category)}
                  </span>
                  <span className={styles.name}>{task.title}</span>
                  <span className={task.minutes < 45 ? "sr-only" : styles.when}>
                    {span(task.start, task.minutes)}
                  </span>
                  <span className="sr-only">
                    {categoryName(task.category)}
                    {task.done && ", done"}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {preview !== null && ghost !== undefined && (
            <div
              className={styles.ghost}
              style={reach(preview.start, ghost.minutes)}
              data-ghost=""
              aria-hidden="true"
            >
              <span>{clock(preview.start)}</span>
            </div>
          )}
          <div
            className={styles.now}
            style={{ left: `${((withinDay(tide.minute) - DAY_START) / DAY) * 100}%` }}
          >
            <span>
              <span className="sr-only">Now, </span>
              {clockNow(tide.minute)}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

/** What can be done with the chosen task, in a row that is always there, so nothing moves. */
function Actions() {
  const tide = useTide()
  const task = tide.taskOf(tide.selected)
  if (task === undefined)
    return <p className={styles.strip}>Choose a block or a chip to do something with it.</p>
  return (
    <Toolbar.Root className={styles.strip} aria-label={`Actions for ${task.title}`}>
      <p>{task.title}</p>
      {actionsFor(tide, task, WORDS).map(({ key, label, icon: Icon, run }) => (
        <Toolbar.Button
          key={key}
          className={styles.action}
          data-action={key}
          aria-label={label}
          title={label}
          onClick={run}
        >
          <Icon aria-hidden="true" size={18} stroke={1.75} />
          <span>{label}</span>
        </Toolbar.Button>
      ))}
    </Toolbar.Root>
  )
}

function Shelf({
  grab,
  menu,
  lifted,
}: {
  readonly grab: Grab
  readonly menu: MenuControl
  readonly lifted: string | undefined
}) {
  const tide = useTide()
  return (
    <section className={styles.shelf} aria-labelledby="r-shelf">
      <h2 id="r-shelf">On the shelf</h2>
      {tide.waiting.length === 0 ? (
        <p>The shelf is empty. Every task is afloat.</p>
      ) : (
        <ul>
          {tide.waiting.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                className={styles.chip}
                data-block={task.id}
                data-category={task.category}
                data-done={task.done || undefined}
                data-lifted={lifted === task.id || undefined}
                aria-pressed={tide.focus?.id === task.id}
                onClick={() => tide.select(task.id)}
                onContextMenu={menu.onContextMenu(task.id)}
                {...grab(task)}
              >
                <span className={styles.badge}>
                  {task.done ? <IconCheck aria-hidden="true" size={18} /> : mark(task.category)}
                </span>
                <span className={styles.name}>{task.title}</span>
                <span className={styles.when}>{length(task.minutes)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function FocusCard() {
  const tide = useTide()
  const { focus: task, timer } = tide
  if (task === undefined)
    return (
      <section className={styles.focus} aria-labelledby="r-focus">
        <h2 id="r-focus">Focus</h2>
        <p>Choose a task to give it your time.</p>
      </section>
    )
  const mine = timer?.taskId === task.id
  const live = mine && tide.running
  const left = task.minutes * 60 - task.focused
  return (
    <section className={styles.focus} aria-labelledby="r-focus">
      <header>
        <h2 id="r-focus">{task.title}</h2>
        <p>
          {task.start === null ? "On the shelf" : span(task.start, task.minutes)}
          {timer?.status === "up" && mine && ", time is up"}
          {timer?.status === "paused" && mine && ", paused"}
        </p>
      </header>
      <FocusMeter task={task} live={live} className={styles.basin}>
        <span
          className={styles.fill}
          style={{ transform: `translateX(${(task.focused / 60 / task.minutes - 1) * 100}%)` }}
        />
        <span className={styles.numerals}>{digits(left)}</span>
        <span className={styles.left}>
          {length(Math.floor(task.focused / 60))} of {length(task.minutes)} focused
        </span>
      </FocusMeter>
      <div className={styles.controls}>
        <button
          type="button"
          className="te-button te-primary"
          onClick={() => (live ? tide.pause() : tide.start(task.id))}
        >
          {live ? (
            <IconPlayerPause aria-hidden="true" size={18} />
          ) : (
            <IconPlayerPlay aria-hidden="true" size={18} />
          )}
          {live ? "Pause" : left <= 0 ? "Add 15 min" : mine ? "Resume" : "Start focus"}
        </button>
        <Button className="te-button" disabled={!mine} focusableWhenDisabled onClick={tide.stop}>
          <IconPlayerStop aria-hidden="true" size={18} />
          Stop
        </Button>
        <TimeLapse />
      </div>
    </section>
  )
}

const CHART = { width: 700, height: 220, top: 36 }

/** A smooth line through the points that never swings past them. */
const swell = (points: ReadonlyArray<readonly [number, number]>) =>
  points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x} ${y}`
      const middle = (before[0] + x) / 2
      return `C${middle} ${before[1]} ${middle} ${y} ${x} ${y}`
    })
    .join(" ")

function LastWeek() {
  const tide = useTide()
  const host = useHost()
  const [week] = useState(() => pastWeek(tide.now))
  const most = Math.max(...week.days.map((day) => day.planned))
  const at = (index: number, minutes: number) =>
    [
      ((index + 0.5) / 7) * CHART.width,
      CHART.height - (minutes / most) * (CHART.height - CHART.top),
    ] as const
  const line = (of: "focused" | "planned") => {
    const points = week.days.map((day, index) => at(index, day[of]))
    const first = points[0]?.[1] ?? 0
    const last = points.at(-1)?.[1] ?? 0
    return swell([[0, first], ...points, [CHART.width, last]])
  }
  return (
    <Dialog.Root>
      <Dialog.Trigger className="te-button">
        <IconRipple aria-hidden="true" size={18} />
        Last week
      </Dialog.Trigger>
      <Dialog.Portal container={host}>
        <Dialog.Backdrop className="tide-backdrop" />
        <Dialog.Popup className={styles.sheet}>
          <header>
            <Dialog.Title>Last week</Dialog.Title>
            <Dialog.Close className="tide-round" aria-label="Close last week">
              <IconX aria-hidden="true" size={20} />
            </Dialog.Close>
          </header>
          <Dialog.Description>
            {length(week.focused)} focused of {length(week.planned)} planned, and {week.done} of{" "}
            {week.tasks} tasks done.
          </Dialog.Description>
          <div className={styles.chart} aria-hidden="true">
            <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} preserveAspectRatio="none">
              <path
                className={styles.area}
                d={`${line("focused")} L${CHART.width} ${CHART.height} L0 ${CHART.height} Z`}
              />
              <path className={styles.crest} d={line("focused")} />
              <path className={styles.plan} d={line("planned")} />
            </svg>
            <ol>
              {week.days.map((day) => (
                <li key={day.key}>{day.date.short}</li>
              ))}
            </ol>
          </div>
          <p className={styles.key} aria-hidden="true">
            <span>Focused</span>
            <span>Planned</span>
          </p>
          <ul className={styles.days}>
            {week.days.map((day) => (
              <li key={day.key}>
                <strong>
                  {day.date.weekday} {day.date.day}
                </strong>
                <span>
                  {length(day.focused)} of {length(day.planned)}
                </span>
                <span>
                  {day.done} of {day.tasks.length} done
                </span>
              </li>
            ))}
          </ul>
          <h3>Where the time went</h3>
          <ul className={styles.kinds}>
            {week.categories.map((category) => (
              <li key={category.id} data-category={category.id}>
                {mark(category.id)}
                {category.name}
                <strong>{length(category.focused)}</strong>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Screen() {
  const tide = useTide()
  const { date, totals } = tide
  const menu = useTaskMenu()
  const scroller = useRef<HTMLDivElement>(null)
  const river = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLDivElement>(null)

  const toNow = (behavior: ScrollBehavior) => {
    const box = scroller.current
    if (box === null) return
    const left = ((withinDay(tide.minute) - DAY_START) / DAY) * box.scrollWidth
    box.scrollTo({ left: left - box.clientWidth / 4, behavior })
  }
  const drift = (hours: number) => {
    const box = scroller.current
    box?.scrollBy({
      left: (box.scrollWidth / HOURS.length) * hours,
      behavior: prefersStill() ? "instant" : "smooth",
    })
  }
  useLayoutEffect(() => {
    toNow("instant")
    // The river opens at the present moment and then stays where it is moved to.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { drag, layer, grab } = useTaskDrag({
    minuteAt: ({ x, y }) => {
      const box = scroller.current?.getBoundingClientRect()
      const line = river.current?.getBoundingClientRect()
      if (!box || !line || y < box.top - 32 || y > box.bottom + 32) return null
      return DAY_START + ((x - line.left) / line.width) * DAY
    },
    overTray: ({ x, y }) => {
      const box = shelf.current?.getBoundingClientRect()
      return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
    },
    scroller: () => scroller.current,
    axis: "x",
  })
  const share = totals.planned === 0 ? 0 : Math.min(1, totals.focused / totals.planned)

  return (
    <main className={styles.screen}>
      <header className={styles.top}>
        <h1>
          {date.weekday}
          <span>
            {date.day} {date.month}
          </span>
        </h1>
        <div className={styles.buttons}>
          <LastWeek />
          <button
            type="button"
            className="te-button te-primary"
            onClick={() => tide.openEditor(null)}
          >
            <IconPlus aria-hidden="true" size={18} />
            Add a task
          </button>
        </div>
        <div className={styles.progress}>
          <span className={styles.thread} aria-hidden="true">
            <span style={{ transform: `scaleX(${share})` }} />
          </span>
          <p>
            {length(Math.floor(totals.focused))} of today’s {length(totals.planned)} focused
          </p>
          <nav aria-label="Move along the day">
            <button type="button" aria-label="Earlier" onClick={() => drift(-3)}>
              <IconChevronLeft aria-hidden="true" size={20} />
            </button>
            <button type="button" onClick={() => toNow(prefersStill() ? "instant" : "smooth")}>
              Now
            </button>
            <button type="button" aria-label="Later" onClick={() => drift(3)}>
              <IconChevronRight aria-hidden="true" size={20} />
            </button>
          </nav>
        </div>
      </header>
      <Band grab={grab} menu={menu} lifted={drag?.task.id} scroller={scroller} river={river} />
      <Actions />
      <div className={styles.shore}>
        <div ref={shelf}>
          <Shelf grab={grab} menu={menu} lifted={drag?.task.id} />
        </div>
        <FocusCard />
      </div>
      {drag !== null && (
        <div
          ref={layer}
          className={styles.layer}
          data-category={drag.task.category}
          aria-hidden="true"
        >
          <span className={styles.badge}>{mark(drag.task.category)}</span>
          {drag.task.title}
        </div>
      )}
      <Placer />
      <TaskMenu control={menu} words={WORDS} />
      <TaskEditor lengthControl="slider" mark={mark} />
      <Messages />
    </main>
  )
}

export function River() {
  return (
    <TideProvider
      className={`${styles.root} ${literata.variable} ${cabin.variable}`}
      landing={{ duration: 520, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" }}
    >
      <Screen />
    </TideProvider>
  )
}
