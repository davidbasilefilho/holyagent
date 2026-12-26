"use client"

import { Popover } from "@base-ui/react/popover"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconBottle,
  IconCheck,
  IconPlus,
  IconRipple,
  IconStack2,
  IconStackBack,
} from "@tabler/icons-react"
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react"

import {
  BEST_DAY,
  CATEGORY_LABEL,
  DAY_END,
  DAY_START,
  LAST_WEEK_LABEL,
  type Task,
  TODAY,
  WEEK_DAYS,
  WEEK_TOTAL,
} from "../../tide/data"
import { type Editing, Editor } from "../../tide/editor"
import {
  CategoryIcon,
  Hidden,
  PlacementBar,
  TimerStatus,
  vars,
  WithNotices,
} from "../../tide/parts"
import {
  clock,
  countdown,
  dayFigures,
  length,
  progress,
  remaining,
  scheduledOf,
  span,
  waitingOf,
} from "../../tide/plan"
import { TimerControls } from "../../tide/timer-controls"
import {
  flyFrom,
  type Placement,
  prefersReducedMotion,
  usePlacement,
} from "../../tide/use-placement"
import { type Tide, useTide } from "../../tide/use-tide"
import { fredoka } from "./fonts"
import { Jar } from "./jar"

import s from "./pebbles.module.css"

const THEME = `${s.theme} ${fredoka.variable}`
const MINUTES = DAY_END - DAY_START
const HOURS = Array.from({ length: MINUTES / 60 + 1 }, (_, i) => DAY_START + i * 60)

/** The stream: how long a minute is on it, where its middle runs, and how wide the water is. */
const PX = 2
const PAD = 28
const WATER = 112
const middleAt = (minute: number) => 146 + 24 * Math.sin(((minute - DAY_START) / 290) * Math.PI)
const downTo = (minute: number) => PAD + (minute - DAY_START) * PX
const TALL = MINUTES * PX + PAD * 2

const BED = Array.from({ length: MINUTES / 20 + 3 }, (_, i) => {
  const minute = DAY_START - 20 + i * 20
  return `${i === 0 ? "M" : "L"}${middleAt(minute).toFixed(1)},${downTo(minute)}`
}).join(" ")

const SPRING =
  "linear(0, 0.009, 0.035 2.1%, 0.141, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.017, 1.077, 1.108 24.3%, 1.11, 1.095 30%, 1.04 39.6%, 1.012 43.1%, 0.991, 0.982 51%, 0.98 53.8%, 0.99 60%, 1.002 72%, 1)"

type View = "pile" | "stream" | "jar" | "week"
const VIEWS: ReadonlyArray<{
  readonly value: View
  readonly label: string
  readonly icon: ReactNode
}> = [
  { value: "pile", label: "Pile", icon: <IconStackBack size={22} aria-hidden="true" /> },
  { value: "stream", label: "Stream", icon: <IconRipple size={22} aria-hidden="true" /> },
  { value: "jar", label: "Jar", icon: <IconBottle size={22} aria-hidden="true" /> },
  { value: "week", label: "Week", icon: <IconStack2 size={22} aria-hidden="true" /> },
]

/** A pebble is as big as its task is long. */
const sizeOf = (minutes: number, inStream: boolean) =>
  inStream
    ? { width: Math.min(100, 46 + minutes * 0.6), height: Math.max(30, minutes * PX - 8) }
    : { width: Math.min(92, 44 + minutes * 0.55), height: Math.min(84, 32 + minutes * 0.42) }

export function Pebbles() {
  return (
    <WithNotices className={THEME}>
      <Page />
    </WithNotices>
  )
}

