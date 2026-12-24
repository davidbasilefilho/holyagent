"use client"

import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconBasket,
  IconBook,
  IconBriefcase2,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCircleDashed,
  IconMessageCircle2,
  IconMoon,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRotateClockwise2,
  IconRun,
  IconTrash,
} from "@tabler/icons-react"
import { type RefObject, useRef, useState } from "react"

import {
  CATEGORY_NAMES,
  type Category,
  type PastDay,
  type Task,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_TOTAL,
} from "../../_tide/data"
import { swapView } from "../../_tide/motion"
import { Notices } from "../../_tide/notices"
import { PlaceBar } from "../../_tide/place-bar"
import { TaskDialog } from "../../_tide/task-dialog"
import {
  clock,
  countdown,
  dayNumber,
  duration,
  HOURS,
  lastWeek,
  lastWeekLabel,
  monthName,
  span,
  weekdayName,
} from "../../_tide/time"
import { describeTask, type Tide, useTide, vars } from "../../_tide/use-tide"
import { angleOf, arcOf, minuteAt, RING, sector, SWEEP } from "./dial"
import { fonts } from "./fonts"

import css from "./nocturne.module.css"

const MOTION = { duration: 700, easing: "cubic-bezier(0.45, 0, 0.2, 1)" }

const ICONS = {
  work: IconBriefcase2,
  errands: IconBasket,
  health: IconRun,
  learning: IconBook,
  people: IconMessageCircle2,
} as const satisfies Record<Category, typeof IconBook>

const THEME = `${css.theme} ${fonts}`

function Orb({ category, done = false }: { readonly category: Category; readonly done?: boolean }) {
  const Icon = done ? IconCheck : ICONS[category]
  return (
    <span aria-hidden className={css.orb} data-category={category}>
      <Icon size={18} stroke={done ? 2.5 : 1.75} />
    </span>
  )
}

const mark = (category: Category) => <Orb category={category} />

const PANELS = [
  { name: "waiting", label: "Waiting" },
  { name: "task", label: "Task" },
  { name: "agenda", label: "Agenda" },
] as const

type Panel = (typeof PANELS)[number]["name"]

/** Vision 3: a ring of waking hours, a hand that sweeps it and one large readout. */
export function Nocturne() {
  const [week, setWeek] = useState(false)
  const [panel, setPanel] = useState<Panel>("waiting")
  const dial = useRef<HTMLDivElement | null>(null)
  const tray = useRef<HTMLElement | null>(null)
  const [turn, setTurn] = useState(() => -angleOf(9 * 60 + 45))

  const tide = useTide({
    policy: "strict",
    motion: MOTION,
    tray,
    locate: (x, y) => {
      const box = dial.current?.getBoundingClientRect()
      if (!box) return null
      const dx = x - box.x - box.width / 2
      const dy = y - box.y - box.height / 2
      const reach = Math.hypot(dx, dy) / (box.width / 720)
      if (reach < RING.inner * 0.55 || reach > RING.outer * 1.2) return null
      return minuteAt((Math.atan2(dx, -dy) * 180) / Math.PI - turn)
    },
  })
  const { now, placing, selected } = tide

  // The selected task, or the outline moved by keys, comes to the top of the ring by the short way.
  const top =
    placing === null
      ? selected?.start == null
        ? null
        : selected.start + selected.minutes / 2
      : placing.via === "keys" && placing.start !== null
        ? placing.start + placing.task.minutes / 2
        : null
  if (top !== null) {
    const away = (((-angleOf(top) - turn) % 360) + 540) % 360
    if (Math.abs(away - 180) > 0.01) setTurn(turn + away - 180)
  }

  const select = (task: Task) => {
    tide.select(task.id)
    setPanel("task")
  }

  return (
    <main className={`${css.page} ${THEME}`} data-panel={panel}>
      <header className={css.header}>
        <h1>
          {now === 0 ? "\u00a0" : weekdayName(now)}
          <span>{now === 0 ? "" : `${dayNumber(now)} ${monthName(now)}`}</span>
        </h1>
        <nav aria-label="View" className={css.views}>
          <button
            type="button"
            aria-pressed={!week}
            onClick={() => week && swapView(() => setWeek(false))}
          >
            Today
          </button>
          <button
            type="button"
            aria-pressed={week}
            onClick={() => !week && swapView(() => setWeek(true))}
          >
            Last week
          </button>
        </nav>
        <button type="button" className={css.button} onClick={() => tide.openAdd()}>
          <IconPlus aria-hidden size={20} /> Add task
        </button>
      </header>

      {week ? (
        <Week now={now} />
      ) : (
        <div className={css.today}>
          <Dial tide={tide} dial={dial} turn={turn} onSelect={select} />
          <div className={css.panels}>
            {PANELS.map(({ name, label }) => (
              <button
                key={name}
                type="button"
                aria-pressed={panel === name}
                onClick={() => setPanel(name)}
              >
                {label}
                {name === "task" ? null : (
                  <span>{name === "waiting" ? tide.waiting.length : tide.scheduled.length}</span>
                )}
              </button>
            ))}
          </div>
          <Waiting
            tide={tide}
            tray={tray}
            onSelect={select}
            onPlace={(task) => tide.placeByKeys(task)}
          />
          <div className={css.right}>
            <Details tide={tide} />
            <Agenda tide={tide} onSelect={select} />
          </div>
        </div>
      )}

      {placing?.via === "pointer" ? (
        <div ref={tide.holdGhost} className={css.ghost} data-category={placing.task.category}>
          <Orb category={placing.task.category} />
          <strong>{placing.task.title}</strong>
        </div>
      ) : null}
      <TaskDialog tide={tide} theme={THEME} mark={mark} />
      <Notices theme={THEME} viewport={css.toasts} toast={undefined} />
    </main>
  )
}

