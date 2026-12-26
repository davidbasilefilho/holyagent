"use client"

import { Button } from "@base-ui/react/button"
import { IconCheck, IconGripVertical, IconPlus, IconTablePlus } from "@tabler/icons-react"
import localFont from "next/font/local"
import { type KeyboardEvent, type RefObject, type SyntheticEvent, useRef, useState } from "react"

import {
  BEST_DAY,
  type CategoryId,
  categoryName,
  clashOf,
  clock,
  DAY_MINUTES,
  DAY_START,
  HARDEST_DAY,
  HOURS,
  isScheduled,
  leftOf,
  length,
  type PastDay,
  percent,
  type ScheduledTask,
  shareOf,
  span,
  STEP,
  timer,
  TODAY,
  WEEK,
  WEEK_CATEGORIES,
  WEEK_NAME,
  WEEK_TOTALS,
} from "../../../lib/tide/model"
import {
  Digits,
  FastClock,
  FocusControls,
  Hidden,
  IconButton,
  RunningElsewhere,
  type Styles,
  Tide,
  useFocusTask,
  useTaskActions,
  useTide,
} from "../../../lib/tide/ui"
import { clashText, type Planner, usePlanner } from "../../../lib/tide/use-planner"
import { useView } from "../../../lib/tide/use-view"
import { COMMANDS, readCommand } from "./command"

import sheet from "./vision.module.css"

const grotesque = localFont({
  src: "../../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  variable: "--grotesque",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
})
const typewriter = localFont({
  src: [
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2",
      weight: "700",
    },
  ],
  variable: "--typewriter",
})

const styles: Styles = {
  ...sheet,
  theme: `${sheet["theme"]} ${grotesque.variable} ${typewriter.variable}`,
}

const SHAPES: Readonly<Record<CategoryId, string>> = {
  craft: "M2 2H14V14H2Z",
  people: "M8 1.5A6.5 6.5 0 1 1 7.99 1.5Z",
  errands: "M8 1.5L15 14H1Z",
  body: "M8 0.5L15.5 8L8 15.5L0.5 8Z",
  study: "M5.5 1H10.5V5.5H15V10.5H10.5V15H5.5V10.5H1V5.5H5.5Z",
}

function Shape({ id }: { readonly id: CategoryId }) {
  return (
    <svg className={styles.shape} viewBox="0 0 16 16" aria-hidden="true">
      <path d={SHAPES[id]} />
    </svg>
  )
}

const QUARTERS = [0, 15, 30, 45] as const

interface Piece {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** The first of the task's slots that this piece holds. */
  readonly first: number
}

/** The runs of cells a task takes on the card, one for each hour it touches. */
const piecesOf = (start: number, minutes: number) => {
  const pieces: Array<Piece> = []
  let slot = (start - DAY_START) / STEP
  const end = slot + minutes / STEP
  const from = slot
  while (slot < end) {
    const column = slot % 4
    const slots = Math.min(4 - column, end - slot)
    pieces.push({ row: Math.floor(slot / 4), column, slots, first: slot - from })
    slot += slots
  }
  return pieces
}

const place = ({ row, column, slots }: Piece) => ({
  top: `${(row / HOURS.length) * 100}%`,
  left: `${column * 25}%`,
  width: `${slots * 25}%`,
  height: `${100 / HOURS.length}%`,
})

/** How far slot `index` of a task is punched, in fifths: it fills in hard steps, not evenly. */
const punchOf = (focused: number, index: number) =>
  Math.floor(Math.min(1, Math.max(0, focused / (STEP * 60) - index)) * 5) / 5