function Page() {
  const tide = useTide()
  const [view, setView] = useState<View>("stream")
  const [back, setBack] = useState(false)
  const [editing, setEditing] = useState<Editing>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const stream = useRef<HTMLDivElement>(null)
  const tray = useRef<HTMLElement>(null)

  const show = (next: View) => {
    const order = VIEWS.map((entry) => entry.value)
    setBack(order.indexOf(next) < order.indexOf(view))
    setView(next)
  }

  const scrollTo = (minute: number, behavior: ScrollBehavior) =>
    scroller.current?.scrollTo({
      top: downTo(minute) - scroller.current.clientHeight * 0.32,
      behavior: prefersReducedMotion() ? "instant" : behavior,
    })

  const placement = usePlacement({
    tide,
    snap: true,
    scroller,
    holdAt: (task) => task.minutes / 2,
    minuteAt: (x, y) => {
      const box = stream.current?.getBoundingClientRect()
      const edge = scroller.current?.getBoundingClientRect()
      if (!box || !edge || x < edge.left || x > edge.right || y < edge.top || y > edge.bottom)
        return null
      return DAY_START + (y - box.top - PAD) / PX
    },
    isShelf: (x, y) => {
      const box = tray.current?.getBoundingClientRect()
      return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
    },
    onLift: () => show("stream"),
    reveal: (start) => scrollTo(start, "smooth"),
    arrive: (element, from) => {
      if (from === null)
        element.animate(
          [
            { transform: "translateY(-70px)", opacity: 0 },
            { transform: "none", opacity: 1 },
          ],
          { duration: 800, easing: SPRING },
        )
      else flyFrom(element, from, { duration: 800, easing: SPRING })
    },
  })

  // The stream opens at the present moment, and again when a phone comes back to it.
  const opened = useRef<View | null>(null)
  useEffect(() => {
    if (view === "stream" && opened.current !== "stream" && placement.landing === null)
      scrollTo(tide.nowMinute, "instant")
    opened.current = view
  })

  const figures = dayFigures(tide.tasks)
  const landingTask = tide.find(placement.landing?.id)

  return (
    <main
      className={`${THEME} ${s.page}`}
      data-view={view}
      data-back={back}
      data-dragging={placement.held !== null}
    >
      <header className={s.header}>
        <h1>
          {TODAY.weekday} {TODAY.day} {TODAY.month}
        </h1>
        <p>
          {length(figures.focused)} focused of {length(figures.planned)}, {figures.done} of{" "}
          {figures.tasks} done
        </p>
        <button type="button" className={s.add} onClick={() => setEditing({ task: null })}>
          <IconPlus size={20} stroke={2.5} aria-hidden="true" />
          Add a task
        </button>
      </header>

      <div className={s.panels}>
        <section
          className={s.tray}
          ref={tray}
          data-over={placement.landing?.shelf === true}
          aria-labelledby="tray-title"
        >
          <h2 id="tray-title">Waiting pebbles</h2>
          <Tray tide={tide} placement={placement} onEdit={(task) => setEditing({ task })} />
        </section>

        <section className={s.day} aria-labelledby="day-title">
          <header>
            <h2 id="day-title">Today&rsquo;s stream</h2>
            <button type="button" onClick={() => scrollTo(tide.nowMinute, "smooth")}>
              Go to now
            </button>
          </header>
          <div className={s.scroller} ref={scroller}>
            <div className={s.stream} ref={stream} style={{ height: TALL }}>
              <svg width="300" height={TALL} aria-hidden="true">
                <path className={s.bank} d={BED} />
                <path className={s.water} d={BED} />
                <path className={s.flow} d={BED} transform="translate(-34 0)" />
                <path className={s.flow} d={BED} transform="translate(36 40)" />
              </svg>
              {HOURS.map((hour) => (
                <span
                  key={hour}
                  className={s.hour}
                  style={{ top: downTo(hour), left: middleAt(hour) - WATER / 2 - 54 }}
                >
                  {clock(hour)}
                </span>
              ))}
              <div className={s.present} style={{ top: downTo(tide.nowMinute) }}>
                <i style={{ left: middleAt(tide.nowMinute) - WATER / 2 - 4, width: WATER + 8 }} />
                <span style={{ left: middleAt(tide.nowMinute) - WATER / 2 - 58 }}>
                  <Hidden>Now </Hidden>
                  {clock(Math.floor(tide.nowMinute))}
                </span>
              </div>
              <ol>
                {scheduledOf(tide.tasks).map((task) => {
                  const middle = task.start + task.minutes / 2
                  const size = sizeOf(task.minutes, true)
                  return (
                    <li key={task.id}>
                      <Pebble
                        task={task}
                        tide={tide}
                        placement={placement}
                        onEdit={() => setEditing({ task })}
                        style={{
                          top: downTo(middle) - size.height / 2,
                          left: middleAt(middle) - size.width / 2,
                          maxWidth: `calc(100% - ${Math.ceil(middleAt(middle) - size.width / 2) + 8}px)`,
                          ...vars({ "--reach": `${WATER / 2 - size.width / 2 + 14}px` }),
                        }}
                      />
                    </li>
                  )
                })}
              </ol>
              {placement.landing !== null &&
              placement.landing.start !== null &&
              landingTask !== undefined ? (
                <Landing
                  task={landingTask}
                  start={placement.landing.start}
                  reason={placement.landing.reason}
                />
              ) : null}
            </div>
          </div>
        </section>

        <Focus tide={tide} />
        <Week />
      </div>

      <ToggleGroup
        className={s.bar}
        aria-label="View"
        value={[view]}
        onValueChange={(value) => {
          if (value[0] !== undefined) show(value[0] as View)
        }}
      >
        {VIEWS.map((entry) => (
          <Toggle key={entry.value} value={entry.value}>
            {entry.icon}
            {entry.label}
          </Toggle>
        ))}
      </ToggleGroup>

      {placement.ghost === null ? null : (
        <div className={s.ghost} ref={placement.ghostRef} style={placement.ghost.rect}>
          <Stone task={placement.ghost.task} inStream={placement.ghost.task.start !== null} />
        </div>
      )}
      <PlacementBar placement={placement} className={THEME} wording="Drop it here" />
      <Editor
        tide={tide}
        editing={editing}
        onClose={() => setEditing(null)}
        className={THEME}
        mark={(category) => (
          <i className={s.dot} data-category={category} aria-hidden="true">
            <CategoryIcon category={category} size={15} />
          </i>
        )}
        waiting="On the pile"
        onSaved={tide.select}
      />
      <TimerStatus tide={tide} />
    </main>
  )
}

