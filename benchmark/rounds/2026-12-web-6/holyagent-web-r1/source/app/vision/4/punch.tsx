"use client"

import { type FormEvent, type PointerEvent, useEffect, useRef, useState } from "react"

import { CATEGORY_NAMES, TODAY } from "@/lib/tide/example"
import {
  cx,
  Digits,
  FastSwitch,
  Hidden,
  MiniTimer,
  NoticeBar,
  PlaceBar,
  TipProvider,
} from "@/lib/tide/parts"
import {
  CATEGORY_IDS,
  type CategoryId,
  clock,
  countdown,
  DAY_START,
  dayTotals,
  isScheduled,
  length,
  QUARTER,
  remaining,
  scheduled,
  type ScheduledTask,
  span,
  type Task,
  waiting,
} from "@/lib/tide/plan"
import { focusSubject } from "@/lib/tide/planner"
import { TaskDialog, useEditor } from "@/lib/tide/task-dialog"
import {
  focusSoon,
  type Placement,
  placeSliderProps,
  type Placing,
  type Planner,
  removeTask,
  unscheduleTask,
  usePlacement,
  usePlanner,
} from "@/lib/tide/use-planner"
import { type DragPoint, useTaskDrag } from "@/lib/tide/use-task-drag"

import { COMMANDS, read } from "./commands"
import { fonts } from "./fonts"
import { COLUMNS, punched, ROWS, segments } from "./slots"
import { WeekCards } from "./week-cards"

import styles from "./punch.module.css"

const theme = cx(fonts, styles.theme)

const SHAPES: Readonly<Record<CategoryId, string>> = {
  studio: "M1 1H13V13H1Z",
  admin: "M7 0.5L13.5 7L7 13.5L0.5 7Z",
  errands: "M7 1L13.5 13H0.5Z",
  health: "M5 1H9V5H13V9H9V13H5V9H1V5H5Z",
  learning: "M7 0.8A6.2 6.2 0 1 1 7 13.2A6.2 6.2 0 1 1 7 0.8Z",
}

/** The shape that tells a category apart: the card has no colour to spare for it. */
export function Shape({ category }: { readonly category: CategoryId }) {
  return (
    <svg viewBox="0 0 14 14" width={14} height={14} aria-hidden="true" className={styles.shape}>
      <path d={SHAPES[category]} />
    </svg>
  )
}

const slotsOf = (task: Task) => task.duration / QUARTER
const punchedOf = (task: Task) =>
  punched({ slots: slotsOf(task), focused: task.focused / 60, done: task.done })

