"use client"

import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowBackUp,
  IconCheck,
  IconCirclePlus,
  IconPencil,
  IconPlus,
  IconRotateClockwise,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, type RefObject, type SVGProps, useRef, useState } from "react"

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
  crossfade,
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
import { geometric } from "./fonts"

import s from "./nocturne.module.css"

const THEME = `${geometric.variable} ${s.theme}`

// The ring: 0 degrees is its top, and the hours that are not awake leave a gap at the bottom.
const RADIUS = 232
const SWEEP = 340
const angleOf = (minutes: number) =>
  ((minutes - DAY_START) / (DAY_END - DAY_START)) * SWEEP - SWEEP / 2
const pointAt = (angle: number, radius: number) => {
  const radians = (angle * Math.PI) / 180
  // Rounded, so the server and the browser write the same path.
  return `${(Math.sin(radians) * radius).toFixed(2)} ${(-Math.cos(radians) * radius).toFixed(2)}`
}
const arc = (from: number, to: number, radius: number) =>
  `M${pointAt(from, radius)}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${pointAt(to, radius)}`
const taskArc = (start: number, minutes: number) =>
  arc(angleOf(start) + 0.4, angleOf(start + minutes) - 0.4, RADIUS)

/** Vision 3: the day as a clock face at night. */
export function Nocturne({ built }: { readonly built: string }) {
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
  const face = useRef<HTMLDivElement>(null)
  const [turn, setTurn] = useState(0)

  const tide = useTide({
    overlap: "refuse",
    minutesAt: (x, y) => {
      const box = face.current?.getBoundingClientRect()
      if (box === undefined) return null
      const dx = x - (box.left + box.width / 2)
      const dy = y - (box.top + box.height / 2)
      const reach = Math.hypot(dx, dy) / (box.width / 2)
      if (reach < 0.45 || reach > 1.08) return null
      const angle = (Math.atan2(dx, -dy) * 180) / Math.PI - turn
      const upright = ((((angle + 180) % 360) + 360) % 360) - 180
      return DAY_START + ((upright + SWEEP / 2) / SWEEP) * (DAY_END - DAY_START)
    },
    onPick: () => {
      face.current?.scrollIntoView({ block: "nearest" })
    },
  })

  // The ring turns the short way round until the selected task is at the top.
  const { selected } = tide
  const target =
    selected === undefined || selected.start === null
      ? turn
      : -angleOf(selected.start + selected.minutes / 2)
  const way = ((((target - turn) % 360) + 540) % 360) - 180
  if (Math.abs(way) > 0.01) setTurn(turn + way)

  const select = (id: string) => {
    tide.select(id)
    if (window.matchMedia("(max-width: 899px)").matches)
      face.current?.scrollIntoView({
        behavior: reducedMotion() ? "auto" : "smooth",
        block: "start",
      })
  }

  return (
    <div
      className={`${THEME} ${s.page}`}
      style={{ "--tick": tide.fast ? "100ms" : "1s" } as CSSProperties}
    >
      <Announcer tide={tide} />
      <header className={s.header}>
        <h1>
          {weekday} <span>{`${day} ${month}`}</span>
        </h1>
        <nav className={s.views} aria-label="Views">
          <button
            type="button"
            aria-current={view === "day"}
            onClick={() => crossfade(() => show("day"))}
          >
            Day
          </button>
          <button
            type="button"
            aria-current={view === "week"}
            onClick={() => crossfade(() => show("week"))}
          >
            Week
          </button>
        </nav>
        <button type="button" className={s.quiet} onClick={tide.add}>
          <IconPlus size={18} aria-hidden="true" />
          Add a task
        </button>
      </header>

      {view === "week" ? (
        <Week today={today} />
      ) : (
        <main className={s.day}>
          <Waiting tide={tide} onSelect={select} />
          <Face tide={tide} face={face} turn={turn} onSelect={select} />
          <aside className={s.side} aria-label="Selected task and agenda">
            <Details tide={tide} />
            <Agenda tide={tide} onSelect={select} />
          </aside>
        </main>
      )}

      <PlaceBar
        tide={tide}
        placeLabel="Set on the ring"
        classes={{
          bar: s.placeBar,
          time: s.placeTime,
          slider: s.slider,
          button: s.quiet,
          primary: s.primary,
        }}
      />
      <Ghost tide={tide} className={s.ghost}>
        {(task) => (
          <span data-category={task.category}>
            <CategoryIcon category={task.category} />
          </span>
        )}
      </Ghost>
      <TaskEditor
        tide={tide}
        theme={THEME}
        length="choices"
        mark={(category) => <CategoryIcon category={category} size={16} />}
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
          secondary: s.quiet,
          primary: s.primary,
        }}
      />
    </div>
  )
}

