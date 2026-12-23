"use client"

import { Button } from "@base-ui/react/button"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCheck,
  IconClockPlus,
  IconHeartbeat,
  IconLamp,
  IconMessageCircle,
  IconPaperclip,
  IconPlayerStop,
  IconPlus,
  IconTelescope,
  type TablerIcon,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useRef, useState } from "react"

import {
  CATEGORY_NAME,
  type Category,
  DAY_END,
  DAY_START,
  type PastDay,
  type Task,
  weekTotals,
} from "../../tide/data"
import { type Drag, useDrag } from "../../tide/drag"
import { useLanding } from "../../tide/flight"
import { Shell, TaskMenu } from "../../tide/parts"
import { actionsFor, focusControl, usePlanner } from "../../tide/planner"
import { clock, countdown, duration, span } from "../../tide/time"

import s from "./vision.module.css"

const DAY = DAY_END - DAY_START
const HOURS = Array.from({ length: DAY / 60 }, (_, index) => 6 + index)
const GLIDE = { duration: 640, easing: "cubic-bezier(0.65, 0, 0.35, 1)" }

/** The ring in its own units: a square of 600 with the band of the day at this radius. */
const SIZE = 600
const CENTER = SIZE / 2
const BAND = 232

/** Where a minute of the day is on the ring, in degrees clockwise from the start of the day. */
const angle = (minute: number) => ((minute - DAY_START) / DAY) * 360

const polar = (radius: number, degrees: number) => {
  const radians = ((degrees - 90) * Math.PI) / 180
  return `${(CENTER + radius * Math.cos(radians)).toFixed(2)},${(CENTER + radius * Math.sin(radians)).toFixed(2)}`
}

/** An arc of the ring between two minutes, held clear of its neighbours by `gap` degrees. */
const arc = (from: number, to: number, radius: number, gap = 0) => {
  const start = angle(from) + gap
  const end = Math.max(start + 0.2, angle(to) - gap)
  return `M${polar(radius, start)} A${radius},${radius} 0 ${end - start > 180 ? 1 : 0} 1 ${polar(radius, end)}`
}

/** The outline of a stretch of the band, for the slot a task would take. */
const sector = (from: number, to: number, inner: number, outer: number) => {
  const [start, end] = [angle(from) + 0.5, angle(to) - 0.5]
  const wide = end - start > 180 ? 1 : 0
  return `M${polar(outer, start)} A${outer},${outer} 0 ${wide} 1 ${polar(outer, end)} L${polar(inner, end)} A${inner},${inner} 0 ${wide} 0 ${polar(inner, start)} Z`
}

/** Sets an element on the ring at `degrees`, upright however far the ring has turned. */
const onRing = (radius: number, degrees: number): CSSProperties => ({
  transform: `translate(-50%, -50%) rotate(${degrees}deg) translateY(${(-radius / SIZE) * 100}cqw) rotate(${-degrees}deg)`,
})

const ICONS: Readonly<Record<Category, TablerIcon>> = {
  deep: IconTelescope,
  people: IconMessageCircle,
  admin: IconPaperclip,
  body: IconHeartbeat,
  home: IconLamp,
}

function Mark({ category, size = 18 }: { readonly category: Category; readonly size?: number }) {
  const Icon = ICONS[category]
  return (
    <span className={s.mark} data-category={category}>
      <Icon size={size} stroke={1.75} aria-hidden="true" />
    </span>
  )
}

const markOf = (category: Category) => <Mark category={category} />

/** Vision 3, Nocturne: the waking hours as a ring at night, with the time left at its heart. */
export function NocturneVision() {
  return (
    <Shell
      className={s.root ?? ""}
      words={{ waiting: "the list", day: "the ring", place: "Set on ring" }}
      mark={markOf}
    >
      <Page />
    </Shell>
  )
}

