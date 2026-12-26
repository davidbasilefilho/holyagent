"use client"

import "../../tide/tide.css"
import { Autocomplete } from "@base-ui/react/autocomplete"
import { Button } from "@base-ui/react/button"
import {
  IconArrowRight,
  IconCheck,
  IconCircleFilled,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconPlusFilled,
  IconSquareFilled,
  IconSquareRotatedFilled,
  IconTriangleFilled,
} from "@tabler/icons-react"
import { type SubmitEvent, useRef, useState } from "react"

import {
  type CategoryId,
  categoryName,
  DAY_END,
  DAY_START,
  type PastTask,
  STEP,
  type Task,
} from "../../tide/data"
import { useTaskDrag } from "../../tide/drag"
import { TaskEditor } from "../../tide/editor"
import {
  actionsFor,
  FocusMeter,
  Messages,
  Placer,
  TaskMenu,
  TimeLapse,
  useTaskMenu,
} from "../../tide/parts"
import { TideProvider, useHost, useTide } from "../../tide/store"
import {
  clock,
  clockNow,
  digits,
  HOURS,
  length,
  type PastDay,
  pastWeek,
  span,
} from "../../tide/time"
import { COMMANDS, run, suggest } from "./commands"
import { archivo, courier } from "./fonts"

import styles from "./punch.module.css"

const WORDS = { back: "To queue", place: "Punch in" }
const QUARTERS = [0, 15, 30, 45] as const

const SHAPES = {
  deep: IconSquareFilled,
  admin: IconTriangleFilled,
  people: IconCircleFilled,
  health: IconPlusFilled,
  home: IconSquareRotatedFilled,
} satisfies Record<CategoryId, typeof IconSquareFilled>

function Shape({ category, size = 14 }: { readonly category: CategoryId; readonly size?: number }) {
  const Icon = SHAPES[category]
  return <Icon className={styles.shape} aria-hidden="true" size={size} />
}
const mark = (category: CategoryId) => <Shape category={category} />

type Grab = ReturnType<typeof useTaskDrag>["grab"]
type MenuControl = ReturnType<typeof useTaskMenu>

const slotsOf = (minutes: number) => Math.round(minutes / STEP)
const punchedOf = (task: Pick<Task, "focused">) => Math.floor(task.focused / 60 / STEP + 0.001)
const two = (value: number) => String(value).padStart(2, "0")

interface Run {
  readonly row: number
  readonly column: number
  readonly slots: number
  /** How many of the task's slots come before this run. */
  readonly before: number
}

/** A task's slots as the runs they make on the card, one for each hour they touch. */
const runsOf = (start: number, minutes: number) => {
  const runs: Array<Run> = []
  let before = 0
  for (let at = start; at < start + minutes;) {
    const end = Math.min(start + minutes, (Math.floor(at / 60) + 1) * 60)
    const slots = slotsOf(end - at)
    runs.push({
      row: Math.floor((at - DAY_START) / 60) + 1,
      column: (at % 60) / STEP + 1,
      slots,
      before,
    })
    before += slots
    at = end
  }
  return runs
}

const placeOf = ({ row, column, slots }: Run) => ({
  gridRow: row,
  gridColumn: `${column} / span ${slots}`,
})

/** The holes of a run: outlined while they are planned, punched out as focus time passes. */
function Holes({
  run: { slots, before },
  punched,
}: {
  readonly run: Run
  readonly punched: number
}) {
  return (
    <span className={styles.holes} aria-hidden="true">
      {Array.from({ length: slots }, (_, index) => (
        <span
          key={index}
          data-punched={before + index < punched || undefined}
          data-next={before + index === punched || undefined}
        />
      ))}
    </span>
  )
}

