"use client"

import {
  IconBooks,
  IconCheck,
  IconClockPlus,
  IconFileText,
  IconHeartbeat,
  IconMessageCircle,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTargetArrow,
} from "@tabler/icons-react"
import Link from "next/link"
import { type PointerEvent as ReactPointerEvent, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  pastWeek,
  type ReviewDay,
  type Task,
  weekTotals,
} from "../../tide/content"
import { cx } from "../../tide/cx"
import { focusLabel, useLiveTasks, useReading } from "../../tide/focus"
import { hidden, IconButton, Kit, type Look, taskActions } from "../../tide/kit"
import { reducedMotion } from "../../tide/motion"
import type { Range, Scheduled } from "../../tide/plan"
import {
  clock,
  countdown,
  dayMonth,
  dayNumber,
  duration,
  minuteOfDay,
  span,
  useMinute,
  useSecond,
  weekday,
  weekdayShort,
} from "../../tide/time"
import { type Tide, useTide } from "../../tide/use-tide"
import { useView } from "../../tide/view"
import { angleOf, arc, HALF, minuteUnder, piece, pointAt, RING, shortestTurn, WIDTH } from "./dial"
import { fonts } from "./fonts"

import styles from "./nocturne.module.css"

const ICONS = {
  deep: IconTargetArrow,
  people: IconMessageCircle,
  admin: IconFileText,
  health: IconHeartbeat,
  learning: IconBooks,
} as const

function Sign({ category }: { readonly category: CategoryId }) {
  const Icon = ICONS[category]
  return (
    <span className={styles.sign} data-category={category} aria-hidden="true">
      <Icon size={16} stroke={2} />
    </span>
  )
}

const LOOK: Look = {
  tokens: `${styles.tokens} ${fonts}`,
  mark: (category) => <Sign category={category} />,
}

const VIEWS = ["day", "week"] as const

/** Figures that keep their place while they count, whatever the width of each digit. */
function Digits({ text }: { readonly text: string }) {
  return (
    <span className={styles.digits}>
      <span aria-hidden="true">
        {text.split("").map((character, index) => (
          <span key={`${text.length - index}`} data-mark={character === ":" || undefined}>
            {character}
          </span>
        ))}
      </span>
      <span className={hidden}>{text}</span>
    </span>
  )
}

function Arc({
  task,
  tide,
  number,
}: {
  readonly task: Scheduled
  readonly tide: Tide
  readonly number: number
}) {
  const { share } = useReading(task, tide.focus)
  const from = angleOf(task.start, tide.range) + 0.5
  const to = angleOf(task.start + task.minutes, tide.range) - 0.5
  const path = arc(RING, from, to)
  const selected = tide.selectedId === task.id
  return (
    <g
      className={styles.arc}
      data-category={task.category}
      data-selected={selected || undefined}
      data-carried={tide.drag?.id === task.id || tide.placing?.id === task.id || undefined}
      style={{ "--order": number }}
    >
      <path d={path} pathLength={1} className={styles.arcPlan} />
      <path
        d={path}
        pathLength={1}
        className={styles.arcDone}
        style={{ strokeDasharray: `${share} 2`, opacity: share > 0 ? 1 : 0 }}
      />
      {selected ? (
        <path d={arc(RING + WIDTH / 2 + 7, from, to)} className={styles.arcMark} />
      ) : null}
    </g>
  )
}

/** The present moment: a bright tick, which grows into the sweeping hand while a task runs. */
function Hand({ range, running }: { readonly range: Range; readonly running: boolean }) {
  const angle = angleOf(minuteOfDay(useSecond()), range)
  return (
    <g className={styles.hand} style={{ transform: `rotate(${angle}deg)` }}>
      {running ? <line x1="0" x2="0" y1={-182} y2={-RING} className={styles.beam} /> : null}
      <line x1="0" x2="0" y1={-RING + 30} y2={-RING - 32} className={styles.tick} />
      {running ? <circle cx="0" cy={-182} r="5" className={styles.bead} /> : null}
    </g>
  )
}