/** The pebble itself: its size, its candy fill, its icon, and how far the water has come up it. */
function Stone({ task, inStream }: { readonly task: Task; readonly inStream: boolean }) {
  return (
    <span
      className={s.stone}
      data-category={task.category}
      data-shape={(task.title.length + task.minutes) % 3}
      style={sizeOf(task.minutes, inStream)}
      aria-hidden="true"
    >
      <i style={{ transform: `scaleY(${progress(task)})` }} />
      {task.done ? (
        <IconCheck size={20} stroke={3} />
      ) : (
        <CategoryIcon category={task.category} size={task.minutes < 30 ? 17 : 21} />
      )}
    </span>
  )
}

/** A pebble with its label, which opens what can be done with it. */
function Pebble({
  task,
  tide,
  placement,
  onEdit,
  style,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly placement: Placement
  readonly onEdit: () => void
  readonly style?: React.CSSProperties
}) {
  const inStream = task.start !== null
  const [open, setOpen] = useState(false)
  // What has to wait until the bubble has closed and let go of the focus.
  const next = useRef<(() => void) | null>(null)
  const later = (act: () => void) => () => {
    next.current = act
    setOpen(false)
  }
  const now = (act: () => void) => () => {
    setOpen(false)
    act()
  }
  const active = tide.timer?.taskId === task.id
  return (
    <Popover.Root
      open={open}
      onOpenChange={(value) => {
        setOpen(value)
        if (value) tide.select(task.id)
      }}
      onOpenChangeComplete={(value) => {
        if (value) return
        next.current?.()
        next.current = null
      }}
    >
      <Popover.Trigger
        className={s.pebble}
        data-task={task.id}
        data-place={inStream ? "stream" : "tray"}
        data-held={placement.held === task.id || placement.placing?.id === task.id}
        data-done={task.done}
        data-active={active}
        data-short={task.minutes < 30}
        style={style}
        onPointerDown={(event) => placement.grab(task, event)}
      >
        <Stone task={task} inStream={inStream} />
        <span className={s.label}>
          <b>{task.title}</b>
          <span>
            {inStream ? (
              <>
                <Hidden>{`, ${span(task.start, task.minutes)}`}</Hidden>
                <span aria-hidden="true">
                  {clock(task.start)}–{clock(task.start + task.minutes)}
                </span>
              </>
            ) : (
              <>
                <Hidden>, </Hidden>
                {length(task.minutes)}
              </>
            )}
            {task.done ? <Hidden>, done</Hidden> : null}
          </span>
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={`${THEME} ${s.above}`} sideOffset={8} collisionPadding={12}>
          <Popover.Popup className={s.bubble} finalFocus={() => next.current === null}>
            <Popover.Title>{task.title}</Popover.Title>
            <Popover.Description>
              {CATEGORY_LABEL[task.category]}, {Math.floor(task.focused / 60)} of {task.minutes} min
              focused
            </Popover.Description>
            <div>
              {active ? (
                <button type="button" data-strong="" onClick={now(tide.stop)}>
                  Empty the jar
                </button>
              ) : (
                <button type="button" data-strong="" onClick={now(() => tide.start(task.id))}>
                  Start in the jar
                </button>
              )}
              <button type="button" onClick={now(() => tide.toggleDone(task.id))}>
                {task.done ? "Not done" : "Mark done"}
              </button>
              <button type="button" onClick={later(() => placement.begin(task.id))}>
                {inStream ? "Move" : "Set in the stream"}
              </button>
              {inStream ? (
                <button type="button" onClick={now(() => tide.unschedule(task.id))}>
                  Back to the pile
                </button>
              ) : null}
              <button type="button" onClick={later(onEdit)}>
                Edit
              </button>
              <button type="button" onClick={now(() => tide.remove(task.id))}>
                Remove
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Lets the items of a list roll to their new places when one leaves or joins. */
const useShift = (list: RefObject<HTMLElement | null>, order: string) => {
  const places = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const before = places.current
    const after = new Map<string, number>()
    for (const item of list.current?.children ?? []) {
      if (!(item instanceof HTMLElement)) continue
      const key = item.dataset["key"] ?? ""
      after.set(key, item.offsetTop)
      const from = before.get(key)
      if (from !== undefined && from !== item.offsetTop && !prefersReducedMotion())
        item.animate(
          [{ transform: `translateY(${from - item.offsetTop}px)` }, { transform: "none" }],
          { duration: 700, easing: SPRING },
        )
    }
    places.current = after
  }, [list, order])
}

