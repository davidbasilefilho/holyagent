"use client"

import { Tabs } from "@base-ui/react/tabs"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarPlus,
  IconChartDonut,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCircleDashed,
  IconClockHour4,
  IconList,
  IconMoon,
  IconPlus,
} from "@tabler/icons-react"
import { useRef, useState } from "react"

import { actionsOf, CATEGORY_ICONS, FocusControls } from "../../tide/controls"
import { type CategoryId, categoryLabel } from "../../tide/data"
import { boxAt, type TaskDrag, useTaskDrag } from "../../tide/drag"
import { type Placing, usePlacing } from "../../tide/placing"
import { cx, Hidden, Shell, Spoken, Tip } from "../../tide/shell"
import { progressOf, remainingOf, type Tide, useTide } from "../../tide/store"
import { TaskDialog, useTaskDialog } from "../../tide/task-dialog"
import {
  clock,
  countdown,
  dateParts,
  DAY_START,
  HOURS,
  length,
  percent,
  span,
  STEP,
  type WeekDay,
  weekOf,
} from "../../tide/time"
import { useView } from "../../tide/view"
import {
  angleOf,
  anglesOf,
  arcPath,
  CENTER,
  minuteAt,
  pointAt,
  RADIUS,
  SIZE,
  slotPath,
  THICKNESS,
  turnTo,
} from "./dial"

import styles from "./nocturne.module.css"

const Kind = ({ of, size = 18 }: { readonly of: CategoryId; readonly size?: number }) => {
  const Icon = CATEGORY_ICONS[of]
  return (
    <span className={styles["kind"]} data-category={of} aria-hidden="true">
      <Icon size={size} />
    </span>
  )
}

export function Nocturne() {
  return (
    <Shell skin={styles}>
      <Planner />
    </Shell>
  )
}

