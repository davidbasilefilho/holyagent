"use client"

import { Slider } from "@base-ui/react/slider"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowsMove,
  IconCheck,
  IconCircleMinus,
  IconClockPlus,
  IconMoonStars,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRotate,
  IconRotateClockwise,
  IconTrash,
} from "@tabler/icons-react"
import { type RefObject, useRef, useState } from "react"

import { CategoryIcon } from "../../tide/category-icon"
import {
  type Category,
  CATEGORIES,
  CATEGORY_NAME,
  type PastDay,
  pastWeek,
  weekTotals,
} from "../../tide/data"
import {
  focusIn,
  focusTask,
  type PlacingApi,
  prefersReducedMotion,
  usePlacing,
} from "../../tide/placing"
import { IconButton, PlacingBar, Sr, useRoot } from "../../tide/stage"
import { dayTotals, progress, remaining, type Tide, useTide } from "../../tide/store"
import {
  type Editor,
  type LengthInput,
  LONGEST,
  TaskDialog,
  useEditor,
} from "../../tide/task-dialog"
import {
  clock,
  countdown,
  DAY_END,
  dayAndMonth,
  hoursFrom,
  length,
  span,
  STEP,
  weekday,
  weekdayShort,
} from "../../tide/time"
import { useMedia } from "../../tide/use-media"

/* The clock face, in the units of its drawing: a square of 680 with the ring around its centre. */
const SIZE = 680
const CENTRE = SIZE / 2
const RADIUS = 272
const BAND = 54
/** The degrees at the top of the ring that belong to no hour: the night between two days. */
const NIGHT = 10

const rounded = (value: number) => Math.round(value * 100) / 100

/** The point at an angle (0 is the top, clockwise) and a distance from the centre. */
const polar = (angle: number, radius: number) => {
  const turn = ((angle - 90) * Math.PI) / 180
  return {
    x: rounded(CENTRE + radius * Math.cos(turn)),
    y: rounded(CENTRE + radius * Math.sin(turn)),
  }
}

/** An arc along the ring, as a line to be stroked. */
const arc = (from: number, to: number, radius = RADIUS) => {
  const start = polar(from, radius)
  const end = polar(to, radius)
  return `M${start.x} ${start.y}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${end.x} ${end.y}`
}

/** The outline of a piece of the ring. */
const piece = (from: number, to: number) => {
  const outer = RADIUS + BAND / 2
  const inner = RADIUS - BAND / 2
  const large = to - from > 180 ? 1 : 0
  const [a, b, c, d] = [polar(from, outer), polar(to, outer), polar(to, inner), polar(from, inner)]
  return `M${a.x} ${a.y}A${outer} ${outer} 0 ${large} 1 ${b.x} ${b.y}L${c.x} ${c.y}A${inner} ${inner} 0 ${large} 0 ${d.x} ${d.y}Z`
}

interface Parts {
  readonly tide: Tide
  readonly api: PlacingApi
  readonly editor: Editor
}

const Mark = ({ category }: { readonly category: Category }) => (
  <span className="mark" data-kind={category}>
    <CategoryIcon category={category} size={18} />
  </span>
)

/** The turn, closest to the current one, that brings an angle to the top. */
const turnTo = (current: number, angle: number) => {
  const difference = (((-angle - current) % 360) + 540) % 360
  return current + difference - 180
}