function Punched({ task }: { readonly task: ScheduledTask }) {
  const { planner } = useTide()
  const pieces = piecesOf(task.start, task.minutes)
  const longest = Math.max(...pieces.map(({ slots }) => slots))
  // The name goes on the first piece with room for it, two cells or as many as there are.
  const titled = pieces.findIndex(({ slots }) => slots >= Math.min(2, longest))
  const running = planner.running?.id === task.id && !planner.paused
  const choose = { onClick: () => planner.select(task.id) }
  return (
    <li
      className={styles.punched}
      data-done={task.done}
      data-running={running}
      data-selected={planner.selectedId === task.id}
      {...planner.dragProps(task)}
    >
      {pieces.map((piece, index) => {
        const holes = Array.from({ length: piece.slots }, (_, hole) => (
          <span key={hole} className={styles.hole}>
            <span style={{ transform: `scaleX(${punchOf(task.focused, piece.first + hole)})` }} />
          </span>
        ))
        return index === titled ? (
          <button
            key={piece.row}
            type="button"
            className={styles.piece}
            style={place(piece)}
            data-focus={task.id}
            aria-pressed={planner.selectedId === task.id}
            {...choose}
          >
            <span className={styles.pieceName}>
              <Shape id={task.category} />
              {task.done ? <IconCheck aria-hidden="true" size={16} stroke={3} /> : null}
              <span>{task.title}</span>
            </span>
            <Hidden>
              {span(task)}, {categoryName(task.category)}, {percent(shareOf(task))} focused
              {task.done ? ", done" : ""}
              {running ? ", timer running" : ""}
            </Hidden>
            {holes}
          </button>
        ) : (
          <span
            key={piece.row}
            className={styles.piece}
            style={place(piece)}
            aria-hidden="true"
            {...choose}
          >
            {holes}
          </span>
        )
      })}
    </li>
  )
}

function Card({ slots }: { readonly slots: RefObject<HTMLDivElement | null> }) {
  const { planner } = useTide()
  const { minute, preview } = planner
  const row = Math.floor((minute - DAY_START) / 60)
  return (
    <section className={styles.card} aria-labelledby="card-title">
      <header className={styles.quarters}>
        <h2 id="card-title">Card</h2>
        {QUARTERS.map((quarter) => (
          <span key={quarter} aria-hidden="true">
            :{String(quarter).padStart(2, "0")}
          </span>
        ))}
      </header>
      <div className={styles.rows}>
        <div className={styles.labels} aria-hidden="true">
          {HOURS.map((hour, index) => (
            <span key={hour} data-now={index === row}>
              {index === row ? clock(minute) : clock(hour * 60)}
            </span>
          ))}
        </div>
        <div className={styles.slots} ref={slots}>
          <div className={styles.blank} aria-hidden="true">
            {HOURS.flatMap((hour) =>
              QUARTERS.map((quarter) => (
                <span key={`${hour}:${quarter}`} className={styles.hole} />
              )),
            )}
          </div>
          <ol aria-label="Scheduled tasks">
            {planner.scheduled.map((task) => (
              <Punched key={task.id} task={task} />
            ))}
          </ol>
          {preview === null
            ? null
            : piecesOf(preview.start, preview.minutes).map((piece, index) => (
                <span
                  key={piece.row}
                  className={styles.preview}
                  style={place(piece)}
                  data-preview={index === 0 ? "" : undefined}
                  data-clash={preview.clash !== undefined}
                  aria-hidden="true"
                >
                  {index === 0 ? (
                    <span data-late={piece.column > 1}>
                      {preview.clash === undefined ? span(preview) : clashText(preview.clash)}
                    </span>
                  ) : null}
                </span>
              ))}
          <span
            className={styles.now}
            style={{
              top: `${(row / HOURS.length) * 100}%`,
              left: `${((minute % 60) / 60) * 100}%`,
              height: `${100 / HOURS.length}%`,
            }}
          >
            <Hidden>It is {clock(minute)}</Hidden>
          </span>
        </div>
      </div>
    </section>
  )
}

