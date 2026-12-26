"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { IconCalendarPlus, IconCheck, IconCornerDownLeft, IconPlus } from "@tabler/icons-react"
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react"

import { actionsOf, FocusControls, PlacingBar } from "../../tide/controls"
import { type CategoryId, categoryLabel, type PastTask, type Task } from "../../tide/data"
import { boxAt, type TaskDrag, useTaskDrag } from "../../tide/drag"
import { type Placing, usePlacing } from "../../tide/placing"
import { cx, Hidden, Shell, Spoken, Tip } from "../../tide/shell"
import { focusOn, remainingOf, type Tide, useTide } from "../../tide/store"
import { TaskDialog, useTaskDialog } from "../../tide/task-dialog"
import {
  clock,
  countdown,
  dateParts,
  DAY_END,
  DAY_START,
  HOURS,
  hoursOf,
  length,
  percent,
  span,
  STEP,
  weekOf,
} from "../../tide/time"
import { useView } from "../../tide/view"
import { COMMANDS, runCommand, suggestionsFor } from "./command"

import styles from "./punch.module.css"

const VIEWS = ["card", "queue", "timer", "week"] as const

const SHAPES: Readonly<Record<CategoryId, ReactNode>> = {
  deep: <rect x={1} y={1} width={10} height={10} />,
  meeting: <circle cx={6} cy={6} r={5.4} />,
  admin: <path d="M6 .5 11.8 11H.2Z" />,
  home: <path d="M6 0 12 6 6 12 0 6Z" />,
  health: <path d="M4 0H8V4H12V8H8V12H4V8H0V4H4Z" />,
}

/** A category is a shape, never a color: yellow is only for what is on the card. */
const Shape = ({ of }: { readonly of: CategoryId }) => (
  <svg className={styles["shape"]} viewBox="0 0 12 12" aria-hidden="true">
    {SHAPES[of]}
  </svg>
)

/** The hours of the card, each one a row of four slots. */
const ROWS = HOURS.slice(0, -1)
const slotsOf = (minutes: number) => Math.round(minutes / STEP)
/** Slots are numbered through the day, from the first quarter of the first row. */
const slotAt = (minute: number) => (minute - DAY_START) / STEP

/** The parts of a run of slots, one for each row it touches. */
const partsOf = (start: number, minutes: number) => {
  const parts: Array<{ first: number; row: number; column: number; count: number }> = []
  const end = slotAt(start) + slotsOf(minutes)
  for (let slot = slotAt(start); slot < end;) {
    const column = slot % 4
    const count = Math.min(4 - column, end - slot)
    parts.push({ first: slot - slotAt(start), row: Math.floor(slot / 4), column, count })
    slot += count
  }
  return parts
}

const placeOf = ({ row, column, count }: { row: number; column: number; count: number }) => ({
  gridRow: row + 2,
  gridColumn: `${column + 2} / span ${count}`,
})

const widest = <Part extends { count: number }>(parts: ReadonlyArray<Part>) =>
  parts.reduce((best, part) => (part.count > best.count ? part : best))

export function Punch() {
  return (
    <Shell skin={styles}>
      <Planner />
    </Shell>
  )
}