function Planner() {
  const tide = useTide()
  const dialog = useTaskDialog()
  const placing = usePlacing(tide, { strict: true })
  const [view, show] = useView(["day", "week"] as const, "day")
  const [pane, setPane] = useState<"waiting" | "agenda">("waiting")
  const faceRef = useRef<HTMLDivElement>(null)
  const waitingRef = useRef<HTMLElement>(null)
  const { selected } = tide

  // The ring turns so that the selected task sits at the top.
  const [turn, setTurn] = useState(() => turnTo(selected, 0))
  const wanted = turnTo(selected, turn)
  if (Math.abs(wanted - turn) > 0.01) setTurn(wanted)

  const drag = useTaskDrag({
    tide,
    reach: 0,
    settle: { duration: 0, easing: "linear" },
    locate: (x, y) => {
      const face = faceRef.current?.getBoundingClientRect()
      const minute = face === undefined ? undefined : minuteAt(face, x, y, turn)
      if (minute !== undefined) return { zone: "day", minute }
      return boxAt(waitingRef.current, x, y) ? { zone: "list" } : undefined
    },
  })
  const date = dateParts(tide.now)

  return (
    <div className={cx(styles["theme"], styles["root"])}>
      <header className={styles["header"]}>
        <h1>
          {date.weekday}
          <span>
            {date.day} {date.month}
          </span>
        </h1>
        <nav aria-label="Views">
          <button
            type="button"
            aria-current={view === "day" ? "page" : undefined}
            onClick={() => show("day")}
          >
            <IconClockHour4 size={20} aria-hidden="true" />
            Day
          </button>
          <button
            type="button"
            aria-current={view === "week" ? "page" : undefined}
            onClick={() => show("week")}
          >
            <IconChartDonut size={20} aria-hidden="true" />
            Week
          </button>
        </nav>
        <button id="add-task" type="button" className={styles["add"]} onClick={dialog.add}>
          <IconPlus size={20} aria-hidden="true" />
          Add task
        </button>
      </header>

      {view === "week" ? (
        <main className={styles["week"]}>
          <Week tide={tide} />
        </main>
      ) : (
        <main className={styles["main"]} data-pane={pane}>
          <section
            className={styles["waiting"]}
            aria-labelledby="waiting-title"
            ref={waitingRef}
            data-over={drag.target?.zone === "list" || undefined}
          >
            <h2 id="waiting-title">Waiting</h2>
            <ul>
              {tide.waiting.map((task) => (
                <li
                  key={task.id}
                  data-selected={selected?.id === task.id || undefined}
                  data-done={task.done || undefined}
                  data-held={drag.isHeld(task.id) || undefined}
                >
                  <button
                    id={`task-${task.id}`}
                    type="button"
                    className={styles["row"]}
                    aria-pressed={selected?.id === task.id}
                    onPointerDown={drag.pick(task)}
                    onClick={() => tide.select(task.id)}
                  >
                    <Kind of={task.category} />
                    <span className={styles["rowTitle"]}>
                      {task.title}
                      <small>
                        {categoryLabel(task.category)}, {length(task.minutes)}
                        {task.done && ", done"}
                      </small>
                    </span>
                  </button>
                  <Tip label="Schedule" skin={styles}>
                    <button
                      type="button"
                      className={styles["icon"]}
                      aria-label={`Schedule ${task.title}`}
                      onClick={() => placing.begin(task)}
                    >
                      <IconCalendarPlus size={20} aria-hidden="true" />
                    </button>
                  </Tip>
                </li>
              ))}
            </ul>
            {tide.waiting.length === 0 && (
              <p className={styles["empty"]}>Every task has its hour. Add another one any time.</p>
            )}
          </section>

          <Dial tide={tide} drag={drag} placing={placing} turn={turn} faceRef={faceRef} />

          <ToggleGroup
            className={styles["panes"]}
            aria-label="List to show"
            value={[pane]}
            onValueChange={([next]) => {
              if (next !== undefined) setPane(next)
            }}
          >
            <Toggle value="waiting">
              <IconCircleDashed size={18} aria-hidden="true" />
              Waiting
            </Toggle>
            <Toggle value="agenda">
              <IconList size={18} aria-hidden="true" />
              Agenda
            </Toggle>
          </ToggleGroup>

          <section className={styles["agenda"]} aria-labelledby="agenda-title">
            {selected && (
              <div className={styles["details"]}>
                <h2>{selected.title}</h2>
                <p>
                  <Kind of={selected.category} />
                  {categoryLabel(selected.category)},{" "}
                  {selected.start === null
                    ? length(selected.minutes)
                    : span(selected.start, selected.minutes)}
                </p>
                <p>
                  {selected.done ? "Done, " : ""}
                  {length(selected.focused / 60)} of {length(selected.minutes)} focused
                </p>
                <ul>
                  {actionsOf(tide, selected, { placing, edit: dialog.edit, list: "list" })
                    .filter(({ key }) => key !== "focus" || tide.focusTask?.id !== selected.id)
                    .map(({ key, label, Icon, run }) => (
                      <li key={key}>
                        <button type="button" onClick={run}>
                          <Icon size={18} aria-hidden="true" />
                          {label}
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            )}
            <h2 id="agenda-title">Agenda</h2>
            <ol>
              {tide.scheduled.map((task) => (
                <li
                  key={task.id}
                  data-selected={selected?.id === task.id || undefined}
                  data-done={task.done || undefined}
                >
                  <button
                    id={`task-${task.id}`}
                    type="button"
                    className={styles["row"]}
                    aria-pressed={selected?.id === task.id}
                    onClick={() => tide.select(task.id)}
                  >
                    <span className={styles["time"]}>{clock(task.start ?? 0)}</span>
                    <span className={styles["rowTitle"]}>{task.title}</span>
                    {task.done ? (
                      <span className={styles["kind"]} data-category={task.category}>
                        <IconCheck size={18} aria-hidden="true" />
                        <Hidden>done</Hidden>
                      </span>
                    ) : (
                      <Kind of={task.category} />
                    )}
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </main>
      )}

      {drag.held && (
        <div ref={drag.ghostRef} className={styles["ghost"]}>
          <Kind of={drag.held.task.category} />
          {drag.held.task.title}
        </div>
      )}
      <TaskDialog
        tide={tide}
        dialog={dialog}
        skin={styles}
        mark={(category) => <Kind of={category} />}
      />
      <Spoken>{tide.spoken}</Spoken>
    </div>
  )
}

const STATUS = { running: "Time left", paused: "Paused at", finished: "Time is up" } as const

/** What the middle of the ring says right now. */
const readoutOf = (tide: Tide, drag: TaskDrag, placing: Placing) => {
  const dragged =
    drag.held && drag.target?.zone === "day"
      ? { task: drag.held.task, start: drag.target.start, clash: drag.target.clash }
      : undefined
  const landing = dragged ?? placing.active
  if (landing)
    return {
      label: landing.clash ? "No room at" : "Would start at",
      value: clock(landing.start),
      caption: landing.clash
        ? `Overlaps ${landing.clash.title}`
        : `and end at ${clock(landing.start + landing.task.minutes)}`,
      clash: landing.clash !== undefined,
    }
  const { focusTask: task, phase } = tide
  if (phase !== "idle" && task !== undefined)
    return {
      label: STATUS[phase],
      value: countdown(remainingOf(task)),
      caption: task.title,
      clash: false,
    }
  return {
    label: "Now",
    value: clock(tide.minute),
    caption:
      task === undefined
        ? "Everything is done"
        : `${task.title}, ${length(remainingOf(task) / 60)} left`,
    clash: false,
  }
}

function Dial({
  tide,
  drag,
  placing,
  turn,
  faceRef,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly placing: Placing
  readonly turn: number
  readonly faceRef: React.RefObject<HTMLDivElement | null>
}) {
  const readout = readoutOf(tide, drag, placing)
  const timed = tide.phase === "idle" ? undefined : tide.focusTask
  const landing =
    drag.held && drag.target?.zone === "day"
      ? { ...drag.target, minutes: drag.held.task.minutes }
      : placing.active && {
          start: placing.active.start,
          clash: placing.active.clash,
          minutes: placing.active.task.minutes,
        }
  const upright = { transform: `rotate(${-turn}deg)` }
  const night = pointAt(180, RADIUS)
  return (
    <section className={styles["dial"]} aria-label="The day as a ring">
      <div className={styles["face"]} ref={faceRef}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <g className={styles["turning"]} style={{ transform: `rotate(${turn}deg)` }}>
            <path
              className={styles["track"]}
              d={arcPath(angleOf(HOURS[0] ?? 0), angleOf(HOURS.at(-1) ?? 0), RADIUS)}
              strokeWidth={THICKNESS}
            />
            <g style={{ transform: `translate(${night.x}px, ${night.y}px)` }}>
              <g className={cx(styles["turning"], styles["moon"])} style={upright}>
                <IconMoon x={-13} y={-13} size={26} />
              </g>
            </g>
            {HOURS.map((hour) => {
              const angle = angleOf(hour)
              const outer = pointAt(angle, RADIUS - THICKNESS / 2 - 6)
              const inner = pointAt(angle, RADIUS - THICKNESS / 2 - 14)
              const label = pointAt(angle, RADIUS + THICKNESS / 2 + 26)
              return (
                <g key={hour}>
                  <line
                    className={styles["tick"]}
                    x1={outer.x}
                    y1={outer.y}
                    x2={inner.x}
                    y2={inner.y}
                  />
                  <g style={{ transform: `translate(${label.x}px, ${label.y}px)` }}>
                    <text
                      className={cx(styles["turning"], styles["hour"])}
                      data-main={(hour / 60) % 3 === 0 || undefined}
                      style={upright}
                    >
                      {hour / 60}
                    </text>
                  </g>
                </g>
              )
            })}
            {tide.scheduled.map((task, index) => {
              const start = task.start ?? 0
              const { from, to } = anglesOf(start, task.minutes)
              const middle = pointAt((from + to) / 2, RADIUS)
              const path = arcPath(from, to, RADIUS)
              const Icon = task.done ? IconCheck : CATEGORY_ICONS[task.category]
              return (
                <g
                  key={`${task.id} ${start} ${task.minutes}`}
                  className={styles["arc"]}
                  data-category={task.category}
                  data-done={task.done || undefined}
                  data-selected={tide.selected?.id === task.id || undefined}
                  data-held={drag.isHeld(task.id) || undefined}
                  onPointerDown={drag.pick(task)}
                  onClick={() => tide.select(task.id)}
                >
                  <title>{`${task.title}, ${span(start, task.minutes)}`}</title>
                  <path
                    className={styles["arcPlan"]}
                    d={path}
                    pathLength={1}
                    strokeWidth={THICKNESS}
                    style={{ animationDelay: `${index * 60}ms` }}
                  />
                  <path
                    className={styles["arcFocus"]}
                    d={path}
                    pathLength={1}
                    strokeWidth={THICKNESS}
                    strokeDasharray={`${progressOf(task)} 2`}
                    style={{ animationDelay: `${index * 60 + 300}ms` }}
                  />
                  {tide.selected?.id === task.id && (
                    <path className={styles["arcEdge"]} d={slotPath(from, to)} />
                  )}
                  <g style={{ transform: `translate(${middle.x}px, ${middle.y}px)` }}>
                    <g className={cx(styles["turning"], styles["badge"])} style={upright}>
                      <circle r={12} />
                      <Icon x={-8} y={-8} size={16} />
                    </g>
                  </g>
                </g>
              )
            })}
            {tide.minute >= DAY_START && (
              <line
                className={styles["now"]}
                x1={CENTER}
                x2={CENTER}
                y1={CENTER - RADIUS - THICKNESS / 2 - 10}
                y2={CENTER - RADIUS + THICKNESS / 2 + 10}
                style={{ transform: `rotate(${angleOf(tide.minute)}deg)` }}
              />
            )}
            {timed && timed.start !== null && (
              <g
                className={styles["hand"]}
                style={{
                  transform: `rotate(${angleOf(timed.start + timed.focused / 60)}deg)`,
                }}
              >
                <line x1={CENTER} x2={CENTER} y1={CENTER - 168} y2={CENTER - RADIUS - 34} />
                <circle cx={CENTER} cy={CENTER - 168} r={6} />
              </g>
            )}
            {landing && (
              <path
                className={styles["landing"]}
                data-clash={landing.clash !== undefined || undefined}
                d={slotPath(
                  angleOf(landing.start) + 0.35,
                  angleOf(landing.start + landing.minutes) - 0.35,
                )}
              />
            )}
          </g>
          {timed && (
            <g className={styles["seconds"]}>
              <circle cx={CENTER} cy={CENTER} r={168} />
              <g style={{ transform: `rotate(${timed.focused * 6}deg)` }}>
                <circle cx={CENTER} cy={CENTER - 168} r={5} />
              </g>
            </g>
          )}
        </svg>
        <div className={styles["readout"]} data-clash={readout.clash || undefined}>
          <p className={styles["readoutLabel"]}>{readout.label}</p>
          <p className={styles["numerals"]} role="timer" aria-label={readout.label}>
            {readout.value}
          </p>
          <p className={styles["caption"]}>{readout.caption}</p>
        </div>
        {placing.active && (
          // While a task is placed the whole face is the slider, and a press on it moves the task there.
          <>
            <div {...placing.sliderProps} ref={placing.sliderRef} className={styles["slider"]} />
            <div
              className={styles["catcher"]}
              aria-hidden="true"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect()
                const minute = minuteAt(box, event.clientX, event.clientY, turn, true)
                if (minute !== undefined) placing.moveTo(minute)
              }}
            />
          </>
        )}
      </div>
      {placing.active ? (
        <div className={cx(styles["dialControls"], styles["placeControls"])}>
          <Tip label="Earlier" skin={styles}>
            <button type="button" aria-label="Earlier" onClick={() => placing.moveBy(-STEP)}>
              <IconChevronLeft size={22} aria-hidden="true" />
            </button>
          </Tip>
          <button type="button" data-main onClick={placing.commit}>
            Place here
          </button>
          <Tip label="Later" skin={styles}>
            <button type="button" aria-label="Later" onClick={() => placing.moveBy(STEP)}>
              <IconChevronRight size={22} aria-hidden="true" />
            </button>
          </Tip>
          <button type="button" data-cancel onClick={placing.cancel}>
            Cancel
          </button>
        </div>
      ) : (
        <div className={styles["dialControls"]} data-hidden={landing !== null || undefined}>
          <FocusControls tide={tide} skin={styles} />
        </div>
      )}
    </section>
  )
}

/** A small ring, filled to the share of the day's plan that was focused, in the tones of its tasks. */
function DayRing({ day }: { readonly day: WeekDay }) {
  const kinds = [...new Set(day.tasks.map((task) => task.category))].map((category) => ({
    category,
    share:
      day.tasks
        .filter((task) => task.category === category)
        .reduce((total, task) => total + task.focused, 0) / Math.max(1, day.planned),
  }))
  let from = 0
  const parts = kinds.map((kind) => {
    const part = { ...kind, from }
    from += kind.share
    return part
  })
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle className={styles["ringTrack"]} cx={60} cy={60} r={50} />
      <g className={styles["ringFill"]} style={{ animationDelay: `${day.key * 80}ms` }}>
        {parts.map((part) => (
          <circle
            key={part.category}
            data-category={part.category}
            cx={60}
            cy={60}
            r={50}
            pathLength={1}
            strokeDasharray={`${Math.max(0, part.share - 0.008)} 2`}
            strokeDashoffset={-part.from}
          />
        ))}
      </g>
    </svg>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const week = weekOf(tide.now, tide.tasks)
  return (
    <Tabs.Root defaultValue={week.days.length - 1} className={styles["weekTabs"]}>
      <div className={styles["weekHead"]}>
        <h2>The past week</h2>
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
              {week.done} of {week.count}
            </dd>
          </div>
        </dl>
      </div>
      <Tabs.List className={styles["rings"]} aria-label="Days">
        {week.days.map((day) => (
          <Tabs.Tab key={day.key} value={day.key} className={styles["ring"]}>
            <span className={styles["ringFace"]}>
              <DayRing day={day} />
              <span>{percent(day.share)}</span>
            </span>
            <span className={styles["ringDay"]}>
              {day.weekday.slice(0, 3)}
              <span className={styles["wide"]}>{day.weekday.slice(3)}</span>
            </span>
            <span className={cx(styles["ringMore"], styles["wide"])}>
              {length(day.focused)} of {length(day.planned)}
            </span>
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {week.days.map((day) => (
        <Tabs.Panel key={day.key} value={day.key} className={styles["dayPanel"]}>
          <div className={styles["dayHead"]}>
            <h3>
              {day.weekday}, {day.date}
            </h3>
            <p>
              {length(day.focused)} of {length(day.planned)} focused, {day.done} of {day.count}{" "}
              tasks done{day.today && " so far"}
            </p>
          </div>
          <ul>
            {day.tasks.map((task) => (
              <li key={`${task.title} ${task.start ?? ""}`} data-done={task.done || undefined}>
                <Kind of={task.category} />
                <span className={styles["rowTitle"]}>
                  {task.title}
                  <small>
                    {categoryLabel(task.category)}, {task.done ? "done" : "not done"}
                  </small>
                </span>
                <span className={styles["taskShare"]}>
                  <span>
                    {Math.round(task.focused)} of {task.minutes} min
                  </span>
                  <i data-category={task.category}>
                    <b style={{ transform: `scaleX(${task.focused / task.minutes})` }} />
                  </i>
                </span>
              </li>
            ))}
          </ul>
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  )
}
