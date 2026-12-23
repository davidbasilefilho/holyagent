"use client"

import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowBackUp,
  IconCheck,
  IconClockPlus,
  IconFeather,
  IconHeartbeat,
  IconMessageCircle,
  IconMoon,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconPuzzle,
  IconSofa,
  IconTrash,
} from "@tabler/icons-react"
import { useRef, useState } from "react"

import { type Category, CATEGORY_NAME, type Task } from "../../tide/data"
import { TaskEditor, useEditor } from "../../tide/editor"
import { NoticeBar, PlaceBar, SpeedToggle, useInView } from "../../tide/parts"
import { focusTask, type Placing, PlaceSlider, usePlacing } from "../../tide/placing"
import { remaining, type Scheduled, share, type Tide, useTide } from "../../tide/store"
import {
  bestDay,
  clock,
  countdown,
  dateParts,
  HOURS,
  lastWeek,
  length,
  type PastDay,
  useToday,
  weekTotals,
} from "../../tide/time"
import { angleOf, arc, HALF, minuteOf, nearest, OUTER, point, sector } from "./dial"

import styles from "./nocturne.module.css"

const ICONS = {
  deep: IconPuzzle,
  meeting: IconMessageCircle,
  admin: IconFeather,
  health: IconHeartbeat,
  home: IconSofa,
} as const

function Mark({ category }: { readonly category: Category }) {
  const Icon = ICONS[category]
  return (
    <span className={styles.mark} data-category={category}>
      <Icon aria-hidden="true" size={18} stroke={1.75} />
    </span>
  )
}

const middle = (task: Scheduled) => angleOf(task.start + task.duration / 2)

