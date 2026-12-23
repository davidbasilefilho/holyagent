"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { type FormEvent, type KeyboardEvent, useRef, useState } from "react"

import {
  CATEGORIES,
  type Category,
  CATEGORY_LABEL,
  DAY_END,
  DAY_START,
  LAST_WEEK_LABEL,
  type PastTask,
  STEP,
  type Task,
  TODAY,
  WEEK_DAYS,
  WEEK_TOTAL,
} from "../../tide/data"
import { type Editing, Editor } from "../../tide/editor"
import { Hidden, PlacementBar, TimerStatus, vars, WithNotices } from "../../tide/parts"
import {
  clock,
  countdown,
  dayFigures,
  length,
  remaining,
  type Scheduled,
  scheduledOf,
  span,
  waitingOf,
} from "../../tide/plan"
import { TimerControls } from "../../tide/timer-controls"
import { type Placement, usePlacement } from "../../tide/use-placement"
import { type Tide, useTide } from "../../tide/use-tide"
import { EXAMPLES, run } from "./commands"
import { anybody, archivo, courier } from "./fonts"

import s from "./punch.module.css"

const THEME = `${s.theme} ${anybody.variable} ${archivo.variable} ${courier.variable}`
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, i) => DAY_START + i * 60)
const QUARTERS = [0, 15, 30, 45] as const

type View = "day" | "week"

export function Punch() {
  return (
    <WithNotices className={THEME}>
      <Page />
    </WithNotices>
  )
}

const SHAPES: Readonly<Record<Category, string>> = {
  deep: "M1,1 H13 V13 H1 Z",
  people: "M7,0.6 A6.4,6.4 0 1 1 6.99,0.6 Z",
  admin: "M7,0.5 L13.6,13 H0.4 Z",
  health: "M5,0.5 H9 V5 H13.5 V9 H9 V13.5 H5 V9 H0.5 V5 H5 Z",
  home: "M7,0 L14,7 L7,14 L0,7 Z",
}

/** A category's shape. Colour says nothing here, so the shape and the name do. */
function Shape({ category }: { readonly category: Category }) {
  return (
    <svg className={s.shape} viewBox="0 0 14 14" aria-hidden="true">
      <path d={SHAPES[category]} />
    </svg>
  )
}

const slotsOf = (minutes: number) => minutes / STEP
const countSlots = (minutes: number) => `${slotsOf(minutes)} ${minutes === STEP ? "slot" : "slots"}`
const punchedOf = (task: Task) =>
  Math.min(slotsOf(task.minutes), Math.floor(task.focused / 60 / STEP))
