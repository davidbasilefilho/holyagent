"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconAlertCircle,
  IconArrowBackUp,
  IconCheck,
  IconChevronRight,
  IconPencil,
  IconPlayerPlay,
  IconPlus,
  IconRotateClockwise,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import { type MouseEvent, useRef, useState } from "react"

import {
  type Category,
  CATEGORY_NAMES,
  DAY_END,
  DAY_START,
  type PastDay,
  pastWeek,
  summarizeWeek,
  type Task,
} from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { CATEGORY_ICONS } from "../../tide/icons"
import {
  Announcer,
  cx,
  Digits,
  FocusControls,
  Hidden,
  PlaceBar,
  SpeedSwitch,
  Stage,
  TaskDialog,
  Tip,
  useEditor,
} from "../../tide/kit"
import { useShift } from "../../tide/motion"
import { conflictAt, type Planner, progress, remaining, snap, usePlanner } from "../../tide/planner"
import { clock, countdown, fullDate, length, span, weekday } from "../../tide/time"

import styles from "./nocturne.module.css"

const EASE = { duration: 700, easing: "cubic-bezier(0.65, 0, 0.35, 1)" }

/** The ring's drawing is a square of this size; the hours run round it but for a gap at midnight. */
const SIZE = 640
const CENTRE = SIZE / 2
const RADIUS = 248
const GAP = 24
const SWEEP = 360 - GAP
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => index)

/** Degrees clockwise from the middle of the gap. */
const angle = (minutes: number) => GAP / 2 + ((minutes - DAY_START) / (DAY_END - DAY_START)) * SWEEP

const point = (radius: number, degrees: number) => {
  const turn = (degrees * Math.PI) / 180
  return [CENTRE + radius * Math.sin(turn), CENTRE - radius * Math.cos(turn)] as const
}

/** Coordinates are rounded so the built page and the browser write the same path. */
const pair = (radius: number, degrees: number) =>
  point(radius, degrees)
    .map((value) => value.toFixed(2))
    .join(" ")

const arc = (radius: number, from: number, to: number) =>
  `M${pair(radius, from)} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${pair(radius, to)}`

/** The place of something set upright on the ring, as a share of its size. */
const onRing = (radius: number, degrees: number) => {
  const [x, y] = point(radius, degrees)
  return { left: `${((x / SIZE) * 100).toFixed(3)}%`, top: `${((y / SIZE) * 100).toFixed(3)}%` }
}

export function Nocturne({ fonts }: { readonly fonts: string }) {
  return <Stage theme={cx(styles.theme, fonts)} day={Day} />
}

function Mark({ category, size = 18 }: { readonly category: Category; readonly size?: number }) {
  const Icon = CATEGORY_ICONS[category]
  return (
    <Icon size={size} stroke={2} className={styles.mark} data-tone={category} aria-hidden="true" />
  )
}

const mark = (category: Category) => <Mark category={category} />

/** The ring's rotation, which always turns the shorter way to bring `goal` to the top. */
const useTurn = (goal: number | null) => {
  const [turn, setTurn] = useState({ goal, degrees: goal === null ? 0 : -goal })
  if (turn.goal === goal) return turn.degrees
  const away = (((((goal === null ? 0 : -goal) - turn.degrees) % 360) + 540) % 360) - 180
  const next = { goal, degrees: turn.degrees + away }
  setTurn(next)
  return next.degrees
}

type View = "day" | "week"

