"use client"

import {
  IconArrowBackUp,
  IconArrowsMove,
  IconCheck,
  IconPencil,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react"
import { type CSSProperties, useRef, useState } from "react"

import { type Category, CATEGORY_NAME, DAY_START, type Task } from "../../tide/data"
import { TaskEditor, useEditor } from "../../tide/editor"
import { NoticeBar, PlaceBar, SpeedToggle } from "../../tide/parts"
import { focusTask, type Placing, PlaceSlider, placementText, usePlacing } from "../../tide/placing"
import { remaining, type Scheduled, type Tide, useTide } from "../../tide/store"
import {
  clock,
  countdown,
  dateParts,
  HOURS,
  lastWeek,
  length,
  type PastDay,
  useToday,
  weekTotals,
} from "../../tide/time"
import { COMMANDS, runCommand, type View } from "./command"

import styles from "./punch.module.css"

const SHAPES: Readonly<Record<Category, string>> = {
  deep: "M1 1H11V11H1Z",
  meeting: "M6 .5A5.5 5.5 0 1 1 6 11.5A5.5 5.5 0 1 1 6 .5Z",
  admin: "M6 .5L11.8 11.2H.2Z",
  health: "M4 .5H8V4H11.5V8H8V11.5H4V8H.5V4H4Z",
  home: "M6 0L12 6L6 12L0 6Z",
}

function Shape({ category }: { readonly category: Category }) {
  return (
    <svg className={styles.shape} viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <path d={SHAPES[category]} />
    </svg>
  )
}

const slots = (minutes: number) => Math.round(minutes / 15)
const slotOf = (minute: number) => (minute - DAY_START) / 15

interface Run {
  readonly row: number
  readonly from: number
  readonly to: number
  /** How many slots of the task lie before this run. */
  readonly before: number
}

/** A task as runs of slots, one for each hour it touches, and which of them has room for its name. */
const runsOf = (start: number, duration: number) => {
  const first = slotOf(start)
  const end = first + slots(duration)
  const runs: Array<Run> = []
  for (let slot = first; slot < end;) {
    const row = Math.floor(slot / 4)
    const to = Math.min(end, (row + 1) * 4)
    runs.push({ row, from: slot - row * 4, to: to - row * 4, before: slot - first })
    slot = to
  }
  const main = runs.reduce(
    (best, run, index) =>
      run.to - run.from > (runs[best]?.to ?? 0) - (runs[best]?.from ?? 0) ? index : best,
    0,
  )
  return { runs, main }
}

const cell = (run: Run): CSSProperties => ({
  gridArea: `${run.row + 1} / ${run.from + 2} / auto / ${run.to + 2}`,
  "--span": run.to - run.from,
})

/** Vision 4, Punch: the day is a card of quarter-hour slots, driven by pointer or by command. */
export function Punch({ builtOn, fonts }: { readonly builtOn: string; readonly fonts: string }) {
  const tide = useTide("queue")
  const editor = useEditor()
  const today = useToday(builtOn)
  const [view, setView] = useState<View>("day")
  const [line, setLine] = useState("")
  const [past, setPast] = useState<{ readonly lines: ReadonlyArray<string>; readonly at: number }>({
    lines: [],
    at: 0,
  })
  const prompt = useRef<HTMLInputElement>(null)
  const queue = useRef<HTMLElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const theme = `${styles.theme} ${fonts}`

  const placing = usePlacing({
    tide,
    minuteAt: (x, y) => {
      const box = card.current?.getBoundingClientRect()
      const first = card.current?.querySelector("[data-cell]")?.getBoundingClientRect()
      if (box === undefined || first === undefined) return null
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return null
      const column = Math.min(3, Math.max(0, Math.floor((x - first.left) / first.width)))
      const row = Math.min(17, Math.floor(((y - box.top) / box.height) * 18))
      return DAY_START + row * 60 + column * 15
    },
    overTray: (x, y) => {
      const box = queue.current?.getBoundingClientRect()
      return box !== undefined && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
    },
    settle: { duration: 150, easing: "steps(3, end)" },
  })

  const submit = () => {
    if (line.trim() === "") return
    runCommand(line, tide, setView)
    const lines = [...past.lines, line]
    setPast({ lines, at: lines.length })
    setLine("")
  }

  const recall = (by: number) => {
    const at = Math.min(past.lines.length, Math.max(0, past.at + by))
    setPast({ ...past, at })
    setLine(past.lines[at] ?? "")
  }

  const date = dateParts(today)
  const { totals } = tide

  return (
    <main className={`${theme} ${styles.root}`} data-view={view}>
      <div className={styles.bar}>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <label htmlFor="command">Command</label>
          <input
            ref={prompt}
            id="command"
            value={line}
            placeholder="add Call mum 45m 14:45"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => setLine(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
              event.preventDefault()
              recall(event.key === "ArrowUp" ? -1 : 1)
            }}
          />
          <button type="submit">Run</button>
        </form>
        <div className={styles.views}>
          <button type="button" aria-pressed={view === "day"} onClick={() => setView("day")}>
            Day
          </button>
          <button type="button" aria-pressed={view === "week"} onClick={() => setView("week")}>
            Week
          </button>
          <SpeedToggle tide={tide} className={styles.speed} />
        </div>
        <NoticeBar tide={tide} className={styles.reply} />
      </div>

      <header className={styles.date}>
        <h1>
          {date.weekdayShort} {date.day} {date.monthShort}
        </h1>
      </header>
      <dl className={styles.totals}>
        <div>
          <dt>Slots planned</dt>
          <dd>{slots(totals.planned)}</dd>
        </div>
        <div>
          <dt>Slots punched</dt>
          <dd>{Math.floor(totals.focused / 15 + 1e-6)}</dd>
        </div>
        <div>
          <dt>Tasks done</dt>
          <dd>
            {totals.done}/{totals.count}
          </dd>
        </div>
      </dl>

      {view === "week" ? (
        <Week days={lastWeek(today)} />
      ) : (
        <>
          <section
            ref={queue}
            className={styles.queue}
            aria-labelledby="queue-title"
            data-over={placing.placement?.overTray === true ? "" : undefined}
          >
            <div className={styles.head}>
              <h2 id="queue-title">Queue</h2>
              <button type="button" onClick={editor.add}>
                <IconPlus aria-hidden="true" size={18} stroke={3} /> Add task
              </button>
            </div>
            <ul>
              {tide.waiting.map((task) => (
                <li key={task.id} data-block={task.id}>
                  <button
                    type="button"
                    id={`task-${task.id}`}
                    className={styles.ticket}
                    data-done={task.done ? "" : undefined}
                    data-lifted={placing.placement?.taskId === task.id ? "" : undefined}
                    aria-pressed={tide.selectedId === task.id}
                    onClick={() => tide.select(task.id)}
                    {...placing.handle(task)}
                  >
                    <Shape category={task.category} />
                    <strong>{task.title}</strong>
                    <span>
                      {slots(task.duration)} {slots(task.duration) === 1 ? "slot" : "slots"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {tide.waiting.length === 0 ? (
              <p>The queue is empty. Drop a task here to unpunch it.</p>
            ) : null}
          </section>

          <section className={styles.commands} aria-labelledby="commands-title">
            <h2 id="commands-title">Commands</h2>
            <ul>
              {COMMANDS.map(({ phrase, does }) => (
                <li key={phrase}>
                  <button
                    type="button"
                    onClick={() => {
                      setLine(phrase)
                      prompt.current?.focus()
                    }}
                  >
                    <code>{phrase}</code> <span>{does}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles.card} aria-label="The card of today">
            <div className={styles.quarters} aria-hidden="true">
              {["Hour", ":00", ":15", ":30", ":45"].map((name) => (
                <span key={name}>{name}</span>
              ))}
            </div>
            <Card tide={tide} placing={placing} card={card} />
          </section>

          <TimerPanel tide={tide} />
          <Selected tide={tide} placing={placing} onEdit={editor.edit} />
        </>
      )}

      {placing.dragging && placing.placement !== null ? (
        <div ref={placing.ghostRef} className={styles.ghost} aria-hidden="true">
          <Shape category={placing.placement.task.category} />
          <strong>{placing.placement.task.title}</strong>
          <span>
            {placing.placement.conflict !== undefined
              ? "Taken"
              : placing.placement.start === null
                ? ""
                : clock(placing.placement.start)}
          </span>
        </div>
      ) : null}
      <TaskEditor
        tide={tide}
        editor={editor}
        className={`${theme} ${styles.dialog}`}
        backdropClassName={styles.veil}
        mark={Shape}
        onAdded={focusTask}
      />
    </main>
  )
}

interface Shared {
  readonly tide: Tide
  readonly placing: Placing
}

function Card({
  tide,
  placing,
  card,
}: Shared & { readonly card: React.RefObject<HTMLDivElement | null> }) {
  const current = Math.floor(slotOf(tide.now))
  const hour = Math.floor(tide.now / 60)
  return (
    <div ref={card} className={styles.matrix}>
      {HOURS.map((value, row) => (
        <span
          key={value}
          className={styles.hour}
          style={{ gridArea: `${row + 1} / 1` }}
          data-now={value === hour ? "" : undefined}
          aria-hidden="true"
        >
          {value === hour ? clock(tide.now) : String(value).padStart(2, "0")}
        </span>
      ))}
      {Array.from({ length: 72 }, (_, slot) => (
        <i
          key={slot}
          data-cell=""
          data-now={slot === current ? "" : undefined}
          style={{ gridArea: `${Math.floor(slot / 4) + 1} / ${(slot % 4) + 2}` }}
          aria-hidden="true"
        />
      ))}
      <ol aria-label="Scheduled tasks">
        {tide.scheduled.map((task) => (
          <Punched key={task.id} task={task} tide={tide} placing={placing} />
        ))}
      </ol>
      <Preview placing={placing} />
      <PlaceBar placing={placing} className={styles.placeBar} />
    </div>
  )
}

/** The holes of a run: solid when punched, the one in progress filled in steps. */
function Holes({ run, focused }: { readonly run: Run; readonly focused: number }) {
  return (
    <span className={styles.holes} aria-hidden="true">
      {Array.from({ length: run.to - run.from }, (_, index) => {
        const part = Math.min(1, Math.max(0, (focused + 1e-6) / 15 - run.before - index))
        return (
          <i
            key={index}
            data-punched={part === 1 ? "" : undefined}
            style={{ "--part": Math.floor(part * 5) / 5 }}
          />
        )
      })}
    </span>
  )
}

function Punched({ task, tide, placing }: Shared & { readonly task: Scheduled }) {
  const { runs, main } = runsOf(task.start, task.duration)
  const state = {
    "data-done": task.done ? "" : undefined,
    "data-live": tide.running && tide.active?.id === task.id ? "" : undefined,
    "data-lifted": placing.placement?.taskId === task.id ? "" : undefined,
    "data-selected": tide.selectedId === task.id ? "" : undefined,
  }
  return (
    <li>
      {runs.map((run, index) => {
        const edges = {
          "data-first": index === 0 ? "" : undefined,
          "data-last": index === runs.length - 1 ? "" : undefined,
        }
        const common = {
          className: styles.run,
          style: cell(run),
          ...state,
          ...edges,
          onClick: () => tide.select(task.id),
          ...placing.handle(task),
        }
        return index === main ? (
          <button
            key="main"
            type="button"
            id={`task-${task.id}`}
            data-block={task.id}
            aria-pressed={tide.selectedId === task.id}
            {...common}
          >
            <Holes run={run} focused={task.focused} />
            <span className={styles.label}>
              <Shape category={task.category} />
              <strong>{task.title}</strong>
              <span className="tide-hidden">
                , {clock(task.start)} to {clock(task.start + task.duration)}
                {task.done ? ", done" : ""}
              </span>
            </span>
          </button>
        ) : (
          <div key={run.row} aria-hidden="true" {...common}>
            <Holes run={run} focused={task.focused} />
          </div>
        )
      })}
    </li>
  )
}

function Preview({ placing }: { readonly placing: Placing }) {
  const { placement } = placing
  if (placement === null || placement.start === null) return null
  const { runs, main } = runsOf(placement.start, placement.task.duration)
  const conflict = placement.conflict === undefined ? undefined : ""
  return runs.map((run, index) =>
    index === main && placement.mode === "keys" ? (
      <PlaceSlider
        key="main"
        placing={placing}
        placement={placement}
        className={styles.preview}
        style={cell(run)}
        rowStep={60}
      >
        <span>{placementText(placement)}</span>
      </PlaceSlider>
    ) : (
      <div
        key={run.row}
        className={styles.preview}
        style={cell(run)}
        data-conflict={conflict}
        aria-hidden="true"
      />
    ),
  )
}

const STATUS = {
  idle: "Ready",
  running: "Punching",
  paused: "Paused",
  finished: "Time is up",
} as const

function TimerPanel({ tide }: { readonly tide: Tide }) {
  const { focus: task, timer } = tide
  const planned = task === null ? 0 : slots(task.duration)
  const punched = task === null ? 0 : Math.floor(task.focused / 15 + 1e-6)
  return (
    <section className={styles.timer} aria-labelledby="timer-title" data-status={timer.status}>
      <div className={styles.head}>
        <h2 id="timer-title">Timer</h2>
        <span>{task === null ? "No task" : task.done ? "Done" : STATUS[timer.status]}</span>
      </div>
      <p
        className={styles.numerals}
        role="timer"
        aria-label={task === null ? "No task selected" : `${countdown(remaining(task))} left`}
      >
        {task === null ? "--:--" : countdown(remaining(task))}
      </p>
      {task === null ? (
        <p className={styles.tally}>Select a task on the card or in the queue.</p>
      ) : (
        <>
          <div className={styles.tally}>
            <Holes run={{ row: 0, from: 0, to: planned, before: 0 }} focused={task.focused} />
            <p>
              {punched} of {planned} {planned === 1 ? "slot" : "slots"} punched
            </p>
          </div>
          <p className={styles.running}>
            <Shape category={task.category} /> {task.title}
          </p>
          <div className={styles.keys}>
            {timer.status === "running" ? (
              <button type="button" data-main="" onClick={tide.pause}>
                <IconPlayerPauseFilled aria-hidden="true" size={18} /> Pause
              </button>
            ) : timer.status === "finished" ? (
              <button type="button" data-main="" onClick={() => tide.toggleDone(task.id)}>
                <IconCheck aria-hidden="true" size={20} stroke={3} /> Mark done
              </button>
            ) : (
              <button
                type="button"
                data-main=""
                disabled={task.done || remaining(task) === 0}
                onClick={() => tide.start(task.id)}
              >
                <IconPlayerPlayFilled aria-hidden="true" size={18} />
                {timer.status === "paused" ? "Resume" : "Start"}
              </button>
            )}
            <button type="button" disabled={tide.active === null} onClick={tide.stop}>
              <IconPlayerStopFilled aria-hidden="true" size={18} /> Stop
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function Selected({ tide, placing, onEdit }: Shared & { readonly onEdit: (task: Task) => void }) {
  const { selected: task } = tide
  return (
    <section className={styles.selected} aria-labelledby="selected-title">
      <h2 id="selected-title">Selected task</h2>
      {task === null ? (
        <p>Nothing is selected.</p>
      ) : (
        <>
          <h3>{task.title}</h3>
          <p>
            {CATEGORY_NAME[task.category]}, {length(task.duration)}
            <br />
            {task.start === null
              ? "In the queue"
              : `On the card ${clock(task.start)}-${clock(task.start + task.duration)}`}
          </p>
          <div className={styles.keys}>
            <button type="button" onClick={() => tide.toggleDone(task.id)}>
              <IconCheck aria-hidden="true" size={18} stroke={2.5} />
              <span>{task.done ? "Reopen" : "Done"}</span>
            </button>
            <button type="button" disabled={task.done} onClick={() => placing.begin(task)}>
              <IconArrowsMove aria-hidden="true" size={18} stroke={2.5} />
              <span>{task.start === null ? "Punch in" : "Move"}</span>
            </button>
            <button
              type="button"
              disabled={task.start === null}
              onClick={() => {
                tide.unplace(task.id)
                focusTask(task.id)
              }}
            >
              <IconArrowBackUp aria-hidden="true" size={18} stroke={2.5} />
              <span>To queue</span>
            </button>
            <button type="button" onClick={() => tide.extend(task.id)}>
              <IconPlus aria-hidden="true" size={18} stroke={2.5} />
              <span>1 slot</span>
            </button>
            <button type="button" onClick={() => onEdit(task)}>
              <IconPencil aria-hidden="true" size={18} stroke={2.5} />
              <span>Edit</span>
            </button>
            <button type="button" onClick={() => tide.remove(task.id)}>
              <IconTrash aria-hidden="true" size={18} stroke={2.5} />
              <span>Remove</span>
            </button>
          </div>
        </>
      )}
    </section>
  )
}

/** One day of last week as a small card: yellow where it was planned, a hole where it was focused. */
function SmallCard({ day }: { readonly day: PastDay }) {
  const cells = day.tasks.flatMap((task) =>
    Array.from({ length: slots(task.planned) }, (_, index) => ({
      slot: slotOf(task.start) + index,
      punched: index < slots(task.focused),
    })),
  )
  return (
    <svg viewBox="0 0 80 78" aria-hidden="true">
      {Array.from({ length: 72 }, (_, slot) => {
        const x = (slot % 4) * 20
        const y = Math.floor(slot / 4) * 4.25 + 0.75
        const planned = cells.find((candidate) => candidate.slot === slot)
        return (
          <g key={slot}>
            {planned === undefined ? null : (
              <rect className={styles.planned} x={x} y={y} width="20" height="4.25" />
            )}
            <rect
              className={planned?.punched === true ? styles.hole : styles.blank}
              x={x + 4}
              y={y + 1.1}
              width="12"
              height="2.05"
              rx="1.02"
            />
          </g>
        )
      })}
    </svg>
  )
}

function Week({ days }: { readonly days: ReadonlyArray<PastDay> }) {
  const totals = weekTotals(days)
  return (
    <>
      <section className={styles.pile} aria-labelledby="pile-title">
        <h2 id="pile-title">Last week</h2>
        <ul>
          {days.map((day, index) => (
            <li key={day.iso} style={{ "--order": index }}>
              <h3>
                {day.short} <span>{day.date}</span>
              </h3>
              <SmallCard day={day} />
              <p>
                {slots(day.focused)} of {slots(day.planned)} punched
              </p>
            </li>
          ))}
          <li className={styles.whole} style={{ "--order": 7 }}>
            <strong>{Math.round((totals.focused / totals.planned) * 100)}%</strong>
            <p>of the week&rsquo;s plan was punched</p>
          </li>
        </ul>
      </section>
      <section className={styles.figures} aria-labelledby="figures-title">
        <h2 id="figures-title">Figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Focus</th>
              <th scope="col">Plan</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.iso}>
                <th scope="row">{day.short}</th>
                <td>{hours(day.focused)}</td>
                <td>{hours(day.planned)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{hours(totals.focused)}</td>
              <td>{hours(totals.planned)}</td>
              <td>
                {totals.done}/{totals.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
    </>
  )
}

const hours = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`