/** One task on the ring. The agenda holds its button, so the ring itself is for the pointer. */
function Arc({
  task,
  number,
  turn,
  active,
  selected,
  ...handlers
}: {
  readonly task: Task & { readonly start: number }
  readonly number: number
  readonly turn: number
  readonly active: boolean
  readonly selected: boolean
} & SVGProps<SVGGElement>) {
  const path = taskArc(task.start, task.minutes)
  const middle = angleOf(task.start + task.minutes / 2)
  const share = progress(task)
  return (
    <g
      className={s.arc}
      data-category={task.category}
      data-done={task.done ? "" : undefined}
      data-active={active ? "" : undefined}
      data-selected={selected ? "" : undefined}
      {...handlers}
    >
      <path className={s.arcPlan} d={path} pathLength={1} />
      {share > 0 && !task.done ? (
        <path
          className={s.arcFocus}
          d={path}
          pathLength={1}
          style={{ strokeDasharray: `${share} 2`, "--share": share } as CSSProperties}
        />
      ) : null}
      <g transform={`rotate(${middle}) translate(0 ${-RADIUS})`}>
        <g className={s.upright} style={{ transform: `rotate(${-middle - turn}deg)` }}>
          <circle r={10} />
          {task.done ? (
            <path className={s.tick} d="M-4 0.5L-1 3.5L4.5 -3" />
          ) : (
            <text y={4}>{number}</text>
          )}
        </g>
      </g>
    </g>
  )
}

function Face({
  tide,
  face,
  turn,
  onSelect,
}: {
  readonly tide: Tide
  readonly face: RefObject<HTMLDivElement | null>
  readonly turn: number
  readonly onSelect: (id: string) => void
}) {
  const { scheduled, placing, placingTask, current } = tide
  const now = angleOf(tide.now / 60)
  return (
    <section className={s.dial} aria-label="Ring of the day">
      <div className={s.face} ref={face}>
        <svg viewBox="-300 -300 600 600" aria-hidden="true">
          <g className={s.turning} style={{ transform: `rotate(${turn}deg)` }}>
            <path className={s.ring} d={arc(-SWEEP / 2, SWEEP / 2, RADIUS)} />
            {HOURS.map((hour) => {
              const angle = angleOf(hour)
              return (
                <g key={hour} transform={`rotate(${angle})`}>
                  <line className={s.hourTick} y1={-261} y2={-267} />
                  <g transform="translate(0 -283)">
                    <g className={s.upright} style={{ transform: `rotate(${-angle - turn}deg)` }}>
                      <text className={s.hour} y={5}>
                        {hour / 60}
                      </text>
                    </g>
                  </g>
                </g>
              )
            })}
            {scheduled.map((task, index) => (
              <Arc
                key={`${task.id}-${task.start}`}
                task={task}
                number={index + 1}
                turn={turn}
                active={tide.timer?.id === task.id}
                selected={tide.selected?.id === task.id}
                onClick={() => onSelect(task.id)}
                {...tide.draggable(task)}
              />
            ))}
            {placing !== null && placing.start !== null && placingTask !== undefined ? (
              <path
                className={s.preview}
                data-blocked={placing.blocker === undefined ? undefined : ""}
                d={taskArc(placing.start, placingTask.minutes)}
              />
            ) : null}
            <g className={s.now} style={{ transform: `rotate(${now}deg)` }}>
              <line y1={-206} y2={-260} />
              {tide.timer === null ? null : (
                <path className={s.hand} d="M-3 -168L-0.8 -206H0.8L3 -168Z" />
              )}
            </g>
          </g>
          {tide.timer === null ? null : (
            <g>
              <circle className={s.orbit} r={190} />
              <g className={s.seconds} data-running={tide.running && !tide.fast ? "" : undefined}>
                <circle cy={-190} r={4} />
              </g>
            </g>
          )}
        </svg>
        <Readout tide={tide} />
      </div>
      <div className={s.controls}>
        {current === undefined || placing !== null ? null : (
          <TimerControls tide={tide} task={current} main={s.primary} stop={s.quiet} />
        )}
      </div>
      <FastClock tide={tide} className={s.fast} />
    </section>
  )
}

