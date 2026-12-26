"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCalendarPlus,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconRestore,
  IconTrash,
} from "@tabler/icons-react"
import Link from "next/link"
import {
  type MouseEvent,
  type PointerEvent,
  type SubmitEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { Countdown, FastClock, Hidden, PlacingBar } from "../../tide/controls"
import { TODAY, WEEK, WEEK_LABEL } from "../../tide/data"
import { beginDrag, type DragSurface, type Hold, moveGhost } from "../../tide/drag"
import {
  type CategoryId,
  categoryName,
  clashWith,
  clock,
  countdown,
  DAY_START,
  dayShare,
  duration,
  HOURS,
  hoursMinutes,
  type ScheduledTask,
  scheduled,
  SLOT,
  span,
  type Task,
  totals,
  waiting,
  weekTotals,
} from "../../tide/model"
import { type Feel, jumpTo, reveal, useArrival, useListFlip } from "../../tide/motion"
import {
  Tip,
  TideShell,
  useFocus,
  useLifted,
  useMinute,
  useRoot,
  useSelected,
  useTaskActions,
  useTide,
  useTideStore,
} from "../../tide/tide"
import { COMMANDS, run, suggest, type View } from "./commands"
import { anybody, courier, sofia } from "./fonts"
import { Shape } from "./shape"
import { Week } from "./week"

import s from "./vision.module.css"

/** Things jump in a few hard frames. */
const FEEL: Feel = { duration: 140, easing: "steps(4, end)" }
const NARROW = "(max-width: 719px)"
const SLOT_SECONDS = SLOT * 60
const COMMAND_INPUT = "command"

type Panel = "queue" | "card" | "timer" | "week"

const mark = (category: CategoryId) => <Shape category={category} />

const punchedOf = (task: Task, focused: number) =>
  Math.min(task.minutes / SLOT, Math.floor(focused / SLOT_SECONDS))

const focusCommand = () => document.getElementById(COMMAND_INPUT)?.focus()

/** The whole day from the keyboard: a short phrase adds, places, starts or stops a task. */
function CommandLine({
  text,
  setText,
  show,
}: {
  readonly text: string
  readonly setText: (text: string) => void
  readonly show: (view: View) => void
}) {
  const tide = useTideStore()
  const root = useRoot()
  const tasks = useTide((state) => state.tasks)
  const minute = useMinute()
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const phrases = suggest(text, tasks, minute * 60)

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement && event.target.closest("input, [role=listbox]")
      if (event.key !== "/" || typing !== null || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      focusCommand()
    }
    window.addEventListener("keydown", press)
    return () => window.removeEventListener("keydown", press)
  }, [])

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const failed = run(text, tide, show)
    setProblem(failed)
    if (failed === undefined) setText("")
  }

  return (
    <form
      className={s.command}
      onSubmit={submit}
      data-problem={problem === undefined ? undefined : ""}
    >
      <label htmlFor={COMMAND_INPUT} className={s.prompt}>
        <Hidden>Command</Hidden>
        <span aria-hidden="true">&gt;</span>
      </label>
      <Autocomplete.Root
        mode="none"
        items={phrases}
        value={text}
        onValueChange={(value) => {
          setProblem(undefined)
          setText(value)
        }}
      >
        <Autocomplete.Input
          id={COMMAND_INPUT}
          className={s.commandInput}
          aria-label="Command"
          placeholder="add, put, start, stop, done"
          aria-describedby="command-problem"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <Autocomplete.Portal container={root}>
          <Autocomplete.Positioner className={s.phrasesPlace} sideOffset={9} align="start">
            <Autocomplete.Popup
              className={s.phrases}
              data-empty={phrases.length === 0 ? "" : undefined}
            >
              <Autocomplete.List>
                {(phrase: string) => (
                  <Autocomplete.Item key={phrase} value={phrase} className={s.phrase}>
                    {phrase}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <output id="command-problem" className={s.problem}>
        {problem}
      </output>
      <kbd className={s.slash} aria-hidden="true">
        /
      </kbd>
      <button type="submit" className={s.run}>
        Run
      </button>
    </form>
  )
}

function QueueRow({
  task,
  surface,
  plan,
}: {
  readonly task: Task
  readonly surface: DragSurface
  readonly plan: (id: string) => void
}) {
  const tide = useTideStore()
  const actions = useTaskActions()
  const ref = useRef<HTMLLIElement>(null)
  const selected = useTide((state) => state.selected === task.id)
  const lifted = useLifted(task.id)
  useArrival(ref, task.id, null, FEEL)
  return (
    <li
      ref={ref}
      className={s.queued}
      data-flip={task.id}
      data-task={task.id}
      data-lifted={lifted ? "" : undefined}
      data-selected={selected ? "" : undefined}
      onPointerDown={(event) => beginDrag(event, task.id, tide, surface)}
    >
      <button
        type="button"
        className={s.queuedMain}
        data-task-button={task.id}
        aria-pressed={selected}
        onClick={() => tide.select(task.id)}
      >
        <Shape category={task.category} />
        <span className={s.name} data-done={task.done ? "" : undefined}>
          {task.title}
        </span>
        <span className={s.typed}>
          <Hidden>, {categoryName(task.category)}, </Hidden>
          {task.minutes}m<Hidden>{task.done ? ", done" : ""}</Hidden>
        </span>
      </button>
      <Tip label="Put on the card">
        <button
          type="button"
          className={s.key}
          data-no-drag=""
          aria-label={`Put ${task.title} on the card`}
          onClick={() => plan(task.id)}
        >
          <IconCalendarPlus size={20} stroke={2} aria-hidden="true" />
        </button>
      </Tip>
      <Tip label="Start now">
        <button
          type="button"
          className={s.key}
          data-no-drag=""
          aria-label={`Start ${task.title} now`}
          onClick={() => actions.toggleFocus(task.id)}
        >
          <IconPlayerPlayFilled size={16} aria-hidden="true" />
        </button>
      </Tip>
    </li>
  )
}

function Queue({
  surface,
  plan,
  fill,
}: {
  readonly surface: DragSurface
  readonly plan: (id: string) => void
  readonly fill: (phrase: string) => void
}) {
  const tide = useTideStore()
  const tasks = waiting(useTide((state) => state.tasks))
  const over = useTide((state) => state.placing?.shelf === true)
  const listRef = useRef<HTMLUListElement>(null)
  useListFlip(listRef, tasks.map((task) => task.id).join(), FEEL)
  return (
    <div className={s.left} data-panel="queue">
      <section
        className={s.frame}
        data-shelf=""
        data-over={over ? "" : undefined}
        aria-labelledby="queue-title"
      >
        <div className={s.bar}>
          <h2 id="queue-title">Queue</h2>
          <button type="button" className={s.barButton} onClick={() => tide.openEditor(null)}>
            <IconPlus size={18} stroke={2.5} aria-hidden="true" />
            Add
          </button>
        </div>
        {tasks.length === 0 ? (
          <p className={s.empty}>Queue empty. Add a task, or drag one back off the card.</p>
        ) : (
          <ul ref={listRef} className={s.queue}>
            {tasks.map((task) => (
              <QueueRow key={task.id} task={task} surface={surface} plan={plan} />
            ))}
          </ul>
        )}
      </section>
      <section className={s.frame} data-part="commands" aria-labelledby="commands-title">
        <div className={s.bar}>
          <h2 id="commands-title">Commands</h2>
        </div>
        <ul className={s.commands}>
          {COMMANDS.slice(0, 7).map((command) => (
            <li key={command.verb}>
              <button type="button" onClick={() => fill(command.example)}>
                <strong>{command.verb}</strong>
                <span>{command.does}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

interface Run {
  readonly row: number
  readonly from: number
  readonly length: number
}

/** A stretch of the day as runs of slots, one for each hour it touches. */
const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  const first = (start - DAY_START) / SLOT
  const last = first + minutes / SLOT
  for (let slot = first; slot < last;) {
    const row = Math.floor(slot / 4)
    const end = Math.min(last, (row + 1) * 4)
    runs.push({ row, from: slot % 4, length: end - slot })
    slot = end
  }
  return runs
}

const placeOf = ({ row, from, length }: Run) => ({
  top: `${(row * 100) / HOURS.length}%`,
  left: `${from * 25}%`,
  width: `${length * 25}%`,
  height: `${100 / HOURS.length}%`,
})

/** The holes of a run: punched ones filled, the rest printed as outlines. */
function Holes({
  count,
  punched,
  next,
}: {
  readonly count: number
  readonly punched: number
  readonly next: boolean
}) {
  return (
    <span className={s.holes} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className={s.hole}>
          <span
            className={s.punch}
            data-punched={index < punched ? "" : undefined}
            data-next={next && index === punched ? "" : undefined}
          />
        </span>
      ))}
    </span>
  )
}

function Block({
  task,
  onDown,
}: {
  readonly task: ScheduledTask
  readonly onDown: (event: PointerEvent<HTMLElement>, task: ScheduledTask) => void
}) {
  const tide = useTideStore()
  const ref = useRef<HTMLButtonElement>(null)
  const selected = useTide((state) => state.selected === task.id)
  const lifted = useLifted(task.id)
  const running = useTide((state) => state.timer?.taskId === task.id && state.timer.running)
  const punched = useTide((state) => punchedOf(task, state.focus[task.id] ?? 0))
  useArrival(ref, task.id, task.start, FEEL)

  const runs = runsOf(task.start, task.minutes)
  const longest = Math.max(...runs.map((part) => part.length))
  const main = runs.findIndex((part) => part.length === longest)
  const before = runs.map((_, index) =>
    runs.slice(0, index).reduce((sum, part) => sum + part.length, 0),
  )
  const flags = {
    "data-selected": selected ? "" : undefined,
    "data-lifted": lifted ? "" : undefined,
    "data-done": task.done ? "" : undefined,
  }
  return (
    <li className={s.task}>
      {runs.map((part, index) => {
        const holes = (
          <Holes
            count={part.length}
            punched={Math.max(0, punched - (before[index] ?? 0))}
            next={running && punched >= (before[index] ?? 0)}
          />
        )
        return index === main ? (
          <button
            key={part.row}
            ref={ref}
            type="button"
            className={s.run4}
            style={placeOf(part)}
            data-task={task.id}
            data-task-button={task.id}
            aria-pressed={selected}
            data-short={task.minutes === SLOT ? "" : undefined}
            {...flags}
            onPointerDown={(event) => onDown(event, task)}
            onClick={() => tide.select(task.id)}
          >
            {holes}
            <span className={s.runText}>
              <Shape category={task.category} size={12} />
              <span className={s.name}>{task.title}</span>
              <Hidden>
                , {categoryName(task.category)}, {span(task.start, task.minutes)}, {punched} of{" "}
                {task.minutes / SLOT} slots punched{task.done ? ", done" : ""}
              </Hidden>
            </span>
          </button>
        ) : (
          // The rest of the same task: pointing works on it, the button above speaks for it.
          // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
          <div
            key={part.row}
            className={s.run4}
            style={placeOf(part)}
            {...flags}
            onPointerDown={(event) => onDown(event, task)}
            onClick={() => tide.select(task.id)}
          >
            {holes}
          </div>
        )
      })}
    </li>
  )
}

function Preview() {
  const placing = useTide((state) => state.placing)
  const tasks = useTide((state) => state.tasks)
  const task = tasks.find((other) => other.id === placing?.id)
  if (task === undefined || placing === null || placing.start === null) return null
  const clash = clashWith(tasks, task.id, placing.start, task.minutes)
  return runsOf(placing.start, task.minutes).map((part, index) => (
    <li
      key={part.row}
      className={s.preview}
      style={placeOf(part)}
      data-clash={clash === undefined ? undefined : ""}
      aria-hidden="true"
    >
      {index === 0 ? (
        <span>{clash === undefined ? clock(placing.start ?? 0) : "Taken"}</span>
      ) : null}
    </li>
  ))
}

function Now() {
  const minute = useMinute()
  const passed = minute - DAY_START
  return (
    <li
      className={s.now}
      style={{
        top: `${(Math.floor(passed / 60) * 100) / HOURS.length}%`,
        left: `${((passed % 60) * 100) / 60}%`,
        height: `${100 / HOURS.length}%`,
      }}
    >
      <Hidden>Now {clock(minute)}</Hidden>
    </li>
  )
}

function Card({
  surface,
  scrollRef,
  cellsRef,
  grabbedRef,
  cellAt,
  onCancel,
}: {
  readonly surface: DragSurface
  readonly scrollRef: React.RefObject<HTMLDivElement | null>
  readonly cellsRef: React.RefObject<HTMLOListElement | null>
  /** How far into the task the pointer took hold of it, in minutes. */
  readonly grabbedRef: React.RefObject<number>
  readonly cellAt: (x: number, y: number) => number | null
  readonly onCancel: () => void
}) {
  const tide = useTideStore()
  const tasks = scheduled(useTide((state) => state.tasks))
  const hour = Math.floor(useMinute() / 60)
  const placing = useTide((state) => state.placing)
  const start = placing?.by === "keys" ? placing.start : null

  useLayoutEffect(() => {
    jumpTo(scrollRef.current, dayShare(tide.get().now / 60), "instant")
  }, [scrollRef, tide])
  useEffect(() => {
    if (start !== null) reveal(scrollRef.current, dayShare(start), dayShare(start + 60))
  }, [scrollRef, start])

  const down = (event: PointerEvent<HTMLElement>, task: ScheduledTask) => {
    grabbedRef.current = (cellAt(event.clientX, event.clientY) ?? task.start) - task.start
    beginDrag(event, task.id, tide, surface)
  }
  const pick = (event: MouseEvent<HTMLElement>) => {
    const cell = cellAt(event.clientX, event.clientY)
    if (placing?.by === "keys" && cell !== null) tide.movePlacing(cell)
  }

  return (
    <section className={s.frame} data-panel="card" aria-labelledby="card-title">
      <div className={s.cardHead}>
        <h2 id="card-title">
          <Hidden>Card of the day</Hidden>
        </h2>
        {[0, 15, 30, 45].map((minutes) => (
          <span key={minutes} aria-hidden="true">
            :{String(minutes).padStart(2, "0")}
          </span>
        ))}
      </div>
      <div ref={scrollRef} className={s.cardScroll}>
        <div className={s.card}>
          <div className={s.hours} aria-hidden="true">
            {HOURS.map((each) => (
              <span key={each} data-now={each === hour ? "" : undefined}>
                {String(each).padStart(2, "0")}
              </span>
            ))}
          </div>
          {/* Pressing a slot while placing is a shortcut; the placing bar does the same. */}
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
          <ol ref={cellsRef} className={s.cells} onClick={pick}>
            <li className={s.printed} aria-hidden="true">
              {HOURS.map((each) => (
                <Holes key={each} count={4} punched={0} next={false} />
              ))}
            </li>
            {tasks.map((task) => (
              <Block key={task.id} task={task} onDown={down} />
            ))}
            <Preview />
            <Now />
          </ol>
        </div>
      </div>
      <PlacingBar
        className={s.placing}
        onCancel={onCancel}
        earlier={<IconChevronLeft size={20} stroke={2.5} aria-hidden="true" />}
        later={<IconChevronRight size={20} stroke={2.5} aria-hidden="true" />}
      />
    </section>
  )
}

/** The timer: large figures, and the slots of the running task punched one after another. */
function Timer({ plan }: { readonly plan: (id: string) => void }) {
  const actions = useTaskActions()
  const { task, status, focused, left } = useFocus()
  const selected = useSelected()
  const other = selected !== undefined && selected.id !== task?.id ? selected : undefined
  const about = other ?? task
  const punched = task === undefined ? 0 : punchedOf(task, focused)
  const slots = task === undefined ? 0 : task.minutes / SLOT
  return (
    <div className={s.right} data-panel="timer">
      <section className={s.frame} aria-labelledby="timer-title">
        <div className={s.bar} data-status={status}>
          <h2 id="timer-title">Timer</h2>
          <p className={s.typed}>
            {status === "running" ? "Running" : status === "paused" ? "Paused" : "Ready"}
          </p>
        </div>
        <Countdown seconds={left} className={s.timer} />
        {task === undefined ? (
          <p className={s.empty}>Pick a task on the card, or type start and its name.</p>
        ) : (
          <div className={s.timerBody}>
            <p className={s.big}>{task.title}</p>
            <div className={s.strip} aria-hidden="true">
              {Array.from({ length: slots }, (_, index) => (
                <span key={index}>
                  <span
                    className={s.punch}
                    data-punched={index < punched ? "" : undefined}
                    data-next={status === "running" && index === punched ? "" : undefined}
                  />
                </span>
              ))}
            </div>
            <p className={s.typed}>
              <strong>
                {punched} of {slots}
              </strong>{" "}
              slots punched
              {punched < slots ? (
                <span className={s.nextHole}>
                  {`next in ${countdown(SLOT_SECONDS - (focused % SLOT_SECONDS))}`}
                </span>
              ) : null}
            </p>
            <div className={s.controls}>
              <button
                type="button"
                className={s.black}
                data-start=""
                onClick={() => actions.toggleFocus(task.id)}
              >
                {status === "running" ? (
                  <IconPlayerPauseFilled size={18} aria-hidden="true" />
                ) : (
                  <IconPlayerPlayFilled size={18} aria-hidden="true" />
                )}
                {status === "running" ? "Pause" : status === "paused" ? "Resume" : "Start"}
              </button>
              <button
                type="button"
                className={s.white}
                disabled={status === "idle"}
                onClick={actions.stop}
              >
                <IconPlayerStopFilled size={18} aria-hidden="true" />
                Stop
              </button>
            </div>
          </div>
        )}
      </section>
      {about === undefined ? null : (
        <section className={s.frame} aria-labelledby="task-title">
          <div className={s.bar}>
            <h2 id="task-title">Task</h2>
            {other === undefined ? null : (
              <button
                type="button"
                className={s.barButton}
                onClick={() => actions.toggleFocus(other.id)}
              >
                <IconPlayerPlayFilled size={14} aria-hidden="true" />
                Start this
              </button>
            )}
          </div>
          <div className={s.about}>
            <p className={s.name}>
              <Shape category={about.category} />
              {about.title}
            </p>
            <p className={s.typed}>
              {about.start === null ? "In the queue" : span(about.start, about.minutes)}
              <br />
              {categoryName(about.category)}, {duration(about.minutes)}
            </p>
          </div>
          <TaskKeys task={about} plan={plan} />
        </section>
      )}
      <FastClock className={s.fast} />
    </div>
  )
}

function TaskKeys({ task, plan }: { readonly task: Task; readonly plan: (id: string) => void }) {
  const actions = useTaskActions()
  const planned = task.start !== null
  const list = [
    {
      label: task.done ? "Reopen" : "Done",
      icon: task.done ? IconRestore : IconCheck,
      run: () => actions.complete(task),
    },
    {
      label: planned ? "Move" : "Put",
      icon: planned ? IconArrowsMove : IconCalendarPlus,
      run: () => plan(task.id),
    },
    ...(planned
      ? [{ label: "Queue", icon: IconArrowBackUp, run: () => actions.shelve(task.id) }]
      : []),
    { label: "Edit", icon: IconPencil, run: () => actions.edit(task.id) },
    { label: "Remove", icon: IconTrash, run: () => actions.remove(task.id) },
  ]
  return (
    <div className={s.keys}>
      {list.map(({ label, icon: Icon, run: press }) => (
        <button key={label} type="button" onClick={press}>
          <Icon size={20} stroke={2} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  )
}

/** The date and three totals: of the day, or of last week while its cards are out. */
function Head({ week }: { readonly week: boolean }) {
  const tasks = useTide((state) => state.tasks)
  const today = totals(
    tasks,
    useTide((state) => state.focus),
  )
  const day = week ? weekTotals(WEEK) : today
  return (
    <header className={s.head}>
      <h1>{week ? WEEK_LABEL : `${TODAY.short} ${TODAY.day} ${TODAY.month}`}</h1>
      <dl className={s.totals}>
        <div>
          <dt>Planned</dt>
          <dd>{hoursMinutes(day.planned)}</dd>
        </div>
        <div>
          <dt>Focused</dt>
          <dd>{hoursMinutes(day.focused)}</dd>
        </div>
        <div>
          <dt>Done</dt>
          <dd>
            {day.done}/{day.count}
          </dd>
        </div>
      </dl>
    </header>
  )
}

function Ghost() {
  const placing = useTide((state) => state.placing)
  const task = useTide((state) => state.tasks.find((other) => other.id === state.placing?.id))
  useLayoutEffect(() => moveGhost())
  if (task === undefined || placing?.by !== "pointer") return null
  return (
    <div className={s.ghost} data-ghost="" aria-hidden="true">
      <Shape category={task.category} />
      <span className={s.name}>{task.title}</span>
      <span className={s.typed}>{task.minutes}m</span>
    </div>
  )
}

/** On a phone, the selected task stays in reach under the card. */
function PhoneStrip({ open }: { readonly open: () => void }) {
  const actions = useTaskActions()
  const task = useSelected()
  const placing = useTide((state) => state.placing?.by === "keys")
  const running = useTide((state) => state.timer?.taskId === state.selected && state.timer?.running)
  if (task === undefined || placing) return null
  return (
    <section className={s.phoneStrip} aria-label="Selected task">
      <p className={s.name}>{task.title}</p>
      <button type="button" className={s.black} onClick={() => actions.toggleFocus(task.id)}>
        {running === true ? "Pause" : "Start"}
      </button>
      <button type="button" className={s.white} onClick={open}>
        More
      </button>
    </section>
  )
}

const PANELS: ReadonlyArray<{ readonly id: Panel; readonly label: string }> = [
  { id: "queue", label: "Queue" },
  { id: "card", label: "Card" },
  { id: "timer", label: "Timer" },
  { id: "week", label: "Week" },
]
const isPanel = (value: string | undefined): value is Panel =>
  PANELS.some((panel) => panel.id === value)

function Page() {
  const tide = useTideStore()
  const [panel, setPanel] = useState<Panel>("card")
  const [text, setText] = useState("")
  const scrollRef = useRef<HTMLDivElement>(null)
  const cellsRef = useRef<HTMLOListElement>(null)
  const grabbedRef = useRef(0)

  const cellAt = (x: number, y: number) => {
    const box = cellsRef.current?.getBoundingClientRect()
    const area = scrollRef.current?.getBoundingClientRect()
    if (box === undefined || area === undefined) return null
    if (x < box.left || x >= box.right || y < area.top || y >= area.bottom) return null
    if (y < box.top || y >= box.bottom) return null
    const row = Math.floor(((y - box.top) / box.height) * HOURS.length)
    const column = Math.floor(((x - box.left) / box.width) * 4)
    return DAY_START + row * 60 + column * SLOT
  }
  const surface: DragSurface = {
    grip: { x: -12, y: -12 },
    scroller: () => scrollRef.current,
    onLift: () => {
      if (window.matchMedia(NARROW).matches) setPanel("card")
    },
    locate: ({ x, y, planned }: Hold) => {
      const cell = cellAt(x, y)
      return cell === null ? null : cell - (planned ? grabbedRef.current : 0)
    },
  }
  const plan = (id: string) => {
    setPanel("card")
    tide.beginPlacing(id)
  }
  const cancelled = () => {
    const { placing, tasks } = tide.get()
    const task = tasks.find((other) => other.id === placing?.id)
    if (task?.start === null && window.matchMedia(NARROW).matches) setPanel("queue")
  }
  const fill = (phrase: string) => {
    setText(phrase)
    focusCommand()
  }

  return (
    <main className={s.page} data-show={panel}>
      <div className={s.top}>
        <CommandLine
          text={text}
          setText={setText}
          show={(view) => setPanel(view === "week" ? "week" : "card")}
        />
        <ToggleGroup
          className={s.views}
          aria-label="View"
          value={[panel === "week" ? "week" : "card"]}
          onValueChange={([value]) => isPanel(value) && setPanel(value)}
        >
          <Toggle value="card">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>
        <Link href="/" prefetch={false} className={s.brand}>
          Tide
        </Link>
      </div>
      <ToggleGroup
        className={s.tabs}
        aria-label="Part of Tide"
        value={[panel]}
        onValueChange={([value]) => isPanel(value) && setPanel(value)}
      >
        {PANELS.map(({ id, label }) => (
          <Toggle key={id} value={id}>
            {label}
          </Toggle>
        ))}
      </ToggleGroup>
      <Head week={panel === "week"} />
      {panel === "week" ? (
        <Week />
      ) : (
        <div className={s.columns}>
          <Queue surface={surface} plan={plan} fill={fill} />
          <Card
            surface={surface}
            scrollRef={scrollRef}
            cellsRef={cellsRef}
            grabbedRef={grabbedRef}
            cellAt={cellAt}
            onCancel={cancelled}
          />
          <Timer plan={plan} />
        </div>
      )}
      {panel === "card" ? <PhoneStrip open={() => setPanel("timer")} /> : null}
      <Ghost />
    </main>
  )
}

/** Brief 4, Punch: the day as a punch card. */
export function PunchVision() {
  return (
    <TideShell
      className={`${s.root} ${anybody.variable} ${sofia.variable} ${courier.variable}`}
      mark={mark}
    >
      <Page />
    </TideShell>
  )
}