function Face({
  tide,
  api,
  angle,
  turn,
  face,
}: Pick<Parts, "tide" | "api"> & {
  readonly angle: (minute: number) => number
  readonly turn: number
  readonly face: RefObject<SVGSVGElement | null>
}) {
  const { placing } = api
  const { active, phase } = tide
  const upright = { transform: `rotate(${-turn}deg)` }
  const hand = active && active.start !== null ? active : null
  return (
    <svg ref={face} className="face" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
      <g className="dial" style={{ transform: `rotate(${turn}deg)` }}>
        <path className="ring" d={arc(angle(tide.dayStart), angle(DAY_END))} strokeWidth={BAND} />
        {hoursFrom(tide.dayStart).map((hour) => {
          const at = angle(hour * 60)
          const from = polar(at, RADIUS + BAND / 2 + 6)
          const to = polar(at, RADIUS + BAND / 2 + (hour % 3 === 0 ? 16 : 11))
          const label = polar(at, RADIUS + BAND / 2 + 32)
          return (
            <g key={hour}>
              <line className="hour" x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
              {hour % 3 === 0 && (
                <g transform={`translate(${label.x} ${label.y})`}>
                  <text className="hour-name" style={upright}>
                    {String(hour).padStart(2, "0")}
                  </text>
                </g>
              )}
            </g>
          )
        })}
        {tide.scheduled.map((task, index) => {
          const start = task.start ?? 0
          const from = angle(start) + 0.35
          const to = angle(start + task.minutes) - 0.35
          const reached = from + (to - from) * progress(task)
          const sign = polar((from + to) / 2, RADIUS - BAND / 2 - 24)
          const lifted = placing?.task.id === task.id
          return (
            /* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the pointer's shortcut to the agenda, whose buttons do the same by key */
            <g
              key={task.id}
              className="arc"
              data-kind={task.category}
              data-selected={tide.picked?.id === task.id ? "" : undefined}
              data-running={active?.id === task.id && phase === "running" ? "" : undefined}
              data-lifted={lifted ? "" : undefined}
              onClick={() => tide.select(task.id)}
              {...api.dragProps(task, () => task.minutes / 2)}
            >
              <path
                className="arc-plan"
                d={arc(from, to)}
                pathLength={1}
                strokeWidth={BAND}
                style={{ animationDelay: `${index * 60}ms` }}
              />
              {task.focused > 0 && (
                <path
                  className="arc-focus"
                  d={arc(from, Math.max(reached, from + 0.2))}
                  strokeWidth={BAND}
                />
              )}
              <g transform={`translate(${sign.x} ${sign.y})`}>
                <g className="sign" style={upright}>
                  <g transform="translate(-10 -10)">
                    {task.done ? (
                      <IconCheck size={20} stroke={2.5} />
                    ) : (
                      <CategoryIcon category={task.category} size={20} />
                    )}
                  </g>
                </g>
              </g>
            </g>
          )
        })}
        {tide.minute < DAY_END && (
          <path
            className="moment"
            d={`M${CENTRE} ${CENTRE - RADIUS - BAND / 2 - 8}V${CENTRE - RADIUS + BAND / 2 + 8}`}
            style={{ transform: `rotate(${angle(tide.minute)}deg)` }}
          />
        )}
        {hand && (
          <g
            className="hand"
            data-kind={hand.category}
            style={{
              transform: `rotate(${angle((hand.start ?? 0) + hand.focused / 60)}deg)`,
            }}
          >
            <path d={`M${CENTRE} ${CENTRE - RADIUS - BAND / 2}V${CENTRE - 184}`} />
            <circle cx={CENTRE} cy={CENTRE - 184} r={6} />
          </g>
        )}
        {placing && placing.start !== null && (
          <path
            className="landing"
            data-clash={placing.clash ? "" : undefined}
            d={piece(angle(placing.start), angle(placing.start + placing.task.minutes))}
          />
        )}
      </g>
    </svg>
  )
}