function Day({ today }: { readonly today: Date }) {
  const planner = usePlanner(today)
  const editor = useEditor()
  const [view, setView] = useState<View>("day")
  const [list, setList] = useState<"waiting" | "agenda">("agenda")
  const ring = useRef<HTMLDivElement>(null)
  const { selected, placing } = planner

  const chosen = selected?.start
  const turn = useTurn(
    selected === undefined || typeof chosen !== "number"
      ? null
      : angle(chosen + selected.duration / 2),
  )

  /** The start a task would take with its middle under a point, or null off the ring. */
  const startAt = (x: number, y: number, duration: number) => {
    const box = ring.current?.getBoundingClientRect()
    if (box === undefined || box.width === 0) return null
    const dx = x - box.left - box.width / 2
    const dy = y - box.top - box.height / 2
    const distance = (Math.hypot(dx, dy) / box.width) * SIZE
    if (distance < 120 || distance > 350) return null
    const degrees = ((((Math.atan2(dx, -dy) * 180) / Math.PI - turn) % 360) + 360) % 360
    const minutes = DAY_START + ((degrees - GAP / 2) / SWEEP) * (DAY_END - DAY_START)
    return snap(minutes - duration / 2, duration)
  }

  const { drag, ghostRef, handle } = useTaskDrag({
    locate: (held, id) => {
      const task = planner.tasks.find((item) => item.id === id)
      return task === undefined ? null : startAt(held.x, held.y, task.duration)
    },
    drop: planner.schedule,
    // On a narrow screen the waiting tasks can lie a scroll away from the ring, so the ring comes to them.
    lift: () => ring.current?.scrollIntoView({ block: "nearest" }),
    landing: EASE,
  })
  const dragged = planner.tasks.find((task) => task.id === drag?.id)

  const place = (id: string) => {
    if (planner.beginPlacing(id)) ring.current?.scrollIntoView({ block: "nearest" })
  }

  const target =
    dragged !== undefined && drag !== null && drag.start !== null
      ? { task: dragged, start: drag.start }
      : dragged === undefined
        ? placing
        : null
  const blocker =
    target === null
      ? undefined
      : conflictAt(planner.tasks, target.task.id, target.start, target.task.duration)

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href="/" prefetch={false} className={styles.brand}>
          Tide
        </Link>
        <h1 className={styles.date}>
          {fullDate(today)}
          <span>{clock(planner.now)}</span>
          {planner.active !== undefined && (
            <span className={styles.live}>{countdown(remaining(planner.active))} left</span>
          )}
        </h1>
        <ToggleGroup
          aria-label="View"
          className={styles.switch}
          value={[view]}
          onValueChange={([next]) => next !== undefined && setView(next)}
        >
          <Toggle value="day" className={styles.switchItem}>
            Day
          </Toggle>
          <Toggle value="week" className={styles.switchItem}>
            Week
          </Toggle>
        </ToggleGroup>
        <button type="button" className={styles.quiet} data-focus="home" onClick={editor.add}>
          <IconPlus size={18} aria-hidden="true" /> New task
        </button>
      </header>

      {view === "week" ? (
        <Week today={today} />
      ) : (
        <div className={styles.day} data-list={list}>
          <section className={styles.dial} aria-label="Today’s ring">
            <div className={styles.ring} ref={ring}>
              <Ring
                planner={planner}
                turn={turn}
                target={target}
                blocked={blocker !== undefined}
                dragged={drag?.id}
                handle={handle}
                startAt={startAt}
              />
              <Readout planner={planner} target={target} blocker={blocker} holding={dragged} />
            </div>
          </section>

          <div className={styles.lists}>
            <ToggleGroup
              aria-label="List"
              className={cx(styles.switch, styles.listSwitch)}
              value={[list]}
              onValueChange={([next]) => next !== undefined && setList(next)}
            >
              <Toggle value="agenda" className={styles.switchItem}>
                Agenda
              </Toggle>
              <Toggle value="waiting" className={styles.switchItem}>
                Waiting {planner.waiting.length}
              </Toggle>
            </ToggleGroup>
          </div>
          <Waiting planner={planner} dragged={drag?.id} handle={handle} onPlace={place} />
          <section className={styles.agenda} aria-labelledby="agenda-title">
            <h2 id="agenda-title">Agenda</h2>
            <ol>
              {planner.scheduled.map((task, index) => (
                <li key={task.id}>
                  <button
                    type="button"
                    className={styles.entry}
                    data-focus={task.id}
                    data-done={task.done || undefined}
                    data-running={planner.timer?.id === task.id || undefined}
                    aria-pressed={selected?.id === task.id}
                    onClick={() => planner.select(selected?.id === task.id ? null : task.id)}
                    {...handle(task.id)}
                  >
                    <span className={styles.number}>{index + 1}</span>
                    <span className={styles.time}>{clock(task.start ?? 0)}</span>
                    <Mark category={task.category} />
                    <span className={styles.name}>{task.title}</span>
                    {task.done && <IconCheck size={16} stroke={2.5} aria-hidden="true" />}
                    <Hidden>
                      , {length(task.duration)}, {CATEGORY_NAMES[task.category]}
                      {task.done && ", done"}
                    </Hidden>
                  </button>
                </li>
              ))}
            </ol>
          </section>
          <div className={styles.side}>
            {placing !== null ? (
              <PlaceBar planner={planner} key={placing.task.id} className={styles.placeBar} />
            ) : (
              <Detail
                planner={planner}
                task={selected ?? planner.active ?? planner.next}
                onPlace={place}
                onEdit={editor.edit}
              />
            )}
          </div>
          <div className={styles.speed}>
            <SpeedSwitch planner={planner} />
          </div>
        </div>
      )}

      {dragged !== undefined && (
        <div ref={ghostRef} className={styles.ghost} aria-hidden="true">
          <Mark category={dragged.category} /> {dragged.title}
        </div>
      )}
      <Announcer planner={planner} />
      <TaskDialog planner={planner} editor={editor} mark={mark} />
    </main>
  )
}

