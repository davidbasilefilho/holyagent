"use client"

import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { IconCornerDownLeft, IconPlus } from "@tabler/icons-react"
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"

import { FastClock, type FormTarget, PlacingBar, TaskForm } from "../../lib/parts"
import {
  byStart,
  type CategoryId,
  categoryName,
  clockTime,
  countdown,
  cx,
  DAY_MINUTES,
  DAY_START,
  isScheduled,
  lengthText,
  type ScheduledTask,
  secondsLeft,
  SLOT,
  spanText,
  summarize,
  type Task,
  TODAY,
  WEEK_LABEL,
  weekOf,
} from "../../lib/tide"
import { focusTask, near, type Planner, prefersStill, usePlanner } from "../../lib/use-planner"
import { focusControl, type Tide, useTide } from "../../lib/use-tide"
import { COMMANDS, runCommand } from "./command"

import styles from "./punch.module.css"

type View = "day" | "week"

const COLUMNS = 4
const ROWS = DAY_MINUTES / 60
const ROW_HOURS = Array.from({ length: ROWS }, (_, row) => DAY_START / 60 + row)

const SHAPES: Record<CategoryId, string> = {
  deep: "M1 1H13V13H1Z",
  admin: "M7 0.5L14 13.5H0Z",
  people: "M7 0.5A6.5 6.5 0 1 1 7 13.5A6.5 6.5 0 1 1 7 0.5Z",
  health: "M4.8 0.5H9.2V4.8H13.5V9.2H9.2V13.5H4.8V9.2H0.5V4.8H4.8Z",
  home: "M7 0L14 7L7 14L0 7Z",
}

/** Categories are told apart by shape, never by colour. */
function Shape({ category }: { readonly category: CategoryId }) {
  return (
    <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" className={styles["shape"]}>
      <path d={SHAPES[category]} fill="currentColor" />
    </svg>
  )
}

interface Segment {
  readonly row: number
  readonly column: number
  readonly span: number
  /** The index of its first slot within the task. */
  readonly first: number
}

/** A task's run of slots, cut where it wraps to the next hour's row. */
const segmentsOf = (start: number, minutes: number): ReadonlyArray<Segment> => {
  const segments: Array<Segment> = []
  const from = (start - DAY_START) / SLOT
  const count = minutes / SLOT
  for (let first = 0; first < count;) {
    const column = (from + first) % COLUMNS
    const span = Math.min(COLUMNS - column, count - first)
    segments.push({ row: Math.floor((from + first) / COLUMNS), column, span, first })
    first += span
  }
  return segments
}

/** How much of slot `index` is punched, 0 to 1, in whole minutes: the punch ticks, never glides. */
const punched = (task: Task, index: number) =>
  Math.min(1, Math.max(0, Math.floor(task.focused / 60 + 1e-6 - index * SLOT) / SLOT))

function Holes({
  task,
  first,
  span,
}: {
  readonly task: Task
  readonly first: number
  readonly span: number
}) {
  return (
    <span className={styles["holes"]} aria-hidden="true">
      {Array.from({ length: span }, (_, offset) => {
        const share = punched(task, first + offset)
        return (
          <span key={offset} className={cx(styles["hole"], share === 1 && styles["isPunched"])}>
            {share > 0 && share < 1 && <span style={{ width: `${share * 100}%` }} />}
          </span>
        )
      })}
    </span>
  )
}

