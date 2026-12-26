"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Tabs } from "@base-ui/react/tabs"
import {
  IconArrowBigLeftFilled,
  IconArrowBigRightFilled,
  IconCheck,
  IconPlus,
  IconSquarePlus,
} from "@tabler/icons-react"
import { type FormEvent, type RefObject, useEffect, useRef, useState } from "react"

import {
  type Category,
  CATEGORY_NAME,
  type PastDay,
  pastWeek,
  type Task,
  weekTotals,
} from "../../tide/data"
import { focusIn, focusTask, type PlacingApi, usePlacing } from "../../tide/placing"
import { IconButton, PlacingBar, Sr, useRoot } from "../../tide/stage"
import { dayTotals, remaining, type Tide, useTide } from "../../tide/store"
import {
  type Editor,
  type LengthInput,
  LONGEST,
  TaskDialog,
  useEditor,
} from "../../tide/task-dialog"
import {
  clock,
  countdown,
  DAY_END,
  dayAndMonthShort,
  length,
  monthAndYear,
  span,
  STEP,
  weekday,
  weekdayShort,
} from "../../tide/time"
import { useMedia } from "../../tide/use-media"
import { complete, EXAMPLES, type Reply, run } from "./command"

const COLUMNS = 60 / STEP

/** Categories told apart by shape: no colour says anything but "punched". */
const SHAPE: Readonly<Record<Category, string>> = {
  work: "M1 1H13V13H1Z",
  study: "M7 0L14 13H0Z",
  health: "M7 0A7 7 0 1 1 7 14A7 7 0 1 1 7 0Z",
  home: "M7 0L14 7L7 14L0 7Z",
  people: "M5 0H9V5H14V9H9V14H5V9H0V5H5Z",
}

const Shape = ({ category }: { readonly category: Category }) => (
  <svg className="shape" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
    <path d={SHAPE[category]} fill="currentColor" />
  </svg>
)

const slotsOf = (minutes: number) => Math.round(minutes / STEP)
const punchedOf = (task: Task) => Math.floor(task.focused / 60 / STEP)

interface Run {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** How many slots of the task come before this run. */
  readonly before: number
}

/** The runs of slots a stretch of the day takes, one for each hour it touches. */
const runsOf = (start: number, minutes: number, dayStart: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  const first = (start - dayStart) / STEP
  const total = slotsOf(minutes)
  for (let before = 0; before < total;) {
    const slot = first + before
    const column = slot % COLUMNS
    const slots = Math.min(COLUMNS - column, total - before)
    runs.push({ row: Math.floor(slot / COLUMNS), column, slots, before })
    before += slots
  }
  return runs
}

const placeOf = ({ row, column, slots }: Run) => ({
  gridRow: row + 1,
  gridColumn: `${column + 2} / span ${slots}`,
})

/** The slot of the card under a point, counted from its first one, or null when none is. */
const slotUnder = (matrix: Element | null, x: number, y: number) => {
  const hours = matrix?.firstElementChild?.getBoundingClientRect()
  if (!matrix || !hours || hours.height === 0) return null
  const box = matrix.getBoundingClientRect()
  const rows = Math.round(box.height / hours.height)
  const column = Math.floor((x - hours.right) / ((box.right - hours.right) / COLUMNS))
  const row = Math.floor((y - box.top) / (box.height / rows))
  if (row < 0 || row >= rows || column < 0 || column >= COLUMNS) return null
  return row * COLUMNS + column
}

interface Parts {
  readonly tide: Tide
  readonly api: PlacingApi
  readonly editor: Editor
}