type Handle = ReturnType<typeof useTaskDrag>["handle"]

interface Target {
  readonly task: Task
  readonly start: number
}

/**
 * The hours, the tasks as arcs, the present moment and the hand of the timer. The arcs answer to a
 * pointer; the agenda beside the ring selects the same tasks by keyboard and for a screen reader.
 */
function Ring({
  planner,
  turn,
  target,
  blocked,
  dragged,
  handle,
  startAt,
}: {
  readonly planner: Planner
  readonly turn: number
  readonly target: Target | null
  readonly blocked: boolean
  readonly dragged: string | undefined
  readonly handle: Handle
  readonly startAt: (x: number, y: number, duration: number) => number | null
}) {
  const { active, now, placing, scheduled, selected } = planner
  const upright = { transform: `translate(-50%, -50%) rotate(${-turn}deg)` }

  const pick = (event: MouseEvent) => {
    if (placing === null) return
    const start = startAt(event.clientX, event.clientY, placing.task.duration)
    if (start !== null) planner.placeNear(start)
  }

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className={styles.turn}
      style={{ transform: `rotate(${turn}deg)` }}
      aria-hidden="true"
      onClick={pick}
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className={styles.face}>
        <path className={styles.track} d={arc(RADIUS, angle(DAY_START), angle(DAY_END))} />
        {HOURS.map((index) => {
          const degrees = angle(DAY_START + index * 60)
          return (
            <path
              key={index}
              className={styles.tick}
              d={`M${pair(RADIUS + 28, degrees)} L${pair(RADIUS + 36, degrees)}`}
            />
          )
        })}
        {scheduled.map((task) => {
          const from = angle(task.start ?? 0) + 0.35
          const to = angle((task.start ?? 0) + task.duration) - 0.35
          return (
            <g
              key={task.id}
              data-tone={task.category}
              data-done={task.done || undefined}
              data-dragged={dragged === task.id || placing?.task.id === task.id || undefined}
              data-selected={selected?.id === task.id || undefined}
              data-running={active?.id === task.id || undefined}
              className={styles.task}
            >
              <path
                className={styles.arc}
                d={arc(RADIUS, from, to)}
                pathLength={1}
                role="presentation"
                onClick={() => planner.select(selected?.id === task.id ? null : task.id)}
                {...handle(task.id)}
              />
              {task.focused > 0 && (
                <path
                  className={styles.spent}
                  d={arc(RADIUS - 34, from, from + (to - from) * progress(task))}
                />
              )}
            </g>
          )
        })}
        {target !== null && (
          <g className={styles.target} data-blocked={blocked || undefined}>
            <path
              d={arc(RADIUS, angle(target.start), angle(target.start + target.task.duration))}
            />
          </g>
        )}
        {now >= DAY_START && (
          <path
            className={styles.now}
            d={`M${pair(RADIUS - 26, angle(now))} L${pair(RADIUS + 38, angle(now))}`}
          />
        )}
        {active?.start !== undefined && active.start !== null && (
          <g
            className={styles.hand}
            data-running={planner.running || undefined}
            style={{
              transform: `rotate(${angle(active.start + active.focused / 60)}deg)`,
            }}
          >
            <path d={`M${CENTRE} ${CENTRE - RADIUS + 58} V${CENTRE - RADIUS - 22}`} />
            <circle cx={CENTRE} cy={CENTRE - RADIUS + 58} r="6" />
          </g>
        )}
      </svg>
      {HOURS.map((index) => (
        <span
          key={index}
          className={styles.hour}
          data-minor={index % 3 !== 0 || undefined}
          style={{ ...onRing(RADIUS + 54, angle(DAY_START + index * 60)), ...upright }}
        >
          {String(DAY_START / 60 + index).padStart(2, "0")}
        </span>
      ))}
      {scheduled.map((task) => {
        const Icon = task.done ? IconCheck : CATEGORY_ICONS[task.category]
        return (
          <span
            key={task.id}
            className={styles.glyph}
            data-short={task.duration < 30 || undefined}
            style={{ ...onRing(RADIUS, angle((task.start ?? 0) + task.duration / 2)), ...upright }}
          >
            <Icon stroke={2} />
          </span>
        )
      })}
    </div>
  )
}