const NIGHT = SWEEP + (360 - SWEEP) / 2

function Dial({
  tide,
  dial,
  turn,
  onSelect,
}: {
  readonly tide: Tide
  readonly dial: RefObject<HTMLDivElement | null>
  readonly turn: number
  readonly onSelect: (task: Task) => void
}) {
  const { placing, timer, focus } = tide
  const lifted = placing?.task.id
  const reached =
    timer !== null && focus !== null && focus.start !== null
      ? focus.start + Math.min(focus.minutes, tide.spent / 60)
      : timer !== null
        ? tide.shownMinute
        : null
  return (
    <section aria-label="Today’s ring" className={css.dialBox}>
      <div ref={dial} className={css.dial} style={vars({ "--turn": `${turn}deg` })}>
        <svg viewBox="-360 -360 720 720" className={css.ring} aria-hidden>
          <defs>
            <mask id="draw" maskUnits="userSpaceOnUse" x="-360" y="-360" width="720" height="720">
              <circle
                r={(RING.inner + RING.outer) / 2}
                pathLength={1}
                className={css.draw}
                transform="rotate(-90)"
              />
            </mask>
          </defs>
          <path className={css.track} d={sector(-0.8, SWEEP + 0.8, undefined, 14)} />
          {HOURS.map((hour) => (
            <line
              key={hour}
              className={css.tick}
              y1={-RING.inner + 6}
              y2={-RING.inner + (hour % 3 === 0 ? 20 : 14)}
              transform={`rotate(${angleOf(hour * 60).toFixed(2)})`}
            />
          ))}
          <g mask="url(#draw)">
            {tide.scheduled.map((task) => (
              <g
                key={task.id}
                data-category={task.category}
                data-lifted={lifted === task.id}
                data-selected={tide.selected?.id === task.id}
                className={css.arc}
              >
                <path
                  aria-hidden="true"
                  d={arcOf(task.start, task.minutes)}
                  onPointerDown={(event) => tide.grab(event, task)}
                  onClick={() => onSelect(task)}
                />
                {tide.secondsOf(task) < 30 ? null : (
                  <path
                    className={css.spent}
                    d={arcOf(task.start, Math.max(2, task.minutes * tide.shareOf(task)))}
                  />
                )}
              </g>
            ))}
          </g>
          {placing === null || placing.start === null ? null : (
            <path
              className={css.landing}
              data-clash={placing.clash !== null}
              d={arcOf(placing.start, placing.task.minutes)}
            />
          )}
          {tide.shownMinute === null ? null : (
            <line
              className={css.present}
              y1={-RING.inner + 14}
              y2={-RING.outer - 10}
              transform={`rotate(${angleOf(tide.shownMinute).toFixed(3)})`}
            />
          )}
          {reached === null || focus === null ? null : (
            <g
              className={css.hand}
              data-category={focus.category}
              data-running={tide.running}
              style={{ transform: `rotate(${angleOf(reached).toFixed(4)}deg)` }}
            >
              <line y1={-206} y2={-RING.outer + 4} />
              <circle cy={-206} r={7} />
            </g>
          )}
        </svg>
        {HOURS.map((hour) => (
          <span
            key={hour}
            aria-hidden
            className={css.hour}
            data-main={hour % 3 === 0}
            style={vars({ "--angle": `${angleOf(hour * 60).toFixed(2)}deg` })}
          >
            {String(hour).padStart(2, "0")}
          </span>
        ))}
        <span aria-hidden className={css.night} style={vars({ "--angle": `${NIGHT}deg` })}>
          <IconMoon size={16} stroke={1.75} />
        </span>
        <ol>
          {tide.scheduled.map((task) => (
            <li
              key={task.id}
              data-move={task.id}
              className={css.seat}
              data-lifted={lifted === task.id}
              style={vars({
                "--angle": `${angleOf(task.start + task.minutes / 2).toFixed(2)}deg`,
              })}
            >
              <button
                type="button"
                data-item={task.id}
                data-category={task.category}
                data-small={task.minutes < 30}
                className={css.badge}
                aria-pressed={tide.selected?.id === task.id}
                aria-label={`${task.title}, ${CATEGORY_NAMES[task.category]}, ${describeTask(task, tide.secondsOf(task))}`}
                title={task.title}
                onPointerDown={(event) => tide.grab(event, task)}
                onClick={() => onSelect(task)}
              >
                <Orb category={task.category} done={task.done} />
              </button>
            </li>
          ))}
        </ol>
        <Readout tide={tide} />
      </div>
    </section>
  )
}