function Clockface({ tide, turn }: { readonly tide: Tide; readonly turn: number }) {
  const { range, agenda, drag, placing, running } = tide
  const upright = { transform: `rotate(${-turn}deg)` }
  const target =
    drag?.zone === "day" && drag.start !== null
      ? { id: drag.id, start: drag.start, blocked: drag.blocker !== null }
      : placing === null
        ? null
        : { ...placing, blocked: false }
  const landing = tide.taskOf(target?.id)
  const hours = Array.from(
    { length: (range.to - range.from) / 60 + 1 },
    (_, index) => range.from + index * 60,
  )
  return (
    <svg
      viewBox={`${-HALF} ${-HALF} ${HALF * 2} ${HALF * 2}`}
      className={styles.face}
      role="img"
      aria-label={`The day as a ring from ${clock(range.from)} to ${clock(range.to)}, with ${agenda.length} tasks on it. The agenda lists them.`}
    >
      <g className={styles.wheel} style={{ transform: `rotate(${turn}deg)` }}>
        <path
          d={arc(RING, angleOf(range.from, range), angleOf(range.to, range))}
          className={styles.track}
          style={{ strokeWidth: WIDTH }}
        />
        {hours.map((hour, index) => {
          const angle = angleOf(hour, range)
          const [x1, y1] = pointAt(RING + WIDTH / 2 + 5, angle)
          const [x2, y2] = pointAt(RING + WIDTH / 2 + 11, angle)
          const [x, y] = pointAt(RING + WIDTH / 2 + 28, angle)
          return (
            <g key={hour} className={styles.hour}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} />
              {index % 2 === 0 ? (
                <g transform={`translate(${x} ${y})`}>
                  <text className={styles.upright} style={upright}>
                    {clock(hour).slice(0, 2)}
                  </text>
                </g>
              ) : null}
            </g>
          )
        })}
        {agenda.map((task, index) => (
          <Arc key={`${task.id}-${task.start}`} task={task} tide={tide} number={index + 1} />
        ))}
        {agenda.map((task, index) => {
          const [x, y] = pointAt(
            RING - WIDTH / 2 - 17,
            angleOf(task.start + task.minutes / 2, range),
          )
          return (
            <g key={task.id} transform={`translate(${x} ${y})`} data-category={task.category}>
              <text className={cx(styles.number, styles.upright)} style={upright}>
                {index + 1}
              </text>
            </g>
          )
        })}
        {target === null || landing === null ? null : (
          <path
            className={styles.landing}
            data-blocked={target.blocked || undefined}
            d={piece(
              RING - WIDTH / 2 - 3,
              RING + WIDTH / 2 + 3,
              angleOf(target.start, range),
              angleOf(target.start + landing.minutes, range),
            )}
          />
        )}
        <Hand range={range} running={running} />
      </g>
      {tide.focus === null ? null : (
        <g className={styles.sweep} data-running={running || undefined}>
          <path d={arc(182, -46, 0)} />
          <circle cx="0" cy="-182" r="4" />
        </g>
      )}
    </svg>
  )
}