interface Reading {
  readonly label: string
  readonly value: string
  readonly note: string
  readonly alert?: boolean
}

/** What the middle of the ring says, from what matters most to what is simply so. */
const readingOf = (tide: Tide): Reading => {
  const { placing, placingTask, current, selected } = tide
  const minute = tide.now / 60
  if (placing !== null && placingTask !== undefined) {
    if (placing.start === null)
      return {
        label: placingTask.title,
        value: span(placingTask.minutes),
        note: "Bring it to the ring",
      }
    return {
      label: placingTask.title,
      value: clock(placing.start),
      note:
        placing.blocker === undefined
          ? `until ${clock(placing.start + placingTask.minutes)}`
          : `overlaps ${placing.blocker.title}`,
      alert: placing.blocker !== undefined,
    }
  }
  if (tide.timer !== null && current !== undefined) {
    const left = remaining(current)
    return {
      label: current.title,
      value: `${left < 0 ? "+" : ""}${timer(Math.abs(left))}`,
      note: left < 0 ? "over the plan" : tide.running ? "left" : "left, paused",
    }
  }
  if (selected !== undefined && !selected.done) {
    if (selected.start === null)
      return { label: selected.title, value: span(selected.minutes), note: "not on the ring yet" }
    if (selected.start > minute)
      return {
        label: selected.title,
        value: clock(selected.start),
        note: `starts in ${span(selected.start - minute)}`,
      }
    return { label: selected.title, value: timer(remaining(selected)), note: "left" }
  }
  return {
    label: "Now",
    value: clock(minute),
    note: current === undefined ? "nothing left to do" : current.title,
  }
}

function Readout({ tide }: { readonly tide: Tide }) {
  const { label, value, note, alert } = readingOf(tide)
  return (
    <div className={s.readout} data-alert={alert === true ? "" : undefined}>
      <p>{label}</p>
      <p className={s.value} role="timer">
        {value}
      </p>
      <p>{note}</p>
    </div>
  )
}

