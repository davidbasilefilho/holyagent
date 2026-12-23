"use client"

import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconGripVertical } from "@tabler/icons-react"
import {
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import { cx, Digits, Group } from "../../tide/bits"
import {
  CATEGORIES,
  type CategoryId,
  datePartsOf,
  lastWeek,
  type PastDay,
  SLOT,
  type Task,
  weekTotals,
} from "../../tide/data"
import { type Editor, TaskEditor, useEditor } from "../../tide/editor"
import {
  agendaOf,
  dayTotals,
  leftOf,
  type Scheduled,
  spanOf,
  timeOf,
  timerOf,
} from "../../tide/time"
import { useDrag } from "../../tide/use-drag"
import { placingSlider, type Tide, useTide, useToday } from "../../tide/use-tide"
import { COMMANDS, run } from "./command"

import s from "./punch.module.css"

type View = "day" | "week"
type Grab = ReturnType<typeof useDrag>["grab"]

const ROWS = Array.from({ length: 18 }, (_, index) => 6 + index)
const QUARTERS = [0, 15, 30, 45]

/** Hours and minutes, `1:30`. */
const hoursOf = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(Math.floor(minutes) % 60).padStart(2, "0")}`

const slotsOf = (minutes: number) => Math.ceil(minutes / SLOT)
const punchedOf = (task: Task) => Math.floor(task.focused / 60 / SLOT)

const SHAPES: Readonly<Record<CategoryId, string>> = {
  deep: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Z",
  meet: "M1 1h6v14H1ZM9 1h6v14H9Z",
  admin: "M8 1 15 15H1Z",
  health: "M5.5 1h5v4.5H15v5h-4.5V15h-5v-4.5H1v-5h4.5Z",
  home: "M8 0l8 8-8 8-8-8Z",
}

const shape = (category: CategoryId) => (
  <svg className={s.shape} viewBox="0 0 16 16" aria-hidden="true">
    <path d={SHAPES[category]} />
  </svg>
)

interface Run {
  readonly row: number
  readonly column: number
  readonly span: number
  /** How many of the task's slots come before this run. */
  readonly before: number
}

/** The runs of slots a span fills, one for each hour it touches. */
const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  const first = start / SLOT
  const last = first + slotsOf(minutes)
  for (let slot = first; slot < last;) {
    const end = Math.min(last, (Math.floor(slot / 4) + 1) * 4)
    runs.push({
      row: Math.floor(slot / 4) - 6,
      column: slot % 4,
      span: end - slot,
      before: slot - first,
    })
    slot = end
  }
  return runs
}

const placeOf = ({ row, column, span }: Run) => ({
  gridRow: row + 2,
  gridColumn: `${column + 2} / span ${span}`,
})

/** A row of slots: the focused ones are punched, the one under the punch fills in hard steps. */
function Slots({
  count,
  before = 0,
  task,
  running,
}: {
  readonly count: number
  readonly before?: number
  readonly task: Task
  readonly running: boolean
}) {
  const punched = punchedOf(task)
  return (
    <span className={s.slots} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => before + index).map((slot) => (
        <span key={slot} className={cx(s.slot, slot < punched && s.punched)}>
          {running && slot === punched && (
            <span style={{ width: `${Math.floor(((task.focused / 60) % SLOT) / 3) * 20}%` }} />
          )}
        </span>
      ))}
    </span>
  )
}

/** A task on the card: a run of slots, which goes on in the next row past the hour. */
function CardTask({
  task,
  selected,
  running,
  held,
  grab,
  onSelect,
}: {
  readonly task: Scheduled
  readonly selected: boolean
  readonly running: boolean
  readonly held: boolean
  readonly grab: Grab
  readonly onSelect: (id: string) => void
}) {
  const runs = runsOf(task.start, task.minutes)
  // The name goes on the widest run, so it is cut off as little as it can be.
  const named = runs.reduce((best, item) => (item.span > best.span ? item : best))
  return runs.map((item) => {
    const className = cx(
      s.run,
      selected && s.runSelected,
      held && s.runHeld,
      item !== runs[0] && s.runGoesOn,
      item !== runs.at(-1) && s.runContinues,
    )
    const slots = <Slots count={item.span} before={item.before} task={task} running={running} />
    return item === named ? (
      <button
        key={item.before}
        type="button"
        className={className}
        style={placeOf(item)}
        data-task={task.id}
        aria-pressed={selected}
        aria-label={`${task.title}, ${spanOf(task.start, task.minutes)}${task.done ? ", done" : ""}`}
        onClick={() => onSelect(task.id)}
        {...grab(task)}
      >
        <span className={s.runName}>
          {shape(task.category)}
          <span className={cx(s.runTitle, task.done && s.struck)}>{task.title}</span>
        </span>
        {slots}
      </button>
    ) : (
      <button
        key={item.before}
        type="button"
        className={className}
        style={placeOf(item)}
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => onSelect(task.id)}
        {...grab(task)}
      >
        <span className={s.runName} />
        {slots}
      </button>
    )
  })
}

function Card({
  tide,
  selectedId,
  grab,
  matrix,
  onSelect,
}: {
  readonly tide: Tide
  readonly selectedId: string | undefined
  readonly grab: Grab
  readonly matrix: RefObject<HTMLDivElement | null>
  readonly onSelect: (id: string) => void
}) {
  const { placing, placingTask } = tide
  const ghost = useRef<HTMLDivElement>(null)
  const keys = placing?.by === "keys"
  const start = placing?.start ?? null
  useEffect(() => {
    if (keys) ghost.current?.focus({ preventScroll: true })
  }, [keys])
  useEffect(() => {
    if (keys && start !== null) ghost.current?.scrollIntoView({ block: "nearest" })
  }, [keys, start])

  const hour = Math.floor(tide.now / 3600)
  return (
    <section className={s.cardPanel} aria-labelledby="card-title">
      <header className={s.panelHead}>
        <h2 id="card-title">Card</h2>
        {keys && placingTask !== undefined && start !== null ? (
          <Group className={s.placing} label="Move the task">
            <button type="button" onClick={() => tide.nudge(-SLOT)}>
              −15
            </button>
            <button type="button" onClick={() => tide.nudge(SLOT)}>
              +15
            </button>
            <button type="button" onClick={tide.letGo}>
              Cancel
            </button>
            <button type="button" className={s.black} onClick={tide.land}>
              Punch {timeOf(start)}
            </button>
          </Group>
        ) : (
          <span className={s.mono}>1 slot = 15 min</span>
        )}
      </header>
      <div className={s.matrix} ref={matrix}>
        <span className={s.corner} aria-hidden="true" />
        {QUARTERS.map((quarter) => (
          <span key={quarter} className={s.quarter} aria-hidden="true">
            :{String(quarter).padStart(2, "0")}
          </span>
        ))}
        {ROWS.map((row, index) => (
          <span
            key={row}
            className={cx(s.hour, row === hour && s.hourNow)}
            style={{ gridRow: index + 2, gridColumn: 1 }}
            aria-hidden="true"
          >
            {String(row).padStart(2, "0")}
          </span>
        ))}
        {ROWS.flatMap((row, index) =>
          QUARTERS.map((quarter, column) => (
            <span
              key={`${row}:${quarter}`}
              className={s.cell}
              style={{ gridRow: index + 2, gridColumn: column + 2 }}
              aria-hidden="true"
            >
              <span className={s.slot} />
            </span>
          )),
        )}
        <div className={s.contents}>
          {agendaOf(tide.tasks).map((task) => (
            <CardTask
              key={`${task.id}-${task.start}-${task.minutes}`}
              task={task}
              selected={task.id === selectedId}
              running={tide.session?.id === task.id && tide.session.running}
              held={placing?.id === task.id}
              grab={grab}
              onSelect={onSelect}
            />
          ))}
        </div>
        {hour < 24 && (
          <span
            className={s.now}
            style={{
              gridRow: hour - 6 + 2,
              gridColumn: "2 / -1",
              left: `${(Math.floor((tide.now % 3600) / 60) / 60) * 100}%`,
            }}
            aria-hidden="true"
          />
        )}
        {placingTask !== undefined &&
          start !== null &&
          runsOf(start, placingTask.minutes).map((item, index) => (
            <div
              key={index === 0 ? "first" : item.before}
              ref={index === 0 ? ghost : undefined}
              className={s.ghost}
              style={placeOf(item)}
              {...(index === 0 && keys
                ? { ...placingSlider(tide, "vertical", -60), "data-grip": "" }
                : { "aria-hidden": true })}
              {...(index === 0 ? grab({ ...placingTask, start }) : {})}
            >
              {index === 0 && timeOf(start)}
            </div>
          ))}
      </div>
    </section>
  )
}

function Queue({
  tasks,
  tide,
  selectedId,
  heldId,
  grab,
  onSelect,
  onPlace,
  onAdd,
}: {
  readonly tasks: ReadonlyArray<Task>
  readonly tide: Tide
  readonly selectedId: string | undefined
  readonly heldId: string | undefined
  readonly grab: Grab
  readonly onSelect: (id: string) => void
  readonly onPlace: (id: string) => void
  readonly onAdd: () => void
}) {
  return (
    <section className={s.queue} aria-labelledby="queue-title" data-pool="">
      <header className={s.panelHead}>
        <h2 id="queue-title">Queue</h2>
        <button type="button" className={s.headButton} onClick={onAdd}>
          Add task
        </button>
      </header>
      {tasks.length === 0 ? (
        <p className={s.empty}>Queue empty. Every task is on the card.</p>
      ) : (
        <ul>
          {tasks.map((task) => (
            <li
              key={task.id}
              className={cx(
                s.queued,
                task.id === selectedId && s.queuedSelected,
                heldId === task.id && s.runHeld,
              )}
              {...grab(task)}
            >
              <span className={s.grip} data-grip="" aria-hidden="true">
                <IconGripVertical size={20} />
              </span>
              <button
                type="button"
                className={s.queuedMain}
                data-task={task.id}
                aria-pressed={task.id === selectedId}
                onClick={() => onSelect(task.id)}
              >
                {shape(task.category)}
                <span className={cx(s.queuedTitle, task.done && s.struck)}>{task.title}</span>
                <span className={s.mono}>{hoursOf(task.minutes)}</span>
              </button>
              <button
                type="button"
                className={s.queuedPlace}
                data-no-drag=""
                aria-label={`Place ${task.title}`}
                disabled={tide.placing?.by === "keys" && tide.placing.id === task.id}
                onClick={() => onPlace(task.id)}
              >
                Place
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Timer({ task, tide }: { readonly task: Task | undefined; readonly tide: Tide }) {
  const active = task !== undefined && tide.session?.id === task.id
  const running = active && tide.session?.running === true
  const left = task === undefined ? 0 : leftOf(task)
  return (
    <section className={s.timerPanel} aria-labelledby="timer-title" data-running={running}>
      <header className={s.panelHead}>
        <h2 id="timer-title">Timer</h2>
        <Toggle
          className={s.headButton}
          pressed={tide.fast}
          onPressedChange={(pressed) => tide.setFast(pressed)}
        >
          Clock 60× faster
        </Toggle>
      </header>
      {task === undefined ? (
        <p className={s.empty}>Pick a task, or type start and its name.</p>
      ) : (
        <>
          <p className={s.timerTask}>{task.title}</p>
          <div className={s.digits} role="timer" aria-label="Time left">
            <Digits value={timerOf(left)} />
          </div>
          <Slots count={slotsOf(task.minutes)} task={task} running={running} />
          <p className={s.mono}>
            {punchedOf(task)} of {slotsOf(task.minutes)} slots punched
          </p>
          <div className={s.timerButtons}>
            {left === 0 ? (
              <>
                <button
                  type="button"
                  className={s.black}
                  onClick={() => tide.complete(task.id, !task.done)}
                >
                  {task.done ? "Reopen" : "Mark done"}
                </button>
                <button type="button" onClick={() => tide.extend(task.id)}>
                  Add 15 min
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={s.black}
                  onClick={() => (running ? tide.pause() : tide.start(task.id))}
                >
                  {running ? "Pause" : active ? "Resume" : "Start"}
                </button>
                <button type="button" disabled={!active} onClick={tide.stop}>
                  Stop
                </button>
              </>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function Selected({
  task,
  tide,
  editor,
  onPlace,
}: {
  readonly task: Task | undefined
  readonly tide: Tide
  readonly editor: Editor
  readonly onPlace: (id: string) => void
}) {
  return (
    <section className={s.selected} aria-labelledby="selected-title">
      <header className={s.panelHead}>
        <h2 id="selected-title">Task</h2>
        {task !== undefined && (
          <span className={s.mono}>
            {task.start === null ? "in the queue" : spanOf(task.start, task.minutes)}
          </span>
        )}
      </header>
      {task === undefined ? (
        <p className={s.empty}>Pick a task on the card or in the queue.</p>
      ) : (
        <>
          <p className={s.selectedTitle}>{task.title}</p>
          <p className={s.selectedKind}>
            {shape(task.category)} {CATEGORIES[task.category]}
            <span className={s.mono}>{hoursOf(task.minutes)}</span>
          </p>
          <Group className={s.actions} label={`Change ${task.title}`}>
            {tide.session !== null && tide.session.id !== task.id && (
              <button type="button" onClick={() => tide.start(task.id)}>
                Focus
              </button>
            )}
            <button type="button" onClick={() => tide.complete(task.id, !task.done)}>
              {task.done ? "Reopen" : "Done"}
            </button>
            <button type="button" onClick={() => onPlace(task.id)}>
              {task.start === null ? "Place" : "Move"}
            </button>
            <button type="button" onClick={() => editor.show(task)}>
              Edit
            </button>
            {task.start !== null && (
              <button type="button" onClick={() => tide.shelve(task.id)}>
                To queue
              </button>
            )}
            <button type="button" onClick={() => tide.remove(task.id)}>
              Remove
            </button>
          </Group>
        </>
      )}
    </section>
  )
}

/** A day of last week as a small card: planned slots in yellow, focused ones punched. */
function SmallCard({ day }: { readonly day: PastDay }) {
  return (
    <svg className={s.smallCard} viewBox="0 0 80 108" preserveAspectRatio="none" aria-hidden="true">
      {ROWS.flatMap((row, index) =>
        QUARTERS.map((quarter, column) => (
          <rect
            key={`${row}:${quarter}`}
            className={s.smallSlot}
            x={column * 20 + 6}
            y={index * 6 + 2}
            width="8"
            height="2"
          />
        )),
      )}
      {day.tasks.flatMap((task) => {
        const holes = Math.round(task.focused / SLOT)
        return runsOf(task.start, task.minutes).flatMap((item) =>
          Array.from({ length: item.span }, (_, index) => {
            const punched = item.before + index < holes
            const x = (item.column + index) * 20
            const y = item.row * 6
            return (
              <g key={`${task.title}-${item.before + index}`}>
                <rect className={s.smallPlan} x={x} y={y} width="20" height="6" />
                {punched && (
                  <rect className={s.smallHole} x={x + 3} y={y + 1} width="14" height="4" />
                )}
              </g>
            )
          }),
        )
      })}
    </svg>
  )
}

const holesOf = (day: PastDay) =>
  day.tasks.reduce((total, task) => total + Math.round(task.focused / SLOT), 0)

function Week({ today }: { readonly today: string }) {
  const days = lastWeek(today)
  const totals = weekTotals(days)
  const fullest = days.reduce((best, day) => (holesOf(day) > holesOf(best) ? day : best))
  return (
    <>
      <section className={s.weekCards} aria-labelledby="cards-title">
        <header className={s.panelHead}>
          <h2 id="cards-title">Last week</h2>
          <span className={cx(s.mono, s.weekKey)}>
            <span className={s.keyHole} /> focused <span className={s.keyPlan} /> planned
          </span>
        </header>
        <ul>
          {days.map((day) => (
            <li key={day.date.weekday}>
              <h3>
                {day.date.weekday.slice(0, 3)} {day.date.day}
              </h3>
              <SmallCard day={day} />
              <p className={s.mono}>{holesOf(day)} holes</p>
            </li>
          ))}
          <li className={s.weekSum}>
            <p className={s.weekFigure}>{Math.round((totals.focused / totals.planned) * 100)}%</p>
            <p>of the planned time was focused. {fullest.date.weekday} has the most holes.</p>
          </li>
        </ul>
      </section>
      <section className={s.weekTable} aria-labelledby="figures-title">
        <header className={s.panelHead}>
          <h2 id="figures-title">Figures</h2>
          <span className={s.mono}>hours</span>
        </header>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Planned</th>
              <th scope="col">Focused</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date.weekday}>
                <th scope="row">{day.date.weekday}</th>
                <td>{hoursOf(day.planned)}</td>
                <td>{hoursOf(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{hoursOf(totals.planned)}</td>
              <td>{hoursOf(totals.focused)}</td>
              <td>
                {totals.done}/{totals.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <h3 className={s.kindsTitle}>Focused, by kind</h3>
        <ul className={s.kinds}>
          {totals.categories.map(({ id, focused }) => (
            <li key={id}>
              {shape(id)} {CATEGORIES[id]} <span className={s.mono}>{hoursOf(focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

export function Punch({ builtOn }: { readonly builtOn: string }) {
  const tide = useTide({ pool: "the queue" })
  const today = useToday(builtOn)
  const date = datePartsOf(today)
  const editor = useEditor()
  const root = useRef<HTMLDivElement>(null)
  const matrix = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLInputElement>(null)
  const [view, setView] = useState<View>("day")
  const [selectedId, setSelectedId] = useState<string | undefined>("t4")
  const [phrase, setPhrase] = useState("")
  const [history, setHistory] = useState<ReadonlyArray<string>>([])
  const [recalled, setRecalled] = useState(0)

  const { tasks, placing, placingTask, notice } = tide
  const selected = tasks.find(({ id }) => id === selectedId)
  const totals = dayTotals(tasks)

  const drag = useDrag({
    tide,
    scrollsPage: true,
    hold: { x: 16, y: -14 },
    settle: { duration: 120, easing: "steps(3, end)" },
    locate: (x, y) => {
      const box = matrix.current?.getBoundingClientRect()
      const cell = matrix.current?.querySelector(`.${s.cell}`)?.getBoundingClientRect()
      if (box === undefined || cell === undefined) return null
      if (x < box.left - 20 || x > box.right + 20 || y < box.top || y > box.bottom + 20) return null
      const row = Math.max(0, Math.min(17, Math.floor((y - cell.top) / cell.height)))
      const column = Math.max(0, Math.min(3, Math.floor((x - cell.left) / cell.width)))
      return (6 + row) * 60 + column * SLOT
    },
    onDrop: (task) => setSelectedId(task.id),
  })

  // A slash puts the cursor on the command line from anywhere outside of a field.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const { target } = event
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return
      if (target instanceof HTMLInputElement) return
      if (target instanceof Element && target.closest("[data-editor]") !== null) return
      event.preventDefault()
      line.current?.focus()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (phrase.trim() === "") return
    run(phrase, { tide, selected, select: setSelectedId, show: setView })
    setHistory([phrase, ...history].slice(0, 20))
    setRecalled(0)
    setPhrase("")
    line.current?.focus()
  }

  const recall = (event: KeyboardEvent) => {
    const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = Math.max(0, Math.min(history.length, recalled + step))
    setRecalled(next)
    setPhrase(history[next - 1] ?? "")
  }

  const place = (id: string) => {
    setSelectedId(id)
    tide.pickUp(id, "keys")
  }

  return (
    <div ref={root} className={s.root}>
      <main className={s.page} data-view={view}>
        <form className={s.command} onSubmit={submit}>
          <label htmlFor="command-line" className={s.prompt}>
            Command
          </label>
          <input
            id="command-line"
            ref={line}
            value={phrase}
            onChange={(event) => setPhrase(event.target.value)}
            onKeyDown={recall}
            placeholder="add Call Ana 30m at 16:00"
            aria-describedby="command-hint"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <span id="command-hint" className={s.hint}>
            press / to type
          </span>
          <button type="submit">Run</button>
        </form>

        <div className={s.answer} data-problem={notice?.problem ?? false}>
          <output>{notice?.text}</output>
          {notice?.removed !== undefined && (
            <button type="button" data-undo="" onClick={tide.restore}>
              Undo
            </button>
          )}
          {notice === null && <p>{timeOf(tide.now / 60)}, ready.</p>}
        </div>

        <h1 className={s.date}>
          <span>{date.weekday.slice(0, 3)}</span> <span>{date.day}</span>{" "}
          <span className={s.month}>{date.month.slice(0, 3)}</span>
        </h1>

        <ToggleGroup
          className={s.views}
          aria-label="View"
          value={[view]}
          onValueChange={(value) => {
            const next = value[0]
            if (next === "day" || next === "week") setView(next)
          }}
        >
          <Toggle value="day">Day</Toggle>
          <Toggle value="week">Week</Toggle>
        </ToggleGroup>

        <dl className={s.totals}>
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
              {totals.done}/{totals.tasks}
            </dd>
          </div>
        </dl>

        {view === "week" ? (
          <Week today={today} />
        ) : (
          <>
            <div className={s.left}>
              <Queue
                tasks={tasks.filter(({ start }) => start === null)}
                tide={tide}
                selectedId={selectedId}
                heldId={drag.held?.id}
                grab={drag.grab}
                onSelect={setSelectedId}
                onPlace={place}
                onAdd={() => editor.show()}
              />
            </div>
            <Card
              tide={tide}
              selectedId={selectedId}
              grab={drag.grab}
              matrix={matrix}
              onSelect={setSelectedId}
            />
            <div className={s.right}>
              <Timer task={tide.sessionTask ?? selected} tide={tide} />
              <Selected task={selected} tide={tide} editor={editor} onPlace={place} />
            </div>
            <section className={s.commands} aria-labelledby="commands-title">
              <header className={s.panelHead}>
                <h2 id="commands-title">Commands</h2>
              </header>
              <ul>
                {COMMANDS.map(({ example, does }) => (
                  <li key={example}>
                    <button
                      type="button"
                      onClick={() => {
                        setPhrase(example)
                        line.current?.focus()
                      }}
                    >
                      <span className={s.mono}>{example}</span>
                      <span>{does}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>

      {drag.held !== null && placingTask !== undefined && (
        <div ref={drag.copy} className={s.copy} aria-hidden="true">
          {shape(placingTask.category)} {placingTask.title}
          {placing?.start != null && <span className={s.mono}>{timeOf(placing.start)}</span>}
        </div>
      )}

      <TaskEditor
        tide={tide}
        editor={editor}
        container={root}
        className={s.editor}
        backdropClassName={s.backdrop}
        popupClassName={s.selectLayer}
        mark={shape}
        unscheduled="In the queue"
      />
    </div>
  )
}
