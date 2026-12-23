"use client"

import { Dialog } from "@base-ui/react/dialog"
import {
  IconArrowBackUp,
  IconArrowsHorizontal,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { type ReactNode, useEffect, useRef, useState } from "react"

import {
  BEST_DAY,
  type Category,
  CATEGORY_LABEL,
  DAY_END,
  DAY_START,
  LAST_WEEK_LABEL,
  type Task,
  TODAY,
  WEEK_CATEGORIES,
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
  type Scheduled,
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
import { literata, sourceSans } from "./fonts"

import s from "./river.module.css"

const MINUTES = DAY_END - DAY_START
const HOURS = Array.from({ length: MINUTES / 60 + 1 }, (_, i) => DAY_START + i * 60)
const THEME = `${s.theme} ${literata.variable} ${sourceSans.variable}`

export function River() {
  return (
    <WithNotices className={THEME}>
      <Page />
    </WithNotices>
  )
}

/** One stretch of waves, long enough to drift by a period without showing its end. */
function Waves({
  className,
  period,
  height,
}: {
  readonly className: string | undefined
  readonly period: number
  readonly height: number
}) {
  const count = Math.ceil(2800 / period)
  const half = period / 2
  const crests = Array.from({ length: count }, () => {
    const lift = height * 0.7
    return `c${half * 0.36},${-lift} ${half * 0.64},${-lift} ${half},0 s${half * 0.64},${lift} ${half},0`
  }).join(" ")
  const width = count * period
  return (
    <svg
      className={className}
      style={vars({ "--period": `${period}px` })}
      width={width}
      height={height * 2}
      viewBox={`0 0 ${width} ${height * 2}`}
      aria-hidden="true"
    >
      <path d={`M0,${height} ${crests} V${height * 2} H0 Z`} />
    </svg>
  )
}

function Badge({ category }: { readonly category: Category }) {
  return (
    <i className={s.badge} data-category={category} aria-hidden="true">
      <CategoryIcon category={category} />
    </i>
  )
}

function Page() {
  const tide = useTide("brief")
  const [editing, setEditing] = useState<Editing>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const smooth = (): ScrollBehavior => (prefersReducedMotion() ? "instant" : "smooth")
  const scrollTo = (minute: number, behavior: ScrollBehavior) => {
    const view = scroller.current
    if (view === null) return
    const left = ((minute - DAY_START) / MINUTES) * view.scrollWidth - view.clientWidth * 0.3
    view.scrollTo({ left, behavior })
  }
  const drift = (direction: 1 | -1) =>
    scroller.current?.scrollBy({
      left: direction * scroller.current.clientWidth * 0.6,
      behavior: smooth(),
    })

  const start = useRef(tide.nowMinute)
  useEffect(() => scrollTo(start.current, "instant"), [])

  const within = (element: HTMLElement | null, x: number, y: number) => {
    const box = element?.getBoundingClientRect()
    return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
  }

  const placement = usePlacement({
    tide,
    snap: true,
    scroller,
    axis: "x",
    holdAt: (task) => task.minutes / 2,
    minuteAt: (x, y) => {
      const box = track.current?.getBoundingClientRect()
      if (!box || !within(scroller.current, x, y)) return null
      return DAY_START + ((x - box.left) / box.width) * MINUTES
    },
    isShelf: (x, y) => within(shelf.current, x, y),
    onLift: (by) => {
      if (by === "keys") scroller.current?.scrollIntoView({ block: "nearest", behavior: smooth() })
    },
    reveal: (minute) => scrollTo(minute, smooth()),
    arrive: (element, from) => {
      const timing = { duration: 620, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" }
      if (from === null)
        element.animate(
          [
            { transform: "translateY(26px)", opacity: 0 },
            { transform: "none", opacity: 1 },
          ],
          timing,
        )
      else flyFrom(element, from, timing)
    },
  })

  const figures = dayFigures(tide.tasks)

  return (
    <main className={`${THEME} ${s.page}`} data-dragging={placement.held !== null}>
      <header className={s.header}>
        <div className={s.date}>
          <h1>
            {TODAY.weekday} {TODAY.day} {TODAY.month}
          </h1>
          <div className={s.planLine} aria-hidden="true">
            <i style={{ transform: `scaleX(${figures.share})` }} />
          </div>
          <p>
            {length(figures.focused)} focused of the {length(figures.planned)} planned today
          </p>
        </div>
        <div className={s.pages}>
          <Review />
          <button type="button" className={s.primary} onClick={() => setEditing({ task: null })}>
            <IconPlus size={18} aria-hidden="true" />
            Add a task
          </button>
        </div>
      </header>

      <section className={s.band} aria-label="Today on the water">
        <div className={s.water} aria-hidden="true">
          <Waves className={s.waveBack} period={420} height={16} />
          <Waves className={s.waveFront} period={300} height={12} />
          <Waves className={s.waveLow} period={360} height={12} />
        </div>
        <div className={s.scroller} ref={scroller}>
          <div className={s.track} ref={track}>
            {HOURS.map((hour) => (
              <span
                key={hour}
                className={s.hour}
                data-crowded={hour > tide.nowMinute - 28 && hour < tide.nowMinute + 14}
                style={vars({ "--at": hour - DAY_START })}
              >
                {clock(hour)}
              </span>
            ))}
            {scheduledOf(tide.tasks).map((task) =>
              task.focused === 0 ? null : (
                <i
                  key={task.id}
                  className={s.depth}
                  style={vars({
                    "--at": task.start - DAY_START,
                    "--len": task.minutes * progress(task),
                  })}
                  aria-hidden="true"
                />
              ),
            )}
            <div className={s.present} style={vars({ "--at": tide.nowMinute - DAY_START })}>
              <span>Now {clock(Math.floor(tide.nowMinute))}</span>
            </div>
            <ol className={s.blocks}>
              {scheduledOf(tide.tasks).map((task, index) => (
                <Block key={task.id} task={task} index={index} tide={tide} placement={placement} />
              ))}
            </ol>
            <Outline tide={tide} placement={placement} />
          </div>
        </div>
        <div className={s.steer}>
          <button type="button" onClick={() => drift(-1)}>
            <IconChevronLeft size={18} aria-hidden="true" />
            Earlier
          </button>
          <button type="button" onClick={() => scrollTo(tide.nowMinute, smooth())}>
            Now
          </button>
          <button type="button" onClick={() => drift(1)}>
            Later
            <IconChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </section>

      <Chosen tide={tide} placement={placement} onEdit={(task) => setEditing({ task })} />

      <div className={s.lower}>
        <section
          className={s.shelf}
          ref={shelf}
          data-over={placement.landing?.shelf === true}
          aria-labelledby="shelf-title"
        >
          <div className={s.shelfHead}>
            <h2 id="shelf-title">On the shelf</h2>
            <p className={s.quiet}>
              {waitingOf(tide.tasks).length === 0
                ? "Everything you have is on the water."
                : "Drag one onto the water, or select it and choose Set afloat."}
            </p>
          </div>
          <Chips tide={tide} placement={placement} />
        </section>
        <Focus tide={tide} />
      </div>

      {placement.ghost === null ? null : (
        <div
          className={s.ghost}
          ref={placement.ghostRef}
          style={placement.ghost.rect}
          data-chip={placement.ghost.task.start === null}
        >
          <Badge category={placement.ghost.task.category} />
          <b>{placement.ghost.task.title}</b>
        </div>
      )}
      <PlacementBar placement={placement} className={THEME} wording="Set afloat here" />
      <Editor
        tide={tide}
        editing={editing}
        onClose={() => setEditing(null)}
        className={THEME}
        mark={(category) => <CategoryIcon category={category} />}
        waiting="On the shelf"
        onSaved={tide.select}
      />
      <TimerStatus tide={tide} />
    </main>
  )
}

function Block({
  task,
  index,
  tide,
  placement,
}: {
  readonly task: Scheduled
  readonly index: number
  readonly tide: Tide
  readonly placement: Placement
}) {
  const selected = tide.selected?.id === task.id
  return (
    <li
      className={s.block}
      data-task={task.id}
      data-size={task.minutes < 30 ? "tiny" : task.minutes < 60 ? "small" : "full"}
      data-done={task.done}
      data-held={placement.held === task.id || placement.placing?.id === task.id}
      data-active={tide.timer?.taskId === task.id}
      style={vars({ "--at": task.start - DAY_START, "--len": task.minutes, "--index": index })}
    >
      <button
        type="button"
        aria-pressed={selected}
        onPointerDown={(event) => placement.grab(task, event)}
        onClick={() => tide.select(selected ? null : task.id)}
      >
        <i
          className={s.fill}
          style={{ transform: `scaleX(${progress(task)})` }}
          aria-hidden="true"
        />
        <Badge category={task.category} />
        <span className={s.words}>
          <b>{task.title}</b>
          <span className={s.when}>
            <Hidden>{`, ${span(task.start, task.minutes)}`}</Hidden>
            <span aria-hidden="true">
              {clock(task.start)} – {clock(task.start + task.minutes)}
            </span>
          </span>
        </span>
        {task.done ? (
          <span className={s.done}>
            <IconCheck size={14} stroke={3} aria-hidden="true" />
            <Hidden>, done</Hidden>
          </span>
        ) : null}
      </button>
    </li>
  )
}

function Outline({ tide, placement }: { readonly tide: Tide; readonly placement: Placement }) {
  const { landing } = placement
  const task = tide.find(landing?.id)
  if (task === undefined || landing === null || landing.start === null) return null
  return (
    <div
      className={s.outline}
      data-blocked={landing.reason !== null}
      style={vars({ "--at": landing.start - DAY_START, "--len": task.minutes })}
      aria-hidden="true"
    >
      <span>{landing.reason === null ? clock(landing.start) : "No room here"}</span>
    </div>
  )
}

function Chips({ tide, placement }: { readonly tide: Tide; readonly placement: Placement }) {
  const waiting = waitingOf(tide.tasks)
  return (
    <ul className={s.chips}>
      {waiting.map((task) => {
        const selected = tide.selected?.id === task.id
        return (
          <li key={task.id} data-task={task.id} data-held={placement.held === task.id}>
            <button
              type="button"
              className={s.chip}
              aria-pressed={selected}
              data-done={task.done}
              onPointerDown={(event) => placement.grab(task, event)}
              onClick={() => tide.select(selected ? null : task.id)}
            >
              <Badge category={task.category} />
              <b>{task.title}</b>
              <span>{length(task.minutes)}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** What can be done with the selected task, in a row that always keeps its place. */
function Chosen({
  tide,
  placement,
  onEdit,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly onEdit: (task: Task) => void
}) {
  const task = tide.selected
  if (task === null)
    return (
      <section className={s.chosen} aria-label="Selected task">
        <p className={s.quiet}>Select a task on the water or on the shelf to see what it can do.</p>
      </section>
    )
  const action = (icon: ReactNode, words: string, act: () => void) => (
    <button type="button" onClick={act}>
      {icon}
      {words}
    </button>
  )
  const running = tide.running && tide.timer?.taskId === task.id
  return (
    <section className={s.chosen} aria-label="Selected task" key={task.id}>
      <p>
        <b>{task.title}</b>
        <span>
          {CATEGORY_LABEL[task.category]},{" "}
          {task.start === null ? length(task.minutes) : span(task.start, task.minutes)}
        </span>
      </p>
      <div>
        {action(<IconCheck size={18} aria-hidden="true" />, task.done ? "Not done" : "Done", () =>
          tide.toggleDone(task.id),
        )}
        {running
          ? action(<IconX size={18} aria-hidden="true" />, "Stop focus", tide.stop)
          : action(<IconPlayerPlay size={18} aria-hidden="true" />, "Start focus", () =>
              tide.start(task.id),
            )}
        {action(
          <IconArrowsHorizontal size={18} aria-hidden="true" />,
          task.start === null ? "Set afloat" : "Move",
          () => placement.begin(task.id),
        )}
        {task.start === null
          ? null
          : action(<IconArrowBackUp size={18} aria-hidden="true" />, "Back to shelf", () =>
              tide.unschedule(task.id),
            )}
        {action(<IconPencil size={18} aria-hidden="true" />, "Edit", () => onEdit(task))}
        {action(<IconTrash size={18} aria-hidden="true" />, "Remove", () => tide.remove(task.id))}
      </div>
    </section>
  )
}

function Focus({ tide }: { readonly tide: Tide }) {
  const task = tide.subject
  const status = tide.timer?.status ?? "idle"
  const share = task === null ? 0 : progress(task)
  return (
    <section className={s.focus} aria-labelledby="focus-title" data-status={status}>
      <div className={s.focusHead}>
        <div>
          <h2 id="focus-title">{task === null ? "Nothing to focus on" : task.title}</h2>
          <p>
            {task === null
              ? "Select a task to run the timer on it."
              : task.start === null
                ? `${length(task.minutes)}, not on the water yet`
                : `Planned ${span(task.start, task.minutes)}`}
          </p>
        </div>
        <p className={s.timer} role="timer" aria-label="Time left">
          {countdown(task === null ? 0 : remaining(task))}
        </p>
      </div>
      <div className={s.fillBand} aria-hidden="true">
        <i style={{ transform: `translateX(${(share - 1) * 100}%)` }}>
          <svg width="22" height="240" viewBox="0 0 22 240">
            <path d="M0,0 H9 c8,14 8,26 0,40 s-8,26 0,40 s8,26 0,40 s-8,26 0,40 s8,26 0,40 s-8,26 0,40 H0 Z" />
          </svg>
        </i>
        {task === null
          ? null
          : Array.from({ length: task.minutes / 15 - 1 }, (_, i) => (
              <b key={i} style={{ left: `${((i + 1) * 1500) / task.minutes}%` }} />
            ))}
      </div>
      <div className={s.focusFoot}>
        <p>
          {status === "over"
            ? "The band is full. Add time, or mark the task done."
            : task === null
              ? ""
              : `${length(Math.floor(task.focused / 60))} in, ${length(Math.ceil(remaining(task) / 60))} to go`}
        </p>
        <TimerControls tide={tide} task={task} className={s.controls} />
      </div>
    </section>
  )
}

/** The week's swell: a smooth line through one value a day, each in the middle of its column. */
const swell = (values: ReadonlyArray<number>, top: number) => {
  const points = values.map((value, i) => [(i + 0.5) * 100, 200 - (value / top) * 180] as const)
  const first = points[0]!
  const last = points.at(-1)!
  const curve = points.slice(1).map(([x, y], i) => {
    const [px, py] = points[i]!
    return `C${px + 50},${py} ${x - 50},${y} ${x},${y}`
  })
  return `M0,${first[1] + 8} C20,${first[1] + 4} 30,${first[1]} ${first[0]},${first[1]} ${curve.join(" ")} C${last[0] + 20},${last[1]} 680,${last[1] + 4} 700,${last[1] + 8}`
}

function Review() {
  const top = Math.max(...WEEK_DAYS.map((day) => day.planned))
  const focused = swell(
    WEEK_DAYS.map((day) => day.focused),
    top,
  )
  return (
    <Dialog.Root>
      <Dialog.Trigger className={s.plain}>Weekly review</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className={`${THEME} ${s.veil}`} />
        <Dialog.Popup className={`${THEME} ${s.sheet}`}>
          <header>
            <div>
              <Dialog.Title>Last week</Dialog.Title>
              <Dialog.Description>{LAST_WEEK_LABEL}</Dialog.Description>
            </div>
            <Dialog.Close className={s.close}>
              <IconX size={18} aria-hidden="true" />
              Close
            </Dialog.Close>
          </header>
          <p className={s.lead}>
            You focused for {length(WEEK_TOTAL.focused)} of the {length(WEEK_TOTAL.planned)} you
            planned and finished {WEEK_TOTAL.done} of {WEEK_TOTAL.count} tasks. {BEST_DAY.weekday}{" "}
            was the high tide.
          </p>
          <div className={s.swell} aria-hidden="true">
            <svg viewBox="0 0 700 200" preserveAspectRatio="none">
              <path className={s.area} d={`${focused} V200 H0 Z`} />
              <path className={s.crest} d={focused} />
              <path
                className={s.planned}
                d={swell(
                  WEEK_DAYS.map((day) => day.planned),
                  top,
                )}
              />
            </svg>
            <ol>
              {WEEK_DAYS.map((day) => (
                <li key={day.day}>{day.short}</li>
              ))}
            </ol>
            <p>
              <i /> Focused <i data-planned="" /> Planned
            </p>
          </div>
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Tasks done</th>
              </tr>
            </thead>
            <tbody>
              {WEEK_DAYS.map((day) => (
                <tr key={day.day}>
                  <th scope="row">{day.weekday}</th>
                  <td>{length(day.focused)}</td>
                  <td>{length(day.planned)}</td>
                  <td>
                    {day.done} of {day.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Where it went</h3>
          <ul className={s.went}>
            {WEEK_CATEGORIES.map((entry) => (
              <li key={entry.category}>
                <Badge category={entry.category} />
                {entry.label}
                <b>{length(entry.focused)}</b>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
