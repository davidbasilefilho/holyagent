"use client"

import { IconPlus } from "@tabler/icons-react"
import {
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"

import {
  type Category,
  CATEGORY_NAME,
  dateParts,
  DAY_START,
  type PastDay,
  pastWeek,
  STEP,
  type Task,
  weekSummary,
} from "../../tide/data"
import { TaskEditor } from "../../tide/editor"
import {
  Announcer,
  FastClock,
  Ghost,
  PlaceBar,
  TideProvider,
  TimerControls,
  useToday,
  useView,
} from "../../tide/parts"
import { clock, HOURS, range, remaining, span, timer } from "../../tide/time"
import { type Tide, useTide } from "../../tide/use-tide"
import { COMMANDS, type Reply, run } from "./commands"
import { industrial, typewriter } from "./fonts"

import s from "./punch.module.css"

const THEME = `${industrial.variable} ${typewriter.variable} ${s.theme}`
const ROWS = HOURS.slice(0, -1)
const code = (task: Task) => String(task.code).padStart(2, "0")

const SHAPES: Readonly<Record<Category, string>> = {
  writing: "M1 1H13V13H1Z",
  meetings: "M7 0.5A6.5 6.5 0 1 1 7 13.5A6.5 6.5 0 1 1 7 0.5Z",
  admin: "M7 0.5L14 13H0Z",
  health: "M5 0H9V5H14V9H9V14H5V9H0V5H5Z",
  home: "M7 0L14 7L7 14L0 7Z",
}

const Shape = ({ category }: { readonly category: Category }) => (
  <svg className={s.shape} width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d={SHAPES[category]} />
  </svg>
)

/** A run of slots within one hour: a task that crosses the hour is several of them. */
interface Strip {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** How many slots of the task come before this strip. */
  readonly before: number
}

const stripsOf = (start: number, minutes: number): ReadonlyArray<Strip> => {
  const first = (start - DAY_START) / STEP
  const last = first + minutes / STEP
  const strips: Array<Strip> = []
  for (let slot = first; slot < last;) {
    const end = Math.min(last, (Math.floor(slot / 4) + 1) * 4)
    strips.push({
      row: Math.floor(slot / 4),
      column: slot % 4,
      slots: end - slot,
      before: slot - first,
    })
    slot = end
  }
  return strips
}

const stripStyle = ({ row, column, slots }: Strip) =>
  ({
    gridRow: row + 1,
    gridColumn: `${column + 2} / span ${slots}`,
    "--slots": slots,
  }) as CSSProperties

/** Vision 4: the day as a punch card. */
export function Punch({ built }: { readonly built: string }) {
  return (
    <TideProvider theme={THEME} classes={{ viewport: s.toasts, toast: s.toast }}>
      <Page built={built} />
    </TideProvider>
  )
}

function Page({ built }: { readonly built: string }) {
  const today = useToday(built)
  const date = dateParts(today)
  const [view, show] = useView(["day", "week"], "day")
  const matrix = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState("")

  const tide = useTide({
    overlap: "slide",
    minutesAt: (x, y) => {
      const box = matrix.current?.getBoundingClientRect()
      if (box === undefined || x < box.left || x > box.right || y < box.top || y >= box.bottom)
        return null
      // The first column of the grid holds the hours; the cell under the pointer is the slot.
      const label = matrix.current?.firstElementChild?.getBoundingClientRect().width ?? 0
      const across = Math.max(0, (x - box.left - label) / (box.width - label))
      const row = Math.floor(((y - box.top) / box.height) * ROWS.length)
      return DAY_START + row * 60 + Math.min(59, across * 60) - STEP / 2
    },
    onPick: () => matrix.current?.scrollIntoView({ block: "nearest" }),
    land: (element, from) => {
      element.animate(
        [{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: "none" }],
        {
          duration: 180,
          easing: "steps(3, end)",
        },
      )
    },
  })
  const { totals } = tide

  const type = (text: string) => {
    setTyped(text)
    line.current?.focus()
  }

  return (
    <div className={`${THEME} ${s.page}`}>
      <Announcer tide={tide} />
      <CommandLine tide={tide} line={line} typed={typed} onType={setTyped} show={show} />
      <header className={s.header}>
        <h1>
          {date.short} {date.day} {date.monthShort}
        </h1>
        <dl>
          <div>
            <dt>Planned</dt>
            <dd>{totals.planned / STEP}</dd>
            <dd>slots, {span(totals.planned)}</dd>
          </div>
          <div>
            <dt>Punched</dt>
            <dd>{Math.floor(totals.focused / STEP)}</dd>
            <dd>slots, {span(totals.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>{totals.done}</dd>
            <dd>of {totals.tasks} tasks</dd>
          </div>
        </dl>
        <nav aria-label="Views">
          <button type="button" aria-current={view === "day"} onClick={() => show("day")}>
            Day
          </button>
          <button type="button" aria-current={view === "week"} onClick={() => show("week")}>
            Week
          </button>
        </nav>
      </header>

      {view === "week" ? (
        <Week today={today} />
      ) : (
        <main className={s.day}>
          <Queue tide={tide} />
          <Card tide={tide} matrix={matrix} />
          <Timer tide={tide} />
          <section className={s.commands} aria-labelledby="commands">
            <h2 id="commands">Commands</h2>
            <ul>
              {COMMANDS.map(({ example, does }) => (
                <li key={example}>
                  <button type="button" onClick={() => type(example)}>
                    <code>{example}</code> <span>{does}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </main>
      )}

      <PlaceBar
        tide={tide}
        placeLabel="Punch in"
        classes={{
          bar: s.placeBar,
          time: s.placeTime,
          slider: s.slider,
          button: s.key,
          primary: s.punchKey,
        }}
      />
      <Ghost tide={tide} className={s.ghost}>
        {(task) => (
          <>
            <Shape category={task.category} />
            {task.title}
          </>
        )}
      </Ghost>
      <TaskEditor
        tide={tide}
        theme={THEME}
        length="choices"
        mark={(category) => <Shape category={category} />}
        lengthMark={(minutes) => (
          <span className={s.lengthSlots} aria-hidden="true">
            {Array.from({ length: Math.min(8, minutes / STEP) }, (_, index) => (
              <i key={index} />
            ))}
          </span>
        )}
        classes={{
          backdrop: s.backdrop,
          popup: s.dialog,
          field: s.field,
          input: s.input,
          choices: s.choices,
          choice: s.choice,
          stepper: undefined,
          trigger: s.input,
          list: s.list,
          option: s.option,
          error: s.error,
          actions: s.dialogActions,
          secondary: s.key,
          primary: s.punchKey,
        }}
      />
    </div>
  )
}

const HINT: Reply = {
  text: "Type a command, or pick one from the list. / jumps here.",
  failed: false,
}

function CommandLine({
  tide,
  line,
  typed,
  onType,
  show,
}: {
  readonly tide: Tide
  readonly line: RefObject<HTMLInputElement | null>
  readonly typed: string
  readonly onType: (text: string) => void
  readonly show: (view: "day" | "week") => void
}) {
  const [reply, setReply] = useState(HINT)
  const [past, setPast] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)

  useEffect(() => {
    const focus = (event: globalThis.KeyboardEvent) => {
      const { target } = event
      const typing =
        target instanceof Element && target.closest("input, textarea, [role=dialog]") !== null
      if (event.key !== "/" || typing) return
      event.preventDefault()
      line.current?.focus()
    }
    window.addEventListener("keydown", focus)
    return () => window.removeEventListener("keydown", focus)
  }, [line])

  const recall = (event: KeyboardEvent) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
    event.preventDefault()
    const next = Math.min(past.length, Math.max(0, back + (event.key === "ArrowUp" ? 1 : -1)))
    setBack(next)
    onType(past[past.length - next] ?? "")
  }

  const { current } = tide
  const left = current === undefined ? 0 : remaining(current)
  return (
    <div className={s.bar}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (typed.trim() === "") return
          const answer = run(tide, typed, show)
          setReply(answer)
          setPast([...past, typed])
          setBack(0)
          if (!answer.failed) onType("")
        }}
      >
        <label htmlFor="command">
          <span aria-hidden="true">&gt;</span>
          <span className="sr-only">Command</span>
        </label>
        <input
          ref={line}
          id="command"
          value={typed}
          onChange={(event) => onType(event.target.value)}
          onKeyDown={recall}
          placeholder="add Call Sam 30m @16:00"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby="reply"
        />
        <button type="submit">Run</button>
      </form>
      <output id="reply" htmlFor="command" data-failed={reply.failed ? "" : undefined}>
        {reply.text}
      </output>
      {tide.timer === null || current === undefined ? null : (
        <p className={s.running} aria-hidden="true">
          {tide.running ? "Running" : "Paused"} {left < 0 ? "+" : ""}
          {timer(Math.abs(left))}
        </p>
      )}
    </div>
  )
}

function Queue({ tide }: { readonly tide: Tide }) {
  const { waiting } = tide
  return (
    <section className={s.queue} aria-labelledby="queue">
      <header>
        <h2 id="queue" tabIndex={-1} data-focus-fallback="">
          Queue
        </h2>
        <button type="button" className={s.headKey} onClick={tide.add}>
          <IconPlus size={18} stroke={3} aria-hidden="true" />
          Add
        </button>
      </header>
      {waiting.length === 0 ? <p>The queue is empty. Every task is on the card.</p> : null}
      <ul>
        {waiting.map((task) => (
          <li
            key={task.id}
            data-done={task.done ? "" : undefined}
            data-selected={tide.selected?.id === task.id ? "" : undefined}
            {...tide.draggable(task)}
          >
            <button
              type="button"
              className={s.queueMain}
              data-task={task.id}
              onClick={() => tide.select(task.id)}
            >
              <span className={s.mono}>{code(task)}</span>
              <span className={s.name}>
                {task.title}
                {task.done ? <span className="sr-only">, done</span> : null}
              </span>
              <span className={s.queueMeta}>
                <Shape category={task.category} />
                <span className="sr-only">{CATEGORY_NAME[task.category]}, </span>
                {span(task.minutes)}
              </span>
            </button>
            <button
              type="button"
              className={s.queuePunch}
              aria-label={`Punch in ${task.title}`}
              data-nodrag=""
              onClick={() => tide.pick(task.id)}
            >
              Punch in
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function CardTask({
  tide,
  task,
}: {
  readonly tide: Tide
  readonly task: Task & { readonly start: number }
}) {
  const strips = stripsOf(task.start, task.minutes)
  // The name goes on the longest run of slots.
  const longest = Math.max(...strips.map((strip) => strip.slots))
  const main = strips.findIndex((strip) => strip.slots === longest)
  const punched = Math.floor(task.focused / 60 / STEP)
  return strips.map((strip, index) => {
    const holes = Array.from({ length: strip.slots }, (_, slot) => (
      <i
        key={slot}
        data-punched={strip.before + slot < punched ? "" : undefined}
        style={{ gridColumn: slot + 1 }}
        aria-hidden="true"
      />
    ))
    const shared = {
      className: s.strip,
      style: stripStyle(strip),
      "data-start": index === 0 ? "" : undefined,
      "data-end": index === strips.length - 1 ? "" : undefined,
      "data-done": task.done ? "" : undefined,
      "data-active": tide.timer?.id === task.id ? "" : undefined,
      "data-selected": tide.selected?.id === task.id ? "" : undefined,
      onClick: () => tide.select(task.id),
      ...tide.draggable(task),
    }
    return index === main ? (
      <button key={strip.row} type="button" data-task={task.id} data-block={task.id} {...shared}>
        {holes}
        <span className={s.stripName}>
          <Shape category={task.category} />
          <span className={s.name}>{task.title}</span>
          <span className="sr-only">
            , {CATEGORY_NAME[task.category]}, {range(task.start, task.minutes)}
            {task.done ? ", done" : ""}
          </span>
        </span>
      </button>
    ) : (
      <Rest key={strip.row} {...shared}>
        {holes}
      </Rest>
    )
  })
}

/** The rest of a task's slots: the pointer can use them, and its button speaks for them all. */
function Rest(props: React.ComponentProps<"div">) {
  return <div aria-hidden="true" {...props} />
}

function Card({
  tide,
  matrix,
}: {
  readonly tide: Tide
  readonly matrix: RefObject<HTMLDivElement | null>
}) {
  const { placing, placingTask } = tide
  const minute = tide.now / 60
  const hour = Math.floor(minute / 60) * 60
  return (
    <section className={s.card} aria-labelledby="card">
      <header>
        <h2 id="card">Card</h2>
        <span aria-hidden="true">:00</span>
        <span aria-hidden="true">:15</span>
        <span aria-hidden="true">:30</span>
        <span aria-hidden="true">:45</span>
      </header>
      <div className={s.matrix} ref={matrix}>
        {ROWS.map((entry, row) => (
          <span
            key={entry}
            className={s.hour}
            style={{ gridRow: row + 1 }}
            data-now={entry === hour ? "" : undefined}
            aria-hidden="true"
          >
            {clock(entry)}
          </span>
        ))}
        {ROWS.map((entry, row) => (
          <span key={entry} className={s.slots} style={{ gridRow: row + 1 }} aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
        ))}
        {tide.scheduled.map((task) => (
          <CardTask key={`${task.id}-${task.start}`} tide={tide} task={task} />
        ))}
        {placing !== null && placing.start !== null && placingTask !== undefined
          ? stripsOf(placing.start, placingTask.minutes).map((strip, index) => (
              <span
                key={strip.row}
                className={s.preview}
                style={stripStyle(strip)}
                data-preview=""
                aria-hidden="true"
              >
                {index === 0 ? clock(placing.start ?? 0) : null}
              </span>
            ))
          : null}
        <span
          className={s.now}
          style={
            {
              gridRow: (hour - DAY_START) / 60 + 1,
              "--share": (minute - hour) / 60,
            } as CSSProperties
          }
          aria-hidden="true"
        />
      </div>
    </section>
  )
}

function Timer({ tide }: { readonly tide: Tide }) {
  const { current } = tide
  const shown = tide.selected ?? current
  return (
    <section className={s.side} aria-label="Timer and selected task">
      {current === undefined ? (
        <div className={s.timer}>
          <h2>Timer</h2>
          <p>Nothing to run. Add a task first.</p>
        </div>
      ) : (
        <Readout tide={tide} task={current} />
      )}
      {shown === undefined ? null : <Selected tide={tide} task={shown} />}
    </section>
  )
}

function Readout({ tide, task }: { readonly tide: Tide; readonly task: Task }) {
  const left = remaining(task)
  const time = `${left < 0 ? "+" : ""}${timer(Math.abs(left))}`
  const slots = task.minutes / STEP
  const passed = task.focused / 60 / STEP
  return (
    <div className={s.timer} data-running={tide.running ? "" : undefined}>
      <header>
        <h2>Timer</h2>
        <FastClock tide={tide} className={s.headKey} />
      </header>
      <p
        className={s.time}
        data-long={time.length > 5 ? "" : undefined}
        role="timer"
        aria-label={left < 0 ? "Time over" : "Time left"}
      >
        {time}
      </p>
      <p className={s.name}>{task.title}</p>
      <div className={s.punches} aria-hidden="true">
        {Array.from({ length: slots }, (_, slot) => (
          <i key={slot}>
            <b
              // A slot is punched minute by minute, in fifteen hard steps.
              style={{
                transform: `scaleY(${Math.floor(Math.min(1, Math.max(0, passed - slot)) * STEP) / STEP})`,
              }}
            />
          </i>
        ))}
      </div>
      <p className={s.mono}>
        {Math.min(slots, Math.floor(passed))} of {slots} slots punched
      </p>
      <div className={s.keys}>
        <TimerControls tide={tide} task={task} main={s.punchKey} stop={s.key} startLabel="Start" />
      </div>
    </div>
  )
}

function Selected({ tide, task }: { readonly tide: Tide; readonly task: Task }) {
  return (
    <div className={s.selected}>
      <h2>
        <span>{code(task)}</span> {task.title}
      </h2>
      <p className={s.mono}>
        <Shape category={task.category} /> {CATEGORY_NAME[task.category]}
        <br />
        {task.start === null
          ? `${span(task.minutes)}, in the queue`
          : range(task.start, task.minutes)}
      </p>
      <div className={s.selectedKeys}>
        <button type="button" onClick={() => tide.complete(task.id, !task.done)}>
          {task.done ? "Reopen" : "Done"}
        </button>
        <button type="button" onClick={() => tide.edit(task.id)}>
          Edit
        </button>
        <button type="button" onClick={() => tide.pick(task.id)}>
          {task.start === null ? "Punch in" : "Move"}
        </button>
        {task.start === null ? null : (
          <button type="button" onClick={() => tide.unschedule(task.id)}>
            To queue
          </button>
        )}
        <button type="button" onClick={() => tide.remove(task.id)}>
          Remove
        </button>
      </div>
    </div>
  )
}

const CELL = { width: 14, height: 7 }

function MiniCard({ day }: { readonly day: PastDay }) {
  const cells = day.tasks.flatMap((task) =>
    Array.from({ length: task.minutes / STEP }, (_, slot) => ({
      slot: (task.start - DAY_START) / STEP + slot,
      punched: slot < Math.round(task.focused / STEP),
    })),
  )
  return (
    <svg
      viewBox={`0 0 ${CELL.width * 4} ${CELL.height * ROWS.length}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {cells.map(({ slot, punched }) => {
        const x = (slot % 4) * CELL.width
        const y = Math.floor(slot / 4) * CELL.height
        return (
          <g key={slot}>
            <rect className={s.miniSlot} x={x} y={y} width={CELL.width} height={CELL.height} />
            {punched ? (
              <rect
                className={s.miniHole}
                x={x + 4.5}
                y={y + 1.25}
                width={5}
                height={CELL.height - 2.5}
                style={{ animationDelay: `${slot * 8}ms` }}
              />
            ) : null}
          </g>
        )
      })}
      {ROWS.map((entry, row) => (
        <path key={entry} d={`M0 ${row * CELL.height}H${CELL.width * 4}`} />
      ))}
      <path d={`M${CELL.width} 0V200M${CELL.width * 2} 0V200M${CELL.width * 3} 0V200`} />
    </svg>
  )
}

function Week({ today }: { readonly today: string }) {
  const days = pastWeek(today)
  const week = weekSummary(days)
  const holes = (minutes: number) => Math.round(minutes / STEP)
  return (
    <main className={s.week}>
      <section className={s.pile} aria-label="Cards of the last seven days">
        {days.map((day) => (
          <article key={day.key} data-best={day === week.best ? "" : undefined}>
            <h2>
              {day.short} <span>{day.date}</span>
            </h2>
            <MiniCard day={day} />
            <p className={s.mono}>{holes(day.focused)} holes</p>
          </article>
        ))}
        <article className={s.total}>
          <h2>Week</h2>
          <strong>{holes(week.focused)}</strong>
          <p className={s.mono}>holes in {holes(week.planned)} slots</p>
        </article>
      </section>
      <section className={s.figures} aria-labelledby="figures">
        <h2 id="figures">Figures</h2>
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
              <tr key={day.key}>
                <th scope="row">{day.short}</th>
                <td>{span(day.planned)}</td>
                <td>{span(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{span(week.planned)}</td>
              <td>{span(week.focused)}</td>
              <td>
                {week.done}/{week.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <ul>
          {week.categories.map(({ category, focused }) => (
            <li key={category}>
              <Shape category={category} />
              {CATEGORY_NAME[category]}
              <span>{span(focused)}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