function Readout({ tide, api, editor }: Parts) {
  const { placing } = api
  const { focus: task, active, phase } = tide
  if (placing && placing.start !== null)
    return (
      <div
        className="readout"
        data-clash={placing.clash ? "" : undefined}
        {...api.previewProps(false)}
      >
        <p className="readout-what">{placing.task.title}</p>
        <p className="readout-number">{clock(placing.start)}</p>
        <p className="readout-note">
          {placing.clash
            ? `${placing.clash.title} is there until ${clock((placing.clash.start ?? 0) + placing.clash.minutes)}`
            : `would land here, until ${clock(placing.start + placing.task.minutes)}`}
        </p>
      </div>
    )
  if (!task)
    return (
      <div className="readout">
        <p className="readout-number">{clock(tide.minute)}</p>
        <p className="readout-note">Nothing is planned</p>
        <div className="readout-actions">
          <button type="button" className="button primary" data-home="" onClick={editor.add}>
            <IconPlus size={18} aria-hidden="true" /> Add task
          </button>
        </div>
      </div>
    )
  const live = active?.id === task.id
  const state = live ? phase : "idle"
  return (
    <div className="readout" data-state={state}>
      <p className="readout-what">{task.title}</p>
      <p
        className="readout-number"
        role="timer"
        aria-label="Time left"
        data-long={remaining(task) >= 3600 ? "" : undefined}
      >
        {countdown(remaining(task))}
      </p>
      <output className="readout-note">
        {
          {
            idle: placing ? "Drag it onto the ring" : task.done ? "Done" : "to go",
            running: "left, and counting",
            paused: "left, on hold",
            finished: "Time is up",
          }[state]
        }
      </output>
      <div className="readout-actions">
        {state === "running" ? (
          <button type="button" className="button primary" data-home="" onClick={tide.pause}>
            <IconPlayerPauseFilled size={18} aria-hidden="true" /> Pause
          </button>
        ) : state === "finished" ? (
          <button type="button" className="button primary" onClick={() => tide.toggleDone(task.id)}>
            <IconCheck size={18} aria-hidden="true" /> Done
          </button>
        ) : (
          <button
            type="button"
            className="button primary"
            data-home=""
            onClick={() => tide.start(task.id)}
          >
            <IconPlayerPlayFilled size={18} aria-hidden="true" />
            {state === "paused" ? "Resume" : "Start focus"}
          </button>
        )}
        {state === "finished" && (
          <button type="button" className="button" onClick={() => tide.extend(task.id)}>
            <IconPlus size={18} aria-hidden="true" /> 15 min
          </button>
        )}
        {(state === "running" || state === "paused") && (
          <button
            type="button"
            className="button"
            onClick={(event) => {
              tide.stop()
              focusIn(event.currentTarget.closest(".stage"), "[data-home]")
            }}
          >
            <IconPlayerStopFilled size={18} aria-hidden="true" /> Stop
          </button>
        )}
      </div>
    </div>
  )
}