function CommandLine({
  tide,
  show,
  phrase,
  type,
  input,
}: {
  readonly tide: Tide
  readonly show: (view: "day" | "week") => void
  readonly phrase: string
  readonly type: (phrase: string) => void
  readonly input: RefObject<HTMLInputElement | null>
}) {
  const root = useRoot()
  const [reply, setReply] = useState<Reply>({ ok: true, text: "Ready. Press / to type." })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const answer = run(tide, phrase, show)
    setReply(answer)
    if (answer.ok) type("")
  }
  return (
    <form className="line" onSubmit={submit}>
      <Autocomplete.Root
        items={complete(tide, phrase)}
        filter={null}
        value={phrase}
        onValueChange={(value) => type(value)}
        openOnInputClick
      >
        <label className="line-prompt" htmlFor="command">
          <span aria-hidden="true">&gt;</span>
          <Sr>Command</Sr>
        </label>
        <Autocomplete.Input
          id="command"
          ref={input}
          className="line-input"
          placeholder="add Water the plants 30m @17:30"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <Autocomplete.Portal container={root}>
          <Autocomplete.Positioner className="layer" align="start" sideOffset={3}>
            <Autocomplete.Popup className="offers">
              <Autocomplete.List>
                {(entry: string) => (
                  <Autocomplete.Item key={entry} value={entry} className="offer">
                    {entry}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <output className="reply" data-error={reply.ok ? undefined : ""}>
        {reply.ok ? "" : "? "}
        {reply.text}
      </output>
      <button type="submit" className="button primary">
        Run
      </button>
    </form>
  )
}

/** The holes of a run of slots: outlined while they are planned, filled once they are punched. */
const Holes = ({
  from,
  count,
  punched,
  live,
}: {
  readonly from: number
  readonly count: number
  readonly punched: number
  readonly live: boolean
}) => (
  <span className="holes" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => (
      <span
        key={index}
        className="hole"
        data-punched={from + index < punched ? "" : undefined}
        data-next={live && from + index === punched ? "" : undefined}
      />
    ))}
  </span>
)

function Card({
  tide,
  api,
  matrix,
}: Pick<Parts, "tide" | "api"> & { readonly matrix: RefObject<HTMLDivElement | null> }) {
  const { placing } = api
  const rows = (DAY_END - tide.dayStart) / 60
  const nowRow = Math.floor((tide.minute - tide.dayStart) / 60)
  const waiting = tide.waiting.find((task) => task.id === tide.selectedId)

  // On a phone the card is longer than the screen: it opens with the present hour in view.
  useEffect(() => {
    const hour = matrix.current?.querySelector("[data-now]")
    if (hour && hour.getBoundingClientRect().bottom > window.innerHeight)
      hour.scrollIntoView({ block: "center" })
  }, [matrix])

  return (
    <section className="frame card" aria-labelledby="card-title">
      <h2 id="card-title" className="sr">
        Today’s card
      </h2>
      <div className="card-head" aria-hidden="true">
        <span>Hour</span>
        {[0, 15, 30, 45].map((minute) => (
          <span key={minute}>:{String(minute).padStart(2, "0")}</span>
        ))}
      </div>
      <div
        className="matrix"
        ref={matrix}
        style={{ gridTemplateRows: `repeat(${rows}, minmax(var(--slot), 1fr))` }}
        data-open={waiting ? "" : undefined}
        onPointerDown={(event) => {
          const slot = slotUnder(event.currentTarget, event.clientX, event.clientY)
          if (placing?.by === "keys" && slot !== null) api.steer(tide.dayStart + slot * STEP)
        }}
        onClick={(event) => {
          // With a waiting task selected, a press on a free slot punches it in there.
          const slot = slotUnder(event.currentTarget, event.clientX, event.clientY)
          if (!waiting || placing || slot === null) return
          if ((event.target as Element).closest("[data-task-run]")) return
          api.drop(waiting, tide.dayStart + slot * STEP)
        }}
        /* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the keyboard schedules from the queue and the panel */
        role="presentation"
      >
        {Array.from({ length: rows }, (_, row) => (
          <span
            key={row}
            className="hour"
            aria-hidden="true"
            data-now={row === nowRow ? "" : undefined}
            style={{ gridRow: row + 1 }}
          >
            {clock(tide.dayStart + row * 60).slice(0, 2)}
          </span>
        ))}
        {Array.from({ length: rows * COLUMNS }, (_, slot) => (
          <span
            key={slot}
            className="slot"
            aria-hidden="true"
            style={{ gridRow: Math.floor(slot / COLUMNS) + 1, gridColumn: (slot % COLUMNS) + 2 }}
          />
        ))}
        {tide.scheduled.map((task) => {
          const start = task.start ?? 0
          const runs = runsOf(start, task.minutes, tide.dayStart)
          const widest = Math.max(...runs.map((entry) => entry.slots))
          const main = runs.find((entry) => entry.slots === widest)
          const live = tide.active?.id === task.id && tide.phase === "running"
          const drag = api.dragProps(task, (event) => {
            const card = event.currentTarget.parentElement
            const slot = slotUnder(card, event.clientX, event.clientY)
            return slot === null ? 0 : tide.dayStart + slot * STEP - start
          })
          const state = {
            "data-task-run": "",
            "data-selected": tide.picked?.id === task.id ? "" : undefined,
            "data-lifted": placing?.task.id === task.id ? "" : undefined,
          }
          return runs.map((entry) => {
            const holes = (
              <Holes
                from={entry.before}
                count={entry.slots}
                punched={punchedOf(task)}
                live={live}
              />
            )
            return entry === main ? (
              <button
                key={`${task.id}-${entry.before}`}
                type="button"
                className="run"
                style={placeOf(entry)}
                data-task={task.id}
                data-block={task.id}
                data-main=""
                data-done={task.done ? "" : undefined}
                aria-pressed={tide.picked?.id === task.id}
                onClick={() => tide.select(task.id)}
                {...state}
                {...drag}
              >
                <span className="run-title">
                  <Shape category={task.category} />
                  <span className="run-name">{task.title}</span>
                  {task.done && <IconCheck size={14} stroke={4} aria-hidden="true" />}
                </span>
                <Sr>
                  , {CATEGORY_NAME[task.category]}, {span(start, task.minutes)}, {punchedOf(task)}{" "}
                  of {slotsOf(task.minutes)} slots punched{task.done && ", done"}
                </Sr>
                {holes}
              </button>
            ) : (
              /* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the rest of a task whose first run is a button */
              <span
                key={`${task.id}-${entry.before}`}
                className="run"
                aria-hidden="true"
                style={placeOf(entry)}
                onClick={() => tide.select(task.id)}
                {...state}
                {...drag}
              >
                {holes}
              </span>
            )
          })
        })}
        {nowRow < rows && (
          <span className="now" aria-hidden="true" style={{ gridRow: nowRow + 1 }}>
            <span style={{ left: `${((tide.minute % 60) / 60) * 100}%` }} />
          </span>
        )}
        {placing &&
          placing.start !== null &&
          runsOf(placing.start, placing.task.minutes, tide.dayStart).map((entry, index) => (
            <span
              key={entry.before}
              className="stamp"
              data-clash={placing.clash ? "" : undefined}
              style={placeOf(entry)}
              {...(index === 0 ? api.previewProps(false) : { "aria-hidden": true })}
            >
              {index === 0 &&
                (placing.clash ? `Taken: ${placing.clash.title}` : clock(placing.start ?? 0))}
            </span>
          ))}
      </div>
    </section>
  )
}

