"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Button } from "@base-ui/react/button"
import { Tabs } from "@base-ui/react/tabs"
import { IconCheck, IconPlus } from "@tabler/icons-react"
import {
  type CSSProperties,
  type FormEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import { type CategoryId, STEP, type Task } from "../../tide/data"
import { type Landing, useLanding, useMedia } from "../../tide/motion"
import { PlacingBar, PlacingHandle, useTaskDrag } from "../../tide/placing"
import { Announcer, Stage } from "../../tide/stage"
import { TaskDialog } from "../../tide/task-dialog"
import { actionsOf, TaskMenu } from "../../tide/task-menu"
import {
  categoryName,
  clock,
  hoursMinutes,
  length,
  remainingReading,
  shortDate,
  shortWeekday,
  span,
  weekday,
} from "../../tide/time"
import type { useDrag } from "../../tide/use-drag"
import { type Tide, useTide } from "../../tide/use-tide"
import { type ReviewDay, reviewOf } from "../../tide/week"
import { COMMANDS, isWhole, run, suggestionsFor } from "./command"

import overlay from "../../tide/overlay.module.css"
import styles from "./punch.module.css"

type Drag = ReturnType<typeof useDrag>
type View = "card" | "queue" | "focus" | "week"

const PLACES = { schedule: "Punch in", waiting: "Back to queue" }
const LANDING: Landing = { duration: 160, easing: "steps(4, end)" }

const SHAPES: Readonly<Record<CategoryId, string>> = {
  making: "M1 1H13V13H1Z",
  people: "M7 0.5A6.5 6.5 0 1 1 7 13.5A6.5 6.5 0 1 1 7 0.5Z",
  errands: "M7 0.5L13.8 13.5H0.2Z",
  home: "M7 0L14 7L7 14L0 7Z",
  health: "M4.7 0.5H9.3V4.7H13.5V9.3H9.3V13.5H4.7V9.3H0.5V4.7H4.7Z",
}

const Shape = ({ category }: { readonly category: CategoryId }) => (
  <svg viewBox="0 0 14 14" className={styles["shape"]} aria-hidden="true">
    <path d={SHAPES[category]} />
  </svg>
)

/** The pieces a run of slots takes on the card, one for each row it touches. */
const piecesOf = (from: number, minutes: number) => {
  const pieces: Array<{ row: number; column: number; slots: number; first: number }> = []
  let slot = from / STEP
  let left = minutes / STEP
  let first = 0
  while (left > 0) {
    const column = slot % 4
    const slots = Math.min(4 - column, left)
    pieces.push({ row: Math.floor(slot / 4), column, slots, first })
    slot += slots
    left -= slots
    first += slots
  }
  return pieces
}

const place = ({ row, column, slots }: { row: number; column: number; slots: number }) =>
  ({ "--row": row, "--column": column, "--slots": slots }) as CSSProperties

/** The holes of a run of slots: punched one after another, the last one as far as it got. */
const Holes = ({
  slots,
  first = 0,
  punched,
}: {
  readonly slots: number
  readonly first?: number
  /** How many slots are punched, with the part of the one that is under the punch. */
  readonly punched: number
}) => (
  <span className={styles["holes"]} aria-hidden="true">
    {Array.from({ length: slots }, (_, index) => {
      const through = Math.min(1, Math.max(0, punched - first - index))
      return (
        <span
          key={index}
          data-punched={through === 1 || undefined}
          data-working={(through > 0 && through < 1) || undefined}
          style={{ "--through": Math.floor(through * 5) / 5 } as CSSProperties}
        />
      )
    })}
  </span>
)

const punchedOf = (task: Task, tide: Tide) => tide.focusedOf(task) / 60 / STEP

const Punched = ({
  task,
  tide,
  drag,
  onGrab,
}: {
  readonly task: Task & { readonly start: number }
  readonly tide: Tide
  readonly drag: Drag
  readonly onGrab: (event: PointerEvent, task: Task & { readonly start: number }) => void
}) => {
  const item = useRef<HTMLLIElement>(null)
  useLanding(task.id, task.start, item, LANDING)
  const pieces = piecesOf(task.start - tide.dayStart, task.minutes)
  const widest = Math.max(...pieces.map((piece) => piece.slots))
  const titled = pieces.findIndex((piece) => piece.slots === widest)
  const punched = punchedOf(task, tide)
  const press = (event: PointerEvent<HTMLElement>) => {
    onGrab(event, task)
    drag.press(task.id, true)(event)
  }
  const show = (event: MouseEvent) => {
    event.preventDefault()
    tide.select(task.id)
  }
  return (
    <li
      ref={item}
      className={styles["run"]}
      data-task={task.id}
      data-lifted={drag.draggedId === task.id || tide.placement?.id === task.id || undefined}
      data-chosen={tide.selected?.id === task.id || undefined}
      data-done={task.done || undefined}
      data-running={(tide.running && tide.timer?.taskId === task.id) || undefined}
    >
      {pieces.map((piece, index) =>
        index === titled ? (
          <button
            key={piece.row}
            type="button"
            className={styles["piece"]}
            style={place(piece)}
            data-focus=""
            data-single={piece.slots === 1 || undefined}
            aria-pressed={tide.selected?.id === task.id}
            onClick={() => tide.select(task.id)}
            onContextMenu={show}
            onPointerDown={press}
          >
            <span className={styles["label"]}>
              {task.done ? (
                <IconCheck size={16} stroke={4} aria-hidden="true" />
              ) : (
                <Shape category={task.category} />
              )}
              <span className={styles["title"]}>{task.title}</span>
              <span className={styles["when"]}>{span(task.start, task.minutes)}</span>
            </span>
            <Holes slots={piece.slots} first={piece.first} punched={punched} />
          </button>
        ) : (
          <span
            key={piece.row}
            className={styles["piece"]}
            style={place(piece)}
            aria-hidden="true"
            onPointerDown={press}
            onPointerUp={() => {
              if (drag.draggedId === null) tide.select(task.id)
            }}
          >
            <Holes slots={piece.slots} first={piece.first} punched={punched} />
          </span>
        ),
      )}
    </li>
  )
}

const Preview = ({ tide }: { readonly tide: Tide }) => {
  const { placement, placing, blocker } = tide
  if (placement === null || placing === null) return null
  const [head, ...others] = piecesOf(placement.start - tide.dayStart, placing.minutes)
  if (head === undefined) return null
  const taken = blocker === null ? undefined : ""
  const words = (
    <span className={styles["previewWords"]}>
      {clock(placement.start)} {blocker === null ? "free" : "taken"}
    </span>
  )
  return (
    <>
      {placement.via === "keys" ? (
        <PlacingHandle
          tide={tide}
          orientation="horizontal"
          rowStep={60}
          className={styles["preview"]}
          style={place(head)}
        >
          {words}
        </PlacingHandle>
      ) : (
        <span className={styles["preview"]} style={place(head)} data-taken={taken}>
          {words}
        </span>
      )}
      {others.map((piece) => (
        <span
          key={piece.row}
          className={styles["preview"]}
          style={place(piece)}
          data-taken={taken}
          aria-hidden="true"
        />
      ))}
    </>
  )
}

const Card = ({
  tide,
  drag,
  zone,
  matrix,
  slotAt,
  onGrab,
}: {
  readonly tide: Tide
  readonly drag: Drag
  readonly zone: RefObject<HTMLDivElement | null>
  readonly matrix: RefObject<HTMLDivElement | null>
  readonly slotAt: (x: number, y: number) => number
  readonly onGrab: (event: PointerEvent, task: Task & { readonly start: number }) => void
}) => {
  const { dayStart, dayEnd, minute } = tide
  const rows = (dayEnd - dayStart) / 60
  const nowRow = Math.min(rows - 1, Math.floor((minute - dayStart) / 60))
  const place = useRef(nowRow)

  // Where the card scrolls by itself, it opens at the present hour.
  useLayoutEffect(() => {
    const scroller = zone.current
    if (!scroller || !matrix.current) return
    scroller.scrollTo({
      top: ((place.current - 1.5) / rows) * matrix.current.offsetHeight + matrix.current.offsetTop,
      behavior: "instant",
    })
  }, [zone, matrix, rows])

  return (
    <section className={styles["card"]} aria-labelledby="card-title">
      <h2 id="card-title" className="visually-hidden">
        The day card
      </h2>
      <div
        ref={zone}
        className={styles["cardScroll"]}
        data-target={drag.zone === "day" || undefined}
      >
        <div className={styles["quarters"]} aria-hidden="true">
          <span>H</span>
          <span>:00</span>
          <span>:15</span>
          <span>:30</span>
          <span>:45</span>
        </div>
        <div className={styles["body"]} style={{ "--rows": rows } as CSSProperties}>
          <ol className={styles["hours"]} aria-hidden="true">
            {Array.from({ length: rows }, (_, row) => (
              <li key={row} data-now={row === nowRow || undefined}>
                {String(dayStart / 60 + row).padStart(2, "0")}
              </li>
            ))}
          </ol>
          <div ref={matrix} className={styles["matrix"]}>
            <div className={styles["blanks"]} aria-hidden="true">
              {Array.from({ length: rows * 4 }, (_, slot) => (
                <span key={slot} />
              ))}
            </div>
            <ol className={styles["runs"]} aria-label="Punched in today">
              {tide.scheduled.map((task) => (
                <Punched key={task.id} task={task} tide={tide} drag={drag} onGrab={onGrab} />
              ))}
            </ol>
            <span
              className={styles["now"]}
              aria-hidden="true"
              style={
                {
                  "--row": nowRow,
                  "--along": ((minute - dayStart) % 60) / 60,
                } as CSSProperties
              }
            />
            {tide.placement?.via === "keys" ? (
              <button
                type="button"
                tabIndex={-1}
                className={styles["catch"]}
                aria-label="Move the task to where you press"
                onClick={(event) => tide.movePlacement(slotAt(event.clientX, event.clientY))}
              />
            ) : null}
            <Preview tide={tide} />
          </div>
        </div>
      </div>
      {tide.placement?.via === "keys" ? (
        <PlacingBar
          tide={tide}
          place="Punch in"
          className={styles["placing"]}
          step={styles["key"]}
          plain={styles["key"]}
          primary={styles["hard"]}
        />
      ) : null}
    </section>
  )
}

const Ticket = ({
  task,
  tide,
  drag,
}: {
  readonly task: Task
  readonly tide: Tide
  readonly drag: Drag
}) => {
  const ticket = useRef<HTMLLIElement>(null)
  useLanding(task.id, task.start, ticket, LANDING)
  return (
    <li
      ref={ticket}
      className={styles["ticket"]}
      data-task={task.id}
      data-chosen={tide.selected?.id === task.id || undefined}
      data-done={task.done || undefined}
      data-lifted={drag.draggedId === task.id || undefined}
      onPointerDown={drag.press(task.id, false)}
    >
      <button
        type="button"
        className={styles["ticketMain"]}
        data-focus=""
        aria-pressed={tide.selected?.id === task.id}
        onClick={() => tide.select(task.id)}
      >
        <span className={styles["title"]}>{task.title}</span>
        <span className={styles["small"]}>
          <Shape category={task.category} />
          {categoryName(task.category)}, {length(task.minutes)}
        </span>
      </button>
      <Button
        className={styles["key"]}
        aria-label={`Punch in ${task.title}`}
        data-no-drag=""
        onClick={() => tide.beginPlacement(task.id)}
      >
        Punch in
      </Button>
      <TaskMenu task={task} tide={tide} places={PLACES} className={styles["dots"]} />
    </li>
  )
}

const Queue = ({
  tide,
  drag,
  zone,
}: {
  readonly tide: Tide
  readonly drag: Drag
  readonly zone: RefObject<HTMLElement | null>
}) => (
  <section
    ref={zone}
    className={styles["queue"]}
    aria-labelledby="queue-title"
    data-target={drag.zone === "waiting" || undefined}
  >
    <header className={styles["bar"]}>
      <h2 id="queue-title" tabIndex={-1} data-rescue="">
        Queue <span>{tide.waiting.length}</span>
      </h2>
      <Button className={styles["key"]} onClick={tide.openNew}>
        <IconPlus size={16} stroke={3} aria-hidden="true" />
        Add task
      </Button>
    </header>
    {tide.waiting.length === 0 ? (
      <p className={styles["empty"]}>
        The queue is empty. Type add and a name in the command line to fill it.
      </p>
    ) : (
      <ul>
        {tide.waiting.map((task) => (
          <Ticket key={task.id} task={task} tide={tide} drag={drag} />
        ))}
      </ul>
    )}
  </section>
)

const Commands = ({ onPick }: { readonly onPick: (line: string) => void }) => (
  <section className={styles["commands"]} aria-labelledby="commands-title">
    <header className={styles["bar"]}>
      <h2 id="commands-title">Commands</h2>
    </header>
    <ul>
      {COMMANDS.slice(0, 8).map(({ verb, example, does }) => (
        <li key={verb}>
          <button type="button" onClick={() => onPick(example)}>
            <span>{example}</span>
            <small>{does}</small>
          </button>
        </li>
      ))}
    </ul>
  </section>
)

const CommandLine = ({
  tide,
  value,
  onValue,
  field,
  show,
}: {
  readonly tide: Tide
  readonly value: string
  readonly onValue: (value: string) => void
  readonly field: RefObject<HTMLInputElement | null>
  readonly show: (view: "card" | "week") => void
}) => {
  const [open, setOpen] = useState(false)
  const suggestions = suggestionsFor(value, tide)
  const listed = open && suggestions.length > 0
  const enter = (line: string) => {
    setOpen(false)
    if (run(line, tide, show)) onValue("")
  }
  /** A whole command runs at once; half of one goes into the line, with what can follow it. */
  const pick = (item: string) => {
    if (isWhole(item)) return enter(item)
    onValue(`${item} `)
    setOpen(true)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    enter(value)
  }
  const { notice } = tide
  return (
    <div className={styles["line"]}>
      <form onSubmit={submit}>
        <label htmlFor="command" className="visually-hidden">
          Command
        </label>
        <span className={styles["prompt"]} aria-hidden="true">
          &gt;
        </span>
        <Autocomplete.Root
          items={suggestions}
          mode="none"
          open={listed}
          onOpenChange={(next, { reason }) => {
            if (reason !== "item-press") setOpen(next)
          }}
          value={value}
          onValueChange={(next) => {
            onValue(next)
            setOpen(true)
          }}
        >
          <Autocomplete.Input
            ref={field}
            onBlur={() => setOpen(false)}
            id="command"
            className={styles["command"]}
            placeholder="add Call the bank 30m"
            autoCapitalize="none"
            spellCheck={false}
          />
          {/* A bare list: the popup part would hide the rest of the page while it is open. */}
          {listed ? (
            <Autocomplete.List
              className={`${overlay["options"] ?? ""} ${styles["suggestions"] ?? ""}`}
            >
              {(item: string) => (
                <Autocomplete.Item
                  key={item}
                  value={item}
                  className={overlay["item"]}
                  onClick={() => pick(item)}
                >
                  {item}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          ) : null}
        </Autocomplete.Root>
        <Button type="submit" className={styles["hard"]}>
          Run
        </Button>
      </form>
      <div className={styles["reply"]} data-problem={notice?.tone === "problem" || undefined}>
        <p key={notice?.id ?? 0}>
          {notice?.text ?? `Card open at ${clock(tide.minute)}. Type a command, or point.`}
        </p>
        {notice?.undo ? (
          <Button className={styles["key"]} onClick={tide.undo}>
            Undo
          </Button>
        ) : null}
        <Announcer text={notice?.text ?? ""} />
      </div>
    </div>
  )
}

const TimerPanel = ({
  tide,
  drag,
  zone,
}: {
  readonly tide: Tide
  readonly drag: Drag
  readonly zone: RefObject<HTMLElement | null>
}) => {
  const task = tide.focusTarget
  const text = task === null ? "00:00" : remainingReading(tide.remainingOf(task))
  const slots = task === null ? 0 : task.minutes / STEP
  const punched = task === null ? 0 : punchedOf(task, tide)
  return (
    <section
      ref={zone}
      className={styles["timer"]}
      aria-labelledby="timer-title"
      data-running={tide.running || undefined}
      data-target={drag.zone === "focus" || undefined}
    >
      <header className={styles["bar"]}>
        <h2 id="timer-title">Focus</h2>
        <span>{tide.running ? "Running" : tide.paused ? "Paused" : "Stopped"}</span>
      </header>
      <div className={styles["clockwork"]}>
        <p className={styles["title"]}>{task === null ? "Pick a task to punch" : task.title}</p>
        <p className={styles["digits"]} role="timer" data-long={text.length > 5 || undefined}>
          {text}
        </p>
        {task === null ? null : (
          <>
            <div className={styles["strip"]}>
              <Holes slots={slots} punched={punched} />
            </div>
            <p className={styles["small"]}>
              {Math.min(slots, Math.floor(punched))} of {slots} slots punched
            </p>
          </>
        )}
      </div>
      <div className={styles["levers"]}>
        {tide.running ? (
          <Button className={styles["hard"]} onClick={tide.pause}>
            Pause
          </Button>
        ) : (
          <Button
            className={styles["hard"]}
            disabled={task === null || task.done}
            focusableWhenDisabled
            onClick={() => task && tide.start(task.id)}
          >
            {tide.paused ? "Resume" : "Start"}
          </Button>
        )}
        <Button
          className={styles["key"]}
          disabled={tide.timer === null}
          focusableWhenDisabled
          onClick={tide.stop}
        >
          Stop
        </Button>
      </div>
    </section>
  )
}

const SelectedPanel = ({ tide }: { readonly tide: Tide }) => {
  const task = tide.selected
  return (
    <section className={styles["selected"]} aria-labelledby="selected-title">
      <header className={styles["bar"]}>
        <h2 id="selected-title">Selected</h2>
      </header>
      {task === null ? (
        <p className={styles["empty"]}>Nothing is selected. Point at a task on the card.</p>
      ) : (
        <>
          <div className={styles["facts"]}>
            <p className={styles["title"]}>{task.title}</p>
            <p className={styles["small"]}>
              <Shape category={task.category} />
              {categoryName(task.category)}
            </p>
            <p className={styles["small"]}>
              {task.start === null
                ? `${length(task.minutes)}, in the queue`
                : `${span(task.start, task.minutes)}, ${length(task.minutes)}`}
            </p>
          </div>
          <div className={styles["keys"]}>
            {actionsOf(task, tide, PLACES)
              .filter(({ key }) => !["start", "pause", "stop"].includes(key) || tide.timed !== null)
              .map(({ key, label, icon: Icon, run: act }) => (
                <Button key={key} className={styles["key"]} onClick={act}>
                  <Icon size={16} stroke={2.5} aria-hidden="true" />
                  {label}
                </Button>
              ))}
          </div>
        </>
      )}
    </section>
  )
}

const FIRST_HOUR = 6 * 60

/** A day of the week as a small card: yellow where a slot was planned, a hole where it was used. */
const SmallCard = ({ day }: { readonly day: ReviewDay }) => (
  <li className={styles["mini"]} data-today={day.isToday || undefined}>
    <h3>
      {shortWeekday(day.date)} <span>{day.isToday ? "Today" : shortDate(day.date)}</span>
    </h3>
    <svg viewBox="0 0 92 126" aria-hidden="true">
      {Array.from({ length: 18 }, (_, row) => (
        <path key={row} className={styles["rule"]} d={`M0 ${row * 7}H92`} />
      ))}
      {day.tasks.flatMap((task) => {
        const { start } = task
        if (start === null) return []
        return Array.from({ length: task.minutes / STEP }, (_, index) => {
          const slot = (start - FIRST_HOUR) / STEP + index
          const x = (slot % 4) * 23
          const y = Math.floor(slot / 4) * 7
          return (
            <g key={`${task.key}-${slot}`}>
              <rect className={styles["planned"]} x={x} y={y} width="23" height="7" />
              {task.focused >= (index + 1) * STEP - 5 ? (
                <rect className={styles["hole"]} x={x + 5} y={y + 1.75} width="13" height="3.5" />
              ) : null}
            </g>
          )
        })
      })}
    </svg>
    <p>
      {hoursMinutes(day.focused)}
      <span> of {hoursMinutes(day.planned)}</span>
    </p>
  </li>
)

const Week = ({ tide }: { readonly tide: Tide }) => {
  const review = reviewOf(tide)
  return (
    <div className={styles["week"]}>
      <section aria-labelledby="pile-title">
        <header className={styles["bar"]}>
          <h2 id="pile-title">Week</h2>
          <span>Yellow planned, black focused</span>
        </header>
        <ol className={styles["pile"]}>
          {review.days.map((day) => (
            <SmallCard key={day.key} day={day} />
          ))}
          <li className={styles["sum"]}>
            <strong>{Math.round((review.focused / Math.max(1, review.planned)) * 100)}%</strong>
            of the plan punched, most of it on {weekday(review.best.date)}
          </li>
        </ol>
      </section>
      <section aria-labelledby="figures-title">
        <header className={styles["bar"]}>
          <h2 id="figures-title">Figures</h2>
        </header>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {review.days.map((day) => (
              <tr key={day.key}>
                <th scope="row">{day.isToday ? "Today" : weekday(day.date)}</th>
                <td>{hoursMinutes(day.planned)}</td>
                <td>{hoursMinutes(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{hoursMinutes(review.planned)}</td>
              <td>{hoursMinutes(review.focused)}</td>
              <td>
                {review.done}/{review.total}
              </td>
            </tr>
          </tfoot>
        </table>
        <table>
          <thead>
            <tr>
              <th scope="col">Kind</th>
              <th scope="col">Focus</th>
            </tr>
          </thead>
          <tbody>
            {review.categories.map(({ id, name, focused }) => (
              <tr key={id}>
                <th scope="row">
                  <Shape category={id} />
                  {name}
                </th>
                <td>{hoursMinutes(focused)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}

const Head = ({ tide }: { readonly tide: Tide }) => (
  <header className={styles["head"]}>
    <p className={styles["date"]}>
      {shortWeekday(tide.today)} {shortDate(tide.today)}
    </p>
    <dl>
      <div>
        <dt>Planned</dt>
        <dd>{hoursMinutes(tide.plannedToday)}</dd>
      </div>
      <div>
        <dt>Focused</dt>
        <dd>{hoursMinutes(tide.focusedToday)}</dd>
      </div>
      <div>
        <dt>Done</dt>
        <dd>
          {tide.tasks.filter((task) => task.done).length}/{tide.tasks.length}
        </dd>
      </div>
    </dl>
  </header>
)

const NARROW_VIEWS = [
  { value: "card", label: "Card" },
  { value: "queue", label: "Queue" },
  { value: "focus", label: "Focus" },
  { value: "week", label: "Week" },
] as const

const Page = () => {
  const tide = useTide()
  const narrow = useMedia("(max-width: 47.4375em)")
  const [view, setView] = useState<View>("card")
  const [line, setLine] = useState("")
  const field = useRef<HTMLInputElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const matrix = useRef<HTMLDivElement>(null)
  const queue = useRef<HTMLElement>(null)
  const focus = useRef<HTMLElement>(null)
  /** How far into its task the pointer took hold, in minutes. */
  const grab = useRef(0)

  const slotAt = (x: number, y: number) => {
    const box = matrix.current?.getBoundingClientRect()
    if (!box) return tide.dayStart
    const rows = (tide.dayEnd - tide.dayStart) / 60
    const row = Math.min(rows - 1, Math.max(0, Math.floor(((y - box.top) / box.height) * rows)))
    const column = Math.min(3, Math.max(0, Math.floor(((x - box.left) / box.width) * 4)))
    return tide.dayStart + row * 60 + column * STEP
  }
  const drag = useTaskDrag(
    tide,
    { day: card, waiting: queue, focus },
    {
      startAt: ({ x, y, fromDay }) => slotAt(x, y) - (fromDay ? grab.current : 0),
      onStart: () => setView("card"),
    },
  )
  if (tide.placement !== null && view !== "card") setView("card")

  const show = (next: "card" | "week") => setView(next)
  const pick = (text: string) => {
    setLine(text)
    field.current?.focus()
  }
  const dragged = tide.byId(drag.draggedId)
  const held = tide.timed ?? tide.selected

  const queuePanel = <Queue tide={tide} drag={drag} zone={queue} />
  const cardPanel = (
    <Card
      tide={tide}
      drag={drag}
      zone={card}
      matrix={matrix}
      slotAt={slotAt}
      onGrab={(event, task) => {
        grab.current = slotAt(event.clientX, event.clientY) - task.start
      }}
    />
  )
  const focusPanel = (
    <>
      <TimerPanel tide={tide} drag={drag} zone={focus} />
      <SelectedPanel tide={tide} />
    </>
  )
  const shown = narrow ? view : view === "week" ? "week" : "card"

  return (
    <Tabs.Root
      className={styles["page"]}
      render={<main />}
      value={shown}
      onValueChange={(value: View) => setView(value)}
    >
      <h1 className="visually-hidden">
        Tide, {weekday(tide.today)} {shortDate(tide.today)}
      </h1>
      <div className={styles["top"]}>
        <CommandLine tide={tide} value={line} onValue={setLine} field={field} show={show} />
        <Tabs.List className={styles["tabs"]} aria-label="Views">
          {NARROW_VIEWS.filter(({ value }) => narrow || value === "card" || value === "week").map(
            ({ value, label }) => (
              <Tabs.Tab key={value} value={value} className={styles["tab"]}>
                {label}
              </Tabs.Tab>
            ),
          )}
        </Tabs.List>
      </div>
      {narrow ? (
        <div className={styles["single"]}>
          <Tabs.Panel value="card" keepMounted className={styles["pane"]}>
            <Head tide={tide} />
            {cardPanel}
            {held === null ? null : (
              <div
                className={styles["held"]}
                data-task={held.id}
                data-running={tide.running || undefined}
              >
                <span className={styles["title"]}>{held.title}</span>
                <span className={styles["reading"]}>
                  {remainingReading(tide.remainingOf(held))}
                </span>
                <Button
                  className={styles["hard"]}
                  disabled={held.done}
                  focusableWhenDisabled
                  onClick={() => (tide.running ? tide.pause() : tide.start(held.id))}
                >
                  {tide.running ? "Pause" : tide.paused ? "Resume" : "Start"}
                </Button>
                <TaskMenu
                  key={held.id}
                  task={held}
                  tide={tide}
                  places={PLACES}
                  className={styles["dots"]}
                />
              </div>
            )}
          </Tabs.Panel>
          <Tabs.Panel value="queue" keepMounted className={styles["pane"]}>
            {queuePanel}
            <Commands onPick={pick} />
          </Tabs.Panel>
          <Tabs.Panel value="focus" keepMounted className={styles["pane"]}>
            {focusPanel}
          </Tabs.Panel>
          <Tabs.Panel value="week" className={styles["pane"]}>
            <Week tide={tide} />
          </Tabs.Panel>
        </div>
      ) : (
        <div>
          <Tabs.Panel value="card" keepMounted className={styles["board"]}>
            <div className={styles["left"]}>
              {queuePanel}
              <Commands onPick={pick} />
            </div>
            <div className={styles["middle"]}>
              <Head tide={tide} />
              {cardPanel}
            </div>
            <div className={styles["right"]}>{focusPanel}</div>
          </Tabs.Panel>
          <Tabs.Panel value="week">
            <Week tide={tide} />
          </Tabs.Panel>
        </div>
      )}
      {dragged === null ? null : (
        <div ref={drag.attachGhost} className={styles["ghost"]} aria-hidden="true">
          <Shape category={dragged.category} />
          <span className={styles["title"]}>{dragged.title}</span>
          {dragged.minutes / STEP} slots
        </div>
      )}
      <TaskDialog tide={tide} mark={(category) => <Shape category={category} />} />
    </Tabs.Root>
  )
}

/** Vision 4, Punch: the day as a punch card of quarter hours, driven by pointing or by typing. */
export const Punch = ({ fonts }: { readonly fonts: string }) => (
  <Stage className={`${styles["root"] ?? ""} ${fonts}`} name="Tide, Punch">
    <Page />
  </Stage>
)