/** The words in the middle of the ring: always the one thing that is happening. */
function Readout({ tide }: { readonly tide: Tide }) {
  const { drag, placing, focus, running, current, selected } = tide
  const now = useMinute()
  const { remaining } = useReading(current, focus)
  const carried = tide.taskOf(drag?.id ?? placing?.id)

  if (carried !== null) {
    const start = placing?.start ?? drag?.start ?? null
    const blocker = drag?.blocker ?? null
    return (
      <div className={styles.readout} data-blocked={blocker !== null || undefined}>
        <p className={styles.readTitle}>{carried.title}</p>
        <p className={styles.numerals}>
          <Digits text={start === null ? "--:--" : clock(start)} />
        </p>
        <p className={styles.readNote}>
          {blocker !== null && blocker.start !== null
            ? `Taken by ${blocker.title}`
            : start === null
              ? "Bring it to the ring"
              : `until ${clock(start + carried.minutes)}`}
        </p>
      </div>
    )
  }

  const idle = focus === null && selected === null
  return (
    <div className={styles.readout}>
      <p className={styles.readTitle}>
        {current === null ? "Nothing left to do" : idle ? "It is now" : current.title}
      </p>
      <p
        className={styles.numerals}
        role={focus === null ? undefined : "timer"}
        aria-label={focus === null ? undefined : "Time left"}
      >
        <Digits text={idle || current === null ? clock(minuteOfDay(now)) : countdown(remaining)} />
      </p>
      <p className={styles.readNote}>
        {current === null
          ? "Every task is done"
          : idle
            ? current.start === null
              ? `Next, ${current.title}`
              : `${current.start <= minuteOfDay(now) ? "On now" : `At ${clock(current.start)}`}, ${current.title}`
            : focus === null
              ? "to focus"
              : running
                ? remaining < 0
                  ? "over the plan"
                  : "left to focus"
                : "paused"}
      </p>
      {current === null ? null : (
        <div className={styles.run}>
          <button
            type="button"
            className={styles.primary}
            data-start=""
            onClick={() => tide.toggleFocus(current.id)}
          >
            {running ? (
              <IconPlayerPauseFilled aria-hidden="true" size={16} />
            ) : (
              <IconPlayerPlayFilled aria-hidden="true" size={16} />
            )}
            {focusLabel(tide, current)}
          </button>
          {focus === null ? null : (
            <button type="button" className={styles.secondary} onClick={tide.stopFocus}>
              <IconPlayerStopFilled aria-hidden="true" size={16} />
              Stop
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function Dial({
  tide,
  face,
  turn,
  minuteAt,
}: {
  readonly tide: Tide
  readonly face: React.RefObject<HTMLDivElement | null>
  readonly turn: number
  readonly minuteAt: (x: number, y: number) => number | null
}) {
  const down = useRef<{ x: number; y: number } | null>(null)
  /** The task whose arc lies under the point, or close beside it. */
  const taskAt = (event: ReactPointerEvent) => {
    if ((event.target as Element).closest("button") !== null) return null
    const minute = minuteAt(event.clientX, event.clientY)
    if (minute === null) return null
    const gap = (task: Scheduled) =>
      Math.max(task.start - minute, minute - task.start - task.minutes, 0)
    const [nearest] = tide.agenda.toSorted((one, other) => gap(one) - gap(other))
    return nearest !== undefined && gap(nearest) < 10 ? nearest : null
  }
  return (
    <div
      ref={face}
      className={styles.dial}
      data-surface=""
      onPointerDown={(event) => {
        down.current = { x: event.clientX, y: event.clientY }
        const task = taskAt(event)
        if (task !== null && tide.placing === null) tide.grab(task.id, event)
      }}
      onPointerUp={(event) => {
        const from = down.current
        down.current = null
        if (from === null || tide.drag !== null) return
        if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > 5) return
        const minute = minuteAt(event.clientX, event.clientY)
        const placed = tide.taskOf(tide.placing?.id)
        if (placed !== null) {
          if (minute !== null) tide.placeAt(minute - placed.minutes / 2 + 7.5)
          return
        }
        const task = taskAt(event)
        if (task !== null) tide.select(task.id)
      }}
    >
      <Clockface tide={tide} turn={turn} />
      <Readout tide={tide} />
    </div>
  )
}

function Unscheduled({ tide }: { readonly tide: Tide }) {
  return (
    <section
      className={styles.list}
      aria-labelledby="unscheduled"
      data-drop="shelf"
      data-over={tide.drag?.zone === "shelf" || undefined}
    >
      <h2 id="unscheduled">
        Unscheduled <span>{tide.waiting.length}</span>
      </h2>
      {tide.waiting.length === 0 ? (
        <p className={styles.empty}>
          Everything has its hour. Drag a task here to take it off the ring.
        </p>
      ) : (
        <ul>
          {tide.waiting.map((task) => (
            <li
              key={task.id}
              className={styles.star}
              data-item={task.id}
              data-done={task.done || undefined}
              data-selected={tide.selectedId === task.id || undefined}
              data-carried={tide.drag?.id === task.id || undefined}
              onPointerDown={(event) => tide.grab(task.id, event)}
            >
              <button
                type="button"
                className={styles.starMain}
                data-task={task.id}
                aria-pressed={tide.selectedId === task.id}
                onClick={() => tide.select(task.id)}
                onContextMenu={(event) => tide.openMenu(task.id, event.currentTarget, event)}
              >
                <Sign category={task.category} />
                <span>
                  <span className={styles.name}>{task.title}</span>{" "}
                  <span className={styles.meta}>
                    {duration(task.minutes)}
                    <span className={hidden}>, {categoryName(task.category)}</span>
                    {task.done ? ", done" : ""}
                  </span>
                </span>
              </button>
              <IconButton
                tokens={LOOK.tokens}
                className={styles.iconButton}
                label={`Schedule ${task.title}`}
                hint="Schedule"
                data-no-drag=""
                onClick={() => tide.beginPlacing(task.id)}
              >
                <IconClockPlus aria-hidden="true" size={20} stroke={1.75} />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Agenda({ tide }: { readonly tide: Tide }) {
  return (
    <section className={cx(styles.list, styles.agenda)} aria-labelledby="agenda">
      <h2 id="agenda">
        Agenda{" "}
        <span>
          {tide.totals.done} of {tide.totals.tasks} done
        </span>
      </h2>
      <ol>
        {tide.agenda.map((task, index) => (
          <li
            key={task.id}
            className={styles.entry}
            data-item={task.id}
            data-category={task.category}
            data-done={task.done || undefined}
            data-selected={tide.selectedId === task.id || undefined}
            data-carried={tide.drag?.id === task.id || undefined}
            onPointerDown={(event) => tide.grab(task.id, event)}
          >
            <button
              type="button"
              data-task={task.id}
              aria-pressed={tide.selectedId === task.id}
              onClick={() => tide.select(tide.selectedId === task.id ? null : task.id)}
              onContextMenu={(event) => tide.openMenu(task.id, event.currentTarget, event)}
            >
              <span className={styles.entryNumber}>{index + 1}</span>{" "}
              <span className={styles.entryTime}>{clock(task.start)}</span>{" "}
              <span className={styles.name}>{task.title}</span>
              {task.done ? (
                <>
                  <IconCheck aria-hidden="true" size={16} />
                  <span className={hidden}>, done</span>
                </>
              ) : null}
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Details({ tide }: { readonly tide: Tide }) {
  const task: Task | null = tide.selected ?? tide.current
  if (task === null) return null
  return (
    <section className={styles.details} aria-label="Selected task" data-category={task.category}>
      <Sign category={task.category} />
      <div>
        <h2>{task.title}</h2>
        <p className={styles.meta}>
          {categoryName(task.category)},{" "}
          {task.start === null
            ? `${duration(task.minutes)}, not scheduled`
            : span(task.start, task.minutes)}
        </p>
      </div>
      <div className={styles.actions} role="toolbar" aria-label={`Actions for ${task.title}`}>
        {taskActions(tide, task)
          .filter(({ id }) => id !== "focus")
          .map(({ id, label, icon, run }) => (
            <IconButton
              key={id}
              tokens={LOOK.tokens}
              className={styles.action}
              label={label}
              onClick={run}
            >
              {icon}
            </IconButton>
          ))}
      </div>
    </section>
  )
}

const RADIUS = 52

function DayRing({
  day,
  order,
  chosen,
  onChoose,
}: {
  readonly day: ReviewDay
  readonly order: number
  readonly chosen: boolean
  readonly onChoose: () => void
}) {
  const share = day.planned === 0 ? 0 : Math.min(1, day.focused / day.planned)
  return (
    <li>
      <button type="button" className={styles.moon} aria-pressed={chosen} onClick={onChoose}>
        <span className={styles.moonDay}>
          {day.isToday ? "Today" : weekdayShort(day.date)}{" "}
          <span className={styles.moonDate}>{dayNumber(day.date)}</span>
        </span>
        <span className={styles.moonFace}>
          <svg viewBox="-60 -60 120 120" aria-hidden="true">
            <circle r={RADIUS} className={styles.moonTrack} />
            <circle
              r={RADIUS}
              pathLength={1}
              className={styles.moonFill}
              style={{ "--share": share, "--order": order }}
            />
          </svg>
          <span className={styles.moonShare}>
            {Math.round(share * 100)}
            <small>%</small>
          </span>
        </span>
        <span className={styles.moonNote}>
          {duration(day.focused)}
          <span> of {duration(day.planned)}</span>
        </span>
      </button>
    </li>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const days = pastWeek(tide.minute, useLiveTasks(tide.plan))
  const totals = weekTotals(days)
  const [chosen, choose] = useState(6)
  const day = days[chosen]
  const most = Math.max(...totals.categories.map(({ focused }) => focused), 1)
  return (
    <div className={styles.week}>
      <h2 className={styles.weekLead}>
        {duration(totals.focused)} focused{" "}
        <span>of {duration(totals.planned)} planned in the past seven days</span>
      </h2>
      <ol className={styles.moons} aria-label="The past seven days">
        {days.map((entry, index) => (
          <DayRing
            key={entry.date.getTime()}
            day={entry}
            order={index}
            chosen={index === chosen}
            onChoose={() => choose(index)}
          />
        ))}
      </ol>
      {day === undefined ? null : (
        <section className={styles.night} aria-labelledby="night" aria-live="polite">
          <h3 id="night">
            {day.isToday ? "Today so far" : `${weekday(day.date)}, ${dayMonth(day.date)}`}{" "}
            <span>
              {day.done} of {day.tasks.length} tasks done
            </span>
          </h3>
          <ul key={chosen}>
            {day.tasks.map((task) => (
              <li key={`${task.title}-${task.start}`} data-done={task.done || undefined}>
                <Sign category={task.category} />
                <span className={styles.name}>
                  {task.title}
                  <span className={hidden}>{task.done ? ", done" : ", not done"}</span>
                </span>
                {task.done ? (
                  <IconCheck aria-hidden="true" size={16} />
                ) : (
                  <span className={styles.meta}>not done</span>
                )}
                <span className={styles.entryTime}>
                  {duration(task.focused)} of {duration(task.minutes)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className={styles.tones} aria-labelledby="tones">
        <h3 id="tones">Where the focus went</h3>
        <ul>
          {totals.categories.map(({ id, name, focused }) => (
            <li key={id} data-category={id}>
              <Sign category={id} />
              <span>{name}</span>
              <span className={styles.entryTime}>{duration(focused)}</span>
              <span className={styles.toneBar} aria-hidden="true">
                <span style={{ width: `${(focused / most) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

/** The whole vision: the ring with the lists beside it, and the week as seven small rings. */
export function Nocturne() {
  const [view, show] = useView(VIEWS, "day")
  const [turn, setTurn] = useState(0)
  const [list, showList] = useState<"waiting" | "agenda">("waiting")
  const face = useRef<HTMLDivElement>(null)
  const minuteAt = (x: number, y: number) => {
    const box = face.current?.getBoundingClientRect()
    return box === undefined ? null : minuteUnder(box, x, y, turn, range, 62)
  }
  const tide = useTide({
    shelf: "unscheduled list",
    overlap: "refuse",
    hold: "middle",
    settle: { duration: 0, easing: "linear" },
    minuteAt,
    showDay: () => {
      if (view === "week") show("day", false)
      else
        face.current?.scrollIntoView({
          block: "nearest",
          behavior: reducedMotion() ? "instant" : "smooth",
        })
    },
  })
  const { range, selected, drag, placing } = tide
  const carried = tide.taskOf(drag?.id)

  // The selected task comes to the top, by the shorter way round. The ring rests while a task is
  // being placed, so the hours do not move under it.
  const goal =
    selected === null || selected.start === null
      ? 0
      : -angleOf(selected.start + selected.minutes / 2, range)
  const way = shortestTurn(turn, goal)
  if (drag === null && placing === null && Math.abs(way) > 0.001) setTurn(turn + way)

  return (
    <Kit tide={tide} look={LOOK}>
      <div className={cx(styles.root, LOOK.tokens)}>
        <header className={styles.top}>
          <Link href="/" prefetch={false} className={styles.brand}>
            Tide
          </Link>
          <h1>
            {weekday(tide.minute)} <span>{dayMonth(tide.minute)}</span>
          </h1>
          <nav className={styles.switch} aria-label="View">
            <button type="button" aria-pressed={view === "day"} onClick={() => show("day")}>
              Day
            </button>
            <button type="button" aria-pressed={view === "week"} onClick={() => show("week")}>
              Week
            </button>
          </nav>
          <button type="button" className={styles.secondary} onClick={tide.openAdd}>
            <IconPlus aria-hidden="true" size={18} />
            Add task
          </button>
        </header>
        <main className={styles.main}>
          {view === "week" ? (
            <Week tide={tide} />
          ) : (
            <div className={styles.day} data-list={list}>
              <Dial tide={tide} face={face} turn={turn} minuteAt={minuteAt} />
              <Details tide={tide} />
              <nav className={cx(styles.switch, styles.lists)} aria-label="List">
                <button
                  type="button"
                  aria-pressed={list === "waiting"}
                  onClick={() => showList("waiting")}
                >
                  Unscheduled {tide.waiting.length}
                </button>
                <button
                  type="button"
                  aria-pressed={list === "agenda"}
                  onClick={() => showList("agenda")}
                >
                  Agenda {tide.agenda.length}
                </button>
              </nav>
              <Unscheduled tide={tide} />
              <Agenda tide={tide} />
            </div>
          )}
        </main>
        {carried === null ? null : (
          <div
            ref={tide.ghostRef}
            aria-hidden="true"
            className={styles.ghost}
            data-category={carried.category}
            data-blocked={drag?.blocker ? "" : undefined}
          >
            <Sign category={carried.category} />
            <span className={styles.name}>{carried.title}</span>
          </div>
        )}
      </div>
    </Kit>
  )
}