/** Vision 3, Nocturne: the waking hours are a ring, and the focus timer is its hand. */
export function Nocturne({ builtOn, fonts }: { readonly builtOn: string; readonly fonts: string }) {
  const tide = useTide("list")
  const editor = useEditor()
  const today = useToday(builtOn)
  const [view, setView] = useState<"day" | "week">("day")
  const waiting = useRef<HTMLElement>(null)
  const face = useRef<HTMLDivElement>(null)
  const faceInView = useInView(face)
  const theme = `${styles.theme} ${fonts}`

  const chosen = tide.scheduled.find((task) => task.id === tide.selectedId)
  const [turn, setTurn] = useState(chosen === undefined ? 0 : middle(chosen))

  const placing = usePlacing({
    tide,
    minuteAt: (x, y) => {
      const box = face.current?.getBoundingClientRect()
      if (box === undefined) return null
      const dx = x - (box.left + box.width / 2)
      const dy = y - (box.top + box.height / 2)
      const radius = (Math.hypot(dx, dy) / (box.width / 2)) * HALF
      if (radius < 92 || radius > HALF + 24) return null
      return minuteOf((Math.atan2(dy, dx) * 180) / Math.PI + 90 + turn)
    },
    overTray: (x, y) => {
      const box = waiting.current?.getBoundingClientRect()
      return box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
    },
    settle: { duration: 520, easing: "cubic-bezier(0.45, 0, 0.2, 1)" },
  })
  const { placement } = placing

  // The ring turns so the chosen task, or the place a task would land, comes to the top.
  const aim =
    placement?.mode === "keys" && placement.start !== null
      ? angleOf(placement.start + placement.task.duration / 2)
      : placement === null && chosen !== undefined
        ? middle(chosen)
        : null
  const next = aim === null ? turn : nearest(turn, aim)
  if (Math.abs(next - turn) > 0.01) setTurn(next)

  const date = dateParts(today)
  const { active } = tide

  return (
    <main className={`${theme} ${styles.root}`}>
      <header className={styles.header}>
        <h1>
          {date.weekday} <span>{`${date.day} ${date.month}`}</span>
        </h1>
        <div className={styles.switch}>
          <button type="button" aria-pressed={view === "day"} onClick={() => setView("day")}>
            Day
          </button>
          <button type="button" aria-pressed={view === "week"} onClick={() => setView("week")}>
            Week
          </button>
        </div>
        <div className={styles.tools}>
          <SpeedToggle tide={tide} className={styles.text} />
          <button type="button" className={styles.pale} onClick={editor.add}>
            <IconPlus aria-hidden="true" size={20} /> Add task
          </button>
        </div>
      </header>

      {view === "week" ? (
        <Week days={lastWeek(today)} />
      ) : (
        <div className={styles.day}>
          <section
            ref={waiting}
            className={styles.waiting}
            aria-labelledby="waiting-title"
            data-over={placement?.overTray === true ? "" : undefined}
          >
            <h2 id="waiting-title">
              Waiting <span>{tide.waiting.length}</span>
            </h2>
            <ul>
              {tide.waiting.map((task) => (
                <li
                  key={task.id}
                  data-block={task.id}
                  data-selected={tide.selectedId === task.id ? "" : undefined}
                >
                  <button
                    type="button"
                    id={`task-${task.id}`}
                    className={styles.row}
                    data-lifted={placement?.taskId === task.id ? "" : undefined}
                    data-done={task.done ? "" : undefined}
                    aria-pressed={tide.selectedId === task.id}
                    onClick={() => tide.select(task.id)}
                    {...placing.handle(task)}
                  >
                    <Mark category={task.category} />
                    <span>
                      <strong>{task.title}</strong>
                      <small>
                        {length(task.duration)}, {CATEGORY_NAME[task.category].toLowerCase()}
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={styles.icon}
                    aria-label={`Set ${task.title} on the ring`}
                    disabled={task.done}
                    onClick={() => placing.begin(task)}
                  >
                    <IconClockPlus aria-hidden="true" size={20} stroke={1.75} />
                  </button>
                </li>
              ))}
            </ul>
            <p>
              {tide.waiting.length === 0
                ? "Every task has its hour. Drag one here to take it off the ring."
                : "Drag a task onto the ring to give it an hour."}
            </p>
          </section>

          <section className={styles.dial} aria-label="The ring of today">
            <div ref={face} className={styles.face}>
              <Ring tide={tide} placing={placing} turn={turn} />
              <Readout tide={tide} placing={placing} />
              <PlaceBar placing={placing} className={styles.placeBar} />
            </div>
          </section>

          <section className={styles.side} aria-labelledby="agenda-title">
            <h2 id="agenda-title">
              Agenda <span>{length(tide.totals.planned)}</span>
            </h2>
            <ol className={styles.agenda}>
              {tide.scheduled.map((task) => (
                <li key={task.id} data-selected={tide.selectedId === task.id ? "" : undefined}>
                  <button
                    type="button"
                    id={`task-${task.id}`}
                    className={styles.row}
                    data-lifted={placement?.taskId === task.id ? "" : undefined}
                    data-done={task.done ? "" : undefined}
                    aria-pressed={tide.selectedId === task.id}
                    onClick={() => tide.select(task.id)}
                    {...placing.handle(task)}
                  >
                    <time>{clock(task.start)}</time>
                    <Mark category={task.category} />
                    <strong>{task.title}</strong>
                    {task.done ? (
                      <>
                        <IconCheck aria-hidden="true" size={18} />
                        <span className="tide-hidden">, done</span>
                      </>
                    ) : null}
                  </button>
                </li>
              ))}
            </ol>
            <Details tide={tide} placing={placing} onEdit={editor.edit} />
          </section>
        </div>
      )}

      {active !== null && (view === "week" || !faceInView) ? (
        <button
          type="button"
          className={styles.pocket}
          data-week={view === "week" ? "" : undefined}
          onClick={() => {
            setView("day")
            requestAnimationFrame(() => face.current?.scrollIntoView({ block: "center" }))
          }}
        >
          {active.title} <strong>{countdown(remaining(active))}</strong>
        </button>
      ) : null}

      {placing.dragging && placement !== null ? (
        <div ref={placing.ghostRef} className={styles.ghost} aria-hidden="true">
          <Mark category={placement.task.category} />
          {placement.task.title}
        </div>
      ) : null}
      <TaskEditor
        tide={tide}
        editor={editor}
        className={`${theme} ${styles.dialog}`}
        backdropClassName={styles.veil}
        mark={Mark}
        onAdded={focusTask}
      />
      <NoticeBar tide={tide} className={styles.notice} />
    </main>
  )
}

