"use client"

import { Button } from "@base-ui/react/button"
import {
  IconBook,
  IconCheck,
  IconClockEdit,
  IconGripVertical,
  IconHome,
  IconMail,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconStretching,
  IconTrash,
  IconUsers,
  IconX,
} from "@tabler/icons-react"
import { type ReactNode, useRef, useState } from "react"

import { vars } from "../../tide/css"
import { TODAY } from "../../tide/data"
import {
  type Category,
  CATEGORY_NAMES,
  clock,
  countdown,
  DAY_END,
  DAY_START,
  HOURS,
  length,
  span,
  type Task,
} from "../../tide/model"
import { FastClock, NoticeLine, PlacingBar } from "../../tide/parts"
import { CLOSED, type Editor, TaskDialog } from "../../tide/task-dialog"
import { type Day, useDay } from "../../tide/use-day"
import { type Planner, slideFrom, usePlanner } from "../../tide/use-planner"
import { reviewWeek, type WeekDay, WEEK_SPAN } from "../../tide/week"
import { angleOf, arc, BAND, FACE, minuteAt, point, RADIUS, sector } from "./dial"
import { outfit } from "./fonts"

import styles from "./nocturne.module.css"

const THEME = `${outfit.variable} ${styles.theme}`

const ICONS = {
  studio: IconBook,
  admin: IconMail,
  people: IconUsers,
  body: IconStretching,
  home: IconHome,
} as const

function Mark({ category }: { readonly category: Category }) {
  const Icon = ICONS[category]
  return (
    <span className={styles.mark} data-category={category}>
      <Icon aria-hidden="true" />
    </span>
  )
}

/** A time whose digits each keep the same width, so it does not shiver as it counts. */
function Numeral({ text }: { readonly text: string }) {
  return (
    <>
      <span className={styles.hidden}>{text}</span>
      <span aria-hidden="true">
        {Array.from(text, (digit, index) => (
          // oxlint-disable-next-line react/no-array-index-key -- the place of a digit is its identity
          <span key={index} data-colon={digit === ":" || undefined}>
            {digit}
          </span>
        ))}
      </span>
    </>
  )
}

interface PartProps {
  readonly day: Day
  readonly planner: Planner
  readonly edit: (task: Task | null) => void
}

