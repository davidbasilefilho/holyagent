"use client"

import { Button } from "@base-ui/react/button"
import { Tabs } from "@base-ui/react/tabs"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconCalendarPlus,
  IconCheck,
  IconCircleDashed,
  IconClockHour4,
  IconListDetails,
  IconMoonStars,
  IconPlayerStopFilled,
  IconPlus,
} from "@tabler/icons-react"
import { type CSSProperties, useRef, useState } from "react"

import { categoryOf, TODAY, WEEK } from "../../tide/data"
import {
  type CategoryId,
  DAY_END,
  DAY_START,
  formatClock,
  formatLength,
  formatSpan,
  formatTime,
  HOURS,
  leftOf,
  pastTotals,
  shareOf,
  totalsOf,
} from "../../tide/model"
import { cx, FastForward, Hidden, Messages, PlacingBar, TaskEditor } from "../../tide/parts"
import { isInside, reveal, type TaskDrag, useTaskDrag } from "../../tide/use-drag"
import { describeTask, focusAction, taskActions, type Tide, useTide } from "../../tide/use-tide"

import styles from "./nocturne.module.css"

// The dial is drawn in a square of 640 units. Its 18 waking hours go once around, so an hour is 20
// degrees and a quarter of an hour is 5.

const SIZE = 640
const CENTER = SIZE / 2
const OUTER = 272
const INNER = 226
const MIDDLE = (OUTER + INNER) / 2

const degreesOf = (minute: number) => ((minute - DAY_START) / (DAY_END - DAY_START)) * 360

const point = (degrees: number, radius: number) => {
  const angle = ((degrees - 90) * Math.PI) / 180
  return `${(CENTER + radius * Math.cos(angle)).toFixed(2)} ${(CENTER + radius * Math.sin(angle)).toFixed(2)}`
}

/** The outline of a piece of the ring, from one minute to another, `inset` units inside its place. */
const pieceOf = (from: number, to: number, inset = 0, inner = INNER, outer = OUTER) => {
  const pad = (inset / MIDDLE) * (180 / Math.PI)
  const a = degreesOf(from) + pad
  const b = Math.max(a + 0.1, degreesOf(to) - pad)
  const large = b - a > 180 ? 1 : 0
  const far = outer - inset
  const near = inner + inset
  return `M${point(a, far)}A${far} ${far} 0 ${large} 1 ${point(b, far)}L${point(b, near)}A${near} ${near} 0 ${large} 0 ${point(a, near)}Z`
}

const midOf = (start: number, minutes: number) => degreesOf(start + minutes / 2)

function CategoryIcon({
  category,
  size = 18,
}: {
  readonly category: CategoryId
  readonly size?: number
}) {
  const { icon: Icon } = categoryOf(category)
  return <Icon size={size} stroke={1.9} aria-hidden="true" />
}

type Part = "waiting" | "agenda" | "task"

const PARTS = [
  { id: "waiting", name: "Waiting", icon: IconCircleDashed },
  { id: "agenda", name: "Agenda", icon: IconClockHour4 },
  { id: "task", name: "Task", icon: IconListDetails },
] as const