/** The middle of the ring: where a task would land, else the timer of the task at hand. */
function Readout({
  planner,
  target,
  blocker,
  holding,
}: {
  readonly planner: Planner
  readonly target: Target | null
  readonly blocker: Task | undefined
  readonly holding: Task | undefined
}) {
  const task = planner.active ?? planner.selected ?? planner.next
  if (target !== null || holding !== undefined)
    return (
      <div className={styles.readout} data-blocked={blocker !== undefined || undefined}>
        <p className={styles.caption}>{(target?.task ?? holding)?.title}</p>
        <p className={styles.numerals}>{target === null ? "–" : clock(target.start)}</p>
        <p className={styles.caption}>
          {target === null ? (
            "Drop it on the ring"
          ) : blocker === undefined ? (
            `until ${clock(target.start + target.task.duration)}`
          ) : (
            <>
              <IconAlertCircle size={18} aria-hidden="true" /> Overlaps {blocker.title}
            </>
          )}
        </p>
      </div>
    )
  if (task === undefined)
    return (
      <div className={styles.readout}>
        <p className={styles.numerals}>{clock(planner.now)}</p>
        <p className={styles.caption}>Nothing is on the ring yet</p>
      </div>
    )
  const status = planner.timer?.id === task.id ? planner.timer.status : "idle"
  return (
    <div className={styles.readout} data-status={status}>
      <p className={styles.caption}>
        <span>{task.title}</span>
      </p>
      <Digits seconds={remaining(task)} className={styles.numerals} />
      <p className={cx(styles.caption, styles.extra)}>
        {
          {
            idle: `left of ${length(task.duration)}`,
            running: "left, in focus",
            paused: "left, paused",
            up: "Time is up",
          }[status]
        }
      </p>
      <div className={styles.controls}>
        <FocusControls
          planner={planner}
          task={task}
          primary={styles.primary}
          quiet={styles.quiet}
        />
      </div>
    </div>
  )
}

