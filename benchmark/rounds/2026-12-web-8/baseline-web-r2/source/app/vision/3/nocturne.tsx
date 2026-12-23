"use client"

import {
  IconBolt,
  IconBriefcase,
  IconCheck,
  IconFriends,
  IconHeartbeat,
  IconHomeHeart,
  IconPlus,
  IconRotateClockwise2,
} from "@tabler/icons-react"
import { type CSSProperties, useRef, useState } from "react"

import { type Category, categoryName, type Task } from "../../tide/data"
import { ExampleDay, NoticeBar, PlacementBar } from "../../tide/parts"
import { scrollBehavior } from "../../tide/scroll"
import { cx } from "../../tide/styles"
import { TaskDialog, useEditor } from "../../tide/task-dialog"
import {
  calendarDay,
  clock,
  countdown,
  duration,
  HOURS,
  span,
  spokenCountdown,
} from "../../tide/time"
import { type PlacementControls, usePlacement } from "../../tide/use-placement"
import { progressOf, type Tide, useTide } from "../../tide/use-tide"
import { useToday } from "../../tide/week"
import {
  angleOf,
  arc,
  BAND,
  CENTRE,
  pointAt,
  RADIUS,
  segment,
  SIZE,
  timeAt,
  turnTo,
} from "./geometry"
import { WeekRings } from "./week-rings"

import styles from "./nocturne.module.css"

const ICONS = {
  deep: IconBolt,
  admin: IconBriefcase,
  people: IconFriends,
  home: IconHomeHeart,
  health: IconHeartbeat,
} as const

/** The icon of a category in its own tone. */
export function Mark({ category, size = 18 }: { category: Category; size?: number }) {
  const Icon = ICONS[category]
  return (
    <span className={styles["mark"]} data-category={category}>
      <Icon size={size} stroke={1.75} aria-hidden="true" />
    </span>
  )
}

const middleOf = (start: number, minutes: number) => angleOf(start + minutes / 2)