const hours = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`

interface Run {
  readonly row: number
  readonly column: number
  readonly cells: number
  /** How many of the task's slots come before this run. */
  readonly before: number
}

/** The runs of cells a span of time takes on the card, one for each hour row it touches. */
const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  for (let at = start; at < start + minutes;) {
    const end = Math.min(start + minutes, (Math.floor(at / 60) + 1) * 60)
    runs.push({
      row: (Math.floor(at / 60) * 60 - DAY_START) / 60 + 1,
      column: (at % 60) / STEP + 2,
      cells: (end - at) / STEP,
      before: (at - start) / STEP,
    })
    at = end
  }
  return runs
}

const spot = ({ row, column, cells }: Run) => ({
  gridRow: row,
  gridColumn: `${column} / span ${cells}`,
})

function Page() {
  const tide = useTide("brief")
  const [view, setView] = useState<View>("day")
  const [editing, setEditing] = useState<Editing>(null)
  const [line, setLine] = useState("")
  const command = useRef<HTMLInputElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)

  const placement = usePlacement({
    tide,
    holdAt: () => STEP / 2,
    minuteAt: (x, y) => {
      const box = card.current?.getBoundingClientRect()
      const edge = card.current?.querySelector("[data-hour]")?.getBoundingClientRect()
      if (!box || !edge || x < edge.left || x > box.right || y < box.top || y > box.bottom)
        return null
      const row = Math.min(
        HOURS.length - 1,
        Math.floor(((y - box.top) / box.height) * HOURS.length),
      )
      const across = Math.max(0, Math.min(0.999, (x - edge.right) / (box.right - edge.right)))
      return DAY_START + (row + across) * 60
    },
    isShelf: (x, y) => {
      const box = queue.current?.getBoundingClientRect()
      return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
    },
    onLift: () => setView("day"),
    reveal: (start) =>
      card.current
        ?.querySelector(`[data-hour="${Math.floor(start / 60)}"]`)
        ?.scrollIntoView({ block: "nearest" }),
    // The slots go in one after another, a frame each.
    arrive: (element) => {
      const id = element.getAttribute("data-task")
      for (const part of document.querySelectorAll(`[data-run="${id}"]`)) {
        const cells = Number(part.getAttribute("data-cells"))
        const before = Number(part.getAttribute("data-before"))
        part.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], {
          duration: cells * 45,
          delay: before * 45,
          easing: `steps(${cells}, jump-end)`,
          fill: "backwards",
        })
      }
    },
  })

  const figures = dayFigures(tide.tasks)

  return (
    <main className={`${THEME} ${s.page}`} data-dragging={placement.held !== null}>
      <CommandLine
        line={line}
        setLine={setLine}
        inputRef={command}
        onRun={(text) => run(tide, text, setView)}
      />

      <header className={s.header}>
        <h1>
          <span>
            {TODAY.weekdayShort} {TODAY.day} {TODAY.monthShort}
          </span>
        </h1>
        <dl>
          <div>
            <dt>Planned</dt>
            <dd>{hours(figures.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{hours(figures.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {figures.done}/{figures.tasks}
            </dd>
          </div>
        </dl>
        <div className={s.switch}>
          <ToggleGroup
            aria-label="View"
            value={[view]}
            onValueChange={(value) => {
              if (value[0] !== undefined) setView(value[0] as View)
            }}
          >
            <Toggle value="day">Day</Toggle>
            <Toggle value="week">Week</Toggle>
          </ToggleGroup>
          <button type="button" onClick={() => setEditing({ task: null })}>
            Add a task
          </button>
        </div>
      </header>

      {view === "week" ? (
        <Week />
      ) : (
        <div className={s.day}>
          <div className={s.left}>
            <section
              className={s.queue}
              ref={queue}
              data-over={placement.landing?.shelf === true}
              aria-labelledby="queue-title"
            >
              <h2 id="queue-title">Queue</h2>
              <Queue tide={tide} placement={placement} />
            </section>
            <section className={s.commands} aria-labelledby="commands-title">
              <h2 id="commands-title">Commands</h2>
              <ul>
                {EXAMPLES.map((example) => (
                  <li key={example}>
                    <button
                      type="button"
                      onClick={() => {
                        setLine(example)
                        command.current?.focus()
                      }}
                    >
                      {example}
                    </button>
                  </li>
                ))}
              </ul>
              <p>
                {CATEGORIES.map((category) => (
                  <span key={category}>
                    <Shape category={category} />#{category}
                  </span>
                ))}
              </p>
            </section>
          </div>

          <section className={s.card} aria-labelledby="card-title">
            <h2 id="card-title">
              <span>Card</span>
              {QUARTERS.map((quarter) => (
                <span key={quarter} aria-hidden="true">
                  :{String(quarter).padStart(2, "0")}
                </span>
              ))}
            </h2>
            <div className={s.matrix} ref={card}>
              <Matrix tide={tide} placement={placement} />
            </div>
          </section>

          <div className={s.right}>
            <Timer tide={tide} />
            <Chosen tide={tide} placement={placement} onEdit={(task) => setEditing({ task })} />
          </div>
        </div>
      )}

      {placement.ghost === null ? null : (
        <div className={s.ghost} ref={placement.ghostRef} style={placement.ghost.point}>
          <Shape category={placement.ghost.task.category} />
          <b>{placement.ghost.task.title}</b>
          <span>{countSlots(placement.ghost.task.minutes)}</span>
        </div>
      )}
      <PlacementBar placement={placement} className={THEME} wording="Punch in" />
      <Editor
        tide={tide}
        editing={editing}
        onClose={() => setEditing(null)}
        className={THEME}
        mark={(category) => <Shape category={category} />}
        waiting="In the queue"
        onSaved={tide.select}
      />
      <TimerStatus tide={tide} />
    </main>
  )
}

function CommandLine({
  line,
  setLine,
  inputRef,
  onRun,
}: {
  readonly line: string
  readonly setLine: (line: string) => void
  readonly inputRef: React.RefObject<HTMLInputElement | null>
  readonly onRun: (text: string) => string
}) {
  const [output, setOutput] = useState("Ready. Type a command and press Enter.")
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setOutput(onRun(line))
    if (line.trim() !== "") setPast([...past, line])
    setBack(0)
    setLine("")
  }
  const recall = (event: KeyboardEvent) => {
    const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0
    if (step === 0) return
    const next = Math.min(past.length, Math.max(0, back + step))
    event.preventDefault()
    setBack(next)
    setLine(next === 0 ? "" : (past.at(-next) ?? ""))
  }

  return (
    <form className={s.command} onSubmit={submit}>
      <label htmlFor="command">
        <Hidden>Command</Hidden>
        <span aria-hidden="true">&gt;</span>
      </label>
      <input
        id="command"
        ref={inputRef}
        value={line}
        onChange={(event) => setLine(event.target.value)}
        onKeyDown={recall}
        placeholder="add Call the bank 30m at 15:00"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <button type="submit">Run</button>
      <output htmlFor="command">{output}</output>
    </form>
  )
}

function Queue({ tide, placement }: { readonly tide: Tide; readonly placement: Placement }) {
  const waiting = waitingOf(tide.tasks)
  if (waiting.length === 0) return <p>Queue empty. Type add, or drag a task off the card.</p>
  return (
    <ul>
      {waiting.map((task) => (
        <li key={task.id}>
          <button
            type="button"
            data-task={task.id}
            data-held={placement.held === task.id}
            data-done={task.done}
            aria-pressed={tide.selected?.id === task.id}
            onPointerDown={(event) => placement.grab(task, event)}
            onClick={() => tide.select(task.id)}
          >
            <Shape category={task.category} />
            <b>{task.title}</b>
            <span>{countSlots(task.minutes)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function Matrix({ tide, placement }: { readonly tide: Tide; readonly placement: Placement }) {
  const { landing } = placement
  const nowQuarter = Math.floor(tide.nowMinute / STEP) * STEP
  const landingTask = tide.find(landing?.id)
  return (
    <>
      {HOURS.map((hour, row) => (
        <span
          key={hour}
          className={s.hour}
          data-hour={hour / 60}
          data-now={Math.floor(nowQuarter / 60) * 60 === hour}
          style={{ gridRow: row + 1, gridColumn: 1 }}
        >
          {String(hour / 60).padStart(2, "0")}
        </span>
      ))}
      {HOURS.map((hour, row) =>
        QUARTERS.map((quarter, column) => (
          <i
            key={hour + quarter}
            className={s.cell}
            style={{ gridRow: row + 1, gridColumn: column + 2 }}
            aria-hidden="true"
          />
        )),
      )}
      {scheduledOf(tide.tasks).map((task) => (
        <Punched key={task.id} task={task} tide={tide} placement={placement} />
      ))}
      <i
        className={s.present}
        aria-hidden="true"
        style={{
          gridRow: Math.floor((nowQuarter - DAY_START) / 60) + 1,
          gridColumn: (nowQuarter % 60) / STEP + 2,
        }}
      />
      {landing !== null && landing.start !== null && landingTask !== undefined
        ? runsOf(landing.start, landingTask.minutes).map((part) => (
            <i
              key={part.row}
              className={s.landing}
              data-blocked={landing.reason !== null}
              style={spot(part)}
              aria-hidden="true"
            >
              {part.before === 0
                ? landing.reason === null
                  ? clock(landing.start ?? 0)
                  : "Taken"
                : null}
            </i>
          ))
        : null}
    </>
  )
}

/** A task on the card. Its first run of cells is the control; the others belong to it for a pointer. */
function Punched({
  task,
  tide,
  placement,
}: {
  readonly task: Scheduled
  readonly tide: Tide
  readonly placement: Placement
}) {
  const punched = punchedOf(task)
  const active = tide.timer?.taskId === task.id
  const selected = tide.selected?.id === task.id
  const held = placement.held === task.id || placement.placing?.id === task.id
  return (
    <>
      {runsOf(task.start, task.minutes).map((part, index) => {
        const holes = Array.from({ length: part.cells }, (_, i) => {
          const slot = part.before + i
          return (
            <i
              key={slot}
              data-hole={slot < punched ? "punched" : active && slot === punched ? "next" : "open"}
            />
          )
        })
        const look = {
          className: s.run,
          style: { ...spot(part), ...vars({ "--cells": part.cells }) },
          "data-run": task.id,
          "data-cells": part.cells,
          "data-before": part.before,
          "data-selected": selected,
          "data-held": held,
          "data-done": task.done,
          onPointerDown: (event: React.PointerEvent<HTMLElement>) => placement.grab(task, event),
        }
        return index === 0 ? (
          <button
            {...look}
            key={part.row}
            type="button"
            data-task={task.id}
            aria-pressed={selected}
            onClick={() => tide.select(task.id)}
          >
            <span className={s.name}>
              <Shape category={task.category} />
              <b>{task.title}</b>
              <Hidden>
                , {span(task.start, task.minutes)}, {punched} of {countSlots(task.minutes)} punched
                {task.done ? ", done" : ""}
              </Hidden>
            </span>
            {holes}
          </button>
        ) : (
          <span
            {...look}
            key={part.row}
            aria-hidden="true"
            onPointerUp={() => {
              if (placement.ghost === null) tide.select(task.id)
            }}
          >
            {holes}
          </span>
        )
      })}
    </>
  )
}

function Timer({ tide }: { readonly tide: Tide }) {
  const task = tide.subject
  const status = tide.timer?.status ?? "idle"
  const punched = task === null ? 0 : punchedOf(task)
  return (
    <section className={s.timer} aria-labelledby="timer-title" data-status={status}>
      <h2 id="timer-title">
        Timer
        <span>
          {{ idle: "Off", running: "Running", paused: "Paused", over: "Time up" }[status]}
        </span>
      </h2>
      <p className={s.count} role="timer" aria-label="Time left">
        {countdown(task === null ? 0 : remaining(task))}
      </p>
      <h3>{task === null ? "No task" : task.title}</h3>
      {task === null ? null : (
        <>
          <div className={s.strip} aria-hidden="true">
            {Array.from({ length: slotsOf(task.minutes) }, (_, slot) => (
              <i
                key={slot}
                data-hole={
                  slot < punched
                    ? "punched"
                    : slot === punched && status !== "idle"
                      ? "next"
                      : "open"
                }
              />
            ))}
          </div>
          <p>
            {punched} of {slotsOf(task.minutes)} slots punched
          </p>
        </>
      )}
      <TimerControls tide={tide} task={task} className={s.controls} />
    </section>
  )
}

function Chosen({
  tide,
  placement,
  onEdit,
}: {
  readonly tide: Tide
  readonly placement: Placement
  readonly onEdit: (task: Task) => void
}) {
  const task = tide.selected
  return (
    <section className={s.chosen} aria-labelledby="chosen-title">
      <h2 id="chosen-title">Selected</h2>
      {task === null ? (
        <p>Choose a task on the card or in the queue.</p>
      ) : (
        <>
          <h3>{task.title}</h3>
          <p>
            <Shape category={task.category} /> {CATEGORY_LABEL[task.category]}
            <br />
            {task.start === null ? "Not on the card" : span(task.start, task.minutes)}
            <br />
            {countSlots(task.minutes)}, {Math.floor(task.focused / 60)} min focused
          </p>
          <div>
            <button type="button" onClick={() => tide.toggleDone(task.id)}>
              {task.done ? "Not done" : "Done"}
            </button>
            <button type="button" onClick={() => placement.begin(task.id)}>
              {task.start === null ? "Punch in" : "Move"}
            </button>
            {tide.timer?.taskId === task.id ? null : (
              <button type="button" onClick={() => tide.start(task.id)}>
                Start timer
              </button>
            )}
            {task.start === null ? null : (
              <button type="button" onClick={() => tide.unschedule(task.id)}>
                To queue
              </button>
            )}
            <button type="button" onClick={() => onEdit(task)}>
              Edit
            </button>
            <button type="button" onClick={() => tide.remove(task.id)}>
              Remove
            </button>
          </div>
        </>
      )}
    </section>
  )
}

/** One day of last week as a small card: yellow where it was planned, black where it was focused. */
function SmallCard({ tasks }: { readonly tasks: ReadonlyArray<PastTask> }) {
  const slots = new Map<number, boolean>()
  for (const task of tasks)
    for (let slot = 0; slot < slotsOf(task.planned); slot += 1)
      slots.set(task.start + slot * STEP, slot < Math.round(task.focused / STEP))
  return (
    <div className={s.small} aria-hidden="true">
      {HOURS.map((hour) =>
        QUARTERS.map((quarter) => {
          const slot = slots.get(hour + quarter)
          return (
            <i
              key={hour + quarter}
              data-slot={slot === undefined ? "blank" : slot ? "punched" : "planned"}
            />
          )
        }),
      )}
    </div>
  )
}

function Week() {
  return (
    <div className={s.week}>
      <section aria-labelledby="week-title">
        <h2 id="week-title">
          Last week <span>{LAST_WEEK_LABEL}</span>
        </h2>
        <ol>
          {WEEK_DAYS.map((day) => (
            <li key={day.day}>
              <h3>
                {day.short} {day.day}
              </h3>
              <SmallCard tasks={day.tasks} />
            </li>
          ))}
          <li className={s.key}>
            <strong>{Math.round(WEEK_TOTAL.share * 100)}%</strong>
            <p>of the planned time was focused</p>
            <p>
              <i data-slot="punched" /> Punched
            </p>
            <p>
              <i data-slot="planned" /> Planned, not punched
            </p>
          </li>
        </ol>
      </section>
      <section aria-labelledby="figures-title">
        <h2 id="figures-title">Figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK_DAYS.map((day) => (
              <tr key={day.day}>
                <th scope="row">{day.weekday}</th>
                <td>{hours(day.focused)}</td>
                <td>{hours(day.planned)}</td>
                <td>
                  {day.done}/{day.count}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{hours(WEEK_TOTAL.focused)}</td>
              <td>{hours(WEEK_TOTAL.planned)}</td>
              <td>
                {WEEK_TOTAL.done}/{WEEK_TOTAL.count}
              </td>
            </tr>
          </tfoot>
        </table>
        <p>{length(WEEK_TOTAL.planned - WEEK_TOTAL.focused)} of the plan was left unpunched.</p>
      </section>
    </div>
  )
}