function Planner() {
  const tide = useTide()
  const dialog = useTaskDialog()
  const [view, show] = useView(VIEWS, "card")
  const [line, setLine] = useState("")
  const placing = usePlacing(tide, { onBegin: () => show("card") })
  const cardRef = useRef<HTMLDivElement>(null)
  const queueRef = useRef<HTMLElement>(null)
  const drag = useTaskDrag({
    tide,
    onLift: () => show("card"),
    reach: 45,
    settle: { duration: 130, easing: "steps(3, end)" },
    locate: (x, y) => {
      if (boxAt(queueRef.current, x, y)) return { zone: "list" }
      const minute = minuteOn(cardRef.current, x, y)
      return minute === undefined ? undefined : { zone: "day", minute }
    },
  })
  // Where the card is longer than the screen, it opens with the present hour in view.
  useEffect(() => {
    if (view === "card") document.getElementById("now-row")?.scrollIntoView({ block: "nearest" })
  }, [view])
  const date = dateParts(tide.now)
  const { totals, phase, focusTask } = tide
  const inWeek = view === "week"
  const tabs = [
    { id: "queue", label: "Queue" },
    { id: "card", label: "Card" },
    {
      id: "timer",
      label: phase === "running" && focusTask ? countdown(remainingOf(focusTask)) : "Timer",
    },
    { id: "week", label: "Week" },
  ] as const

  return (
    <div className={cx(styles["theme"], styles["root"])}>
      <main className={styles["frame"]} data-view={view}>
        <CommandLine tide={tide} show={show} text={line} setText={setLine} />
        <nav className={styles["tabs"]} aria-label="Views">
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              data-tab={id}
              data-running={(id === "timer" && phase === "running") || undefined}
              data-on={id === view}
              aria-current={id === view || (id === "card" && !inWeek) ? "page" : undefined}
              onClick={() => show(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <header className={styles["head"]}>
          <h1>
            <span aria-hidden="true">
              {date.weekday.slice(0, 3)} {date.day} {date.month.slice(0, 3)}
            </span>
            <Hidden>
              {date.weekday} {date.day} {date.month}
            </Hidden>
          </h1>
          <dl>
            <div>
              <dt>Planned</dt>
              <dd>{hoursOf(totals.planned)}</dd>
            </div>
            <div>
              <dt>Focused</dt>
              <dd>{hoursOf(totals.focused)}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {totals.done}/{totals.count}
              </dd>
            </div>
          </dl>
        </header>
        {inWeek ? (
          <Week tide={tide} />
        ) : (
          <>
            <section
              className={styles["queue"]}
              aria-labelledby="queue-title"
              ref={queueRef}
              data-over={drag.target?.zone === "list" || undefined}
            >
              <div className={styles["bar"]}>
                <h2 id="queue-title">Queue</h2>
                <button id="add-task" type="button" onClick={dialog.add}>
                  <IconPlus size={20} aria-hidden="true" />
                  Add task
                </button>
              </div>
              <ul>
                {tide.waiting.map((task) => (
                  <li
                    key={task.id}
                    data-selected={tide.selected?.id === task.id || undefined}
                    data-done={task.done || undefined}
                    data-held={drag.isHeld(task.id) || undefined}
                  >
                    <button
                      id={`task-${task.id}`}
                      type="button"
                      className={styles["item"]}
                      aria-pressed={tide.selected?.id === task.id}
                      onPointerDown={drag.pick(task)}
                      onClick={() => tide.select(task.id)}
                    >
                      <Shape of={task.category} />
                      <span className={styles["name"]}>{task.title}</span>
                      <span className={styles["mono"]}>
                        <Hidden>, {categoryLabel(task.category)}, </Hidden>
                        {task.minutes}m{task.done && <Hidden>, done</Hidden>}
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
                <p className={styles["empty"]}>The queue is empty. Every task is on the card.</p>
              )}
              <Commands
                fill={(text) => {
                  setLine(text)
                  focusOn("command-line")
                }}
              />
            </section>
            <Card tide={tide} drag={drag} placing={placing} cardRef={cardRef} />
            <section className={styles["side"]} aria-labelledby="timer-title">
              <Timer tide={tide} />
              <Selected tide={tide} placing={placing} edit={dialog.edit} />
            </section>
          </>
        )}
      </main>
      <PlacingBar placing={placing} skin={styles} />
      {drag.held && (
        <div ref={drag.ghostRef} className={styles["ghost"]}>
          <Shape of={drag.held.task.category} />
          <span className={styles["name"]}>{drag.held.task.title}</span>
          <span className={styles["mono"]}>{drag.held.task.minutes}m</span>
        </div>
      )}
      <TaskDialog
        tide={tide}
        dialog={dialog}
        skin={styles}
        mark={(category) => <Shape of={category} />}
      />
      <Spoken>{tide.spoken}</Spoken>
    </div>
  )
}

/** The minute of the slot under a point: the row gives the hour, the column the quarter. */
const minuteOn = (card: HTMLElement | null, x: number, y: number) => {
  const box = boxAt(card, x, y)
  if (box === undefined) return undefined
  const row = Math.min(ROWS.length - 1, Math.floor(((y - box.top) / box.height) * ROWS.length))
  const column = Math.min(3, Math.floor(((x - box.left) / box.width) * 4))
  return DAY_START + row * 60 + column * STEP
}

function CommandLine({
  tide,
  show,
  text,
  setText,
}: {
  readonly tide: Tide
  readonly show: (view: "card" | "week") => void
  readonly text: string
  readonly setText: (text: string) => void
}) {
  const [answer, setAnswer] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)
  const items = suggestionsFor(text, tide)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (text.trim() === "") {
      setAnswer("Type a command, such as: start sprint planning")
      inputRef.current?.focus()
      return
    }
    setAnswer(runCommand(text, tide, show))
    setText("")
  }
  return (
    <form className={styles["command"]} onSubmit={submit}>
      <label htmlFor="command-line">Command</label>
      <Autocomplete.Root
        items={items}
        filteredItems={items}
        value={text}
        onValueChange={setText}
        openOnInputClick
      >
        <Autocomplete.Input
          id="command-line"
          ref={inputRef}
          className={styles["commandInput"]}
          placeholder="add, start, stop, move, done"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <Autocomplete.Portal>
          <Autocomplete.Positioner className={styles["suggestPosition"]} sideOffset={3}>
            <Autocomplete.Popup className={cx(styles["theme"], styles["suggest"])}>
              <Autocomplete.List>
                {(item: string) => (
                  <Autocomplete.Item key={item} value={item} className={styles["suggestItem"]}>
                    {item}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <button type="submit">
        Run
        <IconCornerDownLeft size={20} aria-hidden="true" />
      </button>
      <output className={styles["answer"]}>{answer}</output>
    </form>
  )
}

/** The commands by example; a press puts one on the line, ready to be changed or run. */
const Commands = ({ fill }: { readonly fill: (text: string) => void }) => (
  <div className={styles["commands"]}>
    <h2>Commands</h2>
    <ul>
      {COMMANDS.map((example) => (
        <li key={example}>
          <button type="button" onClick={() => fill(example)}>
            {example}
          </button>
        </li>
      ))}
    </ul>
  </div>
)

function Card({
  tide,
  drag,
  placing,
  cardRef,
}: {
  readonly tide: Tide
  readonly drag: TaskDrag
  readonly placing: Placing
  readonly cardRef: React.RefObject<HTMLDivElement | null>
}) {
  const target =
    drag.held && drag.target?.zone === "day"
      ? { ...drag.target, minutes: drag.held.task.minutes }
      : undefined
  const { active } = placing
  const landing = active && partsOf(active.start, active.task.minutes)
  const landingMain = landing && widest(landing)
  const nowSlot = tide.minute >= DAY_START ? tide.minute - DAY_START : undefined
  return (
    <section className={styles["cardPanel"]} aria-label="Card of today">
      <div className={styles["card"]}>
        {[0, 15, 30, 45].map((quarter, index) => (
          <span
            key={quarter}
            className={styles["quarter"]}
            style={{ gridColumn: index + 2 }}
            aria-hidden="true"
          >
            :{String(quarter).padStart(2, "0")}
          </span>
        ))}
        {ROWS.map((hour, row) => (
          <span
            key={hour}
            className={styles["hour"]}
            data-now={Math.floor(tide.minute / 60) === hour / 60 || undefined}
            style={{ gridRow: row + 2 }}
            aria-hidden="true"
          >
            {clock(hour).slice(0, 2)}
          </span>
        ))}
        <div className={styles["blank"]} ref={cardRef} aria-hidden="true">
          {Array.from({ length: ROWS.length * 4 }, (_, slot) => (
            <i key={slot} />
          ))}
        </div>
        <ol>
          {tide.scheduled.map((task) => (
            <Run
              key={`${task.id} ${task.start} ${task.minutes}`}
              task={task}
              tide={tide}
              drag={drag}
            />
          ))}
        </ol>
        {nowSlot !== undefined && (
          <div
            id="now-row"
            className={styles["now"]}
            style={{ gridRow: Math.floor(nowSlot / 60) + 2 }}
            aria-hidden="true"
          >
            <i style={{ left: `${((nowSlot % 60) / 60) * 100}%` }} />
          </div>
        )}
        {target &&
          partsOf(target.start, target.minutes).map((part) => (
            <div
              key={part.first}
              className={styles["outline"]}
              data-clash={target.clash !== undefined || undefined}
              style={placeOf(part)}
            >
              {part.first === 0 && (target.clash ? "Taken" : clock(target.start))}
            </div>
          ))}
        {active && landing && (
          <>
            <div
              className={styles["catcher"]}
              aria-hidden="true"
              onClick={(event) => {
                const minute = minuteOn(event.currentTarget, event.clientX, event.clientY)
                if (minute !== undefined) placing.moveTo(minute)
              }}
            />
            {landing.map((part) =>
              part === landingMain ? (
                <div
                  key="main"
                  {...placing.sliderProps}
                  ref={placing.sliderRef}
                  className={styles["outline"]}
                  style={placeOf(part)}
                >
                  {clock(active.start)}
                </div>
              ) : (
                <div
                  key={part.first}
                  className={styles["outline"]}
                  style={placeOf(part)}
                  aria-hidden="true"
                />
              ),
            )}
          </>
        )}
      </div>
    </section>
  )
}

/** A task on the card: a run of slots, broken where the hour ends. */
function Run({
  task,
  tide,
  drag,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly drag: TaskDrag
}) {
  const start = task.start ?? 0
  const parts = partsOf(start, task.minutes)
  const main = widest(parts)
  const punched = Math.floor(task.focused / 60 / STEP + 0.001)
  const running = tide.isRunning(task.id)
  const state = {
    "data-selected": tide.selected?.id === task.id || undefined,
    "data-done": task.done || undefined,
    "data-running": running || undefined,
    "data-held": drag.isHeld(task.id) || undefined,
  }
  const slots = (part: (typeof parts)[number]) => (
    <span className={styles["slots"]} aria-hidden="true">
      {Array.from({ length: part.count }, (_, index) => {
        const slot = part.first + index
        return (
          <i
            key={slot}
            data-punched={slot < punched || undefined}
            data-next={(running && slot === punched) || undefined}
          />
        )
      })}
    </span>
  )
  return (
    <li>
      {parts.map((part) =>
        part === main ? (
          <button
            key="main"
            id={`task-${task.id}`}
            type="button"
            className={styles["run"]}
            style={placeOf(part)}
            {...state}
            aria-pressed={tide.selected?.id === task.id}
            onPointerDown={drag.pick(task)}
            onClick={() => tide.select(task.id)}
          >
            <span className={styles["runName"]}>
              {task.done ? (
                <IconCheck size={14} stroke={4} aria-hidden="true" />
              ) : (
                <Shape of={task.category} />
              )}
              <span>{task.title}</span>
              <Hidden>
                , {categoryLabel(task.category)}, {span(start, task.minutes)}
                {task.done && ", done"}
              </Hidden>
            </span>
            {slots(part)}
          </button>
        ) : (
          <div
            key={part.first}
            className={styles["run"]}
            style={placeOf(part)}
            {...state}
            aria-hidden="true"
            onPointerDown={drag.pick(task)}
            onClick={() => tide.select(task.id)}
          >
            {slots(part)}
          </div>
        ),
      )}
    </li>
  )
}

const STATUS = {
  idle: "Ready",
  running: "Running",
  paused: "Paused",
  finished: "Time is up",
} as const

function Timer({ tide }: { readonly tide: Tide }) {
  const { focusTask: task, phase } = tide
  const planned = slotsOf(task?.minutes ?? 0)
  const punched = Math.floor((task?.focused ?? 0) / 60 / STEP + 0.001)
  return (
    <div className={styles["timer"]} data-phase={phase}>
      <div className={styles["bar"]}>
        <h2 id="timer-title">Timer</h2>
        <span className={styles["mono"]}>{STATUS[phase]}</span>
      </div>
      {task === undefined ? (
        <p className={styles["empty"]}>Every task is done.</p>
      ) : (
        <>
          <p className={styles["subject"]}>{task.title}</p>
          <p className={styles["numerals"]} role="timer" aria-label="Time left">
            {countdown(remainingOf(task))}
          </p>
          <div className={styles["tape"]} aria-hidden="true">
            {Array.from({ length: planned }, (_, slot) => (
              <i
                key={slot}
                data-punched={slot < punched || undefined}
                data-next={(phase === "running" && slot === punched) || undefined}
              />
            ))}
          </div>
          <p className={styles["mono"]}>
            {punched} of {planned} slots punched, {length(task.focused / 60)}
          </p>
          <FocusControls tide={tide} skin={styles} />
        </>
      )}
    </div>
  )
}

function Selected({
  tide,
  placing,
  edit,
}: {
  readonly tide: Tide
  readonly placing: Placing
  readonly edit: (task: Task) => void
}) {
  const task = tide.selected
  if (task === undefined)
    return (
      <div className={styles["selected"]}>
        <h2 className={styles["name"]}>No task selected</h2>
        <p>Pick one from the card or the queue to change it.</p>
      </div>
    )
  return (
    <div className={styles["selected"]}>
      <h2 className={styles["name"]}>{task.title}</h2>
      <p>
        <Shape of={task.category} />
        {categoryLabel(task.category)}
        <span className={styles["mono"]}>
          {task.start === null ? length(task.minutes) : span(task.start, task.minutes)}
        </span>
      </p>
      <ul>
        {actionsOf(tide, task, { placing, edit, list: "queue" })
          .filter(({ key }) => key !== "focus" || tide.focusTask?.id !== task.id)
          .map(({ key, label, Icon, run }) => (
            <li key={key}>
              <button type="button" onClick={run}>
                <Icon size={20} aria-hidden="true" />
                {label}
              </button>
            </li>
          ))}
      </ul>
    </div>
  )
}

/** One day of the week as a small card, with a hole for every quarter hour of focus. */
function SmallCard({ tasks }: { readonly tasks: ReadonlyArray<PastTask> }) {
  const slots = new Map<number, "planned" | "punched">()
  for (const { start, minutes, focused } of tasks) {
    if (start === null) continue
    const punched = Math.round(focused / STEP)
    for (let slot = 0; slot < slotsOf(minutes); slot += 1)
      slots.set(slotAt(start) + slot, slot < punched ? "punched" : "planned")
  }
  return (
    <svg
      viewBox="0 0 96 144"
      preserveAspectRatio="none"
      className={styles["smallCard"]}
      aria-hidden="true"
    >
      {Array.from({ length: slotAt(DAY_END) }, (_, slot) => {
        const x = (slot % 4) * 24
        const y = Math.floor(slot / 4) * 8
        const state = slots.get(slot)
        return (
          <g key={slot} data-state={state}>
            {state && <rect className={styles["smallSlot"]} x={x} y={y} width={24} height={8} />}
            <rect className={styles["smallHole"]} x={x + 5} y={y + 2.25} width={14} height={3.5} />
          </g>
        )
      })}
    </svg>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const week = weekOf(tide.now, tide.tasks)
  const holes = (tasks: ReadonlyArray<PastTask>) =>
    tasks.reduce((total, task) => total + Math.round(task.focused / STEP), 0)
  return (
    <div className={styles["week"]}>
      <section className={styles["pile"]} aria-labelledby="week-title">
        <div className={styles["bar"]}>
          <h2 id="week-title">Past week</h2>
          <span className={styles["mono"]}>{week.range}</span>
        </div>
        <ol>
          {week.days.map((day) => (
            <li key={day.key} style={{ animationDelay: `${day.key * 60}ms` }}>
              <h3>
                <span aria-hidden="true">{day.weekday.slice(0, 3)}</span>
                <Hidden>{day.weekday}</Hidden>
                <span className={styles["mono"]}>{day.today ? "Today" : day.date.slice(0, 6)}</span>
              </h3>
              <SmallCard tasks={day.tasks} />
              <p className={styles["mono"]}>
                <strong>{holes(day.tasks)}</strong> holes
              </p>
            </li>
          ))}
          <li className={styles["sum"]}>
            <h3>All</h3>
            <strong>{percent(week.share)}</strong>
            <p className={styles["mono"]}>
              {holes(week.days.flatMap((day) => day.tasks))} holes in{" "}
              {Math.round(week.planned / STEP)} slots
            </p>
          </li>
        </ol>
      </section>
      <section className={styles["figures"]} aria-labelledby="figures-title">
        <div className={styles["bar"]}>
          <h2 id="figures-title">Figures</h2>
        </div>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Share</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.days.map((day) => (
              <tr key={day.key}>
                <th scope="row">{day.weekday}</th>
                <td>{hoursOf(day.planned)}</td>
                <td>{hoursOf(day.focused)}</td>
                <td>{percent(day.share)}</td>
                <td>
                  {day.done}/{day.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{hoursOf(week.planned)}</td>
              <td>{hoursOf(week.focused)}</td>
              <td>{percent(week.share)}</td>
              <td>
                {week.done}/{week.count}
              </td>
            </tr>
          </tfoot>
        </table>
        <h3>Focus by category</h3>
        <ul>
          {week.categories.map(({ id, label, focused, share }) => (
            <li key={id}>
              <Shape of={id} />
              <span>{label}</span>
              <span className={styles["mono"]}>{hoursOf(focused)}</span>
              <span className={styles["mono"]}>{percent(share)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