export function Punch({ fonts }: { readonly fonts: string }) {
  const tide = useTide()
  const [view, setView] = useState<View>("day")
  const [form, setForm] = useState<FormTarget>(null)
  const queue = useRef<HTMLElement>(null)
  const cells = useRef<HTMLDivElement>(null)
  const undo = useRef<HTMLButtonElement>(null)
  const rootClass = cx(fonts, styles["tokens"])

  const cellAt = (x: number, y: number) => {
    if (cells.current === null || !near(cells.current, x, y, 20)) return null
    const box = cells.current.getBoundingClientRect()
    const clamp = (value: number, most: number) => Math.min(most, Math.max(0, Math.floor(value)))
    const column = clamp(((x - box.left) / box.width) * COLUMNS, COLUMNS - 1)
    const row = clamp(((y - box.top) / box.height) * ROWS, ROWS - 1)
    return DAY_START + (row * COLUMNS + column) * SLOT
  }

  const planner = usePlanner(tide, {
    list: queue,
    landing: { duration: 130, easing: "steps(3, end)" },
    grabOffset: (event, task) =>
      (cellAt(event.clientX, event.clientY) ?? task.start ?? 0) - (task.start ?? 0),
    locate: ({ x, y, grabbed }) => {
      const cell = cellAt(x, y)
      return cell === null ? null : cell - grabbed
    },
  })

  const show = (next: View) => setView(next)
  const remove = (task: Task) => {
    tide.remove(task.id)
    requestAnimationFrame(() => undo.current?.focus())
  }

  const today = summarize(tide.tasks.filter(isScheduled))
  const { ghost } = planner
  const ghostTask = tide.tasks.find((task) => task.id === ghost?.id)

  return (
    <div className={cx(rootClass, styles["root"])}>
      <header className={styles["top"]}>
        <fieldset className={styles["views"]} aria-label="View">
          <button type="button" aria-pressed={view === "day"} onClick={() => show("day")}>
            Day
          </button>
          <button type="button" aria-pressed={view === "week"} onClick={() => show("week")}>
            Week
          </button>
        </fieldset>
        <CommandLine tide={tide} show={show} undo={undo} />
      </header>

      <main className={styles["main"]}>
        <div className={styles["banner"]}>
          <h1>
            {view === "day" ? (
              <>
                {TODAY.weekday.slice(0, 3)} {TODAY.date} {TODAY.month.slice(0, 3)}
              </>
            ) : (
              "3 to 9 Oct"
            )}
          </h1>
          <Totals
            summary={
              view === "day" ? today : summarize(weekOf(tide.tasks).flatMap((day) => day.tasks))
            }
          />
        </div>

        {view === "day" ? (
          <div className={styles["day"]}>
            <div className={styles["left"]}>
              <Queue
                tide={tide}
                planner={planner}
                queue={queue}
                add={() => setForm({ task: null })}
              />
              <section className={styles["commands"]} aria-labelledby="punch-commands">
                <h2 id="punch-commands">Commands</h2>
                <dl>
                  {COMMANDS.map((command) => (
                    <div key={command.phrase}>
                      <dt>{command.phrase}</dt>
                      <dd>{command.does}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            </div>
            <Card tide={tide} planner={planner} cells={cells} cellAt={cellAt} />
            <Machine
              tide={tide}
              planner={planner}
              edit={(task) => setForm({ task })}
              remove={remove}
            />
          </div>
        ) : (
          <Week tide={tide} />
        )}
      </main>

      {ghost !== null && ghostTask !== undefined && (
        <div
          ref={planner.ghostRef}
          className={styles["ghost"]}
          aria-hidden="true"
          style={{
            width: Math.min(ghost.width, 240),
            transform: `translate3d(${ghost.left}px, ${ghost.top}px, 0)`,
          }}
        >
          <Shape category={ghostTask.category} />
          <span>{ghostTask.title}</span>
        </div>
      )}
      <TaskForm
        tide={tide}
        target={form}
        onClose={() => setForm(null)}
        styles={styles}
        rootClass={rootClass}
        waiting="Leave in the queue"
        categoryIcon={(category) => <Shape category={category} />}
        length={(minutes, onChange, labelId) => (
          <RadioGroup
            className={styles["lengths"]}
            aria-labelledby={labelId}
            value={minutes}
            onValueChange={(value: number) => onChange(value)}
          >
            {Array.from({ length: 12 }, (_, index) => (index + 1) * SLOT).map((option) => (
              <Radio.Root
                key={option}
                value={option}
                aria-label={lengthText(option)}
                className={cx(styles["lengthSlot"], option <= minutes && styles["isFilled"])}
              />
            ))}
          </RadioGroup>
        )}
      />
    </div>
  )
}

function CommandLine({
  tide,
  show,
  undo,
}: {
  readonly tide: Tide
  readonly show: (view: View) => void
  readonly undo: RefObject<HTMLButtonElement | null>
}) {
  const [phrase, setPhrase] = useState("")
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)
  const { notice } = tide

  const recall = (steps: number) => {
    const next = Math.min(past.length, Math.max(0, back + steps))
    setBack(next)
    setPhrase(next === 0 ? "" : (past[past.length - next] ?? ""))
  }

  return (
    <form
      className={styles["command"]}
      onSubmit={(event) => {
        event.preventDefault()
        if (!runCommand(phrase, tide, show)) return
        setPast([...past, phrase])
        setBack(0)
        setPhrase("")
      }}
    >
      <div className={styles["prompt"]}>
        <label htmlFor="punch-command">Command</label>
        <input
          id="punch-command"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="add Call the bank 30m at 16:00"
          value={phrase}
          onChange={(event) => setPhrase(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
            event.preventDefault()
            recall(event.key === "ArrowUp" ? 1 : -1)
          }}
        />
        <button type="submit">
          <IconCornerDownLeft size={20} stroke={2.5} aria-hidden="true" />
          Run
        </button>
      </div>
      <div className={styles["reply"]}>
        <output>{notice?.text ?? "Ready. Type a phrase or point at the card."}</output>
        {notice !== null && notice.undo !== null && (
          <button
            ref={undo}
            type="button"
            onClick={() => {
              if (notice.undo === null) return
              tide.restore(notice.undo)
              focusTask(notice.undo.id)
            }}
          >
            Undo
          </button>
        )}
      </div>
    </form>
  )
}

function Totals({ summary }: { readonly summary: ReturnType<typeof summarize> }) {
  return (
    <dl className={styles["totals"]}>
      <div>
        <dt>Planned</dt>
        <dd>{lengthText(summary.planned)}</dd>
      </div>
      <div>
        <dt>Focused</dt>
        <dd>{lengthText(summary.focused)}</dd>
      </div>
      <div>
        <dt>Done</dt>
        <dd>
          {summary.done} of {summary.total}
        </dd>
      </div>
    </dl>
  )
}

function Queue({
  tide,
  planner,
  queue,
  add,
}: {
  readonly tide: Tide
  readonly planner: Planner
  readonly queue: RefObject<HTMLElement | null>
  readonly add: () => void
}) {
  const waiting = tide.tasks.filter((task) => task.start === null)
  return (
    <section ref={queue} className={styles["queue"]} aria-labelledby="punch-queue">
      <h2 id="punch-queue">Queue</h2>
      <ul>
        {waiting.map((task) => (
          <li
            key={task.id}
            data-landing={task.id}
            className={cx(planner.preview?.id === task.id && styles["isMoving"])}
          >
            <button
              type="button"
              className={cx(styles["queued"], task.done && styles["isDone"])}
              data-task-button={task.id}
              aria-pressed={tide.selected?.id === task.id}
              onPointerDown={(event) => planner.grab(event, task, "list")}
              onClick={() => tide.select(task.id)}
            >
              <Shape category={task.category} />
              <span className={styles["taskName"]}>{task.title}</span>
              <span className={styles["count"]}>
                {task.minutes / SLOT}
                <span className="sr-only">
                  {" "}
                  slots, {lengthText(task.minutes)}, {categoryName(task.category)}
                  {task.done && ", done"}
                </span>
              </span>
            </button>
            {!task.done && (
              <button
                type="button"
                className={styles["placeIt"]}
                aria-label={`Place ${task.title}`}
                onClick={() => planner.place(task)}
              >
                Place
              </button>
            )}
          </li>
        ))}
      </ul>
      {waiting.length === 0 && (
        <p className={styles["note"]}>
          The queue is empty. Drag a run of slots here to unpunch it.
        </p>
      )}
      <button type="button" className={styles["wide"]} onClick={add}>
        <IconPlus size={18} stroke={3} aria-hidden="true" />
        Add a task
      </button>
    </section>
  )
}

function Run({
  task,
  tide,
  planner,
}: {
  readonly task: ScheduledTask
  readonly tide: Tide
  readonly planner: Planner
}) {
  const segments = segmentsOf(task.start, task.minutes)
  const main = segments.reduce((best, segment) => (segment.span > best.span ? segment : best))
  const chosen = tide.selected?.id === task.id
  const running = tide.timer?.taskId === task.id && tide.timer.running
  const classes = (segment: Segment) =>
    cx(
      styles["segment"],
      chosen && styles["isChosen"],
      running && styles["isRunning"],
      task.done && styles["isDone"],
      planner.preview?.id === task.id && styles["isMoving"],
      segment.first === 0 && styles["isFirst"],
      segment.first + segment.span === task.minutes / SLOT && styles["isLast"],
    )
  const place = (segment: Segment): CSSProperties => ({
    gridRow: segment.row + 1,
    gridColumn: `${segment.column + 1} / span ${segment.span}`,
    animationDelay: `${segment.first * 25}ms`,
  })
  return (
    <li>
      {segments.map((segment) =>
        segment === main ? (
          <button
            key={segment.first}
            type="button"
            className={classes(segment)}
            style={place(segment)}
            data-landing={task.id}
            data-task-button={task.id}
            aria-pressed={chosen}
            onPointerDown={(event) => planner.grab(event, task, "timeline")}
            onClick={() => planner.placing === null && tide.select(task.id)}
          >
            <span className={styles["label"]}>
              <Shape category={task.category} />
              <span className={styles["taskName"]}>{task.title}</span>
              <span className="sr-only">
                , {spanText(task.start, task.minutes)}, {categoryName(task.category)}
                {task.done && ", done"}
              </span>
            </span>
            <Holes task={task} first={segment.first} span={segment.span} />
          </button>
        ) : (
          <span
            key={segment.first}
            className={classes(segment)}
            style={place(segment)}
            onPointerDown={(event) => planner.grab(event, task, "timeline")}
            onPointerUp={() =>
              planner.placing === null && planner.ghost === null && tide.select(task.id)
            }
          >
            <Holes task={task} first={segment.first} span={segment.span} />
          </span>
        ),
      )}
    </li>
  )
}

function Card({
  tide,
  planner,
  cells,
  cellAt,
}: {
  readonly tide: Tide
  readonly planner: Planner
  readonly cells: RefObject<HTMLDivElement | null>
  readonly cellAt: (x: number, y: number) => number | null
}) {
  const slot = useRef<HTMLSpanElement>(null)
  const { preview, placing } = planner
  const previewTask = tide.tasks.find((task) => task.id === preview?.id)
  const scheduled = byStart(tide.tasks.filter(isScheduled))
  const nowRow = Math.min(ROWS - 1, Math.floor((tide.now - DAY_START) / 60))
  const nowColumn = Math.floor((tide.now % 60) / SLOT)

  const placingStart = placing?.start
  useEffect(() => {
    if (placingStart !== undefined)
      slot.current?.scrollIntoView({
        block: "nearest",
        behavior: prefersStill() ? "instant" : "auto",
      })
  }, [placingStart])

  return (
    <section className={styles["card"]} aria-labelledby="punch-card">
      <div className={styles["cardHead"]}>
        <h2 id="punch-card">Card</h2>
        <p>
          One slot is 15 minutes. It is <strong>{clockTime(tide.now)}</strong>.
        </p>
      </div>
      <div className={styles["matrix"]}>
        <div className={styles["quarters"]} aria-hidden="true">
          {[":00", ":15", ":30", ":45"].map((quarter, column) => (
            <span key={quarter} className={cx(column === nowColumn && styles["isNow"])}>
              {quarter}
            </span>
          ))}
        </div>
        <div className={styles["hours"]} aria-hidden="true">
          {ROW_HOURS.map((hour, row) => (
            <span key={hour} className={cx(row === nowRow && styles["isNow"])}>
              {String(hour).padStart(2, "0")}
            </span>
          ))}
        </div>
        <div
          ref={cells}
          className={styles["cells"]}
          onPointerUp={(event) => {
            const cell = cellAt(event.clientX, event.clientY)
            if (placing !== null && cell !== null) planner.pointAt(cell)
          }}
        >
          <div className={styles["blank"]} aria-hidden="true">
            {Array.from({ length: ROWS * COLUMNS }, (_, index) => (
              <span key={index} />
            ))}
          </div>
          <ol aria-label="Scheduled tasks">
            {scheduled.map((task) => (
              <Run key={`${task.id}-${task.start}`} task={task} tide={tide} planner={planner} />
            ))}
          </ol>
          {preview !== null &&
            preview.start !== null &&
            previewTask !== undefined &&
            segmentsOf(preview.start, previewTask.minutes).map((segment) => (
              <span
                key={segment.first}
                ref={segment.first === 0 ? slot : undefined}
                className={styles["target"]}
                aria-hidden="true"
                style={{
                  gridRow: segment.row + 1,
                  gridColumn: `${segment.column + 1} / span ${segment.span}`,
                }}
              >
                {segment.first === 0 && clockTime(preview.start ?? 0)}
              </span>
            ))}
        </div>
      </div>
      <PlacingBar
        planner={planner}
        styles={styles}
        words={{ earlier: "Earlier", later: "Later", confirm: "Punch in" }}
      />
    </section>
  )
}

function Machine({
  tide,
  planner,
  edit,
  remove,
}: {
  readonly tide: Tide
  readonly planner: Planner
  readonly edit: (task: Task) => void
  readonly remove: (task: Task) => void
}) {
  const task = tide.focusTask
  const control = focusControl(tide, task)
  const { selected } = tide
  const [minutes = "00", seconds = "00"] = countdown(task === null ? 0 : secondsLeft(task)).split(
    ":",
  )
  const slots = task === null ? 0 : task.minutes / SLOT
  const holes = task === null ? 0 : Math.floor(task.focused / 60 / SLOT + 1e-6)
  return (
    <div className={styles["right"]}>
      <section
        className={cx(styles["timer"], control.running && styles["isRunning"])}
        aria-labelledby="punch-timer"
      >
        <h2 id="punch-timer">Timer</h2>
        <p className={styles["timerName"]}>{task?.title ?? "No task selected"}</p>
        <p
          role="timer"
          className={styles["numerals"]}
          style={{ "--chars": Math.max(2, minutes.length) } as CSSProperties}
        >
          <span className="sr-only">
            {minutes}:{seconds}
          </span>
          <span aria-hidden="true">{minutes}</span>
          <span aria-hidden="true">{seconds}</span>
        </p>
        {task !== null && (
          <>
            <div className={styles["strip"]}>
              <Holes task={task} first={0} span={slots} />
            </div>
            <p className={styles["note"]}>
              {holes} of {slots} slots punched
            </p>
          </>
        )}
        <div className={styles["controls"]}>
          <button
            type="button"
            className={styles["primary"]}
            aria-disabled={task === null}
            onClick={control.press}
          >
            {control.label}
          </button>
          <button
            type="button"
            className={styles["wide"]}
            aria-disabled={!control.active}
            onClick={() => control.active && tide.stop()}
          >
            Stop
          </button>
        </div>
        <FastClock tide={tide} styles={styles} />
      </section>
      <section className={styles["selected"]} aria-labelledby="punch-selected">
        <h2 id="punch-selected">Selected</h2>
        {selected === null ? (
          <p className={styles["note"]}>Pick a task in the queue or on the card.</p>
        ) : (
          <>
            <p className={styles["selectedName"]}>{selected.title}</p>
            <p className={styles["note"]}>
              <Shape category={selected.category} /> {categoryName(selected.category)}
              <br />
              {selected.start === null
                ? `In the queue, ${lengthText(selected.minutes)}`
                : `${spanText(selected.start, selected.minutes)}, ${lengthText(selected.minutes)}`}
            </p>
            <div className={styles["actions"]}>
              {tide.timer !== null && tide.timer.taskId !== selected.id && !selected.done && (
                <button type="button" onClick={() => tide.start(selected.id)}>
                  Switch timer here
                </button>
              )}
              <button type="button" onClick={() => tide.toggleDone(selected.id)}>
                {selected.done ? "Reopen" : "Done"}
              </button>
              <button type="button" onClick={() => planner.place(selected)}>
                {selected.start === null ? "Place" : "Move"}
              </button>
              {selected.start !== null && (
                <button type="button" onClick={() => tide.unschedule(selected.id)}>
                  To queue
                </button>
              )}
              <button type="button" onClick={() => edit(selected)}>
                Edit
              </button>
              <button type="button" onClick={() => remove(selected)}>
                Remove
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}

/** A day's card at a small size: its planned slots in yellow, with holes where focus was spent. */
function SmallCard({ tasks }: { readonly tasks: ReadonlyArray<Task> }) {
  const slots = new Map<number, number>()
  for (const task of tasks.filter(isScheduled))
    for (let index = 0; index < task.minutes / SLOT; index += 1)
      slots.set((task.start - DAY_START) / SLOT + index, punched(task, index))
  return (
    <svg viewBox="0 0 88 137" aria-hidden="true" className={styles["smallCard"]}>
      {Array.from({ length: ROWS * COLUMNS }, (_, index) => {
        const x = 2 + (index % COLUMNS) * 21
        const y = 1 + Math.floor(index / COLUMNS) * 7.5
        const share = slots.get(index)
        return (
          <g key={index}>
            {share !== undefined && <rect x={x} y={y} width="21" height="7.5" fill="#ffe500" />}
            <rect
              x={x + 3}
              y={y + 1.75}
              width="15"
              height="4"
              fill={share !== undefined && share >= 0.5 ? "#000" : "none"}
              stroke={share === undefined ? "#b4b4b4" : "#000"}
              strokeWidth={share === undefined ? 0.7 : 1}
            />
          </g>
        )
      })}
    </svg>
  )
}

function Week({ tide }: { readonly tide: Tide }) {
  const days = weekOf(tide.tasks).map((day) => ({ ...day, ...summarize(day.tasks) }))
  const all = summarize(days.flatMap((day) => day.tasks))
  const holesOf = (tasks: ReadonlyArray<Task>) =>
    tasks.reduce((sum, task) => sum + Math.floor(task.focused / 60 / SLOT + 1e-6), 0)
  const most = Math.max(...days.map((day) => holesOf(day.tasks)))
  return (
    <div className={styles["week"]}>
      <section className={styles["pile"]} aria-labelledby="punch-pile">
        <h2 id="punch-pile">Cards</h2>
        <ol>
          {days.map((day, index) => {
            const holes = holesOf(day.tasks)
            return (
              <li key={day.id} style={{ animationDelay: `${index * 60}ms` }}>
                <p className={styles["pileDay"]}>
                  {day.weekday.slice(0, 3)} {day.date}
                </p>
                <SmallCard tasks={day.tasks} />
                <p className={styles["pileHoles"]}>
                  <strong>{holes}</strong> holes{holes === most && ", the most"}
                </p>
              </li>
            )
          })}
        </ol>
      </section>
      <section className={styles["figures"]} aria-labelledby="punch-figures">
        <h2 id="punch-figures">Figures</h2>
        <table>
          <caption className="sr-only">
            Planned, focused and done for each day, {WEEK_LABEL}
          </caption>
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
            {days.map((day) => (
              <tr key={day.id}>
                <th scope="row">{day.weekday}</th>
                <td>{lengthText(day.planned)}</td>
                <td>{lengthText(day.focused)}</td>
                <td>{Math.round(day.share * 100)}%</td>
                <td>
                  {day.done}/{day.total}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{lengthText(all.planned)}</td>
              <td>{lengthText(all.focused)}</td>
              <td>{Math.round(all.share * 100)}%</td>
              <td>
                {all.done}/{all.total}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
    </div>
  )
}