function Queue({
  tide,
  api,
  listRef,
  pick,
}: Pick<Parts, "tide" | "api"> & {
  readonly listRef: RefObject<HTMLElement | null>
  readonly pick: (phrase: string) => void
}) {
  return (
    <div className="stack left">
      <section
        className="frame queue"
        ref={listRef}
        aria-labelledby="queue-title"
        data-over={api.placing?.overList ? "" : undefined}
      >
        <header className="bar">
          <h2 id="queue-title">Queue</h2>
          <span className="mono">{String(tide.waiting.length).padStart(2, "0")}</span>
        </header>
        {tide.waiting.length === 0 ? (
          <p className="empty">Queue is empty. Type add and a name, or drag a task back here.</p>
        ) : (
          <ul>
            {tide.waiting.map((task) => (
              <li key={task.id} className="ticket">
                <button
                  type="button"
                  className="ticket-main"
                  aria-pressed={tide.picked?.id === task.id}
                  data-task={task.id}
                  data-block={task.id}
                  data-lifted={api.placing?.task.id === task.id ? "" : undefined}
                  data-done={task.done ? "" : undefined}
                  onClick={() => tide.select(task.id)}
                  {...api.dragProps(task, () => 0)}
                >
                  <Shape category={task.category} />
                  <span className="name">{task.title}</span>
                  <span className="mono">
                    <Sr>, {CATEGORY_NAME[task.category]}, </Sr>
                    {length(task.minutes)}
                    {task.done && ", done"}
                  </span>
                </button>
                <IconButton label={`Punch in ${task.title}`} onClick={() => api.begin(task)}>
                  <IconSquarePlus size={20} aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="frame commands" aria-labelledby="commands-title">
        <header className="bar">
          <h2 id="commands-title">Commands</h2>
        </header>
        <ul>
          {EXAMPLES.map(({ phrase, does }) => (
            <li key={phrase}>
              <button type="button" className="command" onClick={() => pick(phrase)}>
                <span>{phrase}</span> <span className="does">{does}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function Timer({ tide, api, editor }: Parts) {
  const root = useRoot()
  const { focus, picked, active, phase } = tide
  const live = focus !== null && active?.id === focus.id
  const state = live ? phase : "idle"
  return (
    <div className="stack right">
      <section className="frame timer" aria-labelledby="timer-title" data-state={state}>
        <header className="bar">
          <h2 id="timer-title">Timer</h2>
          <output className="mono">
            {{ idle: "Ready", running: "Running", paused: "Paused", finished: "Time is up" }[state]}
          </output>
        </header>
        {focus ? (
          <div className="timer-body">
            <p
              className="readout"
              role="timer"
              aria-label="Time left"
              data-long={remaining(focus) >= 3600 ? "" : undefined}
            >
              {countdown(remaining(focus))}
            </p>
            <p className="timer-task">{focus.title}</p>
            <Holes
              from={0}
              count={slotsOf(focus.minutes)}
              punched={punchedOf(focus)}
              live={state === "running"}
            />
            <p className="mono">
              {punchedOf(focus)} of {slotsOf(focus.minutes)} slots punched
            </p>
            <div className="pair">
              {state === "running" ? (
                <button type="button" className="button primary" data-home="" onClick={tide.pause}>
                  Pause
                </button>
              ) : state === "finished" ? (
                <button
                  type="button"
                  className="button primary"
                  onClick={() => tide.toggleDone(focus.id)}
                >
                  Done
                </button>
              ) : (
                <button
                  type="button"
                  className="button primary"
                  data-home=""
                  onClick={() => tide.start(focus.id)}
                >
                  {state === "paused" ? "Resume" : "Start"}
                </button>
              )}
              {state === "finished" ? (
                <button type="button" className="button" onClick={() => tide.extend(focus.id)}>
                  +1 slot
                </button>
              ) : (
                <button type="button" className="button" disabled={!live} onClick={tide.stop}>
                  Stop
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="timer-body">
            <p className="empty">Nothing to run. Add a task first.</p>
            <button type="button" className="button primary" data-home="" onClick={editor.add}>
              Add task
            </button>
          </div>
        )}
      </section>
      {picked && (
        <section className="frame picked" aria-labelledby="picked-title">
          <header className="bar">
            <h2 id="picked-title">Selected</h2>
            <span className="mono">{picked.start === null ? "In queue" : clock(picked.start)}</span>
          </header>
          <div className="picked-body">
            <p className="picked-name">
              <Shape category={picked.category} /> {picked.title}
            </p>
            <p className="mono">
              {CATEGORY_NAME[picked.category]}, {length(picked.minutes)}
              {picked.done && ", done"}
            </p>
            {picked.start === null && (
              <p className="hint">Press a free slot on the card to punch it in.</p>
            )}
          </div>
          <div className="picked-actions">
            {focus?.id !== picked.id && (
              <button type="button" className="button full" onClick={() => tide.start(picked.id)}>
                Run this one
              </button>
            )}
            <button type="button" className="button" onClick={() => tide.toggleDone(picked.id)}>
              {picked.done ? "Reopen" : "Done"}
            </button>
            <button type="button" className="button" onClick={() => api.begin(picked)}>
              {picked.start === null ? "Punch in" : "Move"}
            </button>
            <button type="button" className="button" onClick={() => editor.edit(picked)}>
              Edit
            </button>
            <button
              type="button"
              className="button"
              onClick={() => {
                tide.remove(picked.id)
                focusIn(root.current, "[data-home]")
              }}
            >
              Remove
            </button>
            {picked.start !== null && (
              <button
                type="button"
                className="button full"
                onClick={() => {
                  tide.unschedule(picked.id)
                  focusTask(root.current, picked.id)
                }}
              >
                Back to queue
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  )
}

/** The hours a small card shows: all of last week fell between them. */
const WEEK_FROM = 7 * 60
const WEEK_ROWS = 15

function SmallCard({ day }: { readonly day: PastDay }) {
  return (
    <svg className="small-card" viewBox={`0 0 100 ${WEEK_ROWS * 9 + 1}`} aria-hidden="true">
      {Array.from({ length: WEEK_ROWS * COLUMNS }, (_, slot) => (
        <rect
          key={slot}
          className="blank"
          x={(slot % COLUMNS) * 25 + 8.5}
          y={Math.floor(slot / COLUMNS) * 9 + 3}
          width={8}
          height={4}
        />
      ))}
      {day.tasks.flatMap((task) =>
        Array.from({ length: slotsOf(task.minutes) }, (_, index) => {
          const slot = (task.start - WEEK_FROM) / STEP + index
          const x = (slot % COLUMNS) * 25
          const y = Math.floor(slot / COLUMNS) * 9
          return (
            <g key={`${task.start}-${index}`}>
              <rect className="planned" x={x} y={y} width={25} height={9.5} />
              {index < slotsOf(task.focused) && (
                <rect className="punched" x={x + 4} y={y + 2} width={17} height={5.5} />
              )}
            </g>
          )
        }),
      )}
    </svg>
  )
}

function Week({ tide }: Pick<Parts, "tide">) {
  const days = pastWeek(tide.date)
  const totals = weekTotals(days)
  const most = Math.max(...days.map((day) => day.focused))
  const first = days[0]?.date ?? tide.date
  const last = days.at(-1)?.date ?? tide.date
  return (
    <div className="week">
      <section className="cards" aria-labelledby="cards-title">
        <h2 id="cards-title" className="sr">
          Last week’s cards
        </h2>
        {days.map((day) => (
          <figure key={day.date.getTime()} className="frame past">
            <figcaption className="bar">
              <span className="past-day">
                {weekdayShort(day.date)} {day.date.getDate()}
              </span>
              <span className="mono">{slotsOf(day.focused)} slots</span>
            </figcaption>
            <SmallCard day={day} />
          </figure>
        ))}
        <div className="frame total">
          <p className="total-figure">{Math.round((totals.focused / totals.planned) * 100)}%</p>
          <p>of the week’s planned slots were punched.</p>
          <p className="key">
            <span>
              <i className="key-planned" /> planned
            </span>
            <span>
              <i className="key-punched" /> punched
            </span>
          </p>
        </div>
      </section>
      <section className="frame figures" aria-labelledby="figures-title">
        <header className="bar">
          <h2 id="figures-title">The figures</h2>
          <span className="mono">
            {dayAndMonthShort(first)} to {dayAndMonthShort(last)}
          </span>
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
              <tr key={day.date.getTime()} data-most={day.focused === most ? "" : undefined}>
                <th scope="row">{weekday(day.date)}</th>
                <td>{length(day.planned)}</td>
                <td>{length(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{length(totals.planned)}</td>
              <td>{length(totals.focused)}</td>
              <td>
                {totals.done}/{totals.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
    </div>
  )
}

/** A length as slots to punch: each cell is a quarter hour. */
const LengthSlots: LengthInput = ({ minutes, onChange }) => (
  <div className="slots">
    <RadioGroup
      className="slots-row"
      aria-label="Length"
      value={minutes}
      onValueChange={(value) => onChange(Number(value))}
    >
      {Array.from({ length: LONGEST / STEP }, (_, index) => (index + 1) * STEP).map((value) => (
        <Radio.Root
          key={value}
          value={value}
          className="slots-cell"
          aria-label={length(value)}
          data-on={value <= minutes ? "" : undefined}
        >
          <span className="hole" data-punched={value <= minutes ? "" : undefined} />
        </Radio.Root>
      ))}
    </RadioGroup>
    <p className="mono">
      {slotsOf(minutes)} {minutes === STEP ? "slot" : "slots"}, {length(minutes)}
    </p>
  </div>
)

type Pane = "card" | "queue" | "timer" | "week"

/** The punch card, with its queue, its timer and the line that drives them all. */
export function Punch() {
  const tide = useTide()
  const editor = useEditor()
  const root = useRoot()
  const matrix = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [pane, setPane] = useState<Pane>("card")
  const [phrase, type] = useState("")
  const narrow = useMedia("(max-width: 699px)")
  const totals = dayTotals(tide.scheduled)

  const api = usePlacing(tide, {
    root,
    list,
    landing: { duration: 180, easing: "steps(4, end)" },
    onBegin: () => setPane("card"),
    timeAt: (x, y, grab) => {
      const slot = slotUnder(matrix.current, x, y)
      return slot === null ? null : tide.dayStart + slot * STEP - grab
    },
  })
  const parts = { tide, api, editor }

  // A slash anywhere outside a field goes to the command line, as a terminal's user expects.
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const target = event.target as Element | null
      if (event.key !== "/" || target?.closest("input, textarea, [role=dialog]")) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener("keydown", listen)
    return () => window.removeEventListener("keydown", listen)
  }, [])

  const card = <Card tide={tide} api={api} matrix={matrix} />
  const queue = (
    <Queue
      tide={tide}
      api={api}
      listRef={list}
      pick={(example) => {
        type(example)
        input.current?.focus()
      }}
    />
  )
  const timer = <Timer {...parts} />
  const shown = narrow || pane === "week" ? pane : "card"
  const ticking = tide.active && tide.phase !== "idle" ? tide.active : null

  return (
    <Tabs.Root
      className="page"
      value={shown}
      onValueChange={(value) => setPane(value as Pane)}
      render={<main />}
    >
      <CommandLine
        tide={tide}
        phrase={phrase}
        type={type}
        input={input}
        show={(view) => setPane(view === "week" ? "week" : "card")}
      />
      <header className="top">
        <h1 className="frame date">
          <span className="date-day">
            {weekdayShort(tide.date)} {tide.date.getDate()}
          </span>{" "}
          <span className="mono month">{monthAndYear(tide.date)}</span>
        </h1>
        <dl className="totals">
          <div className="frame">
            <dt>Planned</dt>
            <dd>{length(totals.planned)}</dd>
          </div>
          <div className="frame">
            <dt>Focused</dt>
            <dd>{length(totals.focused)}</dd>
          </div>
          <div className="frame">
            <dt>Done</dt>
            <dd>
              {totals.done}/{totals.tasks}
            </dd>
          </div>
        </dl>
        <div className="top-actions">
          <button type="button" className="button primary" onClick={editor.add}>
            <IconPlus size={18} stroke={3} aria-hidden="true" /> Add task
          </button>
          <Tabs.List className="tabs" aria-label="Cards">
            <Tabs.Tab value="card" className="tab">
              Today
            </Tabs.Tab>
            {narrow && (
              <Tabs.Tab value="queue" className="tab">
                Queue
              </Tabs.Tab>
            )}
            {narrow && (
              <Tabs.Tab value="timer" className="tab">
                {ticking ? (
                  <>
                    <Sr>Timer </Sr>
                    {countdown(remaining(ticking))}
                  </>
                ) : (
                  "Timer"
                )}
              </Tabs.Tab>
            )}
            <Tabs.Tab value="week" className="tab">
              Week
            </Tabs.Tab>
          </Tabs.List>
        </div>
      </header>
      {narrow ? (
        <>
          <Tabs.Panel value="card" className="panel" keepMounted>
            {card}
          </Tabs.Panel>
          <Tabs.Panel value="queue" className="panel" keepMounted>
            {queue}
          </Tabs.Panel>
          <Tabs.Panel value="timer" className="panel">
            {timer}
          </Tabs.Panel>
        </>
      ) : (
        <Tabs.Panel value="card" className="panel body">
          {queue}
          {card}
          {timer}
        </Tabs.Panel>
      )}
      <Tabs.Panel value="week" className="panel">
        <Week tide={tide} />
      </Tabs.Panel>
      <PlacingBar
        api={api}
        verb="Punch in"
        earlier={<IconArrowBigLeftFilled size={16} aria-hidden="true" />}
        later={<IconArrowBigRightFilled size={16} aria-hidden="true" />}
      />
      {api.placing?.by === "pointer" && (
        <div className="ghost" ref={api.ghost} data-dragging="" aria-hidden="true">
          <div className="lifted">
            <Shape category={api.placing.task.category} />
            <span className="name">{api.placing.task.title}</span>
          </div>
        </div>
      )}
      <TaskDialog
        editor={editor}
        tide={tide}
        mark={(category) => <Shape category={category} />}
        Length={LengthSlots}
        onSaved={(id) => tide.select(id)}
      />
    </Tabs.Root>
  )
}