function Waiting({
  tide,
  onSelect,
}: {
  readonly tide: Tide
  readonly onSelect: (id: string) => void
}) {
  const { waiting } = tide
  return (
    <section className={s.waiting} aria-labelledby="waiting">
      <h2 id="waiting" tabIndex={-1} data-focus-fallback="">
        Not on the ring yet
      </h2>
      {waiting.length === 0 ? (
        <p className={s.empty}>Every task has its hour. Add one to plan more.</p>
      ) : (
        <ul>
          {waiting.map((task) => (
            <li
              key={task.id}
              className={s.row}
              data-category={task.category}
              data-done={task.done ? "" : undefined}
              data-selected={tide.selected?.id === task.id ? "" : undefined}
              {...tide.draggable(task)}
            >
              <button
                type="button"
                className={s.rowMain}
                data-task={task.id}
                onClick={() => onSelect(task.id)}
              >
                <span className={s.rowMark}>
                  {task.done ? (
                    <IconCheck size={18} aria-hidden="true" />
                  ) : (
                    <CategoryIcon category={task.category} />
                  )}
                </span>
                <span className={s.rowTitle}>{task.title}</span>
                <span className={s.rowNote}>
                  <span className="sr-only">{CATEGORY_NAME[task.category]}, </span>
                  {span(task.minutes)}
                </span>
              </button>
              <button
                type="button"
                className={s.iconButton}
                aria-label={`Set ${task.title} on the ring`}
                title="Set on the ring"
                data-nodrag=""
                onClick={() => tide.pick(task.id)}
              >
                <IconCirclePlus size={20} stroke={1.5} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Details({ tide }: { readonly tide: Tide }) {
  const task = tide.selected ?? tide.current
  if (task === undefined) return null
  return (
    <section className={s.details} aria-labelledby="details" data-category={task.category}>
      <h2 id="details">{task.title}</h2>
      <p>
        <CategoryIcon category={task.category} size={16} />
        {CATEGORY_NAME[task.category]},{" "}
        {task.start === null ? "no hour yet" : range(task.start, task.minutes)}
      </p>
      <p>
        {span(task.focused / 60)} focused of {span(task.minutes)}
      </p>
      <div className={s.detailActions}>
        <button type="button" onClick={() => tide.complete(task.id, !task.done)}>
          <IconCheck size={18} stroke={1.75} aria-hidden="true" />
          {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => tide.pick(task.id)}>
          <IconRotateClockwise size={18} stroke={1.75} aria-hidden="true" />
          {task.start === null ? "Set" : "Move"}
        </button>
        <button type="button" onClick={() => tide.edit(task.id)}>
          <IconPencil size={18} stroke={1.75} aria-hidden="true" />
          Edit
        </button>
        {task.start === null ? null : (
          <button type="button" onClick={() => tide.unschedule(task.id)}>
            <IconArrowBackUp size={18} stroke={1.75} aria-hidden="true" />
            Take off
          </button>
        )}
        <button type="button" onClick={() => tide.remove(task.id)}>
          <IconTrash size={18} stroke={1.75} aria-hidden="true" />
          Remove
        </button>
      </div>
    </section>
  )
}

function Agenda({
  tide,
  onSelect,
}: {
  readonly tide: Tide
  readonly onSelect: (id: string) => void
}) {
  return (
    <section className={s.agenda} aria-labelledby="agenda">
      <h2 id="agenda">On the ring</h2>
      <ol>
        {tide.scheduled.map((task, index) => (
          <li key={task.id}>
            <button
              type="button"
              className={s.agendaRow}
              data-task={task.id}
              data-category={task.category}
              data-done={task.done ? "" : undefined}
              data-selected={tide.selected?.id === task.id ? "" : undefined}
              onClick={() => onSelect(task.id)}
            >
              <span className={s.badge}>
                {task.done ? (
                  <>
                    <IconCheck size={14} stroke={2.5} aria-hidden="true" />
                    <span className="sr-only">Done</span>
                  </>
                ) : (
                  index + 1
                )}
              </span>
              <span className={s.rowTitle}>{task.title}</span>
              <span className={s.rowNote}>{clock(task.start)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function DayRing({ day }: { readonly day: PastDay }) {
  const share = Math.min(1, day.focused / day.planned)
  return (
    <span className={s.dayRing}>
      <svg viewBox="-60 -60 120 120" aria-hidden="true">
        <circle className={s.dayPlan} r={50} />
        <circle
          className={s.dayFocus}
          r={50}
          pathLength={1}
          transform="rotate(-90)"
          style={{ strokeDasharray: `${share} 2`, "--share": share } as CSSProperties}
        />
      </svg>
      <strong>{Math.round(share * 100)}%</strong>
    </span>
  )
}

function Week({ today }: { readonly today: string }) {
  const days = pastWeek(today)
  const week = weekSummary(days)
  return (
    <main className={s.week}>
      <header>
        <h2>The last seven days</h2>
        <p>
          {span(week.focused)} focused of {span(week.planned)} planned, {week.done} of {week.tasks}{" "}
          tasks done
        </p>
      </header>
      <Tabs.Root defaultValue={days.at(-1)?.key}>
        <Tabs.List className={s.rings} aria-label="Days">
          {days.map((day) => (
            <Tabs.Tab key={day.key} value={day.key} className={s.ringTab}>
              <DayRing day={day} />
              <span className={s.dayName}>{day.short}</span>
              <span className={s.dayDate}>{day.date}</span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {days.map((day) => (
          <Tabs.Panel key={day.key} value={day.key} className={s.dayPanel}>
            <div>
              <h3>
                {day.weekday} {day.date}
              </h3>
              <dl>
                <div>
                  <dt>Focused</dt>
                  <dd>{span(day.focused)}</dd>
                </div>
                <div>
                  <dt>Planned</dt>
                  <dd>{span(day.planned)}</dd>
                </div>
                <div>
                  <dt>Tasks done</dt>
                  <dd>
                    {day.done} of {day.tasks.length}
                  </dd>
                </div>
              </dl>
            </div>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.title} data-category={task.category}>
                  <span className={s.rowMark}>
                    <CategoryIcon category={task.category} />
                  </span>
                  <span className={s.rowTitle}>
                    {task.title}
                    {task.done ? null : <em>not finished</em>}
                  </span>
                  <span className={s.rowNote}>
                    {span(task.focused)} of {span(task.minutes)}
                  </span>
                  <span className={s.taskShare} aria-hidden="true">
                    <span style={{ width: `${(task.focused / task.minutes) * 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
      <section className={s.where} aria-labelledby="where">
        <h3 id="where">Where the week went</h3>
        <ul>
          {week.categories.map(({ category, focused }) => (
            <li key={category} data-category={category}>
              <span className={s.rowMark}>
                <CategoryIcon category={category} />
              </span>
              {CATEGORY_NAME[category]}
              <span className={s.rowNote}>{span(focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
