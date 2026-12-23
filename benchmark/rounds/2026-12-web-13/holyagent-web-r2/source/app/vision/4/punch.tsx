"use client"

import { Autocomplete } from "@base-ui/react/autocomplete"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { IconPlus, IconTableShortcut } from "@tabler/icons-react"
import Link from "next/link"
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useRef, useState } from "react"

import type { CategoryId, PastDay, Task } from "../../tide/data"
import {
  BEST_DAY,
  categoryName,
  DAY_END,
  DAY_START,
  STEP,
  TODAY,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_TOTALS,
} from "../../tide/data"
import {
  describeTask,
  Digits,
  DragGhost,
  Hidden,
  IconButton,
  MiniTimer,
  PlacingBar,
  SpeedToggle,
  taskActions,
  TimerControls,
} from "../../tide/parts"
import { TaskEditor, useEditor } from "../../tide/task-editor"
import { clockTime, countdown, duration, remaining, span } from "../../tide/time"
import { usePlacing } from "../../tide/use-placing"
import { type Tide, useTide } from "../../tide/use-tide"
import { COMMANDS, runCommand, suggest } from "./commands"
import { tight, typewriter, wide } from "./fonts"

import s from "./punch.module.css"

type View = "card" | "queue" | "timer" | "week"

const theme = `${wide.variable} ${tight.variable} ${typewriter.variable} ${s["theme"]}`
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 }, (_, index) => index + 6)
const QUARTERS = [0, 1, 2, 3] as const

const SHAPES: Readonly<Record<CategoryId, string>> = {
  deep: "M1 1H11V11H1Z",
  meeting: "M6 .5A5.5 5.5 0 1 1 6 11.5 5.5 5.5 0 1 1 6 .5Z",
  admin: "M6 .5 12 11.5H0Z",
  health: "M4 0H8V4H12V8H8V12H4V8H0V4H4Z",
  home: "M6 0 12 6 6 12 0 6Z",
}

/** The shape that stands for a kind of task: colour is kept for what is on the card. */
const Shape = ({ category }: { readonly category: CategoryId }) => (
  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" className={s["shape"]}>
    <path d={SHAPES[category]} />
  </svg>
)

/** One run of slots in one row of the card. */
interface Run {
  readonly row: number
  readonly column: number
  readonly length: number
  /** How many quarters of the task come before it. */
  readonly before: number
}

/** The runs a stretch of time takes on the card, one for each hour it touches. */
const runsOf = (start: number, minutes: number): ReadonlyArray<Run> => {
  const runs: Array<Run> = []
  let before = 0
  for (let at = start; at < start + minutes;) {
    const end = Math.min(start + minutes, (Math.floor(at / 60) + 1) * 60)
    const length = (end - at) / STEP
    runs.push({
      row: Math.floor((at - DAY_START) / 60) + 1,
      column: (at % 60) / STEP + 1,
      length,
      before,
    })
    before += length
    at = end
  }
  return runs
}

const place = ({ row, column, length }: Run) => ({
  gridRow: row + 1,
  gridColumn: `${column + 1} / span ${length}`,
})

const punchedOf = (task: Task) => Math.floor(task.focused / (STEP * 60) + 1e-6)
const two = (value: number) => String(value).padStart(2, "0")