interface Shared {
  readonly tide: Tide
  readonly placing: Placing
}

/** Keeps what it holds upright while the ring turns under it. */
function Upright({
  radius,
  angle,
  turn,
  children,
}: {
  readonly radius: number
  readonly angle: number
  readonly turn: number
  readonly children: React.ReactNode
}) {
  const [x, y] = point(radius, angle)
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={styles.turning} style={{ rotate: `${turn}deg` }}>
        {children}
      </g>
    </g>
  )
}

/** The face itself. The agenda beside it lists the same tasks, so it is hidden from a reader. */
function Ring({ tide, placing, turn }: Shared & { readonly turn: number }) {
  const [drawn, setDrawn] = useState(false)
  const { placement } = placing
  const attached = tide.timer.status !== "idle"
  return (
    <svg
      className={styles.ring}
      viewBox={`${-HALF} ${-HALF} ${2 * HALF} ${2 * HALF}`}
      data-placing={placement?.mode}
      aria-hidden="true"
    >
      <mask
        id="nocturne-draw"
        maskUnits="userSpaceOnUse"
        x={-HALF}
        y={-HALF}
        width="420"
        height="420"
      >
        <circle
          className={styles.draw}
          r="158"
          pathLength="1"
          transform="rotate(-90)"
          onAnimationEnd={() => setDrawn(true)}
        />
      </mask>
      <g className={styles.turning} style={{ rotate: `${-turn}deg` }}>
        <path className={styles.track} d={sector(angleOf(360), angleOf(1440))} />
        {HOURS.concat(24).map((hour) => {
          const angle = angleOf(hour * 60)
          const [x0, y0] = point(OUTER + 3, angle)
          const [x1, y1] = point(OUTER + 7, angle)
          return (
            <g key={hour} className={styles.hour} data-major={hour % 3 === 0 ? "" : undefined}>
              <line x1={x0} y1={y0} x2={x1} y2={y1} />
              <Upright radius={196} angle={angle} turn={turn}>
                <text dy="0.36em">{hour}</text>
              </Upright>
            </g>
          )
        })}
        <Upright radius={158} angle={0} turn={turn}>
          <IconMoon className={styles.moon} x={-7} y={-7} size={14} />
        </Upright>

        {tide.sessions.map((session) => (
          <path
            key={session.id}
            className={styles.trail}
            d={arc(131, angleOf(session.start), angleOf(session.end) + 0.01)}
          />
        ))}

        <g mask={drawn ? undefined : "url(#nocturne-draw)"}>
          {tide.scheduled.map((task) => (
            <Arc key={task.id} task={task} tide={tide} placing={placing} turn={turn} />
          ))}
        </g>

        {placement === null || placement.start === null ? null : (
          <path
            className={styles.landing}
            data-conflict={placement.conflict === undefined ? undefined : ""}
            d={sector(angleOf(placement.start), angleOf(placement.start + placement.task.duration))}
          />
        )}

        <g className={styles.present} style={{ rotate: `${angleOf(tide.now)}deg` }}>
          <line y1={-138} y2={-182} />
        </g>
        {attached ? (
          <g
            className={styles.hand}
            data-running={tide.running ? "" : undefined}
            style={{ rotate: `${angleOf(tide.now)}deg` }}
          >
            <line y1={-112} y2={-184} />
            <circle cy={-112} r="4" />
          </g>
        ) : null}
      </g>
    </svg>
  )
}

