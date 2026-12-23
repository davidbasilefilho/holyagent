"use client"

import Link from "next/link"
import { type FormEvent, type KeyboardEvent, type RefObject, useRef, useState } from "react"

import { CATEGORY_NAMES, DAY_START, STEP, type Task, TODAY } from "../../tide/data"
import { Notices } from "../../tide/notices"
import { PaceSwitch } from "../../tide/pace-switch"
import { PlacementBar } from "../../tide/placement-bar"
import { remainingSec, type ScheduledTask } from "../../tide/plan"
import { TaskEditor } from "../../tide/task-editor"
import { clock, countdown, duration, figure, span, spokenSpan } from "../../tide/time"
import { useInView } from "../../tide/use-in-view"
import { type PlacementControls, usePlacement } from "../../tide/use-placement"
import { type Planner, usePlanner } from "../../tide/use-planner"
import { type CardView, EXAMPLES, runCommand } from "./commands"
import { Shape } from "./shape"
import { COLUMNS, placeOf, ROWS, type Run, runsOf, slotCount } from "./slots"
import { WeekPile } from "./week-pile"

import css from "./punch.module.css"

const SETTLE = { duration: 150, easing: "steps(4, end)" }
const CELLS = Array.from({ length: ROWS * COLUMNS }, (_, index) => ({
  row: Math.floor(index / COLUMNS),
  column: index % COLUMNS,
}))

export function Punch() {
  return (
    <Notices className={`${css.theme} ${css.notices}`}>
      <Page />
    </Notices>
  )
}