function Queue() {
  const { planner } = useTide()
  const { waiting } = planner
  return (
    <section className={styles.queue} aria-labelledby="queue-title" data-shelf="">
      <header className={styles.head}>
        <h2 id="queue-title">Queue</h2>
        <span>{waiting.length}</span>
        <IconButton label="New task" icon={IconPlus} onClick={planner.openAdd} />
      </header>
      {waiting.length === 0 ? (
        <p className={styles.empty}>Queue empty. Type add, or drag a task off the card.</p>
      ) : (
        <ul>
          {waiting.map((task) => (
            <li
              key={task.id}
              data-done={task.done}
              data-selected={planner.selectedId === task.id}
              {...planner.dragProps(task)}
            >
              <span className={styles.grip} data-grip="" aria-hidden="true">
                <IconGripVertical size={18} stroke={2} />
              </span>
              <button
                type="button"
                data-focus={task.id}
                aria-pressed={planner.selectedId === task.id}
                onClick={() => planner.select(task.id)}
              >
                <span className={styles.queueName}>{task.title}</span>
                <span className={styles.queueMeta}>
                  <Shape id={task.category} />
                  {length(task.minutes)} {categoryName(task.category).toLowerCase()}
                  {task.done ? ", done" : ""}
                </span>
              </button>
              <IconButton
                label={`Schedule ${task.title}`}
                icon={IconTablePlus}
                onClick={() => planner.beginPlacing(task)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const ACTIONS = ["done", "place", "back", "edit", "remove"] as const

function Timer() {
  const { task, state } = useFocusTask()
  const actionsOf = useTaskActions()
  const actions = task === undefined ? {} : actionsOf(task)
  const slots = (task?.minutes ?? 0) / STEP
  const left = task === undefined ? "00:00" : timer(leftOf(task))
  return (
    <section className={styles.timer} aria-labelledby="timer-title">
      <header className={styles.head}>
        <h2 id="timer-title">Timer</h2>
        <RunningElsewhere />
      </header>
      <p className={styles.count} role="timer" data-state={state} data-long={left.length > 5}>
        <Digits text={left} />
      </p>
      {task === undefined ? (
        <p className={styles.empty}>No task selected. Pick one, or type start and its name.</p>
      ) : (
        <>
          <div className={styles.run}>
            <div className={styles.tally} aria-hidden="true">
              {Array.from({ length: slots }, (_, index) => (
                <span key={index}>
                  <span style={{ transform: `scaleX(${punchOf(task.focused, index)})` }} />
                </span>
              ))}
            </div>
            <p>
              {Math.floor(task.focused / (STEP * 60))} of {slots} slots punched
            </p>
          </div>
          <FocusControls className={styles.controls} />
          <div className={styles.chosen}>
            <h3>{task.title}</h3>
            <p>
              <Shape id={task.category} />
              {categoryName(task.category)}
            </p>
            <p>{isScheduled(task) ? span(task) : "In the queue"}</p>
          </div>
          <ul className={styles.actions}>
            {ACTIONS.map((key) => {
              const action = actions[key]
              if (action === undefined) return null
              return (
                <li key={key}>
                  <Button onClick={action.run}>
                    <action.icon aria-hidden="true" size={18} stroke={2} />
                    {action.name}
                  </Button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <FastClock />
    </section>
  )
}

/** Runs one typed line, and says what came of it. */
const useCommands = (planner: Planner, show: (view: "day" | "week") => void) => (line: string) => {
  const command = readCommand(line, planner.tasks, planner.selected)
  const taken = (id: string | null, start: number, minutes: number) => {
    const clash = clashOf(planner.tasks, id, start, minutes)
    if (clash !== undefined) planner.say(clashText(clash))
    return clash !== undefined
  }
  switch (command.type) {
    case "error":
      planner.say(command.text)
      return false
    case "add": {
      const { title, category, minutes, start } = command
      if (start !== null && taken(null, start, minutes)) return false
      planner.add({ title, category, minutes, start })
      planner.say(
        `Added ${title}, ${start === null ? `${length(minutes)}, to the queue` : span({ start, minutes })}`,
      )
      return true
    }
    case "move":
      if (taken(command.task.id, command.start, command.task.minutes)) return false
      return planner.schedule(command.task, command.start)
    case "start":
      if (command.task.done || leftOf(command.task) === 0) {
        planner.say(`${command.task.title} has no time left to run`)
        return false
      }
      planner.startFocus(command.task)
      return true
    case "done":
      planner.setDone(command.task, true)
      return true
    case "queue":
      planner.schedule(command.task, null)
      return true
    case "edit":
      planner.openEdit(command.task)
      return true
    case "remove":
      planner.remove(command.task)
      planner.say(`Removed ${command.task.title}`)
      return true
    case "pause":
    case "stop":
      if (planner.running === undefined) {
        planner.say("The timer is not running")
        return false
      }
      if (command.type === "pause") planner.pauseFocus()
      else planner.stopFocus()
      return true
    case "day":
    case "week":
      planner.say("")
      show(command.type)
      return true
    case "help":
      planner.say(`Commands: ${COMMANDS.map(({ word }) => word).join(", ")}, edit, day, week`)
      return true
  }
}

const LONGEST_NAME = 9

function MiniCard({ day }: { readonly day: PastDay }) {
  const cells = day.tasks.flatMap((task) =>
    Array.from({ length: task.minutes / STEP }, (_, index) => ({
      slot: (task.start - DAY_START) / STEP + index,
      punched: task.focused / STEP >= index + 0.5,
    })),
  )
  return (
    <svg viewBox="0 0 80 108" preserveAspectRatio="none" aria-hidden="true">
      {cells.map(({ slot, punched }) => (
        <g key={slot} transform={`translate(${(slot % 4) * 20} ${Math.floor(slot / 4) * 6})`}>
          <rect className={styles.miniSlot} width={20} height={6} />
          {punched ? (
            <rect className={styles.miniHole} x={4} y={1.5} width={12} height={3} />
          ) : null}
        </g>
      ))}
      <path
        className={styles.miniGrid}
        d={`${HOURS.map((_, index) => `M0 ${index * 6}H80`).join("")}M20 0V108M40 0V108M60 0V108`}
      />
    </svg>
  )
}

function Week() {
  return (
    <div className={styles.week}>
      <h2 className={styles.weekTitle}>
        <span>Last week</span> <span>{WEEK_NAME}</span>
      </h2>
      <ol className={styles.pile} aria-label="Cards of last week">
        {WEEK.map((day) => (
          <li key={day.weekday}>
            <h3>
              <span aria-hidden="true">{day.short}</span>
              <Hidden>{day.weekday}</Hidden> {day.day}
            </h3>
            <MiniCard day={day} />
            <p>
              {length(day.focused)} <Hidden>focused, {percent(day.share)} of the plan</Hidden>
            </p>
          </li>
        ))}
        <li className={styles.key}>
          <p>
            <span className={styles.keySlot} /> Planned
          </p>
          <p>
            <span className={styles.keySlot}>
              <span />
            </span>
            Focused
          </p>
        </li>
      </ol>
      <div className={styles.figures}>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Plan</th>
              <th scope="col">Focus</th>
              <th scope="col">Kept</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {WEEK.map((day) => (
              <tr key={day.weekday}>
                <th scope="row">{day.short}</th>
                <td>{length(day.planned).replace(" min", "")}</td>
                <td>{length(day.focused).replace(" min", "")}</td>
                <td>{percent(day.share)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">All</th>
              <td>{length(WEEK_TOTALS.planned).replace(" min", "")}</td>
              <td>{length(WEEK_TOTALS.focused).replace(" min", "")}</td>
              <td>{percent(WEEK_TOTALS.focused / WEEK_TOTALS.planned)}</td>
              <td>
                {WEEK_TOTALS.done}/{WEEK_TOTALS.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <p className={styles.verdict}>
          Most holes: {BEST_DAY.weekday}. Least of its plan kept: {HARDEST_DAY.weekday}.
        </p>
        <ul>
          {WEEK_CATEGORIES.map(({ id, name, focused }) => (
            <li key={id}>
              <Shape id={id} />
              <span>
                {name.padEnd(LONGEST_NAME)} {length(focused)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function CommandLine({
  line,
  setLine,
  input,
  run,
}: {
  readonly line: string
  readonly setLine: (line: string) => void
  readonly input: RefObject<HTMLInputElement | null>
  readonly run: (line: string) => boolean
}) {
  const { planner } = useTide()
  const { running, paused, announcement } = planner
  const [typed, setTyped] = useState<ReadonlyArray<string>>([])
  const [back, setBack] = useState(0)

  const submit = (event: SyntheticEvent) => {
    event.preventDefault()
    if (line.trim() === "") return
    setTyped([line, ...typed])
    setBack(0)
    if (run(line)) setLine("")
  }
  const recall = (event: KeyboardEvent) => {
    const step = event.key === "ArrowUp" ? 1 : event.key === "ArrowDown" ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = Math.min(typed.length, Math.max(0, back + step))
    setBack(next)
    setLine(typed[next - 1] ?? "")
  }

  return (
    <form className={styles.command} onSubmit={submit}>
      <label htmlFor="command">
        <span aria-hidden="true">&gt;</span>
        <Hidden>Command</Hidden>
      </label>
      <input
        ref={input}
        id="command"
        value={line}
        onChange={(event) => setLine(event.target.value)}
        onKeyDown={recall}
        placeholder="add call the framer 30m at 16:00"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <button type="submit">Run</button>
      <p>
        {announcement !== ""
          ? announcement
          : running === undefined
            ? "Ready. Type a command or drag a task"
            : `${paused ? "Paused" : "Running"}: ${running.title}`}
      </p>
    </form>
  )
}

/** Vision 4, Punch: the day as a punch card of quarters of an hour. */
export function Vision() {
  const [view, show] = useView(["day", "week"])
  const slots = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [line, setLine] = useState("")
  const planner = usePlanner({
    locate: (x, y) => {
      const box = slots.current?.getBoundingClientRect()
      if (box === undefined || box.width === 0) return null
      if (x < box.left - 60 || x > box.right || y < box.top || y > box.bottom) return null
      const row = Math.min(
        HOURS.length - 1,
        Math.floor(((y - box.top) / box.height) * HOURS.length),
      )
      const across = Math.min(0.999, Math.max(0, (x - box.left) / box.width))
      return Math.min(DAY_START + DAY_MINUTES, DAY_START + row * 60 + across * 60)
    },
    settle: null,
    onReach: () => {
      if (view === "week") show("day", false)
    },
  })
  const run = useCommands(planner, show)
  const { totals, running } = planner
  return (
    <Tide
      planner={planner}
      styles={styles}
      className={styles.page ?? ""}
      mark={(id) => <Shape id={id} />}
      ghost={(task) => (
        <div className={styles.ghost}>
          <Shape id={task.category} />
          {task.title}
        </div>
      )}
    >
      <section className={styles.bar} aria-label="Command line and view">
        <CommandLine line={line} setLine={setLine} input={input} run={run} />
        <nav aria-label="Day or week">
          <button
            type="button"
            aria-current={view === "day" ? "true" : undefined}
            onClick={() => show("day")}
          >
            Day
          </button>
          <button
            type="button"
            aria-current={view === "week" ? "true" : undefined}
            onClick={() => show("week")}
          >
            Week
          </button>
        </nav>
        {running === undefined ? null : (
          <p className={styles.live}>
            <Hidden>{running.title}: </Hidden>
            {timer(leftOf(running))}
          </p>
        )}
      </section>
      <header className={styles.top}>
        <h1>
          <time dateTime={TODAY.iso}>
            {TODAY.weekday.slice(0, 3)} {TODAY.day} {TODAY.month.slice(0, 3)}
          </time>
        </h1>
        <dl>
          <div>
            <dt>Planned</dt>
            <dd>{length(totals.planned).replace(" min", "")}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{length(Math.floor(totals.focused)).replace(" min", "")}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done}/{totals.count}
            </dd>
          </div>
        </dl>
      </header>
      <main className={styles.main} data-view={view}>
        {view === "week" ? (
          <Week />
        ) : (
          <>
            <div className={styles.side}>
              <Queue />
              <section className={styles.commands} aria-labelledby="commands-title">
                <header className={styles.head}>
                  <h2 id="commands-title">Commands</h2>
                </header>
                <ul>
                  {COMMANDS.map(({ word, rest, about }) => (
                    <li key={word}>
                      <button
                        type="button"
                        onClick={() => {
                          setLine(rest === "" ? word : `${word} `)
                          input.current?.focus()
                        }}
                      >
                        <span>{word}</span> <span>{about}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            <Card slots={slots} />
            <Timer />
          </>
        )}
      </main>
    </Tide>
  )
}