function Arc({
  task,
  tide,
  placing,
  turn,
}: Shared & { readonly task: Scheduled; readonly turn: number }) {
  const from = angleOf(task.start)
  const to = angleOf(task.start + task.duration)
  const Icon = task.done ? IconCheck : ICONS[task.category]
  const size = task.duration < 30 ? 11 : 15
  return (
    <g
      className={styles.arc}
      data-block={task.id}
      data-category={task.category}
      data-done={task.done ? "" : undefined}
      data-selected={tide.selectedId === task.id ? "" : undefined}
      data-lifted={placing.placement?.taskId === task.id ? "" : undefined}
      onClick={() => tide.select(task.id)}
      {...placing.handle(task)}
    >
      <path className={styles.planned} d={sector(from, to)} />
      {task.focused > 0 ? (
        <path className={styles.focused} d={sector(from, from + (to - from) * share(task))} />
      ) : null}
      {tide.selectedId === task.id ? (
        <path className={styles.chosen} d={arc(OUTER + 5, from + 1, to - 1)} />
      ) : null}
      <Upright radius={158} angle={(from + to) / 2} turn={turn}>
        <g data-dark={share(task) > 0.55 ? "" : undefined}>
          <Icon x={-size / 2} y={-size / 2} size={size} stroke={2} />
        </g>
      </Upright>
    </g>
  )
}

/** The middle of the ring: one large number, what it means, and the one control that fits it. */
function Readout({ tide, placing }: Shared) {
  const { placement } = placing
  const { focus: task, timer } = tide

  if (placement !== null) {
    const { conflict, start } = placement
    const words =
      start === null ? (
        <>
          <p>{placement.overTray ? "Off the ring" : "Not on the ring"}</p>
          <p className={styles.numeral}>--:--</p>
          <h2>{placement.task.title}</h2>
        </>
      ) : (
        <>
          <p>{conflict === undefined ? "Would land at" : "No room here"}</p>
          <p className={styles.numeral}>{clock(start)}</p>
          <h2>
            {conflict === undefined
              ? `${placement.task.title}, until ${clock(start + placement.task.duration)}`
              : `Overlaps ${conflict.title}`}
          </h2>
        </>
      )
    return (
      <div className={styles.readout} data-conflict={conflict === undefined ? undefined : ""}>
        {placement.mode === "keys" ? (
          <PlaceSlider placing={placing} placement={placement} className={styles.slider}>
            {words}
          </PlaceSlider>
        ) : (
          words
        )}
      </div>
    )
  }

  if (task === null)
    return (
      <div className={styles.readout}>
        <p>The time is</p>
        <p className={styles.numeral}>{clock(tide.now)}</p>
        <h2>Choose a task to focus on</h2>
      </div>
    )

  const label = task.done
    ? "Done"
    : {
        idle: "To focus",
        running: `Until ${clock(tide.now + remaining(task))}`,
        paused: "Paused",
        finished: "Time is up",
      }[timer.status]
  return (
    <div className={styles.readout}>
      <p>{label}</p>
      <p className={styles.numeral} role="timer" aria-label={`${countdown(remaining(task))} left`}>
        {countdown(remaining(task))}
      </p>
      <h2>{task.title}</h2>
      <div className={styles.controls}>
        {timer.status === "running" ? (
          <button type="button" className={styles.pale} onClick={tide.pause}>
            <IconPlayerPauseFilled aria-hidden="true" size={18} /> Pause
          </button>
        ) : timer.status === "finished" ? (
          <button type="button" className={styles.pale} onClick={() => tide.toggleDone(task.id)}>
            <IconCheck aria-hidden="true" size={20} /> Mark done
          </button>
        ) : (
          <button
            type="button"
            className={styles.pale}
            disabled={task.done || remaining(task) === 0}
            onClick={() => tide.start(task.id)}
          >
            <IconPlayerPlayFilled aria-hidden="true" size={18} />
            {timer.status === "paused" ? "Resume" : "Start focus"}
          </button>
        )}
        {tide.active === null ? null : (
          <button type="button" className={styles.dim} onClick={tide.stop}>
            <IconPlayerStopFilled aria-hidden="true" size={18} /> Stop
          </button>
        )}
      </div>
    </div>
  )
}