export function Nocturne() {
  const tide = useTide()
  const { store, state, held, selected } = tide
  const [view, setView] = useState<"day" | "week">("day")
  const [part, setPart] = useState<Part>("waiting")
  const dial = useRef<HTMLDivElement>(null)
  const waiting = useRef<HTMLElement>(null)

  // The ring turns so that the chosen task, or the place in hand, is at the top. It goes the short
  // way round, and it stands still while a task is dragged across it.
  const [turn, setTurn] = useState(() => -midOf(570, 90))
  const goal =
    held?.mode === "pointer"
      ? undefined
      : held !== undefined && held.start !== null
        ? midOf(held.start, held.task.minutes)
        : selected !== undefined && selected.start !== null
          ? midOf(selected.start, selected.minutes)
          : undefined
  if (goal !== undefined) {
    const off = ((((-goal - turn) % 360) + 540) % 360) - 180
    if (Math.abs(off) > 0.01) setTurn(turn + off)
  }

  const locate = (x: number, y: number) => {
    if (dial.current === null) return null
    const box = dial.current.getBoundingClientRect()
    if (box.width === 0) return null
    const scale = SIZE / box.width
    const dx = (x - box.left) * scale - CENTER
    const dy = (y - box.top) * scale - CENTER
    const radius = Math.hypot(dx, dy)
    if (radius < INNER - 56 || radius > OUTER + 48) return null
    const degrees = ((((Math.atan2(dy, dx) * 180) / Math.PI + 90 - turn) % 360) + 360) % 360
    return DAY_START + (degrees / 360) * (DAY_END - DAY_START)
  }
  const drag = useTaskDrag(store, {
    locate,
    overShelf: (x, y) => isInside(waiting.current, x, y),
    ghost: "center",
    onLift: () => reveal(dial.current),
    settle: { duration: 640, easing: "cubic-bezier(0.45, 0, 0.2, 1)" },
  })

  const totals = totalsOf(state.tasks)

  return (
    <div className={cx(styles["theme"], styles["root"])}>
      <header className={styles["header"]}>
        <h1>
          {TODAY.weekday}
          <span>
            {TODAY.date} {TODAY.month}
          </span>
        </h1>
        <ToggleGroup
          aria-label="View"
          className={styles["views"]}
          value={[view]}
          onValueChange={([value]) => {
            if (value === "day" || value === "week") setView(value)
          }}
        >
          <Toggle value="day">
            <IconClockHour4 size={18} aria-hidden="true" />
            Day
          </Toggle>
          <Toggle value="week">
            <IconMoonStars size={18} aria-hidden="true" />
            Week
          </Toggle>
        </ToggleGroup>
        <Button
          className={styles["quiet"]}
          data-fallback-focus=""
          onClick={() => store.openEditor(null)}
        >
          <IconPlus size={18} aria-hidden="true" />
          Add task
        </Button>
      </header>

      {view === "week" ? (
        <Week />
      ) : (
        <main className={styles["day"]} data-part={part}>
          <section className={styles["dialArea"]} aria-label="The day as a ring">
            <Dial tide={tide} drag={drag} turn={turn} dialRef={dial} />
            <div className={styles["controls"]}>
              {held?.mode === "keys" ? (
                <PlacingBar tide={tide} drag={drag} locate={locate} skin={styles} />
              ) : (
                <Controls tide={tide} />
              )}
            </div>
          </section>

          <ToggleGroup
            aria-label="List to show"
            className={styles["parts"]}
            value={[part]}
            onValueChange={([value]) => {
              if (value !== undefined) setPart(value)
            }}
          >
            {PARTS.map(({ id, name, icon: Icon }) => (
              <Toggle key={id} value={id}>
                <Icon size={18} aria-hidden="true" />
                {name}
              </Toggle>
            ))}
          </ToggleGroup>

          <Waiting tide={tide} drag={drag} sectionRef={waiting} />

          <div className={styles["side"]}>
            <section className={styles["agenda"]} aria-labelledby="night-agenda">
              <h2 id="night-agenda">Agenda</h2>
              <p className={styles["note"]}>
                {formatLength(Math.floor(totals.focused))} focused of {formatLength(totals.planned)}
                , {totals.done} of {totals.count} done
              </p>
              <ol>
                {tide.agenda.map((task) => (
                  <li key={task.id} data-category={task.category} data-done={task.done}>
                    <button
                      type="button"
                      aria-pressed={state.selectedId === task.id}
                      onClick={() => {
                        store.select(task.id)
                        setPart("task")
                      }}
                    >
                      <span className={styles["badge"]}>
                        {task.done ? (
                          <IconCheck size={16} stroke={2.5} aria-hidden="true" />
                        ) : (
                          <CategoryIcon category={task.category} size={16} />
                        )}
                      </span>
                      <span className={styles["name"]}>{task.title}</span>
                      <span className={styles["when"]}>{formatTime(task.start)}</span>
                      <Hidden>{task.done ? "Done" : ""}</Hidden>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
            <Detail tide={tide} />
          </div>
        </main>
      )}

      {held?.mode === "pointer" ? (
        <div
          className={styles["ghost"]}
          data-category={held.task.category}
          ref={drag.ghostRef}
          aria-hidden="true"
        >
          <CategoryIcon category={held.task.category} />
          {held.task.title}
        </div>
      ) : null}
      <TaskEditor
        tide={tide}
        skin={styles}
        mark={(category) => (
          <span className={styles["badge"]} data-category={category}>
            <CategoryIcon category={category} size={16} />
          </span>
        )}
        waitingName="Not on the ring yet"
      />
      <Messages tide={tide} skin={styles} />
    </div>
  )
}

function Dial({
  tide,
  drag,
  turn,
  dialRef,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly turn: number
  readonly dialRef: React.RefObject<HTMLDivElement | null>
}) {
  const { store, state, agenda, held } = tide
  const now = degreesOf(state.now / 60)
  return (
    <div
      className={styles["dial"]}
      ref={dialRef}
      style={{ "--turn": `${turn}deg` } as CSSProperties}
      data-placing={held !== undefined}
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <defs>
          <mask id="night-sweep" maskUnits="userSpaceOnUse" x="0" y="0" width={SIZE} height={SIZE}>
            <circle
              className={styles["sweep"]}
              cx={CENTER}
              cy={CENTER}
              r={MIDDLE - 8}
              pathLength={1}
              transform={`rotate(-90 ${CENTER} ${CENTER})`}
            />
          </mask>
        </defs>
        <g className={styles["rotor"]}>
          <circle className={styles["ring"]} cx={CENTER} cy={CENTER} r={MIDDLE} />
          {HOURS.map((hour) => {
            const degrees = degreesOf(hour * 60)
            return (
              <g key={hour}>
                <path
                  className={styles["hourTick"]}
                  d={`M${point(degrees, OUTER + 6)}L${point(degrees, OUTER + 14)}`}
                />
                {hour === 6 ? null : (
                  <g transform={`translate(${point(degrees, OUTER + 30)})`}>
                    <text className={styles["hour"]}>{hour}</text>
                  </g>
                )}
              </g>
            )
          })}
          <path className={styles["seam"]} d={`M${point(0, INNER)}L${point(0, OUTER)}`} />
          <g transform={`translate(${point(5, OUTER + 30)})`}>
            <text className={styles["hour"]}>6</text>
          </g>
          <g transform={`translate(${point(-5.5, OUTER + 30)})`}>
            <text className={styles["hour"]}>24</text>
          </g>

          <g mask="url(#night-sweep)">
            {agenda.map((task) => (
              <g
                key={task.id}
                className={styles["arc"]}
                data-category={task.category}
                data-selected={state.selectedId === task.id}
                data-done={task.done}
                data-held={held?.task.id === task.id}
                data-live={state.timer?.taskId === task.id}
              >
                <path
                  className={styles["arcOutline"]}
                  d={pieceOf(task.start, task.start + task.minutes, -2)}
                />
                <path
                  className={styles["arcBody"]}
                  d={pieceOf(task.start, task.start + task.minutes, 5)}
                  onPointerDown={drag.lift(task)}
                  onClick={() => store.select(task.id)}
                />
                {task.focused > 0 ? (
                  <path
                    className={styles["arcFocus"]}
                    d={pieceOf(
                      task.start,
                      task.start + task.minutes * shareOf(task),
                      1.5,
                      INNER - 18,
                      INNER - 9,
                    )}
                  />
                ) : null}
              </g>
            ))}
          </g>

          {held === undefined || held.start === null ? null : (
            <path
              className={styles["preview"]}
              data-overlap={held.overlap !== undefined}
              d={pieceOf(held.start, held.start + held.task.minutes, 1)}
            />
          )}

          <g className={styles["clockwork"]} style={{ rotate: `${now}deg` }}>
            <path
              className={styles["hand"]}
              data-on={state.timer !== null}
              data-live={tide.isRunning}
              d={`M${CENTER} ${CENTER - 178}L${CENTER} ${CENTER - OUTER}`}
            />
            <path
              className={styles["present"]}
              d={`M${CENTER} ${CENTER - INNER + 8}L${CENTER} ${CENTER - OUTER - 10}`}
            />
          </g>
        </g>
      </svg>

      <ol className={styles["markers"]} aria-label="Scheduled tasks on the ring">
        {agenda.map((task) => (
          <li
            key={task.id}
            data-task-el={task.id}
            data-category={task.category}
            data-done={task.done}
            data-held={held?.task.id === task.id}
            style={{ "--at": `${midOf(task.start, task.minutes)}deg` } as CSSProperties}
            onPointerDown={drag.lift(task)}
          >
            <button
              type="button"
              data-task-button=""
              aria-label={`${describeTask(task)}, ${categoryOf(task.category).name}`}
              aria-pressed={state.selectedId === task.id}
              onClick={() => store.select(task.id)}
            >
              {task.done ? (
                <IconCheck size={18} stroke={2.5} aria-hidden="true" />
              ) : (
                <CategoryIcon category={task.category} />
              )}
            </button>
          </li>
        ))}
      </ol>

      <Readout tide={tide} />
    </div>
  )
}

/** The middle of the ring: one large figure that says what is happening. */
function Readout({ tide }: { readonly tide: Tide }) {
  const { state, held, focus } = tide
  if (held !== undefined)
    return (
      <div className={styles["readout"]} data-blocked={held.overlap !== undefined}>
        <p className={styles["readoutLabel"]}>
          {held.start === null
            ? "In hand"
            : held.overlap === undefined
              ? "Would land at"
              : "No room at"}
        </p>
        <p className={styles["figure"]}>{held.start === null ? "–:––" : formatTime(held.start)}</p>
        <p className={styles["readoutTitle"]}>
          {held.start === null
            ? "Hold it over the ring"
            : held.overlap === undefined
              ? `${held.task.title}, until ${formatTime(held.start + held.task.minutes)}`
              : `${held.overlap.title} is there until ${formatTime(held.overlap.start + held.overlap.minutes)}`}
        </p>
      </div>
    )
  const status =
    focus === undefined
      ? "Nothing chosen"
      : state.timer === null
        ? focus.done
          ? "Done"
          : "Time left"
        : state.timer.running
          ? "Focusing, time left"
          : "Paused, time left"
  return (
    <div className={styles["readout"]}>
      <p className={styles["readoutLabel"]}>{status}</p>
      <p
        className={styles["figure"]}
        role="timer"
        aria-label="Time left"
        data-long={focus !== undefined && leftOf(focus) >= 3600}
      >
        {formatClock(focus === undefined ? 0 : leftOf(focus))}
      </p>
      <p className={styles["readoutTitle"]}>
        {focus?.title ?? "Choose a task from the ring or the lists"}
      </p>
    </div>
  )
}

function Controls({ tide }: { readonly tide: Tide }) {
  const { store, state, focus } = tide
  const main = useRef<HTMLButtonElement>(null)
  const action = focusAction(store, state, focus)
  return (
    <>
      <div className={styles["buttons"]}>
        <Button
          ref={main}
          className={styles["primary"]}
          disabled={action.disabled}
          onClick={action.run}
        >
          <action.icon size={18} aria-hidden="true" />
          {action.label}
        </Button>
        <Button
          className={styles["quiet"]}
          disabled={state.timer === null}
          focusableWhenDisabled
          onClick={() => {
            store.stop()
            main.current?.focus()
          }}
        >
          <IconPlayerStopFilled size={16} aria-hidden="true" />
          Stop
        </Button>
      </div>
      <FastForward tide={tide} className={styles["fast"]} />
    </>
  )
}

function Waiting({
  tide,
  drag,
  sectionRef,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly sectionRef: React.RefObject<HTMLElement | null>
}) {
  const { store, state, waiting, held } = tide
  return (
    <section
      className={styles["waiting"]}
      ref={sectionRef}
      aria-labelledby="night-waiting"
      data-target={held?.mode === "pointer" && held.task.start !== null}
    >
      <h2 id="night-waiting">
        Waiting <span>{waiting.filter((task) => !task.done).length}</span>
      </h2>
      <p className={styles["note"]}>Drag a task onto the ring.</p>
      <ul>
        {waiting.map((task) => (
          <li
            key={task.id}
            data-task-el={task.id}
            data-category={task.category}
            data-held={held?.task.id === task.id ? held.mode : undefined}
            data-selected={state.selectedId === task.id}
            data-done={task.done}
            onPointerDown={drag.lift(task)}
          >
            <button
              type="button"
              data-task-button=""
              aria-pressed={state.selectedId === task.id}
              onClick={() => store.select(task.id)}
            >
              <span className={styles["badge"]}>
                {task.done ? (
                  <IconCheck size={16} stroke={2.5} aria-hidden="true" />
                ) : (
                  <CategoryIcon category={task.category} size={16} />
                )}
              </span>
              <span className={styles["name"]}>
                {task.title}
                <small>
                  {formatLength(task.minutes)}, {categoryOf(task.category).name.toLowerCase()}
                  {task.done ? ", done" : ""}
                </small>
              </span>
            </button>
            {task.done ? null : (
              <Button
                className={styles["icon"]}
                data-no-drag=""
                aria-label={`Schedule ${task.title}`}
                title="Schedule"
                onClick={() => store.pickUp(task.id, "keys")}
              >
                <IconCalendarPlus size={18} aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {waiting.length === 0 ? (
        <p className={styles["note"]}>Every task has its hour. Add another when one comes up.</p>
      ) : null}
    </section>
  )
}

function Detail({ tide }: { readonly tide: Tide }) {
  const { store, state, selected } = tide
  if (selected === undefined)
    return (
      <section className={styles["detail"]} aria-label="Chosen task">
        <h2>No task chosen</h2>
        <p className={styles["note"]}>Choose one on the ring, or from a list.</p>
      </section>
    )
  return (
    <section
      className={styles["detail"]}
      aria-label="Chosen task"
      data-category={selected.category}
    >
      <h2>{selected.title}</h2>
      <p className={styles["note"]}>
        {selected.start === null
          ? "Not on the ring yet"
          : formatSpan(selected.start, selected.minutes)}
        , {formatLength(selected.minutes)}. {formatLength(Math.floor(selected.focused / 60))}{" "}
        focused.
      </p>
      <ul>
        {taskActions(store, state, selected, "Take off")
          .filter(({ key }) => key !== "focus" || selected.id !== tide.focus?.id)
          .map(({ key, label, icon: Icon, run }) => (
            <li key={key}>
              <Button className={styles["quiet"]} onClick={run}>
                <Icon size={18} aria-hidden="true" />
                {label}
              </Button>
            </li>
          ))}
      </ul>
    </section>
  )
}

const DAYS = WEEK.map((day) => ({ ...day, ...pastTotals(day.tasks) }))
const ALL = pastTotals(WEEK.flatMap((day) => day.tasks))

function Week() {
  return (
    <main className={styles["week"]}>
      <div className={styles["weekHead"]}>
        <h2>Last week, 14 to 20 December</h2>
        <p>
          {formatLength(ALL.focused)} focused of {formatLength(ALL.planned)} planned, {ALL.done} of{" "}
          {ALL.count} tasks done
        </p>
      </div>
      <Tabs.Root defaultValue="Thu" className={styles["weekBody"]}>
        <Tabs.List className={styles["moons"]} aria-label="Day">
          {DAYS.map((day, index) => (
            <Tabs.Tab key={day.short} value={day.short}>
              <span className={styles["moon"]} style={{ "--row": index } as CSSProperties}>
                <svg viewBox="0 0 120 120" aria-hidden="true">
                  <circle cx="60" cy="60" r="50" />
                  <circle
                    className={styles["moonFill"]}
                    cx="60"
                    cy="60"
                    r="50"
                    pathLength={1}
                    strokeDasharray={`${day.share.toFixed(3)} 1`}
                    transform="rotate(-90 60 60)"
                  />
                </svg>
                <span>{Math.round(day.share * 100)}%</span>
              </span>
              <strong>{day.short}</strong>
              <span className={styles["moonNote"]}>{formatLength(day.focused)}</span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {DAYS.map((day) => (
          <Tabs.Panel key={day.short} value={day.short} className={styles["dayPanel"]}>
            <div>
              <h3>
                {day.weekday} {day.date}
              </h3>
              <dl>
                <div>
                  <dt>Focused</dt>
                  <dd>{formatLength(day.focused)}</dd>
                </div>
                <div>
                  <dt>Planned</dt>
                  <dd>{formatLength(day.planned)}</dd>
                </div>
                <div>
                  <dt>Tasks done</dt>
                  <dd>
                    {day.done} of {day.count}
                  </dd>
                </div>
              </dl>
            </div>
            <ul>
              {day.tasks.map((task) => (
                <li key={task.title} data-category={task.category} data-done={task.done}>
                  <span className={styles["badge"]}>
                    <CategoryIcon category={task.category} size={16} />
                  </span>
                  <span className={styles["name"]}>{task.title}</span>
                  <span className={styles["when"]}>
                    {formatLength(task.focused)} of {formatLength(task.minutes)}
                  </span>
                  <span className={styles["state"]}>{task.done ? "Done" : "Left open"}</span>
                </li>
              ))}
            </ul>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </main>
  )
}