function Tray({
  tide,
  placement,
  onEdit,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly onEdit: (task: Task) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  const waiting = waitingOf(tide.tasks)
  useShift(list, waiting.map((task) => task.id).join())
  return (
    <>
      <ul ref={list}>
        {waiting.map((task) => (
          <li key={task.id} data-key={task.id}>
            <Pebble task={task} tide={tide} placement={placement} onEdit={() => onEdit(task)} />
          </li>
        ))}
      </ul>
      <p>
        {waiting.length === 0
          ? "The tray is empty. Every pebble is in the stream."
          : "Drag a pebble into the stream, or press it to see what it can do."}
      </p>
    </>
  )
}

function Landing({
  task,
  start,
  reason,
}: {
  readonly task: Task
  readonly start: number
  readonly reason: string | null
}) {
  const middle = start + task.minutes / 2
  const size = sizeOf(task.minutes, true)
  return (
    <div
      className={s.landing}
      data-blocked={reason !== null}
      style={{ top: downTo(middle) - size.height / 2, left: middleAt(middle) - size.width / 2 }}
      aria-hidden="true"
    >
      <i style={size} />
      <span>{reason ?? `${clock(start)}–${clock(start + task.minutes)}`}</span>
    </div>
  )
}

function Focus({ tide }: { readonly tide: Tide }) {
  const task = tide.subject
  const status = tide.timer?.status
  return (
    <section className={s.focus} aria-labelledby="jar-title">
      <h2 id="jar-title">The jar</h2>
      <Jar tide={tide} task={task} />
      <p className={s.left} role="timer" aria-label="Time left">
        {countdown(task === null ? 0 : remaining(task))}
      </p>
      <p className={s.what}>
        <b>{task === null ? "Nothing left for today" : task.title}</b>
        <span>
          {task === null
            ? "Press a pebble to put it in the jar."
            : status === "over"
              ? "The jar is full. Add time or mark it done."
              : `${length(Math.floor(task.focused / 60))} of ${length(task.minutes)} under water`}
        </span>
      </p>
      <TimerControls tide={tide} task={task} className={s.controls} />
      {task === null ? null : (
        <button type="button" className={s.finish} onClick={() => tide.toggleDone(task.id)}>
          {task.done ? "Mark not done" : "Mark done"}
        </button>
      )}
    </section>
  )
}

function Week() {
  const [chosen, setChosen] = useState(String(BEST_DAY.day))
  const day = WEEK_DAYS.find((entry) => String(entry.day) === chosen) ?? BEST_DAY
  const figures = WEEK_DAYS.find((entry) => entry.day === day.day)
  return (
    <section className={s.week} aria-labelledby="week-title">
      <h2 id="week-title">Last week</h2>
      <p>
        {LAST_WEEK_LABEL}. {length(WEEK_TOTAL.focused)} focused of {length(WEEK_TOTAL.planned)},{" "}
        {WEEK_TOTAL.done} of {WEEK_TOTAL.count} pebbles moved.
      </p>
      <ToggleGroup
        className={s.stacks}
        aria-label="Days of last week"
        value={[chosen]}
        onValueChange={(value) => {
          if (value[0] !== undefined) setChosen(value[0])
        }}
      >
        {WEEK_DAYS.map((entry, column) => (
          <Toggle key={entry.day} value={String(entry.day)}>
            <span className={s.stack} aria-hidden="true">
              {entry.tasks
                .toSorted((a, b) => Number(b.done) - Number(a.done) || b.planned - a.planned)
                .map((task, row) => (
                  <i
                    key={task.title}
                    data-category={task.category}
                    data-done={task.done}
                    style={{
                      height: 13 + task.planned * 0.12,
                      ...vars({ "--index": row + column }),
                    }}
                  />
                ))}
            </span>
            {entry.short}
            <Hidden>
              , {entry.done} of {entry.count} tasks done, {length(entry.focused)} focused
            </Hidden>
          </Toggle>
        ))}
      </ToggleGroup>
      <div className={s.chosenDay} key={chosen}>
        <h3>{day.weekday}</h3>
        <p>
          {length(figures?.focused ?? 0)} focused of {length(figures?.planned ?? 0)}
        </p>
        <ul>
          {day.tasks.map((task) => (
            <li key={task.title} data-done={task.done}>
              <i className={s.dot} data-category={task.category} data-done={task.done}>
                {task.done ? (
                  <IconCheck size={14} stroke={3} aria-hidden="true" />
                ) : (
                  <CategoryIcon category={task.category} size={14} />
                )}
              </i>
              <span>
                {task.title}
                <Hidden>{task.done ? ", done" : ", not done"}</Hidden>
              </span>
              <span>{task.focused} min</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