/** The middle of the ring: one large figure that says what is happening. */
function Readout({ tide }: { readonly tide: Tide }) {
  const { placing, focus, timer, running, left, minute } = tide
  if (placing !== null) {
    const { start, task, clash } = placing
    return (
      <div className={css.readout}>
        <p className={css.figure} data-clash={clash !== null}>
          {start === null ? duration(task.minutes) : clock(start)}
        </p>
        <p className={css.caption} data-clash={clash !== null}>
          {clash === null ? null : <IconAlertTriangle aria-hidden size={18} />}
          {placing.returning
            ? "Back to the waiting list"
            : start === null
              ? "Bring it to the ring"
              : clash === null
                ? `until ${clock(start + task.minutes)}`
                : `Overlaps ${clash.title}`}
        </p>
        <PlaceBar
          tide={tide}
          className={css.placeBar}
          earlier={
            <>
              <IconChevronLeft aria-hidden size={18} /> Earlier
            </>
          }
          later={
            <>
              Later <IconChevronRight aria-hidden size={18} />
            </>
          }
        >
          {task.title}
        </PlaceBar>
      </div>
    )
  }
  if (focus === null)
    return (
      <div className={css.readout}>
        <p className={css.figure}>{minute === null ? "--:--" : clock(minute)}</p>
        <p className={css.caption}>Choose a task to focus on it</p>
      </div>
    )
  return (
    <div className={css.readout}>
      <p className={css.figure} data-long={Math.abs(left) >= 6000}>
        {left < 0 ? "+" : ""}
        {countdown(Math.abs(left))}
      </p>
      <p className={css.caption}>
        {left < 0 ? "over on" : "left of"} <strong>{focus.title}</strong>
      </p>
      <div className={css.controls}>
        <button
          type="button"
          data-start
          className={css.primary}
          onClick={() => (running ? tide.pause() : tide.start(focus))}
        >
          {running ? (
            <IconPlayerPause aria-hidden size={20} />
          ) : (
            <IconPlayerPlay aria-hidden size={20} />
          )}
          {running ? "Pause" : timer === null ? "Start focus" : "Resume"}
        </button>
        <button
          type="button"
          className={css.round}
          aria-label="Stop"
          title="Stop"
          disabled={timer === null}
          onClick={tide.stop}
        >
          <IconPlayerStop aria-hidden size={20} />
        </button>
        <button
          type="button"
          className={css.round}
          aria-label="+5 minutes of focus without the timer"
          title="Add five minutes you spent without the timer"
          onClick={() => tide.log(focus, 5)}
        >
          +5
        </button>
      </div>
    </div>
  )
}