/** Vision 3: the day as a clock face at night. */
export function Nocturne({ fonts }: { readonly fonts: string }) {
  const tide = useTide({ duration: 600, easing: "cubic-bezier(0.65, 0, 0.35, 1)" })
  const editor = useEditor()
  const today = useToday()
  const [view, setView] = useState<"day" | "week">("day")
  const [turn, setTurn] = useState(() => {
    const first = tide.selected
    return first?.start == null ? 0 : -middleOf(first.start, first.minutes)
  })
  const ring = useRef<HTMLDivElement>(null)
  const pool = useRef<HTMLElement>(null)
  const date = calendarDay(today)
  const theme = cx(styles["theme"], fonts)

  const bringUp = (start: number, minutes: number) =>
    setTurn((current) => turnTo(current, middleOf(start, minutes)))

  const select = (task: Task) => {
    tide.select(task.id)
    if (task.start !== null) bringUp(task.start, task.minutes)
  }

  const moving = useRef(30)
  const controls = usePlacement({
    tide,
    onOccupied: "refuse",
    locate: (x, y) => {
      const box = ring.current?.getBoundingClientRect()
      if (box) {
        const dx = x - box.left - box.width / 2
        const dy = y - box.top - box.height / 2
        const reach = Math.hypot(dx, dy) / box.width
        if (reach > 0.2 && reach < 0.54)
          return timeAt((Math.atan2(dy, dx) * 180) / Math.PI + 90 - turn)
      }
      const home = pool.current?.getBoundingClientRect()
      return home && x > home.left && x < home.right && y > home.top && y < home.bottom
        ? "home"
        : null
    },
    onReveal: (start) => {
      bringUp(start, moving.current)
      ring.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() })
    },
  })

  const pickUp = (task: Task) => {
    moving.current = task.minutes
    controls.pickUp(task)
  }

  return (
    <div
      className={cx("app-root", theme, styles["root"])}
      ref={tide.rootRef}
      style={{ "--tick": `${tide.tickMs}ms` } as CSSProperties}
    >
      <header className={styles["header"]}>
        <h1>
          {date.weekday} {date.day} {date.month}
        </h1>
        <nav className={styles["views"]} aria-label="Views">
          <button
            type="button"
            aria-current={view === "day" ? "page" : undefined}
            onClick={() => setView("day")}
          >
            Today
          </button>
          <button
            type="button"
            aria-current={view === "week" ? "page" : undefined}
            onClick={() => setView("week")}
          >
            Past week
          </button>
        </nav>
        <p className={styles["totals"]}>
          {duration(Math.floor(tide.focused))} focused of {duration(tide.planned)}
        </p>
      </header>

      {view === "week" ? (
        <main className={styles["weekMain"]}>
          <WeekRings today={today} />
        </main>
      ) : (
        <main className={styles["main"]}>
          <section
            className={cx(styles["panel"], styles["pool"])}
            aria-labelledby="pool-title"
            ref={pool}
            data-home={controls.placement?.home === true || undefined}
          >
            <div className={styles["panelHead"]}>
              <h2 id="pool-title">No hour yet</h2>
              <button type="button" className={styles["quiet"]} onClick={editor.add}>
                <IconPlus size={16} aria-hidden="true" /> Add task
              </button>
            </div>
            {tide.waiting.length === 0 ? (
              <p className={styles["empty"]}>
                Every task has its hour. Drag an arc here to take it off the clock.
              </p>
            ) : (
              <ul className={styles["poolList"]}>
                {tide.waiting.map((task) => (
                  <li
                    key={task.id}
                    data-glide={task.id}
                    data-lifted={controls.dragging === task.id || undefined}
                    onPointerDown={controls.drag(task)}
                  >
                    <button
                      type="button"
                      className={styles["row"]}
                      data-task={task.id}
                      aria-pressed={tide.selectedId === task.id}
                      onClick={() => select(task)}
                    >
                      <Mark category={task.category} />
                      <span className={styles["rowStack"]}>
                        <span className={styles["rowTitle"]} data-done={task.done || undefined}>
                          {task.title}
                        </span>
                        <span className="visually-hidden">, {categoryName(task.category)}, </span>
                        <span className={styles["rowTime"]}>{duration(task.minutes)}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className={styles["place"]}
                      data-no-drag=""
                      aria-label={`Set “${task.title}” on the clock`}
                      onClick={() => pickUp(task)}
                    >
                      <IconRotateClockwise2 size={18} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles["dial"]} aria-label="Clock and focus timer">
            <div className={styles["ring"]} ref={ring}>
              <Ring tide={tide} controls={controls} turn={turn} onSelect={select} />
              <div className={styles["middle"]}>
                <Middle tide={tide} controls={controls} />
              </div>
            </div>
          </section>

          <div className={styles["side"]}>
            <section
              className={cx(styles["panel"], styles["agenda"])}
              aria-labelledby="agenda-title"
            >
              <div className={styles["panelHead"]}>
                <h2 id="agenda-title">On the clock</h2>
                <span className={styles["rowTime"]}>
                  {tide.done} of {tide.counted} done
                </span>
              </div>
              <ol>
                {tide.scheduled.map((task) => (
                  <li key={task.id} data-glide={task.id}>
                    <button
                      type="button"
                      className={styles["row"]}
                      data-task={task.id}
                      data-live={tide.timer?.taskId === task.id || undefined}
                      aria-pressed={tide.selectedId === task.id}
                      onClick={() => select(task)}
                    >
                      <span className={styles["rowClock"]}>{clock(task.start)}</span>
                      <span className={styles["rowTitle"]} data-done={task.done || undefined}>
                        {task.title}
                      </span>
                      <span className="visually-hidden">
                        , {categoryName(task.category)}
                        {task.done ? ", done" : ""}
                      </span>
                      {task.done ? (
                        <span className={styles["mark"]} data-category={task.category}>
                          <IconCheck size={18} aria-hidden="true" />
                        </span>
                      ) : (
                        <Mark category={task.category} />
                      )}
                    </button>
                  </li>
                ))}
              </ol>
            </section>
            <Details task={tide.selected} tide={tide} onEdit={editor.edit} onMove={pickUp} />
          </div>
        </main>
      )}

      <ExampleDay tide={tide} styles={styles} />
      <NoticeBar tide={tide} styles={styles} />
      {controls.placement?.by === "pointer" ? (
        <div
          className={styles["ghost"]}
          ref={controls.ghostRef}
          data-glide-ghost={controls.placement.task.id}
          aria-hidden="true"
        >
          <span>
            <Mark category={controls.placement.task.category} />
            {controls.placement.task.title}
          </span>
        </div>
      ) : null}
      <TaskDialog
        {...{ tide, editor, styles, theme }}
        length="choices"
        waitingLabel="No hour yet"
        renderCategory={(category) => <Mark category={category} />}
      />
    </div>
  )
}

/**
 * The ring itself. It is for pointers: everything it does can also be done from the agenda and
 * the list beside it, so it is left out of the accessibility tree instead of repeating them.
 */
function Ring({
  tide,
  controls,
  turn,
  onSelect,
}: {
  readonly tide: Tide
  readonly controls: PlacementControls
  readonly turn: number
  readonly onSelect: (task: Task) => void
}) {
  const { placement } = controls
  const running = tide.phase === "running"
  const now = tide.now / 60
  const upright = { transform: `rotate(${-turn}deg)` }
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className={styles["ringSvg"]} aria-hidden="true">
      <circle cx={CENTRE} cy={CENTRE} r={RADIUS} className={styles["track"]} strokeWidth={BAND} />
      <g className={styles["rotor"]} style={{ transform: `rotate(${turn}deg)` }}>
        {HOURS.map((hour) => {
          const angle = angleOf(hour * 60)
          const from = pointAt(angle, RADIUS - BAND / 2)
          const to = pointAt(angle, RADIUS + BAND / 2)
          const label = pointAt(angle, RADIUS + BAND / 2 + 22)
          return (
            <g key={hour}>
              <path className={styles["tick"]} d={`M${from.x} ${from.y}L${to.x} ${to.y}`} />
              <g transform={`translate(${label.x} ${label.y})`}>
                <text
                  className={styles["hour"]}
                  data-main={hour % 3 === 0 || undefined}
                  style={upright}
                  dy="0.35em"
                >
                  {hour}
                </text>
              </g>
            </g>
          )
        })}

        {tide.scheduled.map((task, index) => {
          const from = angleOf(task.start) + 0.5
          const to = angleOf(task.start + task.minutes) - 0.5
          const middle = pointAt((from + to) / 2, RADIUS)
          const disc = Math.min(16, ((to - from) / 360) * Math.PI * RADIUS - 1)
          const Icon = task.done ? IconCheck : ICONS[task.category]
          return (
            <g
              key={task.id}
              className={styles["arc"]}
              data-category={task.category}
              data-selected={tide.selectedId === task.id || undefined}
              data-live={tide.timer?.taskId === task.id || undefined}
              data-lifted={placement?.task.id === task.id || undefined}
              data-blocking={placement?.blocker?.id === task.id || undefined}
              style={{ "--order": index } as CSSProperties}
              onPointerDown={controls.drag(task)}
              onClick={() => onSelect(task)}
            >
              <path
                className={styles["plan"]}
                pathLength={1}
                d={arc(from, to, RADIUS)}
                strokeWidth={BAND - 10}
              />
              <path
                className={styles["held"]}
                pathLength={1}
                d={arc(from, to, RADIUS)}
                strokeWidth={BAND - 10}
                strokeDasharray={`${progressOf(task)} 2`}
              />
              <path className={styles["rim"]} d={segment(from, to)} />
              <g transform={`translate(${middle.x} ${middle.y})`}>
                <g style={upright} className={styles["upright"]}>
                  <circle r={disc} className={styles["disc"]} />
                  <Icon x={-disc * 0.62} y={-disc * 0.62} size={disc * 1.24} stroke={2} />
                </g>
              </g>
            </g>
          )
        })}

        {tide.sessions.map((session) => (
          <path
            key={`${session.taskId}-${session.from}`}
            className={styles["session"]}
            d={arc(
              angleOf(session.from / 60),
              Math.max(angleOf(session.to / 60), angleOf(session.from / 60) + 0.1),
              RADIUS - BAND / 2 - 9,
            )}
          />
        ))}

        {placement && placement.start !== null ? (
          <path
            className={styles["landing"]}
            data-blocked={placement.blocker !== undefined || undefined}
            d={segment(angleOf(placement.start), angleOf(placement.start + placement.task.minutes))}
          />
        ) : null}

        <g className={styles["hand"]} style={{ transform: `rotate(${angleOf(now)}deg)` }}>
          <path
            className={styles["sweep"]}
            data-running={running || undefined}
            d={`M${CENTRE} ${CENTRE - RADIUS + BAND / 2 + 34}V${CENTRE - RADIUS - BAND / 2 - 6}`}
          />
          <path
            className={styles["nowTick"]}
            d={`M${CENTRE} ${CENTRE - RADIUS + BAND / 2 + 4}V${CENTRE - RADIUS - BAND / 2 - 4}`}
          />
        </g>
      </g>
    </svg>
  )
}

/** The large readout in the middle of the ring: what is happening, or what would. */
function Middle({ tide, controls }: { readonly tide: Tide; readonly controls: PlacementControls }) {
  const { placement } = controls
  if (placement?.by === "keys") return <PlacementBar controls={controls} styles={styles} />

  if (placement) {
    const { start, blocker, home, task } = placement
    return (
      <div className={styles["readout"]}>
        <p className={styles["state"]}>
          {home ? "Take off the clock" : start === null ? "Move onto the ring" : "Would start at"}
        </p>
        <p className={styles["numeral"]} data-blocked={blocker !== undefined || undefined}>
          <Digits text={start === null ? "--:--" : clock(start)} />
        </p>
        <p className={styles["caption"]}>
          {blocker
            ? `Overlaps “${blocker.title}”`
            : start === null
              ? task.title
              : `“${task.title}” until ${clock(start + task.minutes)}`}
        </p>
      </div>
    )
  }

  const task = tide.focus
  const { phase, left } = tide
  if (!task)
    return (
      <div className={styles["readout"]}>
        <p className={styles["state"]}>It is</p>
        <p className={styles["numeral"]}>
          <Digits text={clock(tide.now / 60)} />
        </p>
        <p className={styles["caption"]}>Choose a task to focus on it</p>
      </div>
    )
  return (
    <div className={styles["readout"]}>
      <output className={styles["state"]}>{STATES[phase]}</output>
      <p
        className={styles["numeral"]}
        data-live={phase === "running" || undefined}
        role="timer"
        aria-label={spokenCountdown(left)}
      >
        <Digits text={countdown(left)} />
      </p>
      <p className={styles["caption"]}>{task.title}</p>
      <div className={styles["buttons"]}>
        {phase === "running" ? (
          <button type="button" className={styles["primary"]} onClick={tide.pause}>
            Pause
          </button>
        ) : phase === "up" ? (
          <>
            <button
              type="button"
              className={styles["primary"]}
              onClick={() => tide.setDone(task.id, true)}
            >
              Mark done
            </button>
            <button type="button" className={styles["secondary"]} onClick={tide.extend}>
              +15 min
            </button>
          </>
        ) : (
          <button type="button" className={styles["primary"]} onClick={() => tide.start(task.id)}>
            {phase === "paused" ? "Resume" : "Start focus"}
          </button>
        )}
        {phase === "ready" || phase === "up" ? null : (
          <button type="button" className={styles["secondary"]} onClick={tide.stop}>
            Stop
          </button>
        )}
      </div>
    </div>
  )
}

const STATES = {
  ready: "Left to focus",
  running: "Focusing, time left",
  paused: "Paused, time left",
  up: "Time is up",
} as const

/** Digits in cells of equal width, so the numeral does not shift as it counts. */
function Digits({ text }: { readonly text: string }) {
  const cells = Array.from(text, (character, index) => ({ character, key: `${index}` }))
  return (
    <span aria-hidden={text.startsWith("-") || undefined}>
      {cells.map(({ character, key }) => (
        <span key={key} className={character === ":" ? styles["colon"] : styles["digit"]}>
          {character}
        </span>
      ))}
    </span>
  )
}

function Details({
  task,
  tide,
  onEdit,
  onMove,
}: {
  readonly task: Task | undefined
  readonly tide: Tide
  readonly onEdit: (task: Task) => void
  readonly onMove: (task: Task) => void
}) {
  if (!task)
    return (
      <section className={cx(styles["panel"], styles["details"])} aria-label="Selected task">
        <p className={styles["empty"]}>Choose a task to see its details and turn the ring to it.</p>
      </section>
    )
  return (
    <section className={cx(styles["panel"], styles["details"])} aria-labelledby="details-title">
      <h2 id="details-title">{task.title}</h2>
      <p className={styles["facts"]}>
        <Mark category={task.category} />
        <span>
          {categoryName(task.category)}
          <br />
          {task.start === null
            ? `${duration(task.minutes)}, no hour yet`
            : `${span(task.start, task.minutes)}, ${duration(task.minutes)}`}
          <br />
          {duration(Math.floor(task.focused / 60))} focused
        </span>
      </p>
      <div className={styles["detailActions"]}>
        <button type="button" onClick={() => tide.setDone(task.id, !task.done)}>
          {task.done ? "Reopen" : "Mark done"}
        </button>
        {tide.timer?.taskId === task.id ? null : (
          <button type="button" onClick={() => tide.start(task.id)}>
            Focus
          </button>
        )}
        <button type="button" onClick={() => onMove(task)}>
          {task.start === null ? "Set on clock" : "Move"}
        </button>
        {task.start === null ? null : (
          <button type="button" onClick={() => tide.unschedule(task.id)}>
            Take off
          </button>
        )}
        <button type="button" onClick={() => onEdit(task)}>
          Edit
        </button>
        <button type="button" onClick={() => tide.remove(task.id)}>
          Remove
        </button>
      </div>
    </section>
  )
}