function Page() {
  const planner = usePlanner()
  const [view, setView] = useState<"day" | "week">("day")
  const ring = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const turn = useTurn()

  const drag = useDrag({
    locate: ({ x, y }, task) => {
      const box = ring.current?.getBoundingClientRect()
      if (box !== undefined) {
        const [dx, dy] = [x - box.left - box.width / 2, y - box.top - box.height / 2]
        const reach = Math.hypot(dx, dy) / box.width
        if (reach > 0.14 && reach < 0.56) {
          const degrees = (Math.atan2(dy, dx) * 180) / Math.PI + 90 - turn
          const minute = DAY_START + ((((degrees % 360) + 360) % 360) / 360) * DAY
          return minute - task.minutes / 2
        }
      }
      const rows = list.current?.getBoundingClientRect()
      return rows !== undefined &&
        x > rows.left &&
        x < rows.right &&
        y > rows.top &&
        y < rows.bottom
        ? "waiting"
        : null
    },
  })

  return (
    <>
      <header className={s.header}>
        <h1>
          {planner.today.toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
        </h1>
        <ToggleGroup
          className={s.switch}
          aria-label="View"
          value={[view]}
          onValueChange={(value: ReadonlyArray<string>) => {
            if (value[0] === "day" || value[0] === "week") setView(value[0])
          }}
        >
          <Toggle value="day">Today</Toggle>
          <Toggle value="week">Past week</Toggle>
        </ToggleGroup>
        <Button className={s.add} onClick={() => planner.openEditor(null)}>
          <IconPlus size={20} stroke={1.75} aria-hidden="true" />
          Add task
        </Button>
      </header>

      <main className={s.views}>
        <div
          className={s.view}
          data-active={view === "day" ? "" : undefined}
          inert={view !== "day"}
        >
          <div className={s.day}>
            <Waiting drag={drag} list={list} />
            <Ring drag={drag} ring={ring} turn={turn} />
            <Side />
          </div>
        </div>
        <div
          className={s.view}
          data-active={view === "week" ? "" : undefined}
          inert={view !== "week"}
        >
          <Week />
        </div>
      </main>

      {planner.running && planner.placing === null && view === "day" ? (
        <a className={s.afloat} href="#ring">
          <strong>{countdown(planner.left)}</strong>
          <span>{planner.subject?.title}</span>
        </a>
      ) : null}

      {drag.dragged === null ? null : (
        <div className={s.ghost} ref={drag.ghostRef} aria-hidden="true">
          <Mark category={drag.dragged.category} />
          {drag.dragged.title}
        </div>
      )}
    </>
  )
}

/**
 * How far the ring has turned, so the selected task sits at the top. It always takes the shorter
 * way round, which is why the number runs on instead of staying within one circle.
 */
const useTurn = () => {
  const { selected } = usePlanner()
  const [state, setState] = useState<{ turn: number; target: number | null }>({
    turn: 0,
    target: null,
  })
  const target =
    selected === null || selected.start === null
      ? state.target
      : -angle(selected.start + selected.minutes / 2)
  if (target !== null && target !== state.target) {
    const way = (((target - state.turn) % 360) + 540) % 360
    setState({ target, turn: state.turn + way - 180 })
  }
  return state.turn
}

function WaitingRow({ task, drag }: { readonly task: Task; readonly drag: Drag }) {
  const planner = usePlanner()
  const ref = useLanding<HTMLLIElement>(task.id, null, GLIDE)
  const selected = planner.selected?.id === task.id
  return (
    <li
      ref={ref}
      className={s.row}
      data-selected={selected ? "" : undefined}
      data-done={task.done ? "" : undefined}
      data-held={drag.dragged?.id === task.id ? "" : undefined}
      {...drag.handle(task)}
    >
      <button
        type="button"
        data-task={task.id}
        aria-pressed={selected}
        onClick={() => planner.select(task.id)}
      >
        <Mark category={task.category} />
        <span className={s.rowText}>
          <span className={s.rowTitle}>{task.title}</span>
          <span className={s.quiet}>
            {CATEGORY_NAME[task.category]}, {duration(task.minutes)}
            {task.done ? ", done" : ""}
          </span>
        </span>
      </button>
      <Button
        className={s.iconButton}
        aria-label={`Set ${task.title} on the ring`}
        title="Set on the ring"
        onClick={() => planner.beginPlacing(task.id)}
      >
        <IconClockPlus size={20} stroke={1.75} aria-hidden="true" />
      </Button>
      <TaskMenu task={task} className={s.iconButton} />
    </li>
  )
}

function Waiting({
  drag,
  list,
}: {
  readonly drag: Drag
  readonly list: RefObject<HTMLElement | null>
}) {
  const { waiting } = usePlanner()
  return (
    <section
      className={s.waiting}
      ref={list}
      aria-labelledby="waiting-title"
      data-over={drag.overWaiting ? "" : undefined}
    >
      <h2 id="waiting-title">Not yet set</h2>
      {waiting.length === 0 ? (
        <p className={s.quiet}>Every task has its hour. Add one, or drag an arc back here.</p>
      ) : (
        <ul>
          {waiting.map((task) => (
            <WaitingRow key={task.id} task={task} drag={drag} />
          ))}
        </ul>
      )}
    </section>
  )
}

function Ring({
  drag,
  ring,
  turn,
}: {
  readonly drag: Drag
  readonly ring: RefObject<HTMLDivElement | null>
  readonly turn: number
}) {
  const planner = usePlanner()
  const { now, running, focusTask, selected } = planner
  const { preview } = drag
  const turned = { transform: `rotate(${turn}deg)` }
  // The keyboard and screen reader reach a task through its button on the ring; the arc itself
  // answers the pointer.
  const arcProps = (task: Task) => ({
    ...drag.handle(task),
    onClick: () => planner.select(task.id),
  })
  return (
    <section className={s.dial} aria-labelledby="ring-title">
      <h2 id="ring-title" className="sr-only">
        The day on the ring
      </h2>
      <div className={s.ring} id="ring" ref={ring} data-running={running ? "" : undefined}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <circle className={s.band} cx={CENTER} cy={CENTER} r={BAND} />
          <g className={s.turning} style={turned}>
            {HOURS.map((hour) => (
              <path
                key={hour}
                className={hour === 6 ? s.seam : s.tick}
                d={`M${polar(hour === 6 ? 198 : 204, angle(hour * 60))} L${polar(hour === 6 ? 266 : 212, angle(hour * 60))}`}
              />
            ))}
            {planner.scheduled.map((task) => {
              const start = task.start ?? 0
              return (
                <path
                  key={`${task.id}-${start}-${task.minutes}`}
                  className={s.arc}
                  data-category={task.category}
                  data-done={task.done ? "" : undefined}
                  data-selected={selected?.id === task.id ? "" : undefined}
                  data-held={drag.dragged?.id === task.id ? "" : undefined}
                  d={arc(start, start + task.minutes, BAND, 0.7)}
                  pathLength={1}
                  {...arcProps(task)}
                />
              )
            })}
            {planner.sessions.map(({ taskId, from, to }) => (
              <path
                key={`${taskId}-${from}`}
                className={s.session}
                d={arc(from, Math.max(from + 0.5, to ?? now), 196)}
              />
            ))}
            {preview === null ? null : (
              <path
                className={s.preview}
                data-conflict={preview.conflict === null ? undefined : ""}
                d={sector(preview.start, preview.start + preview.task.minutes, 202, 264)}
              />
            )}
            <g className={s.hand} style={{ transform: `rotate(${angle(now)}deg)` }}>
              {running ? <path className={s.handArm} d="M300,150 L300,56" /> : null}
              <path className={s.now} d="M300,98 L300,34" />
            </g>
          </g>
          <circle className={s.minutes} cx={CENTER} cy={CENTER} r={176} pathLength={360} />
          <g className={s.second} style={{ transform: `rotate(${Math.floor(now * 60) * 6}deg)` }}>
            <circle cx={CENTER} cy={CENTER - 176} r={running ? 6 : 3} />
          </g>
        </svg>
        <div aria-hidden="true">
          {HOURS.map((hour) => (
            <span key={hour} className={s.hour} style={onRing(283, angle(hour * 60) + turn)}>
              {hour}
            </span>
          ))}
        </div>
        <ul>
          {planner.scheduled.map((task) => {
            const start = task.start ?? 0
            const Icon = task.done ? IconCheck : ICONS[task.category]
            return (
              <li
                key={task.id}
                className={s.badge}
                style={onRing(BAND, angle(start + task.minutes / 2) + turn)}
                data-held={drag.dragged?.id === task.id ? "" : undefined}
                {...drag.handle(task)}
              >
                <button
                  type="button"
                  data-task={task.id}
                  aria-pressed={selected?.id === task.id}
                  aria-label={`${task.title}, ${span(start, task.minutes)}${task.done ? ", done" : focusTask?.id === task.id ? ", in focus" : ""}`}
                  title={task.title}
                  onClick={() => planner.select(task.id)}
                >
                  <Icon size={20} stroke={2} aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
        <Readout drag={drag} />
        <Controls />
      </div>
    </section>
  )
}

/** The middle of the ring: the one thing worth reading now. */
function Readout({ drag }: { readonly drag: Drag }) {
  const { subject, running, focusTask, left } = usePlanner()
  const { preview, dragged } = drag
  if (preview !== null)
    return (
      <div className={s.readout} data-conflict={preview.conflict === null ? undefined : ""}>
        <p className={s.about}>{preview.task.title}</p>
        <p className={s.figure}>{clock(preview.start)}</p>
        <p className={s.about}>
          {preview.conflict === null
            ? `until ${clock(preview.start + preview.task.minutes)}`
            : `Overlaps ${preview.conflict.title}`}
        </p>
      </div>
    )
  if (dragged !== null)
    return (
      <div className={s.readout}>
        <p className={s.about}>{dragged.title}</p>
        <p className={s.figure}>{duration(dragged.minutes)}</p>
        <p className={s.about}>Bring it to the ring</p>
      </div>
    )
  return (
    <div className={s.readout}>
      <p className={s.about}>{subject?.title ?? "Nothing selected"}</p>
      <p className={s.figure} role="timer" aria-label="Time left">
        {subject === null ? "00:00" : countdown(left)}
      </p>
      <p className={s.about}>
        {running
          ? left < 0
            ? "past the plan"
            : "left, in focus"
          : focusTask === null
            ? "left to focus"
            : "left, paused"}
      </p>
    </div>
  )
}

function Controls() {
  const planner = usePlanner()
  const control = focusControl(planner)
  return (
    <div className={s.controls}>
      <Button className={s.start} disabled={control.disabled} onClick={control.run}>
        <control.icon size={20} stroke={1.75} aria-hidden="true" />
        {control.label}
      </Button>
      <Button className={s.stop} disabled={planner.focusTask === null} onClick={planner.stop}>
        <IconPlayerStop size={20} stroke={1.75} aria-hidden="true" />
        Stop
      </Button>
    </div>
  )
}

function Side() {
  const planner = usePlanner()
  const { selected } = planner
  return (
    <div className={s.side}>
      <section className={s.details} aria-labelledby="details-title">
        <h2 id="details-title">{selected?.title ?? "No task selected"}</h2>
        {selected === null ? (
          <p className={s.quiet}>Choose an arc or a task to see it here.</p>
        ) : (
          <>
            <p className={s.quiet}>
              {selected.start === null
                ? "Not on the ring yet"
                : span(selected.start, selected.minutes)}
              , {duration(planner.focusedOn(selected.id))} of {duration(selected.minutes)} focused
            </p>
            <ul className={s.actions}>
              {actionsFor(planner, selected).map(({ key, label, icon: Icon, run }) => (
                <li key={key}>
                  <Button onClick={run}>
                    <Icon size={20} stroke={1.75} aria-hidden="true" />
                    {label}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section className={s.agenda} aria-labelledby="agenda-title">
        <h2 id="agenda-title">Agenda</h2>
        <ol>
          {planner.scheduled.map((task) => (
            <li key={task.id} data-done={task.done ? "" : undefined}>
              <button
                type="button"
                aria-pressed={selected?.id === task.id}
                onClick={() => planner.select(task.id)}
              >
                <span className={s.time}>{clock(task.start ?? 0)}</span>
                <Mark category={task.category} size={16} />
                <span className={s.rowTitle}>{task.title}</span>
                {task.done ? (
                  <>
                    <span className="sr-only">, done</span>
                    <IconCheck size={16} stroke={2} aria-hidden="true" />
                  </>
                ) : null}
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

const percent = (day: { readonly focused: number; readonly planned: number }) =>
  Math.round((day.focused / day.planned) * 100)

function DayRing({ day, index }: { readonly day: PastDay; readonly index: number }) {
  return (
    <span className={s.dayRing}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className={s.dayTrack} cx="60" cy="60" r="50" />
        <circle
          className={s.dayShare}
          cx="60"
          cy="60"
          r="50"
          pathLength={100}
          style={{ strokeDasharray: `${percent(day)} 100`, animationDelay: `${index * 90}ms` }}
        />
      </svg>
      <span className={s.dayPercent}>{percent(day)}%</span>
      <span className={s.dayName}>
        {day.short}
        <span className="sr-only"> focused of plan</span>
      </span>
    </span>
  )
}

function Week() {
  const { week } = usePlanner()
  const totals = weekTotals(week)
  const [key, setKey] = useState(totals.best?.key)
  const chosen = week.find((day) => day.key === key) ?? week[0]
  if (chosen === undefined) return null
  return (
    <div className={s.week}>
      <div className={s.weekHead}>
        <h2>The past week</h2>
        <p>
          {duration(totals.focused)} focused of {duration(totals.planned)} planned, {totals.done} of{" "}
          {totals.tasks} tasks done
        </p>
      </div>
      <ToggleGroup
        className={s.rings}
        aria-label="Day of the week"
        value={[chosen.key]}
        onValueChange={(value: ReadonlyArray<string>) => {
          if (value[0] !== undefined) setKey(value[0])
        }}
      >
        {week.map((day, index) => (
          <Toggle key={day.key} value={day.key}>
            <DayRing day={day} index={index} />
          </Toggle>
        ))}
      </ToggleGroup>
      <section className={s.dayDetail} key={chosen.key} aria-labelledby="day-title">
        <div>
          <h3 id="day-title">
            {chosen.long}, {chosen.date}
          </h3>
          <dl>
            <div>
              <dt>Planned</dt>
              <dd>{duration(chosen.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{duration(chosen.focused)}</dd>
            </div>
            <div>
              <dt>Tasks done</dt>
              <dd>
                {chosen.done} of {chosen.tasks.length}
              </dd>
            </div>
          </dl>
        </div>
        <ul>
          {chosen.tasks.map((task) => (
            <li key={task.title}>
              <Mark category={task.category} />
              <span className={s.rowTitle}>{task.title}</span>
              <span className={s.quiet}>
                {duration(task.focused)} of {duration(task.planned)}
                {task.done ? "" : ", not done"}
              </span>
              <span className={s.meter} aria-hidden="true">
                <i
                  data-category={task.category}
                  style={{ transform: `scaleX(${task.focused / task.planned})` }}
                />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