function Waiting({
  tide,
  tray,
  onSelect,
  onPlace,
}: {
  readonly tide: Tide
  readonly tray: RefObject<HTMLElement | null>
  readonly onSelect: (task: Task) => void
  readonly onPlace: (task: Task) => void
}) {
  const { waiting, placing } = tide
  return (
    <section
      ref={tray}
      className={`${css.panel} ${css.waiting}`}
      aria-labelledby="waiting-title"
      data-target={placing?.returning === true}
    >
      <h2 id="waiting-title">Waiting for an hour</h2>
      {waiting.length === 0 ? (
        <p className={css.empty}>Every task has its hour on the ring.</p>
      ) : (
        <ul className={css.list}>
          {waiting.map((task) => (
            <li
              key={task.id}
              data-move={task.id}
              data-selected={tide.selected?.id === task.id}
              data-lifted={placing?.via === "pointer" && placing.task.id === task.id}
            >
              <button
                type="button"
                data-item={task.id}
                className={css.item}
                aria-pressed={tide.selected?.id === task.id}
                onPointerDown={(event) => tide.grab(event, task)}
                onClick={() => onSelect(task)}
              >
                <Orb category={task.category} done={task.done} />
                <strong>{task.title}</strong>
                <span>
                  {CATEGORY_NAMES[task.category]}, {duration(task.minutes)}
                </span>
              </button>
              <button
                type="button"
                className={css.put}
                aria-label={`Put ${task.title} on the ring`}
                title="Put on the ring"
                onClick={() => onPlace(task)}
              >
                <IconRotateClockwise2 aria-hidden size={20} stroke={1.75} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Details({ tide }: { readonly tide: Tide }) {
  const { selected: task, timer } = tide
  if (task === null)
    return (
      <section className={`${css.panel} ${css.details}`} aria-labelledby="task-title">
        <h2 id="task-title">No task selected</h2>
        <p className={css.empty}>Choose one on the ring or in a list to see it here.</p>
      </section>
    )
  return (
    <section
      className={`${css.panel} ${css.details}`}
      aria-labelledby="task-title"
      data-category={task.category}
    >
      <h2 id="task-title">{task.title}</h2>
      <p>
        <Orb category={task.category} done={task.done} />
        {CATEGORY_NAMES[task.category]},{" "}
        {task.start === null ? duration(task.minutes) : span(task.start, task.minutes)}
      </p>
      <div className={css.actions}>
        {timer !== null && timer.id !== task.id ? (
          <button type="button" data-wide onClick={() => tide.start(task)}>
            <IconPlayerPlay aria-hidden size={18} /> Focus on this instead
          </button>
        ) : null}
        <button type="button" onClick={() => tide.setDone(task, !task.done)}>
          {task.done ? (
            <IconArrowBackUp aria-hidden size={18} />
          ) : (
            <IconCheck aria-hidden size={18} />
          )}
          {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => tide.openEdit(task)}>
          <IconPencil aria-hidden size={18} /> Edit
        </button>
        <button type="button" onClick={() => tide.placeByKeys(task)}>
          <IconRotateClockwise2 aria-hidden size={18} />
          {task.start === null ? "Schedule" : "Move"}
        </button>
        <button type="button" onClick={() => tide.remove(task)}>
          <IconTrash aria-hidden size={18} /> Remove
        </button>
        {task.start === null ? null : (
          <button type="button" data-wide onClick={() => tide.unschedule(task)}>
            <IconCircleDashed aria-hidden size={18} /> Take off the ring
          </button>
        )}
      </div>
    </section>
  )
}

function Agenda({
  tide,
  onSelect,
}: {
  readonly tide: Tide
  readonly onSelect: (task: Task) => void
}) {
  const { totals } = tide
  return (
    <section className={`${css.panel} ${css.agenda}`} aria-labelledby="agenda-title">
      <h2 id="agenda-title">
        Agenda{" "}
        <span>
          {duration(Math.floor(totals.focused))} of {duration(totals.planned)} focused
        </span>
      </h2>
      <ol className={css.list}>
        {tide.scheduled.map((task) => (
          <li key={task.id} data-selected={tide.selected?.id === task.id}>
            <button
              type="button"
              className={css.line}
              aria-pressed={tide.selected?.id === task.id}
              onClick={() => onSelect(task)}
            >
              <span>{clock(task.start)}</span>
              <strong data-done={task.done}>{task.title}</strong>
              {task.done ? <IconCheck aria-label="Done" size={18} /> : null}
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

const WEEK_RING = { inner: 40, outer: 52 }
const share = (day: PastDay) => Math.min(1, day.focused / day.planned)

function Week({ now }: { readonly now: number }) {
  const [chosen, setChosen] = useState(1)
  const dates = lastWeek(now)
  const day = WEEK[chosen] ?? WEEK[0]
  if (day === undefined) return null
  return (
    <div className={css.week}>
      <section aria-labelledby="week-title">
        <div className={css.weekHead}>
          <h2 id="week-title">{lastWeekLabel(now)}</h2>
          <p>
            {duration(WEEK_TOTAL.focused)} focused of {duration(WEEK_TOTAL.planned)} planned,{" "}
            {WEEK_TOTAL.done} of {WEEK_TOTAL.tasks} tasks done
          </p>
        </div>
        <ul className={css.rings}>
          {WEEK.map((one, index) => {
            const date = dates[index]
            return (
              <li key={one.name}>
                <button
                  type="button"
                  aria-pressed={index === chosen}
                  onClick={() => swapView(() => setChosen(index))}
                >
                  <span className={css.small}>
                    <svg viewBox="-56 -56 112 112" aria-hidden>
                      <path d={sector(0, 359.99, WEEK_RING, 0)} />
                      <circle
                        r={46}
                        pathLength={1}
                        transform="rotate(-90)"
                        style={vars({ "--share": share(one), "--order": index })}
                      />
                    </svg>
                    <strong>
                      {Math.round(share(one) * 100)}
                      <span>%</span>
                    </strong>
                  </span>
                  <span className={css.dayName}>
                    {one.short}
                    <span className={css.rest}>{one.name.slice(3)}</span>{" "}
                    <span>{date === undefined ? "" : dayNumber(date)}</span>
                  </span>
                  <span className={css.dayTime}>
                    {duration(one.focused)} <span>of {duration(one.planned)}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </section>
      <div className={css.below}>
        <section className={css.panel} aria-labelledby="day-title">
          <h2 id="day-title">
            {day.name}{" "}
            <span>
              {day.done} of {day.tasks.length} tasks done
            </span>
          </h2>
          <div className={css.dayDetail}>
            <svg viewBox="-330 -330 660 660" aria-hidden className={css.past}>
              <path className={css.track} d={sector(-0.8, SWEEP + 0.8, undefined, 14)} />
              {day.tasks.map((task) => (
                <g key={task.title} data-category={task.category} className={css.arc}>
                  <path d={arcOf(task.start, task.minutes)} />
                  {task.focused === 0 ? null : (
                    <path className={css.spent} d={arcOf(task.start, task.focused)} />
                  )}
                </g>
              ))}
              <text y={14}>{duration(day.focused)}</text>
            </svg>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.title}>
                  <Orb category={task.category} done={false} />
                  <span>
                    <strong>{task.title}</strong>
                    <span>
                      {clock(task.start)}, {task.done ? "done" : "not finished"}
                    </span>
                  </span>
                  <span>
                    {task.focused} of {task.minutes} min
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section className={css.panel} aria-labelledby="where-title">
          <h2 id="where-title">Where the focus went</h2>
          <ul className={css.where}>
            {WEEK_CATEGORIES.map(({ category, focused }) => (
              <li
                key={category}
                data-category={category}
                style={vars({ "--part": focused / (WEEK_CATEGORIES[0]?.focused ?? 1) })}
              >
                <Orb category={category} />
                <span>{CATEGORY_NAMES[category]}</span>
                <span>{duration(focused)}</span>
                <span aria-hidden className={css.beam} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