function Unscheduled({ day, planner, edit }: PartProps) {
  return (
    <section className={styles.waiting} data-drop="waiting" aria-labelledby="waiting-title">
      <div className={styles.head}>
        <h2 id="waiting-title">Unscheduled</h2>
        <span>{day.open}</span>
      </div>
      {day.waiting.length === 0 && <p>Every task has its hour.</p>}
      <ul>
        {day.waiting.map((task) => (
          <li
            key={task.id}
            {...planner.draggable(task)}
            data-done={task.done || undefined}
            data-selected={day.selectedId === task.id || undefined}
          >
            <Button
              className={styles.row}
              data-focus={task.id}
              aria-pressed={day.selectedId === task.id}
              onClick={() => day.select(task.id)}
            >
              <Mark category={task.category} />
              <span>
                {task.title}
                <small>{length(task.minutes)}</small>
              </span>
            </Button>
            {!task.done && (
              <Button
                className={styles.grip}
                data-grip=""
                aria-label={`Set ${task.title} on the ring`}
                onClick={() => planner.place(task)}
              >
                <IconGripVertical aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button className={styles.quiet} onClick={() => edit(null)}>
        <IconPlus aria-hidden="true" />
        Add task
      </Button>
    </section>
  )
}

/** The middle of the ring: one large readout that says what is happening. */
function Readout({ day, planner }: Pick<PartProps, "day" | "planner">) {
  const { focus } = day
  const { preview, drag } = planner
  const { task } = focus

  if (preview !== null || drag !== null) {
    const moved = preview?.task ?? drag?.task
    return (
      <div className={styles.readout} data-blocked={preview?.blocker != null || undefined}>
        <p>
          {preview === null
            ? drag?.overWaiting === true
              ? "Back to the list"
              : "Drop it on the ring"
            : preview.blocker === null
              ? "Would start at"
              : "Taken"}
        </p>
        <div className={styles.numeral}>
          <Numeral text={preview === null ? "--:--" : clock(preview.start)} />
        </div>
        <p className={styles.subject}>
          {preview?.blocker == null
            ? moved?.title
            : `${preview.blocker.title}, ${span(preview.blocker.start, preview.blocker.minutes)}`}
        </p>
      </div>
    )
  }
  if (task === null)
    return (
      <div className={styles.readout}>
        <p>Now</p>
        <div className={styles.numeral}>
          <Numeral text={clock(day.minute)} />
        </div>
        <p className={styles.subject}>Pick a task to focus on</p>
      </div>
    )
  return (
    <div className={styles.readout}>
      <p>
        {{ idle: "Ready", running: "Time left", paused: "Paused", up: "Time is up" }[focus.status]}
      </p>
      <div className={styles.numeral} role="timer" aria-label="Time left">
        <Numeral text={countdown(focus.left)} />
      </div>
      <p className={styles.subject}>{task.title}</p>
      <div className={styles.controls}>
        <Button className={styles.primary} data-focus="primary" onClick={focus.primary?.run}>
          {focus.status === "running" ? (
            <IconPlayerPauseFilled aria-hidden="true" />
          ) : focus.status === "up" || task.done ? (
            <IconCheck aria-hidden="true" />
          ) : (
            <IconPlayerPlayFilled aria-hidden="true" />
          )}
          {focus.primary?.label}
        </Button>
        {focus.status === "up" ? (
          <Button className={styles.second} onClick={focus.extend}>
            <IconPlus aria-hidden="true" />
            <span>15 min</span>
          </Button>
        ) : (
          <Button
            className={styles.second}
            disabled={!focus.active}
            focusableWhenDisabled
            onClick={focus.stop}
          >
            <IconPlayerStopFilled aria-hidden="true" />
            <span>Stop</span>
          </Button>
        )}
      </div>
    </div>
  )
}

/** Turns with the ring but keeps its content upright. */
function Upright({
  at,
  turn,
  children,
}: {
  readonly at: readonly [string, string]
  readonly turn: number
  readonly children: ReactNode
}) {
  return (
    <g transform={`translate(${at.join()})`}>
      <g className={styles.turning} style={{ transform: `rotate(${-turn}deg)` }}>
        {children}
      </g>
    </g>
  )
}

function Ring({
  day,
  planner,
  turn,
  face,
}: Pick<PartProps, "day" | "planner"> & {
  readonly turn: number
  readonly face: React.RefObject<SVGSVGElement | null>
}) {
  const { focus, selected } = day
  const { preview } = planner
  const running = focus.status === "running"
  const now = angleOf(day.minute)
  return (
    <div className={styles.ring}>
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the preview takes the keys */}
      <svg
        ref={face}
        viewBox={`${-FACE / 2} ${-FACE / 2} ${FACE} ${FACE}`}
        onClick={(event) => planner.placeAt(event.clientX, event.clientY)}
      >
        <g className={styles.turning} style={{ transform: `rotate(${turn}deg)` }}>
          <g aria-hidden="true">
            <path
              className={styles.track}
              d={arc(RADIUS, angleOf(DAY_START), angleOf(DAY_END))}
              strokeWidth={BAND}
            />
            {HOURS.map((hour) => {
              const angle = angleOf(hour * 60)
              const [x1, y1] = point(RADIUS + BAND / 2 + 6, angle)
              const [x2, y2] = point(RADIUS + BAND / 2 + 12, angle)
              return (
                <g key={hour}>
                  <line className={styles.tick} x1={x1} y1={y1} x2={x2} y2={y2} />
                  <Upright at={point(RADIUS + BAND / 2 + 26, angle)} turn={turn}>
                    <text className={styles.hour}>{hour}</text>
                  </Upright>
                </g>
              )
            })}
            {day.scheduled.map((task, index) => {
              const from = angleOf(task.start)
              const to = angleOf(task.start + task.minutes)
              const chosen = selected?.id === task.id
              return (
                // The agenda beside the ring holds the same tasks as buttons.
                // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
                <g
                  key={`${task.id}-${task.start}-${task.minutes}`}
                  {...planner.draggable(task)}
                  data-grip=""
                  className={styles.arc}
                  data-category={task.category}
                  data-done={task.done || undefined}
                  data-selected={chosen || undefined}
                  style={vars({ "--index": index })}
                  onClick={(event) => {
                    if (planner.placing !== null) return
                    event.stopPropagation()
                    day.select(task.id)
                  }}
                >
                  <path
                    d={arc(RADIUS, from + 0.5, to - 0.5)}
                    pathLength={1}
                    strokeWidth={chosen ? BAND + 10 : BAND - 6}
                  />
                  <Upright at={point(RADIUS, (from + to) / 2)} turn={turn}>
                    <text>{index + 1}</text>
                  </Upright>
                </g>
              )
            })}
            {day.sessions.map((session) => (
              <path
                key={`${session.taskId}-${session.start}`}
                className={styles.trail}
                d={arc(
                  RADIUS - BAND / 2 - 12,
                  angleOf(session.start / 60),
                  angleOf(session.end / 60),
                )}
              />
            ))}
            <g
              className={styles.hand}
              data-running={running || undefined}
              style={{ transform: `rotate(${now.toFixed(3)}deg)` }}
            >
              <line y1={-(RADIUS + BAND / 2 + 8)} y2={-(RADIUS - BAND / 2 - 18)} />
              <line
                className={styles.reach}
                y1={-(RADIUS - BAND / 2 - 18)}
                y2={-(RADIUS - BAND / 2 - 44)}
              />
            </g>
          </g>
          {preview !== null && (
            <g
              {...planner.placingProps}
              className={styles.preview}
              data-blocked={preview.blocker !== null || undefined}
            >
              <path
                d={sector(
                  RADIUS,
                  BAND + 14,
                  angleOf(preview.start),
                  angleOf(preview.start + preview.task.minutes),
                )}
              />
            </g>
          )}
        </g>
        {running && (
          <g
            className={styles.seconds}
            aria-hidden="true"
            style={{ transform: `rotate(${(day.now * 6).toFixed(1)}deg)` }}
          >
            <circle cy={-(RADIUS - BAND / 2 - 52)} r="4" />
          </g>
        )}
      </svg>
      <Readout day={day} planner={planner} />
    </div>
  )
}

function Agenda({ day, planner, edit }: PartProps) {
  const { selected: task, focus } = day
  const timed = focus.active && focus.task?.id === task?.id
  return (
    <section className={styles.agenda} aria-labelledby="agenda-title">
      <div className={styles.head}>
        <h2 id="agenda-title">Agenda</h2>
        <span>
          {day.totals.done} of {day.totals.count} done
        </span>
      </div>
      {day.scheduled.length === 0 && <p>Nothing is set. Drag a task onto the ring.</p>}
      <ol>
        {day.scheduled.map((entry, index) => (
          <li
            key={entry.id}
            {...planner.draggable(entry)}
            data-done={entry.done || undefined}
            data-selected={task?.id === entry.id || undefined}
          >
            <Button
              className={styles.row}
              data-focus={entry.id}
              aria-pressed={task?.id === entry.id}
              onClick={() => day.select(entry.id)}
            >
              <span className={styles.number} data-category={entry.category}>
                {index + 1}
              </span>
              <span>{entry.title}</span>
              <time>{clock(entry.start)}</time>
              {entry.done && <IconCheck aria-label="Done" />}
            </Button>
          </li>
        ))}
      </ol>
      <div className={styles.details}>
        {task === null ? (
          <p>Select a task to see its details.</p>
        ) : (
          <>
            <h3>{task.title}</h3>
            <p>
              <Mark category={task.category} />
              {CATEGORY_NAMES[task.category]},{" "}
              {task.start === null
                ? `${length(task.minutes)}, not set yet`
                : span(task.start, task.minutes)}
            </p>
            <div>
              {!task.done && !timed && (
                <Button onClick={() => day.start(task.id)}>
                  <IconPlayerPlayFilled aria-hidden="true" />
                  Focus
                </Button>
              )}
              <Button onClick={() => day.toggle(task.id)}>
                <IconCheck aria-hidden="true" />
                {task.done ? "Not done" : "Done"}
              </Button>
              {!task.done && (
                <Button onClick={() => planner.place(task)}>
                  <IconClockEdit aria-hidden="true" />
                  {task.start === null ? "Set" : "Move"}
                </Button>
              )}
              <Button onClick={() => edit(task)}>
                <IconPencil aria-hidden="true" />
                Edit
              </Button>
              {!task.done && task.start !== null && (
                <Button onClick={() => day.unschedule(task.id)}>
                  <IconX aria-hidden="true" />
                  Unschedule
                </Button>
              )}
              <Button onClick={() => planner.remove(task)}>
                <IconTrash aria-hidden="true" />
                Remove
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

function DayRing({
  entry,
  index,
  chosen,
  choose,
}: {
  readonly entry: WeekDay
  readonly index: number
  readonly chosen: boolean
  readonly choose: () => void
}) {
  const percent = Math.round(entry.share * 100)
  return (
    <Button
      className={styles.dayRing}
      aria-pressed={chosen}
      onClick={choose}
      style={vars({ "--share": entry.share, "--index": index })}
    >
      <svg viewBox="-60 -60 120 120" aria-hidden="true">
        <circle r="50" />
        <circle r="50" pathLength={1} transform="rotate(-90)" />
        <text>{entry.day}</text>
      </svg>
      <span>{entry.today ? "Today" : entry.short}</span>
      <b>{percent}%</b>
    </Button>
  )
}

function Week({ day }: { readonly day: Day }) {
  const week = reviewWeek(day.tasks)
  const [chosen, setChosen] = useState(5)
  const entry = week.days[chosen] ?? week.days[0]
  return (
    <div className={styles.weekInner}>
      <section aria-labelledby="week-title">
        <div className={styles.weekHead}>
          <h2 id="week-title">Seven nights, {WEEK_SPAN}</h2>
          <p>
            {length(week.focused)} focused of {length(week.planned)} planned, {week.done} of{" "}
            {week.count} tasks done. {week.best.name} went furthest.
          </p>
        </div>
        <div className={styles.rings}>
          {week.days.map((item, index) => (
            <DayRing
              key={item.day}
              entry={item}
              index={index}
              chosen={index === chosen}
              choose={() => setChosen(index)}
            />
          ))}
        </div>
      </section>
      {entry !== undefined && (
        <div className={styles.dayDetail}>
          <section key={entry.day} aria-labelledby="detail-title">
            <h3 id="detail-title">
              {entry.name} {entry.day}
            </h3>
            <p>
              {length(entry.focused)} focused of {length(entry.planned)} planned, {entry.done} of{" "}
              {entry.tasks.length} done
            </p>
            <ul>
              {entry.tasks.map((task) => (
                <li key={`${task.start}-${task.title}`}>
                  <Mark category={task.category} />
                  <time>{clock(task.start)}</time>
                  <span>{task.title}</span>
                  <span>
                    {Math.round(task.focused)} of {task.minutes} min
                  </span>
                  <span>{task.done ? "Done" : "Not done"}</span>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="where-title">
            <h3 id="where-title">Where the focus went</h3>
            <p>All seven days</p>
            <ul>
              {week.categories.map(({ category, focused }) => (
                <li key={category}>
                  <Mark category={category} />
                  <span>{CATEGORY_NAMES[category]}</span>
                  <span>{length(focused)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  )
}

/** The night clock: the day on a ring, its tasks as arcs, and the timer as the hand. */
export function Nocturne() {
  const day = useDay()
  const [week, setWeek] = useState(false)
  const [editor, setEditor] = useState<Editor>(CLOSED)
  const face = useRef<SVGSVGElement>(null)
  // The ring stays where it is while a task is dragged over it, so its hours hold still.
  const [held, setHeld] = useState(0)

  const planner = usePlanner(day, {
    locate: (x, y) => {
      const box = face.current?.getBoundingClientRect()
      if (!box || week) return null
      const dx = x - (box.left + box.width / 2)
      const dy = y - (box.top + box.height / 2)
      const away = (Math.hypot(dx, dy) / box.width) * FACE
      if (away < 150 || away > 350) return null
      return minuteAt((Math.atan2(dx, -dy) * 180) / Math.PI - turn)
    },
    hold: (task) => task.minutes / 2,
    reach: 0,
    land: (element, from) => {
      // An arc draws itself along the ring; only a row of a list travels.
      if (element instanceof HTMLElement)
        slideFrom(element, from, { duration: 700, easing: "cubic-bezier(0.65, 0, 0.35, 1)" })
    },
    onDragStart: () => {
      setWeek(false)
      face.current?.scrollIntoView({ block: "nearest" })
    },
  })

  const { selected, focus } = day
  const { drag, placing } = planner
  const top =
    placing !== null
      ? placing.start + placing.task.minutes / 2
      : selected !== null && selected.start !== null
        ? selected.start + selected.minutes / 2
        : null
  const wanted = top === null ? held : -angleOf(top)
  const turn = drag === null ? wanted : held
  if (drag === null && held !== wanted) setHeld(wanted)

  const edit = (task: Task | null) => setEditor({ open: true, task })

  return (
    <main className={`${THEME} ${styles.page}`}>
      <header className={styles.header}>
        <h1>
          {TODAY.weekday} {TODAY.day} {TODAY.month}
        </h1>
        <div className={styles.views}>
          <Button aria-pressed={!week} onClick={() => setWeek(false)}>
            Today
          </Button>
          <Button aria-pressed={week} onClick={() => setWeek(true)}>
            Week
          </Button>
        </div>
        {focus.active && <span className={styles.left}>{countdown(focus.left)} left</span>}
        <NoticeLine
          day={day}
          planner={planner}
          className={styles.notice}
          idle={
            <p>
              {length(Math.floor(day.totals.focused))} focused of {length(day.totals.planned)}{" "}
              planned
            </p>
          }
        />
      </header>

      <div className={styles.stage}>
        <div className={styles.today} data-active={!week || undefined} inert={week}>
          <Unscheduled day={day} planner={planner} edit={edit} />
          <div className={styles.middle}>
            <Ring day={day} planner={planner} turn={turn} face={face} />
            <PlacingBar planner={planner} className={styles.placing} />
            <FastClock day={day} className={styles.fast} />
          </div>
          <Agenda day={day} planner={planner} edit={edit} />
        </div>
        <div className={styles.week} data-active={week || undefined} inert={!week}>
          {week && <Week day={day} />}
        </div>
      </div>

      {drag !== null && (
        <div
          ref={planner.ghostRef}
          className={styles.ghost}
          // Over the ring the dashed arc and the readout take its place.
          data-over={planner.preview !== null || undefined}
          aria-hidden="true"
        >
          <Mark category={drag.task.category} />
          {drag.task.title}
        </div>
      )}
      <TaskDialog
        day={day}
        editor={editor}
        onClose={() => setEditor((was) => ({ ...was, open: false }))}
        theme={THEME}
        popup={styles.dialog}
        mark={(category) => <Mark category={category} />}
      />
    </main>
  )
}