/** Vision 4. The day as a punch card, driven by pointing or from a command line. */
export function Punch() {
  const planner = usePlanner()
  const { state, dispatch } = planner
  const placing = usePlacement(planner, true)
  const editor = useEditor()
  const [week, setWeek] = useState(false)
  const [returning, setReturning] = useState(false)
  const line = useRef<HTMLInputElement>(null)
  const [phrase, setPhrase] = useState("")
  const root = useRef<HTMLDivElement>(null)
  const matrix = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const timer = useRef<HTMLElement>(null)

  /** The quarter whose slot is under the pointer. */
  const minutesAt = ({ x, y }: DragPoint) => {
    const box = matrix.current?.getBoundingClientRect()
    if (box === undefined || x < box.left || x > box.right || y < box.top || y > box.bottom)
      return null
    const row = Math.min(ROWS - 1, Math.floor(((y - box.top) / box.height) * ROWS))
    const column = Math.min(COLUMNS - 1, Math.floor(((x - box.left) / box.width) * COLUMNS))
    return DAY_START + (row * COLUMNS + column) * QUARTER
  }
  const returns = (id: string, { x, y }: DragPoint) => {
    const box = queue.current?.getBoundingClientRect()
    return (
      box !== undefined &&
      x > box.left &&
      x < box.right &&
      y > box.top &&
      y < box.bottom &&
      state.tasks.some((task) => task.id === id && isScheduled(task))
    )
  }

  const { drag, ghostRef, grab } = useTaskDrag({
    onOver: (id, point) => {
      placing.point(id, minutesAt(point))
      setReturning(returns(id, point))
    },
    onDrop: (id, point) => {
      setReturning(false)
      if (returns(id, point)) {
        placing.cancel()
        dispatch({ type: "unschedule", id })
        return true
      }
      return placing.drop(id, minutesAt(point))
    },
    onCancel: () => {
      setReturning(false)
      placing.cancel()
    },
    // On a narrow screen the page scrolls inside its frame, above the selected task.
    scroller: root,
    target: matrix,
    settle: { duration: 150, easing: "steps(3, end)" },
    ghost: { width: 220, height: 44 },
  })
  const dragged = state.tasks.find(({ id }) => id === drag?.id)
  const selected = state.tasks.find(({ id }) => id === state.selected)
  const show = (next: boolean) => {
    placing.cancel()
    setWeek(next)
  }

  return (
    <TipProvider>
      <div
        ref={root}
        className={cx(theme, styles.root)}
        data-dragging={drag === null ? undefined : ""}
        data-view={week ? "week" : "day"}
      >
        <header className={styles.top}>
          <CommandLine
            planner={planner}
            input={line}
            phrase={phrase}
            setPhrase={setPhrase}
            show={show}
          />
          <nav aria-label="View" className={styles.views}>
            <button
              type="button"
              aria-current={week ? undefined : "page"}
              onClick={() => show(false)}
            >
              Day
            </button>
            <button
              type="button"
              aria-current={week ? "page" : undefined}
              onClick={() => show(true)}
            >
              Week
            </button>
          </nav>
        </header>

        {week ? (
          <main className={styles.weekmain}>
            <WeekCards />
          </main>
        ) : (
          <main className={styles.main}>
            <Headline planner={planner} />
            <section
              ref={queue}
              className={styles.queue}
              aria-labelledby="queue-title"
              data-returning={returning ? "" : undefined}
            >
              <div className={styles.panelhead}>
                <h2 id="queue-title">Queue</h2>
                <span className={styles.mono}>{waiting(state.tasks).length} waiting</span>
                <button type="button" className={styles.add} onClick={() => editor.add()}>
                  Add task
                </button>
              </div>
              <Queue planner={planner} grab={grab} held={drag?.id} />
            </section>
            <section className={styles.commands} aria-labelledby="commands-title">
              <div className={styles.panelhead}>
                <h2 id="commands-title">Commands</h2>
              </div>
              <ul>
                {COMMANDS.map((command) => (
                  <li key={command.usage}>
                    <button
                      type="button"
                      onClick={() => {
                        setPhrase(command.phrase)
                        line.current?.focus()
                      }}
                    >
                      <strong>{command.usage}</strong>
                      <span>{command.does}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className={styles.card} aria-label="Today’s card">
              <Matrix
                planner={planner}
                placing={placing}
                matrix={matrix}
                grab={grab}
                held={drag?.id}
              />
              <PlaceBar planner={planner} placing={placing} className={styles.placebar ?? ""} />
            </section>

            <TimerPanel planner={planner} panel={timer} />
            {selected === undefined ? (
              <section className={styles.chosen} aria-label="Selected task">
                <p className={styles.mono}>Select a task to change it.</p>
              </section>
            ) : (
              <Chosen planner={planner} task={selected} place={placing.begin} edit={editor.edit} />
            )}
          </main>
        )}

        {dragged === undefined || drag === null ? undefined : (
          <div ref={ghostRef} className={styles.ghost}>
            <Shape category={dragged.category} />
            <span className={styles.name}>{dragged.title}</span>
          </div>
        )}
        <MiniTimer planner={planner} watch={timer} className={styles.mini ?? ""} />
        <TaskDialog
          planner={planner}
          editor={editor}
          mark={Shape}
          styles={{
            backdrop: cx(theme, styles.backdrop),
            popup: cx(theme, styles.dialog),
            menu: cx(theme, styles.menu),
          }}
        />
      </div>
    </TipProvider>
  )
}

interface CommandLineProps {
  readonly planner: Planner
  readonly input: React.RefObject<HTMLInputElement | null>
  readonly phrase: string
  readonly setPhrase: (phrase: string) => void
  readonly show: (week: boolean) => void
}

/** The line that runs the day by typing. It says what a phrase will do before it is run. */
function CommandLine({ planner, input, phrase, setPhrase, show }: CommandLineProps) {
  const command = read(planner.state, phrase)
  const [history, setHistory] = useState<ReadonlyArray<string>>([])
  const [recall, setRecall] = useState(0)

  const run = (event: FormEvent) => {
    event.preventDefault()
    if (command === undefined) return
    if (command.kind === "error") {
      planner.dispatch({ type: "notify", text: command.echo })
      return
    }
    if (command.kind === "view") show(command.week)
    else planner.dispatch(command.action)
    setHistory((lines) => [...lines, phrase])
    setRecall(0)
    setPhrase("")
  }

  const step = (change: number) => {
    const next = Math.min(history.length, Math.max(0, recall + change))
    setRecall(next)
    setPhrase(next === 0 ? "" : (history[history.length - next] ?? ""))
  }

  return (
    <form className={styles.line} onSubmit={run}>
      <span aria-hidden="true" className={styles.prompt}>
        &gt;
      </span>
      <input
        ref={input}
        type="text"
        aria-label="Command"
        aria-describedby="command-echo"
        value={phrase}
        placeholder="add call Lena 30m 15:00"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(event) => setPhrase(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setPhrase("")
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
          event.preventDefault()
          step(event.key === "ArrowUp" ? 1 : -1)
        }}
      />
      <button type="submit" className={styles.run}>
        Run
      </button>
      <div className={styles.output}>
        <span
          id="command-echo"
          className={styles.echo}
          data-error={command?.kind === "error" ? "" : undefined}
        >
          {command?.echo ?? (planner.state.notice === null ? "Ready. Type or pick a command." : "")}
        </span>
        {command === undefined ? (
          <NoticeBar planner={planner} className={styles.notice ?? ""} />
        ) : undefined}
      </div>
    </form>
  )
}

function Headline({ planner }: { readonly planner: Planner }) {
  const sum = dayTotals(planner.state.tasks)
  return (
    <section className={styles.headline} aria-label="Today">
      <h1>
        <time dateTime={TODAY.iso}>
          {TODAY.weekdayShort} {TODAY.day} {TODAY.monthShort}
        </time>
      </h1>
      <dl>
        <div>
          <dt>Planned</dt>
          <dd>{length(sum.planned)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{length(Math.floor(sum.focused))}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {sum.done} of {sum.count}
          </dd>
        </div>
      </dl>
    </section>
  )
}

interface GrabProps {
  readonly planner: Planner
  readonly grab: (event: PointerEvent<HTMLElement>, id: string) => void
  /** The task that is being dragged. */
  readonly held: string | undefined
}

function Queue({ planner, grab, held }: GrabProps) {
  const { state, dispatch } = planner
  const tasks = waiting(state.tasks)
  if (tasks.length === 0)
    return <p className={cx(styles.mono, styles.empty)}>Queue empty. Type add to fill it.</p>
  return (
    <ul>
      {tasks.map((task) => (
        <li key={task.id}>
          <button
            type="button"
            className={styles.entry}
            data-rest={task.id}
            data-focus-task={task.id}
            data-held={held === task.id ? "" : undefined}
            data-done={task.done ? "" : undefined}
            aria-pressed={state.selected === task.id}
            onPointerDown={(event) => grab(event, task.id)}
            onClick={() => dispatch({ type: "select", id: task.id })}
          >
            <Shape category={task.category} />
            <span className={styles.name}>{task.title}</span>
            {task.done ? <Hidden>, done</Hidden> : undefined}
            <span className={styles.mono}>{task.duration} min</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

interface MatrixProps extends GrabProps {
  readonly placing: Placing
  readonly matrix: React.RefObject<HTMLDivElement | null>
}

function Matrix({ planner, placing, matrix, grab, held }: MatrixProps) {
  const { state } = planner
  const { placement } = placing
  const target = state.tasks.find(({ id }) => id === placement?.id)
  const minutes = Math.floor(state.now / 60) - DAY_START
  const hour = Math.min(ROWS - 1, Math.floor(minutes / 60))
  return (
    <div className={styles.sheet}>
      <div aria-hidden="true" className={styles.quarters}>
        <span />
        {[0, 15, 30, 45].map((minutes) => (
          <span key={minutes}>:{String(minutes).padStart(2, "0")}</span>
        ))}
      </div>
      <div aria-hidden="true" className={styles.hours}>
        {Array.from({ length: ROWS }, (_, row) => (
          <span key={row} data-now={row === hour ? "" : undefined}>
            {clock(DAY_START + row * 60).slice(0, 2)}
          </span>
        ))}
      </div>
      <div ref={matrix} className={styles.matrix}>
        <div aria-hidden="true" className={styles.blanks} />
        <ol aria-label="Scheduled tasks" className={styles.tasks}>
          {scheduled(state.tasks).map((task) => (
            <Run key={task.id} planner={planner} task={task} grab={grab} held={held} />
          ))}
        </ol>
        <span
          aria-hidden="true"
          className={styles.now}
          style={{ gridRow: hour + 1, left: `${((minutes - hour * 60) / 60) * 100}%` }}
        />
        {placement === null || target === undefined ? undefined : (
          <Preview placing={placing} placement={placement} task={target} />
        )}
      </div>
    </div>
  )
}

/** A task as its run of slots, split over the rows it crosses. */
function Run({ planner, task, grab, held }: GrabProps & { readonly task: ScheduledTask }) {
  const { state, dispatch } = planner
  const parts = segments(task.start, task.duration)
  // The name goes on the longest piece of the run, which is the one that acts as its button.
  const main = parts.reduce((best, part) => (part.cells > best.cells ? part : best))
  const holes = punchedOf(task)
  const running = state.timer?.running === true && state.timer.id === task.id
  const select = () => dispatch({ type: "select", id: task.id })
  const shared = {
    className: styles.segment,
    "data-held": held === task.id ? "" : undefined,
    "data-selected": state.selected === task.id ? "" : undefined,
    onPointerDown: (event: PointerEvent<HTMLElement>) => grab(event, task.id),
    onClick: select,
  }
  return (
    <li className={styles.task}>
      {parts.map((part) => {
        const style = {
          gridRow: part.row + 1,
          gridColumn: `${part.column + 1} / span ${part.cells}`,
        }
        const slots = (
          <span aria-hidden="true" className={styles.slots}>
            {Array.from({ length: part.cells }, (_, index) => {
              const place = part.before + index
              return (
                <span
                  key={place}
                  data-punched={place < holes ? "" : undefined}
                  data-next={running && place === holes ? "" : undefined}
                />
              )
            })}
          </span>
        )
        return part === main ? (
          <button
            key={part.row}
            {...shared}
            type="button"
            style={style}
            data-rest={task.id}
            data-focus-task={task.id}
            aria-pressed={state.selected === task.id}
          >
            <span className={styles.name}>{task.title}</span>
            <Hidden>
              , {span(task.start, task.duration)}, {holes} of {slotsOf(task)} slots punched
              {task.done ? ", done" : ""}
            </Hidden>
            {slots}
          </button>
        ) : (
          <span key={part.row} {...shared} style={style}>
            {slots}
          </span>
        )
      })}
    </li>
  )
}

function Preview({
  placing,
  placement,
  task,
}: {
  readonly placing: Placing
  readonly placement: Placement
  readonly task: Task
}) {
  const parts = segments(placement.start, task.duration)
  const first = useRef<HTMLDivElement>(null)
  const { start, mode } = placement
  useEffect(() => {
    if (mode === "keys") first.current?.scrollIntoView({ block: "nearest" })
  }, [start, mode])
  return (
    <>
      {parts.map((part, index) => (
        <div
          // The first piece holds the focus, so it stays the same element from row to row.
          // oxlint-disable-next-line react/no-array-index-key
          key={index}
          ref={index === 0 ? first : undefined}
          {...(index === 0 && placement.mode === "keys"
            ? placeSliderProps(placing, task.title, task.duration)
            : {})}
          className={styles.preview}
          data-blocked={placement.blocker === null ? undefined : ""}
          style={{
            gridRow: part.row + 1,
            gridColumn: `${part.column + 1} / span ${part.cells}`,
          }}
        >
          {index === 0 ? <span>{clock(placement.start)}</span> : undefined}
        </div>
      ))}
    </>
  )
}

function TimerPanel({
  planner,
  panel,
}: {
  readonly planner: Planner
  readonly panel: React.RefObject<HTMLElement | null>
}) {
  const { state, dispatch } = planner
  const task = focusSubject(state)
  const running = state.timer?.running === true
  if (task === undefined)
    return (
      <section ref={panel} className={styles.timer} aria-label="Timer">
        <p className={styles.mono}>Nothing is left to run today.</p>
      </section>
    )
  const holes = punchedOf(task)
  const spent = remaining(task) === 0
  return (
    <section
      ref={panel}
      className={styles.timer}
      aria-labelledby="timer-title"
      data-running={running ? "" : undefined}
    >
      <div className={styles.panelhead}>
        <h2 id="timer-title">Timer</h2>
        <span className={styles.mono}>
          {running ? "Running" : state.timer === null ? "Stopped" : "Paused"}
        </span>
      </div>
      <p className={styles.digits} role="timer" aria-label="Time left">
        <Digits value={countdown(remaining(task))} />
      </p>
      <p className={styles.subject}>
        <Shape category={task.category} />
        <span className={styles.name}>{task.title}</span>
      </p>
      <PunchStrip task={task} running={running} />
      <p className={styles.mono}>
        {holes} of {slotsOf(task)} slots punched
      </p>
      <div className={styles.controls}>
        {state.timer === null ? (
          task.done ? (
            <button
              type="button"
              onClick={() => dispatch({ type: "complete", id: task.id, done: false })}
            >
              Reopen
            </button>
          ) : (
            <button
              type="button"
              data-start-focus=""
              className={styles.go}
              onClick={() => dispatch({ type: spent ? "extend" : "start", id: task.id })}
            >
              {spent ? "Add 15 min" : "Start"}
            </button>
          )
        ) : (
          <>
            <button
              type="button"
              className={styles.go}
              onClick={() => dispatch({ type: running ? "pause" : "resume" })}
            >
              {running ? "Pause" : "Resume"}
            </button>
            <button
              type="button"
              onClick={() => {
                dispatch({ type: "stop" })
                focusSoon("[data-start-focus]")
              }}
            >
              Stop
            </button>
          </>
        )}
      </div>
      <FastSwitch planner={planner} className={styles.fast ?? ""} />
    </section>
  )
}

function PunchStrip({ task, running }: { readonly task: Task; readonly running: boolean }) {
  const holes = punchedOf(task)
  return (
    <div aria-hidden="true" className={styles.strip}>
      {Array.from({ length: slotsOf(task) }, (_, place) => (
        <span
          key={place}
          data-punched={place < holes ? "" : undefined}
          data-next={running && place === holes ? "" : undefined}
        />
      ))}
    </div>
  )
}

interface ChosenProps {
  readonly planner: Planner
  readonly task: Task
  readonly place: (id: string) => void
  readonly edit: (task: Task) => void
}

function Chosen({ planner, task, place, edit }: ChosenProps) {
  const { state, dispatch } = planner
  const other = state.timer !== null && state.timer.id !== task.id && !task.done
  return (
    <section className={styles.chosen} aria-labelledby="chosen-title">
      <h2 id="chosen-title">{task.title}</h2>
      <p className={styles.mono}>
        <Shape category={task.category} /> {CATEGORY_NAMES[task.category]},{" "}
        {isScheduled(task) ? span(task.start, task.duration) : `queued, ${task.duration} min`}
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          onClick={() => dispatch({ type: "complete", id: task.id, done: !task.done })}
        >
          {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => place(task.id)}>
          {isScheduled(task) ? "Move" : "Put on card"}
        </button>
        {isScheduled(task) ? (
          <button type="button" onClick={() => unscheduleTask(planner, task.id)}>
            To queue
          </button>
        ) : undefined}
        {other ? (
          <button type="button" onClick={() => dispatch({ type: "start", id: task.id })}>
            Run this
          </button>
        ) : undefined}
        <button type="button" onClick={() => edit(task)}>
          Edit
        </button>
        <button type="button" onClick={() => removeTask(planner, task.id)}>
          Remove
        </button>
      </div>
      <ul aria-label="Shapes" className={styles.legend}>
        {CATEGORY_IDS.map((category) => (
          <li key={category}>
            <Shape category={category} /> {CATEGORY_NAMES[category]}
          </li>
        ))}
      </ul>
    </section>
  )
}