function Unscheduled({
  tide,
  api,
  listRef,
}: Pick<Parts, "tide" | "api"> & { readonly listRef: RefObject<HTMLElement | null> }) {
  return (
    <section
      className="panel waiting"
      ref={listRef}
      aria-labelledby="waiting-title"
      data-over={api.placing?.overList ? "" : undefined}
    >
      <header>
        <h2 id="waiting-title">Unscheduled</h2>
        <span className="count">{tide.waiting.length}</span>
      </header>
      {tide.waiting.length === 0 ? (
        <p className="empty">Every task has its hour. Drag one here to take it off the ring.</p>
      ) : (
        <ul>
          {tide.waiting.map((task) => (
            <li key={task.id} className="row" data-done={task.done ? "" : undefined}>
              <button
                type="button"
                className="row-main"
                aria-pressed={tide.picked?.id === task.id}
                data-task={task.id}
                data-lifted={api.placing?.task.id === task.id ? "" : undefined}
                onClick={() => tide.select(task.id)}
                {...api.dragProps(task)}
              >
                <Mark category={task.category} />
                <span>
                  <span className="row-title">{task.title}</span>
                  <span className="row-note">
                    <Sr>, {CATEGORY_NAME[task.category]}, </Sr>
                    {length(task.minutes)}
                    {task.done && ", done"}
                  </span>
                </span>
              </button>
              <IconButton label={`Schedule ${task.title}`} onClick={() => api.begin(task)}>
                <IconClockPlus size={20} aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Detail({ tide, api, editor }: Parts) {
  const root = useRoot()
  const { picked: task } = tide
  if (!task) return null
  return (
    <section className="panel detail" aria-labelledby="detail-title" data-kind={task.category}>
      <header>
        <Mark category={task.category} />
        <div>
          <h2 id="detail-title">{task.title}</h2>
          <p className="row-note">
            {CATEGORY_NAME[task.category]},{" "}
            {task.start === null ? "not on the ring" : span(task.start, task.minutes)}
          </p>
        </div>
      </header>
      <p className="detail-focus">
        {length(Math.floor(task.focused / 60))} of {length(task.minutes)} focused
        {task.done && ", done"}
      </p>
      <div className="detail-actions">
        {tide.focus?.id !== task.id && (
          <button
            type="button"
            className="button primary full"
            onClick={() => {
              tide.start(task.id)
              focusIn(root.current, "[data-home]")
            }}
          >
            <IconPlayerPlayFilled size={18} aria-hidden="true" /> Focus on this instead
          </button>
        )}
        <button type="button" className="button" onClick={() => tide.toggleDone(task.id)}>
          <IconCheck size={18} aria-hidden="true" /> {task.done ? "Not done" : "Done"}
        </button>
        <button type="button" className="button" onClick={() => api.begin(task)}>
          {task.start === null ? (
            <IconClockPlus size={18} aria-hidden="true" />
          ) : (
            <IconArrowsMove size={18} aria-hidden="true" />
          )}
          {task.start === null ? "Schedule" : "Move"}
        </button>
        <button type="button" className="button" onClick={() => editor.edit(task)}>
          <IconPencil size={18} aria-hidden="true" /> Edit
        </button>
        <button
          type="button"
          className="button"
          onClick={() => {
            tide.remove(task.id)
            focusIn(root.current, "[data-home]")
          }}
        >
          <IconTrash size={18} aria-hidden="true" /> Remove
        </button>
        {task.start !== null && (
          <button
            type="button"
            className="button full"
            onClick={() => {
              tide.unschedule(task.id)
              tide.select(task.id)
              focusTask(root.current, task.id)
            }}
          >
            <IconCircleMinus size={18} aria-hidden="true" /> Take off the ring
          </button>
        )}
      </div>
    </section>
  )
}

function Agenda({ tide }: Pick<Parts, "tide">) {
  const totals = dayTotals(tide.scheduled)
  return (
    <section className="panel agenda" aria-labelledby="agenda-title">
      <header>
        <h2 id="agenda-title">Agenda</h2>
        <span className="count">
          {totals.done} of {totals.tasks} done
        </span>
      </header>
      {tide.scheduled.length === 0 ? (
        <p className="empty">The ring is empty. Drag a task onto it.</p>
      ) : (
        <ol>
          {tide.scheduled.map((task) => (
            <li key={task.id}>
              <button
                type="button"
                className="row-main"
                aria-pressed={tide.picked?.id === task.id}
                data-task={task.id}
                data-kind={task.category}
                data-done={task.done ? "" : undefined}
                onClick={() => tide.select(task.id)}
              >
                <span className="agenda-time">{clock(task.start ?? 0)}</span>
                <span className="row-title">{task.title}</span>
                <span className="agenda-sign">
                  {task.done ? (
                    <IconCheck size={18} aria-hidden="true" />
                  ) : (
                    <CategoryIcon category={task.category} size={18} />
                  )}
                  <Sr>{task.done ? "Done" : CATEGORY_NAME[task.category]}</Sr>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** One day as a small ring, filled to the share of its plan that was focused, by category. */
function DayRing({ day, order }: { readonly day: PastDay; readonly order: number }) {
  const shares = CATEGORIES.map(
    (category) =>
      day.tasks
        .filter((task) => task.category === category)
        .reduce((sum, task) => sum + task.focused, 0) / day.planned,
  )
  return (
    <svg className="day-ring" viewBox="0 0 120 120" aria-hidden="true">
      <circle className="day-track" cx={60} cy={60} r={50} />
      {CATEGORIES.map((category, index) => {
        const share = shares[index] ?? 0
        if (share === 0) return null
        const start = shares.slice(0, index).reduce((sum, before) => sum + before, 0)
        return (
          <circle
            key={category}
            className="day-part"
            data-kind={category}
            cx={60}
            cy={60}
            r={50}
            pathLength={1}
            strokeDasharray={`${Math.max(share - 0.006, 0.004)} 1`}
            style={{
              transform: `rotate(${start * 360 - 90}deg)`,
              animationDelay: `${order * 90}ms`,
            }}
          />
        )
      })}
    </svg>
  )
}

const percent = (day: PastDay) => Math.round((day.focused / day.planned) * 100)

function Week({ tide }: Pick<Parts, "tide">) {
  const days = pastWeek(tide.date)
  const totals = weekTotals(days)
  const [chosen, choose] = useState(days.length - 1)
  return (
    <section className="week" aria-labelledby="week-title">
      <header className="week-head">
        <h2 id="week-title">The past seven days</h2>
        <p>
          {length(totals.focused)} focused of {length(totals.planned)} planned, {totals.done} of{" "}
          {totals.tasks} tasks done
        </p>
      </header>
      <Tabs.Root value={chosen} onValueChange={(value) => choose(Number(value))}>
        <Tabs.List className="days" aria-label="Days of the past week">
          {days.map((day, index) => (
            <Tabs.Tab key={day.date.getTime()} value={index} className="day-tab">
              <span className="day-dial">
                <DayRing day={day} order={index} />
                <span className="day-share">
                  {percent(day)}
                  <span>%</span>
                </span>
              </span>
              <span className="day-name">{weekdayShort(day.date)}</span>
              <span className="day-sum">{length(day.focused)}</span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {days.map((day, index) => (
          <Tabs.Panel key={day.date.getTime()} value={index} className="panel day-panel">
            <header>
              <h3>
                {weekday(day.date)} {dayAndMonth(day.date)}
              </h3>
              <p className="row-note">
                {length(day.focused)} of {length(day.planned)} focused, {day.done} of{" "}
                {day.tasks.length} done
              </p>
            </header>
            <ol>
              {day.tasks.map((task) => (
                <li key={task.title} data-kind={task.category}>
                  <span className="agenda-time">{clock(task.start)}</span>
                  <Mark category={task.category} />
                  <span className="day-task">
                    <span className="row-title">{task.title}</span>
                    <span className="row-note">
                      <Sr>{CATEGORY_NAME[task.category]}, </Sr>
                      {task.done ? "Done" : "Not finished"}
                    </span>
                  </span>
                  <span className="day-bar" aria-hidden="true">
                    <span style={{ width: `${(task.minutes / 180) * 100}%` }}>
                      <span style={{ width: `${(task.focused / task.minutes) * 100}%` }} />
                    </span>
                  </span>
                  <span className="day-figure">
                    {length(task.focused)} of {length(task.minutes)}
                  </span>
                </li>
              ))}
            </ol>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </section>
  )
}

const LengthSlider: LengthInput = ({ minutes, onChange }) => (
  <Slider.Root
    className="slider"
    value={minutes}
    min={STEP}
    max={LONGEST}
    step={STEP}
    onValueChange={(value) => onChange(value)}
  >
    <Slider.Value className="slider-value">{() => length(minutes)}</Slider.Value>
    <Slider.Control className="slider-control">
      <Slider.Track className="slider-track">
        <Slider.Indicator className="slider-fill" />
        <Slider.Thumb
          className="slider-thumb"
          getAriaLabel={() => "Length"}
          getAriaValueText={(_, value) => length(value)}
        />
      </Slider.Track>
    </Slider.Control>
  </Slider.Root>
)

/** The night clock: the ring of the day, or the seven rings of the week. */
export function Nocturne() {
  const tide = useTide()
  const editor = useEditor()
  const root = useRoot()
  const face = useRef<SVGSVGElement>(null)
  const list = useRef<HTMLElement>(null)
  const [view, setView] = useState<"day" | "week">("day")
  const [side, setSide] = useState<"waiting" | "agenda">("waiting")
  const narrow = useMedia("(max-width: 699px)")

  const waking = DAY_END - tide.dayStart
  const angle = (minute: number) => NIGHT / 2 + ((minute - tide.dayStart) / waking) * (360 - NIGHT)

  // A task that is chosen, or moved while chosen, turns the ring until it sits at the top.
  const chosen = tide.scheduled.find((task) => task.id === tide.selectedId)
  const top = chosen ? angle((chosen.start ?? 0) + chosen.minutes / 2) : null
  const [turned, setTurned] = useState<{ top: number | null; turn: number }>({ top: null, turn: 0 })
  if (top !== turned.top)
    setTurned({ top, turn: top === null ? turned.turn : turnTo(turned.turn, top) })
  const { turn } = turned

  const api = usePlacing(tide, {
    root,
    list,
    strict: true,
    onBegin: (by) => {
      setView("day")
      if (by === "keys")
        face.current?.scrollIntoView({
          block: "nearest",
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        })
    },
    timeAt: (x, y, grab) => {
      const box = face.current?.getBoundingClientRect()
      if (!box) return null
      const dx = x - box.left - box.width / 2
      const dy = y - box.top - box.height / 2
      const distance = (Math.hypot(dx, dy) / box.width) * SIZE
      if (distance < 150 || distance > CENTRE + 20) return null
      const pointed = (Math.atan2(dy, dx) * 180) / Math.PI + 90 - turn
      const on = ((pointed % 360) + 360) % 360
      return tide.dayStart + ((on - NIGHT / 2) / (360 - NIGHT)) * waking - grab
    },
  })
  const parts = { tide, api, editor }
  const waiting = <Unscheduled tide={tide} api={api} listRef={list} />
  const agenda = <Agenda tide={tide} />

  return (
    <Tabs.Root
      className="page"
      value={view}
      onValueChange={(value) => setView(value as "day" | "week")}
      render={<main />}
    >
      <header className="top">
        <h1>
          <span>{weekday(tide.date)}</span> <span className="date">{dayAndMonth(tide.date)}</span>
        </h1>
        <Tabs.List className="views" aria-label="View">
          <Tabs.Tab value="day" className="view">
            Today
          </Tabs.Tab>
          <Tabs.Tab value="week" className="view">
            <IconMoonStars size={18} aria-hidden="true" /> Past week
          </Tabs.Tab>
          <Tabs.Indicator className="view-mark" />
        </Tabs.List>
        <button type="button" className="button add" onClick={editor.add}>
          <IconPlus size={18} aria-hidden="true" /> Add task
        </button>
      </header>
      <Tabs.Panel value="day" className="day">
        {!narrow && waiting}
        <section className="clock" aria-label="The ring of the day">
          <Face tide={tide} api={api} angle={angle} turn={turn} face={face} />
          <Readout {...parts} />
        </section>
        <div className="side">
          <Detail {...parts} />
          {!narrow && agenda}
        </div>
        {narrow && (
          <Tabs.Root
            className="lists"
            value={side}
            onValueChange={(value) => setSide(value as "waiting" | "agenda")}
          >
            <Tabs.List className="views" aria-label="Lists">
              <Tabs.Tab value="waiting" className="view">
                Unscheduled
              </Tabs.Tab>
              <Tabs.Tab value="agenda" className="view">
                Agenda
              </Tabs.Tab>
              <Tabs.Indicator className="view-mark" />
            </Tabs.List>
            <Tabs.Panel value="waiting" keepMounted>
              {waiting}
            </Tabs.Panel>
            <Tabs.Panel value="agenda">{agenda}</Tabs.Panel>
          </Tabs.Root>
        )}
        <PlacingBar
          api={api}
          verb="Set on the ring"
          earlier={<IconRotate size={18} aria-hidden="true" />}
          later={<IconRotateClockwise size={18} aria-hidden="true" />}
        />
      </Tabs.Panel>
      <Tabs.Panel value="week" className="week-panel">
        <Week tide={tide} />
      </Tabs.Panel>
      {api.placing?.by === "pointer" && (
        <div className="ghost" ref={api.ghost} data-dragging="" aria-hidden="true">
          <div
            className="lifted"
            data-kind={api.placing.task.category}
            data-over={api.placing.start === null ? undefined : ""}
          >
            <CategoryIcon category={api.placing.task.category} />
            <span>{api.placing.task.title}</span>
          </div>
        </div>
      )}
      <TaskDialog
        editor={editor}
        tide={tide}
        mark={(category) => <Mark category={category} />}
        Length={LengthSlider}
        onSaved={(id) => tide.select(id)}
      />
    </Tabs.Root>
  )
}