/** Vision 4: a card of quarter-hours, punched out as they are focused, and a command line. */
export function Punch() {
  const tide = useTide({ toasts: false })
  const editor = useEditor()
  const [view, setView] = useState<View>("card")
  const [line, setLine] = useState("")
  const prompt = useRef<HTMLInputElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const grabbed = useRef(0)
  const press = useRef<{ readonly x: number; readonly y: number } | null>(null)
  const { selected, timed, totals, timer } = tide

  const minuteUnder = (x: number, y: number) => {
    const first = card.current?.querySelector("[data-cell='0']")?.getBoundingClientRect()
    const last = card.current?.querySelector("[data-cell='71']")?.getBoundingClientRect()
    if (first === undefined || last === undefined) return null
    if (y < first.top || y > last.bottom || x < first.left - 40 || x > last.right + 8) return null
    const row = Math.floor(((y - first.top) / (last.bottom - first.top)) * HOURS.length)
    const column = Math.floor(((x - first.left) / (last.right - first.left)) * QUARTERS.length)
    return DAY_START + row * 60 + Math.min(3, Math.max(0, column)) * STEP
  }

  const placing = usePlacing(tide, {
    taken: "refuse",
    onBegin: () => setView("card"),
    locate: (x, y) => {
      const minute = minuteUnder(x, y)
      return minute === null ? null : minute - grabbed.current
    },
  })
  const preview = placing.placing

  const holdItem = (task: Task) => (event: ReactPointerEvent<Element>) => {
    grabbed.current = 0
    placing.hold(task, true)(event)
  }
  const holdRun = (task: Task) => (event: ReactPointerEvent<Element>) => {
    const minute = minuteUnder(event.clientX, event.clientY)
    grabbed.current = minute === null || task.start === null ? 0 : minute - task.start
    press.current = { x: event.clientX, y: event.clientY }
    placing.hold(task, true)(event)
  }
  const releaseRun = (task: Task) => (event: ReactPointerEvent<Element>) => {
    const from = press.current
    press.current = null
    if (from !== null && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 5)
      tide.select(task.id)
  }

  const show = (next: "day" | "week") => setView(next === "week" ? "week" : "card")
  const run = () => {
    if (runCommand(line, { tide, show, edit: editor.edit })) setLine("")
  }

  const report =
    preview === null
      ? tide.message?.text
      : preview.toShelf
        ? `${preview.task.title}: back to the queue`
        : preview.start === null
          ? `${preview.task.title}: point at a slot`
          : preview.clash === undefined
            ? `${preview.task.title}: ${span(preview.start, preview.task.minutes)} is free`
            : `Slot taken by ${preview.clash.title}`
  const undo = preview === null ? tide.message?.undo : undefined

  return (
    <div className={`${theme} ${s["page"]}`} data-view={view}>
      <header className={s["line"]}>
        <Link href="/" prefetch={false} className={s["brand"]}>
          Tide
        </Link>
        <form
          className={s["command"]}
          onSubmit={(event) => {
            event.preventDefault()
            run()
          }}
        >
          <Autocomplete.Root
            items={[...suggest(line, tide)]}
            filter={null}
            value={line}
            onValueChange={setLine}
            openOnInputClick
          >
            <label htmlFor="v4-line">
              <span aria-hidden="true">&gt;</span>
              <Hidden>Command</Hidden>
            </label>
            <Autocomplete.Input
              id="v4-line"
              ref={prompt}
              className={s["prompt"]}
              placeholder="add Write notes 45m at 17:00"
              autoCapitalize="none"
              spellCheck={false}
            />
            <Autocomplete.Portal className={theme}>
              <Autocomplete.Positioner sideOffset={3} align="start" className={s["layer"]}>
                <Autocomplete.Popup className={s["suggestions"]}>
                  <Autocomplete.List>
                    {(phrase: string) => (
                      <Autocomplete.Item key={phrase} value={phrase} className={s["suggestion"]}>
                        {phrase}
                      </Autocomplete.Item>
                    )}
                  </Autocomplete.List>
                </Autocomplete.Popup>
              </Autocomplete.Positioner>
            </Autocomplete.Portal>
          </Autocomplete.Root>
          <button type="submit" className={s["run"]}>
            Run
          </button>
        </form>
        <div className={s["report"]}>
          <output>{report ?? "Ready"}</output>
          {undo === undefined ? null : (
            <button
              type="button"
              className={s["undo"]}
              onClick={() => {
                undo()
                tide.say("Undone")
              }}
            >
              Undo
            </button>
          )}
        </div>
        <ToggleGroup
          aria-label="View"
          className={s["views"]}
          value={[view === "week" ? "week" : "card"]}
          onValueChange={([next]) => {
            if (next !== undefined) setView(next)
          }}
        >
          <Toggle value="card" className={s["view"]}>
            Day
          </Toggle>
          <Toggle value="week" className={s["view"]}>
            Week
          </Toggle>
        </ToggleGroup>
      </header>

      <div className={s["title"]}>
        <h1 className={s["date"]}>
          <span aria-hidden="true">
            {TODAY.weekdayShort} {TODAY.day} {TODAY.monthShort}
          </span>
          <Hidden>
            {TODAY.weekday} {TODAY.day} {TODAY.month}
          </Hidden>
        </h1>
        <dl className={s["totals"]}>
          <div>
            <dt>Planned</dt>
            <dd>{duration(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{duration(totals.focused)}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done}/{totals.tasks}
            </dd>
          </div>
        </dl>
        <PlacingBar
          api={placing}
          place="Punch in"
          classes={{
            bar: s["placing"],
            text: s["placingText"],
            button: s["button"],
            primary: s["primary"],
          }}
        />
      </div>

      <ToggleGroup
        aria-label="Panel"
        className={s["tabs"]}
        value={[view]}
        onValueChange={([next]) => {
          if (next !== undefined) setView(next)
        }}
      >
        {(["card", "queue", "timer", "week"] as const).map((id) => (
          <Toggle key={id} value={id} className={s["view"]}>
            {id === "card" ? "Card" : id === "queue" ? "Queue" : id === "timer" ? "Timer" : "Week"}
          </Toggle>
        ))}
      </ToggleGroup>

      <main className={s["desk"]}>
        <section
          className={s["queue"]}
          aria-labelledby="v4-queue"
          data-shelf=""
          data-over={preview?.toShelf === true}
        >
          <div className={s["panelHead"]}>
            <h2 id="v4-queue">Queue</h2>
            <button type="button" className={s["button"]} onClick={editor.create}>
              <IconPlus size={16} stroke={2.5} aria-hidden="true" />
              New task
            </button>
          </div>
          <ul className={s["waiting"]}>
            {tide.waiting.map((task) => (
              <li
                key={task.id}
                data-selected={selected?.id === task.id}
                data-done={task.done}
                data-lifted={preview?.task.id === task.id}
                onPointerDown={holdItem(task)}
              >
                <button
                  type="button"
                  data-task={task.id}
                  aria-pressed={selected?.id === task.id}
                  className={s["waitingMain"]}
                  onClick={() => tide.select(task.id)}
                >
                  <Shape category={task.category} />
                  <span className={s["name"]}>{task.title}</span>
                  <Hidden>, {categoryName(task.category)}, </Hidden>
                  <span className={s["mono"]}>{duration(task.minutes)}</span>
                  {task.done ? <Hidden>, done</Hidden> : null}
                </button>
                <IconButton
                  label="Punch in"
                  detail={task.title}
                  icon={IconTableShortcut}
                  className={s["tool"]}
                  tipClass={`${theme} ${s["tip"]}`}
                  onClick={() => placing.begin(task)}
                />
              </li>
            ))}
          </ul>
          {tide.waiting.length === 0 ? (
            <p className={s["note"]}>
              The queue is empty. Drag a task back here to free its slots.
            </p>
          ) : null}
        </section>

        <section className={s["commands"]} aria-labelledby="v4-commands">
          <div className={s["panelHead"]}>
            <h2 id="v4-commands">Commands</h2>
          </div>
          <ul>
            {COMMANDS.map(({ verb, does }) => (
              <li key={verb}>
                <button
                  type="button"
                  onClick={() => {
                    setLine(verb === "stop" || verb === "week" ? verb : `${verb} `)
                    prompt.current?.focus()
                  }}
                >
                  <b>{verb}</b> {does}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className={s["cardPanel"]} aria-labelledby="v4-card">
          <h2 id="v4-card">
            <Hidden>Card of the day, 06:00 to 24:00</Hidden>
          </h2>
          <div className={s["card"]} ref={card}>
            <span className={s["corner"]} aria-hidden="true" />
            {QUARTERS.map((quarter) => (
              <span
                key={quarter}
                className={s["quarter"]}
                aria-hidden="true"
                style={{ gridRow: 1, gridColumn: quarter + 2 }}
              >
                :{two(quarter * STEP)}
              </span>
            ))}
            {HOURS.map((hour, row) => {
              const current = Math.floor(tide.now / 60) === hour
              return (
                <span
                  key={hour}
                  className={s["hour"]}
                  data-now={current}
                  aria-hidden={!current}
                  style={{ gridRow: row + 2, gridColumn: 1 }}
                >
                  {current ? <Hidden>Now </Hidden> : null}
                  {current ? clockTime(tide.now) : two(hour)}
                </span>
              )
            })}
            {HOURS.flatMap((hour, row) =>
              QUARTERS.map((quarter) => (
                <span
                  key={hour * 4 + quarter}
                  data-cell={row * 4 + quarter}
                  className={s["cell"]}
                  aria-hidden="true"
                  style={{ gridRow: row + 2, gridColumn: quarter + 2 }}
                />
              )),
            )}
            <ol className={s["tasks"]}>
              {tide.scheduled.map((task) => (
                <CardTask
                  key={`${task.id}-${task.start}`}
                  task={task}
                  selected={selected?.id === task.id}
                  lifted={preview?.task.id === task.id}
                  live={timer?.taskId === task.id && timer.running}
                  onPointerDown={holdRun(task)}
                  onPointerUp={releaseRun(task)}
                  onSelect={() => tide.select(task.id)}
                />
              ))}
            </ol>
            {preview !== null && preview.start !== null
              ? runsOf(preview.start, preview.task.minutes).map((part) => (
                  <span
                    key={part.row}
                    aria-hidden="true"
                    className={s["preview"]}
                    data-clash={preview.clash !== undefined}
                    style={place(part)}
                  />
                ))
              : null}
            <span
              className={s["now"]}
              aria-hidden="true"
              style={{ gridRow: Math.min(18, Math.floor((tide.now - DAY_START) / 60) + 1) + 1 }}
            >
              <span style={{ left: `${((tide.now % 60) / 60) * 100}%` }} />
            </span>
          </div>
        </section>

        <section className={s["timer"]} aria-labelledby="v4-timer">
          <div className={s["panelHead"]}>
            <h2 id="v4-timer">Timer</h2>
            <SpeedToggle tide={tide} className={s["button"]} />
          </div>
          {timed === undefined ? (
            <p className={s["note"]}>
              No task in the timer. Select one, or type start and its name.
            </p>
          ) : (
            <TimerPanel tide={tide} task={timed} />
          )}
        </section>

        <section className={s["selected"]} aria-labelledby="v4-selected">
          <div className={s["panelHead"]}>
            <h2 id="v4-selected">Selected</h2>
          </div>
          {selected === undefined ? (
            <p className={s["note"]}>Nothing is selected.</p>
          ) : (
            <>
              <h3 className={s["selectedName"]}>{selected.title}</h3>
              <p className={s["facts"]}>
                <Shape category={selected.category} />
                {categoryName(selected.category)}
                <span>
                  {selected.start === null
                    ? duration(selected.minutes)
                    : `${clockTime(selected.start)}–${clockTime(selected.start + selected.minutes)}`}
                </span>
              </p>
              <div className={s["actions"]}>
                {taskActions(selected, {
                  tide,
                  placing,
                  edit: editor.edit,
                  words: { place: "Punch in", unschedule: "To queue" },
                })
                  .filter(({ id }) => id !== "start")
                  .map(({ id, label, icon: Icon, run: act }) => (
                    <button key={id} type="button" className={s["button"]} onClick={act}>
                      <Icon size={16} stroke={2.25} aria-hidden="true" />
                      {label}
                    </button>
                  ))}
              </div>
            </>
          )}
        </section>

        <Week />
      </main>

      <MiniTimer
        tide={tide}
        onOpen={() => setView("timer")}
        classes={{
          strip: s["mini"],
          open: s["miniOpen"],
          primary: s["primary"],
          stop: s["button"],
        }}
      />

      <DragGhost api={placing} className={s["ghost"]} fit={false}>
        {preview?.task.title}
      </DragGhost>
      <TaskEditor
        tide={tide}
        editor={editor}
        classes={{ ...s, theme }}
        mark={(category) => <Shape category={category} />}
      />
    </div>
  )
}

/** A task on the card: a run of yellow slots for each hour, with its name in the longest one. */
function CardTask({
  task,
  selected,
  lifted,
  live,
  onPointerDown,
  onPointerUp,
  onSelect,
}: {
  readonly task: Task
  readonly selected: boolean
  readonly lifted: boolean
  readonly live: boolean
  readonly onPointerDown: (event: ReactPointerEvent<Element>) => void
  readonly onPointerUp: (event: ReactPointerEvent<Element>) => void
  readonly onSelect: () => void
}) {
  const runs = runsOf(task.start ?? DAY_START, task.minutes)
  const longest = runs.reduce((best, part) => (part.length > best.length ? part : best))
  const punched = punchedOf(task)
  return (
    <li
      className={s["task"]}
      data-done={task.done}
      data-lifted={lifted}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
    >
      {runs.map((part) => {
        const holes = (
          <span className={s["holes"]} aria-hidden="true">
            {Array.from({ length: part.length }, (_, index) => {
              const place = part.before + index
              return (
                <span
                  key={place}
                  data-hole={place < punched ? "out" : live && place === punched ? "next" : "in"}
                />
              )
            })}
          </span>
        )
        return part === longest ? (
          <button
            key={part.row}
            type="button"
            data-task={task.id}
            aria-pressed={selected}
            className={s["run2"]}
            data-single={part.length === 1}
            style={place(part)}
            onClick={onSelect}
          >
            <span className={s["runText"]}>
              <Shape category={task.category} />
              <span className={s["name"]}>{task.title}</span>
              <Hidden>, {describeTask(task)}</Hidden>
            </span>
            {holes}
          </button>
        ) : (
          <span
            key={part.row}
            aria-hidden="true"
            data-selected={selected}
            className={s["run2"]}
            style={place(part)}
          >
            {holes}
          </span>
        )
      })}
    </li>
  )
}

/** The readout: the time left, and the slots punched out of the slots planned. */
function TimerPanel({ tide, task }: { readonly tide: Tide; readonly task: Task }) {
  const slots = task.minutes / STEP
  const punched = punchedOf(task)
  const live = tide.running && tide.timer?.taskId === task.id
  return (
    <>
      <h3 className={s["timerName"]}>{task.title}</h3>
      <div style={{ "--digits": countdown(remaining(task)).length - 1 } as CSSProperties}>
        <Digits seconds={remaining(task)} className={s["numerals"]} />
      </div>
      <p className={s["slots"]}>
        <span className={s["slotRow"]} aria-hidden="true">
          {Array.from({ length: slots }, (_, index) => (
            <span
              key={index}
              data-hole={index < punched ? "out" : live && index === punched ? "next" : "in"}
            />
          ))}
        </span>
        <span>
          {two(punched)}/{two(slots)} slots punched
        </span>
        <output>{tide.finished?.id === task.id ? "Time is up" : ""}</output>
      </p>
      <div className={s["controls"]}>
        <TimerControls
          tide={tide}
          task={task}
          classes={{ primary: s["primary"], stop: s["button"] }}
          size={18}
        />
      </div>
    </>
  )
}

/** A past day as a small card: yellow where it was planned, a hole where it was focused. */
function SmallCard({ day }: { readonly day: PastDay }) {
  const planned = new Set<number>()
  const punched = new Set<number>()
  for (const task of day.tasks) {
    const first = (task.start - DAY_START) / STEP
    for (let index = 0; index < task.planned / STEP; index += 1) planned.add(first + index)
    for (let index = 0; index < Math.round(task.focused / STEP); index += 1)
      punched.add(first + index)
  }
  return (
    <svg viewBox="0 0 80 180" aria-hidden="true" className={s["small"]}>
      {Array.from({ length: 72 }, (_, index) => (
        <g key={index} transform={`translate(${(index % 4) * 20} ${Math.floor(index / 4) * 10})`}>
          <rect
            width={20}
            height={10}
            className={planned.has(index) ? s["smallPlanned"] : s["smallEmpty"]}
          />
          {punched.has(index) ? (
            <rect x={4} y={2.5} width={12} height={5} className={s["smallHole"]} />
          ) : null}
        </g>
      ))}
    </svg>
  )
}

/** Last week: a card for each day, with the figures in a table beside them. */
function Week() {
  return (
    <section className={s["week"]} aria-labelledby="v4-week">
      <div className={s["pile"]}>
        <div className={s["weekTitle"]}>
          <h2 id="v4-week">Last week</h2>
          <p>{WEEK_TOTALS.range}</p>
          <p className={s["key"]}>
            <span data-key="planned">Planned</span>
            <span data-key="punched">Focused</span>
          </p>
        </div>
        {WEEK.map((day) => (
          <div key={day.id} className={s["dayCard"]} data-best={day.id === BEST_DAY.id}>
            <h3>
              {day.short} {day.day}
            </h3>
            <SmallCard day={day} />
          </div>
        ))}
      </div>
      <div className={s["figures"]}>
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
            {WEEK.map((day) => (
              <tr key={day.id}>
                <th scope="row">{day.weekday}</th>
                <td>{duration(day.planned)}</td>
                <td>{duration(day.focused)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Week</th>
              <td>{duration(WEEK_TOTALS.planned)}</td>
              <td>{duration(WEEK_TOTALS.focused)}</td>
              <td>
                {WEEK_TOTALS.done}/{WEEK_TOTALS.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <h3>By kind</h3>
        <ul>
          {WEEK_CATEGORIES.map(({ id, name, focused }) => (
            <li key={id}>
              <Shape category={id} />
              {name}
              <span>{duration(focused)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