function Details({ tide, placing, onEdit }: Shared & { readonly onEdit: (task: Task) => void }) {
  const { selected: task } = tide
  if (task === null)
    return (
      <div className={styles.details}>
        <p>Choose a task to see it here.</p>
      </div>
    )
  const elsewhere = tide.active !== null && tide.active.id !== task.id
  return (
    <div className={styles.details}>
      <h2>{task.title}</h2>
      <p>
        {task.start === null
          ? "No hour yet"
          : `${clock(task.start)} to ${clock(task.start + task.duration)}`}
        , {CATEGORY_NAME[task.category].toLowerCase()}. {length(Math.floor(task.focused))} focused
        of {length(task.duration)}.
      </p>
      <div>
        {elsewhere && !task.done ? (
          <button type="button" onClick={() => tide.start(task.id)}>
            <IconPlayerPlayFilled aria-hidden="true" size={16} /> Focus on this
          </button>
        ) : null}
        <button type="button" onClick={() => tide.toggleDone(task.id)}>
          <IconCheck aria-hidden="true" size={18} /> {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" disabled={task.done} onClick={() => placing.begin(task)}>
          <IconClockPlus aria-hidden="true" size={18} /> {task.start === null ? "Set hour" : "Move"}
        </button>
        {task.start === null ? null : (
          <button
            type="button"
            onClick={() => {
              tide.unplace(task.id)
              focusTask(task.id)
            }}
          >
            <IconArrowBackUp aria-hidden="true" size={18} /> Off the ring
          </button>
        )}
        <button type="button" onClick={() => tide.extend(task.id)}>
          <IconPlus aria-hidden="true" size={18} /> 15 min
        </button>
        <button type="button" onClick={() => onEdit(task)}>
          <IconPencil aria-hidden="true" size={18} /> Edit
        </button>
        <button type="button" onClick={() => tide.remove(task.id)}>
          <IconTrash aria-hidden="true" size={18} /> Remove
        </button>
      </div>
    </div>
  )
}

const percent = (day: PastDay) => Math.round((day.focused / day.planned) * 100)

function Week({ days }: { readonly days: ReadonlyArray<PastDay> }) {
  const totals = weekTotals(days)
  const best = bestDay(days)
  return (
    <Tabs.Root className={styles.week} defaultValue={best?.iso ?? days[0]?.iso}>
      <div className={styles.weekHead}>
        <h2>Last week</h2>
        <p>
          {length(totals.focused)} focused of {length(totals.planned)} planned, {totals.done} of{" "}
          {totals.tasks} tasks done
        </p>
      </div>
      <Tabs.List className={styles.rings} aria-label="Days of last week">
        {days.map((day, index) => (
          <Tabs.Tab key={day.iso} value={day.iso} className={styles.small}>
            <svg viewBox="-50 -50 100 100" aria-hidden="true">
              <circle r="42" />
              <circle
                r="42"
                pathLength="1"
                transform="rotate(-90)"
                className={styles.filled}
                style={{ "--share": percent(day) / 100, "--order": index }}
              />
            </svg>
            <strong>
              {percent(day)}
              <span>%</span>
            </strong>
            <span>
              {day.short}
              <span className="tide-hidden"> focused of the plan</span>
            </span>
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {days.map((day) => (
        <Tabs.Panel key={day.iso} value={day.iso} className={styles.panel}>
          <div>
            <h3>
              {day.weekday} <span>{day.date}</span>
            </h3>
            <dl>
              <div>
                <dt>Focused</dt>
                <dd>{length(day.focused)}</dd>
              </div>
              <div>
                <dt>Planned</dt>
                <dd>{length(day.planned)}</dd>
              </div>
              <div>
                <dt>Done</dt>
                <dd>
                  {day.done} of {day.tasks.length}
                </dd>
              </div>
            </dl>
          </div>
          <ol>
            {day.tasks.map((task) => (
              <li key={task.title} data-category={task.category}>
                <time>{clock(task.start)}</time>
                <Mark category={task.category} />
                <span>
                  {task.title}
                  <i style={{ "--share": task.focused / task.planned }} aria-hidden="true" />
                </span>
                <small>
                  {task.focused} of {task.planned} min{task.done ? "" : ", left open"}
                </small>
              </li>
            ))}
          </ol>
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  )
}