function Page() {
  const planner = usePlanner()
  const [view, setView] = useState<CardView>("day")
  const [phrase, setPhrase] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const field = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const timer = useRef<HTMLElement>(null)
  const timerInView = useInView(timer, view)

  const controls = usePlacement({
    planner,
    settle: SETTLE,
    strict: true,
    locate: (x, y) => {
      const list = queue.current?.getBoundingClientRect()
      if (list && x >= list.left && x <= list.right && y >= list.top && y <= list.bottom)
        return { over: "tray" }
      const rect = field.current?.getBoundingClientRect()
      if (!rect || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null
      const row = Math.min(ROWS - 1, Math.floor(((y - rect.top) / rect.height) * ROWS))
      const column = Math.min(COLUMNS - 1, Math.floor(((x - rect.left) / rect.width) * COLUMNS))
      return { over: "timeline", minute: DAY_START + row * 60 + column * STEP }
    },
  })
  const { placement } = controls
  const { running, focusTask, today } = planner
  const punched = today.tasks.reduce((sum, task) => sum + Math.floor(task.focused / STEP), 0)

  return (
    <main className={`${css.theme} ${css.page}`}>
      <CommandLine
        planner={planner}
        phrase={phrase}
        onChange={setPhrase}
        onShow={setView}
        ref={input}
      />

      <header className={css.header}>
        <h1>
          <span className="sr-only">{TODAY.weekday} </span>
          <span aria-hidden="true">{TODAY.weekday.slice(0, 3)}</span> {TODAY.date}{" "}
          <span className="sr-only">{TODAY.month}</span>
          <span aria-hidden="true">{TODAY.month.slice(0, 3)}</span>
        </h1>
        <dl className={css.totals}>
          <div>
            <dt>Planned</dt>
            <dd>{figure(today.planned)}</dd>
          </div>
          <div>
            <dt>Punched</dt>
            <dd>
              {punched}/{slotCount(today.planned)}
            </dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {today.done}/{today.count}
            </dd>
          </div>
        </dl>
        <nav aria-label="Pages" className={css.pages}>
          <button type="button" aria-pressed={view === "day"} onClick={() => setView("day")}>
            Card
          </button>
          <button type="button" aria-pressed={view === "week"} onClick={() => setView("week")}>
            Week
          </button>
          <Link href="/">Tide</Link>
        </nav>
      </header>

      {view === "week" ? (
        <WeekPile week={planner.week} />
      ) : (
        <div className={css.panels}>
          <Queue planner={planner} controls={controls} ref={queue} />
          <Card planner={planner} controls={controls} ref={field} />
          <Timer planner={planner} controls={controls} ref={timer} />
          <section aria-labelledby="commands" className={css.commands}>
            <h2 id="commands">Commands</h2>
            <ul>
              {EXAMPLES.map((example) => (
                <li key={example.phrase}>
                  <button
                    type="button"
                    onClick={() => {
                      setPhrase(example.phrase)
                      input.current?.focus()
                    }}
                  >
                    {example.phrase}
                  </button>
                  <span>{example.use}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {running && focusTask && (!timerInView || view === "week") && (
        <div className={css.mini}>
          <span>{countdown(remainingSec(focusTask))}</span>
          <span>{focusTask.title}</span>
          <button type="button" className={css.solid} onClick={planner.pause}>
            Pause
          </button>
        </div>
      )}
      {placement?.source === "pointer" && (
        <div ref={controls.ghostRef} className={css.ghost} aria-hidden="true">
          <Shape category={placement.task.category} /> {placement.task.title}
        </div>
      )}
      <PlacementBar controls={controls} className={css.bar} axis="horizontal" />
      <TaskEditor
        planner={planner}
        length="stepper"
        mark={(category) => <Shape category={category} />}
        theme={css.theme ?? ""}
        className={css.editor}
      />
    </main>
  )
}

/** The line that drives the day: a phrase, Enter, and the arrow keys for what was typed before. */
function CommandLine({
  planner,
  phrase,
  onChange,
  onShow,
  ref,
}: {
  readonly planner: Planner
  readonly phrase: string
  readonly onChange: (phrase: string) => void
  readonly onShow: (view: CardView) => void
  readonly ref: RefObject<HTMLInputElement | null>
}) {
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const result = runCommand(phrase, planner, onShow)
    setProblem(result)
    if (phrase.trim() !== "") setPast([...past, phrase])
    setBack(0)
    if (result === null) onChange("")
  }
  const recall = (event: KeyboardEvent) => {
    const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = Math.min(past.length, Math.max(0, back + step))
    setBack(next)
    onChange(past.at(-next) !== undefined && next > 0 ? (past.at(-next) ?? "") : "")
  }

  return (
    <form className={css.line} onSubmit={submit}>
      <label htmlFor="command">
        <span aria-hidden="true">&gt;</span>
        <span className="sr-only">Command</span>
      </label>
      <input
        id="command"
        ref={ref}
        value={phrase}
        onChange={(event) => {
          onChange(event.target.value)
          setProblem(null)
        }}
        onKeyDown={recall}
        placeholder="add Call the bank 15m at 16:30"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-invalid={problem !== null}
        aria-describedby="command-problem"
      />
      <button type="submit" className={css.solid}>
        Run
      </button>
      <output id="command-problem" className={css.problem}>
        {problem}
      </output>
    </form>
  )
}

interface PartProps {
  readonly planner: Planner
  readonly controls: PlacementControls
}

/** Slots in a row: punched ones are holes, and the next one blinks while the timer runs. */
const Holes = ({
  from,
  length,
  punched,
  live,
}: {
  readonly from: number
  readonly length: number
  readonly punched: number
  readonly live: boolean
}) => (
  <span className={css.holes} aria-hidden="true">
    {Array.from({ length }, (_, index) => from + index).map((slot) => (
      <span
        key={slot}
        data-punched={slot < punched || undefined}
        data-next={(live && slot === punched) || undefined}
      />
    ))}
  </span>
)

function Queue({
  planner,
  controls,
  ref,
}: PartProps & { readonly ref: RefObject<HTMLElement | null> }) {
  const { waiting, focusTask, select, scheduleNext, openEditor } = planner
  const { placement } = controls
  return (
    <section
      aria-labelledby="queue"
      className={css.queue}
      ref={ref}
      data-over={(placement?.over === "tray" && placement.task.start !== null) || undefined}
    >
      <div className={css.head}>
        <h2 id="queue">Queue {waiting.length}</h2>
        <button type="button" onClick={() => openEditor(null)}>
          + Add task
        </button>
      </div>
      <ul>
        {waiting.map((task) => (
          <li
            key={task.id}
            data-moving={placement?.task.id === task.id || undefined}
            data-selected={focusTask?.id === task.id || undefined}
          >
            <button
              type="button"
              className={css.ticket}
              data-focus={task.id}
              aria-pressed={focusTask?.id === task.id}
              onPointerDown={(event) => controls.pick(event, task)}
              onClick={() => select(task.id)}
            >
              <Shape category={task.category} />
              <span>{task.title}</span>
              <span>{duration(task.minutes)}</span>
              <span className="sr-only">, {CATEGORY_NAMES[task.category]}</span>
            </button>
            <button type="button" className={css.small} onClick={() => scheduleNext(task)}>
              Next free<span className="sr-only"> slot for {task.title}</span>
            </button>
            <button type="button" className={css.small} onClick={() => controls.pickUp(task)}>
              Place<span className="sr-only"> {task.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {waiting.length === 0 && <p>The queue is empty. Type add and a name.</p>}
    </section>
  )
}

function Card({
  planner,
  controls,
  ref,
}: PartProps & { readonly ref: RefObject<HTMLDivElement | null> }) {
  const { scheduled, nowMin, running, active } = planner
  const { placement } = controls
  const nowRow = Math.min(ROWS - 1, Math.floor((nowMin - DAY_START) / 60))
  return (
    <section aria-label="The day's card" className={css.card}>
      <div className={css.matrix}>
        {Array.from({ length: COLUMNS }, (_, column) => (
          <span key={column} className={css.quarter} style={{ gridColumn: column + 2 }}>
            :{String(column * STEP).padStart(2, "0")}
          </span>
        ))}
        {Array.from({ length: ROWS }, (_, row) => (
          <span
            key={row}
            className={css.hour}
            data-now={row === nowRow || undefined}
            style={{ gridRow: row + 2 }}
          >
            {String(DAY_START / 60 + row).padStart(2, "0")}
          </span>
        ))}
        {CELLS.map(({ row, column }) => (
          <span
            key={`${row}-${column}`}
            className={css.cell}
            aria-hidden="true"
            style={{ gridRow: row + 2, gridColumn: column + 2 }}
          />
        ))}
        <div ref={ref} className={css.field} aria-hidden="true" />
        {scheduled.map((task) => (
          <Punched
            key={task.id}
            task={task}
            live={running && active?.taskId === task.id}
            planner={planner}
            controls={controls}
          />
        ))}
        {placement?.over === "timeline" &&
          placement.start !== null &&
          runsOf(placement.start, placement.task.minutes).map((run, index) => (
            <span
              key={run.row}
              {...(index === 0 ? { "data-preview": "" } : {})}
              className={css.preview}
              data-problem={placement.problem !== null || undefined}
              style={placeOf(run)}
            />
          ))}
        <span
          className={css.now}
          aria-hidden="true"
          style={{ gridRow: nowRow + 2, "--at": (nowMin % 60) / 60 }}
        />
      </div>
      <p className={css.nowText}>
        Now {clock(nowMin)}.{" "}
        {placement?.problem ??
          (placement?.over === "timeline" && placement.start !== null
            ? `${placement.task.title} takes ${span(placement.start, placement.task.minutes)}.`
            : "Drag a task onto a slot, or type move and a time.")}
      </p>
    </section>
  )
}

/** A scheduled task: a run of slots, broken where the hour ends. The longest run carries its name. */
function Punched({
  task,
  live,
  planner,
  controls,
}: PartProps & { readonly task: ScheduledTask; readonly live: boolean }) {
  const { focusTask, select } = planner
  const runs = runsOf(task.start, task.minutes)
  const [first] = runs
  if (!first) return null
  const named = runs.reduce<Run>((best, run) => (run.length > best.length ? run : best), first)
  const punched = Math.floor(task.focusedSec / 60 / STEP)
  const selected = focusTask?.id === task.id
  const shared = {
    "data-moving": controls.placement?.task.id === task.id || undefined,
    "data-selected": selected || undefined,
    "data-live": live || undefined,
    "data-done": task.done || undefined,
    onPointerDown: (event: React.PointerEvent) => controls.pick(event, task),
    onClick: () => select(task.id),
  }
  return runs.map((run) =>
    run === named ? (
      <button
        key={run.row}
        type="button"
        className={css.run}
        data-block={task.id}
        data-focus={task.id}
        aria-pressed={selected}
        style={placeOf(run)}
        {...shared}
      >
        <span className={css.runName}>
          <Shape category={task.category} size={11} />
          <span>{task.title}</span>
        </span>
        <span className="sr-only">
          , {CATEGORY_NAMES[task.category]}, {spokenSpan(task.start, task.minutes)}
          {task.done ? ", done" : ""}
        </span>
        <Holes from={run.before} length={run.length} punched={punched} live={live} />
      </button>
    ) : (
      <span key={run.row} className={css.run} aria-hidden="true" style={placeOf(run)} {...shared}>
        <Holes from={run.before} length={run.length} punched={punched} live={live} />
      </span>
    ),
  )
}

function Timer({
  planner,
  controls,
  ref,
}: PartProps & { readonly ref: RefObject<HTMLElement | null> }) {
  const { focusTask: task, active, running } = planner
  if (task === null)
    return (
      <section aria-labelledby="timer" className={css.timer} ref={ref}>
        <h2 id="timer">Timer</h2>
        <p>No task is selected. Press one on the card, or type start and its name.</p>
      </section>
    )
  const reading = countdown(remainingSec(task))
  const slots = slotCount(task.minutes)
  const punched = Math.min(slots, Math.floor(task.focusedSec / 60 / STEP))
  return (
    <section
      aria-labelledby="timer"
      className={css.timer}
      ref={ref}
      data-live={running || undefined}
    >
      <h2 id="timer">Timer {running ? "running" : active ? "paused" : "ready"}</h2>
      <div role="timer" className={css.digits} style={{ "--digits": reading.length }}>
        {reading}
      </div>
      <Holes from={0} length={slots} punched={punched} live={running} />
      <p>
        {punched} of {slots} slots punched
      </p>
      <div className={css.timerActions}>
        {running ? (
          <button type="button" className={css.solid} onClick={planner.pause}>
            Pause
          </button>
        ) : (
          <button type="button" className={css.solid} onClick={() => planner.start(task)}>
            {active ? "Resume" : "Start focus"}
          </button>
        )}
        <button type="button" disabled={!active} onClick={planner.stop}>
          Stop
        </button>
      </div>
      <PaceSwitch planner={planner} className={css.pace} />
      <Selected task={task} planner={planner} controls={controls} />
    </section>
  )
}

function Selected({ task, planner, controls }: PartProps & { readonly task: Task }) {
  return (
    <div className={css.selected}>
      <h3>{task.title}</h3>
      <dl>
        <div>
          <dt>Time</dt>
          <dd>{task.start === null ? "in the queue" : span(task.start, task.minutes)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>
            {figure(task.focusedSec / 60)} of {figure(task.minutes)}
          </dd>
        </div>
        <div>
          <dt>Kind</dt>
          <dd>
            <Shape category={task.category} /> {CATEGORY_NAMES[task.category]}
          </dd>
        </div>
      </dl>
      <div className={css.taskActions}>
        <button type="button" onClick={() => planner.complete(task, !task.done)}>
          {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => controls.pickUp(task)}>
          {task.start === null ? "Place" : "Move"}
        </button>
        <button type="button" onClick={() => planner.openEditor(task)}>
          Edit
        </button>
        {task.start === null ? (
          <button type="button" onClick={() => planner.scheduleNext(task)}>
            Next free
          </button>
        ) : (
          <button type="button" onClick={() => planner.unschedule(task)}>
            To queue
          </button>
        )}
        <button type="button" onClick={() => planner.remove(task)}>
          Remove
        </button>
      </div>
    </div>
  )
}