function Waiting({
  planner,
  dragged,
  handle,
  onPlace,
}: {
  readonly planner: Planner
  readonly dragged: string | undefined
  readonly handle: Handle
  readonly onPlace: (id: string) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  const { selected, waiting } = planner
  useShift(list, waiting.map(({ id }) => id).join(), EASE)
  return (
    <section className={styles.waiting} aria-labelledby="waiting-title">
      <h2 id="waiting-title">Waiting</h2>
      {waiting.length === 0 && <p className={styles.empty}>Every task has its hour.</p>}
      <ul ref={list}>
        {waiting.map((task) => (
          <li key={task.id} data-item={task.id} data-dragged={dragged === task.id || undefined}>
            <button
              type="button"
              className={styles.entry}
              data-focus={task.id}
              data-done={task.done || undefined}
              aria-pressed={selected?.id === task.id}
              onClick={() => planner.select(selected?.id === task.id ? null : task.id)}
              {...handle(task.id)}
            >
              <Mark category={task.category} />
              <span className={styles.name}>{task.title}</span>
              <span className={styles.time}>{length(task.duration)}</span>
              <Hidden>
                , {CATEGORY_NAMES[task.category]}
                {task.done && ", done"}
              </Hidden>
            </button>
            <Tip label="Set on the ring">
              <button
                type="button"
                className={styles.set}
                aria-label={`Set on the ring: ${task.title}`}
                onClick={() => onPlace(task.id)}
              >
                <IconChevronRight size={18} aria-hidden="true" />
              </button>
            </Tip>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Detail({
  planner,
  task,
  onPlace,
  onEdit,
}: {
  readonly planner: Planner
  readonly task: Task | undefined
  readonly onPlace: (id: string) => void
  readonly onEdit: (id: string) => void
}) {
  if (task === undefined) return null
  const scheduled = task.start !== null
  const other = planner.active !== undefined && planner.active.id !== task.id
  return (
    <section className={styles.detail} aria-labelledby="detail-title" data-tone={task.category}>
      <h2 id="detail-title">{task.title}</h2>
      <p>
        <Mark category={task.category} size={16} /> {CATEGORY_NAMES[task.category]}
        <span>{task.start === null ? "Waiting" : span(task.start, task.duration)}</span>
      </p>
      <p>
        Focused
        <span>
          {length(task.focused / 60)} of {length(task.duration)}
        </span>
      </p>
      <fieldset className={styles.actions} aria-label={`Actions for ${task.title}`}>
        {other && (
          <button type="button" onClick={() => planner.start(task.id)}>
            <IconPlayerPlay size={18} aria-hidden="true" /> Focus
          </button>
        )}
        <button type="button" onClick={() => planner.toggleDone(task.id)}>
          <IconCheck size={18} aria-hidden="true" /> {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => onPlace(task.id)}>
          <IconRotateClockwise size={18} aria-hidden="true" /> {scheduled ? "Move" : "Set"}
        </button>
        <button type="button" onClick={() => onEdit(task.id)}>
          <IconPencil size={18} aria-hidden="true" /> Edit
        </button>
        {scheduled && (
          <button type="button" onClick={() => planner.unschedule(task.id)}>
            <IconArrowBackUp size={18} aria-hidden="true" /> Take off
          </button>
        )}
        <button type="button" onClick={() => planner.remove(task.id)}>
          <IconTrash size={18} aria-hidden="true" /> Remove
        </button>
      </fieldset>
    </section>
  )
}

const share = (day: Pick<PastDay, "focused" | "planned">) => day.focused / day.planned

function Week({ today }: { readonly today: Date }) {
  const days = pastWeek(today)
  const week = summarizeWeek(days)
  const longest = week.categories[0]?.focused ?? 1
  return (
    <div className={styles.week}>
      <Tabs.Root
        defaultValue={days.indexOf(week.best)}
        className={styles.weekDays}
        aria-label="Past seven days"
      >
        <Tabs.List className={styles.rings} aria-label="Past seven days">
          {days.map((day, index) => (
            <Tabs.Tab key={day.date.getTime()} value={index} className={styles.small}>
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle className={styles.smallTrack} cx="50" cy="50" r="41" />
                <circle
                  className={styles.smallFill}
                  cx="50"
                  cy="50"
                  r="41"
                  pathLength={1}
                  strokeDasharray={`${share(day).toFixed(3)} 1`}
                />
              </svg>
              <span className={styles.percent}>
                {Math.round(share(day) * 100)}
                <small>%</small>
              </span>
              <span className={styles.dayName}>
                {weekday(day.date, "short")} {day.date.getDate()}
              </span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {days.map((day, index) => (
          <Tabs.Panel key={day.date.getTime()} value={index} className={styles.dayPanel}>
            <h2>{fullDate(day.date)}</h2>
            <p>
              {length(day.focused)} focused of {length(day.planned)} planned, {day.done} of{" "}
              {day.tasks.length} tasks done
            </p>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.start} data-tone={task.category}>
                  <Mark category={task.category} />
                  <span>
                    {task.title}
                    <Hidden>, {task.done ? "done" : "not done"}</Hidden>
                  </span>
                  {task.done && <IconCheck size={16} stroke={2.5} aria-hidden="true" />}
                  <span className={styles.time}>
                    {task.focused} of {task.planned} min
                  </span>
                  <span className={styles.bar} aria-hidden="true">
                    <span style={{ transform: `scaleX(${task.focused / task.planned})` }} />
                  </span>
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
      <section className={styles.whole} aria-labelledby="whole-title">
        <h2 id="whole-title">The whole week</h2>
        <dl>
          <div>
            <dt>Focused</dt>
            <dd>{length(week.focused)}</dd>
          </div>
          <div>
            <dt>Planned</dt>
            <dd>{length(week.planned)}</dd>
          </div>
          <div>
            <dt>Tasks done</dt>
            <dd>
              {week.done} of {week.tasks}
            </dd>
          </div>
        </dl>
        <ul>
          {week.categories.map(({ category, focused }) => (
            <li key={category} data-tone={category}>
              <Mark category={category} />
              <span>{CATEGORY_NAMES[category]}</span>
              <span className={styles.time}>{length(focused)}</span>
              <span className={styles.bar} aria-hidden="true">
                <span style={{ transform: `scaleX(${focused / longest})` }} />
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