function CommandLine() {
  const tide = useTide()
  const [line, setLine] = useState("")
  const [reply, setReply] = useState<{ ok: boolean; text: string } | null>(null)
  const host = useHost()
  const items = suggest(line, tide.tasks)

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    const typed = new FormData(event.currentTarget).get("command")
    const result = run(tide, typeof typed === "string" ? typed : line)
    setReply(result)
    if (result.ok) setLine("")
    else tide.say(result.text)
  }

  return (
    <form className={styles.command} onSubmit={submit}>
      <Autocomplete.Root
        items={items}
        filter={null}
        value={line}
        onValueChange={(value) => setLine(value)}
        name="command"
      >
        <label htmlFor="p-command">Command</label>
        <Autocomplete.Input
          id="p-command"
          className={styles.input}
          placeholder="Type add, start, stop, done or move"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <Autocomplete.Portal container={host}>
          <Autocomplete.Positioner className="tide-positioner" align="start">
            <Autocomplete.Popup className={styles.suggestions}>
              <Autocomplete.List>
                {(item: string) => (
                  <Autocomplete.Item key={item} value={item} className="tide-item">
                    {item}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <button type="submit" className={styles.run}>
        Run
        <IconArrowRight aria-hidden="true" size={20} />
      </button>
      <p className={styles.reply} data-ok={reply?.ok || undefined}>
        {reply?.text ?? "Ready."}
      </p>
    </form>
  )
}

function Queue({
  grab,
  menu,
  lifted,
}: {
  readonly grab: Grab
  readonly menu: MenuControl
  readonly lifted: string | undefined
}) {
  const tide = useTide()
  return (
    <section className={styles.queue} aria-labelledby="p-queue" data-tray="">
      <h2 id="p-queue">
        Queue <span>{two(tide.waiting.length)}</span>
      </h2>
      {tide.waiting.length === 0 && (
        <p className={styles.note}>Empty. Every task is on the card.</p>
      )}
      <ul>
        {tide.waiting.map((task) => (
          <li key={task.id}>
            <div
              className={styles.waiting}
              data-block={task.id}
              data-done={task.done || undefined}
              data-lifted={lifted === task.id || undefined}
              onContextMenu={menu.onContextMenu(task.id)}
              {...grab(task)}
            >
              <button
                type="button"
                className={styles.pick}
                aria-pressed={tide.focus?.id === task.id}
                onClick={() => tide.select(task.id)}
              >
                {task.done ? (
                  <IconCheck aria-hidden="true" size={16} stroke={4} />
                ) : (
                  mark(task.category)
                )}
                <span className={styles.name}>{task.title}</span>
                <span className={styles.count}>{length(task.minutes)}</span>
                <span className="sr-only">
                  {categoryName(task.category)}
                  {task.done && ", done"}
                </span>
              </button>
              <button
                type="button"
                className={styles.in}
                aria-label={`Punch in: ${task.title}`}
                title="Punch in"
                onClick={() => {
                  tide.select(task.id)
                  tide.place(task.id)
                }}
              >
                <IconArrowRight aria-hidden="true" size={20} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <h3>Commands</h3>
      <ul className={styles.commands}>
        {COMMANDS.map((usage) => (
          <li key={usage}>{usage}</li>
        ))}
      </ul>
    </section>
  )
}

function Card({
  grab,
  menu,
  lifted,
  sheet,
}: {
  readonly grab: Grab
  readonly menu: MenuControl
  readonly lifted: string | undefined
  readonly sheet: React.RefObject<HTMLDivElement | null>
}) {
  const tide = useTide()
  const { preview } = tide
  const ghost = tide.taskOf(preview?.id)
  const quarter = Math.floor(tide.minute / STEP) * STEP
  const [now] = runsOf(quarter, STEP)
  return (
    <section className={styles.card} aria-label="Today’s card" data-card="">
      <div className={styles.quarters} aria-hidden="true">
        <span />
        {QUARTERS.map((minute) => (
          <span key={minute}>:{two(minute)}</span>
        ))}
      </div>
      <div className={styles.matrix}>
        <div className={styles.hours} aria-hidden="true">
          {HOURS.map((hour) => (
            <span key={hour} data-now={Math.floor(tide.minute / 60) === hour || undefined}>
              {two(hour)}
            </span>
          ))}
        </div>
        <div ref={sheet} className={styles.sheet}>
          <div className={styles.blank} aria-hidden="true">
            {HOURS.flatMap((hour) => QUARTERS.map((minute) => <span key={`${hour}:${minute}`} />))}
          </div>
          <ol>
            {tide.scheduled.map((task) => {
              const runs = runsOf(task.start, task.minutes)
              const punched = punchedOf(task)
              const longest = Math.max(...runs.map(({ slots }) => slots))
              const main = runs.find(({ slots }) => slots === longest)
              const shared = {
                "data-done": task.done || undefined,
                "data-live": (tide.running && tide.timed?.id === task.id) || undefined,
                "data-selected": tide.focus?.id === task.id || undefined,
                "data-lifted": lifted === task.id || undefined,
                onClick: () => tide.select(task.id),
                onContextMenu: menu.onContextMenu(task.id),
                ...grab(task),
              }
              return (
                <li key={task.id}>
                  {runs.map((one) =>
                    one === main ? (
                      <button
                        key={one.row}
                        type="button"
                        className={styles.slots}
                        style={placeOf(one)}
                        data-block={task.id}
                        aria-pressed={tide.focus?.id === task.id}
                        {...shared}
                      >
                        <span className={styles.name}>
                          {task.done ? (
                            <IconCheck aria-hidden="true" size={16} stroke={4} />
                          ) : (
                            mark(task.category)
                          )}
                          <span>{task.title}</span>
                        </span>
                        <span className="sr-only">
                          {span(task.start, task.minutes)}, {categoryName(task.category)}
                          {task.done && ", done"}
                        </span>
                        <Holes run={one} punched={punched} />
                      </button>
                    ) : (
                      <div
                        key={one.row}
                        className={styles.slots}
                        style={placeOf(one)}
                        aria-hidden="true"
                        {...shared}
                      >
                        <Holes run={one} punched={punched} />
                      </div>
                    ),
                  )}
                </li>
              )
            })}
          </ol>
          {preview !== null &&
            ghost !== undefined &&
            runsOf(preview.start, ghost.minutes).map((one) => (
              <div
                key={one.row}
                className={styles.ghost}
                style={placeOf(one)}
                data-ghost=""
                aria-hidden="true"
              >
                {one.before === 0 && clock(preview.start)}
              </div>
            ))}
          {now !== undefined && quarter >= DAY_START && quarter < DAY_END && (
            <div className={styles.now} style={placeOf(now)}>
              <span style={{ left: `${((tide.minute - quarter) / STEP) * 100}%` }} />
              <span className="sr-only">Now, {clockNow(tide.minute)}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function Clock() {
  const tide = useTide()
  const { focus: task, timer } = tide
  if (task === undefined)
    return (
      <section className={styles.timer} aria-labelledby="p-timer">
        <h2 id="p-timer">Timer</h2>
        <p className={styles.note}>Pick a task from the card or the queue.</p>
      </section>
    )
  const mine = timer?.taskId === task.id
  const live = mine && tide.running
  const left = task.minutes * 60 - task.focused
  const slots = slotsOf(task.minutes)
  const punched = punchedOf(task)
  return (
    <section className={styles.timer} aria-labelledby="p-timer">
      <div className={styles.dial} data-live={live || undefined}>
        <h2 id="p-timer">
          Timer{" "}
          <span>
            {live ? "Running" : mine ? (timer.status === "up" ? "Time is up" : "Paused") : "Ready"}
          </span>
        </h2>
        <p className={styles.digits} data-long={left >= 3600 || undefined}>
          {digits(left)}
        </p>
        <FocusMeter task={task} live={live} className={styles.strip}>
          <Holes run={{ row: 0, column: 0, slots, before: 0 }} punched={punched} />
        </FocusMeter>
        <p className={styles.count}>
          {two(punched)} of {two(slots)} slots punched
        </p>
        <div className={styles.controls}>
          <button
            type="button"
            className="te-button te-primary"
            onClick={() => (live ? tide.pause() : tide.start(task.id))}
          >
            {live ? (
              <IconPlayerPauseFilled aria-hidden="true" size={18} />
            ) : (
              <IconPlayerPlayFilled aria-hidden="true" size={18} />
            )}
            {live ? "Pause" : left <= 0 ? "Add 15 min" : mine ? "Resume" : "Start"}
          </button>
          <Button className="te-button" disabled={!mine} focusableWhenDisabled onClick={tide.stop}>
            <IconPlayerStopFilled aria-hidden="true" size={18} />
            Stop
          </Button>
        </div>
      </div>
      <div className={styles.task}>
        <h3>{task.title}</h3>
        <p className={styles.count}>
          {task.start === null ? "In the queue" : span(task.start, task.minutes)}
          <br />
          {mark(task.category)} {categoryName(task.category)}, {length(task.minutes)}
        </p>
      </div>
      <ul className={styles.actions}>
        {actionsFor(tide, task, WORDS)
          .filter(({ key }) => key !== "start" && key !== "pause")
          .map(({ key, label, icon: Icon, run: act }) => (
            <li key={key}>
              <button type="button" data-action={key} onClick={act}>
                <Icon aria-hidden="true" size={18} stroke={2.25} />
                {label}
              </button>
            </li>
          ))}
      </ul>
      <div className={styles.lapse}>
        <TimeLapse />
      </div>
    </section>
  )
}

/** A past day as a small card: yellow where it was planned, a hole where it was focused. */
function SmallCard({ day }: { readonly day: PastDay }) {
  const cells = (task: PastTask) =>
    Array.from({ length: slotsOf(task.minutes) }, (_, index) => {
      const at = task.start + index * STEP - DAY_START
      return {
        key: at,
        x: ((at % 60) / STEP) * 14,
        y: Math.floor(at / 60) * 7,
        hole: index < slotsOf(task.focused),
      }
    })
  const planned = slotsOf(day.planned)
  const punched = day.tasks.reduce((total, task) => total + slotsOf(task.focused), 0)
  return (
    <li className={styles.small}>
      <h3>
        {day.date.short} {day.date.day}
      </h3>
      <svg
        viewBox="0 0 56 126"
        preserveAspectRatio="none"
        aria-hidden="true"
        shapeRendering="crispEdges"
      >
        {HOURS.flatMap((_, row) =>
          QUARTERS.map((minute, column) => (
            <rect
              key={`${row}-${minute}`}
              className={styles.cell}
              x={column * 14}
              y={row * 7}
              width={14}
              height={7}
            />
          )),
        )}
        {day.tasks.flatMap(cells).map(({ key, x, y, hole }) => (
          <g key={key}>
            <rect className={styles.planned} x={x} y={y} width={14} height={7} />
            {hole && <rect x={x + 4} y={y + 2} width={6} height={3} />}
          </g>
        ))}
      </svg>
      <p className={styles.count}>
        {punched} of {planned} <span>slots</span>
      </p>
    </li>
  )
}

function Week() {
  const tide = useTide()
  const [week] = useState(() => pastWeek(tide.now))
  return (
    <section className={styles.week} aria-labelledby="p-week">
      <div className={styles.pile}>
        <h2 id="p-week">Past week</h2>
        <ol>
          {week.days.map((day) => (
            <SmallCard key={day.key} day={day} />
          ))}
        </ol>
      </div>
      <div className={styles.figures}>
        <h2>Figures</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Focused</th>
              <th scope="col">Planned</th>
              <th scope="col">Done</th>
            </tr>
          </thead>
          <tbody>
            {week.days.map((day) => (
              <tr key={day.key}>
                <th scope="row">
                  {day.date.short} {day.date.day}
                </th>
                <td>{length(day.focused)}</td>
                <td>{length(day.planned)}</td>
                <td>
                  {day.done}/{day.tasks.length}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{length(week.focused)}</td>
              <td>{length(week.planned)}</td>
              <td>
                {week.done}/{week.tasks}
              </td>
            </tr>
          </tfoot>
        </table>
        <h2>By kind</h2>
        <ul className={styles.kinds}>
          {week.categories.map((category) => (
            <li key={category.id}>
              {mark(category.id)}
              <span className={styles.name}>{category.name}</span>
              <span className={styles.count}>{length(category.focused)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

const VIEWS = [
  { id: "card", label: "Card" },
  { id: "queue", label: "Queue" },
  { id: "timer", label: "Timer" },
  { id: "week", label: "Week" },
] as const

function Screen() {
  const tide = useTide()
  const { date, view, totals } = tide
  const menu = useTaskMenu()
  const sheet = useRef<HTMLDivElement>(null)

  const { drag, layer, grab } = useTaskDrag({
    minuteAt: ({ x, y }) => {
      const box = sheet.current?.getBoundingClientRect()
      if (!box || box.width === 0 || x < box.left - 48 || x > box.right || y < box.top - 24)
        return null
      if (y > box.bottom + 24) return null
      const row = Math.min(17, Math.max(0, Math.floor(((y - box.top) / box.height) * 18)))
      const across = Math.min(0.999, Math.max(0, (x - box.left) / box.width))
      return DAY_START + row * 60 + across * 60
    },
    overTray: ({ x, y }) => {
      const box = document.querySelector("[data-tray]")?.getBoundingClientRect()
      return box !== undefined && x > box.left && x < box.right && y > box.top && y < box.bottom
    },
    scroller: () => document.scrollingElement as HTMLElement | null,
    onLift: () => {
      if (view !== "card") tide.setView("card")
    },
  })

  return (
    <main className={styles.screen} data-show={view}>
      <CommandLine />
      <nav className={styles.tabs} aria-label="Views">
        {VIEWS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            data-only={id === "queue" || id === "timer" ? "narrow" : undefined}
            aria-current={view === id || undefined}
            onClick={() => tide.setView(id)}
          >
            {label}
            {id === "timer" && tide.timed !== undefined && (
              <span className={styles.count}>
                {digits(tide.timed.minutes * 60 - tide.timed.focused)}
              </span>
            )}
          </button>
        ))}
      </nav>
      <header className={styles.top}>
        <h1>
          <span>{date.short}</span> {date.day}
          <span className="sr-only"> {date.month}</span>
        </h1>
        <dl className={styles.totals}>
          <div>
            <dt>Planned</dt>
            <dd>{length(totals.planned)}</dd>
          </div>
          <div>
            <dt>Focused</dt>
            <dd>{length(Math.floor(totals.focused))}</dd>
          </div>
          <div>
            <dt>Done</dt>
            <dd>
              {totals.done} of {totals.tasks}
            </dd>
          </div>
        </dl>
        <button type="button" className={styles.add} onClick={() => tide.openEditor(null)}>
          <IconPlus aria-hidden="true" size={22} stroke={3} />
          Add task
        </button>
      </header>
      {view === "week" ? (
        <Week />
      ) : (
        <div className={styles.panels}>
          <Queue grab={grab} menu={menu} lifted={drag?.task.id} />
          <Card grab={grab} menu={menu} lifted={drag?.task.id} sheet={sheet} />
          <Clock />
        </div>
      )}
      {drag !== null && (
        <div ref={layer} className={styles.layer} aria-hidden="true">
          {mark(drag.task.category)}
          <span className={styles.name}>{drag.task.title}</span>
        </div>
      )}
      <Placer />
      <TaskMenu control={menu} words={WORDS} />
      <TaskEditor lengthControl="stepper" mark={mark} />
      <Messages />
    </main>
  )
}

export function Punch() {
  return (
    <TideProvider
      className={`${styles.root} ${archivo.variable} ${courier.variable}`}
      landing={{ duration: 160, easing: "steps(4, end)" }}
      views={["card", "queue", "timer", "week"]}
    >
      <Screen />
    </TideProvider>
  )
}
