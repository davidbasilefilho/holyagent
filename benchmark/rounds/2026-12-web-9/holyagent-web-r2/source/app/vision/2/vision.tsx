"use client"

import { Dialog } from "@base-ui/react/dialog"
import { Popover } from "@base-ui/react/popover"
import {
  IconArrowsHorizontal,
  IconBeach,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconRipple,
  IconTrash,
  IconX,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useLayoutEffect, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import {
  CATEGORY_NAME,
  dateParts,
  DAY_END,
  DAY_START,
  type PastDay,
  pastWeek,
  type Task,
  weekSummary,
} from "../../tide/data"
import { TaskEditor } from "../../tide/editor"
import {
  Announcer,
  FastClock,
  Ghost,
  PlaceBar,
  TideProvider,
  TimerControls,
  useToday,
  useView,
} from "../../tide/parts"
import { clock, HOURS, progress, range, remaining, span, timer } from "../../tide/time"
import { reducedMotion, type Tide, useTide } from "../../tide/use-tide"
import { sans, serif } from "./fonts"

import s from "./river.module.css"

const THEME = `${serif.variable} ${sans.variable} ${s.theme}`

/** Vision 2: the day as a river, with the tide coming in. */
export function TideComingIn({ built }: { readonly built: string }) {
  return (
    <TideProvider theme={THEME} classes={{ viewport: s.toasts, toast: s.toast }}>
      <Page built={built} />
    </TideProvider>
  )
}

function Page({ built }: { readonly built: string }) {
  const today = useToday(built)
  const { weekday, day, month } = dateParts(today)
  const [view, show] = useView(["day", "week"], "day")
  const [open, setOpen] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const shelf = useRef<HTMLElement>(null)

  const tide = useTide({
    overlap: "slide",
    scroller: () => scroller.current,
    shelf: () => shelf.current,
    minutesAt: (x, y) => {
      const view_ = scroller.current?.getBoundingClientRect()
      const box = track.current?.getBoundingClientRect()
      if (view_ === undefined || box === undefined) return null
      const inside = x >= view_.left && x <= view_.right && y >= view_.top && y <= view_.bottom
      return inside ? DAY_START + ((x - box.left) / box.width) * (DAY_END - DAY_START) : null
    },
    onPick: () => {
      setOpen(null)
      scroller.current?.scrollIntoView({ block: "nearest" })
    },
    land: (element, from) => {
      element.animate(
        [
          { transform: `translate(${from.x}px, ${from.y}px)`, opacity: 0.7 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 700, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" },
      )
    },
  })
  const { totals } = tide
  const share = totals.planned === 0 ? 0 : Math.min(1, totals.focused / totals.planned)

  const choose = (id: string) => {
    tide.select(id)
    setOpen(open === id ? null : id)
  }

  return (
    <div
      className={`${THEME} ${s.page}`}
      style={{ "--tick": tide.fast ? "100ms" : "1s" } as CSSProperties}
    >
      <Announcer tide={tide} />
      <header className={s.header}>
        <h1>
          {weekday}, {day} {month}
        </h1>
        <div className={s.headerActions}>
          <button type="button" className={s.soft} onClick={() => show("week")}>
            <IconRipple size={20} stroke={1.75} aria-hidden="true" />
            Last week
          </button>
          <button type="button" className={s.soft} onClick={tide.add}>
            <IconPlus size={20} stroke={1.75} aria-hidden="true" />
            Add a task
          </button>
        </div>
        <div className={s.plan}>
          <span className={s.planLine} aria-hidden="true">
            <span style={{ transform: `scaleX(${share})` }} />
          </span>
          <p>
            {span(totals.focused)} focused of {span(totals.planned)} planned
          </p>
        </div>
      </header>

      <main className={s.main}>
        <River tide={tide} scroller={scroller} track={track} open={open} onChoose={choose} />
        <Shelf tide={tide} shelf={shelf} open={open} onChoose={choose} />
        <FocusCard tide={tide} />
      </main>

      <Actions tide={tide} open={open} onClose={() => setOpen(null)} />
      <WeekSheet today={today} open={view === "week"} onClose={() => show("day")} />
      <PlaceBar
        tide={tide}
        placeLabel="Set afloat"
        classes={{
          bar: s.placeBar,
          time: s.placeTime,
          slider: s.slider,
          button: s.soft,
          primary: s.primary,
        }}
      />
      <Ghost tide={tide} className={s.ghost}>
        {(task) => (
          <>
            <CategoryIcon category={task.category} />
            {task.title}
          </>
        )}
      </Ghost>
      <TaskEditor
        tide={tide}
        theme={THEME}
        length="choices"
        mark={(category) => <CategoryIcon category={category} />}
        classes={{
          backdrop: s.backdrop,
          popup: s.dialog,
          field: s.field,
          input: s.input,
          choices: s.choices,
          choice: s.choice,
          stepper: undefined,
          trigger: s.input,
          list: s.list,
          option: s.option,
          error: s.error,
          actions: s.dialogActions,
          secondary: s.soft,
          primary: s.primary,
        }}
      />
    </div>
  )
}

const along = (start: number, minutes: number) =>
  ({ "--from": (start - DAY_START) / 60, "--long": minutes / 60 }) as CSSProperties

function River({
  tide,
  scroller,
  track,
  open,
  onChoose,
}: {
  readonly tide: Tide
  readonly scroller: RefObject<HTMLDivElement | null>
  readonly track: RefObject<HTMLDivElement | null>
  readonly open: string | null
  readonly onChoose: (id: string) => void
}) {
  const { scheduled, placing, placingTask, now } = tide
  const minute = now / 60
  const marker = useRef<HTMLDivElement>(null)

  const glide = (left: number, by: "to" | "by") => {
    const behavior = reducedMotion() ? "auto" : "smooth"
    if (by === "by") scroller.current?.scrollBy({ left, behavior })
    else scroller.current?.scrollTo({ left, behavior })
  }
  const nowLeft = () =>
    (marker.current?.offsetLeft ?? 0) - (scroller.current?.clientWidth ?? 0) * 0.3
  const page = () => (scroller.current?.clientWidth ?? 0) * 0.6
  useLayoutEffect(() => {
    const view = scroller.current
    view?.scrollTo({ left: (marker.current?.offsetLeft ?? 0) - view.clientWidth * 0.3 })
  }, [scroller])

  // A short task has no room for its name, so the name flies above it; neighbours alternate.
  const short = scheduled.filter((task) => task.minutes < 30)
  const flagOf = (task: Task) => {
    const place = short.findIndex((entry) => entry.id === task.id)
    return place === -1 ? undefined : place % 2 === 0 ? "low" : "high"
  }

  return (
    <section className={s.river} aria-labelledby="river">
      <header className={s.riverHead}>
        <h2 id="river">Today on the water</h2>
        <div className={s.riverControls}>
          <button type="button" className={s.soft} onClick={() => glide(-page(), "by")}>
            <IconChevronLeft size={20} stroke={1.75} aria-hidden="true" />
            Earlier
          </button>
          <button type="button" className={s.soft} onClick={() => glide(nowLeft(), "to")}>
            Now
          </button>
          <button type="button" className={s.soft} onClick={() => glide(page(), "by")}>
            Later
            <IconChevronRight size={20} stroke={1.75} aria-hidden="true" />
          </button>
        </div>
      </header>
      <div className={s.band} ref={scroller}>
        <div className={s.track} ref={track}>
          <div className={s.water} aria-hidden="true">
            <span className={s.waveBack} />
            <span className={s.body} />
            {tide.sessions.map((session) => (
              <span
                key={`${session.taskId}-${session.from}`}
                className={s.deep}
                style={along(session.from / 60, (session.to - session.from) / 60)}
              />
            ))}
          </div>
          <ol className={s.hours} aria-hidden="true">
            {HOURS.map((hour) => (
              <li key={hour} style={along(hour, 0)}>
                {clock(hour)}
              </li>
            ))}
          </ol>
          <ol className={s.blocks}>
            {scheduled.map((task) => (
              <li key={task.id} style={along(task.start, task.minutes)}>
                <button
                  type="button"
                  className={s.block}
                  data-block={task.id}
                  data-task={task.id}
                  data-category={task.category}
                  data-flag={flagOf(task)}
                  data-done={task.done ? "" : undefined}
                  data-active={tide.timer?.id === task.id ? "" : undefined}
                  aria-haspopup="dialog"
                  aria-expanded={open === task.id}
                  onClick={() => onChoose(task.id)}
                  {...tide.draggable(task)}
                >
                  <span className={s.blockIcon}>
                    {task.done ? (
                      <IconCheck size={18} stroke={2.25} aria-hidden="true" />
                    ) : (
                      <CategoryIcon category={task.category} />
                    )}
                  </span>
                  <span className={s.blockText}>
                    <span className={s.blockTitle}>{task.title}</span>
                    <span className={s.blockTime}>
                      <span className="sr-only">, {CATEGORY_NAME[task.category]}, </span>
                      {tide.timer?.id === task.id
                        ? `${timer(Math.abs(remaining(task)))} ${remaining(task) < 0 ? "over" : "left"}`
                        : task.minutes < 45
                          ? clock(task.start)
                          : range(task.start, task.minutes)}
                      {task.done ? <span className="sr-only">, done</span> : null}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {placing !== null && placing.start !== null && placingTask !== undefined ? (
            <div
              className={s.preview}
              data-preview=""
              style={along(placing.start, placingTask.minutes)}
              aria-hidden="true"
            >
              <span>{range(placing.start, placingTask.minutes)}</span>
            </div>
          ) : null}
          <span className={s.waveFront} aria-hidden="true" />
          <div ref={marker} className={s.now} style={along(minute, 0)} aria-hidden="true">
            <span>{clock(minute)}</span>
          </div>
        </div>
      </div>
    </section>
  )
}

function Shelf({
  tide,
  shelf,
  open,
  onChoose,
}: {
  readonly tide: Tide
  readonly shelf: RefObject<HTMLElement | null>
  readonly open: string | null
  readonly onChoose: (id: string) => void
}) {
  const { waiting } = tide
  return (
    <section
      className={s.shelf}
      ref={shelf}
      aria-labelledby="shelf"
      data-over={tide.placing?.shelving === true ? "" : undefined}
    >
      <h2 id="shelf" tabIndex={-1} data-focus-fallback="">
        Waiting on the bank
      </h2>
      {waiting.length === 0 ? (
        <p className={s.hint}>The bank is empty. Everything is on the water.</p>
      ) : (
        <p className={s.hint}>Drag a chip onto the water, or select it to set it afloat.</p>
      )}
      <ul className={s.chips}>
        {waiting.map((task) => (
          <li key={task.id}>
            <button
              type="button"
              className={s.chip}
              data-task={task.id}
              data-category={task.category}
              data-done={task.done ? "" : undefined}
              aria-haspopup="dialog"
              aria-expanded={open === task.id}
              onClick={() => onChoose(task.id)}
              {...tide.draggable(task)}
            >
              {task.done ? (
                <IconCheck size={18} stroke={2.25} aria-hidden="true" />
              ) : (
                <CategoryIcon category={task.category} />
              )}
              <span className={s.chipTitle}>{task.title}</span>
              <span className={s.chipTime}>
                <span className="sr-only">, {CATEGORY_NAME[task.category]}, </span>
                {span(task.minutes)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The row of actions for the block or chip that was selected, floating beside it. */
function Actions({
  tide,
  open,
  onClose,
}: {
  readonly tide: Tide
  readonly open: string | null
  readonly onClose: () => void
}) {
  // An action that takes the focus somewhere itself keeps the popover from handing it back.
  const moved = useRef(false)
  const task = tide.find(open)
  const [last, setLast] = useState(task)
  if (task !== undefined && task !== last) setLast(task)
  const shown = task ?? last

  const running = shown !== undefined && tide.timer?.id === shown.id && tide.running
  const act = (action: (id: string) => void, keepsFocus: boolean) => () => {
    if (shown === undefined) return
    moved.current = !keepsFocus
    onClose()
    action(shown.id)
  }

  return (
    <Popover.Root
      open={task !== undefined}
      onOpenChange={(next, details) => {
        const target = details.event.target
        const onItself =
          target instanceof Element && target.closest(`[data-task="${open}"]`) !== null
        if (!next && !(details.reason === "outside-press" && onItself)) onClose()
      }}
    >
      <Popover.Portal className={THEME}>
        <Popover.Positioner
          anchor={() => document.querySelector(`[data-task="${shown?.id}"]`)}
          sideOffset={10}
          collisionPadding={12}
          className={s.positioner}
        >
          <Popover.Popup
            className={s.actions}
            finalFocus={() => {
              const stay = moved.current
              moved.current = false
              return stay
                ? false
                : document.querySelector<HTMLElement>(`[data-task="${shown?.id}"]`)
            }}
          >
            <Popover.Title className="sr-only">{shown?.title}</Popover.Title>
            <button
              type="button"
              onClick={act((id) => tide.complete(id, shown?.done !== true), true)}
            >
              <IconCheck size={20} stroke={1.75} aria-hidden="true" />
              {shown?.done === true ? "Reopen" : "Done"}
            </button>
            <button type="button" onClick={act(running ? tide.pause : tide.start, true)}>
              {running ? (
                <IconPlayerPause size={20} stroke={1.75} aria-hidden="true" />
              ) : (
                <IconPlayerPlay size={20} stroke={1.75} aria-hidden="true" />
              )}
              {running ? "Pause" : "Start focus"}
            </button>
            <button type="button" onClick={act(tide.pick, false)}>
              <IconArrowsHorizontal size={20} stroke={1.75} aria-hidden="true" />
              {shown?.start === null ? "Set afloat" : "Move"}
            </button>
            {shown?.start === null ? null : (
              <button type="button" onClick={act(tide.unschedule, false)}>
                <IconBeach size={20} stroke={1.75} aria-hidden="true" />
                To the shelf
              </button>
            )}
            <button type="button" onClick={act(tide.edit, false)}>
              <IconPencil size={20} stroke={1.75} aria-hidden="true" />
              Edit
            </button>
            <button type="button" onClick={act(tide.remove, false)}>
              <IconTrash size={20} stroke={1.75} aria-hidden="true" />
              Remove
            </button>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function FocusCard({ tide }: { readonly tide: Tide }) {
  const { current } = tide
  return (
    <section className={s.focus} aria-labelledby="focus">
      <header>
        <h2 id="focus">{current?.title ?? "Focus"}</h2>
        <FastClock tide={tide} className={s.fast} />
      </header>
      {current === undefined ? (
        <p className={s.hint}>Nothing is waiting for you. Add a task to start the timer.</p>
      ) : (
        <FocusBand tide={tide} task={current} />
      )}
    </section>
  )
}

function FocusBand({ tide, task }: { readonly tide: Tide; readonly task: Task }) {
  const left = remaining(task)
  const running = tide.running && tide.timer?.id === task.id
  return (
    <>
      <p className={s.focusPlan}>
        <CategoryIcon category={task.category} />
        {CATEGORY_NAME[task.category]}, {span(task.minutes)}
        {task.start === null ? ", on the bank" : ` from ${range(task.start, task.minutes)}`}
      </p>
      <div className={s.fillBand} data-running={running ? "" : undefined}>
        <span
          className={s.fill}
          style={{ transform: `translateX(${(progress(task) - 1) * 100}%)` }}
          aria-hidden="true"
        >
          <span />
        </span>
        <p className={s.timer} role="timer" aria-label={left < 0 ? "Time over" : "Time left"}>
          {left < 0 ? "+" : ""}
          {timer(Math.abs(left))}
        </p>
        <p className={s.timerNote}>{left < 0 ? "over the plan" : "left"}</p>
      </div>
      <div className={s.controls}>
        <TimerControls tide={tide} task={task} main={s.primary} stop={s.soft} />
      </div>
    </>
  )
}

const CHART = { width: 520, height: 230, left: 12, right: 12, top: 40, bottom: 190 }

/** A smooth line through the points that never overshoots them (monotone cubic). */
const swell = (points: ReadonlyArray<readonly [number, number]>) => {
  const slopes = points.map(([x, y], index) => {
    const before = points[index - 1]
    const after = points[index + 1]
    if (before === undefined || after === undefined) return 0
    const a = (y - before[1]) / (x - before[0])
    const b = (after[1] - y) / (after[0] - x)
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return points
    .map(([x, y], index) => {
      const before = points[index - 1]
      if (before === undefined) return `M${x},${y}`
      const third = (x - before[0]) / 3
      const c1 = before[1] + third * (slopes[index - 1] ?? 0)
      const c2 = y - third * (slopes[index] ?? 0)
      return `C${before[0] + third},${c1} ${x - third},${c2} ${x},${y}`
    })
    .join("")
}

function Swell({ days }: { readonly days: ReadonlyArray<PastDay> }) {
  const most = Math.max(...days.map((day) => day.focused))
  const step = (CHART.width - CHART.left - CHART.right) / days.length
  const points = days.map((day, index) => {
    const x = CHART.left + step * (index + 0.5)
    const y = CHART.bottom - (day.focused / most) * (CHART.bottom - CHART.top)
    return { day, x, y }
  })
  const first = points[0]
  const last = points.at(-1)
  if (first === undefined || last === undefined) return null
  const line = swell([
    [0, first.y + 14],
    ...points.map(({ x, y }) => [x, y] as const),
    [CHART.width, last.y + 14],
  ])
  return (
    <svg
      className={s.swell}
      viewBox={`0 0 ${CHART.width} ${CHART.height}`}
      role="img"
      aria-label={`Focused time by day: ${days.map((day) => `${day.weekday} ${span(day.focused)}`).join(", ")}`}
    >
      <path className={s.swellArea} d={`${line}V${CHART.bottom + 8}H0Z`} />
      <path className={s.swellLine} d={line} />
      {points.map(({ day, x, y }) => (
        <g key={day.key}>
          <circle cx={x} cy={y} r={5} />
          <text x={x} y={y - 14}>
            {(day.focused / 60).toFixed(1)} h
          </text>
          <text x={x} y={CHART.height - 8}>
            {day.short}
          </text>
        </g>
      ))}
    </svg>
  )
}

function WeekSheet({
  today,
  open,
  onClose,
}: {
  readonly today: string
  readonly open: boolean
  readonly onClose: () => void
}) {
  const days = pastWeek(today)
  const week = weekSummary(days)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal className={THEME}>
        <Dialog.Backdrop className={s.backdrop} />
        <Dialog.Popup className={s.sheet}>
          <header>
            <Dialog.Title>Last week’s swell</Dialog.Title>
            <Dialog.Close className={s.close} aria-label="Close last week">
              <IconX size={22} stroke={1.75} aria-hidden="true" />
            </Dialog.Close>
          </header>
          <Dialog.Description>
            {span(week.focused)} focused of {span(week.planned)} planned, and {week.done} of{" "}
            {week.tasks} tasks done.
          </Dialog.Description>
          <Swell days={days} />
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Focused</th>
                <th scope="col">Planned</th>
                <th scope="col">Done</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.key}>
                  <th scope="row">
                    {day.weekday} <span>{day.date}</span>
                  </th>
                  <td>{span(day.focused)}</td>
                  <td>{span(day.planned)}</td>
                  <td>
                    {day.done} of {day.tasks.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Where it went</h3>
          <ul className={s.where}>
            {week.categories.map(({ category, focused }) => (
              <li key={category} data-category={category}>
                <CategoryIcon category={category} />
                {CATEGORY_NAME[category]} <span>{span(focused)}</span>
              </li>
            ))}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
